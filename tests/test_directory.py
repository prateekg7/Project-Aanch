import json
import re
import unittest
from pathlib import Path

from scripts.build_directory import extract, listing, TARGET

SRC=Path(__file__).resolve().parents[1]/'frontend'/'src'


class DirectoryTests(unittest.TestCase):
    def test_non_service_locations_do_not_enter_the_directory(self):
        for name in ['Private residence','Night Shelter Borewell Pump','RAIN BASERA LINE HOTEL','Bus shelter','']:
            self.assertIsNone(listing(dict(type='node',id=1,lat=28,lon=77,
                tags={'name':name,'social_facility':'shelter','social_facility:for':'homeless'})))

    def test_directory_has_only_public_listing_fields(self):
        data=json.loads(TARGET.read_text())
        places=data['places']
        self.assertEqual({p['kind'] for p in places},{'rain','night','ngo'})
        self.assertEqual(len({p['id'] for p in places}),len(places))
        for p in places:
            self.assertEqual(set(p),{'id','name','kind','lat','lng','address','hours'})
            self.assertRegex(p['id'],r'^(node|way|relation)/[0-9]+$')

    def test_partial_overpass_result_is_rejected(self):
        with self.assertRaises(ValueError):
            extract(dict(remark='timeout',elements=[]))

    def test_language_coverage(self):
        languages=set('as bn brx doi gu hi kn ks kok mai ml mni mr ne or pa sa sat sd ta te ur'.split())
        packs={p.stem:json.loads(p.read_text()) for p in (SRC/'locales').glob('*.json')}
        self.assertEqual(set(packs),languages)
        keys=set()
        for file in [*SRC.rglob('*.tsx'), SRC/'types.ts']:
            keys.update(re.findall(r'''\b(?:tr|t)\(["'](.*?)["'](?:,|\))''',file.read_text()))
        keys.update(['Night shelters','Rain baseras','NGO offices'])
        for code,pack in packs.items():
            with self.subTest(code=code):
                self.assertEqual(pack.keys(),packs['hi'].keys())
                self.assertFalse(keys-pack.keys(),keys-pack.keys())
                self.assertTrue(all(v.strip() for v in pack.values()))
                self.assertNotEqual(pack['Rain baseras'],pack['Night shelters'])
