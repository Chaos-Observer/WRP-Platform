"""Run both sibling trees with fresh outputs. Does not contact remote witnesses."""
import argparse
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys
from time import monotonic
from urllib.parse import unquote

PLATFORM = Path(__file__).resolve().parents[1]
CORE = PLATFORM.parent / 'WRP'


def sources():
    trees = {CORE: ('wrp','wrp_runtime','wrp_lab','conformance','specs','tools','docs'),
             PLATFORM: ('tools','tests','labs','docs','src','deploy','public','.github')}
    for root, folders in trees.items():
        for name in ['README.md','README.zh-CN.md','LICENSE','pyproject.toml','package.json','pnpm-lock.yaml','index.html','vite.config.ts','playwright.config.ts','playwright.production.config.ts']:
            if (root/name).is_file():
                yield root/name
        for folder in folders:
            for path in sorted((root/folder).rglob('*')):
                if path.is_file() and '__pycache__' not in path.parts and path.suffix in {
                        '.md','.py','.js','.mjs','.cjs','.css','.html','.json','.svg','.toml','.tsx','.ts','.yml','.cmd','.webmanifest','.xml'}:
                    yield path


def audit():
    hashes = {}
    broken = []
    for path in sources():
        hashes[path.relative_to(PLATFORM.parent).as_posix()] = hashlib.sha256(path.read_bytes()).hexdigest()
        if path.suffix == '.md':
            for link in re.findall(r'\]\(([^)]+)\)',path.read_text('utf8')):
                target = unquote(link.split('#')[0])
                if target and ':' not in target and not (path.parent/target).exists():
                    broken.append((path.name,target))
    return hashes, broken


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--suite',choices=['all','platform','core'],default='all')
    parser.add_argument('--quic',action='store_true')
    parser.add_argument('--archives', action='store_true', help='also require the separately provisioned pinned lab archives and their manifests')
    parser.add_argument('--jobs',type=int,default=4)
    args = parser.parse_args()
    if not (CORE/'tools/verify.py').is_file() or not __debug__:
        parser.error('Requires adjacent WRP sources and Python assertions')
    folder = PLATFORM/'reports'/datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S.%fZ')
    folder.mkdir(parents=True)
    print(folder,flush=True)
    env = dict(os.environ, PYTHONDONTWRITEBYTECODE='1', PYTHONUTF8='1', WRP_PYTHON=sys.executable,
               WRP_SCREENSHOTS=str(folder))
    env.pop('PYTHONOPTIMIZE',None)
    # Windows venv python.exe can be a redirector. Target the actual worker so a
    # forced crash test cannot leave an orphan holding the SQLite directory open.
    if os.name=='nt' and sys.prefix!=sys.base_prefix:
        import sysconfig
        env['WRP_TEST_INTERPRETER'] = sys._base_executable
        env['PYTHONPATH'] = os.pathsep.join(filter(None,[sysconfig.get_paths()['purelib'],env.get('PYTHONPATH')]))
    env['PYTHONPATH'] = os.pathsep.join(filter(None, [str(CORE),env.get('PYTHONPATH')]))
    python = [sys.executable,'-B']
    jobs = []
    if args.suite != 'platform':
        jobs.append(('core',CORE,python+['tools/verify.py','--jobs',str(args.jobs)]))
    if args.suite != 'core':
        python_cases = ['fs1_handoff','monitor','test_live','agent_policy','federation','isolation','portal_independence']
        chrome_cases = ['cost','replay','live','universe']
        if args.archives:
            python_cases.extend(['reader','fs1_reader'])
            chrome_cases.append('observe')
        for name in python_cases:
            jobs.append((name,PLATFORM,python+['tests/integration/'+name+'.py']))
        for name in chrome_cases:
            extra = [sys.executable] if name in ('live','universe') else []
            jobs.append(('chrome-'+name,PLATFORM,['node','tests/integration/'+name+'.cjs',*extra]))
        jobs.append(('chrome-worlds',PLATFORM,python+['labs/tools/worlds.py','--check']))
    if args.quic:
        if args.suite!='core':
            jobs.append(('quic-route',PLATFORM,python+['tests/integration/receipt_route.py']))
        if args.suite!='platform':
            jobs.append(('quic-continuity',CORE,python+['conformance/quic_continuity.py']))
            jobs.append(('quic-mesh',CORE,python+['conformance/mesh_quic.py']))
    before, broken = audit()
    manifests = sorted((CORE/'artifacts').glob('*/SHA256SUMS')) if args.archives else []
    checked = 0
    for manifest in manifests:
        base = CORE if manifest.parent.name=='frame-fence-ssh' else manifest.parent
        for line in manifest.read_text('utf8').splitlines():
            if not line.strip():
                continue
            expected, name = line.split(maxsplit=1)
            target = (base/name).resolve()
            if (not target.is_relative_to(CORE) or not target.is_file()
                    or hashlib.sha256(target.read_bytes()).hexdigest()!=expected):
                broken.append((manifest.parent.name,name))
            checked+=1
    if args.archives and (not manifests or not checked):
        broken.append(('artifacts','no SHA256SUMS'))
    print(len(manifests),'manifests,',checked,'entries',flush=True)
    (folder/'inputs.json').write_text(json.dumps(before,indent=2),encoding='utf8')
    results = []
    for name,root,command in jobs:
        start = monotonic()
        log = folder/(name+'.log')
        with log.open('wb') as out:
            try:
                code = subprocess.run(command,cwd=root,env=env,stdout=out,stderr=subprocess.STDOUT,
                                      timeout=1800 if name=='core' else 240).returncode
            except (OSError,subprocess.TimeoutExpired) as exc:
                out.write(str(exc).encode())
                code = 124
        results.append(dict(name=name,code=code,seconds=round(monotonic()-start,2)))
        print(name,code,flush=True)
    after, _ = audit()
    changed = sorted(k for k in set(before)|set(after) if before.get(k)!=after.get(k))
    ok = not broken and not changed and all(r['code']==0 for r in results)
    report = dict(passed=ok,suite=args.suite,quic=args.quic,archives=args.archives,python=sys.version.split()[0],
                  files=len(before),manifests=len(manifests),entries=checked,broken=broken,changed=changed,checks=results)
    (folder/'report.json').write_text(json.dumps(report,indent=2),encoding='utf8')
    print('PASS' if ok else 'FAIL',len(results),'groups,',len(broken),'links missing,',len(changed),'inputs changed')
    return 0 if ok else 1


if __name__=='__main__':
    raise SystemExit(main())
