"""Recoverable DynamoDB writes for large city operations.

Reserve the revision and persist the entire plan atomically. A negative revision
fences old writers. Readers and the stream consumer help complete a reserved
revision. Only the final step publishes the positive revision and public totals.
"""
import json
import uuid
import zlib


def batches(writes):
    batch, size = [], 0
    for write in writes:
        length = len(json.dumps(write, ensure_ascii=False).encode())
        if length > 380_000:
            raise ValueError("Record too large for dispatch storage")
        if len(batch) >= 98 or size + length > 3_000_000:
            yield batch
            batch, size = [], 0
        batch.append(write)
        size += length
    if batch:
        yield batch


def start(db, area, manifest, changes, projections, checks=()):
    # Validate the publication transaction before writing the recovery lock.
    if len(list(batches(projections))) > 1:
        raise ValueError('Dispatch projections exceed publication budget')
    plan = {'manifest': manifest['Item'], 'changes': changes, 'projections': projections}
    data = zlib.compress(json.dumps(plan, separators=(',', ':')).encode())
    chunks = [data[i:i+300000] for i in range(0,len(data),300000)]
    if len(chunks) > 12:
        raise ValueError('Compressed city operation exceeds 3.6 MB')
    token = uuid.uuid4().hex
    lock = {**db.key(area, '_meta', 'manifest'),
            'revision': {'N': '-'+manifest['Item']['revision']['N']},
            'journal': {'S': token}, 'parts': {'N': str(len(chunks))}, 'cursor': {'N':'0'}}
    writes = [{'Put': dict(manifest, Item=lock)}]
    for i, chunk in enumerate(chunks):
        item = {**db.key(area, '_journal', f'{token}-{i}'), 'payload': {'B': chunk}}
        writes.append({'Put': {'TableName': db.table, 'Item': item}})
    if len(writes)+len(checks)>100:
        raise ValueError("Too many dispatch partitions for journal")
    db.transact(writes + list(checks))
    finish(db, area, lock)


def finish(db, area, lock):
    from .storage import Conflict
    token = lock['journal']['S']
    keys = [db.key(area, '_journal', f'{token}-{i}') for i in range(int(lock['parts']['N']))]
    parts = db.client.transact_get_items(TransactItems=[
        {'Get': {'TableName': db.table, 'Key': key}} for key in keys])['Responses']
    if any('Item' not in part for part in parts):
        if db.head(area).get('journal') != lock['journal']:
            return
        raise RuntimeError('Incomplete journal')
    plan = json.loads(zlib.decompress(b''.join(p['Item']['payload']['B'] for p in parts)))
    cursor = int(lock['cursor']['N'])
    while True:
        guard = dict(TableName=db.table, ConditionExpression='#j = :j AND #c = :c',
                     ExpressionAttributeNames={'#j':'journal','#c':'cursor'},
                     ExpressionAttributeValues={':j':lock['journal'],':c':{'N':str(cursor)}})
        try:
            if cursor == len(plan['changes']):
                cleanup = [{'Delete': dict(TableName=db.table, Key=k)} for k in keys]
                db.transact([{'Put':dict(guard, Item=plan['manifest'])}] + plan['projections'] + cleanup)
                return
            batch = plan['changes'][cursor]
            advance = dict(guard, Item=dict(lock, cursor={'N':str(cursor+1)}))
            db.transact([{'Put':advance}] + batch)
            cursor += 1
        except Conflict:
            # Never ask the command handler to replay a successfully reserved operation.
            current = db.head(area)
            if current.get('journal') != lock['journal']:
                return
            cursor = int(current['cursor']['N'])
