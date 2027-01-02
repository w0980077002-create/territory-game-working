"""Conservative preflight + deterministic root-level ZIP. Not platform approval."""
import hashlib, json, os, pathlib, re, zipfile
from portal_third_party_check import FONT_FILES, RELEASE_FONT_FILES, verify_dir, verify_zip
from portal_guest_check import verify_no_guest
target=os.environ["VVR_PORTAL_PREVIEW"]
release=os.environ.get("VVR_PORTAL_MODE")=="release"
upload=os.environ.get("VVR_PORTAL_MODE")=="player"  # clean CrazyGames package for real players
assert not upload or target=="crazygames", "Player package here is CrazyGames only"
assert not release or target=="playgama", "Public package is prepared for Playgama only"
player=release or target=="crazygames"  # approved heroes and recorded sound
fonts=RELEASE_FONT_FILES if player else FONT_FILES
label="PUBLIC" if release else "UPLOAD" if upload else "CABINET-QA-ONLY"
namespace="lootborn-portal-release-v1:" if release or upload else "lootborn-portal-cabinet-v1:"
progress="vvr_progress_v1" if release else "vvr_cabinet_progress_v1"
urls={
    "crazygames":"https://sdk.crazygames.com/crazygames-sdk-v3.js",
    "gamepix":"https://integration.gamepix.com/sdk/v3/gamepix.sdk.js",
    "playgama":"https://bridge.playgama.com/v2/stable/playgama-bridge.js",
}
root=pathlib.Path(".tmp/portal-release" if release else ".tmp/portal-player" if upload else ".tmp/portal-cabinet")/target
output=pathlib.Path(".tmp/cabinet-packages")
output.mkdir(exist_ok=True)
archive=output/f"VVR-{target}-{label}.zip"
checksum=archive.with_suffix(".sha256")
archive.unlink(missing_ok=True)
checksum.unlink(missing_ok=True)
manifest=verify_dir(root,target,fonts)
files=sorted(p for p in root.rglob("*") if p.is_file())
assert files and len(files)<=1000, "File count budget"
assert not any(p.is_symlink() for p in root.rglob("*")), "Symlink not permitted"
assert sum(p.stat().st_size for p in files)<=50*1024*1024, "Uncompressed budget >50MiB"
html=(root/"index.html").read_text()
if release:
    assert not re.search(r"QA ONLY|TEST ONLY|Content-Security-Policy",html), "QA fence left in the public page"
    tag=f'<head><script src="{urls[target]}"></script>'
    assert tag in html and html.count(f'src="{urls[target]}"')==1, "Bridge must be the first script of <head>, not deferred"
    assert not re.search(r'<link[^>]+href="\./assets/',html), "Game styles must wait for Bridge"
    assert all(p.relative_to(root).as_posix().isascii() and " " not in p.name for p in files), "Latin paths only"
elif upload:
    assert not re.search(r"QA|TEST ONLY|Content-Security-Policy",html) and "<title>VIKING VS ROME</title>" in html, "QA fence left in the player page"
else:
    assert "CABINET QA ONLY" in html and "REAL SDK LOCAL TEST ONLY" not in html
assert f'data-target="{target}"' in html and 'data-mode="'+("release" if release else "player" if upload else "cabinet")+'"' in html
assert html.count("data-sdk=")==1 and f'data-sdk="{urls[target]}"' in html
assert release or not re.search(r'<script[^>]+src="https?://',html), "Unexpected eager external script"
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
assert any(namespace in p.read_text() for p in game_js), "Missing isolated save key"
if target=="playgama":
    assert any(progress in p.read_text() for p in game_js)
failures=[]
if release:
    for p in game_js:
        for marker in ("localStorage","sessionStorage","indexedDB","createOscillator"):
            if marker in p.read_text(): failures.append((p.name,marker))
if player:
    music=[f"music_{mood}.mp3" for mood in ("city","tense","boss")]
    absent=[name for name in music if not (root/"audio"/name).is_file()]
    heroes={name:(root/"art"/f"{name}.webp").read_bytes()==(pathlib.Path("public/art")/f"{name}.webp").read_bytes() for name in ("winged_helmet_warrior","strongman_boulder","whitebeard_mage")}
    art=json.loads(pathlib.Path("assets/portal-art/portal-art.json").read_text())
    assert all(name in art["clips"] and not same for name,same in heroes.items()), "Old drawing left for a redrawn hero"
    assert all((root/"art"/f"run-{name}.webp").read_bytes()!=(pathlib.Path("public/art")/f"run-{name}.webp").read_bytes() for name in heroes), "Old run drawing left"
    assert (root/"art/animation-allies.webp").read_bytes()!=pathlib.Path("public/art/animation-allies.webp").read_bytes(), "Old shared atlas left"
    verify_no_guest(root)
    if absent: print("NOT READY FOR UPLOAD, music missing:",", ".join(absent))
for p in game_js:
    content=p.read_text()
    for marker in ("__VVR_PORTAL_TEST__", "__lootborn", "lootborn-portal-sdk-test-v1:", "vvr_sdk_test_progress_v1")+(("lootborn-portal-cabinet-v1:","vvr_cabinet_progress_v1","Playgama: save") if release else ("lootborn-portal-cabinet-v1:",) if upload else ()):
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
    verify_zip(archive,target,fonts)
except Exception:
    archive.unlink(missing_ok=True)
    raise
print(f"Verified notices for {len(manifest['packages'])} bundled packages")
sha=hashlib.sha256(archive.read_bytes()).hexdigest()
checksum.write_text(f"{sha}  {archive.name}\n")
print(f"{label}: {target} {len(files)} files, {archive.stat().st_size} ZIP bytes, SHA256 {sha}")
