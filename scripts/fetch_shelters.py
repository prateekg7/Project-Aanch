"""Read the public DAY-NULM report via its state selector and city drill-down."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import argparse
import threading
import time

from bs4 import BeautifulSoup
import requests

CACHE = Path(__file__).resolve().parents[1] / '.local/shelter-source'
NULM = 'https://nulm.gov.in/SUH/SUH_Rept_City_Shelter_Details.aspx'
DELHI = 'https://delhishelterboard.in/occupancy-report/'
MAP = 'https://delhishelterboard.in/night-shelter/map/'
CHENNAI = 'https://portal.chennaicorporation.gov.in/gcc/night-shelter/'
worker = threading.local()


def parse(path):
    return BeautifulSoup(path.read_bytes(), 'html.parser')


def fetch(name, url, selector, form=None):
    path = CACHE / (name+'.html')
    if path.exists():
        return parse(path)
    if not hasattr(worker,'session'):
        worker.session = requests.Session()
    time.sleep(1)
    with worker.session.request('POST' if form else 'GET', url, data=form,
                                timeout=120, stream=True) as response:
        response.raise_for_status()
        raw=bytearray()
        # City pages repeat the entire state grid below the requested table.
        for block in response.iter_content(8192):
            raw.extend(block)
            if selector=='#gv_ShelterDetails':
                start=raw.find(b'id="gv_ShelterDetails"')
                if start>=0 and (end:=raw.find(b'</table>',start))>=0:
                    del raw[end+8:]
                    break
    doc = BeautifulSoup(bytes(raw), 'html.parser')
    if not doc.select_one(selector):
        raise ValueError(f'Missing {selector} on {name}')
    tmp=path.with_suffix('.tmp')
    tmp.write_bytes(raw)
    tmp.replace(path)
    print(name, len(raw), flush=True)
    return doc


def fields(doc):
    values={i['name']:i.get('value','') for i in doc.select('input[type=hidden][name]')}
    for i in doc.select('select'):
        values[i['name']]=(i.select_one('option[selected]') or i.option)['value']
    return values


def cities(doc):
    for link in doc.select('#gv_City_Details a[title="Click for Shelters Details"]'):
        if int(link.text):
            target=link['href'].split("'")[1]
            yield int(link.text),link.find_parent('tr').select_one('a').get_text(strip=True),target


def download(job):
    try:
        fetch(*job)
    except (requests.RequestException, ValueError) as exc:
        print('Failed',job[0],str(exc)[:120],flush=True)


ALIASES = {
           "Dharmsala":"Dharamshala","Raurkela":"Rourkela","Gulbarga":"Kalaburagi",
           "Guwahati (M. Corp.)":"Guwahati","Agartala Municipal Corporation":"Agartala",
           "Coimbatore North":"Coimbatore","Hardwar":"Haridwar",
           "Dhanbad-Cum-Kenduadih-Cum-Jagata":"Dhanbad",
           "Hubli":"Hubballi","Mangalore":"Mangaluru","Mysore":"Mysuru",
           "Ahmadabad City":"Ahmedabad", "DUSIB":"Delhi", "GHMC":"Hyderabad",
           "GMC":"Guwahati","Greater Mumbai":"Mumbai","Gurgaon":"Gurugram",
           "Port Blair":"Sri Vijaya Puram","PRAYAGRAJ":"Prayagraj"}


def city_name(name):
    import re
    if name.startswith("Bangalore"):
        return "Bengaluru"
    return ALIASES.get(name, re.sub(r" (City|\(Urban\)|\(NAC\)|Urban)$","",name))


def main():
    from backend.areas import registry
    covered={area['name'].casefold() for area in registry().values()}
    parser=argparse.ArgumentParser()
    parser.add_argument('--min-count',type=int,default=6,help='Fetch cities reporting at least this many shelters')
    parser.add_argument('--max-count',type=int,default=10000)
    parser.add_argument('--cities-only',action='store_true')
    parser.add_argument('--workers',type=int,choices=[1,2,3],default=2)
    args=parser.parse_args()
    CACHE.mkdir(exist_ok=True, parents=True,mode=0o700)
    doc=fetch('form',NULM,'#ddl_State')
    params=dict(fields(doc),Button1='Show')
    nation=fetch('india',NULM,'#gv_state_Details',params)
    reported={a.text.strip() for a in nation.select('[id^=gv_state_Details_lbl_State_Name_]')}
    states=[o['value'] for o in doc.select('#ddl_State option') if o.text.strip() in reported]
    with ThreadPoolExecutor(max_workers=args.workers) as pool:
        jobs=[(name,url,selector) for name,url,selector in [
            ('map',MAP,'script'),('delhi',DELHI,'a[onclick*="spop"]'),('chennai',CHENNAI,'table')]]
        jobs.extend((f'state-{code}',NULM,'#gv_City_Details',dict(params,ddl_State=code)) for code in states)
        if not args.cities_only:
            list(pool.map(download,jobs))
        jobs=[]
        for code in states:
            path=CACHE/f'state-{code}.html'
            if not path.exists() or code=='7': # prefer Delhi's municipal inventory
                continue
            page=parse(path)
            entries=list(cities(page))
            largest=max(entries, default=None)
            for count,city,target in entries:
                name=f"city-{code}-{target.split('$')[1]}"
                wanted=(count>=args.min_count or city_name(city).casefold() in covered
                        or (count,city,target)==largest)
                if wanted and count<=args.max_count and not (code=='33' and city.lower().startswith('chennai')):
                    jobs.append((count,name,dict(fields(page),__EVENTTARGET=target,__EVENTARGUMENT='')))
        list(pool.map(download,[(name,NULM,'#gv_ShelterDetails',payload)
                                for _,name,payload in sorted(jobs,reverse=True)]))


if __name__=='__main__':
    main()
