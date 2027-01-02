"""No portal package may carry the road guest: not as a file, a name, a line or a frame of the shared boss atlas."""
import pathlib,re
WORDS=re.compile(rb"cappuc|ballerina|"+"|".join(("Капуч","Балерин","Берегись паутины")).encode(),re.I)
def verify_no_guest(root):
    root=pathlib.Path(root)
    for item in root.rglob("*"):
        if not item.is_file():continue
        assert not re.search("cappuc|ballerina",item.name,re.I),f"Road guest left: {item}"
        assert "snow_troll" not in item.name,f"Telegram holiday left: {item}"
        if item.suffix in (".js",".css",".json",".html",".txt",".svg"):assert not WORDS.search(item.read_bytes()),f"Road guest left in {item}"
    # scripts/prepare_portal_guest.py --check proves this atlas holds every other boss frame unchanged.
    atlas=(root/"art/animation-bosses.webp").read_bytes()
    assert atlas==pathlib.Path("assets/portal-art/animation-bosses.webp").read_bytes()!=pathlib.Path("public/art/animation-bosses.webp").read_bytes(),"Road guest left in the boss atlas"
