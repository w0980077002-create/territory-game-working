// VIKING VS ROME — PROMO 07. Deterministic frame renderer: window.renderFrame(t) draws time t (s).
const LANG = new URLSearchParams(location.search).get('lang') || 'en';
const RU = LANG === 'ru';
const W = 1080, H = 1920, DUR = 16;
const cv = document.getElementById('c');
const ctx = cv.getContext('2d');
const tmp = document.createElement('canvas'); tmp.width = W; tmp.height = H;
const tctx = tmp.getContext('2d');

const NAMES = ['01_sword_shield_veteran','02_roman_spearman','05_shield_spearman','06_red_crest_legionary','08_armored_boar',
  'minotaur_echo','fire_abyss_lord','spider_queen','fungal_king','capybara_bruiser','goose_aviator','brown_white_dog'];
const FILES = Object.fromEntries(NAMES.map(n => [n, `a/${n}.png`]));
Object.assign(FILES, {
  arena:'a/battle.webp', harbor:'a/harbor.webp', north:'a/northern-world.webp', chambers:'a/chambers.webp', mountains:'a/world-mountains.webp',
  coin:'a/ui-coins.webp', chest:'a/ui-chest.webp', crown:'a/ui-crown.webp', weapon:'a/ui-weapon.webp',
  fly1:'a/fly-1.webp', fly2:'a/fly-2.webp', fly3:'a/fly-3.webp', fly4:'a/fly-4.webp', fly5:'a/fly-5.webp',
});
const IMG = {};
window.ready = Promise.all([
  ...Object.entries(FILES).map(([k, src]) => new Promise((res, rej) => { const i = new Image(); i.onload = () => { IMG[k] = i; res(); }; i.onerror = rej; i.src = src; })),
  document.fonts.load('100px LG'), document.fonts.load('900 60px CZ'), document.fonts.load('700 50px RC'), document.fonts.load('700 50px RC', 'ИГРАЙ'), document.fonts.load('900 50px RK', 'ВИКИНГИ РИМ'),
]);

// ---------- math ----------
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const lerp = (a, b, k) => a + (b - a) * k;
const prog = (t, a, b) => clamp((t - a) / (b - a));
const eOut = k => 1 - Math.pow(1 - k, 3);
const eIn = k => k * k * k;
const eIO = k => k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
const eBack = k => { const c = 2.2; return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2); };
function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

