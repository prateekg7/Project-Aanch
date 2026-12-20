"""HTTP API v2 entry point. Internal commands have no public route."""
import base64
import hashlib
import hmac
import json
import os
import re
import time
from .domain_common import DomainError
from .service import invoke, list_areas

ROUTES = {
    '/volunteer': ('POST','APPLICANT'),
    '/volunteer/review': ('POST','COORDINATOR'),
    '/alerts': ('POST','MEMBER'),
    '/handoff': ('POST','COORDINATOR'),
    '/duty': ('POST','COORDINATOR'),
    '/checkin': ('POST','RUNNER'),
    '/checkin/resolve': ('POST','COORDINATOR'),
    '/entrances': ('GET','CITIZEN'),
    '/entrances/closed': ('POST','CITIZEN'),
    '/entrances/propose': ('POST','RUNNER'),
    '/entrances/review': ('POST','COORDINATOR'),
    '/areas': ('GET','PUBLIC'),
    '/warroom/state': ('GET','COORDINATOR RUNNER'),
    '/settings': ('POST','COORDINATOR'),
    '/simulator/trigger': ('POST','COORDINATOR'),
    '/citizen/reports': ('POST','MEMBER'),
    '/citizen/pin': ('POST','CITIZEN'),
    '/citizen/verify': ('POST','COORDINATOR'),
    '/santa/hubs': ('GET','SANTA'),
    '/santa/my-assignment': ('GET','SANTA'),
    **{f'/santa/{action}': ('POST','SANTA') for action in ('draw','confirm','dropout','standby','exchange')},
    '/runner/my-lease': ('GET','RUNNER'),
    **{f'/runner/{action}': ('POST','RUNNER') for action in ('optimize','claim','pickup','deliver','release')},
}


def demo_enabled():
    return os.environ.get('ENABLE_DEMO_AUTH', 'false').lower() == 'true'


def identity(context, headers, roles):
    if roles == 'CITIZEN':
        if demo_enabled() and os.getenv('JUDGE_TABLE'):
            from .judge import session
            return 'CITIZEN', session.get()
        address = context['http']['sourceIp']
        salt = os.environ['PIN_SALT'].encode()
        bucket = int(time.time()) // 86400
        return 'CITIZEN', hmac.new(salt, f'{bucket}:{address}'.encode(), hashlib.sha256).hexdigest()
    claims = context.get('authorizer', {}).get('jwt', {}).get('claims', {})
    if roles == 'MEMBER':
        subject = claims.get('sub')
        if not isinstance(subject, str) or not subject or claims.get('token_use') != 'id':
            raise DomainError(401, 'Sign in to save reports.')
        # Gateway authenticates the ID token. Never accept a user ID from the request.
        scope = headers.get('x-area-id', '')
        owner = hmac.new(os.environ['PIN_SALT'].encode(),
                         f'member:{scope}:{subject}'.encode(), hashlib.sha256).hexdigest()
        return 'MEMBER', owner
    if claims.get('sub'):
        raw = claims.get('cognito:groups', [])
        groups = re.findall(r'[^,\[\]\s"\']+', raw) if isinstance(raw, str) else raw
        for role in roles.split():
            if role=='APPLICANT':
                continue
            if role in groups:
                return role, claims['sub']
        if roles=='SANTA' and claims.get('token_use')=='id' and str(claims.get('email_verified')).lower()=='true':
            return 'SANTA',claims['sub']
        if ('RUNNER' in roles or roles=='APPLICANT') and claims.get('token_use')=='id' and str(claims.get('email_verified')).lower()=='true':
            return 'APPLICANT',claims['sub']
        raise DomainError(403,'Your account does not have access to this action.')
    if demo_enabled():
        role = headers.get('x-demo-role','')
        user = headers.get('x-demo-user-id', f'demo-{role.lower()}')
        if role in roles.split() and re.fullmatch(r'[a-zA-Z0-9_-]{1,80}', user):
            return role, user
    raise DomainError(401,'Sign in with the required role.')


def process(event):
    path = event.get('rawPath','').rstrip('/') or '/'
    context = event.get('requestContext', {})
    method = context.get('http', {}).get('method')
    if path not in ROUTES:
        raise DomainError(404,'Endpoint not found.')
    expected, roles = ROUTES[path]
    if method != expected:
        raise DomainError(405,'Method not allowed.')
    headers = {k.lower():v for k,v in (event.get('headers') or {}).items()}
    if path == '/areas' and (event.get('queryStringParameters') or {}).get('view') == 'impact':
        from .impact import public_counts
        from .service import store
        return public_counts(store(), list_areas())
    if path == '/areas' and (event.get('queryStringParameters') or {}).get('view') == 'surge':
        from .impact import surge_watch
        from .service import store
        return surge_watch(store(), list_areas())
    if path == '/areas' and headers.get('x-area-id'):
        from .service import city_conditions
        return {'conditions':city_conditions(headers['x-area-id'])}
    if path == '/areas':
        return {'areas':[{k:a[k] for k in ('id','name','state','lat','lng','sample','aliases','live') if k in a} for a in list_areas()]}
    role, user = identity(context,headers,roles)
    data = event.get('body') or '{}'
    if len(data) > 65536:
        raise DomainError(413,'Request is too large.')
    try:
        if event.get('isBase64Encoded'):
            data = base64.b64decode(data,validate=True)
        body = json.loads(data, parse_constant=lambda value: (_ for _ in ()).throw(ValueError(value)))
    except (UnicodeError,ValueError,RecursionError):
        raise DomainError(400,'Expected a JSON object.') from None
    if not isinstance(body,dict):
        raise DomainError(400,'Expected a JSON object.')
    area = headers.get('x-area-id','')
    if path == '/alerts':
        from .alerts import subscribe
        return subscribe(area,context['authorizer']['jwt']['claims'],body)
    if path == '/simulator/trigger':
        from .simulator import simulate
        if not demo_enabled():
            raise DomainError(403,'Simulations require a demo deployment.')
        return simulate(area,body.get('action'))
    return invoke(area,path,body,role,user)


def handler(event, context):
    # API Gateway applies the configured origin allowlist to this empty response.
    if event.get('requestContext', {}).get('http', {}).get('method') == 'OPTIONS':
        return {'statusCode':204, 'body':''}
    try:
        payload, status = process(event), 200
    except DomainError as exc:
        payload, status = {'message':exc.message,'error':exc.message,**exc.details}, exc.status
    except Exception as exc:
        print(json.dumps({'event':'request_failed','exception':type(exc).__name__,
                          'request_id':getattr(context,'aws_request_id','local')}))
        payload, status = {'message':'Request could not be completed.'}, 500
    print(json.dumps({'event':'request','route':event.get('rawPath') if event.get('rawPath') in ROUTES else 'unknown','status':status}))
    return {'statusCode':status, 'headers':{'Content-Type':'application/json','Cache-Control':'no-store'},
            'body':json.dumps(payload,allow_nan=False)}
