import json
import unittest
from collections import Counter

from scripts.build_directory import TARGET, listing
from scripts.shelter_merge import merge, apply_reviews


class ShelterTests(unittest.TestCase):
    def test_state_totals_reconcile_with_city_reports(self):
        data = json.loads(TARGET.with_name("shelters.json").read_text())
        totals = Counter()
        for report in data["reports"]:
            totals[report["state"]] += report["count"]
        self.assertEqual(dict(totals), {s["state"]: s["count"] for s in data["states"]})
        self.assertEqual(set(totals), {p["state"] for p in data["places"]})

    def test_public_records_and_osm_links(self):
        osm = {p["id"]: p for p in json.loads(TARGET.read_text())["places"]}
        places = json.loads(TARGET.with_name("shelters.json").read_text())["places"]
        self.assertEqual(len(places), len({p["id"] for p in places}))
        linked = set()
        for p in places:
            self.assertFalse(set(p) - set("id source refs city state name kind address category scheme lat lng osmIds reviewed institution".split()))
            self.assertIn(p["kind"], ("night", "rain"))
            self.assertTrue(p["refs"])
            self.assertEqual(p["lat"] is None, p["lng"] is None)
            if p["lat"] is not None:
                self.assertTrue(6 <= p["lat"] <= 38 and 68 <= p["lng"] <= 98)
            for key in p["osmIds"]:
                self.assertNotIn(key, linked)
                if p.get("reviewed"):
                    self.assertRegex(key, r"^(node|way|relation)/[0-9]+$")
                else:
                    self.assertNotEqual(osm[key]["kind"], "ngo")
                linked.add(key)

    def test_same_site_different_groups_and_ambiguous_osm(self):
        record = dict(id="a", ref="1", source="nulm", name="Night shelter",
                      state="Delhi", city="Delhi", category="Women",
                      address="Station Rd", lat=28.6, lng=77.2)
        duplicate = dict(record, id="b", ref="2", address="Station Road")
        other = dict(record, id="c", ref="3", category="Men")
        point = dict(record, kind="night", id="way/1")
        office = dict(point, kind="ngo", id="way/2")
        places = merge([record, duplicate, other], [point])
        self.assertEqual([p["refs"] for p in places], [["1", "2"], ["3"]])
        self.assertFalse(any(p["osmIds"] for p in places))
        self.assertEqual(merge([record], [point, office])[0]["osmIds"], ["way/1"])

    def test_geocoder_cannot_attach_to_changed_or_reused_records(self):
        identity = dict(id="a", name="House", city="Delhi", state="Delhi", category="General", address="Road")
        review = dict(identity=identity, osm="way/123", lat=28.6, lng=77.2, evidence="Matched building")
        place = dict(identity, lat=None, lng=None, osmIds=[])
        with self.assertRaises(ValueError):
            apply_reviews([dict(place,address="Other")], [review], [])
        with self.assertRaises(ValueError):
            apply_reviews([place], [review], [dict(id="way/123",kind="ngo")])
        apply_reviews([place], [review], [])
        self.assertTrue(place["reviewed"])
        with self.assertRaises(ValueError):
            apply_reviews([place], [review], [])

    def test_conflicting_osm_tags(self):
        for tags in ({"tourism": "motel"}, {"building": "roof"},
                     {"shelter_type": "gazebo"}, {"shelter_type": "public_transport"}):
            self.assertIsNone(listing(dict(type="node", id=1, lat=28, lon=77,
                                           tags=dict(tags, name="Night Shelter"))))

    def test_campus_boundaries_match_municipal_records_without_exact_pins(self):
        sites = json.loads(TARGET.with_name("campuses.json").read_text())
        places = {p['id']:p for p in json.loads(TARGET.with_name('shelters.json').read_text())['places']}
        seen = set()
        for site in sites:
            self.assertEqual(site['boundary'][0],site['boundary'][-1])
            self.assertTrue(all(12.9 < lat < 13.2 and 80.1 < lng < 80.4 for lat,lng in site['boundary']))
            for row in site['members']:
                self.assertNotIn(row['id'],seen)
                seen.add(row['id'])
                record = places[row['id']]
                self.assertEqual(record['source'],'gcc')
                self.assertIsNone(record['lat'])
                self.assertEqual({k:record[k] for k in row},row)
