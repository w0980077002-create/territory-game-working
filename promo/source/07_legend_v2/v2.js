// ===== PROMO 07 v2 — upgrade layer on top of v1 helpers (rigged characters, parallax, lighting, new edit) =====
const DUR2 = 14.8;
const EXTRA = { vk_body: 'a/vk_body.png', vk_plume: 'a/vk_plume.png', vk_shield: 'a/vk_shield.png', leg_body: 'a/leg_body.png', leg_sword: 'a/leg_sword.png',
  gs_body: 'a/gs_body.png', gs_wl: 'a/gs_wl.png', gs_wr: 'a/gs_wr.png', dprops: 'a/dark-props.webp', fungi: 'a/fungi.webp' };
window.ready = Promise.all([window.ready, ...Object.entries(EXTRA).map(([k, src]) => new Promise((res, rej) => { const i = new Image(); i.onload = () => { IMG[k] = i; res(); }; i.onerror = rej; i.src = src; })),
  document.fonts.load('900 50px RK', 'МИНОТАВР ЭХА ГА'), document.fonts.load('900 50px RK', 'S$s')]);
const TX = RU ? { viking: 'ВИКИНГИ', rome: 'РИМ', boss: 'МИНОТАВР ЭХА', honk: 'ГА-ГА!', bonk: 'БОНЬК!', play: 'ИГРАЙ БЕСПЛАТНО В TELEGRAM', sub: 'ВИКИНГИ ПРОТИВ РИМА' }
  : { viking: 'VIKING', rome: 'ROME', boss: 'MINOTAUR OF ECHOES', honk: 'HONK!', bonk: 'BONK!', play: 'PLAY FREE IN TELEGRAM', sub: '' };
const HEAD = RU ? 'RK' : 'LG', HW = RU ? 900 : '';

// ---------- silhouettes ----------
const SIL = {};
function silOf(name, col) { const k = name + col; if (SIL[k]) return SIL[k]; const im = IMG[name]; const cv2 = document.createElement('canvas'); cv2.width = im.width; cv2.height = im.height;
  const x = cv2.getContext('2d'); x.drawImage(im, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = col; x.fillRect(0, 0, im.width, im.height); return SIL[k] = cv2; }

// ---------- strip-warp rig ----------
// o: flip, lean, bend, wob, wph, sx, sy, rot, alpha, white, glowCol, glowA, glowBlur, center, dark (0..1 silhouette), layers[]
// layer: {name, px, py, rot, dx, dy, s}  (px,py pivot in source pixels; layer images share the base's canvas size)
function rig(c, name, x, y, h, o = {}) {
  const im = IMG[name]; const iw = im.width, ih = im.height, w = h * iw / ih;
  const oy = o.center ? h / 2 : 0;
  const lean = o.lean || 0, bend = o.bend || 0, wob = o.wob || 0, wph = o.wph || 0;
  const shift = v => -(lean * v + bend * v * v + wob * Math.sin(wph + v * 4) * v) * h;
  const K = 34;
  const strips = (src) => { for (let i = 0; i < K; i++) { const v0 = i / K, v1 = (i + 1) / K;
    c.drawImage(src, 0, ih * (1 - v1), iw, ih / K + 1, -w / 2 + shift((v0 + v1) / 2), -h * v1 + oy, w, h / K + 1.2); } };
  const L = (sx, sy) => [-w / 2 + sx * w / iw, -h + oy + sy * h / ih];
  const layer = (ly, src) => { const lim = IMG[ly.name]; const [lx, lyy] = L(ly.px, ly.py); const v = 1 - ly.py / ih;
    c.save(); c.translate(lx + shift(v) + (ly.dx || 0) * w / iw, lyy + (ly.dy || 0) * h / ih); c.rotate(ly.rot || 0); c.scale(ly.s || 1, ly.s || 1); c.translate(-lx, -lyy);
    c.drawImage(src, -w / 2, -h + oy, w, h); c.restore(); };
  const all = (col) => { strips(col ? silOf(name, col) : im); for (const ly of (o.layers || [])) layer(ly, col ? silOf(ly.name, col) : IMG[ly.name]); };
  c.save(); c.globalAlpha *= (o.alpha ?? 1);
  c.translate(x, y); if (o.rot) c.rotate(o.rot); c.scale((o.flip ? -1 : 1) * (o.sx ?? 1), o.sy ?? 1);
  if (o.glowCol) { c.save(); c.filter = `blur(${o.glowBlur ?? 16}px)`; c.globalAlpha *= o.glowA ?? .85; all(o.glowCol); c.restore(); }
  all(null);
  if (o.dark) { c.save(); c.globalAlpha *= o.dark; all('#07020c'); c.restore(); }
  if (o.white) { c.save(); c.globalAlpha *= o.white; all('#ffffff'); c.restore(); }
  if (o.glint !== undefined && o.glint > 0 && o.glint < 1 && o.blade) { // specular run along a blade
    const [ax, ay] = L(...o.blade[0]), [bx, by] = L(...o.blade[1]); const gx = lerp(ax, bx, o.glint), gy = lerp(ay, by, o.glint);
    c.globalCompositeOperation = 'lighter'; const g = c.createRadialGradient(gx, gy, 0, gx, gy, h * .09); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g; c.fillRect(gx - h * .1, gy - h * .1, h * .2, h * .2);
    c.strokeStyle = 'rgba(255,255,255,.9)'; c.lineWidth = h * .006; c.beginPath(); c.moveTo(gx - h * .08, gy); c.lineTo(gx + h * .08, gy); c.moveTo(gx, gy - h * .08); c.lineTo(gx, gy + h * .08); c.stroke();
  }
  c.restore();
}
function shadow(c, x, y, w, a = .45) { c.save(); const g = c.createRadialGradient(x, y, 0, x, y, w); g.addColorStop(0, `rgba(0,0,0,${a})`); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.scale(1, .22); c.fillRect(x - w, y / .22 - w, 2 * w, 2 * w); c.restore(); }

// rigged characters. Viking art faces left, drawn flipped (faces right). Pivots are in source px.
function viking(c, x, y, h, s = {}) {
  const t = s.t ?? 0;
  shadow(c, x, y, h * .45);
  rig(c, 'vk_body', x, y, h, { flip: s.flip ?? true, lean: s.lean ?? Math.sin(t * 3) * .006, bend: s.bend || 0, sx: s.sx, sy: s.sy ?? 1 + Math.sin(t * 5.5) * .012, rot: s.rot, alpha: s.alpha, white: s.white,
    glowCol: s.rim, glowA: s.rimA, center: s.center, glint: s.glint, blade: [[779, 564], [450, 729]],
    layers: [{ name: 'vk_shield', px: 187, py: 506, dx: -(s.shield || 0) * 150, rot: s.shieldRot || 0, s: 1 + (s.shield || 0) * .1 },
             { name: 'vk_plume', px: 607, py: 114, rot: Math.sin(t * 11) * .16 + (s.plume || 0) }] });
}
function legionary(c, x, y, h, s = {}) {
  if (!s.noShadow) shadow(c, x, y, h * .42);
  rig(c, 'leg_body', x, y, h, { flip: s.flip, lean: s.lean ?? 0, bend: s.bend || 0, wob: s.wob || 0, wph: s.wph, sx: s.sx, sy: s.sy ?? 1 + Math.sin((s.t ?? 0) * 6) * .012, rot: s.rot, white: s.white, center: s.center, alpha: s.alpha,
    glowCol: s.rim, glowA: s.rimA, layers: s.noSword ? [] : [{ name: 'leg_sword', px: 214, py: 636, rot: s.sword || 0 }] });
}
function goose(c, x, y, h, s = {}) {
  const flap = s.flap ?? Math.sin((s.t ?? 0) * 26) * .55;
  rig(c, 'gs_body', x, y, h, { flip: s.flip, center: s.center ?? true, rot: s.rot, sx: s.sx, sy: s.sy, white: s.white, lean: s.lean || 0, wob: s.wob || 0, wph: s.wph,
    layers: [{ name: 'gs_wl', px: 379, py: 471, rot: flap }, { name: 'gs_wr', px: 843, py: 571, rot: -flap }] });
}
function plain(c, name, x, y, h, s = {}) { if (s.shadow !== false && !s.center) shadow(c, x, y, h * .42); rig(c, name, x, y, h, s); }

// ---------- camera with parallax ----------
function camL(c, C, f, fn) { const z = 1 + (C.z - 1) * f; const sh = C.sh || { x: 0, y: 0, r: 0 };
  c.save(); c.translate(W / 2 + sh.x * f, H / 2 + sh.y * f); c.rotate((C.r || 0) * f + sh.r); c.scale(z, z); c.translate(-(W / 2 + (C.x - W / 2) * f), -(H / 2 + (C.y - H / 2) * f)); fn(); c.restore(); }

// ---------- post effects ----------
const tR = document.createElement('canvas'), tG = document.createElement('canvas'), tB = document.createElement('canvas');
[tR, tG, tB].forEach(x => { x.width = W; x.height = H; });
function chroma(amount) { if (amount < .5) return;
  [[tR, '#f00'], [tG, '#0f0'], [tB, '#00f']].forEach(([cv2, col]) => { const x = cv2.getContext('2d'); x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, W, H); x.drawImage(cv, 0, 0); x.globalCompositeOperation = 'multiply'; x.fillStyle = col; x.fillRect(0, 0, W, H); });
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H); ctx.globalCompositeOperation = 'lighter';
  ctx.drawImage(tR, -amount, -amount * .3); ctx.drawImage(tG, 0, 0); ctx.drawImage(tB, amount, amount * .3); ctx.restore(); }