// ---------- drawing primitives ----------
// sprite anchored at feet (bottom-centre) unless o.center
function spr(c, name, x, y, h, o = {}) {
  const im = IMG[name]; if (!im) return;
  const w = h * im.width / im.height;
  c.save();
  c.globalAlpha = (o.alpha ?? 1) * c.globalAlpha;
  c.translate(x, y);
  if (o.rot) c.rotate(o.rot);
  c.scale((o.flip ? -1 : 1) * (o.sx ?? 1), o.sy ?? 1);
  if (o.glow) { c.shadowColor = o.glow; c.shadowBlur = o.glowBlur ?? 40; }
  if (o.center) c.drawImage(im, -w / 2, -h / 2, w, h); else c.drawImage(im, -w / 2, -h, w, h);
  if (o.tint) { // flash tint (hit flash)
    c.globalCompositeOperation = 'source-atop';
  }
  c.restore();
  if (o.white) { // white hit-flash silhouette via tmp
    const t2 = document.createElement('canvas'); // small cost, only on hit frames
    t2.width = Math.ceil(w) + 4; t2.height = Math.ceil(h) + 4;
    const x2 = t2.getContext('2d'); x2.drawImage(im, 2, 2, w, h);
    x2.globalCompositeOperation = 'source-atop'; x2.fillStyle = '#fff'; x2.fillRect(0, 0, t2.width, t2.height);
    c.save(); c.globalAlpha = o.white; c.translate(x, y); if (o.rot) c.rotate(o.rot);
    c.scale((o.flip ? -1 : 1) * (o.sx ?? 1), o.sy ?? 1);
    c.drawImage(t2, -w / 2 - 2, o.center ? -h / 2 - 2 : -h - 2); c.restore();
  }
}
// image cover with zoom about focus (fx,fy in 0..1 image coords)
function cover(c, name, zoom = 1, fx = .5, fy = .5, ox = 0, oy = 0) {
  const im = IMG[name]; const s = Math.max(W / im.width, H / im.height) * zoom;
  const w = im.width * s, h = im.height * s;
  let x = W / 2 - fx * w + ox, y = H / 2 - fy * h + oy;
  x = Math.min(0, Math.max(W - w, x)); y = Math.min(0, Math.max(H - h, y));
  c.drawImage(im, x, y, w, h);
}
function coverCrop(c, name, sy0, sh0, zoom = 1, fx = .5, fy = .5, ox = 0) {
  const im = IMG[name]; const s = Math.max(W / im.width, H / sh0) * zoom; const w = im.width * s, h = sh0 * s;
  let x = W / 2 - fx * w + ox, y = H / 2 - fy * h; x = Math.min(0, Math.max(W - w, x)); y = Math.min(0, Math.max(H - h, y));
  c.drawImage(im, 0, sy0, im.width, sh0, x, y, w, h);
}
function fillAll(c, style, alpha = 1, op = 'source-over') { c.save(); c.globalAlpha = alpha; c.globalCompositeOperation = op; c.fillStyle = style; c.fillRect(-W, -H, 3 * W, 3 * H); c.restore(); }
function vignette(c, k = .55) {
  const g = c.createRadialGradient(W / 2, H / 2, H * .28, W / 2, H / 2, H * .75);
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, `rgba(0,0,0,${k})`);
  c.fillStyle = g; c.fillRect(0, 0, W, H);
}
function ring(c, x, y, age, R = 520, col = '255,240,200', w = 46, life = .35) {
  if (age < 0 || age > life) return; const k = age / life;
  c.save(); c.strokeStyle = `rgba(${col},${(1 - k) * .9})`; c.lineWidth = w * (1 - k) + 2;
  c.beginPath(); c.ellipse(x, y, R * eOut(k), R * eOut(k) * .62, 0, 0, Math.PI * 2); c.stroke(); c.restore();
}
function sparks(c, x, y, age, seed, n = 40, col = '#ffe27a', life = .42, sp = 1700, dir = null, spread = Math.PI * 2) {
  if (age < 0 || age > life) return; const r = rng(seed);
  c.save(); c.lineCap = 'round'; c.globalCompositeOperation = 'lighter';
  for (let i = 0; i < n; i++) {
    const a = dir === null ? r() * Math.PI * 2 : dir + (r() - .5) * spread;
    const v = sp * (.35 + r() * .9), l0 = r() * .15;
    const k = clamp((age - l0 * .3) / (life * (.6 + r() * .4))); if (k <= 0 || k >= 1) continue;
    const d = v * life * eOut(k) * .55, len = (1 - k) * (40 + r() * 90);
    const px = x + Math.cos(a) * d, py = y + Math.sin(a) * d + 260 * k * k;
    c.strokeStyle = col; c.globalAlpha = 1 - k; c.lineWidth = 3 + r() * 7 * (1 - k);
    c.beginPath(); c.moveTo(px, py); c.lineTo(px - Math.cos(a) * len, py - Math.sin(a) * len); c.stroke();
  }
  c.restore();
}
function dust(c, x, y, age, seed, n = 14, col = '230,210,180', R = 420, life = .8) {
  if (age < 0 || age > life) return; const r = rng(seed);
  c.save();
  for (let i = 0; i < n; i++) {
    const a = Math.PI + r() * Math.PI, k = clamp(age / (life * (.6 + r() * .4)));
    if (k >= 1) continue;
    const d = R * eOut(k) * (.4 + r() * .7), rad = (30 + r() * 70) * (.5 + k);
    c.fillStyle = `rgba(${col},${(1 - k) * .55})`;
    c.beginPath(); c.arc(x + Math.cos(a) * d * 1.4, y + Math.sin(a) * d * .35, rad, 0, Math.PI * 2); c.fill();
  }
  c.restore();
}
function coins(c, x, y, age, seed, n = 10, power = 1, imgs = ['coin']) {
  if (age < 0 || age > 1.6) return; const r = rng(seed);
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + (r() - .5) * 2.2, v = (900 + r() * 900) * power;
    const tt = age - r() * .06; if (tt < 0) continue;
    const px = x + Math.cos(a) * v * tt, py = y + Math.sin(a) * v * tt + 2600 * tt * tt;
    const s = (90 + r() * 60) * (power > 1.3 ? 1.6 : 1);
    spr(c, imgs[i % imgs.length], px, py, s, { center: true, sx: Math.cos(tt * 14 + i), rot: tt * (r() - .5) * 6, alpha: clamp(1.6 - age) });
  }
}
function textFX(c, txt, x, y, size, o = {}) {
  c.save(); c.translate(x, y); if (o.rot) c.rotate(o.rot); const s = o.scale ?? 1; c.scale(s, s);
  c.globalAlpha = o.alpha ?? 1;
  c.font = `${o.weight ?? ''} ${size}px ${o.font ?? 'LG'}`; c.textAlign = 'center'; c.textBaseline = 'middle';
  if (o.spacing) c.letterSpacing = o.spacing + 'px';
  const g = c.createLinearGradient(0, -size * .5, 0, size * .45);
  (o.grad ?? ['#fff7c2', '#ffc21a', '#d26a00']).forEach((col, i, a) => g.addColorStop(i / (a.length - 1), col));
  if (o.glow) { c.shadowColor = o.glow; c.shadowBlur = o.glowBlur ?? 40; }
  c.lineJoin = 'round';
  if (o.stroke !== 0) { c.strokeStyle = o.strokeCol ?? '#2b1200'; c.lineWidth = o.stroke ?? size * .16; c.strokeText(txt, 0, size * .04); }
  c.shadowBlur = 0;
  if (o.depth) { c.fillStyle = o.depthCol ?? '#5a2400'; for (let d = o.depth; d > 0; d -= 2) c.fillText(txt, 0, size * .04 + d); }
  c.fillStyle = g; c.fillText(txt, 0, size * .04 * 0);
  if (o.shine !== undefined && o.shine >= 0 && o.shine <= 1) { // glint sweep clipped to text
    c.globalCompositeOperation = 'source-atop';
    const sx = lerp(-size * 4, size * 4, o.shine);
    const sg = c.createLinearGradient(sx - size * .6, -size, sx + size * .6, size);
    sg.addColorStop(0, 'rgba(255,255,255,0)'); sg.addColorStop(.5, 'rgba(255,255,255,.95)'); sg.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = sg; c.fillText(txt, 0, 0);
  }
  c.restore();
}
// comic damage number
function dmg(c, txt, x, y, age, big = false) {
  if (age < 0 || age > 1.0) return;
  const pop = age < .12 ? lerp(2.4, 1.25, eOut(age / .12)) : lerp(1.25, 1, eOut(clamp((age - .12) / .2)));
  textFX(c, txt, x, y - 150 * eOut(clamp(age / .9)), big ? 150 : 112, {
    scale: pop, alpha: clamp((1 - age) / .25), rot: -.08,
    grad: big ? ['#fffbe0', '#ff9b1a', '#e01e00'] : ['#ffffff', '#ffe46b', '#ff9d00'], stroke: big ? 24 : 18, depth: 8,
    glow: big ? 'rgba(255,90,0,.9)' : 'rgba(255,200,0,.6)' });
}
function speedLines(c, cx, cy, alpha, seed, t, col = '255,255,255', n = 60) {
  if (alpha <= 0) return; const r = rng(seed + Math.floor(t * 30));
  c.save(); c.globalAlpha = alpha;
  for (let i = 0; i < n; i++) {
    const a = r() * Math.PI * 2, r0 = 520 + r() * 300, r1 = 1500;
    const wd = .004 + r() * .01;
    c.fillStyle = `rgba(${col},${.25 + r() * .5})`;
    c.beginPath(); c.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    c.lineTo(cx + Math.cos(a - wd) * r1, cy + Math.sin(a - wd) * r1); c.lineTo(cx + Math.cos(a + wd) * r1, cy + Math.sin(a + wd) * r1); c.fill();
  }
  c.restore();
}
function hLines(c, alpha, seed, t, dir = 1) { // horizontal motion streaks
  if (alpha <= 0) return; const r = rng(seed + Math.floor(t * 30));
  c.save(); c.globalAlpha = alpha;
  for (let i = 0; i < 26; i++) { const y = r() * H, len = 300 + r() * 700, x = r() * W; c.fillStyle = `rgba(255,255,255,${.15 + r() * .4})`; c.fillRect(x - len / 2, y, len, 2 + r() * 6); }
  c.restore();
}
function rays(c, x, y, alpha, t, col = '255,220,120', n = 14) {
  if (alpha <= 0) return; c.save(); c.translate(x, y); c.rotate(t * .6); c.globalCompositeOperation = 'lighter';
  for (let i = 0; i < n; i++) {
    c.rotate(Math.PI * 2 / n);
    const g = c.createLinearGradient(0, 0, 1400, 0); g.addColorStop(0, `rgba(${col},${alpha * .7})`); g.addColorStop(1, `rgba(${col},0)`);
    c.fillStyle = g; c.beginPath(); c.moveTo(0, 0); c.lineTo(1400, -110); c.lineTo(1400, 110); c.fill();
  }
  c.restore();
}
function glowOrb(c, x, y, R, col, a) { const g = c.createRadialGradient(x, y, 0, x, y, R); g.addColorStop(0, `rgba(${col},${a})`); g.addColorStop(1, `rgba(${col},0)`); c.save(); c.globalCompositeOperation = 'lighter'; c.fillStyle = g; c.fillRect(x - R, y - R, 2 * R, 2 * R); c.restore(); }
function star(c, x, y, s, a) { if (a <= 0) return; c.save(); c.translate(x, y); c.globalAlpha = a; c.fillStyle = '#fff'; c.shadowColor = '#fff6c0'; c.shadowBlur = 30; c.beginPath();
  for (let i = 0; i < 8; i++) { const r = i % 2 ? s * .18 : s; const an = i * Math.PI / 4; c.lineTo(Math.cos(an) * r, Math.sin(an) * r); } c.fill(); c.restore(); }
