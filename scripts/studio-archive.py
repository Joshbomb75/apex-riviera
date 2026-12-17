"""Read both archives without extracting executables. Compare every payload member."""
import hashlib
import json
import os
from pathlib import Path
import stat
from zipfile import ZipFile

ARCHIVE = 'Apex-Riviera-4.13.2-Windows-x64.zip'
REFERENCE = '58a91ee3bee4df71e587fa0e8106026ee531da440374c9ef950d7916bb8a0da4'


def require(value, message):
    if not value:
        raise ValueError(message)


def digest(stream):
    return hashlib.file_digest(stream, 'sha256').hexdigest()


def inventory(folder, expected):
    path = folder / ARCHIVE
    with path.open('rb') as f:
        actual = digest(f)
    require(actual == expected, 'incorrect ZIP digest')
    require((folder / (ARCHIVE + '.sha256')).read_text().split() == [actual, ARCHIVE], 'checksum file')
    files = {}
    with ZipFile(path) as z:
        for member in z.infolist():
            name = member.filename
            require(name not in files and not Path(name).is_absolute() and '..' not in Path(name).parts,
                    'unexpected or duplicate member')
            require(not stat.S_ISLNK(member.external_attr >> 16), 'symbolic link')
            with z.open(member) as f:
                files[name] = [member.file_size, digest(f)]
    require({'Apex Riviera.exe', 'resources/app.asar', 'resources/wheel.exe'} <= files.keys(), 'missing executable')
    return files


if __name__ == '__main__':
    record = json.loads(Path('checks', ARCHIVE + '.checks.json').read_bytes())
    current = os.environ['VERIFIED_ZIP']
    require(record['schema'] == 2 and record['archive'] == ARCHIVE, 'record metadata')
    require(record['sha256'] == current == record['windowsDigest'] == record['packageDigest'], 'different bytes')
    require(record['runner'] == 'Windows-X64' and record['hardware'] == 'pending', 'runner or driver record')
    require(record['ref'] == 'refs/heads/studio-infra-pilot' == os.environ['GITHUB_REF'], 'wrong ref')
    context = [os.environ[k] for k in ('GITHUB_SHA','GITHUB_RUN_ID','GITHUB_RUN_ATTEMPT')]
    require([record[k] for k in ('commit','run','attempt')] == context, 'mismatched run')
    require(record['checks'] == {k:'success' for k in ('security','package','menu','gameplay','windows')}, 'missing checks')
    roles = 'dependencies js cpp regression memory package menu gameplay windows'.split()
    require(record['receipts'] == {r:'/'.join(context) for r in roles}, 'stale or missing results')
    before = inventory(Path('accepted'), REFERENCE)
    after = inventory(Path('rehearsal'), current)
    changed = sorted(n for n in before.keys() | after.keys() if before.get(n) != after.get(n))
    print('Recorded evidence', json.dumps(record, sort_keys=True))
    print('Verified archive', current, 'Reference', REFERENCE)
    print('Payload members', len(before), len(after), 'changed', changed)
    require(not changed, 'rehearsal payload differs from accepted game')
    print('Payload manifest SHA-256', hashlib.sha256(json.dumps(after, sort_keys=True).encode()).hexdigest())
