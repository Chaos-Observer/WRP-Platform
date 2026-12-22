"""Failure in one world must not suppress work in another."""
from contextlib import redirect_stderr
from io import StringIO
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2]/'labs'))
from integrations.federation import Federation, Refused
from wrp_runtime.node import maintain

with TemporaryDirectory() as folder:
    f = Federation(folder)
    try:
        a, b = f.regions
        b.step(0, dict(op='grant', remaining=3))
        with patch.object(a, 'step', side_effect=OSError('unavailable')), redirect_stderr(StringIO()) as trace:
            maintain(f)
        assert 'unavailable' in trace.getvalue()
        assert b.state(0)['tick'] == 1 and b.state(0)['agent'] == 2
        maintain(f)
        assert b.state(0)['budget'] == 0 and b.state(0)['agent'] == 0
        try:
            b.step(0, dict(op='grant',remaining=1))
        except Refused as e:
            assert str(e)=='limit'
        else:
            raise AssertionError('grant on exhausted world')
        for item in b.state(0)['inventory']:
            b.lock_asset(0,item['asset'],0)
        deliver = f.deliver
        def with_first_failure(world, tx):
            if not hasattr(with_first_failure, 'seen'):
                with_first_failure.seen = True
                raise Refused('conflict')
            deliver(world,tx)
        with patch.object(f,'deliver',side_effect=with_first_failure):
            try:
                f.reconcile()
            except RuntimeError:
                pass
            else:
                raise AssertionError('missing conflict signal')
        assert len(a.state(0)['inventory'])==1
        f.reconcile()
        assert len(a.state(0)['inventory'])==2 and not b.state(0)['inventory']
    finally:
        f.close()
print('PASS world isolation, quota, partial recovery and retry')