function embers(c, t, seed, n = 40, col = '255,160,60') {
  const r = rng(seed); c.save(); c.globalCompositeOperation = 'lighter';
  for (let i = 0; i < n; i++) { const x0 = r() * W, sp = 120 + r() * 220, ph = r() * 10; const y = H - ((t * sp + ph * 300) % (H + 200)); const x = x0 + Math.sin(t * 2 + ph) * 40; const s = 2 + r() * 5;
    c.fillStyle = `rgba(${col},${.5 + r() * .5})`; c.beginPath(); c.arc(x, y, s, 0, Math.PI * 2); c.fill(); }
  c.restore();
}
function lightning(c, x0, y0, x1, y1, t, seed, w = 8) {
  const r = rng(seed + Math.floor(t * 24)); c.save(); c.strokeStyle = '#eaffff'; c.shadowColor = '#7fd8ff'; c.shadowBlur = 30; c.lineWidth = w; c.lineJoin = 'round';
  c.beginPath(); c.moveTo(x0, y0); const n = 14; for (let i = 1; i < n; i++) { const k = i / n; c.lineTo(lerp(x0, x1, k) + (r() - .5) * 30, lerp(y0, y1, k) + (r() - .5) * 60); } c.lineTo(x1, y1); c.stroke();
  c.lineWidth = w * .4; c.strokeStyle = '#fff'; c.stroke(); c.restore();
}
// shake from events [time, amplitude, decay]
function shakeAt(t, events) { let x = 0, y = 0, r = 0;
  for (const [t0, A, d] of events) { const a = t - t0; if (a < 0 || a > d) continue; const k = A * Math.pow(1 - a / d, 2);
    x += Math.sin(a * 91 + t0) * k; y += Math.cos(a * 77 + t0 * 3) * k; r += Math.sin(a * 53) * k * .0006; }
  return { x, y, r };
}
function withCam(c, zoom, fx, fy, sh, fn) { c.save(); c.translate(W / 2 + sh.x, H / 2 + sh.y); c.rotate(sh.r || 0); c.scale(zoom, zoom); c.translate(-fx, -fy); fn(); c.restore(); }
// ghost smear for fast moves
function smear(c, name, x, y, h, o, vx, n = 4) { for (let i = n; i > 0; i--) spr(c, name, x - vx * i * .018, y, h, { ...o, alpha: .18 * (1 - i / (n + 1)) }); }
function flash(c, a, col = '#fff') { if (a > 0) fillAll(c, col, a); }

