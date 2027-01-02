"""Landmarks of the five later regions of the march: public/art/regions/<region>.webp + src/data/region-landmarks.json.

Every piece is cut from the project's own pictures (harbor.webp, arena/battle.webp, dark/*.webp, windows/harbor-mine.webp,
ui icons), so the march keeps one brush. One small file per region: only the current region is downloaded, the first
region needs none. Run from the repository root: python3 scripts/art/build-region-landmarks.py
"""
import json
from PIL import Image, ImageChops, ImageDraw, ImageEnhance, ImageFilter

ART = 'public/art/'
L = Image.LANCZOS
rgba = lambda name: Image.open(ART + name + '.webp').convert('RGBA')


def cut(image, outlines, scale=1.0, feather=.6):
    """Keep only the hand-traced outlines (coordinates of the source picture)."""
    xs, ys = [p[0] for o in outlines for p in o], [p[1] for o in outlines for p in o]
    box = (max(0, min(xs) - 2), max(0, min(ys) - 2), min(image.width, max(xs) + 2), min(image.height, max(ys) + 2))
    piece = image.crop(box)
    big = Image.new('L', (piece.width * 4, piece.height * 4))
    for outline in outlines:
        ImageDraw.Draw(big).polygon([((x - box[0]) * 4, (y - box[1]) * 4) for x, y in outline], fill=255)
    mask = big.resize(piece.size, L).filter(ImageFilter.GaussianBlur(feather))
    piece.putalpha(ImageChops.multiply(piece.getchannel('A'), mask))
    return piece.resize((round(piece.width * scale), round(piece.height * scale)), L)


def fit(image, height):
    image = image.crop(image.getbbox())
    return image.resize((round(image.width * height / image.height), round(height)), L)


def recolour(image, pick, hue=None, sat=1.0, val=1.0):
    """Turn only the hues in `pick` (0–255, may wrap) to another colour; painted light and shade stay."""
    h, s, v = image.convert('RGB').convert('HSV').split()
    lo, hi = pick
    mask = h.point(lambda x: 255 if (lo <= x <= hi if lo <= hi else x >= lo or x <= hi) else 0)
    mask = ImageChops.multiply(mask, s.point(lambda x: min(255, x * 5))).filter(ImageFilter.GaussianBlur(.8))
    new = Image.merge('HSV', (h if hue is None else h.point(lambda x: hue), s.point(lambda x: min(255, int(x * sat))), v.point(lambda x: min(255, int(x * val)))))
    out = Image.composite(new.convert('RGB'), image.convert('RGB'), mask).convert('RGBA')
    out.putalpha(image.getchannel('A'))
    return out


