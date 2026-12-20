"""Area snapshots with atomic conditional commits. Both adapters expose the same isolation."""
import json
import copy
from collections import OrderedDict
import os
import sqlite3
from contextlib import closing, contextmanager
from concurrent.futures import ThreadPoolExecutor
from decimal import Decimal

from .impact import summarize, summarize_surge
from . import partitions as parts
from pathlib import Path


class Conflict(Exception):
    """Another dispatch operation committed against this snapshot."""


class SQLiteStore:
    def __init__(self, path):
        self.path = Path(path)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with self.connect() as db:
            db.execute("CREATE TABLE IF NOT EXISTS areas (id TEXT PRIMARY KEY, revision INTEGER, data TEXT)")

    @contextmanager
    def connect(self):
        with closing(sqlite3.connect(self.path, timeout=15)) as connection, connection:
            yield connection

    def impact_by_area(self):
        with self.connect() as db:
            rows = db.execute("SELECT id,data FROM areas")
            return {city: summarize(state['leases']) for city, data in rows
                    if (state := json.loads(data))['meta'].get('live')}

    def surge_by_area(self):
        with self.connect() as db:
            rows = db.execute("SELECT id,data FROM areas")
            return {city: summarize_surge(json.loads(data)) for city, data in rows}

    def initialized_areas(self):
        with self.connect() as db:
            return {row[0] for row in db.execute("SELECT id FROM areas")}

    def read(self, area):
        with self.connect() as db:
            row = db.execute("SELECT revision, data FROM areas WHERE id=?", (area,)).fetchone()
        return (row[0], json.loads(row[1])) if row else (0, {})

    def commit(self, area, version, before, after):
        with self.connect() as db:
            if version == 0:
                result = db.execute("INSERT OR IGNORE INTO areas VALUES (?,1,?)", (area, json.dumps(after)))
            else:
                result = db.execute("UPDATE areas SET revision=revision+1,data=? WHERE id=? AND revision=?",
                                    (json.dumps(after), area, version))
            if result.rowcount != 1:
                raise Conflict()


def plain(value):
    if isinstance(value, Decimal):
        return int(value) if value == value.to_integral_value() else float(value)
    if isinstance(value, list):
        return [plain(v) for v in value]
    if isinstance(value, dict):
        return {k: plain(v) for k, v in value.items()}
    return value


