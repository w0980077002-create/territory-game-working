"""Check and pack a GamePix build: HOST-PREVIEW for the cabinet's own Preview, or with VVR_PORTAL_MODE=player the clean UPLOAD package for players.
Never the local candidate or the Playgama ZIP."""
import hashlib,json,os,pathlib,re,subprocess,zipfile
from portal_third_party_check import verify_dir,verify_zip,RELEASE_FONT_FILES
from portal_guest_check import verify_no_guest
player=os.environ.get("VVR_PORTAL_MODE")=="player"
root=pathlib.Path(".tmp/portal-player/gamepix" if player else ".tmp/portal-gamepix-host-preview/gamepix")
verify_dir(root,"gamepix",RELEASE_FONT_FILES)
verify_no_guest(root)
html=(root/"index.html").read_text()
sdk="https://integration.gamepix.com/sdk/v3/gamepix.sdk.js"
assert ("<title>VIKING VS ROME</title>" if player else "<title>VIKING VS ROME · HOST-PREVIEW</title>") in html and f'data-mode="{"player" if player else "host-preview"}"' in html and 'data-target="gamepix"' in html
assert ("Content-Security-Policy" in html)!=player and "user-scalable=no" in html
assert html.index("GamePixConfig=")<html.index('<script src="'+sdk+'"></script>')<html.index("vvr-sdk-bootstrap.js")
for word in ("LOCAL CANDIDATE","CABINET QA","TEST ONLY","telegram.org/js","playgama",*(["PREVIEW","QA"] if player else [])):
    assert word not in html,word
assert "GAMEPIX HOST-PREVIEW ONLY" in (root/"vvr-sdk-bootstrap.js").read_text()
code="".join(p.read_text() for p in sorted((root/"assets").glob("*.js")))
own,rest=("lootborn-portal-release-v1:","lootborn-gamepix-host-preview-v1:") if player else ("lootborn-gamepix-host-preview-v1:","lootborn-portal-release-v1:")
assert own in code
for other in (rest,"lootborn-gamepix-candidate-v1:","lootborn-portal-cabinet-v1:","__VVR_PORTAL_TEST__",*(["vvr_sdk_test_progress_v1"] if player else ["vvr_progress_v1"])):
    assert other not in code,other
for host in re.findall(r"https?://([A-Za-z0-9.-]+)",code):
    assert host.lower() in ("www.w3.org","react.dev","127.0.0.1"),host  # the last one is behind a hostname check
for folder,pattern,to in (("assets/portal-audio","*.mp3","audio"),("assets/portal-art","*.webp","art")):
    for item in pathlib.Path(folder).glob(pattern):
        assert item.read_bytes()==(root/to/item.name).read_bytes(),item
files=sorted(p for p in root.rglob("*") if p.is_file())
assert not any(p.name=="tonconnect-manifest.json" for p in files)
out=pathlib.Path(".tmp/gamepix-upload/VVR-gamepix-UPLOAD.zip" if player else ".tmp/gamepix-host-preview/VVR-gamepix-HOST-PREVIEW.zip")
out.parent.mkdir(parents=True,exist_ok=True)
# Fixed order and dates: the same build always gives the same archive.
with zipfile.ZipFile(out,"w") as z:
    for f in files:
        info=zipfile.ZipInfo(f.relative_to(root).as_posix(),(2026,1,1,0,0,0));info.compress_type=zipfile.ZIP_DEFLATED;info.external_attr=0o644<<16
        z.writestr(info,f.read_bytes(),compresslevel=6)
with zipfile.ZipFile(out) as z:
    assert z.testzip() is None and "index.html" in z.namelist()
verify_zip(out,"gamepix",RELEASE_FONT_FILES)
sha=lambda data:hashlib.sha256(data).hexdigest()
git=lambda *a:subprocess.run(["git",*a],capture_output=True,text=True,check=True).stdout.strip()
manifest={"package":out.name,"purpose":"GamePix players; not submitted" if player else "GamePix cabinet Preview only; not submitted","commit":os.environ.get("SOURCE_SHA") or git("rev-parse","HEAD"),
 "dirty":bool(git("status","--porcelain","--untracked-files=no")),"zipBytes":out.stat().st_size,"zipSha256":sha(out.read_bytes()),"unpackedBytes":sum(f.stat().st_size for f in files),
 "files":{f.relative_to(root).as_posix():{"bytes":f.stat().st_size,"sha256":sha(f.read_bytes())} for f in files}}
out.with_suffix(".manifest.json").write_text(json.dumps(manifest,indent=1)+"\n")
print({k:v for k,v in manifest.items() if k!="files"},len(files),"files")
