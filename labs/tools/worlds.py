"""Stateless official WRP portal. Connect to a selected local node."""
import argparse
from contextlib import contextmanager
from http.client import HTTPConnection, HTTPException
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import json
import os
import signal
import subprocess
import sys
import threading
from urllib.parse import urlsplit
import webbrowser

ROOT = Path(__file__).resolve().parents[1]
CORE = ROOT.parents[1]/'WRP'
ASSETS = {path:(ROOT/'web'/name,mime) for path,name,mime in [
    ('/','worlds.html','text/html'),('/app.js','worlds.js','text/javascript'),
    ('/scene.js','scene.js','text/javascript'),('/live.css','live.css','text/css'),
    ('/worlds.css','worlds.css','text/css'),('/orbit.svg','orbit.svg','image/svg+xml')]}
ASSETS['/three.js'] = (ROOT/'web/vendor/three.module.min.js','text/javascript')



class Gateway(BaseHTTPRequestHandler):
    timeout = 8

    def log_message(self, *args):
        pass

    def reply(self, status, body, mime='application/json'):
        if isinstance(body, dict):
            body = json.dumps(body).encode()
        self.send_response(status)
        self.send_header('Content-Type', mime)
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('Cross-Origin-Resource-Policy', 'same-origin')
        self.send_header('Content-Security-Policy', "default-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'")
        self.end_headers()
        self.wfile.write(body)

    def local(self):
        return self.headers.get_all('Host') == [self.server.host]

    def do_GET(self):
        if not self.local():
            return self.reply(403,{})
        if self.path in ASSETS:
            file, mime = ASSETS[self.path]
            return self.reply(200,file.read_bytes(),mime)
        self.reply(404,{})

    def do_POST(self):
        if not self.local() or self.headers.get_all('Origin')!=['http://'+self.server.host]:
            return self.reply(403,{})
        if self.path!='/api' or self.headers.get_content_type()!='application/json':
            return self.reply(404,{})
        length = self.headers.get_all('Content-Length',[])
        if (len(length)!=1 or not length[0].isdecimal() or len(length[0])>5 or
                not 0<int(length[0])<=2048 or 'Transfer-Encoding' in self.headers):
            return self.reply(400,{})
        body = self.rfile.read(int(length[0]))
        if len(body)!=int(length[0]):
            return self.reply(400,{})
        # Forward opaque requests. Never issue identities, authorize commands or retry writes.
        session = self.headers.get('X-WRP-Session','')
        host = self.server.node
        conn = HTTPConnection(host,timeout=95)
        try:
            conn.request('POST','/api',body,{'Origin':'http://'+host,
                         'Content-Type':'application/json','X-WRP-Session':session})
            response = conn.getresponse()
            payload = response.read(65537)
            mime = response.headers.get_content_type()
            if len(payload)>65536 or mime not in ('application/json','application/cbor'):
                return self.reply(502,{'error':'retry'})
            self.reply(response.status,payload,mime)
        except (OSError, HTTPException):
            self.reply(503,{'error':'retry'})
        finally:
            conn.close()


def endpoint(url):
    u=urlsplit(url)
    if (u.scheme!='http' or u.hostname!='127.0.0.1' or not u.port or u.username is not None
            or u.password is not None or u.path not in ('','/') or u.query or u.fragment):
        raise ValueError('expected http://127.0.0.1:PORT')
    host='127.0.0.1:'+str(u.port)
    conn=HTTPConnection(host,timeout=5)
    try:
        conn.request('GET','/node')
        reply=conn.getresponse()
        if reply.status!=200 or json.loads(reply.read(1024)).get('profile')!='wrp-fw1-lab/1':
            raise ValueError('incompatible WRP node')
    finally:
        conn.close()
    return host


@contextmanager
def local_lab(opts):
    if opts.node:
        yield opts.node
        return
    args=[sys.executable,'-B','-m','wrp_runtime']
    if opts.profile:
        args+=['--profile',str(opts.profile.resolve())]
    if opts.remote:
        args+=['--remote',*opts.remote]
    flags=subprocess.CREATE_NEW_PROCESS_GROUP if os.name=='nt' else 0
    child=subprocess.Popen(args,cwd=CORE,stdout=subprocess.PIPE,text=True,creationflags=flags)
    try:
        url=child.stdout.readline().strip()
        if not url:
            raise RuntimeError('node did not start')
        yield url
    finally:
        if child.poll() is None:
            child.send_signal(signal.CTRL_BREAK_EVENT if os.name=='nt' else signal.SIGINT)
            try:
                child.wait(timeout=25)
            except subprocess.TimeoutExpired:
                child.terminate()
                child.wait()
        if opts.check:
            print(child.stdout.read(),end='')
        child.stdout.close()


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--node')
    parser.add_argument('--remote',nargs=4)
    parser.add_argument('--profile',type=Path)
    parser.add_argument('--check',action='store_true')
    parser.add_argument('--open',action='store_true')
    parser.add_argument('--port',type=int,default=0)
    opts=parser.parse_args()
    if opts.node and (opts.check or opts.remote or opts.profile):
        parser.error('an existing node cannot be combined with lab options')
    if opts.profile and (opts.check or opts.remote):
        parser.error('tests and remote labs require isolated profiles')
    with local_lab(opts) as url, ThreadingHTTPServer(('127.0.0.1',opts.port),Gateway) as server:
        server.node=endpoint(url)
        server.host='127.0.0.1:'+str(server.server_port)
        link='http://'+server.host+'/'
        print(link,flush=True)
        if opts.open:
            webbrowser.open(link)
        if opts.check:
            runner=threading.Thread(target=server.serve_forever)
            runner.start()
            try:
                subprocess.run(['node',str(ROOT.parent/'tests/integration/worlds.cjs'),link],check=True,timeout=160)
            finally:
                server.shutdown()
                runner.join()
        else:
            try:
                server.serve_forever()
            except KeyboardInterrupt:
                pass


if __name__=='__main__':
    main()
