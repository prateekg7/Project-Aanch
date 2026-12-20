"""Single-use live handoffs. Only the opposite party receives the PIN."""
import secrets
from .domain_common import check


def issue():
    return {'pin': f'{secrets.randbelow(10000):04d}'}


def verify(ticket, supplied, now):
    check(ticket is not None, 409, 'No open handoff.')
    check(now >= ticket.get('locked_until', 0), 429, 'Try again in ten minutes.')
    if isinstance(supplied, str) and supplied.isascii() and secrets.compare_digest(ticket['pin'], supplied):
        return True
    # Return a result rather than raising so the failed attempt commits.
    ticket['attempts'] = ticket.get('attempts', 0) + 1
    if ticket['attempts'] >= 5:
        ticket.update(attempts=0, locked_until=now + 600)
    return False


def desk(s, user, now):
    from .santa import pledge_deadline
    hubs = [dict(id=p['assignment_id'], label=p['kit_id'][-8:].upper(),
                 hub=s['hubs'][p['drop_hub_id']]['name'])
            for p in s['pledges'].values() if p.get('ticket') and p['status']=='ACTIVE'
            and p['santa_id'] != user and now < pledge_deadline(s,p)]
    stops = [dict(route=l['id'][-8:].upper(), name=stop['name'], pin=stop['ticket']['pin'])
             for l in s['leases'].values() if l['status']=='PICKED_UP' and l['runner_id'] != user
             for stop in l['stops'] if stop.get('ticket') and not stop.get('delivered_at')]
    return dict(hubs=hubs, stops=stops)
