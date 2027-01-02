"""Northern Mine for the harbour painting: public/art/windows/harbor-mine.webp + src/data/harbor-mine.json.

Everything is cut from the project's own pictures (harbor.webp, living/props.webp, animation-bosses.webp, ui icons),
so the mine shares the light and brush of the harbour. Run from the repository root: python3 scripts/art/build-harbor-mine.py
"""
import json, math
from PIL import Image, ImageChops, ImageDraw, ImageEnhance, ImageFilter

ART = 'public/art/'
K = 2  # sprites are kept at twice the painting's scale for the close view
L = Image.LANCZOS
rgba = lambda name: Image.open(ART + name + '.webp').convert('RGBA')
harbor, props, icons = rgba('windows/harbor'), rgba('living/props'), {n: rgba(n) for n in ('ui-coins', 'ui-extra1', 'icons/cur-awake-shard')}


def cut(image, box, outline=None, scale=K, feather=.7):
    """Crop a piece and keep only the hand-traced outline (coordinates of the source picture)."""
    piece = image.crop(box)
    piece = piece.resize((round(piece.width * scale), round(piece.height * scale)), L)
    if outline:
        big = Image.new('L', (piece.width * 2, piece.height * 2))
        ImageDraw.Draw(big).polygon([((x - box[0]) * scale * 2, (y - box[1]) * scale * 2) for x, y in outline], fill=255)
        mask = big.resize(piece.size, L).filter(ImageFilter.GaussianBlur(feather))
        piece.putalpha(ImageChops.multiply(piece.getchannel('A'), mask))
    return piece


def fit(image, height):
    return image.resize((round(image.width * height / image.height), round(height)), L)


def shadow(size, ellipse, strength=120, blur=5):
    layer = Image.new('L', size)
    ImageDraw.Draw(layer).ellipse(ellipse, fill=strength)
    out = Image.new('RGBA', size, (20, 20, 40, 0))
    out.putalpha(layer.filter(ImageFilter.GaussianBlur(blur)))
    return out


def crystals(height):
    """Chaosite is blue in the HUD; the same crystal drawing is turned from green to blue."""
    shard = icons['icons/cur-awake-shard']
    shard = shard.crop(shard.getbbox())
    h, s, v = shard.convert('RGB').convert('HSV').split()
    blue = Image.merge('HSV', (h.point(lambda x: (x + 42) % 256), s, v.point(lambda x: min(255, int(x * 1.12))))).convert('RGBA')
    blue.putalpha(shard.getchannel('A'))
    return fit(blue, height)


