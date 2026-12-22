"""Verify live records over IPv6 QUIC, including a relay with a separate upstream stream."""
import asyncio
from hashlib import sha256
from pathlib import Path
from tempfile import TemporaryDirectory
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2]/'labs'))
from tools.verify_room import verify_room
from integrations.live_room import Room
from integrations.receipt_route import Path as Route, ALPN, Routes, receive
from check_orbit_peer import credentials
from aioquic.asyncio import serve
from aioquic.quic.configuration import QuicConfiguration


async def main(folder):
    r = Room()
    r.apply(dict(op='claim', revision=r.revision, item=1, actors=[2,0,1]))
    data = r.export()
    digest = sha256(data).digest()
    credentials(folder, protocol=ALPN, keep_server_key=True)
    config = QuicConfiguration(is_client=False, alpn_protocols=[ALPN])
    config.load_cert_chain(str(folder/'writer.test.pem'),str(folder/'writer.test.key'))
    listeners = []
    tasks = set()

    async def start(kind, upstream=None):
        async def respond(reader, writer):
            try:
                key = await asyncio.wait_for(reader.readexactly(32),3)
                if key != digest:
                    return
                if kind == 'lan':
                    await asyncio.sleep(.22)
                body = await receive(upstream,key) if upstream else data
                writer.write(len(body).to_bytes(4,'big')+body)
            finally:
                writer.close()

        def handle(reader,writer):
            task = asyncio.create_task(respond(reader,writer))
            tasks.add(task)
            task.add_done_callback(tasks.discard)

        server = await serve('::1',0,configuration=config,stream_handler=handle)
        listeners.append(server)
        return Route('::1',server._transport.get_extra_info('sockname')[1],
                     kind,'writer.test',str(folder/'ca.pem'))

    try:
        origin = await start('direct')
        direct = await start('direct')
        lan = await start('lan')
        relay = await start('relay',origin)
        routes = Routes()
        for expected in ['direct','lan','relay']:
            path, raw = await routes.fetch([direct,lan,relay],digest,timeout=1.5)
            assert path.kind == expected and verify_room(raw)[0] == r.scene
            print('PASS IPv6 QUIC',path.kind,len(raw),'bytes, signed replay')
            if expected == 'direct':
                listeners[1].close()
            if expected == 'lan':
                listeners[2].close()
    finally:
        for listener in listeners:
            listener.close()
        if tasks:
            await asyncio.gather(*tasks)
        r.tmp.cleanup()


if __name__=='__main__':
    with TemporaryDirectory() as tmp:
        asyncio.run(main(Path(tmp)))
