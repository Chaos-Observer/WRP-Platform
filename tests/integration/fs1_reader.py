"""Reproduce the FS1-R1 lab against pinned archive and independent Node.js checks."""
import asyncio
from io import BytesIO
import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
from zipfile import ZipFile

BASE = Path(__file__).resolve().parents[2]/'labs'
sys.path.insert(0,str(BASE/'tools'))
from build_replay import checked


async def run(root, data, origin):
    from check_orbit_peer import credentials
    from core_wire import decode
    from frame_archive import ALPN, FrameArchive, serve
    from fs1_reader import ArchiveReader
    from witness_wire import Group

    plan, fields = decode(bytes.fromhex(data['binding']))
    assert Group(fields).config.hex() == origin
    source = FrameArchive(root/'source.db',plan,fields,create=True)
    for cert in data['publications']:
        assert source.publish(source.read()[0],bytes.fromhex(cert))

    path = root/'reader.db'
    viewer = ArchiveReader(path,plan,fields,create=True)
    assert viewer.view()['status']=='EMPTY'
    (server,pin),(client,allowed),_ = credentials(root,protocol=ALPN)

    async def accept(r,w):
        await serve(r,w,source,allowed)

    async with await asyncio.start_server(accept,'::1',0,ssl=server) as service:
        port = service.sockets[0].getsockname()[1]
        async def sync(limit, expected=pin):
            return await viewer.refresh('::1',port,client,'writer.test',expected,limit=limit)

        first = await sync(1)
        assert first['status']=='CATCHING_UP' and first['pages']==1 and first['position']=='2'
        assert first['term']=='0' and first['budget']==1 and first['owners']==[0,-1,-1]
        floor = viewer.store.read()[0]
        viewer = ArchiveReader(path,plan,fields,floor=floor)
        assert viewer.view()['status']=='CACHED'
        rejected = await sync(2,'0'*64)
        assert rejected['status']=='UNVERIFIED' and rejected['position']=='2'
        middle = await sync(2)
        assert middle['status']=='CATCHING_UP' and middle['position']=='8'
        assert middle['revoked'] and middle['owners']==[0,2,-1]
        final = await sync(4)
        assert final['status']=='ADVANCED' and final['pages']==1
        assert final['position']=='10' and final['closed']=='4' and final['term']=='1'
        assert final['alive']==[False,True,False] and final['budget']==0
        assert (await sync(1))['status']=='UNCHANGED'
        assert viewer.store.read()==source.read()
        first_entry = decode(bytes.fromhex(data['seals'][0][0]))[1][0]
        results = [viewer.store.outcome(viewer.store.genesis,p) for p in decode(first_entry)[1]]
        assert sorted(results)==['ACQUIRED','TAKEN','TAKEN']
        for invalid in [True,0,17]:
            try:
                await sync(invalid)
            except ValueError:
                continue
            raise AssertionError('unbounded refresh')
    print('PASS: platform FS1-R1 positions 2,8,10, bounded pulls, restart, wrong pin, 3 old results')


if __name__ == '__main__':
    if not __debug__:
        raise RuntimeError('requires assertions')
    core = Path(sys.argv[1]) if len(sys.argv)>1 else BASE.parents[1]/'WRP'
    pins = json.loads((BASE/'integrations/fs1-archive.json').read_bytes())
    lab = core/'artifacts/frame-archive'
    kit = checked(lab/'wrp-recovery-v0.6-lab.zip',pins['kit'])
    evidence = checked(lab/'evidence.json',pins['evidence'])
    with TemporaryDirectory() as tmp:
        root = Path(tmp)
        with ZipFile(BytesIO(kit)) as z:
            z.extractall(root)
        (root/'fixture.json').write_bytes(evidence)
        for script in ('audit_frame_stream.mjs','audit_frame_archive.mjs'):
            subprocess.run(['node',str(root/'conformance'/script),'fixture.json',pins['origin']],
                           cwd=root,check=True,timeout=20)
        sys.path[:0] = [str(root/'conformance'),str(root),str(BASE/'integrations')]
        asyncio.run(asyncio.wait_for(run(root,json.loads(evidence),pins['origin']),40))
