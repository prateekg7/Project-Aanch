"""Private invite-only draws, completely separate from relief stock."""
from secrets import SystemRandom, token_urlsafe
from .domain_common import check, number, record


def match(members, previous):
    """Repair unmatched assignments via augmenting paths, retaining valid pairs."""
    rng = SystemRandom()
    owners = {receiver:giver for giver,receiver in previous.items()
              if giver in members and receiver in members}
    choices = {}
    for giver, profile in members.items():
        choices[giver] = [other for other in members if other != giver
                          and other not in profile['skip'] and giver not in members[other]['skip']]
        rng.shuffle(choices[giver])
        choices[giver].sort(key=lambda receiver:receiver in owners)

    def assign(giver, seen):
        for receiver in choices[giver]:
            if receiver in seen:
                continue
            seen.add(receiver)
            if receiver not in owners or assign(owners[receiver], seen):
                owners[receiver] = giver
                return True
        return False

    missing = list(members.keys() - set(owners.values()))
    rng.shuffle(missing)
    if not all(assign(giver,set()) for giver in missing):
        return {}
    return {giver:receiver for receiver,giver in owners.items()}


def view(s,user):
    result=[]
    for code,c in s.get('exchanges',{}).items():
        members=c['members']
        if user not in members:
            continue
        mine=members[user]
        target=members.get(c['draw'].get(user))
        result.append(dict(code=code, budget=c['budget'], owner=c['owner']==user, name=mine['name'],
                           wish=mine['wish'], members=[p['name'] for p in members.values()],
                           skip=[members[k]['name'] for k in mine['skip'] if k in members],
                           recipient=dict(name=target['name'],wish=target['wish']) if target else None,
                           revision=c['revision']))
    return result


def act(s,b,user):
    groups=s.setdefault('exchanges',{})
    action=b.get('action')
    code=b.get('code')
    if action in ('create','join'):
        check(len(view(s,user))<5,409,'Leave a circle before joining another.')
        name=b.get('name')
        check(isinstance(name,str) and 1<=len(name.strip())<=30,400,'Choose a nickname.')
        if action=='create':
            code=token_urlsafe(12)
            groups[code]=dict(owner=user,members={},budget=number(b.get('budget'),1,100000,'budget',True),
                              draw={},revision=0)
        group=record(groups,code,'Circle')
        members=group['members']
        check(not group['draw'] and len(members)<40 and user not in members,409,'Circle closed or already joined.')
        check(all(p['name'].casefold()!=name.strip().casefold() for p in members.values()),409,'Nickname taken.')
        members[user]=dict(name=name.strip(),wish='',skip=[])
    else:
        group=record(groups,code,'Circle')
        members=group['members']
        check(user in members,403,'Join first.')
        check(b.get('revision')==group['revision'],409,'Circle changed. Refresh before continuing.')
        if action=='save':
            wish=b.get('wish')
            skip=b.get('skip')
            check(isinstance(wish,str) and len(wish)<=240,400,'Shorten the wishlist.')
            check(not group['draw'] and isinstance(skip,list) and len(skip)<=40,409,'Draw already complete.')
            members[user].update(wish=wish,skip=[k for k,p in members.items() if p['name'] in skip])
        elif action=='draw':
            check(group['owner']==user and not group['draw'],403,'Only the host may start the draw.')
            check(len(members)>=3,409,'Invite at least three people.')
            result=match(members,{})
            check(result,409,'No valid draw. Review the exclusions.')
            group['draw']=result
        else:
            check(action=='leave',400,'Unknown action.')
            del members[user]
            if not members:
                del groups[code]
            else:
                if group['owner']==user:
                    group['owner']=next(iter(members))
                for profile in members.values():
                    profile['skip']=[k for k in profile['skip'] if k in members]
                if group['draw']:
                    group['draw']=match(members,group['draw']) if len(members)>=3 else {}
    group['revision']+=1
    return {'circles':view(s,user)}