def entrance():
    w, h = 150 * K, 132 * K
    out = Image.new('RGBA', (w, h))
    rock = cut(harbor, (0, 1014, 152, 1134), [(0, 1036), (30, 1026), (55, 1018), (90, 1017), (128, 1022), (140, 1034), (149, 1052),
               (150, 1075), (146, 1134), (0, 1134)])
    rock = rock.resize((w, round(rock.height * 1.06)), L)
    out.alpha_composite(rock, (0, 2 * K))
    # The tunnel: nearly black at the back, warm where a lamp burns deep inside.
    mouth = (30 * K, 42 * K, 108 * K, 142 * K)
    mask = Image.new('L', (w, h))
    ImageDraw.Draw(mask).rounded_rectangle(mouth, 22 * K, fill=255)
    tunnel = Image.new('RGBA', (w, h), (17, 12, 24, 255))
    glow = Image.new('L', (w, h))
    ImageDraw.Draw(glow).ellipse((46 * K, 58 * K, 92 * K, 122 * K), fill=150)
    tunnel.paste((205, 112, 40, 255), (0, 0), glow.filter(ImageFilter.GaussianBlur(13 * K)))
    ribs = ImageDraw.Draw(tunnel)
    for i, a in ((9, 95), (18, 70)):
        ribs.rounded_rectangle((mouth[0] + i * K, mouth[1] + i * K, mouth[2] - i * K, mouth[3]), 15 * K, outline=(86, 52, 30, 255 if a > 80 else 210), width=5 * K)
    tunnel = tunnel.filter(ImageFilter.GaussianBlur(2))
    out.paste(tunnel, (0, 0), mask.filter(ImageFilter.GaussianBlur(1)))
    post = cut(harbor, (190, 1222, 248, 1342), [(194, 1236), (200, 1226), (225, 1223), (239, 1228), (240, 1249), (245, 1262), (244, 1290), (243, 1342), (195, 1342), (195, 1290), (191, 1276), (194, 1260)])
    post = post.resize((round(post.width * .56), round(post.height * .95)), L)
    beam = cut(harbor, (652, 790, 780, 805), [(653, 791), (779, 790), (779, 804), (653, 805)]).resize((104 * K, 17 * K), L)
    for x in (18, 98):
        out.alpha_composite(shadow((w, h), ((x + 2) * K, 40 * K, (x + 26) * K, 130 * K), 95, 6), (0, 0))
        out.alpha_composite(post, (x * K, 22 * K))
    out.alpha_composite(shadow((w, h), (22 * K, 42 * K, 128 * K, 60 * K), 120, 5), (0, 0))
    out.alpha_composite(beam, (19 * K, 33 * K))
    snow = ImageDraw.Draw(out)
    points = [(17, 35), (22, 29), (38, 27), (58, 29), (78, 26), (102, 28), (118, 27), (125, 33), (123, 37), (112, 35), (103, 39), (92, 35), (77, 37), (66, 34), (52, 38), (41, 35), (28, 38)]
    layer = Image.new('RGBA', (w, h))
    ImageDraw.Draw(layer).polygon([(x * K, y * K) for x, y in points], fill=(226, 232, 252, 255))
    ImageDraw.Draw(layer).polygon([(x * K, y * K) for x, y in [(20, 33), (38, 29), (78, 28), (118, 30), (100, 31), (60, 32)]], fill=(250, 251, 255, 255))
    out.alpha_composite(layer.filter(ImageFilter.GaussianBlur(1.3)))
    lamp = cut(harbor, (385, 1028, 414, 1080), [(396, 1029), (402, 1029), (404, 1038), (412, 1048), (409, 1068), (400, 1077), (391, 1068), (387, 1048), (394, 1038)])
    halo = Image.new('RGBA', (w, h), (255, 176, 74, 0))
    ring = Image.new('L', (w, h)); ImageDraw.Draw(ring).ellipse((48 * K, 42 * K, 92 * K, 92 * K), fill=110)
    halo.putalpha(ring.filter(ImageFilter.GaussianBlur(9 * K)))
    out.alpha_composite(halo)
    out.alpha_composite(fit(lamp, 34 * K), (61 * K, 46 * K))
    for x, y, size, flip in ((118, 102, 30, 1), (104, 112, 21, 0), (6, 108, 26, 0)):
        gem = crystals(size * K)
        out.alpha_composite(gem.transpose(Image.FLIP_LEFT_RIGHT) if flip else gem, (x * K, y * K))
    fade = Image.new('L', (w, h), 255)
    for i in range(10 * K):
        ImageDraw.Draw(fade).line((0, h - 1 - i, w, h - 1 - i), fill=round(255 * i / (10 * K)))
    out.putalpha(ImageChops.multiply(out.getchannel('A'), fade))
    return out


def boulder():
    """Blue ore in the rock the crew works on."""
    w, h = 62 * K, 52 * K
    out = shadow((w, h), (4 * K, 40 * K, 58 * K, 52 * K))
    stone = cut(harbor, (464, 1196, 552, 1256), [(468, 1232), (478, 1216), (494, 1200), (512, 1196), (530, 1202), (541, 1222), (547, 1244), (530, 1250), (500, 1252), (470, 1250)])
    for size, x, y, angle in ((34, 20, 0, 12), (27, 6, 9, 30), (25, 36, 8, -22)):
        gem = crystals(size * K).rotate(angle, Image.BICUBIC, expand=True)
        out.alpha_composite(gem, (x * K, y * K))
    out.alpha_composite(fit(stone, 33 * K), (6 * K, 17 * K))
    out.alpha_composite(crystals(17 * K).rotate(-35, Image.BICUBIC, expand=True), (24 * K, 27 * K))
    return out


