"""Deterministic matching for the public directory. No access to dispatch storage."""
import math
import re
import unicodedata


def normal(value):
    text = unicodedata.normalize("NFKC", value).casefold()
    text = re.sub(r"\brd\b", "road", text)
    text = re.sub(r"\bsec\b", "sector", text)
    return re.sub(r"[\W_]+", " ", text).strip()


def metres(a, b):
    if a["lat"] is None or b["lat"] is None:
        return math.inf
    scale = math.cos(math.radians(a["lat"]))
    return 111195 * math.hypot(a["lat"]-b["lat"], (a["lng"]-b["lng"])*scale)


def match_osm(place, osm):
    """Require corroboration for proximity. Do not merge adjacent anonymous shelters."""
    if osm["kind"] == "ngo":
        return False
    # GCC entry 19, ward 59, NSC Bose Road near Broadway. OSM identifies
    # the municipal men's shelter on the same road, ward and operator.
    if (place["source"] == "gcc" and "nsc bose road" in normal(place["address"])
            and place["city"] == "Chennai" and normal(place["category"]) == "men"
            and osm["id"] == "way/1188619727"
            and metres(osm, {"lat": 13.088091, "lng": 80.2842174}) <= 50):
        return True
    distance = metres(place, osm)
    if distance > 60:
        return False
    address = normal(osm["address"])
    if len(address) >= 12 and address == normal(place["address"]):
        return True
    name = normal(place["name"])
    generic = {"night shelter", "rain basera", "shelter for urban homeless", "shelter for homeless men"}
    return distance <= 12 or (name not in generic and name == normal(osm["name"]))


def merge(records, osm):
    # Group identical directory records, retaining separate floors and user groups.
    unique = {}
    for record in records:
        fields = ("state", "city", "name", "address", "category")
        key = tuple(normal(record[k]) for k in fields)
        prior = unique.get(key)
        if prior and metres(record,prior) > 80 and None not in (prior["lat"],record["lat"]):
            key += (record["id"],)
            prior = unique.get(key)
        if not prior:
            unique[key] = dict(record, refs=[record["ref"]], osmIds=[])
        else:
            prior["refs"].append(record["ref"])
            if prior["lat"] is None:
                prior.update(lat=record["lat"],lng=record["lng"])
    places = list(unique.values())
    for point in osm:
        if point["kind"] == "ngo":
            continue
        candidates = [p for p in places if match_osm(p, point)]
        if len(candidates) == 1:
            place = candidates[0]
            place["osmIds"].append(point["id"])
            if place["lat"] is None:
                place.update(lat=point["lat"],lng=point["lng"])
    for place in places:
        del place["ref"]
    return places


def apply_reviews(places, reviews, directory):
    """Apply only manually reviewed, identity-bound coordinates, never a best guess."""
    by_id = {p["id"]: p for p in places}
    used = {key for p in places for key in p["osmIds"]}
    offices = {p["id"] for p in directory if p["kind"] == "ngo"}
    for review in reviews:
        identity = review["identity"]
        place = by_id.get(identity["id"])
        if (set(identity) != {"id","city","state","name","address","category"}
                or not place or any(place[k] != v for k,v in identity.items())):
            raise ValueError(f"Listing changed, review again: {identity['id']}")
        osm = review["osm"]
        if (place["lat"] is not None or osm in used or osm in offices
                or not re.fullmatch(r"(node|way|relation)/[0-9]+",osm)
                or not review["evidence"].strip()
                or not (6 <= review["lat"] <= 38 and 68 <= review["lng"] <= 98)):
            raise ValueError(f"Conflicting map review: {osm}")
        used.add(osm)
        place["osmIds"].append(osm)
        place.update(lat=review["lat"],lng=review["lng"],reviewed=True,
                     institution=review.get("institution") is True)
