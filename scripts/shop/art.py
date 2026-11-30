"""Shop 2.0 card art from the game's own painted assets (chest, gift, longship, banner).
Each card gets one subject with deliberate colour grading, a coloured glow, light rays for the premium tiers,
sparkles and a ground shadow, so every price tier reads at a glance. Run: python3 scripts/shop/art.py"""
import colorsys, math, os, random
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

SRC = 'public/art'
OUT = 'public/art/shop'
os.makedirs(OUT, exist_ok=True)
SIZE = 360

def load(name, scale=1.0):
    im = Image.open(f'{SRC}/{name}.webp').convert('RGBA')
    w = int(im.width * 1.55 * scale)
    return im.resize((w, int(im.height * w / im.width)), Image.LANCZOS)

def regrade(im, hue_from, hue_to, shift, sat=1.0, val=1.0):
    """Moves pixels whose hue lies in [hue_from, hue_to] (degrees) by `shift` degrees and scales saturation/value."""
    a = np.asarray(im).astype(np.float32) / 255
    rgb = a[..., :3]
    mx, mn = rgb.max(-1), rgb.min(-1)
    d = mx - mn + 1e-6
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    h = np.where(mx == r, ((g - b) / d) % 6, np.where(mx == g, (b - r) / d + 2, (r - g) / d + 4)) * 60
    s = np.where(mx > 0, d / (mx + 1e-6), 0)
    v = mx
    lo, hi = hue_from % 360, hue_to % 360
    sel = (h >= lo) & (h <= hi) if lo <= hi else (h >= lo) | (h <= hi)
    sel &= s > 0.18
    h2 = np.where(sel, (h + shift) % 360, h)
    s2 = np.clip(np.where(sel, s * sat, s), 0, 1)
    v2 = np.clip(np.where(sel, v * val, v), 0, 1)
    c = v2 * s2
    x = c * (1 - np.abs((h2 / 60) % 2 - 1))
    m = v2 - c
    hh = (h2 // 60).astype(int) % 6
    out = np.zeros_like(rgb)
    for i, (rr, gg, bb) in enumerate([(c, x, 0), (x, c, 0), (0, c, x), (0, x, c), (x, 0, c), (c, 0, x)]):
        k = hh == i
        for ch, val_ in enumerate((rr, gg, bb)):
            out[..., ch] = np.where(k, (val_ if not np.isscalar(val_) else np.full_like(c, val_)) + m, out[..., ch])
    a[..., :3] = out
    return Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8), 'RGBA')

def canvas():
    return Image.new('RGBA', (SIZE, SIZE), (0, 0, 0, 0))