function dirBlur(dx, dy, n = 5) { if (Math.abs(dx) + Math.abs(dy) < 1) return; tctx.clearRect(0, 0, W, H); tctx.drawImage(cv, 0, 0); ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
  for (let i = 1; i <= n; i++) { ctx.globalAlpha = .5 / i + .1; ctx.drawImage(tmp, dx * i / n, dy * i / n); } ctx.restore(); }
function zoomBlur(cx, cy, k, n = 5) { if (k < .005) return; tctx.clearRect(0, 0, W, H); tctx.drawImage(cv, 0, 0); ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
  for (let i = 1; i <= n; i++) { const s = 1 + k * i / n; ctx.globalAlpha = .28; ctx.drawImage(tmp, cx - cx * s, cy - cy * s, W * s, H * s); } ctx.restore(); }
function grade(top, bottom, a = .35, op = 'soft-light') { const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, top); g.addColorStop(1, bottom); ctx.save(); ctx.globalAlpha = a; ctx.globalCompositeOperation = op; ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); ctx.restore(); }

// ---------- particles ----------
function fall(c, t, seed, n, col, size, speed, blur = 0, wind = 0) { const r = rng(seed); c.save(); if (blur) c.filter = `blur(${blur}px)`;
  for (let i = 0; i < n; i++) { const x0 = r() * (W + 400) - 200, ph = r() * 5000, sp = speed * (.6 + r() * .8), s = size * (.5 + r());
    const y = ((t * sp + ph) % (H + 300)) - 150, x = x0 + Math.sin(t * 1.5 + ph) * 30 + wind * t * 100;
    c.fillStyle = col; c.globalAlpha = .5 + r() * .5; c.beginPath(); c.arc(((x % (W + 400)) + W + 400) % (W + 400) - 200, y, s, 0, Math.PI * 2); c.fill(); }
  c.restore(); }
function rise(c, t, seed, n, col, size, speed, blur = 0) { const r = rng(seed); c.save(); c.globalCompositeOperation = 'lighter'; if (blur) c.filter = `blur(${blur}px)`;
  for (let i = 0; i < n; i++) { const x0 = r() * W, ph = r() * 5000, sp = speed * (.6 + r() * .8), s = size * (.4 + r());
    const y = H + 100 - ((t * sp + ph) % (H + 300)), x = x0 + Math.sin(t * 2 + ph) * 50; c.fillStyle = col; c.globalAlpha = .4 + .6 * r(); c.beginPath(); c.arc(x, y, s, 0, Math.PI * 2); c.fill(); }
  c.restore(); }
function feathers(c, x, y, age, seed, n = 14) { if (age < 0 || age > 1.4) return; const r = rng(seed); c.save();
  for (let i = 0; i < n; i++) { const a = r() * Math.PI * 2, v = 500 + r() * 700; const tt = age;
    const px = x + Math.cos(a) * v * tt * Math.exp(-tt * 2) + Math.sin(tt * 6 + i) * 40, py = y + Math.sin(a) * v * tt * Math.exp(-tt * 2) + 260 * tt * tt;
    c.save(); c.translate(px, py); c.rotate(Math.sin(tt * 5 + i * 2) * 1.2); c.globalAlpha = clamp(1.4 - age); c.fillStyle = '#fffaf2'; c.strokeStyle = '#d9cbb8'; c.lineWidth = 2;
    c.beginPath(); c.ellipse(0, 0, 10 + r() * 8, 28 + r() * 14, 0, 0, Math.PI * 2); c.fill(); c.stroke(); c.beginPath(); c.moveTo(0, -30); c.lineTo(0, 34); c.stroke(); c.restore(); }
  c.restore(); }
function dizzy(c, x, y, t, a, R = 120) { if (a <= 0) return; for (let i = 0; i < 3; i++) { const an = t * 7 + i * 2.09; star(c, x + Math.cos(an) * R, y + Math.sin(an) * R * .35, 34, a); } }
function bubble(c, txt, x, y, age, s0 = 1) { if (age < 0 || age > 1.1) return; const k = eBack(clamp(age / .18)); const a = clamp((1.1 - age) / .2);
  c.save(); c.translate(x, y); c.rotate(-.08 + Math.sin(age * 30) * .03 * (1 - clamp(age / .4))); c.scale(k * s0, k * s0); c.globalAlpha = a;
  c.fillStyle = '#fff'; c.strokeStyle = '#1b1b1b'; c.lineWidth = 9; c.beginPath();
  for (let i = 0; i < 20; i++) { const r = i % 2 ? 150 : 185; const an = i * Math.PI / 10; c.lineTo(Math.cos(an) * r * 1.35, Math.sin(an) * r * .72); } c.closePath(); c.fill(); c.stroke(); c.restore();
  textFX(c, txt, x, y + 4, RU ? 88 : 96, { font: HEAD, weight: HW, scale: k * s0, rot: -.08, alpha: a, grad: ['#fff36b', '#ff9500', '#e33b00'], stroke: 14, strokeCol: '#1b1b1b', depth: 6, depthCol: '#7a2300' }); }
function slash(c, x, y, R, a0, a1, k, col = '255,236,170', w = 70) { if (k <= 0 || k >= 1) return; c.save(); c.translate(x, y); c.globalCompositeOperation = 'lighter';
  const end = lerp(a0, a1, eOut(clamp(k * 1.6))), start = lerp(a0, a1, eIn(clamp(k * 1.2)));
  for (let j = 0; j < 3; j++) { c.strokeStyle = `rgba(${j ? col : '255,255,255'},${(1 - k) * (j ? .55 : 1)})`; c.lineWidth = (w - j * 18) * (1 - k * .6); c.shadowColor = `rgb(${col})`; c.shadowBlur = 40;
    c.beginPath(); c.arc(0, 0, R + j * 26, Math.min(start, end), Math.max(start, end), a1 < a0); c.stroke(); }
  c.restore(); }
function cracks(c, x, y, age, seed, life = 1.2) { if (age < 0 || age > life) return; const r = rng(seed); const k = eOut(clamp(age / .25)), a = 1 - clamp((age - .5) / (life - .5));
  c.save(); c.globalCompositeOperation = 'lighter'; c.strokeStyle = `rgba(255,150,60,${a})`; c.shadowColor = '#ff5a00'; c.shadowBlur = 30; c.lineWidth = 9; c.lineJoin = 'round';
  for (let i = 0; i < 9; i++) { const an = Math.PI * (r() * 1.0) + (r() < .5 ? 0 : Math.PI) * 0; const dir = (r() - .5) * Math.PI * 1.9; let px = x, py = y; c.beginPath(); c.moveTo(px, py);
    const L0 = (240 + r() * 360) * k; for (let s = 0; s < 6; s++) { px += Math.cos(dir + (r() - .5) * .8) * L0 / 6; py += Math.sin(dir + (r() - .5) * .8) * L0 / 6 * .3; c.lineTo(px, py); } c.stroke(); }
  c.restore(); }
function rocks(c, x, y, age, seed, n = 12) { if (age < 0 || age > 1.2) return; const r = rng(seed); c.save();
  for (let i = 0; i < n; i++) { const a = -Math.PI / 2 + (r() - .5) * 2.6, v = 900 + r() * 1100, s = 14 + r() * 26; const px = x + Math.cos(a) * v * age, py = y + Math.sin(a) * v * age + 2400 * age * age;
    c.save(); c.translate(px, py); c.rotate(age * 8 * (r() - .5)); c.fillStyle = r() < .5 ? '#4a3a52' : '#2c2234'; c.strokeStyle = '#120a18'; c.lineWidth = 3; c.beginPath(); c.moveTo(-s, -s * .6); c.lineTo(s * .7, -s); c.lineTo(s, s * .5); c.lineTo(-s * .4, s); c.closePath(); c.fill(); c.stroke(); c.restore(); }
  c.restore(); }
