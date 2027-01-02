"""Check and package the local QA build, or with VVR_PORTAL_MODE=player the clean guest build. Uploads nothing."""
import os
import pathlib
import re
import zipfile
import json
from itch_zip_preflight import preflight
from portal_third_party_check import RELEASE_FONT_FILES, verify_dir, verify_zip
from portal_guest_check import verify_no_guest

upload=os.environ.get("VVR_PORTAL_MODE")=="player"
root=pathlib.Path(".tmp/portal-player/itchio" if upload else ".tmp/itch-local-qa/itchio")
output=pathlib.Path(".tmp/VVR-itchio-UPLOAD.zip" if upload else ".tmp/VVR-ITCH-LOCAL-QA-NOT-FOR-UPLOAD.zip")
output.unlink(missing_ok=True)
manifest=verify_dir(root,"itchio",RELEASE_FONT_FILES)
verify_no_guest(root)
files=sorted(root.rglob("*"))
assert root.is_dir() and not any(p.is_symlink() for p in files)
html=(root/"index.html").read_text()
if upload:
    assert not re.search(r"QA|TEST ONLY|Content-Security-Policy",html) and "<title>VIKING VS ROME</title>" in html, "QA label left in the player page"
else:
    assert "ITCH.IO LOCAL QA ONLY" in html and "Content-Security-Policy" in html
assert "vvr-sdk-bootstrap" not in html
# The storage guard must run before the game module.
assert 0<html.index('<script src="./vvr-itch-storage.js"></script>')<html.index('type="module"')
assert not re.search(r'<script[^>]+src=["\']https?://',html,re.I)
assert not (root/"tonconnect-manifest.json").exists()
assert not (root/"tonconnect-icon.png").exists()
for name in ("winged_helmet_warrior","strongman_boulder","whitebeard_mage"):
    assert (root/"art"/f"{name}.webp").read_bytes()!=(pathlib.Path("public/art")/f"{name}.webp").read_bytes(), "Old drawing left for a redrawn hero"
assert all((root/"audio"/f"music_{mood}.mp3").is_file() for mood in ("city","tense","boss")), "Recorded music missing"
scripts=[p for p in files if p.is_file() and p.suffix in (".js",".mjs",".cjs")]
assert scripts and any(("lootborn-portal-release-v1:" if upload else "lootborn-itch-local-qa-v1:") in p.read_text() for p in scripts)
assert not upload or not any(m in p.read_text() for p in scripts for m in ("__VVR_PORTAL_TEST__","lootborn-itch-local-qa-v1:","__lootborn")), "Test hook left"
blocked=("telegram.org","t.me","tonconnect.org","tonapi.io","tonapi.com","monetag.com","supabase.co","supabase.in","sdk.crazygames.com","integration.gamepix.com","bridge.playgama.com")
for path in scripts:
    for host in re.findall(r"https?://([A-Za-z0-9.-]+)",path.read_text()):
        assert not any(host.lower()==d or host.lower().endswith("."+d) for d in blocked), "Blocked external provider in JS"
with zipfile.ZipFile(output,"w",compression=zipfile.ZIP_DEFLATED,compresslevel=6) as archive:
    for path in files:
        if not path.is_file():
            continue
        info=zipfile.ZipInfo(path.relative_to(root).as_posix(),date_time=(2026,1,1,0,0,0))
        info.compress_type=zipfile.ZIP_DEFLATED
        info.external_attr=0o100644<<16
        archive.writestr(info,path.read_bytes(),compresslevel=6)
try:
    verify_zip(output,"itchio",RELEASE_FONT_FILES)
    result=preflight(output)
except Exception:
    output.unlink(missing_ok=True)
    raise
print(f"Verified notices for {len(manifest['packages'])} bundled packages")
# Log only the checked artifact hash and aggregate size; no external uploads.
print(json.dumps({k:v for k,v in result.items() if k!="files"},indent=2))
