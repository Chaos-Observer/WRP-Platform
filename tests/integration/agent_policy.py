"""Counterfactual choice and policy recovery."""
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
sys.path.insert(0, str(Path(__file__).resolve().parents[2]/'labs'))
from integrations.constellation import Universe, CompetitionModel
from wrp.frames import Scene

def exercise():
    model = CompetitionModel()
    assert model.choose({},Scene())==0
    model.observe([(0,0),(2,0)])
    assert model.choose({},Scene())==1
    assert model.choose({0:1},Scene())==2
    with TemporaryDirectory() as folder:
        u=Universe(folder)
        def act(**d):
            u.apply(dict(d, revision=u.revision))
        act(op='claim', actors=[0], item=0)
        act(op='agent')
        act(op='world')
        act(op='agent')
        assert u.snapshot()['suggestion']==0
        act(op='world')
        assert u.snapshot()['suggestion']==1
        act(op='settle')
        assert u.current.scene.items==(0,1,-1)
        act(op='reset')
        assert u.snapshot()['suggestion'] is None
        act(op='claim',actors=[1],item=2,revoke=True)
        assert u.current.scene.items==(-1,-1,-1)
        u.close()
        u=Universe(folder)
        assert u.current.scene.revoked and u.agent==[False,True]
        u.close()
    print('PASS learned preference, current intent override, scoped reset, replay and revocation')

if __name__=='__main__':
    exercise()
