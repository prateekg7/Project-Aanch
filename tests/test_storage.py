import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from backend.storage import SQLiteStore, Conflict


class Transactions(unittest.TestCase):
    def test_only_one_party_can_commit_a_shared_offer(self):
        with tempfile.TemporaryDirectory() as tmp:
            store = SQLiteStore(Path(tmp) / 'state.db')
            version, before = store.read('patna')
            def attempt(i):
                try:
                    store.commit('patna', version, before, {'leases': {str(i): {'qty': 1}}})
                    return True
                except Conflict:
                    return False
            with ThreadPoolExecutor(20) as pool:
                self.assertEqual(sum(pool.map(attempt, range(20))), 1)
            self.assertEqual(len(store.read('patna')[1]['leases']), 1)
            self.assertEqual(store.read('lucknow'), (0, {}))
