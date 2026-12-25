"""Independently gate portal QA directories and ZIPs on bundled notices."""
import hashlib
import json
import pathlib
import re
import stat
import zipfile

MANIFEST = 'third-party/manifest.json'
NOTICE = re.compile(r'third-party/licenses/[0-9a-f]{24}/(?:licen[cs]e|copying|notice)(?:[._-][A-Za-z0-9._-]+)?', re.I)
CHUNK = re.compile(r'assets/[A-Za-z0-9._-]+\.js')
KEY = re.compile(r'node_modules/(?:@[^/]+/)?[^/]+(?:/node_modules/(?:@[^/]+/)?[^/]+)*')


def require(condition, message):
    if not condition:
        raise ValueError(message)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def check(names, read, target):
    require(len(names) == len(set(names)), 'Duplicate archive paths')
    for name in names:
        require(not name.startswith('/') and '\\' not in name and all(p not in ('', '.', '..') for p in name.split('/')), 'Unsafe path: '+name)
    available = set(names)
    require(MANIFEST in available, 'Missing third-party manifest')
    manifest = json.loads(read(MANIFEST))
    require(manifest['schema'] == 1 and manifest['target'] == target, 'Wrong manifest schema/target')
    package_keys, notice_paths, chunk_paths, referenced = set(), set(), set(), set()
    for package in manifest['packages']:
        key=package['key']
        require(KEY.fullmatch(key) is not None and key not in package_keys and all(p not in ('.','..') for p in key.split('/')), 'Invalid package key')
        require(package['name'] == key.rsplit('node_modules/',1)[-1] and all(isinstance(package[x],str) and package[x] for x in ('version','license')), 'Invalid package metadata')
        package_keys.add(key)
        prefix = 'third-party/licenses/'+sha((key+'@'+package['version']).encode())[:24]+'/'
        primary = False
        for notice in package['files']:
            file=notice['file']
            require(NOTICE.fullmatch(file) is not None and file.startswith(prefix) and file not in notice_paths and file in available, 'Invalid/missing notice: '+file)
            data=read(file)
            require(bool(data) and len(data)==notice['bytes'] and sha(data)==notice['sha256'], 'Notice integrity mismatch: '+file)
            primary |= bool(re.match(r'^(licen[cs]e|copying)(?:$|[._-])',file.rsplit('/',1)[-1],re.I))
            notice_paths.add(file)
        require(primary, 'Package missing primary license: '+key)
    for chunk in manifest['chunks']:
        file=chunk['file']
        require(CHUNK.fullmatch(file) is not None and file not in chunk_paths and file in available, 'Invalid/missing JS chunk: '+file)
        require(sha(read(file))==chunk['sha256'], 'JS chunk integrity mismatch: '+file)
        keys=chunk['packages']
        require(len(keys)==len(set(keys)) and set(keys)<=package_keys, 'Unknown dependency in chunk: '+file)
        referenced.update(keys)
        chunk_paths.add(file)
    require(bool(package_keys) and package_keys == referenced, 'Missing or unreferenced bundled dependencies')
    require(bool(chunk_paths) and chunk_paths == {p for p in names if p.startswith('assets/') and p.endswith(('.js','.mjs','.cjs'))}, 'JS chunk inventory mismatch')
    require(notice_paths | {MANIFEST} == {p for p in names if p.startswith('third-party/')}, 'Unexpected or missing third-party files')
    return manifest


def verify_dir(root, target):
    root=pathlib.Path(root)
    paths=list(root.rglob('*'))
    require(root.is_dir() and not root.is_symlink() and not any(p.is_symlink() for p in paths), 'Invalid output directory')
    return check([p.relative_to(root).as_posix() for p in paths if p.is_file()],lambda name:(root/name).read_bytes(),target)


def verify_zip(path, target):
    with zipfile.ZipFile(path) as archive:
        require(not any(info.is_dir() or stat.S_ISLNK(info.external_attr >> 16) for info in archive.infolist()),'Unexpected archive directory or symlink')
        return check(archive.namelist(),archive.read,target)