def rays(img, color, count=14, strength=110):
    layer = Image.new('RGBA', img.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    cx, cy = SIZE / 2, SIZE * 0.47
    for i in range(count):
        a0 = i * 2 * math.pi / count
        a1 = a0 + math.pi / count * 0.55
        r = SIZE * 0.62
        d.polygon([(cx, cy), (cx + r * math.cos(a0), cy + r * math.sin(a0)), (cx + r * math.cos(a1), cy + r * math.sin(a1))],
                  fill=color + (strength,))
    mask = Image.new('L', img.size, 0)
    ImageDraw.Draw(mask).ellipse((SIZE * 0.06, SIZE * 0.02, SIZE * 0.94, SIZE * 0.9), fill=255)
    layer.putalpha(Image.fromarray((np.asarray(layer.getchannel('A')) * (np.asarray(mask.filter(ImageFilter.GaussianBlur(30))) / 255)).astype(np.uint8)))
    img.alpha_composite(layer.filter(ImageFilter.GaussianBlur(3)))

def glow(img, subject, pos, color, radius=22, alpha=200):
    halo = Image.new('RGBA', img.size, (0, 0, 0, 0))
    shape = Image.new('RGBA', subject.size, color + (0,))
    shape.putalpha(subject.getchannel('A').point(lambda v: min(255, v * 2)))
    halo.alpha_composite(shape, pos)
    halo = halo.filter(ImageFilter.GaussianBlur(radius))
    halo.putalpha(halo.getchannel('A').point(lambda v: min(255, int(v * alpha / 120))))
    img.alpha_composite(halo)

def shadow(img, cx, y, w):
    sh = Image.new('RGBA', img.size, (0, 0, 0, 0))
    ImageDraw.Draw(sh).ellipse((cx - w / 2, y - w * 0.09, cx + w / 2, y + w * 0.09), fill=(20, 10, 4, 150))
    img.alpha_composite(sh.filter(ImageFilter.GaussianBlur(7)))

def sparkles(img, color, n, seed):
    rnd = random.Random(seed)
    d = ImageDraw.Draw(img)
    for _ in range(n):
        x, y, r = rnd.uniform(30, SIZE - 30), rnd.uniform(25, SIZE * 0.75), rnd.uniform(3, 7)
        pts = []
        for k in range(8):
            rr = r if k % 2 == 0 else r * 0.3
            a = k * math.pi / 4
            pts.append((x + rr * math.cos(a), y + rr * math.sin(a)))
        d.polygon(pts, fill=color + (235,))

def place(subject, glow_color, *, rays_color=None, ray_count=14, ray_strength=110, spark=None, n=0, seed=1, glow_alpha=200, y=0.5):
    img = canvas()
    if rays_color:
        rays(img, rays_color, ray_count, ray_strength)
    x = (SIZE - subject.width) // 2
    top = int(SIZE * y - subject.height / 2)
    shadow(img, SIZE / 2, top + subject.height - 6, subject.width * 0.8)
    glow(img, subject, (x, top), glow_color, alpha=glow_alpha)
    img.alpha_composite(subject, (x, top))
    if spark:
        sparkles(img, spark, n, seed)
    return img

def save(name, img):
    img.save(f'{OUT}/{name}.webp', 'WEBP', quality=90, method=6)

chest, gift, ship, banner = load('ui-chest'), load('ui-gift'), load('ui-ship', 1.05), load('ui-banner')

# Daily gifts: morning teal, warrior red, jarl gold chest; the day set shows the three together.
gift_s = regrade(load('ui-gift', 0.82), 330, 25, 175, 0.85, 1.05)
save('gift-s', place(gift_s, (110, 220, 210), spark=(255, 255, 230), n=3, seed=2, y=0.53))
save('gift-m', place(gift, (255, 170, 90), spark=(255, 230, 150), n=4, seed=3))
save('gift-l', place(chest, (255, 200, 90), spark=(255, 240, 170), n=6, seed=4))
row = canvas()
rays(row, (255, 215, 120), 12, 70)
for sub, cx, scale, s_y in ((gift_s, 0.19, 0.5, 0.62), (gift, 0.81, 0.52, 0.62), (chest, 0.5, 0.6, 0.45)):
    t = sub.resize((int(sub.width * scale), int(sub.height * scale)), Image.LANCZOS)
    x, top = int(SIZE * cx - t.width / 2), int(SIZE * s_y - t.height / 2)
    shadow(row, SIZE * cx, top + t.height - 4, t.width * 0.8)
    glow(row, t, (x, top), (255, 205, 110), 16, 170)
    row.alpha_composite(t, (x, top))
sparkles(row, (255, 240, 170), 6, 5)
save('gift-set', row)

# First purchase and the hero funds: the banner in bronze, silver and royal gold.
save('banner-recruit', place(banner, (255, 120, 80), spark=(255, 220, 140), n=3, seed=6))
save('fund-1', place(regrade(banner, 330, 30, 125, 0.75, 0.85), (120, 210, 120), spark=(255, 220, 150), n=3, seed=7))
save('fund-2', place(regrade(banner, 330, 30, 205, 0.7, 0.95), (140, 190, 255), rays_color=(170, 210, 255), ray_strength=60, spark=(230, 245, 255), n=4, seed=8))
save('fund-3', place(regrade(banner, 330, 30, 265, 0.95, 0.9), (255, 210, 110), rays_color=(255, 215, 120), ray_strength=90, spark=(255, 240, 170), n=5, seed=9))

# Weekly chests: the treasure tinted by their system (gems are purple in the original).
save('chest-forge', place(regrade(chest, 255, 320, 120, 1.1, 1.05), (255, 120, 50), spark=(255, 190, 110), n=5, seed=10))
save('chest-summon', place(regrade(chest, 255, 320, -75, 1.0, 1.1), (90, 170, 255), spark=(190, 230, 255), n=6, seed=11))
save('chest-relic', place(regrade(chest, 255, 320, -150, 1.0, 1.05), (110, 230, 150), spark=(210, 255, 220), n=5, seed=12))
save('chest-treasury', place(regrade(chest, 255, 320, 70, 1.15, 1.0), (255, 90, 90), rays_color=(255, 200, 150), ray_strength=55, spark=(255, 220, 200), n=6, seed=13))
save('chest-jarl', place(regrade(chest, 255, 320, 0, 0.25, 1.25), (235, 240, 255), rays_color=(240, 240, 255), ray_strength=70, spark=(255, 255, 255), n=7, seed=14))

# Premium sets: the longship of loot, the konung's golden hoard, Odin's blue-and-gold legacy.
save('premium-ladya', place(ship, (255, 210, 120), rays_color=(255, 225, 150), ray_strength=80, spark=(255, 240, 180), n=6, seed=15))
konung = regrade(chest, 255, 320, 130, 1.35, 1.2)
save('premium-konung', place(konung, (255, 205, 80), rays_color=(255, 205, 90), ray_count=16, ray_strength=140, spark=(255, 245, 190), n=9, seed=16, glow_alpha=255))
odin = regrade(regrade(chest, 20, 60, 175, 0.9, 0.95), 255, 320, -55, 1.2, 1.2)
save('premium-odin', place(odin, (120, 170, 255), rays_color=(255, 215, 120), ray_count=18, ray_strength=170, spark=(220, 235, 255), n=12, seed=17, glow_alpha=255))

# Carnival: five rising festive tiers.
save('carnival-1', place(regrade(load('ui-gift', 0.8), 330, 25, 290, 1.0, 1.05), (255, 140, 220), spark=(255, 200, 240), n=4, seed=18, y=0.53))
save('carnival-2', place(regrade(gift, 330, 25, 250, 1.0, 1.0), (190, 140, 255), spark=(230, 210, 255), n=5, seed=19))
save('carnival-3', place(regrade(chest, 255, 320, 40, 1.1, 1.05), (255, 120, 200), spark=(255, 210, 240), n=6, seed=20))
save('carnival-4', place(regrade(chest, 255, 320, -35, 1.25, 1.1), (255, 120, 210), rays_color=(255, 190, 150), ray_strength=70, spark=(255, 230, 180), n=7, seed=21))
save('carnival-5', place(regrade(chest, 255, 320, -100, 1.2, 1.25), (120, 240, 255), rays_color=(255, 160, 220), ray_count=16, ray_strength=150, spark=(255, 240, 200), n=12, seed=22, glow_alpha=255))
print('ok', len(os.listdir(OUT)))