function propCrop(c, sx, sy, sw, sh, x, y, h, o = {}) { const im = IMG.dprops; const w = h * sw / sh; c.save(); if (o.blur) c.filter = `blur(${o.blur}px)`; c.globalAlpha = o.alpha ?? 1; c.translate(x, y); if (o.flip) c.scale(-1, 1); if (o.rot) c.rotate(o.rot);
  c.drawImage(im, sx, sy, sw, sh, -w / 2, -h, w, h); c.restore(); }
const PROP = { teal: [0, 39, 296, 789], pillar: [300, 20, 290, 830], lantern: [591, 0, 296, 857], purple: [0, 966, 276, 640], brazier: [276, 906, 276, 730], stal: [552, 916, 335, 700] };
function hitstop(t, marks, hold = .06) { let off = 0; for (const m of marks) { if (t >= m && t < m + hold) return m - off; if (t >= m + hold) off += hold; } return t - off; }

// ---------- brand ----------
function brandBadge(c, x, y, s, o = {}) { const a = o.alpha ?? 1; if (a <= 0 || s <= 0) return; c.save(); c.translate(x, y); c.scale(s, s); c.rotate(o.rot || 0); c.globalAlpha = a;
  // plaque
  c.shadowColor = 'rgba(255,190,60,.7)'; c.shadowBlur = 40;
  const pw = 520, ph = 170; c.beginPath(); c.moveTo(-pw / 2 + 40, -ph / 2); c.lineTo(pw / 2 - 40, -ph / 2); c.lineTo(pw / 2, 0); c.lineTo(pw / 2 - 40, ph / 2); c.lineTo(-pw / 2 + 40, ph / 2); c.lineTo(-pw / 2, 0); c.closePath();
  const pg = c.createLinearGradient(0, -ph / 2, 0, ph / 2); pg.addColorStop(0, '#1b2b55'); pg.addColorStop(1, '#0a1126'); c.fillStyle = pg; c.fill(); c.shadowBlur = 0;
  const bg = c.createLinearGradient(0, -ph / 2, 0, ph / 2); bg.addColorStop(0, '#fff3b8'); bg.addColorStop(.5, '#e3a92a'); bg.addColorStop(1, '#8a5200'); c.strokeStyle = bg; c.lineWidth = 12; c.stroke();
  c.strokeStyle = 'rgba(255,230,150,.45)'; c.lineWidth = 3; c.save(); c.scale(.9, .8); c.stroke(); c.restore();
  // rivets
  c.fillStyle = '#ffd56a'; for (const px of [-pw / 2 + 22, pw / 2 - 22]) { c.beginPath(); c.arc(px, 0, 9, 0, 7); c.fill(); }
  c.restore();
  textFX(c, 'S$s', x, y - 22 * s, 112 * s, { font: 'RK', weight: 900, rot: o.rot, alpha: a, grad: ['#ffffff', '#ffe27a', '#e08a00'], stroke: 16 * s, strokeCol: '#2a1400', depth: 6 * s, depthCol: '#5a3000', shine: o.shine });
  textFX(c, 'I N T E R A C T I V E', x, y + 50 * s, 30 * s, { font: 'RC', weight: 700, rot: o.rot, alpha: a, grad: ['#fff4cf', '#e8b64c'], stroke: 0 });
}

// ======================= SCENES =======================
const VB = '01_sword_shield_veteran';
// S1 hook 0..2.0
function H1(T) {
  const IMP = .18, SLOW0 = .24, SLOW1 = .95;
  // time remap: hitstop then slow-mo
  let t; if (T < IMP) t = T; else if (T < SLOW0) t = IMP; else if (T < SLOW1) t = IMP + (T - SLOW0) * .3; else t = IMP + (SLOW1 - SLOW0) * .3 + (T - SLOW1);
  const SL = 1.5; // slash on spearman (T)
  const sh = shakeAt(T, [[IMP, 60, .5], [SL, 34, .35], [1.0, 10, .3]]);
  const zIn = eOut(prog(T, 0, IMP)); const slow = prog(T, SLOW0, SLOW1);
  const C = { x: lerp(560, 540, slow) + (T > 1.2 ? 60 * eIO(prog(T, 1.2, 1.9)) : 0), y: lerp(1180, 1120, slow), z: lerp(1.16, 1.32, zIn) - .18 * eIO(prog(T, SLOW0, 1.2)) + (T >= IMP && T < IMP + .1 ? .08 : 0) + .08 * eIO(prog(T, 1.3, 1.9)),
    r: lerp(-.05, .03, eIO(prog(T, SLOW0, 1.3))), sh };
  camL(ctx, C, .55, () => { cover(ctx, 'arena', 1.08, .5, .62); fillAll(ctx, 'rgb(255,140,40)', .12, 'overlay'); });
  camL(ctx, C, .75, () => { glowOrb(ctx, 150, 980, 260, '255,150,40', .5 + .1 * Math.sin(T * 20)); glowOrb(ctx, 930, 980, 260, '255,150,40', .5 + .1 * Math.sin(T * 17)); });
  camL(ctx, C, 1, () => {
    dust(ctx, 600, 1630, T - IMP, 11, 18, '240,215,170', 640, 1.0);
    // second attacker (spearman) after recovery
    if (T > 1.05) { const k = prog(T, 1.05, SL); const hit = T >= SL;
      if (!hit) plain(ctx, '02_roman_spearman', lerp(1250, 900, eOut(k)), 1640 - Math.abs(Math.sin(T * 22)) * 20, 760, { lean: .05, wob: .02, wph: T * 20 });
      else { const a = clamp((T - SL) / .6); plain(ctx, '02_roman_spearman', 900 + 700 * eOut(a), 1640 - 900 * Math.sin(a * 2.4) * .5, 760, { rot: a * 6, white: T < SL + .06 ? .9 : 0, lean: -.1, shadow: false, center: false }); }
    }
    // viking
    const ant = prog(t, 0, IMP); const bash = T >= IMP; const rec = prog(T, SLOW1, 1.25);
    const lean = !bash ? lerp(0, -.07, ant) : lerp(.16, 0, eOut(rec)) + (T > SL - .12 ? .12 * Math.max(0, 1 - Math.abs(T - SL) / .2) : 0);
    viking(ctx, 360 + (bash ? 50 * (1 - eOut(rec)) : -20 * ant), 1660, 860, { t: T, lean, sy: !bash ? 1 - .06 * ant : 1 + .03 * Math.sin(prog(T, 1.0, 1.3) * Math.PI), shield: bash ? 1 - eOut(rec) : -.4 * ant,
      shieldRot: T > 1.0 && T < 1.4 ? -.15 * Math.sin(prog(T, 1.0, 1.4) * Math.PI) : 0, plume: bash ? .6 * Math.exp(-(T - IMP) * 4) * Math.sin((T - IMP) * 30) : 0,
      glint: prog(T, 1.02, 1.3), rim: 'rgba(255,190,90,1)', rimA: .55 });
    // legionary: leaps in, gets bashed, flies past camera in slow-mo
    if (!bash) { const k = eOut(ant); legionary(ctx, lerp(1000, 720, k), 1660 - 160 * Math.sin(k * Math.PI * .8), 800, { t: T, lean: -.06, sword: lerp(.2, .9, k), rot: -.05 });
      speedLines(ctx, 640, 1200, .5, 3, T); }
    else { const a = clamp((t - IMP) / .45); const sc = lerp(1, 2.8, eIn(a)); const sq = 1 - .25 * Math.exp(-(t - IMP) * 30);
      if (a < 1) legionary(ctx, lerp(700, 2100, eIn(a)), lerp(1260, -300, eOut(a)), 800 * sc, { center: true, noShadow: true, rot: a * 2.2, sx: sq, sy: 2 - sq, wob: .1 * Math.exp(-(t - IMP) * 8), wph: t * 40, sword: -1.2 * a,
        white: T < SLOW0 ? .9 : 0, bend: -.08 });
      dizzy(ctx, lerp(700, 1500, eIn(a)), lerp(1000, -200, eOut(a)), T, (1 - a) * .9, 120 * sc);
    }
    slash(ctx, 640, 1240, 330, -2.4, .9, prog(T, SL - .1, SL + .25));
  });
  // FX in screen space
  ctx.save(); ctx.translate(sh.x, sh.y);
  ring(ctx, 640, 1200, T - IMP, 760, '255,245,210', 70, .45); ring(ctx, 640, 1200, T - IMP - .08, 1000, '255,200,120', 40, .5);
  sparks(ctx, 640, 1200, T - IMP, 7, 70, '#ffe27a', .55, 2600); sparks(ctx, 640, 1200, T - IMP, 8, 26, '#ffffff', .35, 3000); sparks(ctx, 640, 1200, T - IMP, 12, 24, '#a8692a', .6, 1600);
  glowOrb(ctx, 640, 1200, 640, '255,210,120', (T >= IMP ? 1 : 0) * (1 - prog(T, IMP, IMP + .45)));
  dmg(ctx, '9 999', 620, 900, T - IMP - .02, true);
  ring(ctx, 760, 1250, T - SL, 520, '255,240,200', 40, .3); sparks(ctx, 760, 1250, T - SL, 21, 40, '#ffe27a', .4, 2200); dmg(ctx, '4 210', 760, 1000, T - SL - .03);
  coins(ctx, 800, 1200, T - SL - .05, 31, 9, 1);
  ctx.restore();
  rise(ctx, T, 5, 26, 'rgba(255,170,70,1)', 4, 260); rise(ctx, T, 6, 7, 'rgba(255,170,70,1)', 16, 420, 8);
  speedLines(ctx, 640, 1200, .6 * (T >= IMP ? 1 : 0) * (1 - prog(T, IMP, .8)), 4, T, '255,255,255', 70);
  flash(ctx, T >= IMP ? .95 * (1 - prog(T, IMP, IMP + .07)) : 0);
  if (T >= IMP && T < .45) chroma(26 * (1 - prog(T, IMP, .45)));
  if (T >= 1.9) dirBlur(-260 * prog(T, 1.9, 2.0), 0, 6);
}

