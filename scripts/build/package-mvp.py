"""Produce classroom ZIPs from committed sources. Offline mode uses a locally built image."""
import argparse
import hashlib
from pathlib import Path
import subprocess
import tempfile
import zipfile

root = Path(__file__).resolve().parents[2]
parser = argparse.ArgumentParser()
parser.add_argument('--offline', action='store_true')
offline = parser.parse_args().offline
name = 'Tonik-MVP-2.0-' + ('Docker-amd64' if offline else 'Source')
folder = root / 'artifacts'
folder.mkdir(exist_ok=True)
archive = folder / (name + '.zip')


def run(*args):
    subprocess.run(args, cwd=root, check=True)


with tempfile.TemporaryDirectory() as tmp:
    files = Path(tmp)
    if offline:
        run('docker', 'build', '--platform', 'linux/amd64', '-t', 'tonik-mvp:2.0', '.')
        run('docker', 'save', '-o', str(files / 'tonik-image.tar'), 'tonik-mvp:2.0')
    else:
        source = files / 'source.zip'
        run('git', 'archive', '--format=zip', '-o', str(source), 'HEAD')
        with zipfile.ZipFile(source) as sources:
            sources.extractall(files)
        source.unlink()
    with zipfile.ZipFile(archive, 'w', compression=zipfile.ZIP_DEFLATED, compresslevel=2) as out:
        for path in sorted(files.rglob('*')):
            if path.is_file():
                out.write(path, name + '/' + path.relative_to(files).as_posix())
        for launcher in ['START.txt', 'start.sh', 'start.cmd']:
            out.write(root / 'distribution' / launcher, name + '/' + launcher)
        out.write(root / 'catalog/slow.wav', name + '/samples/slow.wav')
        if offline:
            out.write(root / "catalog/tracks.json", name + "/credits.json")
digest = hashlib.sha256()
with archive.open('rb') as stream:
    for block in iter(lambda: stream.read(1024 * 1024), b''):
        digest.update(block)
archive.with_suffix('.zip.sha256').write_text(digest.hexdigest() + '  ' + archive.name + '\n')
print(archive)