def cart(load):
    w, h = 64 * K, 58 * K
    out = shadow((w, h), (6 * K, 47 * K, 58 * K, 57 * K))
    if load:
        coins, stone = icons['ui-coins'], icons['ui-extra1']
        out.alpha_composite(fit(coins.crop(coins.getbbox()), 27 * K), (11 * K, 2 * K))
        out.alpha_composite(fit(stone.crop(stone.getbbox()), 23 * K).rotate(14, Image.BICUBIC, expand=True), (33 * K, 1 * K))
        out.alpha_composite(crystals(22 * K).rotate(20, Image.BICUBIC, expand=True), (5 * K, 4 * K))
    planks = harbor.crop((40, 1215, 170, 1262)).resize((60 * K, 28 * K), L)
    planks = ImageEnhance.Brightness(planks).enhance(1.06)
    side = [(3, 21), (61, 21), (54, 47), (10, 47)]
    mask = Image.new('L', (w, h)); ImageDraw.Draw(mask).polygon([(x * K, y * K) for x, y in side], fill=255)
    body = Image.new('RGBA', (w, h)); body.paste(planks, (2 * K, 20 * K)); body.putalpha(ImageChops.multiply(body.getchannel('A'), mask))
    out.alpha_composite(body)
    shade = Image.new('L', (w, h)); ImageDraw.Draw(shade).polygon([(x * K, y * K) for x, y in [(8, 38), (57, 38), (54, 48), (10, 48)]], fill=120)
    dark = Image.new('RGBA', (w, h), (24, 14, 20, 0)); dark.putalpha(shade.filter(ImageFilter.GaussianBlur(4 * K))); out.alpha_composite(dark)
    knot = harbor.crop((250, 922, 303, 946)).resize((26 * K, 12 * K), L)
    out.paste(knot, (19 * K, 28 * K))
    d = ImageDraw.Draw(out)
    iron, light = (54, 52, 68, 255), (150, 152, 176, 255)
    for a, b in (((3, 21), (10, 47)), ((61, 21), (54, 47)), ((17, 21), (19, 47)), ((47, 21), (45, 47))):
        d.line([(a[0] * K, a[1] * K), (b[0] * K, b[1] * K)], fill=iron, width=3 * K)
        d.line([(a[0] * K - 1, a[1] * K), (b[0] * K - 1, b[1] * K)], fill=light, width=1)
    d.rounded_rectangle((1 * K, 18 * K, 63 * K, 23 * K), 2 * K, fill=iron)
    d.line((3 * K, 19 * K, 61 * K, 19 * K), fill=light, width=2)
    d.rounded_rectangle((9 * K, 45 * K, 55 * K, 49 * K), K, fill=iron)
    for x in (17, 47):
        d.ellipse(((x - 7) * K, 42 * K, (x + 7) * K, 56 * K), fill=(34, 32, 44, 255), outline=(104, 104, 128, 255), width=2 * K)
        d.ellipse(((x - 2) * K, 47 * K, (x + 2) * K, 51 * K), fill=(205, 156, 84, 255))
        for a in range(0, 180, 60):
            dx, dy = math.cos(math.radians(a + 20)) * 4.6 * K, math.sin(math.radians(a + 20)) * 4.6 * K
            d.line((x * K - dx, 49 * K - dy, x * K + dx, 49 * K + dy), fill=(104, 104, 128, 255), width=K)
    return out


def rails():
    """Runs from the tunnel over the snow to the warehouse chest: 250 painting pixels long."""
    w, h = 262 * K, 34 * K
    out = Image.new('RGBA', (w, h))
    line = lambda t: (4 + 254 * t, 5 + 20 * (1 - (1 - t) ** 2))
    wood = harbor.crop((60, 1225, 120, 1236)).resize((9 * K, 13 * K), L)
    for i in range(20):
        x, y = line(i / 19)
        out.alpha_composite(shadow((14 * K, 18 * K), (1 * K, 4 * K, 12 * K, 16 * K), 110, 3), (round(max(0, x - 6) * K), round(max(0, y - 6) * K)))
        sleeper = Image.new('RGBA', (11 * K, 15 * K)); sleeper.paste(wood, (K, K))
        out.alpha_composite(sleeper.rotate(-14, Image.BICUBIC), (round(max(0, x - 5) * K), round(max(0, y - 6) * K)))
    d = ImageDraw.Draw(out)
    for off in (-3, 4):
        path = [(line(i / 60)[0] * K, (line(i / 60)[1] + off) * K) for i in range(61)]
        d.line([(x, y + 2) for x, y in path], fill=(32, 28, 42, 255), width=3 * K, joint='curve')
        d.line(path, fill=(126, 130, 158, 255), width=2 * K, joint='curve')
        d.line([(x, y - 1) for x, y in path], fill=(228, 232, 250, 255), width=1, joint='curve')
    return out