class DynamoStore:
    def __init__(self, table_name):
        import boto3
        from boto3.dynamodb.types import TypeDeserializer, TypeSerializer
        self.client = boto3.client('dynamodb')
        self.table = table_name
        self.cache = OrderedDict()
        self.collections = OrderedDict()
        self.serializer = TypeSerializer()
        self.deserializer = TypeDeserializer()

    def encode(self, value):
        return self.serializer.serialize(json.loads(json.dumps(value, allow_nan=False), parse_float=Decimal))

    @staticmethod
    def key(area, collection, identifier):
        return {'PK': {'S': f'AREA#{area}#{collection}'}, 'SK': {'S': identifier}}

    def impact_by_area(self):
        legacy = self.read_collection('_global', 'impact')[1]
        return {**legacy, **self.rollups()[0]}

    def surge_by_area(self):
        legacy = self.read_collection('_global', 'surge')[1]
        return {**legacy, **self.rollups()[1]}

    def rollups(self):
        return parts.combine(self.read_collection('_global', 'slices')[1])

    def watch_weather(self):
        groups = self.read_collection('_global', 'weather')[1]
        latest = {}
        for group in groups.values():
            for city, row in group.items():
                if city not in latest or latest[city]['at'] < row['at']:
                    latest[city] = row
        return latest

    def save_watch(self, start, readings, now):
        try:
            self.client.put_item(TableName=self.table, Item={
                **self.key('_global', 'weather', str(start)), 'data': self.encode(readings),
                'stamp': {'N': str(now)}}, ConditionExpression='attribute_not_exists(stamp) OR stamp < :now',
                ExpressionAttributeValues={':now': {'N': str(now)}})
        except self.client.exceptions.ConditionalCheckFailedException:
            pass  # A newer refresh finished first.

    def reserve_air_budget(self, now):
        # At most six batches per minute, each up to four provider calls.
        # Keep the counter outside dispatch manifests and discard it via TTL.
        try:
            self.client.update_item(
                TableName=self.table, Key=self.key('_global','air_budget',str(now//60)),
                UpdateExpression='SET #ttl = :expiry ADD batches :one',
                ConditionExpression='attribute_not_exists(batches) OR batches < :cap',
                ExpressionAttributeNames={'#ttl':'ttl'},
                ExpressionAttributeValues={':expiry':{'N':str(now+3600)},':one':{'N':'1'},':cap':{'N':'6'}})
            return True
        except self.client.exceptions.ConditionalCheckFailedException:
            return False

    def cached_forecast(self, area, now):
        from .conditions import due, public
        # Read the forecast, policy and publication fence at one consistent point in time.
        keys = [('settings','forecast'), ('settings','dispatch'), ('_meta','manifest')]
        try:
            rows = self.client.transact_get_items(TransactItems=[
                {'Get':{'TableName':self.table,'Key':self.key(area['id'],name,key)}}
                for name,key in keys])['Responses']
        except self.client.exceptions.TransactionCanceledException:
            # A concurrent refresh can conflict with the fast path. Use the
            # regular validated command read, which has bounded retries.
            return None
        if 'journal' in rows.pop().get('Item',{}):
            return None
        if not all('Item' in row for row in rows):
            return None
        cache,cfg=[plain(self.deserializer.deserialize(row['Item']['data'])) for row in rows]
        if not due(cache,now):
            return public({'meta':{'area':area},'settings':{'forecast':cache,'dispatch':cfg}},now)
        return None

    def scheduled_ids(self, areas, action):
        """Skip empty cities and sweeps with no open reservations."""
        keys = [self.key(area, '_meta', 'manifest') for area in areas]
        enabled = set()
        partitioned = set()
        flag = 'pending' if action == 'sweep' else 'operating'
        for i in range(0, len(keys), 100):
            request = {self.table: {'Keys': keys[i:i+100], 'ConsistentRead': True}}
            for _ in range(4):
                result = self.client.batch_get_item(RequestItems=request)
                for item in result['Responses'].get(self.table, []):
                    city = item['PK']['S'].split('#')[1]
                    if 'partitioned' in item:
                        partitioned.add(city)
                    elif item.get(flag, {}).get('BOOL', True):
                        enabled.add(city)
                request = result.get('UnprocessedKeys')
                if not request:
                    break
            if request:
                raise Conflict('Incomplete schedule lookup')
        if partitioned:
            flags = self.rollups()[2]
            enabled.update(city for city in partitioned if flag in flags.get(city, ()))
        return enabled

    def head(self, area):
        return self.client.get_item(TableName=self.table, Key=self.key(area, '_meta', 'manifest'),
                                    ConsistentRead=True).get('Item', {})

    def stable_head(self, area):
        from .journal import finish
        item = self.head(area)
        while 'journal' in item:
            finish(self, area, item)
            item = self.head(area)
        return item

    def read_collection(self, area, collection):
        query = dict(TableName=self.table, KeyConditionExpression='PK = :pk', ConsistentRead=True,
                     ExpressionAttributeValues={':pk': {'S': f'AREA#{area}#{collection}'}})
        records = {}
        while True:
            page = self.client.query(**query)
            for row in page['Items']:
                records[row['SK']['S']] = plain(self.deserializer.deserialize(row['data']))
            if 'LastEvaluatedKey' not in page:
                return collection, records
            query['ExclusiveStartKey'] = page['LastEvaluatedKey']

    def snapshot_header(self, area):
        # Two matching, strongly consistent collections of monotone clocks bracket
        # the data reads. The epoch only advances during migration or bulk recovery.
        result = self.client.query(TableName=self.table, ConsistentRead=True,
            KeyConditionExpression='PK = :pk',
            ExpressionAttributeValues={':pk':self.key(area,'_meta','manifest')['PK']})
        if result.get('LastEvaluatedKey'):
            raise RuntimeError('Unexpectedly large dispatch metadata')
        items = {r['SK']['S']:r for r in result['Items']}
        header = items.pop('manifest', None)
        if not header:
            return 0, set()
        if 'journal' in header:
            self.stable_head(area)
            return self.snapshot_header(area)
        clocks = {k:int(v['tick']['N']) for k,v in items.items()}
        names = set(self.deserializer.deserialize(header['collections']))
        names.update(k.split(':')[0] for k in clocks)
        return parts.Snapshot(int(header['revision']['N']), clocks, 'partitioned' in header), names

    def read(self, area):
        version, names = self.snapshot_header(area)
        if not version:
            return 0, {}
        cached = self.cache.get(area)
        snapshot = {}
        if cached and cached[0].epoch == version.epoch:
            for name in names & cached[1].keys():
                if all(cached[0].clocks.get(k) == version.clocks.get(k) for k in parts.lanes(name)):
                    snapshot[name] = copy.deepcopy(cached[1][name])
        with ThreadPoolExecutor(max_workers=8) as pool:
            snapshot.update(pool.map(lambda name: self.read_collection(area, name), names-snapshot.keys()))
        if self.snapshot_header(area)[0] != version:
            raise Conflict()
        self.cache[area] = version, copy.deepcopy(snapshot)
        if len(self.cache)>8:
            self.cache.popitem(last=False)
        return version, snapshot

    def begin(self, area):
        """Load live data on first access. Cache by collection, never by city alone."""
        version, names = self.snapshot_header(area)
        if not version:
            return 0, {}, None
        if not version.migrated:
            version, before = self.read(area)
            return version, before, self.working_copy(before)

        before = {name:{} for name in names}
        def load(name):
            stamp = tuple(version.clocks.get(k) for k in sorted(parts.lanes(name)))
            key = (area, name)
            cached = self.collections.get(key)
            if cached is None or cached[:2] != (version.epoch, stamp):
                rows = self.read_collection(area, name)[1]
                self.collections[key] = version.epoch, stamp, rows
                if len(self.collections)>64:
                    self.collections.popitem(last=False)
                before[name] = rows
            else:
                before[name] = cached[2]
            return copy.deepcopy(before[name])

        return version, before, parts.WorkingState(dict(before), load)

    def validate(self, area, version, state):
        current, _ = self.snapshot_header(area)
        if (not current or current.epoch != version.epoch or
                any(current.clocks.get(k) != version.clocks.get(k) for k in state.reads)):
            raise Conflict()

    def working_copy(self, before):
        return parts.WorkingState(copy.deepcopy(before))

    def clock(self, area, key, version, update):
        args = dict(TableName=self.table, Key=self.key(area, '_meta', key))
        if key in version.clocks:
            args.update(ConditionExpression='tick = :old',
                        ExpressionAttributeValues={':old':{'N':str(version.clocks[key])}})
        else:
            args['ConditionExpression'] = 'attribute_not_exists(PK)'
        if update:
            args['Item'] = {**args.pop('Key'), 'tick':{'N':str(version.clocks.get(key,0)+1)}}
            return {'Put':args}
        return {'ConditionCheck':args}

    def commit(self, area, version, before, after):
        reads = None
        if isinstance(after, parts.WorkingState):
            reads = after.reads
            after = after.unpack()
        epoch = version.epoch if version else 0
        migration = not version or not version.migrated
        all_keys = set().union(*(parts.lanes(n) for n in before.keys() | after.keys() | parts.OPTIONAL))
        writes, dirty = [], set()
        for collection, identifier, current in parts.changed(before, after):
            part = parts.lane(collection,identifier)
            dirty.add(part)
            key = self.key(area, collection, identifier)
            if current is None:
                writes.append({'Delete': {'TableName': self.table, 'Key': key}})
            else:
                item = {**key,'data':self.encode(current)}
                writes.append({'Put': {'TableName': self.table, 'Item': item}})
            if collection in ('leases','pledges') and current and current.get('ttl') and current.get('status')=='ACTIVE':
                timer = self.key(area,'timers',f'{collection}#{identifier}')
                writes.append({'Put': {'TableName':self.table,'Item':{**timer,'ttl':{'N':str(int(current['ttl']))}}}})

        projections = []
        for key, value in parts.projections(after, all_keys if migration else dirty):
            if migration and not any(value.values()) and 'impact' not in value:
                continue
            item = {**self.key('_global','slices',area+'#'+key),'data':self.encode(value)}
            projections.append({'Put': {'TableName':self.table,'Item':item}})
        if version and migration:
            for collection in ('impact','surge'):
                projections.append({'Delete':dict(TableName=self.table,Key=self.key('_global',collection,area))})

        guard = dict(TableName=self.table, Key=self.key(area,'_meta','manifest'),
                     ConditionExpression='attribute_not_exists(PK)')
        if epoch:
            guard.update(ConditionExpression='revision = :expected',
                         ExpressionAttributeValues={':expected':{'N':str(epoch)}})
        from .journal import batches, start
        changes = list(batches(writes))
        if not migration and dirty and len(changes) <= 1:
            checked = all_keys if reads is None else reads
            controls = [self.clock(area,k,version,update)
                        for k,update in parts.guards(checked,dirty)]
            request = controls + writes + projections
            if len(request) <= 100 and len(json.dumps(request).encode()) < 3900000:
                self.transact(request)
                return

        # Only bootstrap, legacy migration and overflow operations take the
        # exclusive epoch fence. Validate every partition before reserving it.
        manifest = dict(guard)
        manifest['Item'] = {**manifest.pop('Key'), 'revision':{'N':str(epoch+1)},
                            'partitioned':{'BOOL':True}, 'collections':self.encode(sorted(after))}
        # Bump all clocks *when reserving* the journal. Old writers cannot cross
        # this fence, and readers seeing the journal help it finish first.
        checks = [] if migration else [self.clock(area,k,version,True)
                                       for k,_ in parts.guards(set(),all_keys)]
        request = [{'Put':manifest}] + checks + writes + projections
        if len(changes)<=1 and len(request)<=100 and len(json.dumps(request).encode())<3900000:
            self.transact(request)
        else:
            start(self, area, manifest, changes, projections, checks)

    def transact(self, writes):
        import random
        import time
        for attempt in range(5):
            try:
                self.client.transact_write_items(TransactItems=writes)
                return
            except self.client.exceptions.TransactionCanceledException as error:
                reasons = error.response.get('CancellationReasons') or []
                codes = {r.get('Code') for r in reasons}
                if 'ConditionalCheckFailed' in codes:
                    raise Conflict() from error
                if 'TransactionConflict' not in codes:
                    raise
                if attempt == 4:
                    raise Conflict() from error
                time.sleep(random.uniform(.005, .025 * 2**attempt))


def configured_store():
    if os.environ.get('TABLE_NAME'):
        return DynamoStore(os.environ['TABLE_NAME'])
    if os.environ.get('JUDGE_TABLE'):
        from .judge import JudgeStore
        return JudgeStore(os.environ['JUDGE_TABLE'])
    return SQLiteStore(os.environ.get('LOCAL_DB', '.local/dispatch.sqlite3'))