// ---------- scenes ----------
const V = '01_sword_shield_veteran';
function S1(t) { // 0..2 hook: viking shield-bash launches a legionary
  const IMP = .5, hs = t >= IMP && t < IMP + .1; // hitstop
  const tt = hs ? IMP : (t >= IMP + .1 ? t - .1 : t); // frozen time
  const sh = shakeAt(t, [[IMP, 44, .45], [1.2, 6, .3]]);
  let zoom = lerp(1, 1.1, t / 2) + (t >= IMP && t < IMP + .18 ? .07 * (1 - (t - IMP) / .18) : 0);
  const fz = prog(t, 1.1, 1.95); zoom += .22 * eIO(fz);
  withCam(ctx, zoom, lerp(540, 470, eIO(fz)), lerp(1060, 1230, eIO(fz)), sh, () => {
    cover(ctx, 'arena', 1.05, .5, .62);
    fillAll(ctx, 'rgba(255,140,40,1)', .1, 'overlay');
    // legionary
    const legH = 760;
    if (tt < IMP) {
      const k = tt / IMP; const x = lerp(930, 700, eOut(k)), y = 1600 + Math.abs(Math.sin(tt * 26)) * -22;
      dust(ctx, x + 120, 1600, (tt * 3) % .8, 5 + Math.floor(tt * 3), 5, '220,190,150', 180, .8);
      spr(ctx, '06_red_crest_legionary', x, y, legH, { rot: -.08 + Math.sin(tt * 26) * .05 });
    } else {
      const a = clamp((tt - IMP) / 1.0); const x = lerp(700, 860, a), y = lerp(1600, 470, eOut(a)) - 300 * Math.sin(a * Math.PI) * .2;
      const s = lerp(1, .07, eOut(a));
      if (a < 1) spr(ctx, '06_red_crest_legionary', x, y - legH * s / 2, legH * s, { center: true, rot: a * 14, white: hs ? .85 : (a < .08 ? .5 : 0) });
      star(ctx, 860, 470, 70 * eBack(prog(t, 1.38, 1.5)), 1 - prog(t, 1.55, 1.8));
    }
    // viking
    const vIn = prog(tt, .34, IMP); const vx = lerp(-520, 360, eOut(vIn));
    const rec = prog(tt, IMP + .05, 1.0);
    const vrot = lerp(.18, 0, eOut(rec)) + Math.sin(t * 5) * .01;
    if (vIn < 1 && vIn > 0) smear(ctx, V, vx, 1620, 860, { flip: true, rot: .18 }, 4200);
    if (vIn > 0) spr(ctx, V, vx + 40 * (1 - eOut(rec)), 1620, 860, { flip: true, rot: vrot, sy: 1 + Math.sin(t * 6) * .012 });
    dust(ctx, 560, 1610, t - IMP, 11, 18, '240,215,170', 600, .9);
  });
  ctx.save(); ctx.translate(sh.x, sh.y);
  ring(ctx, 610, 1180, t - IMP, 640, '255,245,210', 60, .4);
  sparks(ctx, 610, 1180, t - IMP, 7, 54, '#ffe27a', .5, 2200);
  sparks(ctx, 610, 1180, t - IMP, 8, 20, '#ffffff', .3, 2600);
  glowOrb(ctx, 610, 1180, 520, '255,210,120', .9 * (1 - prog(t, IMP, IMP + .35)) * (t >= IMP ? 1 : 0));
  dmg(ctx, '9 999', 640, 960, t - IMP - .04, true);
  ctx.restore();
  speedLines(ctx, 600, 1150, .55 * (1 - prog(t, IMP, IMP + .5)), 3, t);
  flash(ctx, t >= IMP ? .9 * (1 - prog(t, IMP, IMP + .09)) : 0);
  // studio bug
  ctx.save(); ctx.globalAlpha = prog(t, .05, .3) * (1 - prog(t, 1.75, 1.95)) * .92;
  textFX(ctx, 'S$s Interactive', 540, 120, 46, { font: 'RC', weight: 700, spacing: 2, grad: ['#fff4cf', '#e8b64c'], stroke: 8, strokeCol: 'rgba(0,0,0,.7)' }); ctx.restore();
  // exit slash
  const sl = prog(t, 1.86, 2.0); if (sl > 0) { ctx.save(); ctx.translate(540, 960); ctx.rotate(-.5); ctx.fillStyle = '#fff'; ctx.shadowColor = '#bfe6ff'; ctx.shadowBlur = 50; ctx.fillRect(-1600 + 3200 * eIn(sl) - 1600, -14 - 400 * eIn(sl), 3200, 28 + 800 * eIn(sl)); ctx.restore(); }
}

function S2(t) { // 0..2 VS split
  const sh = shakeAt(t, [[0, 26, .3], [.5, 26, .3], [1.0, 50, .5]]);
  const zIn = eIn(prog(t, 1.78, 2.0));
  const zoom = lerp(1, 1.06, t / 2) + zIn * 2.2;
  withCam(ctx, zoom, 540, 960, sh, () => {
    // bottom: ROME (red)
    { const gb = ctx.createLinearGradient(0, 900, 0, H); gb.addColorStop(0, '#3a0603'); gb.addColorStop(1, '#120100'); ctx.fillStyle = gb; ctx.fillRect(0, 880, W, 1100); }
    const bx = lerp(1150, 0, eOut(prog(t, .5, .62)));
    ctx.save(); ctx.translate(bx, 0);
    ctx.save(); ctx.beginPath(); ctx.moveTo(0, 1040); ctx.lineTo(W, 880); ctx.lineTo(W + 40, H + 40); ctx.lineTo(0, H + 40); ctx.clip();
    cover(ctx, 'arena', 1.15, .5, .6, 0, 0);
    fillAll(ctx, 'rgb(255,40,20)', .35, 'overlay'); fillAll(ctx, 'rgb(90,0,0)', .25, 'multiply');
    const bob = Math.sin(t * 7) * 6;
    spr(ctx, '05_shield_spearman', 520, 1700 + bob, 620, { alpha: .95 });
    spr(ctx, '02_roman_spearman', 930, 1690 - bob, 700);
    spr(ctx, '06_red_crest_legionary', 720, 1800 + bob, 760, { rot: Math.sin(t * 5) * .02 });
    ctx.restore();
    const rs = prog(t, .5, .62);
    textFX(ctx, RU ? 'РИМ' : 'ROME', 540, 1740, RU ? 250 : 230, { font: RU ? 'RK' : 'LG', weight: RU ? 900 : '', scale: lerp(2.6, 1, eOut(rs)), alpha: rs > 0 ? 1 : 0, grad: ['#fff1c4', '#ff7a2a', '#a01200'], stroke: 30, depth: 12, depthCol: '#3d0500', glow: 'rgba(255,60,0,.8)', rot: -.06 });
    ctx.restore();
    // top: VIKING (ice)
    const tx = lerp(-1150, 0, eOut(prog(t, 0, .12)));
    ctx.save(); ctx.translate(tx, 0);
    ctx.save(); ctx.beginPath(); ctx.moveTo(-40, -40); ctx.lineTo(W, -40); ctx.lineTo(W, 880); ctx.lineTo(0, 1040); ctx.clip();
    cover(ctx, 'harbor', 1.0, .5, .3);
    fillAll(ctx, 'rgb(40,140,255)', .18, 'overlay');
    spr(ctx, V, 360, 1110, 900, { flip: true, rot: Math.sin(t * 5) * .02, sy: 1 + Math.sin(t * 6) * .012 });
    ctx.restore();
    const vs0 = prog(t, 0, .12);
    textFX(ctx, RU ? 'ВИКИНГИ' : 'VIKING', 545, 230, RU ? 165 : 210, { font: RU ? 'RK' : 'LG', weight: RU ? 900 : '', scale: lerp(2.6, 1, eOut(vs0)), alpha: vs0 > 0 ? 1 : 0, grad: ['#ffffff', '#a9e2ff', '#2f7fe0'], stroke: 28, strokeCol: '#071d40', depth: 12, depthCol: '#061633', glow: 'rgba(90,190,255,.8)', rot: -.06 });
    ctx.restore();
    // seam lightning + VS
    if (t > .55) lightning(ctx, -20, 1043, 1100, 877, t, 9, 10);
    const vk = prog(t, 1.0, 1.1);
    if (vk > 0) {
      ctx.save(); ctx.translate(540, 960); ctx.rotate(lerp(-.6, -.1, eOut(vk))); const s = lerp(4, 1, eOut(vk)) * (1 + Math.sin(t * 9) * .03); ctx.scale(s, s);
      ctx.fillStyle = '#1a0b00'; ctx.beginPath(); for (let i = 0; i < 24; i++) { const r = i % 2 ? 150 : 205; const a = i * Math.PI / 12; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r * .8); } ctx.fill();
      const g = ctx.createRadialGradient(0, 0, 10, 0, 0, 190); g.addColorStop(0, '#ffe68a'); g.addColorStop(1, '#d86a00');
      ctx.fillStyle = g; ctx.beginPath(); for (let i = 0; i < 24; i++) { const r = i % 2 ? 132 : 180; const a = i * Math.PI / 12; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r * .8); } ctx.fill();
      ctx.restore();
      textFX(ctx, 'VS', 540, 966, 190, { scale: lerp(4, 1, eOut(vk)), rot: -.1, grad: ['#ffffff', '#fff1a8', '#ffb000'], stroke: 26, strokeCol: '#3b1300', depth: 10, depthCol: '#4a1800' });
    }
  });
  embers(ctx, t + 3, 21, 46);
  ring(ctx, 540, 960, t - 1.0, 900, '255,230,160', 70, .45);
  sparks(ctx, 540, 960, t - 1.0, 31, 60, '#ffd34a', .5, 2600);
  flash(ctx, .85 * (1 - prog(t, 1.0, 1.1)) * (t >= 1 ? 1 : 0));
  flash(ctx, .5 * (1 - prog(t, 0, .08)));
  flash(ctx, .35 * (1 - prog(t, .5, .58)) * (t >= .5 ? 1 : 0));
  flash(ctx, zIn);
}

