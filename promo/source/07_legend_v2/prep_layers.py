# Cut animation layers out of the original character art (art itself is unchanged; layers are crops of it).
from PIL import Image, ImageDraw, ImageFilter
import json
A = 'a/'
def cut(src, poly=None, ellipse=None, erase=True, feather=2):
    K = 1 / .7
    if poly: poly = [(x * K, y * K) for x, y in poly]
    if ellipse: ellipse = tuple(v * K for v in ellipse)
    im = Image.open(A + src + '.png').convert('RGBA')
    m = Image.new('L', im.size, 0); d = ImageDraw.Draw(m)
    if poly: d.polygon(poly, fill=255)
    if ellipse: d.ellipse(ellipse, fill=255)
    m = m.filter(ImageFilter.GaussianBlur(feather))
    layer = im.copy(); la = layer.getchannel('A'); layer.putalpha(Image.composite(la, Image.new('L', im.size, 0), m))
    base = im.copy()
    if erase:
        inv = m.point(lambda v: 255 - v); ba = base.getchannel('A'); base.putalpha(Image.composite(ba, Image.new('L', im.size, 0), inv))
    return base, layer
out = {}
# viking plume (secondary motion) and shield (bash)
b, plume = cut('01_sword_shield_veteran', poly=[(415, 25), (585, 60), (585, 145), (470, 140), (420, 100)])
b.save(A + 'vk_body.png'); plume.save(A + 'vk_plume.png')
_, shield = cut('01_sword_shield_veteran', ellipse=(-6, 148, 268, 560), erase=False)
shield.save(A + 'vk_shield.png')
# legionary sword
b, sw = cut('06_red_crest_legionary', poly=[(0, 222), (62, 222), (152, 392), (162, 418), (92, 438), (0, 318)])
b.save(A + 'leg_body.png'); sw.save(A + 'leg_sword.png')
# goose wings
im = Image.open(A + 'goose_aviator.png').convert('RGBA')
b1, wl = cut('goose_aviator', poly=[(0, 90), (150, 90), (268, 250), (268, 470), (230, 520), (150, 455), (60, 365), (0, 335)])
b1.save(A + 'tmp_goose.png')
im2 = b1; mask = Image.new('L', im.size, 0); ImageDraw.Draw(mask).polygon([(x / .7, y / .7) for x, y in [(605, 300), (650, 120), (760, 110), (760, 660), (610, 720), (590, 560)]], fill=255)
mask = mask.filter(ImageFilter.GaussianBlur(2))
wr = im.copy(); wr.putalpha(Image.composite(im.getchannel('A'), Image.new('L', im.size, 0), mask))
inv = mask.point(lambda v: 255 - v); body = im2.copy(); body.putalpha(Image.composite(im2.getchannel('A'), Image.new('L', im.size, 0), inv))
body.save(A + 'gs_body.png'); wl.save(A + 'gs_wl.png'); wr.save(A + 'gs_wr.png')
for n in ['vk_body', 'vk_plume', 'vk_shield', 'leg_body', 'leg_sword', 'gs_body', 'gs_wl', 'gs_wr']:
    print(n, Image.open(A + n + '.png').getbbox())
# preview
pv = Image.new('RGBA', (2400, 1300), (255, 0, 255, 255)); x = 0
for n in ['vk_body', 'vk_shield', 'leg_body', 'leg_sword', 'gs_body', 'gs_wl']:
    i = Image.open(A + n + '.png'); i.thumbnail((400, 640)); pv.alpha_composite(i, (x % 2400, 0 if x < 2400 else 650)); x += 400
x = 0
for n in ['gs_wr', 'vk_plume']:
    i = Image.open(A + n + '.png'); i.thumbnail((400, 640)); pv.alpha_composite(i, (x, 650)); x += 400
pv.convert('RGB').resize((1200, 650)).save('/tmp/claude-0/-home-user/ee54ccb4-6c15-5187-8ee3-8a714708b0d9/scratchpad/promo/look/layers.jpg')
