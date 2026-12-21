"""Bounded read-only catch-up for a lab operator authorized to retain the entire region."""
import asyncio

from frame_archive import FrameArchive, pull
from witness_wire import Group


class ArchiveReader:
    def __init__(self, path, plan, fields, *, create=False, floor=None):
        self.origin = Group(fields).config.hex()
        self.store = FrameArchive(path, plan, fields, create=create, floor=floor)
        self._lock = asyncio.Lock()

    def view(self):
        return self._view('CACHED', 0)

    def _view(self, status, pages):
        segment, term, count, stream = self.store.read()
        scene = stream.inbox.scene
        if status == 'CACHED' and not segment.start and not term:
            status = 'EMPTY'
        return dict(schema='wrp.fs1.view/1', origin=self.origin, status=status, pages=pages,
                    config=segment.config.hex(), start=str(segment.start), term=str(term),
                    entries=count, position=str(segment.start+count), closed=str(scene.tick),
                    budget=scene.budget, owners=list(scene.items), alive=list(scene.alive),
                    revoked=scene.revoked, pending=len(stream.inbox.pending))

    async def refresh(self, host, port, tls, server_name, pin, *, limit=4):
        if type(limit) is not int or not 1 <= limit <= 16:
            raise ValueError('page limit')
        async with self._lock:
            for n in range(limit):
                try:
                    result = await pull(host, port, tls, server_name, pin, self.store)
                except (asyncio.TimeoutError, OSError, EOFError):
                    return self._view('UNAVAILABLE', n)
                except ValueError:
                    return self._view('UNVERIFIED', n)
                if result != 'NEXT_SEGMENT':
                    return self._view(result, n+1)
            return self._view('CATCHING_UP', limit)
