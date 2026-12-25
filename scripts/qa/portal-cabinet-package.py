"""Conservative preflight + deterministic root-level ZIP. Not platform approval."""
import hashlib, os, pathlib, re, zipfile
from portal_third_party_check import verify_dir, verify_zip
target=os.environ["VVR_PORTAL_PREVIEW"]
urls={
    "crazygames":"https://sdk.crazygames.com/crazygames-sdk-v3.js",
    "gamepix":"https://integration.gamepix.com/sdk/v3/gamepix.sdk.js",
    "playgama":"https://bridge.playgama.com/v2/stable/playgama-bridge.js",
}
root=pathlib.Path(".tmp/portal-cabinet")/target
output=pathlib.Path(".tmp/cabinet-packages")
output.mkdir(exist_ok=True)
archive=output/f"VVR-{target}-CABINET-QA-ONLY.zip"
checksum=archive.with_suffix(".sha256")
archive.unlink(missing_ok=True)
checksum.unlink(missing_ok=True)
manifest=verify_dir(root,target)
files=sorted(p for p in root.rglob("*") if p.is_file())
assert files and len(files)<=1000, "File count budget"
assert not any(p.is_symlink() for p in root.rglob("*")), "Symlink not permitted"
assert sum(p.stat().st_size for p in files)<=50*1024*1024, "Uncompressed budget >50MiB"
html=(root/"index.html").read_text()
assert "CABINET QA ONLY" in html and "REAL SDK LOCAL TEST ONLY" not in html
assert f'data-target="{target}"' in html and 'data-mode="cabinet"' in html
assert html.count("data-sdk=")==1 and f'data-sdk="{urls[target]}"' in html
assert not re.search(r'<script[^>]+src="https?://',html), "Unexpected eager external script"
entry=re.search(r'data-entry="(\./assets/[^"]+)"',html)
assert entry and (root/entry.group(1)).is_file()
assert 'inert aria-busy="true"' in html
assert not (root/"tonconnect-manifest.json").exists()
assert not (root/"tonconnect-icon.png").exists()
assert "telegram.org/js/telegram-web-app.js" not in html
if target=="gamepix":
    assert 'user-scalable=no' in html, "GamePix viewport requirement"
    assert "lifecycle:'manual'" in (root/"vvr-gamepix-config.js").read_text()
if target=="playgama":
    assert (root/"playgama-bridge-config.json").is_file()
js=[p for p in files if p.suffix in (".js",".mjs")]
game_js=[p for p in js if p.parent.name=="assets"]
assert game_js, "Missing game scripts"
assert any("lootborn-portal-cabinet-v1:" in p.read_text() for p in game_js), "Missing isolated cabinet save key"
if target=="playgama":
    assert any("vvr_cabinet_progress_v1" in p.read_text() for p in game_js)
failures=[]
for p in game_js:
    content=p.read_text()
    for marker in ("__VVR_PORTAL_TEST__", "__lootborn", "lootborn-portal-sdk-test-v1:", "vvr_sdk_test_progress_v1"):
        if marker in content: failures.append((p.name,marker))
    # Actual provider endpoints, not dormant enum strings or arbitrary text labels.
    for host in re.findall(r'https?://([A-Za-z0-9.-]+)',content):
        host=host.lower()
        if any(host==d or host.endswith("."+d) for d in ("telegram.org","t.me","tonconnect.org","tonapi.io","tonapi.com","monetag.com","supabase.co","supabase.in")):
            failures.append((p.name,host))
    if "TonConnect" in p.name or "tonconnect" in p.name.lower():
        failures.append((p.name,"TON Connect chunk"))
assert not failures, "Blocked providers/test code: "+str(sorted(set(failures)))
with zipfile.ZipFile(archive,"w",compression=zipfile.ZIP_DEFLATED,compresslevel=6) as z:
    for p in files:
        rel=p.relative_to(root).as_posix()
        info=zipfile.ZipInfo(rel,date_time=(2026,1,1,0,0,0))
        info.compress_type=zipfile.ZIP_DEFLATED
        info.external_attr=0o100644<<16
        z.writestr(info,p.read_bytes(),compresslevel=6)
with zipfile.ZipFile(archive) as z:
    assert "index.html" in z.namelist() and len(z.namelist())==len(files)
    assert z.testzip() is None, "Corrupt ZIP"
try:
    verify_zip(archive,target)
except Exception:
    archive.unlink(missing_ok=True)
    raise
print(f"Verified notices for {len(manifest['packages'])} bundled packages")
sha=hashlib.sha256(archive.read_bytes()).hexdigest()
checksum.write_text(f"{sha}  {archive.name}\n")
print(f"CABINET QA ONLY: {target} {len(files)} files, {archive.stat().st_size} ZIP bytes, SHA256 {sha}")