// S2 VS 2.0..3.5 (local 0..1.5)
function H2(t) {
  const sh = shakeAt(t, [[.1, 26, .3], [.2, 26, .3], [.5, 56, .5]]);
  const zIn = eIn(prog(t, 1.32, 1.5));
  const C = { x: 540, y: 960, z: 1.02 + .05 * t / 1.5 + zIn * 2.4, sh };
  const tx = lerp(-1150, 0, eOut(prog(t, 0, .12))), bx = lerp(1150, 0, eOut(prog(t, .04, .16)));
  { const gb = ctx.createLinearGradient(0, 0, 0, H); gb.addColorStop(0, '#0b2a55'); gb.addColorStop(.5, '#1a0b10'); gb.addColorStop(1, '#3a0603'); ctx.fillStyle = gb; ctx.fillRect(0, 0, W, H); }
  // bottom ROME
  ctx.save(); ctx.beginPath(); ctx.moveTo(0, 1040); ctx.lineTo(W, 880); ctx.lineTo(W, H); ctx.lineTo(0, H); ctx.clip(); ctx.translate(bx, 0);
  camL(ctx, C, .5, () => { cover(ctx, 'arena', 1.15, .5, .55, -t * 40); fillAll(ctx, 'rgb(255,40,20)', .35, 'overlay'); fillAll(ctx, 'rgb(90,0,0)', .25, 'multiply'); });
  camL(ctx, C, 1, () => {
    plain(ctx, '05_shield_spearman', 470, 1800, 640, { lean: .02 * Math.sin(t * 6), alpha: .96 });
    plain(ctx, '02_roman_spearman', 960, 1760, 700, { lean: .03 * Math.sin(t * 7 + 1), wob: .01, wph: t * 9 });
    legionary(ctx, 760, 1905, 800, { t, sword: .5 + .35 * Math.sin(t * 9), lean: -.02 + .03 * Math.sin(t * 9), rim: 'rgba(255,80,40,1)', rimA: .6 });
  });
  ctx.restore();
  // top VIKING
  ctx.save(); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(W, 0); ctx.lineTo(W, 880); ctx.lineTo(0, 1040); ctx.clip(); ctx.translate(tx, 0);
  camL(ctx, C, .5, () => { cover(ctx, 'harbor', 1.02, .5, .3, t * 40); fillAll(ctx, 'rgb(40,140,255)', .18, 'overlay'); });
  camL(ctx, C, 1, () => { viking(ctx, 330, 1220, 1020, { t: t + 3, shieldRot: -.1 + .06 * Math.sin(t * 5), shield: .2 + .15 * Math.sin(t * 5), rim: 'rgba(120,200,255,1)', rimA: .7, glint: prog(t, .55, .85) }); });
  fall(ctx, t, 3, 50, '#ffffff', 4, 160);
  ctx.restore();
  // texts and seam
  camL(ctx, C, 1, () => {
    const v0 = prog(t, .1, .2), r0 = prog(t, .2, .3);
    if (v0 > 0) textFX(ctx, TX.viking, 560, 220, RU ? 165 : 210, { font: HEAD, weight: HW, scale: lerp(2.6, 1, eOut(v0)), grad: ['#ffffff', '#a9e2ff', '#2f7fe0'], stroke: 28, strokeCol: '#071d40', depth: 12, depthCol: '#061633', glow: 'rgba(90,190,255,.8)', rot: -.06 });
    if (r0 > 0) textFX(ctx, TX.rome, 540, 1745, RU ? 250 : 230, { font: HEAD, weight: HW, scale: lerp(2.6, 1, eOut(r0)), grad: ['#fff1c4', '#ff7a2a', '#a01200'], stroke: 30, depth: 12, depthCol: '#3d0500', glow: 'rgba(255,60,0,.8)', rot: -.06 });
    if (t > .16) lightning(ctx, -20, 1043, 1100, 877, t, 9, 10);
    const vk = prog(t, .5, .6);
    if (vk > 0) { ctx.save(); ctx.translate(540, 960); ctx.rotate(lerp(-.6, -.1, eOut(vk)) + Math.sin(t * 3) * .03); const s = lerp(4, 1, eOut(vk)) * (1 + Math.sin(t * 9) * .03); ctx.scale(s, s);
      ctx.fillStyle = '#1a0b00'; ctx.beginPath(); for (let i = 0; i < 24; i++) { const r = i % 2 ? 150 : 205; const a = i * Math.PI / 12; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r * .8); } ctx.fill();
      const g = ctx.createRadialGradient(0, 0, 10, 0, 0, 190); g.addColorStop(0, '#ffe68a'); g.addColorStop(1, '#d86a00');
      ctx.fillStyle = g; ctx.beginPath(); for (let i = 0; i < 24; i++) { const r = i % 2 ? 132 : 180; const a = i * Math.PI / 12; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r * .8); } ctx.fill(); ctx.restore();
      textFX(ctx, 'VS', 540, 966, 190, { scale: lerp(4, 1, eOut(vk)), rot: -.1, grad: ['#ffffff', '#fff1a8', '#ffb000'], stroke: 26, strokeCol: '#3b1300', depth: 10, depthCol: '#4a1800', shine: prog(t, .8, 1.2) }); }
  });
  rise(ctx, t + 3, 21, 40, 'rgba(255,160,60,1)', 4, 240); rise(ctx, t, 22, 6, 'rgba(255,160,60,1)', 18, 380, 9);
  ring(ctx, 540, 960, t - .5, 900, '255,230,160', 70, .45); sparks(ctx, 540, 960, t - .5, 31, 70, '#ffd34a', .5, 2800);
  flash(ctx, .85 * (1 - prog(t, .5, .6)) * (t >= .5 ? 1 : 0)); flash(ctx, .5 * (1 - prog(t, 0, .08)));
  if (t >= .5 && t < .7) chroma(18 * (1 - prog(t, .5, .7)));
  if (t < .1) dirBlur(260 * (1 - prog(t, 0, .1)), 0, 6);
  flash(ctx, zIn);
}