def pickaxe():
    w, h = 190, 190
    out = Image.new('RGBA', (w, h)); d = ImageDraw.Draw(out)
    wood = harbor.crop((196, 1292, 242, 1338)).resize((150, 14), L).convert('RGBA')
    d.rounded_rectangle((18, 86, 172, 104), 7, fill=(43, 24, 18, 255)); out.paste(wood, (20, 88))
    head = [(28, 20), (44, 44), (52, 84), (52, 108), (44, 146), (28, 172), (23, 166), (30, 140), (33, 108), (33, 84), (30, 52), (23, 26)]
    d.polygon(head, fill=(112, 120, 148, 255)); d.line(head + head[:1], fill=(30, 28, 40, 255), width=5, joint='curve')
    d.line([(29, 30), (37, 62), (38, 96), (37, 130), (29, 162)], fill=(226, 234, 250, 255), width=5, joint='curve')
    d.rounded_rectangle((28, 80, 56, 112), 5, fill=(196, 146, 66, 255), outline=(60, 36, 22, 255), width=4)
    return out


def free_hand(body):
    """The hand that now holds the pickaxe leaves the belt: the strap and the coat are continued behind it."""
    px, source = body.load(), body.copy().load()
    for y in range(126, 196):
        for x in range(36, 78):
            if px[x, y][3] < 200: continue
            strap = y < 153
            sx, sy = (79 + (x % 5), y) if strap else (81 + (x * 7 + y) % 11, 158 + (y * 3 + x) % 20)
            colour = source[sx, sy]
            shade = .72 + .28 * (x - 36) / 42
            px[x, y] = tuple(round(c * shade) for c in colour[:3]) + (px[x, y][3],)


def miners():
    """Eight frames of one swing: the villager of the march with a pickaxe in his hands."""
    scale, size, ox, oy = 170 / 244, (430, 350), 180, 90
    body = props.crop((45, 6, 211, 250))
    forearm = cut(props, (54, 108, 126, 166), [(59, 121), (70, 113), (84, 113), (95, 126), (110, 126), (120, 137), (120, 152), (109, 160), (92, 153), (78, 147), (61, 137)], 1, .8).transpose(Image.FLIP_LEFT_RIGHT)
    free_hand(body)
    frames, angles, leans = [], (-8, 14, 40, 62, 66, 8, -34, -30), (0, -1, -3, -4, -4, 1, 5, 4)
    for angle, lean in zip(angles, leans):
        cell = Image.new('RGBA', size)
        cell.alpha_composite(body, (ox, oy))
        foot = oy + 244  # feet stay, shoulders lean into the blow
        cell = cell.transform(size, Image.AFFINE, (1, -lean / 100, lean / 100 * foot, 0, 1, 0), Image.BICUBIC)
        rad, shoulder = math.radians(angle), (ox + 36, oy + 108)
        ux, uy = -math.cos(rad), -math.sin(rad)
        grip = (shoulder[0] + ux * 52 - lean, shoulder[1] + uy * 52 + 10)
        sleeve = Image.new('RGBA', size); d = ImageDraw.Draw(sleeve)
        start, end = (shoulder[0] + 10, shoulder[1] + 6), (grip[0] - ux * 30, grip[1] - uy * 30)
        for width, colour, dy in ((44, (30, 32, 20), 0), (37, (62, 66, 36), 0), (20, (84, 87, 50), -6)):
            d.line([(start[0], start[1] + dy), (end[0], end[1] + dy)], fill=colour + (255,), width=width)
            d.ellipse((start[0] - width / 2, start[1] + dy - width / 2, start[0] + width / 2, start[1] + dy + width / 2), fill=colour + (255,))
        cell.alpha_composite(sleeve.filter(ImageFilter.GaussianBlur(1.6)))
        tool = pickaxe().resize((172, 172), L).rotate(-angle, Image.BICUBIC)
        cell.alpha_composite(tool, (round(grip[0] - 86 + ux * 30), round(grip[1] - 86 + uy * 30)))
        arm = forearm.rotate(-angle - 27, Image.BICUBIC, expand=True)
        cell.alpha_composite(arm, (round(grip[0] - arm.width / 2 - ux * 17), round(grip[1] - arm.height / 2 - uy * 17)))
        frames.append(cell)
    boxes = [f.getbbox() for f in frames]
    box = (min(b[0] for b in boxes), min(b[1] for b in boxes), max(b[2] for b in boxes), oy + 246)
    return strip([f.crop(box).resize((round((box[2] - box[0]) * scale), round((box[3] - box[1]) * scale)), L) for f in frames])


