import sys
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
from tempfile import TemporaryDirectory
from secrets import token_hex
sys.path.insert(0,str(Path(__file__).resolve().parents[2]/'labs'))
from integrations.federation import Federation, Refused

def check(folder):
    f=Federation(folder)
    pw=token_hex(16)
    t=f.accounts.login('Tester',pw,True)
    assert f.accounts.identify(t,True)==0
    try:
        f.accounts.identify(t)
    except Refused:
        pass
    else:
        raise AssertionError
    def commit(w):
        f.apply(w,dict(world=w,op='queue',tick=0,item=0))
        return f.apply(w,dict(world=w,op='settle',tick=0))
    with ThreadPoolExecutor(2) as pool:
        a,b=pool.map(commit,[0,1])
    assert a['items'][0]==0 and b['items'][0]==1
    asset=a['inventory'][0]['asset']
    def attempt(i):
        try:
            return f.regions[0].lock_asset(0,asset,0)
        except Refused:
            return None
    with ThreadPoolExecutor(2) as pool:
        tx,=[x for x in pool.map(attempt,[0,1]) if x]
    assert f.regions[0].state(0)['inventory'][0]['status']=='locked'
    try:
        f.deliver(0,tx,lambda:(_ for _ in ()).throw(InterruptedError()))
    except InterruptedError:
        pass
    f.close()
    f=Federation(folder)
    assert f.accounts.identify(f.accounts.login('Tester',pw,False))==0
    assert not f.regions[0].state(0)['inventory']
    assert len(f.regions[1].state(0)['inventory'])==1
    f.deliver(0,tx)
    for n in range(1,5):
        w=n%2
        f.apply(0,dict(world=w,op='move',asset=asset,generation=n))
        assert not f.regions[w].state(0)['inventory']
        assert f.regions[1-w].state(0)['inventory'][0]['generation']==n+1
    f.regions[0].step(0,dict(op='grant',remaining=1))
    f.regions[0].step(0,dict(op='grant',remaining=0))
    f.regions[0].step(None,dict(op='settle'),True)
    assert f.regions[0].state(0)['tick']==1
    f.close()
    print('PASS independent regions, single lock, interrupted delivery, restart, four returns, revoked grant')

with TemporaryDirectory() as folder:
    check(folder)
