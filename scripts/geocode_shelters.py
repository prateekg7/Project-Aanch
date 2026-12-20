"""Cache Photon candidates for manual review. Never publish API results directly."""
import argparse
import json
import os
import re
import time
from pathlib import Path

import requests

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / ".local/geocodes"
PUBLIC = "https://photon.komoot.io/api/"


def candidates(features):
    for feature in features:
        prop = feature["properties"]
        if prop.get("countrycode") != "IN" or prop.get("type") != "house":
            continue
        if prop.get("osm_type") not in ("N", "W", "R"):
            continue
        lng, lat = feature["geometry"]["coordinates"]
        if not (6 <= lat <= 38 and 68 <= lng <= 98):
            continue
        kind = {"N":"node", "W":"way", "R":"relation"}[prop["osm_type"]]
        yield dict(osm=kind+"/"+str(prop["osm_id"]), lat=lat, lng=lng,
                   details={k:prop.get(k) for k in ("name","city","state","street","postcode","osm_value")})


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--limit", type=int, default=25)
    parser.add_argument("--endpoint", default=os.getenv("PHOTON_URL", PUBLIC))
    parser.add_argument("--pattern", default=".")
    args = parser.parse_args()
    if args.endpoint == PUBLIC and not 1 <= args.limit <= 50:
        parser.error("Use a private Photon instance for a full import")
    CACHE.mkdir(exist_ok=True, parents=True)
    count = 0
    for p in json.loads((ROOT/"frontend/src/shelters.json").read_text())["places"]:
        if p["lat"] is not None or not re.search(args.pattern, p["name"] or p["address"], re.I):
            continue
        fields = [p["name"] or p["address"], p["city"], p["state"], "India"]
        if args.endpoint != PUBLIC and p["name"] and p["address"]:
            fields.insert(1, p["address"])
        q = ", ".join(fields)
        if re.search(r"\d{10}|@", q):
            continue
        path = CACHE / (p["id"].replace("/", "-")+".json")
        if path.exists() and json.loads(path.read_text())["query"] == q:
            continue
        if count >= args.limit:
            break
        if count:
            time.sleep(3 if args.endpoint == PUBLIC else .2)
        count += 1
        response = requests.get(args.endpoint, params=dict(q=q,limit=5,lang="en"),
                                headers={"User-Agent":"SheetLaharSanta/1.0 shelter-directory-review"}, timeout=25)
        response.raise_for_status()
        matches = list(candidates(response.json()["features"]))
        path.write_text(json.dumps(dict(query=q, matches=matches),ensure_ascii=False))
        print(p["id"], len(matches), flush=True)


if __name__ == "__main__":
    main()