def strip(frames):
    w, h = max(f.width for f in frames), max(f.height for f in frames)
    out = Image.new('RGBA', (w * len(frames), h))
    for i, f in enumerate(frames):
        out.alpha_composite(f, (i * w + (w - f.width) // 2, h - f.height))
    return out


def driller():
    """Registered on the sole pivot, the same frames he fights with in the march."""
    data = json.load(open('src/data/animation-frames.json'))['senior_driller']
    atlas = rgba(data['atlas'])
    frames = []
    for i in (1, 0, 2, 0):
        (x, y, w, h), (px, py) = data['frames'][i]['rect'], data['frames'][i]['pivot']
        cell = Image.new('RGBA', (160, 104)); cell.alpha_composite(atlas.crop((x, y, x + w, y + h)), (round(92 - px), round(102 - py)))
        frames.append(cell)
    return strip(frames)


def shipwright():
    """The harbour smith in a blue work shirt: same swing, another trade."""
    sheet = rgba('windows/harbor-smith')
    h, s, v = sheet.convert('RGB').convert('HSV').split()
    cloth = Image.new('L', sheet.size)
    px, hp, sp, vp = cloth.load(), h.load(), s.load(), v.load()
    for y in range(20, 78):
        for x in range(sheet.width):
            warm = hp[x, y] < 32 or hp[x, y] > 236
            if warm and vp[x, y] < 122: px[x, y] = 255
    blue = Image.merge('HSV', (h.point(lambda _: 148), s.point(lambda a: round(a * .62)), v.point(lambda a: min(255, round(a * 1.18))))).convert('RGB')
    out = Image.composite(blue, sheet.convert('RGB'), cloth.filter(ImageFilter.GaussianBlur(.6))).convert('RGBA')
    out.putalpha(sheet.getchannel('A'))
    return out


def dog():
    """The approved dog, only smaller: eight frames of his own run."""
    data = json.load(open('src/data/run-frames.json'))['brown_white_dog:run']
    atlas, frames = rgba(data['atlas']), []
    for f in data['frames']:
        (x, y, w, h), (px, py) = f['rect'], f['pivot']
        cell = Image.new('RGBA', (360, 260)); cell.alpha_composite(atlas.crop((x, y, x + w, y + h)), (max(0, round(172 - px)), max(0, round(256 - py))))
        frames.append(fit(cell, 104))
    return strip(frames)


def prop(box, height):
    return fit(props.crop(box), height)


def build():
    atlas_data = json.load(open('src/data/living-art.json'))
    at = lambda name: (atlas_data[name][0], atlas_data[name][1], atlas_data[name][0] + atlas_data[name][2], atlas_data[name][1] + atlas_data[name][3])
    parts = {
        'miner': miners(), 'driller': driller(), 'shipwright': shipwright(), 'dog': dog(), 'entrance': entrance(), 'rails': rails(), 'boulder': boulder(),
        'cart': cart(True), 'cart-empty': cart(False), 'chest': prop(at('chest'), 150), 'chest-open': prop(at('chest-open'), 176), 'barrel': prop(at('barrel-open'), 150),
    }
    width, x, y, row, places = 2400, 0, 0, 0, {}
    for name, image in parts.items():
        if x + image.width > width:
            x, y, row = 0, y + row + 4, 0
        places[name] = [x, y, image.width, image.height]
        x += image.width + 4; row = max(row, image.height)
    sheet = Image.new('RGBA', (width, y + row))
    for name, image in parts.items():
        sheet.alpha_composite(image, tuple(places[name][:2]))
    return sheet, places


if __name__ == '__main__':
    sheet, places = build()
    sheet.save(ART + 'windows/harbor-mine.webp', quality=82, method=6)
    json.dump({'size': list(sheet.size), 'parts': places}, open('src/data/harbor-mine.json', 'w'), indent=1)
    print(sheet.size, places)