// generic 1s strike shot: viking dashes in and launches an enemy
function strikeShot(t, o) {
  const IMP = .5, hs = t >= IMP && t < IMP + .07; const tt = hs ? IMP : (t > IMP + .07 ? t - .07 : t);
  const sh = shakeAt(t, [[IMP, o.big ? 54 : 34, .4]]);
  const zoom = 1.06 + (t >= IMP && t < IMP + .15 ? .06 : 0) + t * .03;
  withCam(ctx, zoom, 540, 1000, sh, () => {
    o.bg(t);
    if (o.extraBack) o.extraBack(t);
    // enemy
    const ex0 = o.ex ?? 830;
    if (tt < IMP) {
      const ex = o.charge ? lerp(1200, ex0, eOut(tt / IMP)) : ex0;
      spr(ctx, o.enemy, ex, 1620 + (o.charge ? -Math.abs(Math.sin(tt * 24)) * 18 : 0), o.eh ?? 720, { rot: o.charge ? -.05 : Math.sin(t * 6) * .02 });
    } else {
      const a = clamp((tt - IMP) / .75);
      const ex = lerp(ex0, ex0 + 900, eOut(a)), ey = 1620 - 820 * Math.sin(a * Math.PI * .8);
      spr(ctx, o.enemy, ex, ey - (o.eh ?? 720) / 2, o.eh ?? 720, { center: true, rot: a * 7, white: hs ? .9 : 0 });
    }
    // viking dash
    const vIn = prog(tt, .12, IMP); const vx = lerp(-520, 340, eOut(vIn)); const rec = prog(tt, IMP, 1);
    if (vIn > 0 && vIn < 1) smear(ctx, V, vx, 1630, 680, { flip: true, rot: .16 }, 3600);
    if (vIn > 0) spr(ctx, V, vx + 60 * eOut(rec), 1630, 680, { flip: true, rot: lerp(.16, .02, eOut(rec)) });
    if (o.extraFront) o.extraFront(t);
    dust(ctx, 600, 1620, t - IMP, 40 + o.seed, 12, '235,215,185', 480, .8);
  });
  ctx.save(); ctx.translate(sh.x, sh.y);
  const hx = 660, hy = 1280;
  ring(ctx, hx, hy, t - IMP, o.big ? 700 : 520, o.ringCol ?? '255,245,210', 54, .38);
  sparks(ctx, hx, hy, t - IMP, o.seed, o.big ? 70 : 46, o.sparkCol ?? '#ffe27a', .45, 2100, 0, 2.2);
  glowOrb(ctx, hx, hy, 460, '255,215,130', .85 * (1 - prog(t, IMP, IMP + .3)) * (t >= IMP ? 1 : 0));
  coins(ctx, hx + 80, hy - 40, t - IMP - .05, o.seed + 5, o.big ? 14 : 8, 1);
  dmg(ctx, o.num, 700, 1010, t - IMP - .03, o.big);
  ctx.restore();
  hLines(ctx, .7 * (1 - prog(t, IMP, IMP + .2)) * prog(t, .1, .2), o.seed, t);
  flash(ctx, (o.big ? .85 : .6) * (1 - prog(t, IMP, IMP + .08)) * (t >= IMP ? 1 : 0));
}

function S3(t) { // 0..3 montage
  const shot = Math.min(2, Math.floor(t)); const lt = t - shot;
  if (shot === 0) strikeShot(lt, { seed: 101, enemy: '02_roman_spearman', num: '1 284', eh: 740,
    bg: tt => { cover(ctx, 'harbor', 1.08, .5, .78, -tt * 40); fillAll(ctx, 'rgb(60,150,255)', .15, 'overlay'); } });
  if (shot === 1) strikeShot(lt, { seed: 202, enemy: '05_shield_spearman', num: '2 940', eh: 740,
    bg: tt => { coverCrop(ctx, 'chambers', 0, 591, 1.0, .62, .5, -tt * 60); fillAll(ctx, 'rgb(80,160,255)', .1, 'overlay'); },
    extraFront: tt => { const k = prog(tt, 0, .95); const gx = lerp(-300, 1380, k), gy = 640 - Math.sin(k * Math.PI) * 160;
      spr(ctx, 'goose_aviator', gx, gy, 440, { center: true, rot: .12 - k * .1, sy: 1 + Math.sin(tt * 30) * .06 });
      for (let i = 1; i < 7; i++) star(ctx, gx - i * 70, gy + 40 + Math.sin(i * 2 + tt * 9) * 20, 26 - i * 3, .8 - i * .1); } });
  if (shot === 2) strikeShot(lt, { seed: 303, enemy: '08_armored_boar', num: '7 777', eh: 620, ex: 780, charge: true, big: true, sparkCol: '#ffb347', ringCol: '255,190,120',
    bg: tt => { cover(ctx, 'arena', 1.2, .5, .7, -tt * 60); fillAll(ctx, 'rgb(255,120,30)', .25, 'overlay'); },
    extraBack: tt => { const k = prog(tt, 0, .9); const dx = lerp(-360, 260, eOut(k)); spr(ctx, 'brown_white_dog', dx, 1700 - Math.abs(Math.sin(tt * 22)) * 40, 330, { rot: Math.sin(tt * 22) * .06 }); } });
  // whip-pan into each shot
  const wp = 1 - prog(lt, 0, .09);
  if (wp > 0 && t > .02) { tctx.clearRect(0, 0, W, H); tctx.drawImage(cv, 0, 0); ctx.save(); for (let i = 1; i <= 5; i++) { ctx.globalAlpha = .22; ctx.drawImage(tmp, -i * 70 * wp, 0); } ctx.restore(); flash(ctx, .35 * wp); }
}

