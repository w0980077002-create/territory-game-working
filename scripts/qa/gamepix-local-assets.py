"""Audit the GamePix-specific loopback-only candidate. This is never a submission ZIP."""
import hashlib,json,pathlib,re,zipfile
from portal_third_party_check import verify_dir,verify_zip,RELEASE_FONT_FILES
root=pathlib.Path(".tmp/portal-gamepix-candidate/gamepix")
manifest=verify_dir(root,"gamepix",RELEASE_FONT_FILES)
html=(root/"index.html").read_text()
assert "GAMEPIX LOCAL CANDIDATE ONLY" in html
assert 'data-mode="local"' in html and 'data-target="gamepix"' in html
assert "CABINET QA ONLY" not in html and "Content-Security-Policy" in html
assert html.index("vvr-gamepix-config.js")<html.index("vvr-sdk-bootstrap.js")
assert 'user-scalable=no' in html and 'telegram.org/js' not in html
assert "SDK TEST ONLY: not a submission or production build" in (root/"vvr-sdk-bootstrap.js").read_text()
assert not (root/"tonconnect-manifest.json").exists()
for item in pathlib.Path("assets/portal-audio").glob("*.mp3"):
    assert item.read_bytes()==(root/"audio"/item.name).read_bytes(),item
assert (root/"audio/PORTAL-LICENSE.txt").read_bytes()==pathlib.Path("assets/portal-audio/LICENSE.txt").read_bytes()
for item in pathlib.Path("assets/portal-art").glob("*.webp"):
    assert item.read_bytes()==(root/"art"/item.name).read_bytes(),item
files=sorted(p for p in root.rglob("*") if p.is_file())
assert len(files)<1000 and sum(p.stat().st_size for p in files)<50*1024*1024
for item in (root/"assets").glob("*.js"):
    text=item.read_text()
    assert 'lootborn-portal-release-v1:playgama' not in text
    for host in re.findall(r"https?://([A-Za-z0-9.-]+)",text):
        assert host.lower() in ("www.w3.org","react.dev","127.0.0.1"),(item,host)
print(f"GamePix local-only {len(files)} files; {sum(p.stat().st_size for p in files)} bytes; {len(manifest['packages'])} bundled notices verified")
# Deliberately retain loopback guard in this handoff archive.
out=pathlib.Path(".tmp/gamepix-local-handoff/VVR-gamepix-LOCAL-CANDIDATE-DO-NOT-UPLOAD.zip")
out.parent.mkdir(parents=True,exist_ok=True)
with zipfile.ZipFile(out,"w",compression=zipfile.ZIP_DEFLATED,compresslevel=6) as z:
    for f in files:
        z.write(f,f.relative_to(root).as_posix())
with zipfile.ZipFile(out) as z:
    assert z.testzip() is None
verify_zip(out,"gamepix",RELEASE_FONT_FILES)
sha=hashlib.sha256(out.read_bytes()).hexdigest()
out.with_suffix(".sha256").write_text(f"{sha}  {out.name}\n")
print("Local handoff SHA256",sha)
