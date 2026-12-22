"""Exercise the operator projection with the installed WRP journal."""
from pathlib import Path
import sys
from tempfile import TemporaryDirectory

sys.path.insert(0, str(Path(__file__).resolve().parents[2]/'labs'/'integrations'))
from fs1_handoff import handoff_view
from wrp.seal_journal import SealJournal
from wrp.segments import Segment


def test_projection():
    with TemporaryDirectory() as folder:
        path = Path(folder)/'journal.db'
        genesis = Segment.genesis(bytes(32))
        journal = SealJournal(path, genesis, create=True)
        assert handoff_view(journal)['status'] == 'IDLE'
        journal.prepare(genesis, b'private material', lambda *_: None)
        observer = SealJournal(path, genesis)
        expected = dict(schema='wrp.fs1.handoff/1', config=genesis.config.hex(),
                        completed='0', status='PENDING')
        assert handoff_view(observer) == expected
        following = genesis.successor(3, bytes(32))

        def install(*args):
            assert handoff_view(observer) == expected
            return following
        journal.resume(install)
        assert handoff_view(observer) == dict(expected, status='IDLE', completed='3',
                                              config=following.config.hex())
        print('PASS: pending, during install and committed views omit private payloads')


if __name__ == '__main__':
    test_projection()
