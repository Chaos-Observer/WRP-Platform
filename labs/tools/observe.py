"""Live, single-machine F2 witness lab with an IPv6 observation page."""
import argparse
import asyncio
from contextlib import asynccontextmanager, contextmanager
from io import BytesIO
import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
from zipfile import ZipFile

from build_replay import BASE, checked


@contextmanager
def laboratory(core):
    pins = json.loads((BASE/'integrations/f2-subscription.json').read_bytes())
    raw = checked(core/'artifacts/subscription/wrp-recovery-v0.6-lab.zip', pins['kit'])
    with TemporaryDirectory() as tmp:
        work = Path(tmp)
        with ZipFile(BytesIO(raw)) as z:
            z.extractall(work)
        before = sys.path[:]
        sys.path[:0] = [str(work/'conformance'), str(work), str(BASE/'integrations')]
        try:
            yield work
        finally:
            sys.path[:] = before


class World:
    """Three independent test databases. Each step writes genuine signed input or votes."""

    def __init__(self, work):
        from check_ingress import setup
        from core_wire import cbor, decode
        from ingress_wire import process, sign
        from subscription_wire import Feed
        from wrp.witness import require
        self.work = work
        for i in range(3):
            (work/str(i)).mkdir()

        def invoke(i, mode, value=None):
            return process(work/str(i), cbor([mode, value]))

        def vote(i, raw):
            ok, reply = decode(invoke(i, 'vote', raw))
            require(ok, reply)
            return reply

        self.vote = vote
        self.keys, plan, group = setup([invoke(i, 'new') for i in range(3)])
        for i in range(3):
            require(invoke(i, 'bind', cbor([plan, decode(group.fields)])) == group.config, 'binding')
        self.feed = Feed(plan, group)

        def cmd(seat, op, tick, verb, target):
            return sign(group, self.keys[seat], seat, op, tick, verb, target)
        self.first = [cmd(i, 1, 1, 'take', 0) for i in range(3)]
        self.second = [cmd(i, 2, 2, 'take', 1) for i in (1, 2)] + [cmd(3, 1, 2, 'revoke', 1)]
        self.shots = [cmd(0, 2, 3, 'shoot', 2), cmd(2, 3, 3, 'shoot', 0)]
        self.steps = self._run()
        self.writer = None

    def current(self):
        if self.writer is None or self.writer.state != 'ACTIVE':
            raise ValueError('unavailable')
        return self.writer.commit

    def elect(self, term, peers):
        from ingress_wire import replay
        from witness_wire import Coordinator
        feed = self.feed
        self.writer = Coordinator(feed.group, self.keys[4+(term-1)%2], self.work/f'writer{term}',
                                  self.vote, lambda h: replay(feed.plan, feed.group, h))
        self.writer.recover(term, peers)

    def _run(self):
        from ingress_wire import admit, close
        self.elect(1, [0,1])
        yield 'elected'
        self.writer.propose(admit(self.first[:1]), [0,1])
        yield 'admitted'
        try:
            self.writer.propose(admit(self.first[1:]), [0])
        except ValueError as exc:
            if str(exc) != 'quorum' or self.writer.state != 'FENCED':
                raise
        else:
            raise RuntimeError('minority accepted')
        yield 'minority'
        self.elect(2, [1,2])
        yield 'resumed'
        for name, entry in [
            ('competition', admit(self.first[1:])), ('allocated', close(1,self.first)),
            ('request', admit(self.second[:2])), ('revoke', admit(self.second[2:])),
            ('withdrawn', close(2,self.second))]:
            self.writer.propose(entry, [1,2])
            yield name
        self.elect(3, [0,1,2])
        yield 'rejoined'
        self.writer.propose(admit(self.shots), [0,1,2])
        yield 'aim'
        self.writer.propose(close(3,self.shots), [0,1,2])
        yield 'finished'


@asynccontextmanager
async def observation(work, port):
    from check_orbit_peer import credentials
    from f2_reader import Reader
    from subscription_wire import ALPN, serve
    from view_gateway import Monitor, local_gateway
    world = World(work)
    tracker = Reader(world.feed, work/'observer.db', create=True)
    monitor = Monitor(tracker.view())
    (server, pin), (client, allowed), _ = credentials(work, protocol=ALPN)

    async def accept(r, w):
        await serve(r, w, world.feed, world.current, allowed)

    async with await asyncio.start_server(accept, '::1', 0, ssl=server) as service:
        source_port = service.sockets[0].getsockname()[1]

        async def sample(expected_pin=pin):
            view = await tracker.refresh('::1', source_port, client, 'writer.test', expected_pin)
            monitor.publish(view)
            return view

        with local_gateway(monitor, port) as url:
            yield url, world.steps, sample, monitor


async def run(work, port, seconds):
    async with observation(work, port) as (url, steps, sample, monitor):
        print('WRP F2 local witness lab', url, flush=True)
        for stage in steps:
            print(stage, (await sample())['status'], flush=True)
            for _ in range(seconds-1):
                await asyncio.sleep(1)
                await sample()
            await asyncio.sleep(1)
        # Keep the final observation available. Each poll checks the existing certificate.
        while True:
            await sample()
            await asyncio.sleep(1)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--core', type=Path, default=BASE.parents[1]/'WRP')
    parser.add_argument('--port', type=int, default=0)
    parser.add_argument('--seconds', type=int, choices=range(2,31), default=5)
    opts = parser.parse_args()
    with laboratory(opts.core) as directory:
        try:
            asyncio.run(run(directory, opts.port, opts.seconds))
        except KeyboardInterrupt:
            pass
