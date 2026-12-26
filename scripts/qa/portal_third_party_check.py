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

# Pinned reviewed binary hashes; these QA notices do not establish provenance.
FONT_FILES = {
    'fonts/roboto-condensed-cyrillic.woff2': '952fba48c212d73793dddc1a4b0589dd8098a335b58babe50dd3e9e03c223c51',
    'fonts/roboto-condensed-latin.woff2': '8d230115e58faa2ed303bee567b91d1a792e0c958a0118998b53648b2ab7c057',
    'fonts/Apache-2.0.txt': 'cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30',
    'fonts/RobotoCondensed-QA-NOTICE.txt': 'cd739c4fa4c004d0e7b9f1a756f7af0a5c12e841c470bcefd45c7a76ea0cbfe3',
}
# Public package: exact npm source is known (@fontsource-variable/roboto-condensed 5.2.8), see the notice.
RELEASE_FONT_FILES = {
    **{k: v for k, v in FONT_FILES.items() if 'QA-NOTICE' not in k},
    'fonts/RobotoCondensed-NOTICE.txt': '65fcd254e62aea4345dad9fb52b941b450670c4de1c581f0d55c2fba2bb5d35a',
    'fonts/RobotoCondensed-OFL.txt': '82baba1bc6be17e47b138e90ab99ad134168f931282b68bc560102ab1db743c1',
}
FONT_SUFFIXES = ('.woff2', '.woff', '.ttf', '.otf', '.eot', '.ttc', '.otc')


def require(condition, message):
    if not condition:
        raise ValueError(message)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def check(names, read, target, fonts=FONT_FILES):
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
    # Fail closed for new/modified fonts and for a missing or misleading notice.
    font_paths = {p for p in names if p.lower().startswith('fonts/') or p.lower().endswith(FONT_SUFFIXES)}
    require(font_paths == set(fonts), 'Unexpected or missing QA font/notice path')
    for file, expected in fonts.items():
        require(sha(read(file)) == expected, 'QA font/notice integrity mismatch: '+file)
    return manifest


def verify_dir(root, target, fonts=FONT_FILES):
    root=pathlib.Path(root)
    paths=list(root.rglob('*'))
    require(root.is_dir() and not root.is_symlink() and not any(p.is_symlink() for p in paths), 'Invalid output directory')
    return check([p.relative_to(root).as_posix() for p in paths if p.is_file()],lambda name:(root/name).read_bytes(),target,fonts)


def verify_zip(path, target, fonts=FONT_FILES):
    with zipfile.ZipFile(path) as archive:
        require(not any(info.is_dir() or stat.S_ISLNK(info.external_attr >> 16) for info in archive.infolist()),'Unexpected archive directory or symlink')
        return check(archive.namelist(),archive.read,target,fonts)