function chambersBg(k) { // k: 0 top..1 throne
  const im = IMG.chambers; const s = lerp(1080 / 887 * 1.0, 2.1, eIO(k));
  const top = lerp(0, 1774 - 1240 / 2.1, eIO(k)); // image y at screen top
  const w = im.width * s; ctx.drawImage(im, W / 2 - w / 2, -top * s, w, im.height * s);
  const fa = clamp((k - .5) * 2);
  const g = ctx.createLinearGradient(0, 1050, 0, 1400); g.addColorStop(0, 'rgba(18,8,26,0)'); g.addColorStop(1, `rgba(18,8,26,${fa})`);
  ctx.fillStyle = g; ctx.fillRect(0, 900, W, 1100);
  ctx.save(); ctx.globalAlpha = fa; ctx.fillStyle = '#12081a'; ctx.fillRect(0, 1399, W, 700);
  const fg = ctx.createRadialGradient(560, 1620, 40, 560, 1620, 620); fg.addColorStop(0, 'rgba(190,80,255,.35)'); fg.addColorStop(1, 'rgba(190,80,255,0)'); ctx.fillStyle = fg; ctx.fillRect(0, 1100, W, 900); ctx.restore();
}
function hpBar(frac, trail, a) { if (a <= 0) return; ctx.save(); ctx.globalAlpha = a; const x = 110, y = 150, w = 860, h = 46;
  ctx.fillStyle = 'rgba(10,4,6,.85)'; ctx.strokeStyle = '#e3b552'; ctx.lineWidth = 6; ctx.beginPath(); ctx.roundRect(x - 8, y - 8, w + 16, h + 16, 16); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#fff'; ctx.fillRect(x, y, w * trail, h);
  const g = ctx.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, '#ff6a5a'); g.addColorStop(1, '#b30d0d'); ctx.fillStyle = g; ctx.fillRect(x, y, w * frac, h);
  spr(ctx, 'minotaur_echo', x - 4, y + h / 2 + 6, 120, { center: true, alpha: 1 });
  ctx.restore(); }

function S4(t) { // 0..3 world boss
  const LAND = .5, H1 = 1.5, H2 = 2.0, KO = 2.5;
  const sh = shakeAt(t, [[LAND, 70, .7], [H1, 30, .3], [H2, 30, .3], [KO, 80, .7]]);
  const roar = prog(t, .55, 1.0);
  let zoom = 1 + .1 * Math.sin(roar * Math.PI) + .05 * prog(t, 1, 3);
  withCam(ctx, zoom, 560, lerp(960, 900, Math.sin(roar * Math.PI)), sh, () => {
    chambersBg(prog(t, 0, .45));
    if (t < .45) { tctx.clearRect(0, 0, W, H); tctx.drawImage(cv, 0, 0); const k = Math.sin(prog(t, 0, .45) * Math.PI); for (let i = 1; i < 5; i++) { ctx.globalAlpha = .2 * k; ctx.drawImage(tmp, 0, -i * 60 * k); } ctx.globalAlpha = 1; }
    rays(ctx, 640, 1150, .9 * prog(t, KO, KO + .1) * (1 - prog(t, 2.9, 3.0) * .3), t);
    // minotaur
    const drop = prog(t, .25, LAND);
    const ko = prog(t, KO, 3.0);
    const hit = [H1, H2, KO].some(h => t >= h && t < h + .07);
    if (t >= .25) {
      const y = t < LAND ? lerp(-500, 1650, eIn(drop)) : 1650;
      const sq = t >= LAND && t < LAND + .25 ? 1 - .12 * Math.sin(prog(t, LAND, LAND + .25) * Math.PI) : 1;
      const roarS = 1 + .05 * Math.sin(roar * Math.PI);
      spr(ctx, 'minotaur_echo', 660 + 520 * eOut(ko), y - 900 * eOut(ko) * Math.sin(ko * 2.2), 1080 * roarS * (1 - .3 * ko), { sy: sq, sx: 2 - sq, rot: ko * 2.4 + (hit ? .04 : 0), white: hit ? .8 : 0, glow: 'rgba(255,40,40,.5)', glowBlur: 50 });
    }
    // team arrives
    const ta = prog(t, 1.0, 1.3);
    if (ta > 0) {
      const lunge = [H1, KO].map(h => Math.max(0, 1 - Math.abs(t - h) / .15)).reduce((a, b) => Math.max(a, b));
      spr(ctx, 'brown_white_dog', lerp(-300, 170, eOut(ta)) + 120 * Math.max(0, 1 - Math.abs(t - H2) / .18), 1760, 300, { rot: Math.sin(t * 18) * .05 });
      spr(ctx, V, lerp(-500, 330, eOut(ta)) + 140 * lunge, lerp(2300, 1720, eOut(ta)), 720, { flip: true, rot: .05 + lunge * .2 });
      const dive = Math.max(0, 1 - Math.abs(t - H2) / .25);
      spr(ctx, 'goose_aviator', lerp(-300, 250, eOut(ta)) + 330 * dive, 820 + 220 * dive + Math.sin(t * 6) * 20, 380, { center: true, rot: .15 + dive * .4, sy: 1 + Math.sin(t * 28) * .05 });
    }
    dust(ctx, 660, 1660, t - LAND, 77, 22, '170,120,220', 760, 1.0);
  });
  ctx.save(); ctx.translate(sh.x, sh.y);
  ring(ctx, 660, 1640, t - LAND, 900, '230,170,255', 80, .5);
  for (const [h, n, s] of [[H1, '12 480', 501], [H2, '8 960', 502]]) { ring(ctx, 640, 1150, t - h, 420, '255,240,200', 40, .3); sparks(ctx, 640, 1150, t - h, s, 40, '#ffe27a', .4, 2000); dmg(ctx, n, 680, 900, t - h - .03); }
  // final slash
  const sl = prog(t, KO - .06, KO + .12);
  if (sl > 0 && sl < 1) { ctx.save(); ctx.translate(620, 1150); ctx.rotate(-.7); ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = `rgba(255,255,255,${1 - sl})`; ctx.shadowColor = '#ffd27a'; ctx.shadowBlur = 60; ctx.lineWidth = 60 * (1 - sl) + 6; ctx.beginPath(); ctx.arc(0, 0, 520, -1.3, lerp(-1.3, 1.5, eOut(sl * 1.5))); ctx.stroke(); ctx.restore(); }
  ring(ctx, 640, 1150, t - KO, 1100, '255,225,150', 90, .55);
  sparks(ctx, 640, 1150, t - KO, 909, 90, '#ffd34a', .6, 2800);
  coins(ctx, 640, 1200, t - KO - .08, 919, 18, 1.4, ['coin', 'coin', 'crown', 'coin', 'weapon', 'chest']);
  dmg(ctx, '33 333', 600, 820, t - KO - .03, true);
  ctx.restore();
  speedLines(ctx, 640, 900, .8 * Math.sin(roar * Math.PI), 44, t, '255,80,80', 80);
  fillAll(ctx, 'rgb(255,0,0)', .22 * Math.sin(roar * Math.PI), 'overlay');
  hpBar(lerp(1, t < H1 ? 1 : t < H2 ? .62 : t < KO ? .3 : 0, 1), t < H1 + .25 ? 1 : t < H2 + .25 ? .62 : t < KO + .25 ? .3 : 0, prog(t, .65, .85));
  flash(ctx, .8 * (1 - prog(t, LAND, LAND + .1)) * (t >= LAND ? 1 : 0), '#f4d8ff');
  flash(ctx, .95 * (1 - prog(t, KO, KO + .14)) * (t >= KO ? 1 : 0));
  flash(ctx, .4 * (1 - prog(t, 0, .1)));
}

