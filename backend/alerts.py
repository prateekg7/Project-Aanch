"""SNS double opt-in. Addresses come exclusively from gateway-verified ID claims."""
import os
from .domain_common import check, fog_warning
from .service import transaction


def subscribe(area, claims, body):
    from .cloud_events import client, topic_name
    audience = body.get('audience')
    check(audience in ('santa','runner') and body.get('consent') is True,400,'Confirm email alerts.')
    email = claims.get('email')
    check(claims.get('token_use')=='id' and str(claims.get('email_verified')).lower()=='true'
          and email and claims.get('sub'),403,'Verify your sign-in email first.')
    check(os.getenv('TOPIC_PREFIX'),503,'Email alerts require the hosted service.')
    user = claims['sub']

    from uuid import uuid4
    request_id=uuid4().hex
    def reserve(s, now):
        check(s['meta'].get('live'),400,'Live operations only')
        prefs = s.setdefault('alerts',{})
        key = audience+'-'+user
        check(now >= prefs.get(key,{}).get('retry',0),429,'Check your inbox before requesting another email.')
        check(sum(p.get('retry',0)>now for p in prefs.values())<30,429,'Too many requests. Try later.')
        previous=prefs.get(key)
        prefs[key]={'retry':now+900,'request':request_id}
        return previous
    previous=transaction(area,reserve)
    try:
        sns = client('sns')
        name = topic_name(os.environ['TOPIC_PREFIX'],area,audience,user if audience=='santa' else '')
        arn = sns.create_topic(Name=name)['TopicArn']
        sns.subscribe(TopicArn=arn,Protocol='email',Endpoint=email)
    except Exception:
        def rollback(s, now):
            prefs=s.get('alerts',{})
            key=audience+'-'+user
            if prefs.get(key,{}).get('request')==request_id:
                if previous is None:
                    prefs.pop(key)
                else:
                    prefs[key]=previous
        transaction(area,rollback)
        raise
    return {'requested':True}


def fog_notice(area, publish):
    from uuid import uuid4
    request_id = uuid4().hex
    def reserve(s,now):
        alerts=s.get('alerts',{})
        if not any(k.startswith('runner-') for k in alerts):
            return
        cfg=s['settings']['dispatch']
        warning=fog_warning(s,now)
        if not warning and cfg['cutoff_at']>now+3600:
            return
        if now<alerts.get('notice',{}).get('after',0):
            return
        alerts['notice']={'after':now+3600,'request':request_id}
        return s['meta']['area']['name']+' · '+(warning or 'Less than one hour to dispatch cutoff. Check your route before leaving.')
    message=transaction(area,reserve)
    if message:
        try:
            publish(area,'runner',message)
        except Exception:
            def rollback(s, now):
                alerts = s.get('alerts', {})
                if alerts.get('notice', {}).get('request') == request_id:
                    alerts.pop('notice')
            transaction(area, rollback)
            raise
