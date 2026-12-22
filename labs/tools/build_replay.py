"""Build the public read-only example from a pinned WRP laboratory bundle."""
from hashlib import sha256
from io import BytesIO
import argparse
import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
from zipfile import ZipFile

BASE = Path(__file__).resolve().parents[1]


def checked(path, pin):
    data = path.read_bytes()
    if sha256(data).hexdigest() != pin:
        raise ValueError('digest mismatch: ' + path.name)
    return data


def build(core):
    pins = json.loads((BASE/'integrations/f2-lab.json').read_bytes())
    lab = core/'artifacts/ingress'
    kit = checked(lab/'wrp-recovery-v0.6-lab.zip', pins['kit'])
    evidence = checked(lab/'certificates.json', pins['evidence'])
    exporter = checked(core/'tools/project_ingress.py', pins['exporter'])
    with TemporaryDirectory() as tmp:
        work = Path(tmp)
        with ZipFile(BytesIO(kit)) as z:
            z.extractall(work)
        (work/'tools').mkdir()
        (work/'tools/project_ingress.py').write_bytes(exporter)
        (work/'trace.json').write_bytes(evidence)
        subprocess.run(['node', 'conformance/audit_ingress.mjs', 'trace.json', pins['root']],
                       cwd=work, check=True, timeout=30)
        output = subprocess.check_output([sys.executable, '-B', 'tools/project_ingress.py',
                                          'trace.json', pins['root']], cwd=work, timeout=30)
    data = json.loads(output)
    if data['schema'] != 'wrp.f2.projection/1' or data['finalRoot'] != pins['root']:
        raise ValueError('unrecognized projection')
    return json.dumps(data, separators=(',', ':'), sort_keys=True).replace('<', '\\u003c')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--core', type=Path, default=BASE.parents[1]/'WRP')
    parser.add_argument('--check', action='store_true')
    args = parser.parse_args()
    payload = build(args.core)
    path = BASE/'web/index.html'
    html = path.read_text(encoding='utf8')
    marker = '<script type="application/json" id="trace">'
    if html.count(marker) != 1:
        raise ValueError('missing or ambiguous projection marker')
    before, tail = html.split(marker)
    existing, after = tail.split('</script>', 1)
    if args.check:
        if existing != payload:
            raise SystemExit('projection is stale')
    else:
        path.write_text(before + marker + payload + '</script>' + after, encoding='utf8', newline='\n')
    print('Verified web projection', sha256(payload.encode()).hexdigest())
