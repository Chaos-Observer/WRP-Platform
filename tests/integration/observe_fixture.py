"""Control the witness lab from a private test pipe, never through the HTTP listener."""
import asyncio
from http.client import HTTPConnection
import json
from pathlib import Path
import sys
from urllib.parse import urlsplit

BASE = Path(__file__).resolve().parents[2]/'labs'
sys.path.insert(0, str(BASE/'tools'))
from observe import laboratory, observation


def check_http(url):
    def request(path, headers):
        client = HTTPConnection('::1', urlsplit(url).port, timeout=4)
        try:
            client.request('GET', path, headers=headers)
            response = client.getresponse()
            assert response.getheader('Cache-Control') == 'no-store'
            assert response.getheader('Cross-Origin-Resource-Policy') == 'same-origin'
            assert "frame-ancestors 'none'" in response.getheader('Content-Security-Policy')
            return response.status
        finally:
            client.close()
    assert request('/', {}) == 200
    assert request('/api/observation', {}) == 403
    assert request('/api/observation', {'X-WRP-View':'1'}) == 200
    assert request('/api/observation', {'X-WRP-View':'1','Origin':'https://other.invalid'}) == 403
    assert request('/not-published', {}) == 404


async def exercise(work):
    async with observation(work, 0) as (url, steps, sample, monitor):
        check_http(url)
        print(json.dumps(dict(url=url)), flush=True)
        while True:
            line = (await asyncio.to_thread(sys.stdin.readline)).strip()
            if not line or line == 'quit':
                return
            if line == 'advance':
                name = next(steps)
                await sample()
            elif line == 'pin':
                name = line
                await sample('0'*64)
            elif line == 'repeat':
                name = line
                await sample()
            else:
                raise ValueError('fixture command')
            print(json.dumps(dict(stage=name, observation=monitor.read())), flush=True)


if __name__ == '__main__':
    if not __debug__:
        raise RuntimeError('requires assertions')
    with laboratory(BASE.parents[1]/'WRP') as work:
        asyncio.run(exercise(work))