// S3 montage 3.5..6.5 — three 1 s shots; impact at local .5
function shot(t, o) {
  const IMP = .5; const tt = hitstop(t, [IMP], .07);
  const sh = shakeAt(t, [[IMP, o.big ? 60 : 38, .4], ...(o.extraShake || [])]);
  const C = { x: 560 + (o.pan || 0) * t, y: 1080, z: 1.08 + t * .05 + (t >= IMP && t < IMP + .12 ? .07 : 0), r: (o.dutch || 0), sh };
  camL(ctx, C, .55, () => o.bg(t));
  if (o.mid) camL(ctx, C, .8, () => o.mid(t));
  camL(ctx, C, 1, () => {
    if (o.extraBack) o.extraBack(t, tt);
    const ex0 = o.ex ?? 790, eh = o.eh ?? 700;
    if (tt < IMP) { const ex = o.charge ? lerp(1250, ex0, eOut(tt / IMP)) : ex0; o.drawEnemy(ex, 1640 - (o.charge ? Math.abs(Math.sin(tt * 24)) * 18 : 0), eh, tt, false, 0); }
    else { const a = clamp((tt - IMP) / .7); o.drawEnemy(ex0 + 900 * eOut(a), 1640 - 760 * Math.sin(a * Math.PI * .8), eh, tt, true, a, t < IMP + .07); }
    const vIn = prog(tt, .14, IMP); const vx = lerp(-520, 330, eOut(vIn)); const rec = prog(tt, IMP, 1);
    if (vIn > 0 && vIn < 1) for (let i = 4; i > 0; i--) { ctx.save(); ctx.globalAlpha = .16 * (1 - i / 5); viking(ctx, vx - 3600 * i * .018, 1660, 700, { t, lean: .16 }); ctx.restore(); }
    if (vIn > 0) viking(ctx, vx + 60 * eOut(rec), 1660, 700, { t, lean: tt < IMP ? .16 : lerp(.2, .02, eOut(rec)), shield: tt >= IMP ? .8 * (1 - eOut(rec)) : 0, plume: tt >= IMP ? .5 * Math.exp(-(tt - IMP) * 5) * Math.sin(tt * 40) : 0, rim: o.rim, rimA: .6 });
    if (o.extraFront) o.extraFront(t, tt);
    dust(ctx, 600, 1640, t - IMP, 40 + o.seed, 12, '235,215,185', 480, .8);
    slash(ctx, 600, 1300, 300, -2.2, .7, prog(t, IMP - .1, IMP + .2));
  });
  if (o.fg) camL(ctx, C, 1.4, () => o.fg(t));
  ctx.save(); ctx.translate(sh.x, sh.y); const hx = 660, hy = 1300;
  ring(ctx, hx, hy, t - IMP, o.big ? 720 : 520, o.ringCol ?? '255,245,210', 54, .38); sparks(ctx, hx, hy, t - IMP, o.seed, o.big ? 70 : 46, o.sparkCol ?? '#ffe27a', .45, 2200, 0, 2.2);
  glowOrb(ctx, hx, hy, 480, '255,215,130', .85 * (1 - prog(t, IMP, IMP + .3)) * (t >= IMP ? 1 : 0));
  coins(ctx, hx + 80, hy - 40, t - IMP - .05, o.seed + 5, o.big ? 14 : 8, 1); dmg(ctx, o.num, 700, 1030, t - IMP - .03, o.big);
  if (o.fx) o.fx(t);
  ctx.restore();
  flash(ctx, (o.big ? .85 : .6) * (1 - prog(t, IMP, IMP + .08)) * (t >= IMP ? 1 : 0));
  if (o.big && t >= IMP && t < IMP + .2) chroma(18 * (1 - prog(t, IMP, IMP + .2)));
  const wp = 1 - prog(t, 0, .1); if (wp > 0) dirBlur(300 * wp, 0, 6);
}
function H3(t) {
  const s = Math.min(2, Math.floor(t)), lt = t - s;
  if (s === 0) shot(lt, { seed: 101, num: '1 284', pan: -40, dutch: -.02, rim: 'rgba(150,210,255,1)',
    bg: tt => { cover(ctx, 'harbor', 1.08, .5, .8, -tt * 30); fillAll(ctx, 'rgb(60,150,255)', .15, 'overlay'); },
    drawEnemy: (x, y, h, tt, hit, a, wh) => !hit ? legionary(ctx, x, y, 720, { t: tt, sword: tt < .3 ? lerp(.2, 1.0, eOut(tt / .3)) : lerp(1.0, -.6, eIn(prog(tt, .3, .48))), lean: tt < .3 ? -.05 : .08 })
      : legionary(ctx, x, y - 360, 720, { center: true, noShadow: true, rot: a * 6, white: wh ? .9 : 0, sword: -2 * a, bend: -.15 * Math.exp(-a * 5), sx: 1 - .2 * Math.exp(-a * 12), sy: 1 + .15 * Math.exp(-a * 12) }),
    fg: tt => { fall(ctx, tt + 4, 33, 14, 'rgba(255,255,255,.9)', 9, 380, 5, -1); },
    fx: tt => fall(ctx, tt, 34, 70, '#ffffff', 3, 200) });
  if (s === 1) { // goose bonk gag, then viking finishes
    const GB = .28;
    shot(lt, { seed: 202, num: '2 940', pan: 40, dutch: .02, rim: 'rgba(120,230,255,1)', extraShake: [[GB, 26, .3]],
      bg: tt => { coverCrop(ctx, 'chambers', 0, 591, 1.0, .62, .5, -tt * 50); fillAll(ctx, 'rgb(80,160,255)', .1, 'overlay'); },
      mid: tt => { rise(ctx, tt, 44, 30, 'rgba(120,255,230,1)', 4, 120); },
      drawEnemy: (x, y, h, tt, hit, a, wh) => { const st = tt > GB && !hit; const wob = st ? Math.sin(tt * 40) * .05 * Math.exp(-(tt - GB) * 4) : 0;
        if (!hit) { plain(ctx, '05_shield_spearman', x, y, 720, { lean: st ? -.08 + wob : 0, sx: st ? 1 + .06 * Math.exp(-(tt - GB) * 10) : 1, sy: st ? 1 - .06 * Math.exp(-(tt - GB) * 10) : 1 }); dizzy(ctx, x - 40, y - 690, tt, st ? 1 : 0, 110); }
        else plain(ctx, '05_shield_spearman', x, y - 360, 720, { center: true, rot: a * 6, white: wh ? .9 : 0, shadow: false }); },
      extraFront: (t2, tt) => { // goose dive → bonk → tumble away
        let gx, gy, rot, sx = 1, sy = 1;
        if (tt < GB) { const k = eIn(tt / GB); gx = lerp(-200, 690, k); gy = lerp(300, 1180, k); rot = .9; }
        else { const k = clamp((tt - GB) / .7); gx = 690 - 520 * k; gy = 1180 - 900 * Math.sin(k * 2.2) * .8 + 400 * k * k; rot = .9 - k * 9; const q = Math.exp(-(tt - GB) * 14); sx = 1 - .35 * q; sy = 1 + .25 * q; }
        goose(ctx, gx, gy, 400, { t: t2, rot, sx, sy, flap: tt < GB ? -.5 : Math.sin(tt * 40) * .9 });
        if (tt > GB) dizzy(ctx, gx, gy - 220, t2, 1 - prog(tt, .6, 1), 90);
      },
      fx: tt => { feathers(ctx, 690, 1180, tt - GB, 7, 16); ring(ctx, 690, 1180, tt - GB, 300, '255,255,255', 30, .25); bubble(ctx, TX.bonk, 540, 860, tt - GB - .02, .8); } });
  }
  if (s === 2) shot(lt, { seed: 303, num: '7 777', ex: 800, eh: 620, charge: true, big: true, sparkCol: '#ffb347', ringCol: '255,190,120', pan: 50, rim: 'rgba(255,170,80,1)',
    bg: tt => { cover(ctx, 'arena', 1.2, .5, .7, -tt * 60); fillAll(ctx, 'rgb(255,120,30)', .25, 'overlay'); },
    drawEnemy: (x, y, h, tt, hit, a, wh) => !hit ? plain(ctx, '08_armored_boar', x, y, 620, { lean: .06, wob: .02, wph: tt * 30, sy: 1 + Math.sin(tt * 24) * .03 })
      : plain(ctx, '08_armored_boar', x, y - 310, 620, { center: true, rot: a * 7, white: wh ? .9 : 0, shadow: false }),
    extraBack: (t2, tt) => { const k = prog(tt, 0, .9); plain(ctx, 'brown_white_dog', lerp(-380, 170, eOut(k)), 1750 - Math.abs(Math.sin(t2 * 22)) * 40, 320, { rot: Math.sin(t2 * 22) * .06, lean: .04, flip: false }); },
    fg: tt => rise(ctx, tt, 55, 10, 'rgba(255,160,60,1)', 14, 420, 7), fx: tt => rise(ctx, tt, 56, 30, 'rgba(255,170,70,1)', 4, 260) });
}

// S4 boss 6.5..9.5 (local 0..3)
function chambersBg2(k) { const im = IMG.chambers; const s = lerp(1080 / 887, 2.1, eIO(k)); const top = lerp(0, 1774 - 1240 / 2.1, eIO(k)); const w = im.width * s;
  ctx.drawImage(im, W / 2 - w / 2, -top * s, w, im.height * s); }
