"""Public training API. Only template-judge.yaml deploys this entry point."""
from contextvars import ContextVar
import json
import os
import re
import time
import uuid

from . import api
from .areas import registry, live_enabled
from .domain_common import DomainError
from .impact import summarize_surge
from .storage import Conflict

session = ContextVar('judge_session')


class JudgeStore:
    """One short-lived snapshot per session and city, with conditional writes."""

    def __init__(self, table):
        import boto3
        self.db = boto3.client('dynamodb')
        self.table = table

    def key(self, area):
        return {'session_id': {'S': session.get()}, 'city': {'S': area}}

    def read(self, area):
        item = self.db.get_item(TableName=self.table, Key=self.key(area),
                                ConsistentRead=True).get('Item')
        if not item or int(item['expires']['N']) <= time.time():
            return 0, {}
        return item['revision']['S'], json.loads(item['data']['S'])

    def commit(self, area, version, before, after):
        data = json.dumps(after, separators=(',', ':'), allow_nan=False)
        if len(data) > 380000:
            raise DomainError(409, 'Demo workspace full. Reset the sample city.')
        now = int(time.time())
        item = dict(self.key(area), data={'S': data}, revision={'S': uuid.uuid4().hex},
                    expires={'N': str(now + 86400)})
        condition = ('revision = :expected' if version else
                     'attribute_not_exists(session_id) OR #ttl <= :now')
        values = {':expected': {'S': version}} if version else {':now': {'N': str(now)}}
        try:
            self.db.put_item(TableName=self.table, Item=item, ConditionExpression=condition,
                             ExpressionAttributeValues=values,
                             **({} if version else {'ExpressionAttributeNames': {'#ttl': 'expires'}}))
        except self.db.exceptions.ConditionalCheckFailedException as exc:
            raise Conflict() from exc

    def surge_by_area(self):
        args = dict(TableName=self.table, KeyConditionExpression='session_id = :sid',
                    ExpressionAttributeValues={':sid': {'S': session.get()}}, ConsistentRead=True)
        result = {}
        while True:
            page = self.db.query(**args)
            for row in page['Items']:
                if int(row['expires']['N']) > time.time():
                    result[row['city']['S']] = summarize_surge(json.loads(row['data']['S']))
            if not page.get('LastEvaluatedKey'):
                return result
            args['ExclusiveStartKey'] = page['LastEvaluatedKey']


def handler(event, context):
    if live_enabled() or not api.demo_enabled() or not os.getenv('JUDGE_TABLE') or os.getenv('TABLE_NAME'):
        raise RuntimeError('Judge mode requires isolated sample storage')
    # Browsers preflight custom headers before sending the session ID.
    if event.get('requestContext', {}).get('http', {}).get('method') == 'OPTIONS':
        return api.handler(event, context)
    headers = {k.lower(): v for k, v in (event.get('headers') or {}).items()}
    sid = headers.get('x-judge-session', '')
    path = event.get('rawPath', '').rstrip('/')
    if not re.fullmatch('[0-9a-f]{32}', sid) or path in ('/alerts', '/citizen/reports'):
        return {'statusCode': 403, 'body': '{"message":"Open a judge demo session."}'}
    token = session.set(sid)
    try:
        # Use the session as the simulated reporter. Never persist a visitor IP.
        area = headers.get('x-area-id')
        if path == '/warroom/state' and area in registry():
            from .local import maintain
            maintain(area)
        return api.handler(event, context)
    finally:
        session.reset(token)
