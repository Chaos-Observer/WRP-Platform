"""Loopback-only interactive FS1 lab."""
import argparse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import sys
from threading import Lock
import traceback
import webbrowser

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from integrations.live_room import Room, Refused

from integrations.constellation import Universe

FILES = {'/scene.js': ('scene.js','text/javascript'),
         '/three.js': (ROOT.parent/'WRP/wrp_lab/orbit/vendor/three.module.min.js','text/javascript'),'/': ('live.html', 'text/html'), '/live.css': ('live.css', 'text/css'),
         '/live.js': ('live.js', 'text/javascript'), '/orbit.svg': ('orbit.svg', 'image/svg+xml')}


class Handler(BaseHTTPRequestHandler):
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
            return self.reply(403, {})
        if self.path in FILES:
            name, mime = FILES[self.path]
            return self.reply(200, (ROOT/'web'/name).read_bytes(), mime)
        with self.server.lock:
            if self.path == '/state':
                return self.reply(200, self.server.room.snapshot())
            if self.path == '/receipts.cbor':
                return self.reply(200, self.server.room.export(), 'application/cbor')
        self.reply(404, {})

    def do_POST(self):
        server = self.server
        if not self.local() or self.headers.get_all('Origin') != ['http://' + server.host]:
            return self.reply(403, {})
        if self.path != '/action':
            return self.reply(404, {})
        if self.headers.get_content_type() != 'application/json':
            return self.reply(415, {})
        try:
            size = int(self.headers['Content-Length'])
            if 'Transfer-Encoding' in self.headers or not 0 < size <= 1024:
                return self.reply(413, {})
            data = json.loads(self.rfile.read(size))
            if type(data) is not dict:
                raise ValueError
        except (TypeError, ValueError, RecursionError):
            return self.reply(400, {})
        with server.lock:
            try:
                if data.get('op') == 'reset' and not isinstance(server.room, Universe):
                    old = server.room
                    if data.get('revision') != old.revision:
                        raise Refused('stale')
                    server.room = Room()
                    old.tmp.cleanup()
                else:
                    server.room.apply(data)
                self.reply(200, server.room.snapshot())
            except Refused as exc:
                self.reply(409, dict(server.room.snapshot(), error=str(exc)))
            except Exception:
                traceback.print_exc()
                self.reply(500, dict(server.room.snapshot(), error='halted'))


def serve(port, launch, profile):
    with ThreadingHTTPServer(('127.0.0.1', port), Handler) as server:
        server.lock = Lock()
        server.room = Universe(profile)
        server.host = '127.0.0.1:' + str(server.server_port)
        url = 'http://' + server.host + '/'
        print(url, flush=True)
        if launch:
            webbrowser.open(url)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
        finally:
            server.room.close()


if __name__ == '__main__':
    cli = argparse.ArgumentParser()
    cli.add_argument('--port', type=int, default=0)
    cli.add_argument('--open', action='store_true')
    cli.add_argument('--profile', type=Path)
    args = cli.parse_args()
    serve(args.port, args.open, args.profile)