function H4(t) {
  const LAND = .5, A1 = 1.5, GB = 2.0, KO = 2.5;
  const tt = hitstop(t, [LAND, A1, GB, KO], .06);
  const sh = shakeAt(t, [[.05, 8, .45], [LAND, 80, .8], [.6, 30, .4], [A1, 30, .3], [GB, 26, .3], [KO, 90, .7]]);
  const roar = prog(t, .6, 1.05), rs = Math.sin(roar * Math.PI);
  const C = { x: 580, y: lerp(980, 820, rs), z: 1 + .16 * rs + .05 * prog(t, 1.05, 3) + (t >= KO && t < KO + .12 ? .08 : 0), sh, r: .02 * Math.sin(t * 1.3) };
  const desc = prog(t, 0, .45);
  camL(ctx, C, .5, () => { chambersBg2(desc); });
  // floor + light
  camL(ctx, C, .8, () => { const fa = clamp((desc - .5) * 2);
    const g = ctx.createLinearGradient(0, 1000, 0, 1420); g.addColorStop(0, 'rgba(18,8,26,0)'); g.addColorStop(1, `rgba(18,8,26,${fa})`); ctx.fillStyle = g; ctx.fillRect(-200, 950, W + 400, 1200);
    ctx.save(); ctx.globalAlpha = fa; ctx.fillStyle = '#12081a'; ctx.fillRect(-200, 1419, W + 400, 800);
    // rune circle under boss
    ctx.translate(640, 1700); ctx.scale(1, .28); ctx.globalCompositeOperation = 'lighter'; const pulse = .5 + .5 * Math.sin(t * 6);
    for (const [r, a] of [[520, .5], [430, .35]]) { ctx.strokeStyle = `rgba(190,90,255,${a * (.6 + .4 * pulse)})`; ctx.lineWidth = 14; ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.stroke(); }
    ctx.rotate(t * .5); for (let i = 0; i < 12; i++) { ctx.rotate(Math.PI / 6); ctx.fillStyle = `rgba(220,140,255,${.5 * pulse + .2})`; ctx.fillRect(455, -10, 50, 20); }
    ctx.restore();
    glowOrb(ctx, 640, 1660, 700, '150,60,230', .35 * fa);
    // torches behind
    propCrop(ctx, ...PROP.brazier, 120, 1500, 460, { alpha: fa }); propCrop(ctx, ...PROP.brazier, 980, 1480, 440, { alpha: fa, flip: true });
    glowOrb(ctx, 120, 1080, 220, '90,255,140', .6 * fa); glowOrb(ctx, 980, 1070, 220, '90,255,140', .6 * fa);
  });
  // falling dust during descent
  fall(ctx, t, 61, 40, 'rgba(200,170,230,.8)', 3, 500);
  camL(ctx, C, 1, () => {
    rays(ctx, 640, 1150, .9 * prog(t, KO, KO + .1), t);
    // boss
    const drop = prog(t, .2, LAND), ko = prog(tt, KO, 3.0);
    const hitW = [A1, GB, KO].some(h => t >= h && t < h + .06);
    const dazed = t >= GB && t < KO;
    if (t >= .2) {
      const y = t < LAND ? lerp(-300, 1690, eIn(drop)) : 1690;
      const q = t >= LAND ? Math.exp(-(t - LAND) * 9) : 0;
      const flinch = (t >= A1 ? .12 * Math.exp(-(t - A1) * 8) : 0) + (dazed ? .05 * Math.sin(t * 9) : 0);
      if (ko === 0) shadow(ctx, 660, 1690, 420, .6);
      plain(ctx, 'minotaur_echo', 660 + 520 * eOut(ko), y - 900 * eOut(ko) * Math.sin(ko * 2.2), 1100 * (1 + .06 * rs) * (1 - .3 * ko), {
        shadow: false, sx: 1 + .18 * q, sy: 1 - .2 * q + .05 * rs, lean: -flinch - .05 * rs, wob: dazed ? .04 : .01, wph: t * 8, rot: ko * 2.4, white: hitW ? .85 : 0,
        dark: t < LAND ? 1 - prog(t, .38, LAND) : 0, glowCol: 'rgba(255,40,60,1)', glowA: t < LAND ? .9 : .5, glowBlur: 26 });
      if (t < LAND) { glowOrb(ctx, 610, y - 900, 60, '255,40,40', 1); glowOrb(ctx, 700, y - 905, 60, '255,40,40', 1); }
      dizzy(ctx, 650, 640, t, dazed ? 1 : 0, 150);
    }
    // team arrives
    const ta = prog(t, 1.05, 1.3);
    if (ta > 0) {
      const lunge = [A1, KO].map(h => Math.max(0, 1 - Math.abs(t - h) / .15)).reduce((a, b) => Math.max(a, b));
      plain(ctx, 'brown_white_dog', lerp(-300, 160, eOut(ta)), 1800, 300, { rot: Math.sin(t * 18) * .05, lean: .03 * Math.sin(t * 9) });
      viking(ctx, lerp(-500, 330, eOut(ta)) + 150 * lunge, lerp(2300, 1760, eOut(ta)), 740, { t, lean: .04 + lunge * .2, shield: lunge * .8, rim: 'rgba(200,120,255,1)', rimA: .7, glint: prog(t, 1.32, 1.5) });
      // goose: hovers, then dive-bombs the boss's head at GB, bounces
      let gx = lerp(-300, 240, eOut(ta)), gy = 880 + Math.sin(t * 6) * 22, rot = .1, sx = 1, sy = 1;
      if (t > GB - .22 && t < GB) { const k = eIn(prog(t, GB - .22, GB)); gx = lerp(240, 600, k); gy = lerp(880, 640, k); rot = .9; }
      else if (t >= GB) { const k = clamp((t - GB) / .5); gx = lerp(600, 230, eOut(k)); gy = lerp(640, 800, eOut(k)) - 180 * Math.sin(k * Math.PI); rot = .9 - 7 * eOut(k); const q = Math.exp(-(t - GB) * 14); sx = 1 - .35 * q; sy = 1 + .25 * q; }
      goose(ctx, gx, gy, 360, { t, rot, sx, sy, flap: t > GB - .22 && t < GB ? -.6 : undefined });
    }
    slash(ctx, 640, 1250, 360, -2.4, .8, prog(t, A1 - .08, A1 + .22));
    slash(ctx, 640, 1200, 470, -2.7, 1.2, prog(t, KO - .08, KO + .25), '255,215,120', 100);
  });
  camL(ctx, C, 1.5, () => { propCrop(ctx, ...PROP.purple, 60, 2050, 620, { blur: 6, alpha: clamp((desc - .4) * 3) }); propCrop(ctx, ...PROP.teal, 1060, 2080, 700, { blur: 7, flip: true, alpha: clamp((desc - .4) * 3) }); });
  ctx.save(); ctx.translate(sh.x, sh.y);
  ring(ctx, 660, 1680, t - LAND, 1000, '230,170,255', 90, .55); ring(ctx, 660, 1680, t - LAND - .1, 1200, '255,120,200', 50, .6);
  cracks(ctx, 660, 1690, t - LAND, 81); rocks(ctx, 660, 1660, t - LAND, 82, 16); dust(ctx, 660, 1690, t - LAND, 77, 22, '170,120,220', 780, 1.0);
  for (const d of [0, .15, .3]) ring(ctx, 660, 820, t - .62 - d, 1100, '255,90,90', 36, .5);
  ring(ctx, 640, 1150, t - A1, 420, '255,240,200', 40, .3); sparks(ctx, 640, 1150, t - A1, 501, 44, '#ffe27a', .4, 2000); dmg(ctx, '12 480', 690, 920, t - A1 - .03);
  feathers(ctx, 620, 640, t - GB, 9, 20); ring(ctx, 620, 640, t - GB, 280, '255,255,255', 30, .25); bubble(ctx, TX.honk, 420, 440, t - GB - .02, .85);
  ring(ctx, 640, 1150, t - KO, 1150, '255,225,150', 90, .55); sparks(ctx, 640, 1150, t - KO, 909, 90, '#ffd34a', .6, 2800);
  coins(ctx, 640, 1200, t - KO - .08, 919, 18, 1.4, ['coin', 'coin', 'crown', 'coin', 'weapon', 'chest']); dmg(ctx, '33 333', 600, 820, t - KO - .03, true);
  ctx.restore();
  rise(ctx, t, 63, 30, 'rgba(210,140,255,1)', 4, 140);
  // boss nameplate + HP
  const np = prog(t, .75, .95), npOut = prog(t, 1.4, 1.6);
  if (np > 0 && npOut < 1) { const x = lerp(-600, 540, eOut(np)) + 1200 * eIn(npOut); ctx.save(); ctx.translate(x, 330); ctx.rotate(-.04);
    ctx.fillStyle = 'rgba(20,4,8,.85)'; ctx.strokeStyle = '#e3b552'; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(-430, -60); ctx.lineTo(430, -60); ctx.lineTo(470, 0); ctx.lineTo(430, 60); ctx.lineTo(-430, 60); ctx.lineTo(-470, 0); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
    textFX(ctx, TX.boss, x, 334, RU ? 70 : 64, { font: HEAD, weight: HW, rot: -.04, grad: ['#fff1c4', '#ff8a3a', '#c01a00'], stroke: 10, strokeCol: '#2a0500' }); }
  hpBar(t < A1 ? 1 : t < GB ? .62 : t < KO ? .3 : 0, t < A1 + .25 ? 1 : t < GB + .25 ? .62 : t < KO + .25 ? .3 : 0, prog(t, .7, .9));
  speedLines(ctx, 640, 820, .8 * rs, 44, t, '255,80,80', 80);
  fillAll(ctx, 'rgb(255,0,0)', .22 * rs, 'overlay');
  flash(ctx, .85 * (1 - prog(t, LAND, LAND + .1)) * (t >= LAND ? 1 : 0), '#f4d8ff');
  flash(ctx, .95 * (1 - prog(t, KO, KO + .14)) * (t >= KO ? 1 : 0));
  if (t >= LAND && t < LAND + .25) chroma(30 * (1 - prog(t, LAND, LAND + .25)));
  if (rs > .3) zoomBlur(640, 820, .03 * rs);
  if (t < .45) dirBlur(0, -120 * Math.sin(desc * Math.PI), 5);
  flash(ctx, .4 * (1 - prog(t, 0, .1)));
}

