"""Build the read-only public shelter dataset from cached official reports."""
from collections import Counter
from datetime import datetime, timezone
import json
from pathlib import Path
import re

from scripts.fetch_shelters import CACHE, NULM, MAP, DELHI, CHENNAI, cities, parse, city_name
from scripts.shelter_merge import merge, normal, apply_reviews

SRC = Path(__file__).resolve().parents[1]/"frontend/src"


def clean(value):
    return " ".join(value.split()).strip(" ,.")


def text(element):
    return clean(element.get_text(" ", strip=True))


def record(source, ref, city, state, name, address, category, coords=(None,None)):
    return dict(id=source+"/"+ref,source=source,ref=ref,city=city,state=state,
                kind="rain" if source=="dusib" or re.search(r"rain\s*baser|रैन",name,re.I) else "night",
                name=name,address=address,category=category,lat=coords[0],lng=coords[1])


def delhi():
    markup=(CACHE/"map.html").read_text(errors="replace")
    points={}
    for x,y,code,name in re.findall(
            r"""lat:\s*([\d.-]+),\s*lng:\s*([\d.-]+),\s*title: '([\w-]+)'[^{}]+\{\s*content: '<p><strong>(.*?)</strong>""",markup):
        lat,lng=sorted((float(x),float(y)))
        if 28.4<=lat<=28.89 and 76.83<=lng<=77.36:
            points[code]=(normal(name),lat,lng)
    if not points:
        raise ValueError("No DUSIB map points parsed")
    group=""
    for row in parse(CACHE/"delhi.html").select("tr"):
        cells=row.find_all("td",recursive=False)
        if len(cells)==1:
            group=text(cells[0]).title()
        link=row.select_one('a[onclick*="spop"]')
        if not link or len(cells)<4 or group=="Summer Shelters":
            continue
        code=text(cells[1])
        place=text(link)
        ref=code
        point=points.get(code)
        coords=point[1:] if point and point[0]==normal(place) else (None,None)
        yield record("dusib",ref,"Delhi","Delhi",place,"",group,coords)


def chennai():
    table=next(t for t in parse(CACHE/"chennai.html").select("table") if "Address of the Shelter" in t.text)
    for row in table.select("tr"):
        cells=[text(c) for c in row.select("td")]
        if len(cells)>=6 and cells[0].isdigit():
            # The zone column can span rows. Never publish personal contact columns.
            yield record("gcc",cells[0],"Chennai","Tamil Nadu","",cells[-4],cells[-3])


def national():
    states={text(o):o["value"] for o in parse(CACHE/"form.html").select("#ddl_State option")}
    summary=[]
    reports=[]
    records=[]
    for row in parse(CACHE/"india.html").select("#gv_state_Details tr"):
        fields=[text(c) for c in row.select("td")]
        if not fields or not fields[0].isdigit():
            continue
        state=fields[1]
        code=states[state]
        state={"NCT of Delhi":"Delhi","J& K":"Jammu and Kashmir"}.get(state,state)
        total=int(fields[2])
        summary.append(dict(state=state,count=total))
        page=CACHE/f"state-{code}.html"
        if not page.exists():
            raise ValueError("Missing state report: "+state)
        entries=list(cities(parse(page)))
        if sum(n for n,*_ in entries)!=total:
            raise ValueError("Inconsistent state report: "+state)
        for count,raw,target in entries:
            name=clean(raw)
            city=city_name(name)
            reports.append(dict(state=state,city=city,unit=name,count=count))
            key=code+"-"+target.split("$")[1]
            detail=CACHE/f"city-{key}.html"
            if not detail.exists() or city in ("Chennai","Delhi"):
                continue
            doc=parse(detail)
            rows=doc.select("#gv_ShelterDetails tr")[1:]
            if text(doc.select_one("#lbl_cityName"))!=name or len(rows)!=count:
                raise ValueError(f"Changed report for {name}. Refresh the state and city together.")
            for item in rows:
                num,title,_,category,address,scheme=[text(c) for c in item.select("td")]
                address=re.sub(r"^0+\s+", "",address)
                address=re.sub(r"\b\d{10,}\b", "",address).strip()
                if not title and not address:
                    continue
                location=record("nulm",key+"-"+num,city,state,title,address,category)
                location["scheme"]=scheme
                records.append(location)
    national_total=int(text(parse(CACHE/"india.html").select("#gv_state_Details tr")[-1].select("td")[2]))
    if sum(item["count"] for item in summary)!=national_total:
        raise ValueError("State figures do not match national total")
    return summary,reports,records


def main():
    summary,reports,records=national()
    records.extend(delhi())
    records.extend(chennai())
    osm=json.loads((SRC/"directory.json").read_text())
    places=merge(records,osm["places"])
    reviews=json.loads(Path(__file__).with_name("reviewed_locations.json").read_text())
    apply_reviews(places,reviews,osm["places"])
    data=dict(date=datetime.fromtimestamp((CACHE/"india.html").stat().st_mtime,timezone.utc).date().isoformat(),
              sources=dict(nulm=NULM,dusib=DELHI,gcc=CHENNAI,map=MAP),
              states=summary,reports=reports,places=places)
    path=SRC/"shelters.json"
    if not summary or not reports or not all(any(p["source"]==s for p in places) for s in ("nulm","gcc","dusib")):
        raise ValueError("Missing source data")
    if path.exists() and len(places)<len(json.loads(path.read_text())["places"])*.9:
        raise ValueError("Unexpected loss of listings. Review before replacing the snapshot.")
    tmp=path.with_suffix(".tmp")
    tmp.write_text(json.dumps(data,ensure_ascii=False,separators=(',',':'))+'\n')
    tmp.replace(path)
    print(len(summary),"states/UTs,",len(reports),"urban bodies,",len(records),"records,",len(places),"unique,",
          Counter(p["source"] for p in places),sum(p["lat"] is not None for p in places),"mapped,",
          sum(len(p["osmIds"]) for p in places),"OSM joins")


if __name__=="__main__":
    main()
