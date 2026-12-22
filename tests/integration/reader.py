"""Compare the F2-R1 mTLS gateway with every snapshot in the offline Web client."""
import asyncio
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
from zipfile import ZipFile

BASE = Path(__file__).resolve().parents[2]/'labs'
sys.path.insert(0, str(BASE/'tools'))
from build_replay import checked


async def run(work, trace, expected):
    from check_orbit_peer import credentials
    from core_wire import decode
    from witness_wire import Group
    from subscription_wire import ALPN, Feed, serve
    from f2_reader import Reader

    plan, fields = decode(bytes.fromhex(trace['binding']))
    feed = Feed(plan, Group(fields))
    assert feed.group.config.hex() == expected['config']
    commits = list(map(bytes.fromhex, trace['commits']))
    path = work/'view.db'
    viewer = Reader(feed, path, create=True)
    assert viewer.view()['status'] == 'EMPTY'
    (server, pin), (client, allowed), _ = credentials(work, protocol=ALPN)

    def current():
        if position is None:
            raise ValueError('unavailable')
        return commits[position]

    async def accept(r, w):
        await serve(r, w, feed, current, allowed)

    async with await asyncio.start_server(accept, '::1', 0, ssl=server) as service:
        port = service.sockets[0].getsockname()[1]

        async def refresh(pinned=pin):
            return await viewer.refresh('::1', port, client, 'writer.test', pinned)

        position = None
        assert (await refresh())['status'] == 'UNAVAILABLE'
        for position, state in enumerate(expected['snapshots']):
            if position in (2, 7):
                viewer = Reader(feed, path)
                assert viewer.view()['status'] == 'CACHED'
            view = await refresh()
            assert view['status'] == 'ADVANCED' and view['snapshot'] == state
            assert (await refresh())['status'] == 'UNCHANGED'
        invalid = await refresh('0'*64)
        assert invalid['status'] == 'UNVERIFIED'
        assert invalid['snapshot'] == expected['snapshots'][-1]
        position = 0
        assert (await refresh())['status'] == 'UNAVAILABLE'
        assert viewer.view()['snapshot'] == expected['snapshots'][-1]
    print('PASS: platform reader matched 10 web steps, 10 duplicates, 2 restarts, '
          'unavailable source, wrong pin and stale source')


if __name__ == '__main__':
    if not __debug__:
        raise RuntimeError('requires assertions')
    core = Path(sys.argv[1]) if len(sys.argv)>1 else BASE.parents[1]/'WRP'
    pins = json.loads((BASE/'integrations/f2-subscription.json').read_bytes())
    original = json.loads((BASE/'integrations/f2-lab.json').read_bytes())
    kit = checked(core/'artifacts/subscription/wrp-recovery-v0.6-lab.zip', pins['kit'])
    data = json.loads(checked(core/'artifacts/ingress/certificates.json', original['evidence']))
    raw = (BASE/'web/index.html').read_text(encoding='utf8').split('id="trace">')[1].split('</script>')[0]
    assert sha256(raw.encode()).hexdigest() == pins['projection']
    with TemporaryDirectory() as tmp:
        work = Path(tmp)
        with ZipFile(BytesIO(kit)) as z:
            z.extractall(work)
        sys.path[:0] = [str(work/'conformance'), str(work), str(BASE/'integrations')]
        asyncio.run(asyncio.wait_for(run(work, data, json.loads(raw)), 40))
