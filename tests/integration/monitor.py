"""Check the observation clock independently of the HTTP server and system clock."""
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2]/'labs'/'integrations'))
from view_gateway import Monitor


def view(status, snapshot=None):
    return dict(config='ab'*32, region='A', status=status, snapshot=snapshot)


def check():
    now = 0
    monitor = Monitor(view('EMPTY'), clock=lambda: now)
    assert monitor.read()['checkedAgeMs'] is None
    monitor.publish(view('ADVANCED', {'term':'1'}))
    now = 4
    monitor.publish(view('UNCHANGED', {'term':'1'}))
    now = 8
    assert monitor.read()['advancedAgeMs'] == 8000
    assert monitor.read()['checkedAgeMs'] == 4000
    assert monitor.read()['status'] == 'UNCHANGED'
    now = 9
    assert monitor.read()['status'] == 'STALE'
    now = 10
    monitor.publish(view('UNAVAILABLE', {'term':'1'}))
    assert monitor.read()['status'] == 'UNAVAILABLE' and monitor.read()['checkedAgeMs'] == 6000
    now = 11
    monitor.publish(view('UNVERIFIED', {'term':'1'}))
    assert monitor.read()['checkedAgeMs'] == 7000
    before = monitor.read()
    for invalid in (dict(view('EMPTY'),region='C'), dict(view('EMPTY'),config='00'*32),view('ADVANCED')):
        try:
            monitor.publish(invalid)
        except ValueError:
            assert monitor.read() == before
        else:
            raise AssertionError('invalid view accepted')
    now = 12
    monitor.publish(view('ADVANCED', {'term':'2'}))
    assert monitor.read()['checkedAgeMs'] == monitor.read()['advancedAgeMs'] == 0
    print('PASS: distinct check and advance ages, exact expiry, no renewal on failure, binding')


if __name__ == '__main__':
    if not __debug__:
        raise RuntimeError('requires assertions')
    check()
