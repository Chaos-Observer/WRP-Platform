"""Run with python -B tests/integration/test_live.py from the platform repository."""
from concurrent.futures import ThreadPoolExecutor
from http.client import HTTPConnection
import json
from pathlib import Path
import sys
from threading import Thread, Lock
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[2]/'labs'))
from tools.live import Handler, ThreadingHTTPServer, Room
from tools.verify_room import verify_room
from core_wire import decode, cbor


class RoomTests(unittest.TestCase):
    def setUp(self):
        server = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
        server.lock = Lock()
        self.room = server.room = Room()
        self.host = server.host = '127.0.0.1:' + str(server.server_port)
        self.addCleanup(self.room.tmp.cleanup)
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        Thread(target=server.serve_forever, daemon=True).start()

    def post(self, data, origin=None):
        client = HTTPConnection(self.host, timeout=10)
        try:
            client.request('POST', '/action', json.dumps(data),
                           {'Origin': origin or 'http://' + self.host,
                            'Content-Type': 'application/json'})
            response = client.getresponse()
            return response.status, json.loads(response.read())
        finally:
            client.close()

    def test_race_partition_and_rotation(self):
        r = self.room
        claim = dict(op='claim', actors=[2, 0, 1], item=0)
        def apply(**args):
            return self.post(dict(args, revision=r.revision))
        stale = dict(claim, revision=r.revision)
        self.assertEqual(self.post(stale, 'https://example.org')[0], 403)
        with ThreadPoolExecutor(2) as pool:
            replies = list(pool.map(self.post, [stale, stale]))
        self.assertEqual(sorted(code for code, _ in replies), [200, 409])
        self.assertEqual(r.scene.items, (0, -1, -1))
        self.assertEqual(r.scene.tick, 1)
        for i in (2, 1):
            self.assertEqual(apply(op='toggle', node=i)[0], 200)
        before = r.snapshot()
        self.assertEqual(apply(**claim)[1]['error'], 'quorum')
        self.assertEqual(r.snapshot(), before)
        self.assertFalse((r.root/'writer2').exists())
        apply(op='toggle', node=1)
        for target in [1, 2]:
            self.assertEqual(apply(**dict(claim, item=target))[0], 200)
        apply(op='toggle', node=2)
        self.assertEqual(r.snapshot()['positions'], [6, 6, 2])
        for _ in range(2):
            self.assertEqual(apply(op='sync', node=2)[0], 200)
        apply(op='toggle', node=0)
        self.assertEqual(apply(**claim)[1]['peers'], [1, 2])
        apply(op='toggle', node=0)
        self.assertEqual(apply(op='sync', node=0)[0], 200)
        self.assertTrue(all(n.replica.base == r.base for n in r.nodes))
        self.assertEqual(r.scene.items, (0, 1, -1))
        self.assertEqual(verify_room(r.export())[0], r.scene)
        meta, rows = decode(r.export())
        for changed in (rows[::-1], rows[:-1], [*rows[:-1], rows[-1][:-1]+bytes([rows[-1][-1]^1])]):
            with self.assertRaises(ValueError):
                verify_room(cbor([meta, changed]))

    def test_limit_and_export(self):
        r = self.room
        for i in range(20):
            r.apply(dict(op='claim', revision=r.revision, actors=[0,1,2],
                         revoke=i==0, item=i%3))
        self.assertEqual(self.post(dict(op='claim', revision=r.revision, actors=[0], item=0))[1]['error'], 'limit')
        bundle = r.export()
        self.assertLessEqual(len(bundle), 65536)
        self.assertEqual(verify_room(bundle)[0], r.scene)
        for k in r.keys:
            self.assertNotIn(k.private_bytes_raw(), bundle)


if __name__ == '__main__':
    unittest.main(verbosity=2)
