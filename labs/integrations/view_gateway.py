"""Local public-fixture gateway. Polling a view never drives upstream work."""
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import socket
from threading import Lock, Thread
from time import monotonic

WEB = Path(__file__).resolve().parents[1]/'web'
ASSETS = {'/': ('observe.html', 'text/html'), '/observe.js': ('observe.js', 'text/javascript'),
          '/observe.css': ('observe.css', 'text/css'), '/replay.css': ('replay.css', 'text/css')}
MAX_AGE_MS = 5000


class Monitor:
    """Track age of successful pulls separately from age of cursor advancement."""

    def __init__(self, initial, clock=monotonic):
        self._clock = clock
        self._lock = Lock()
        self._view = initial
        self._checked = self._advanced = None
        self._sequence = 0

    def publish(self, view):
        with self._lock:
            if (view['config'], view['region']) != (self._view['config'], self._view['region']):
                raise ValueError('view binding')
            if view['status'] in ('ADVANCED', 'UNCHANGED'):
                if not view['snapshot']:
                    raise ValueError('missing snapshot')
                self._checked = self._clock()
                if view['status'] == 'ADVANCED':
                    self._advanced = self._checked
            self._sequence += 1
            self._view = view

    def read(self):
        with self._lock:
            now = self._clock()
            def age(start):
                return None if start is None else int((now-start)*1000)
            checked = age(self._checked)
            status = self._view['status']
            if status in ('ADVANCED', 'UNCHANGED') and (checked is None or checked >= MAX_AGE_MS):
                status = 'STALE'
            return dict(schema='wrp.observation/1', sequence=self._sequence, status=status,
                        checkedAgeMs=checked, advancedAgeMs=age(self._advanced),
                        maxAgeMs=MAX_AGE_MS, view=self._view)


class LocalServer(ThreadingHTTPServer):
    address_family = socket.AF_INET6
    daemon_threads = True


class Handler(BaseHTTPRequestHandler):
    server_version = 'WRP-lab'
    sys_version = ''

    def setup(self):
        self.request.settimeout(4)
        super().setup()

    def log_message(self, *args):
        pass

    def reply(self, status, content=b'', mime='text/plain'):
        self.send_response(status)
        self.send_header('Content-Type', mime + '; charset=utf-8')
        self.send_header('Content-Length', str(len(content)))
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Referrer-Policy', 'no-referrer')
        self.send_header('Cross-Origin-Resource-Policy', 'same-origin')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('Content-Security-Policy', "default-src 'none'; script-src 'self'; "
                         "style-src 'self'; connect-src 'self'; frame-ancestors 'none'; "
                         "base-uri 'none'; form-action 'none'")
        self.end_headers()
        self.wfile.write(content)

    def do_GET(self):
        authority = f'[::1]:{self.server.server_port}'
        if (self.headers.get_all('Host') != [authority]
                or self.headers.get_all('Origin') not in (None, ['http://'+authority])
                or self.headers.get('Sec-Fetch-Site') not in (None, 'none', 'same-origin')):
            return self.reply(403)
        if self.path == '/api/observation':
            if self.headers.get('X-WRP-View') != '1':
                return self.reply(403)
            data = self.server.monitor.read()
            return self.reply(200, json.dumps(data, allow_nan=False).encode(), 'application/json')
        if self.path in self.server.assets:
            return self.reply(200, *self.server.assets[self.path])
        self.reply(404)


@contextmanager
def local_gateway(monitor, port=0):
    """Serve only public test data. Never bind to wildcard or a routable address."""
    assets = {route: ((WEB/name).read_bytes(), mime) for route, (name, mime) in ASSETS.items()}
    with LocalServer(('::1', port), Handler) as server:
        server.assets, server.monitor = assets, monitor
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            yield f'http://[::1]:{server.server_port}/'
        finally:
            server.shutdown()
            thread.join()
