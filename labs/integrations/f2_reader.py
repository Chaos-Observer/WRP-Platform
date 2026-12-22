"""Read-only F2-R1 gateway adapter. Host loads pinned WRP conformance modules."""
import asyncio

from subscription_wire import pull
from ingress_wire import replay
from core_wire import decode
from wrp.witness import head


def snapshot(feed, certificate):
    """Build the same snapshot as wrp.f2.projection/1 from a verified checkpoint."""
    term, history = feed.verify(certificate)
    votes = decode(certificate)[2]
    state, _ = replay(feed.plan, feed.group, history)
    scene = state.scene
    operations = []
    for row in scene.receipts + state.pending:
        actor, op, tick, action, target = row[:5]
        operations.append(dict(actor=actor, id=str(op), tick=tick, action=action,
                               target=target, status=row[5] if len(row) == 6 else 'ADMITTED'))
    return dict(term=str(term), entries=len(history),
                root=head(feed.group.config, history).hex(),
                signers=sorted(feed.group.members.index(v[0]) for v in votes),
                closed=scene.tick, budget=scene.budget, owners=list(scene.items),
                alive=list(scene.alive), revoked=scene.revoked, operations=operations)


class Reader:
    """One local view per pinned group. Nothing in the view conveys write access."""

    def __init__(self, feed, path, *, create=False):
        self.feed = feed
        self.store = feed.open(path, create=create)
        self._lock = asyncio.Lock()

    def view(self):
        return self._view('CACHED')

    def _view(self, status):
        raw = self.store.read()
        return dict(schema='wrp.f2.view/1', config=self.feed.group.config.hex(),
                    region=decode(self.feed.group.fields)[1],
                    status='EMPTY' if not raw and status == 'CACHED' else status,
                    snapshot=snapshot(self.feed, raw) if raw else None)

    async def refresh(self, host, port, tls, server_name, pin):
        async with self._lock:
            try:
                changed = await pull(host, port, tls, server_name, pin, self.feed, self.store)
            except (asyncio.TimeoutError, OSError, EOFError):
                return self._view('UNAVAILABLE')
            except ValueError:
                return self._view('UNVERIFIED')
            return self._view('ADVANCED' if changed else 'UNCHANGED')