// S5 9.5..12.0 (local 0..2.5): boss rush + dragon gift
const RUSH = [
  { n: 'fire_abyss_lord', bg: () => { cover(ctx, 'arena', 1.3, .5, .4); fillAll(ctx, 'rgb(255,60,0)', .55, 'overlay'); fillAll(ctx, 'rgb(60,0,0)', .45, 'multiply'); }, glow: '255,110,30', p: (t) => rise(ctx, t, 71, 50, 'rgba(255,140,40,1)', 6, 600) },
  { n: 'spider_queen', bg: () => { coverCrop(ctx, 'chambers', 591, 591, 1.0, .5, .5); fillAll(ctx, 'rgb(200,60,255)', .4, 'overlay'); }, glow: '230,120,255', p: (t) => rise(ctx, t, 72, 40, 'rgba(230,140,255,1)', 5, 300) },
  { n: 'fungal_king', bg: () => { coverCrop(ctx, 'chambers', 1183, 591, 1.0, .5, .5); fillAll(ctx, 'rgb(255,60,180)', .35, 'overlay'); }, glow: '255,120,200', p: (t) => rise(ctx, t, 73, 60, 'rgba(255,170,230,1)', 5, 200) },
  { n: 'capybara_bruiser', bg: () => { cover(ctx, 'arena', 1.25, .5, .75); fillAll(ctx, 'rgb(255,170,40)', .35, 'overlay'); }, glow: '255,200,90', p: (t) => rise(ctx, t, 74, 40, 'rgba(255,210,120,1)', 5, 400) },
];
function H5(t) {
  if (t < 1) {
    const i = Math.min(3, Math.floor(t / .25)), lt = t - i * .25, R = RUSH[i];
    const sh = shakeAt(lt, [[.04, 40, .2]]);
    const C = { x: 540, y: 960, z: 1.15 - .12 * eOut(clamp(lt / .25)), sh, r: (i % 2 ? .03 : -.03) };
    camL(ctx, C, .5, R.bg); vignette(ctx, .55);
    rays(ctx, 540, 980, .55, t * 2 + i, R.glow, 18);
    camL(ctx, C, 1, () => { const reveal = prog(lt, .02, .06);
      plain(ctx, R.n, 540, 1000, 1150, { center: true, shadow: false, flip: i % 2 === 1, lean: .04 * Math.sin(lt * 20), sy: 1 + .04 * Math.sin(lt * 30), dark: 1 - reveal, glowCol: `rgba(${R.glow},1)`, glowA: .9, glowBlur: 30, white: lt > .04 && lt < .07 ? .6 : 0 }); });
    R.p(t);
    if (i === 0) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; for (let k = 0; k < 26; k++) { const a = (lt * 8 + k * .37) % 1; glowOrb(ctx, 260 - a * 500 + Math.sin(k) * 40, 860 + Math.sin(k * 3) * 60 * a, 70 + a * 140, '255,150,40', .6 * (1 - a)); } ctx.restore(); }
    if (i === 1) { ctx.save(); ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 3; for (let k = 0; k < 10; k++) { ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(k * .17) * 1600, Math.sin(k * .17) * 1600); ctx.stroke(); }
      for (let r0 = 200; r0 < 1400; r0 += 220) { ctx.beginPath(); for (let k = 0; k < 10; k++) ctx.lineTo(Math.cos(k * .17) * r0, Math.sin(k * .17) * r0); ctx.stroke(); } ctx.restore(); }
    lightning(ctx, i % 2 ? 900 : 160, -20, i % 2 ? 700 : 380, 700, lt * 3 + i, 90 + i, 9);
    flash(ctx, .7 * (1 - prog(lt, .04, .1)) * (lt >= .04 ? 1 : 0));
    if (lt < .06) dirBlur((i % 2 ? -1 : 1) * 260, 0, 5);
    return;
  }
  const lt = t - 1;
  const sky = ctx.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, '#06286e'); sky.addColorStop(.41, '#0078fc'); sky.addColorStop(1, '#0078fc'); ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
  glowOrb(ctx, 820, 420, 650, '255,250,220', .85);
  const im = IMG.mountains; const s = 1.65; const my = H - im.height * s + 60; ctx.drawImage(im, -380 - lt * 90, my, im.width * s, im.height * s);
  { const gm = ctx.createLinearGradient(0, my - 80, 0, my + 160); gm.addColorStop(0, 'rgba(0,120,252,0)'); gm.addColorStop(.35, 'rgba(0,120,252,1)'); gm.addColorStop(1, 'rgba(0,120,252,0)'); ctx.fillStyle = gm; ctx.fillRect(0, my - 80, W, 240); }
  // far clouds (slow) / near clouds (fast, blurred) for depth
  const cloud = (x, y, r, a, b) => { ctx.save(); if (b) ctx.filter = `blur(${b}px)`; ctx.fillStyle = `rgba(255,255,255,${a})`; for (let k = 0; k < 5; k++) { ctx.beginPath(); ctx.arc(x + k * r * .6, y + Math.sin(k * 2) * r * .2, r * (.7 + .3 * Math.sin(k * 1.7)), 0, 7); ctx.fill(); } ctx.restore(); };
  cloud(900 - lt * 120, 1000, 70, .5, 2); cloud(100 - lt * 160, 760, 60, .45, 2);
  const B = .5; const k = prog(lt, 0, 1.2); const fr = 'fly' + (1 + Math.floor(lt * 14) % 5);
  const dx = lerp(-520, 1600, k), dy = 860 - Math.sin(k * Math.PI) * 180;
  // gift drop
  if (lt > .3 && lt < B) { const gk = prog(lt, .3, B); spr(ctx, 'chest', lerp(lerp(-520, 1600, .3 / 1.2) + 40, 540, gk), lerp(900, 1000, eIn(gk)), 150, { center: true, rot: gk * 4 }); }
  ring(ctx, 540, 1000, lt - B, 800, '255,245,200', 60, .45);
  rays(ctx, 540, 1000, .8 * prog(lt, B, B + .1) * (1 - prog(lt, 1.2, 1.5)), lt, '255,235,150', 16);
  if (lt >= B) { const r = rng(55); const items = ['chest', 'coin', 'crown', 'coin', 'weapon', 'coin', 'coin', 'crown', 'coin', 'chest', 'coin', 'weapon'];
    items.forEach((it, i) => { const a = i / items.length * Math.PI * 2 + r() * .3; const age = lt - B; const d = 900 * eOut(clamp(age / .6)) * (.4 + r() * .6); const sc = lerp(.3, 1.0 + r() * .6, eOut(clamp(age / .55)));
      spr(ctx, it, 540 + Math.cos(a) * d, 1000 + Math.sin(a) * d * 1.2 + 300 * Math.max(0, age - .6) ** 2, 150 * sc, { center: true, rot: Math.sin(age * 6 + i) * .3, glow: 'rgba(255,220,120,.9)', glowBlur: 30 }); }); }
  sparks(ctx, 540, 1000, lt - B, 66, 60, '#fff2a8', .6, 2400);
  for (let i = 1; i < 9; i++) star(ctx, dx - 140 - i * 60, dy + 60 + Math.sin(i * 1.7 + lt * 8) * 30, 28 - i * 2.5, .9 - i * .1);
  spr(ctx, fr, dx, dy, 620, { center: true, rot: -.06 });
  cloud(1300 - lt * 900, 1500, 170, .8, 14); cloud(-200 + lt * 0, 400 + 0, 0, 0, 0);
  flash(ctx, .7 * (1 - prog(lt, B, B + .1)) * (lt >= B ? 1 : 0)); flash(ctx, .6 * (1 - prog(lt, 0, .1)));
  if (lt > 1.38) zoomBlur(540, 900, .25 * eIn(prog(lt, 1.38, 1.5)));
}

