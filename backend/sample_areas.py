"""Illustrative city centres and fictional dispatch points for the local demo."""
import csv
import re
from pathlib import Path


def sample_areas():
    path = Path(__file__).with_name("config") / "sample-cities.csv"
    with path.open(encoding="utf-8") as source:
        for row in csv.DictReader(source):
            lat, lng = float(row["lat"]), float(row["lng"])
            city = row["city"]
            # Keep the island exercises compact. These are not service addresses.
            scale = .002 if city in {"Kavaratti", "Diu", "Sri Vijaya Puram"} else .013
            def site(key, name, x, y, **data):
                return dict(id=key, name=name, lat=round(lat+y*scale, 5),
                            lng=round(lng+x*scale, 5), **data)

            zones = [
                ("Hospital gate", 0, -2, "OPEN_AIR"),
                ("Market entrance", -1, -1, "OPEN_AIR"),
                ("Transit stand", 1, 2, "OPEN_AIR"),
                ("Roadside camp", 2, 0, "TENT"),
                ("North Rain Basera", 0, 1, "RAIN_BASERA"),
                ("South Rain Basera", 1, -1, "RAIN_BASERA"),
            ]
            yield dict(
                id=re.sub(r'[^a-z0-9]+', '-', city.lower()), name=city, state=row["state"],
                lat=lat, lng=lng, sample=True, aliases=row["aliases"],
                zones=[site(f"z{i}", name, x, y, exposure_type=kind, needed_kits=10,
                            covered_kits=8 if kind=="RAIN_BASERA" else 0)
                       for i,(name,x,y,kind) in enumerate(zones,1)],
                hubs=[site("h1", "South collection hub", 0, -1.5, available_qty=24),
                      site("h2", "Central collection hub", .5, .5, available_qty=18)],
                dispatch={"source":"SIMULATED"})