def snow_foot(image, depth=14):
    """A soft bank at the foot: the object stands in the snow of the road instead of floating on it."""
    w, h = image.size
    bank = Image.new('L', (w, h))
    d = ImageDraw.Draw(bank)
    n = max(4, w // 46)
    for i in range(n):
        x, r = (i + .5) * w / n, depth * (.75 + .5 * ((i * 37) % 10) / 10)
        d.ellipse((x - w / n * .85, h - r, x + w / n * .85, h + r), fill=255)
    bank = ImageChops.multiply(bank.filter(ImageFilter.GaussianBlur(1.4)), image.getchannel('A').filter(ImageFilter.MaxFilter(5)))
    snow = Image.new('RGBA', (w, h), (222, 238, 252, 255))
    snow.putalpha(bank)
    image.alpha_composite(snow)
    return image


harbor, arena, chambers, dark = rgba('windows/harbor'), rgba('arena/battle'), rgba('dark/chambers'), rgba('dark/props')
mine, mine_parts = rgba('windows/harbor-mine'), json.load(open('src/data/harbor-mine.json'))['parts']
part = lambda name: mine.crop((mine_parts[name][0], mine_parts[name][1], mine_parts[name][0] + mine_parts[name][2], mine_parts[name][1] + mine_parts[name][3]))
# The sheet's columns overlap a little: `trim` leaves the neighbour's edge out.
cell = lambda c, r, trim=0: dark.crop((c * 296, r * 887, min(887, (c + 1) * 296) - trim, (r + 1) * 887))

# ── Northern harbours: the shipyard with its dragon roof and crane, a drakkar at the shore.
yard = snow_foot(cut(harbor, [
    [(523, 842), (560, 822), (640, 772), (686, 742), (688, 722), (682, 704), (676, 712), (664, 722), (656, 712), (664, 708), (654, 700), (652, 690),
     (658, 678), (680, 676), (702, 680), (718, 694), (728, 712), (760, 720), (820, 718), (868, 711), (871, 690), (884, 683), (904, 688), (903, 716),
     (940, 714), (1000, 690), (1034, 670), (1062, 664), (1073, 670), (1073, 698), (1052, 706), (1028, 714), (1014, 722), (990, 764), (968, 782),
     (1000, 794), (1054, 828), (1052, 846), (1046, 856), (1060, 936), (1076, 944), (1078, 962), (1078, 988), (1085, 994), (1083, 1014), (1044, 1022),
     (1010, 1012), (1010, 1036), (960, 1042), (938, 1032), (560, 1030), (544, 1014), (522, 1012), (523, 980), (548, 966), (544, 866), (532, 866)],
    [(1037, 708), (1050, 706), (1060, 742), (1058, 766), (1048, 776), (1056, 800), (1052, 816), (1038, 816), (1032, 802), (1042, 794), (1040, 776), (1028, 760), (1028, 742)],
]), 16)
ship = fit(rgba('ui-ship'), 214)

# ── Forest of ancient runes: glowing mushrooms, a dragon pillar under ivy, moss crystals.
fungi = fit(rgba('dark/fungi'), 400)
pillar = fit(cell(1, 0), 340)
moss = fit(cell(0, 0), 290)

# ── Mountain strongholds: a working mine, an ore vein, the loaded cart.
entrance = fit(part('entrance'), 264)
vein = fit(recolour(cell(0, 1, 34), (170, 235), hue=18, sat=.8, val=1.06), 240)
cart = fit(part('cart'), 96)
ore = fit(rgba('materials/peaks'), 150)

# ── Roman frontier: a palisade post with the legion's cloth, marble ruins of the old road.
post = cut(arena, [[(0, 1244), (64, 1238), (122, 1224), (134, 1230), (140, 1226), (134, 1174), (146, 1166), (146, 1146), (164, 1118), (192, 1088), (209, 1138), (213, 1152),
    (212, 1172), (223, 1178), (221, 1226), (210, 1234), (208, 1302), (220, 1286), (253, 1236), (274, 1306), (274, 1356), (278, 1362), (290, 1356), (300, 1324),
    (318, 1302), (351, 1258), (364, 1318), (363, 1362), (368, 1372), (384, 1436), (392, 1462), (408, 1534), (0, 1534)]], feather=.8)
w, h = post.size
post.paste(Image.new('RGBA', (w, h), (0, 0, 0, 0)), (0, 0), ImageChops.invert(Image.new('L', (w, h), 255)))
camp = Image.new('RGBA', (w * 2, h))
camp.alpha_composite(post.transpose(Image.FLIP_LEFT_RIGHT), (0, 0))
camp.alpha_composite(post, (w, 0))
camp = snow_foot(ImageEnhance.Brightness(camp).enhance(1.12).resize((round(w * 2 * .62), round(h * .62)), L), 12)
marble = lambda image: recolour(recolour(image, (46, 255), hue=28, sat=.34, val=1.4), (0, 14), hue=26, sat=.5, val=1.25)
column = snow_foot(marble(cut(chambers, [[(47, 1380), (54, 1364), (104, 1350), (118, 1358), (139, 1383), (137, 1393), (122, 1399), (121, 1420), (108, 1470), (101, 1512), (94, 1546),
    (24, 1546), (30, 1500), (41, 1460), (52, 1412), (53, 1404)]], 1.35)), 14)
ruin = snow_foot(marble(cut(chambers, [[(311, 1448), (330, 1440), (352, 1443), (356, 1452), (351, 1462), (352, 1484), (356, 1494), (390, 1488), (396, 1502), (404, 1518), (404, 1530),
    (300, 1534), (322, 1514), (326, 1504), (322, 1462)]], 1.5)), 10)

# ── Burning lands: the horned throne with its bowls, a fire pillar, ember crystals.
throne = snow_foot(cut(chambers, [[(484, 1440), (498, 1412), (530, 1380), (574, 1356), (588, 1350), (566, 1346), (556, 1336), (572, 1308), (598, 1286), (636, 1274), (636, 1266),
    (604, 1254), (594, 1232), (596, 1210), (610, 1192), (634, 1182), (640, 1186), (626, 1204), (622, 1222), (634, 1238), (652, 1238), (662, 1216), (670, 1230), (686, 1206),
    (714, 1196), (708, 1222), (742, 1206), (732, 1230), (762, 1226), (784, 1212), (786, 1196), (776, 1182), (796, 1182), (804, 1204), (802, 1228), (792, 1246), (826, 1254),
    (856, 1278), (877, 1322), (852, 1312), (820, 1318), (812, 1334), (846, 1344), (886, 1372), (886, 1404), (868, 1402), (866, 1462), (862, 1478), (846, 1500), (872, 1506),
    (872, 1538), (480, 1538), (480, 1506), (494, 1498), (496, 1484), (488, 1468), (490, 1458), (500, 1440)]], 1.2, .8), 14)
throne = recolour(throne, (212, 250), hue=5, sat=1.05, val=.95)
pyre = fit(recolour(cell(1, 1, 34), (70, 130), hue=16, sat=1.1, val=1.1), 300)
ember = fit(recolour(cell(0, 1, 34), (170, 235), hue=4, sat=1.15, val=1.1), 250)

regions = {
    'harbor': {'yard': yard, 'ship': ship},
    'forest': {'fungi': fungi, 'pillar': pillar, 'moss': moss},
    'peaks': {'entrance': entrance, 'vein': vein, 'ore': ore, 'cart': cart},
    'limes': {'camp': camp, 'column': column, 'ruin': ruin, 'ours': fit(rgba('ui-banner'), 190)},
    'ember': {'throne': throne, 'pyre': pyre, 'crystal': ember},
}
data = {}
for name, sprites in regions.items():
    width, height = sum(s.width + 6 for s in sprites.values()), max(s.height for s in sprites.values())
    sheet, x, data[name] = Image.new('RGBA', (width, height)), 0, {}
    for key, sprite in sprites.items():
        sheet.alpha_composite(sprite, (x, height - sprite.height))
        data[name][key] = [x, height - sprite.height, sprite.width, sprite.height]
        x += sprite.width + 6
    sheet.save(ART + 'regions/' + name + '.webp', quality=82, method=6)
    print(name, sheet.size, data[name])
json.dump(data, open('src/data/region-landmarks.json', 'w'), separators=(',', ':'))
