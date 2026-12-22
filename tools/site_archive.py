"""Create and verify the exact unsigned static portal ZIP without a package manager."""
from argparse import ArgumentParser
from hashlib import sha256
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

ROOT = Path(__file__).resolve().parents[1]


def sources(root):
    raw = (root / "release-manifest.json").read_bytes()
    manifest = json.loads(raw)
    if manifest["schema"] != "wrp-static-web-release/1" or manifest["signed"] is not False:
        raise ValueError("not a preview manifest")
    paths = {}
    for path in root.rglob("*"):
        if path.is_symlink() or (hasattr(path, "is_junction") and path.is_junction()):
            raise ValueError("invalid release entry")
        if path.is_dir():
            continue
        name = path.relative_to(root).as_posix()
        if (not path.is_file() or not re.fullmatch(r"[a-zA-Z0-9_./-]{1,200}", name)
                or any(part.startswith(".") for part in name.split("/"))):
            raise ValueError("invalid release input")
        paths[name] = path.read_bytes()
    expected = {"release-manifest.json": raw}
    for entry in manifest["files"]:
        name = entry["path"]
        data = paths[name]
        if (name in expected or len(data) != entry["bytes"]
                or sha256(data).hexdigest() != entry["sha256"]):
            raise ValueError("duplicate or modified release input")
        expected[name] = data
    if paths != expected or len({name.lower() for name in paths}) != len(paths):
        raise ValueError("unexpected release files")
    return manifest, paths


def archive(directory, extract=None, trial=False):
    manifest, paths = sources(ROOT / "dist")
    version = manifest["version"]
    if not re.fullmatch(r"0\.\d+\.\d+-alpha\.\d+", version):
        raise ValueError("expected an alpha release")
    if not trial:
        if manifest["sourceState"] != {"WRP": "clean", "WRP-Platform": "clean"}:
            raise ValueError("distribution requires clean source checkouts")
        subprocess.run(["node", "tools/check-site.mjs"], cwd=ROOT, check=True,
                       env=dict(os.environ, WRP_REQUIRE_CLEAN="1"))
    directory.mkdir(exist_ok=True, parents=True)
    name = "local-trial.zip" if trial else f"WRP-Platform-{version}-controlled-preview-unsigned-web.zip"
    output = directory / name
    digest_path = output.with_suffix(".zip.sha256")
    if output.exists() or digest_path.exists():
        raise FileExistsError("use an empty output directory")
    with ZipFile(output, "x") as zipped:
        for key, data in sorted(paths.items()):
            item = ZipInfo(key, date_time=(2000, 1, 1, 0, 0, 0))
            item.create_system = 3
            item.external_attr = 0o100644 << 16
            zipped.writestr(item, data, compress_type=ZIP_DEFLATED, compresslevel=9)
    with tempfile.TemporaryDirectory(dir=directory) as temp:
        target = Path(temp) if extract is None else extract
        if extract is not None:
            target.mkdir()
        if os.name == "nt":
            subprocess.run(["tar", "-xf", str(output), "-C", str(target)], check=True)
        else:
            with ZipFile(output) as zipped:
                zipped.extractall(target)
        if sources(target) != (manifest, paths):
            raise ValueError("site archive mismatch")
    digest = sha256(output.read_bytes()).hexdigest()
    with digest_path.open("x", encoding="ascii", newline="\n") as dest:
        dest.write(f"{digest}  {name}\n")
    print("Verified", len(paths), "files in", name, digest)


if __name__ == "__main__":
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--trial", action="store_true", help="Disposable copy for a local test, source may be modified")
    args = parser.parse_args()
    archive(args.output, args.output / "site" if args.trial else None, args.trial)