const BOSSES = [['fire_abyss_lord', ['#ffb347', '#d1200a', '#2a0400'], '255,120,40'], ['spider_queen', ['#f39cff', '#7a1fb8', '#14031f'], '230,120,255'],
  ['fungal_king', ['#ffd0ef', '#c2307d', '#22041a'], '255,120,200'], ['capybara_bruiser', ['#ffe38a', '#c06a12', '#2a1300'], '255,200,90']];
function S5(t) { // 0..2: boss rush + dragon gift
  if (t < 1) {
    const i = Math.min(3, Math.floor(t / .25)); const lt = t - i * .25; const [name, cols, rc] = BOSSES[i];
    const g = ctx.createRadialGradient(540, 980, 50, 540, 980, 1300); cols.forEach((c, j) => g.addColorStop(j / 2, c)); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    rays(ctx, 540, 980, .7, t * 2 + i, rc, 18);
    speedLines(ctx, 540, 980, .6, 60 + i, t, '255,255,255', 70);
    const s = lerp(1.35, 1, eOut(clamp(lt / .12)));
    spr(ctx, name, 540 + (i % 2 ? 30 : -30) * lt, 1000, 1150 * s, { center: true, flip: i % 2 === 1, glow: `rgba(${rc},.9)`, glowBlur: 60, white: lt < .04 ? .7 : 0 });
    vignette(ctx, .6);
    flash(ctx, .5 * (1 - prog(lt, 0, .07)));
    return;
  }
  const lt = t - 1;
  const sky = ctx.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, '#06286e'); sky.addColorStop(.41, '#0078fc'); sky.addColorStop(1, '#0078fc'); ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
  glowOrb(ctx, 820, 420, 600, '255,250,220', .8);
  const im = IMG.mountains; const s = 1.65; const my = H - im.height * s + 60; ctx.drawImage(im, -380 - lt * 120, my, im.width * s, im.height * s);
  { const gm = ctx.createLinearGradient(0, my - 80, 0, my + 160); gm.addColorStop(0, 'rgba(0,120,252,0)'); gm.addColorStop(.35, 'rgba(0,120,252,1)'); gm.addColorStop(1, 'rgba(0,120,252,0)'); ctx.fillStyle = gm; ctx.fillRect(0, my - 80, W, 240); }
  const k = prog(lt, 0, 1); const fr = 'fly' + (1 + Math.floor(lt * 14) % 5);
  const dx = lerp(-520, 1600, k), dy = 860 - Math.sin(k * Math.PI) * 180;
  for (let i = 1; i < 9; i++) star(ctx, dx - 140 - i * 60, dy + 60 + Math.sin(i * 1.7 + lt * 8) * 30, 28 - i * 2.5, .9 - i * .1);
  // loot burst
  const B = .45; ring(ctx, 540, 1000, lt - B, 800, '255,245,200', 60, .45);
  rays(ctx, 540, 1000, .8 * prog(lt, B, B + .1) * (1 - prog(lt, .85, 1)), lt, '255,235,150', 16);
  if (lt >= B) { const r = rng(55); const items = ['chest', 'coin', 'crown', 'coin', 'weapon', 'coin', 'coin', 'crown', 'coin', 'chest', 'coin', 'weapon'];
    items.forEach((it, i) => { const a = i / items.length * Math.PI * 2 + r() * .3; const age = lt - B; const d = 900 * eOut(clamp(age / .6)) * (.4 + r() * .6); const sc = lerp(.3, 1.0 + r() * .6, eOut(clamp(age / .55)));
      spr(ctx, it, 540 + Math.cos(a) * d, 1000 + Math.sin(a) * d * 1.2, 150 * sc, { center: true, rot: Math.sin(age * 6 + i) * .3, glow: 'rgba(255,220,120,.9)', glowBlur: 30 }); }); }
  sparks(ctx, 540, 1000, lt - B, 66, 60, '#fff2a8', .6, 2400);
  spr(ctx, fr, dx, dy, 600, { center: true, rot: -.06 });
  flash(ctx, .7 * (1 - prog(lt, B, B + .1)) * (lt >= B ? 1 : 0));
  flash(ctx, .6 * (1 - prog(lt, 0, .1)));
}

