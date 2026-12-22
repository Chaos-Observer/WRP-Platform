"""Use a node directly, then two replaceable portals, then no portals."""
from pathlib import Path
import http.client
import json
import os
import secrets
import subprocess
import sys
from tempfile import TemporaryDirectory
import time
from urllib.parse import urlsplit
from contextlib import contextmanager

ROOT = Path(__file__).resolve().parents[2]/'labs'
CORE = ROOT.parents[1]/'WRP'


@contextmanager
def service(root, *cmd):
    env = dict(os.environ)
    env.pop('PYTHONPATH',None)
    child = subprocess.Popen([sys.executable,'-B',*cmd],cwd=root,env=env,stdout=subprocess.PIPE,text=True)
    try:
        url=child.stdout.readline().strip()
        assert url.startswith('http://127.0.0.1:'),url
        yield url.rstrip('/')
    finally:
        child.terminate()
        child.wait(timeout=10)
        child.stdout.close()


def request(url,op,token='',world=0,**params):
    c=http.client.HTTPConnection(urlsplit(url).netloc,timeout=10)
    try:
        c.request('POST','/api',json.dumps(dict(op=op,world=world,**params)),
                  {'X-WRP-Session':token,'Origin':url,'Content-Type':'application/json'})
        r=c.getresponse()
        body=json.loads(r.read())
        assert r.status==200,(r.status,body.get('error'))
        return body
    finally:
        c.close()


with TemporaryDirectory() as folder:
    args=('-m','wrp_runtime','--profile',folder)
    secret=secrets.token_hex(16)
    with service(CORE,*args) as node:
        token=request(node,'register',name='Explorer',**{'pass':secret})['token']
        state=request(node,'state',token)
        with service(ROOT,'tools/worlds.py','--node',node) as first:
            with service(ROOT,'tools/worlds.py','--node',node) as second:
                request(first,'queue',token,item=0,tick=0)
                assert request(second,'state',token)['pending']=={'0':0}
                request(second,'grant',token,world=1,remaining=1)
        item=request(node,'settle',token,tick=0)['inventory'][0]
        request(node,'move',token,asset=item['asset'],generation=0)
        deadline=time.monotonic()+25
        while time.monotonic()<deadline:
            remote=request(node,'state',token,world=1)
            if remote['tick']==1:
                break
            time.sleep(.25)
        assert remote['tick']==1 and remote['agent']==0 and len(remote['inventory'])==2
        assert state['account']==remote['account']
        assert not request(node,'state',token)['inventory']
        print('PASS two portals stopped, direct settlement, transfer and autonomous agent')
    with service(CORE,*args) as node:
        with service(ROOT,'tools/worlds.py','--node',node) as replacement:
            token=request(replacement,'login',name='Explorer',**{'pass':secret})['token']
            recovered=request(replacement,'state',token,world=1)
            for key in ('inventory','account','digest','tick','agent'):
                assert recovered[key]==remote[key],key
            print('PASS node restart and replacement portal retained identity, inventory and frame')
