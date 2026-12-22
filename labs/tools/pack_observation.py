"""Build the bounded local observation demo without runtime keys or databases."""
import argparse
from hashlib import sha256
import json
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo
from build_replay import BASE, checked

FILES = {
    '': ['LICENSE'],
    'labs/tools': ['build_replay.py', 'observe.py'],
    'labs/integrations': ['f2-subscription.json', 'f2_reader.py', 'view_gateway.py'],
    'labs/web': ['observe.html', 'observe.js', 'observe.css', 'replay.css'],
    'tests/integration': ['monitor.py', 'observe_fixture.py', 'observe.cjs'],
}


def build(core, output):
    files = {}
    for folder, names in FILES.items():
        for name in names:
            src = BASE.parent / folder / name
            files['WRP-Platform/'+src.relative_to(BASE.parent).as_posix()] = src.read_bytes()
    pins = json.loads(files['WRP-Platform/labs/integrations/f2-subscription.json'])
    relative = 'artifacts/subscription/wrp-recovery-v0.6-lab.zip'
    files['WRP/'+relative] = checked(core/relative, pins['kit'])
    files['README.md'] = b'# WRP read-only observation lab\n\nRun python WRP-Platform/labs/tools/observe.py --help for local options.\n'
    files['SHA256SUMS'] = ''.join(f'{sha256(data).hexdigest()}  {path}\n'
                                  for path,data in sorted(files.items())).encode()
    with ZipFile(output, 'x') as archive:
        for name, data in sorted(files.items()):
            member = ZipInfo(name)
            member.create_system = 3
            member.external_attr = 0o100644 << 16
            archive.writestr(member, data, compress_type=ZIP_DEFLATED)
    print(output.name, len(files), 'files', sha256(output.read_bytes()).hexdigest())


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path)
    parser.add_argument('--core', type=Path, default=BASE.parents[1]/'WRP')
    args = parser.parse_args()
    build(args.core, args.output)