function S6(t) { // 0..4 end card
  const sh = shakeAt(t, [[0, 30, .35], [.15, 24, .3], [.3, 30, .35]]);
  withCam(ctx, 1 + t * .015, 540, 960, sh, () => {
    cover(ctx, 'harbor', 1.0, .5, .25);
    const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, 'rgba(5,10,30,.55)'); g.addColorStop(.4, 'rgba(5,10,30,.1)'); g.addColorStop(.62, 'rgba(5,10,30,.25)'); g.addColorStop(1, 'rgba(5,8,20,.92)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  });
  embers(ctx, t, 88, 34, '160,220,255');
  // cast
  const ci = eOut(prog(t, .15, .5)); const b = Math.sin(t * 4) * 6;
  spr(ctx, '02_roman_spearman', lerp(1400, 975, ci), 1255 + b, 560, { alpha: .95 });
  spr(ctx, '06_red_crest_legionary', lerp(1300, 790, ci), 1290 - b, 560);
  spr(ctx, 'brown_white_dog', lerp(-300, 140, ci), 1300 + b, 270);
  spr(ctx, V, lerp(-500, 360, ci), 1300 - b * .5, 640, { flip: true, rot: Math.sin(t * 3) * .015 });
  spr(ctx, 'goose_aviator', lerp(-300, 120, ci), 980 + Math.sin(t * 3) * 18, 280, { center: true, rot: .1, sy: 1 + Math.sin(t * 20) * .05 });
  // logo
  ctx.save(); ctx.translate(sh.x, sh.y);
  glowOrb(ctx, 540, 590, 620, '255,190,80', .35);
  const a1 = prog(t, 0, .12), a2 = prog(t, .15, .27), a3 = prog(t, .3, .42), shine = prog(t, 1.3, 1.9);
  if (a1 > 0) textFX(ctx, 'VIKING', 540, 430, 220, { scale: lerp(3, 1, eOut(a1)), rot: -.05, grad: ['#ffffff', '#b5e6ff', '#2f7fe0'], stroke: 30, strokeCol: '#071d40', depth: 14, depthCol: '#061633', glow: 'rgba(90,190,255,.7)', shine });
  if (a3 > 0) textFX(ctx, 'VS', 540, 600, 130, { scale: lerp(3, 1, eOut(a3)) * (1 + Math.sin(t * 6) * .03), rot: lerp(3, -.05, eOut(a3)), grad: ['#ffffff', '#fff1a8', '#ffb000'], stroke: 20, depth: 8, shine });
  if (RU && a2 > 0) { ctx.save(); ctx.globalAlpha = prog(t, .5, .8) * .8; ctx.fillStyle = '#1a0700'; ctx.beginPath(); ctx.roundRect(170, 868, 740, 74, 37); ctx.fill(); ctx.restore(); }
  if (RU && a2 > 0) textFX(ctx, 'ВИКИНГИ ПРОТИВ РИМА', 540, 905, 52, { font: 'RK', weight: 900, alpha: prog(t, .5, .8), grad: ['#ffffff', '#ffe7b0'], stroke: 10, strokeCol: 'rgba(30,8,0,.85)', spacing: 2 });
  if (a2 > 0) textFX(ctx, 'ROME', 540, 770, 230, { scale: lerp(3, 1, eOut(a2)), rot: -.05, grad: ['#fff1c4', '#ff7a2a', '#a01200'], stroke: 30, depth: 14, depthCol: '#3d0500', glow: 'rgba(255,70,0,.6)', shine });
  ctx.restore();
  // CTA
  const c1 = prog(t, .8, 1.0), c2 = prog(t, 1.0, 1.2);
  if (c1 > 0) textFX(ctx, RU ? 'ИГРАЙ БЕСПЛАТНО В TELEGRAM' : 'PLAY FREE IN TELEGRAM', 540, 1405, RU ? 60 : 64, { font: 'RC', weight: 700, alpha: c1, grad: ['#ffffff', '#e6f2ff'], stroke: 10, strokeCol: 'rgba(0,0,0,.75)', spacing: 3 });
  if (c2 > 0) {
    const s = eBack(c2) * (1 + .035 * Math.sin((t - 1.2) * 7));
    ctx.save(); ctx.translate(540, 1540); ctx.scale(s, s);
    ctx.shadowColor = 'rgba(40,160,255,.9)'; ctx.shadowBlur = 50;
    const bg = ctx.createLinearGradient(0, -70, 0, 70); bg.addColorStop(0, '#5cc4ff'); bg.addColorStop(1, '#1676d6');
    ctx.fillStyle = bg; ctx.beginPath(); ctx.roundRect(-400, -72, 800, 144, 72); ctx.fill(); ctx.shadowBlur = 0;
    ctx.strokeStyle = '#e8f6ff'; ctx.lineWidth = 6; ctx.stroke();
    ctx.save(); ctx.clip(); const sx = lerp(-700, 700, ((t - 1.2) % 1.6) / 1.0); const sg = ctx.createLinearGradient(sx - 120, 0, sx + 120, 0);
    sg.addColorStop(0, 'rgba(255,255,255,0)'); sg.addColorStop(.5, 'rgba(255,255,255,.55)'); sg.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = sg; ctx.fillRect(-420, -80, 840, 160); ctx.restore();
    ctx.restore();
    textFX(ctx, '@VikingRomeGame', 540, 1542, 84, { font: 'RC', weight: 700, scale: s, grad: ['#ffffff', '#ffffff'], stroke: 12, strokeCol: '#0b3f7a' });
  }
  ctx.save(); ctx.globalAlpha = prog(t, 1.2, 1.5);
  textFX(ctx, 'S$s Interactive', 540, 160, 56, { font: 'RC', weight: 700, grad: ['#fff4cf', '#e8b64c'], stroke: 8, strokeCol: 'rgba(0,0,0,.75)', spacing: 2 }); ctx.restore();
  ring(ctx, 540, 600, t, 1000, '255,240,200', 80, .45);
  flash(ctx, 1 - prog(t, 0, .25));
}

window.renderFrame = function (T) {
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  if (T < 2) S1(T); else if (T < 4) S2(T - 2); else if (T < 7) S3(T - 4); else if (T < 10) S4(T - 7); else if (T < 12) S5(T - 10); else S6(T - 12);
  vignette(ctx, .5);
};
window.DUR = DUR;