// S6 end card 12.0..14.8 (local 0..2.8)
function H6(t) {
  const sh = shakeAt(t, [[0, 30, .35], [.1, 24, .3], [.2, 30, .35], [.35, 20, .3]]);
  const C = { x: 540, y: 960, z: 1.04 + t * .012, sh };
  camL(ctx, C, .5, () => { cover(ctx, 'harbor', 1.0, .5, .25, t * 20); });
  const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, 'rgba(5,10,30,.6)'); g.addColorStop(.38, 'rgba(5,10,30,.1)'); g.addColorStop(.6, 'rgba(5,10,30,.3)'); g.addColorStop(1, 'rgba(5,8,20,.92)'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  fall(ctx, t, 88, 40, 'rgba(255,255,255,.8)', 3, 120);
  glowOrb(ctx, 540, 590, 640, '255,190,80', .35);
  camL(ctx, C, 1, () => {
    const ci = eOut(prog(t, .05, .35)), b = Math.sin(t * 4) * 6;
    legionary(ctx, lerp(1400, 830, ci), 1390 - b * .5, 480, { t, sword: .5 + .3 * Math.sin(t * 8), lean: -.02 + .02 * Math.sin(t * 8), rim: 'rgba(255,120,60,1)', rimA: .5 });
    plain(ctx, 'brown_white_dog', lerp(-300, 175, ci), 1405 + b, 220, { lean: .03 * Math.sin(t * 9) });
    viking(ctx, lerp(-500, 350, ci), 1395 - b * .5, 540, { t, shieldRot: -.08, shield: .2 + .1 * Math.sin(t * 5), rim: 'rgba(120,200,255,1)', rimA: .6, glint: prog(t, 1.1, 1.4) });
    // goose: flies in, lands between them, honks
    const gin = prog(t, .7, 1.0); if (gin > 0) { const land = t > 1.0; const gx = lerp(1250, 590, eOut(gin)), gy = land ? 1265 - Math.abs(Math.sin((t - 1.0) * 8)) * 18 * Math.exp(-(t - 1) * 3) : lerp(700, 1265, eOut(gin));
      goose(ctx, gx, gy, 260, { t, flip: true, rot: land ? 0 : -.2, flap: land ? Math.sin(t * 30) * .3 * (t > 1.1 && t < 1.5 ? 1 : 0) + .1 : undefined, sy: land && t < 1.1 ? 1 - .15 * Math.exp(-(t - 1) * 20) : 1 }); }
  });
  bubble(ctx, TX.honk, 600, 1010, t - 1.15, .5);
  // logo
  ctx.save(); ctx.translate(sh.x, sh.y);
  const a1 = prog(t, 0, .1), a2 = prog(t, .1, .2), a3 = prog(t, .2, .3), shine = prog(t, .9, 1.4);
  if (a1 > 0) textFX(ctx, 'VIKING', 540, 420, 220, { scale: lerp(3, 1, eOut(a1)), rot: -.05, grad: ['#ffffff', '#b5e6ff', '#2f7fe0'], stroke: 30, strokeCol: '#071d40', depth: 14, depthCol: '#061633', glow: 'rgba(90,190,255,.7)', shine });
  if (a3 > 0) textFX(ctx, 'VS', 540, 582, 130, { scale: lerp(3, 1, eOut(a3)) * (1 + Math.sin(t * 6) * .03), rot: lerp(3, -.05, eOut(a3)), grad: ['#ffffff', '#fff1a8', '#ffb000'], stroke: 20, depth: 8, shine });
  if (a2 > 0) textFX(ctx, 'ROME', 540, 745, 230, { scale: lerp(3, 1, eOut(a2)), rot: -.05, grad: ['#fff1c4', '#ff7a2a', '#a01200'], stroke: 30, depth: 14, depthCol: '#3d0500', glow: 'rgba(255,70,0,.6)', shine });
  if (RU && a2 > 0) { ctx.save(); ctx.globalAlpha = prog(t, .3, .5) * .8; ctx.fillStyle = '#1a0700'; ctx.beginPath(); ctx.roundRect(170, 838, 740, 74, 37); ctx.fill(); ctx.restore();
    textFX(ctx, TX.sub, 540, 875, 52, { font: 'RK', weight: 900, alpha: prog(t, .3, .5), grad: ['#ffffff', '#ffe7b0'], stroke: 10, strokeCol: 'rgba(30,8,0,.85)', spacing: 2 }); }
  // brand badge stamps in
  const bb = prog(t, .3, .42); brandBadge(ctx, 540, 190, bb > 0 ? lerp(2.2, .82, eOut(bb)) : 0, { rot: lerp(-.2, 0, eOut(bb)), shine: prog(t, 1.4, 1.9) });
  ring(ctx, 540, 190, t - .42, 420, '255,220,140', 30, .3);
  ctx.restore();
  // CTA
  const c1 = prog(t, .45, .6), c2 = prog(t, .55, .75);
  if (c1 > 0) textFX(ctx, TX.play, 540, 1490, RU ? 60 : 64, { font: 'RC', weight: 700, alpha: c1, grad: ['#ffffff', '#e6f2ff'], stroke: 10, strokeCol: 'rgba(0,0,0,.75)', spacing: 3 });
  if (c2 > 0) { const s = eBack(c2) * (1 + .035 * Math.sin((t - .75) * 8));
    ctx.save(); ctx.translate(540, 1625); ctx.scale(s, s); ctx.shadowColor = 'rgba(40,160,255,.9)'; ctx.shadowBlur = 50;
    const bg = ctx.createLinearGradient(0, -70, 0, 70); bg.addColorStop(0, '#5cc4ff'); bg.addColorStop(1, '#1676d6'); ctx.fillStyle = bg; ctx.beginPath(); ctx.roundRect(-400, -72, 800, 144, 72); ctx.fill(); ctx.shadowBlur = 0;
    ctx.strokeStyle = '#e8f6ff'; ctx.lineWidth = 6; ctx.stroke();
    ctx.save(); ctx.clip(); const sx = lerp(-700, 700, ((t - .75) % 1.0) / .7); const sg = ctx.createLinearGradient(sx - 120, 0, sx + 120, 0); sg.addColorStop(0, 'rgba(255,255,255,0)'); sg.addColorStop(.5, 'rgba(255,255,255,.55)'); sg.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = sg; ctx.fillRect(-420, -80, 840, 160); ctx.restore();
    ctx.restore();
    textFX(ctx, '@VikingRomeGame', 540, 1627, 84, { font: 'RC', weight: 700, scale: s, grad: ['#ffffff', '#ffffff'], stroke: 12, strokeCol: '#0b3f7a' });
    // tap ripple
  }
  ring(ctx, 540, 640, t, 1000, '255,240,200', 80, .45);
  flash(ctx, 1 - prog(t, 0, .2));
}

window.renderFrame = function (T) {
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.filter = 'none';
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  if (T < 2) H1(T); else if (T < 3.5) H2(T - 2); else if (T < 6.5) H3(T - 3.5); else if (T < 9.5) H4(T - 6.5); else if (T < 12) H5(T - 9.5); else H6(T - 12);
  vignette(ctx, .5);
  // persistent studio bug (gameplay part)
  if (T > .3 && T < 11.9) brandBadge(ctx, 150, 92, .36 * eBack(prog(T, .3, .5)), { alpha: .92 * (1 - prog(T, 11.6, 11.9)), shine: (T % 4) / 1.2 });
};
window.DUR = DUR2;
