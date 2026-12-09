# Original score for PROMO 07 (synthesised here, no third-party music). 120 BPM, D minor, 16 s.
import numpy as np, subprocess, scipy.signal as sg, scipy.io.wavfile as wf
SR = 48000; DUR = 16.2; N = int(SR * DUR)
L = np.zeros(N); R = np.zeros(N)
rng = np.random.default_rng(7)
def t_(d): return np.arange(int(SR * d)) / SR
def add(sig, at, gain=1.0, pan=0.0):
    i = int(at * SR); n = min(len(sig), N - i)
    if n <= 0: return
    L[i:i+n] += sig[:n] * gain * np.sqrt(.5 * (1 - pan)) * 1.414 / 1.414
    R[i:i+n] += sig[:n] * gain * np.sqrt(.5 * (1 + pan)) * 1.414 / 1.414
def hz(m): return 440 * 2 ** ((m - 69) / 12)
def lp(x, fc, o=2): b, a = sg.butter(o, fc / (SR / 2)); return sg.lfilter(b, a, x)
def hp(x, fc, o=2): b, a = sg.butter(o, fc / (SR / 2), 'high'); return sg.lfilter(b, a, x)
def saw(f, d, det=(0,)):
    t = t_(d); return sum(2 * ((t * f * 2 ** (c / 1200)) % 1) - 1 for c in det) / len(det)

def taiko(d=0.9, f0=110, f1=48, nz=.35):
    t = t_(d); f = f1 + (f0 - f1) * np.exp(-t * 28); ph = 2 * np.pi * np.cumsum(f) / SR
    body = np.sin(ph) * np.exp(-t * 5.5)
    noise = lp(rng.standard_normal(len(t)), 1800) * np.exp(-t * 30) * nz
    return np.tanh((body + noise) * 1.6)
def snare(d=.35):
    t = t_(d); return hp(rng.standard_normal(len(t)), 900) * np.exp(-t * 16) * .5 + np.sin(2 * np.pi * 190 * t) * np.exp(-t * 25) * .4
def braam(root, d=1.6):
    t = t_(d); env = np.minimum(1, t / .02) * np.exp(-t * 1.1)
    x = sum(saw(hz(m), d, (-9, 0, 8)) for m in (root - 12, root, root + 7))
    y = .6 * lp(x, 2200) + .4 * lp(x, 700)
    return np.tanh(y * env * 1.4) * .9
def sub(d=1.2, f0=70, f1=32):
    t = t_(d); f = f1 + (f0 - f1) * np.exp(-t * 4); return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 2.2)
def riser(d):
    t = t_(d); x = rng.standard_normal(len(t)); y = np.zeros_like(x); fcs = np.geomspace(300, 9000, len(t))
    for i in range(0, len(x), 2400): y[i:i+2400] = lp(x[i:i+2400], fcs[i])
    return y * (t / d) ** 2 * .5
def whoosh(d=.35):
    t = t_(d); x = rng.standard_normal(len(t)); env = np.sin(np.pi * t / d) ** 2
    return lp(hp(x, 500), 4000) * env * .6
def string_note(m, d, bright=1800):
    t = t_(d); x = saw(hz(m), d, (-7, 0, 6)); env = np.minimum(1, t / .008) * np.exp(-t * 7)
    return lp(x, bright) * env
def pad(ms, d, vib=5):
    t = t_(d); x = sum(np.sin(2 * np.pi * hz(m) * t + .4 * np.sin(2 * np.pi * vib * t)) + .5 * np.sin(4 * np.pi * hz(m) * t) for m in ms)
    env = np.minimum(1, t / .35) * np.minimum(1, (d - t) / .3)
    return lp(x, 2500) * env / len(ms)
def brass(m, d):
    t = t_(d); x = saw(hz(m), d, (-6, 0, 5)) + .6 * saw(hz(m - 12), d, (0,))
    env = np.minimum(1, t / .06) * np.minimum(1, (d - t) / .12)
    return np.tanh(lp(x, 2000) * env * 1.2) * .6

def honk(d=.22, f0=330):
    t = t_(d); f = f0 * (1 + .25 * np.sin(np.pi * t / d)) ; ph = 2 * np.pi * np.cumsum(f) / SR
    x = sum(np.sign(np.sin(k * ph)) / k for k in (1, 2, 3)) ; env = np.minimum(1, t / .015) * np.minimum(1, (d - t) / .04)
    y = sum(sg.lfilter(*sg.butter(2, [fc * .8 / (SR / 2), fc * 1.25 / (SR / 2)], 'band'), x) * g for fc, g in ((900, 1), (1500, .8), (2600, .4)))
    return np.tanh(y * env * 3) * .8
def bonk(d=.25):
    t = t_(d); return (np.sin(2 * np.pi * 620 * t) * .7 + np.sin(2 * np.pi * 1240 * t) * .3) * np.exp(-t * 26) + np.sin(2 * np.pi * np.cumsum(220 * np.exp(-t * 8) + 90) / SR) * np.exp(-t * 14) * .6
def roar(d=.55):
    t = t_(d); n = lp(rng.standard_normal(len(t)), 900) * (1 + .6 * np.sin(2 * np.pi * 31 * t))
    g = saw(70, d, (-20, 0, 15)) * .8; env = np.minimum(1, t / .05) * np.minimum(1, (d - t) / .2)
    return np.tanh((n * .9 + lp(g, 500)) * env * 2.2) * .9
def rumble(d):
    t = t_(d); return lp(rng.standard_normal(len(t)), 110, 4) * (t / d) * 3
def drone(d, f0=55, f1=36):
    t = t_(d); f = f0 + (f1 - f0) * t / d; return lp(saw(1, d) * 0, 100) + np.sin(2 * np.pi * np.cumsum(f) / SR) * np.minimum(1, t / .05) * np.minimum(1, (d - t) / .1) + .5 * lp(sum(2 * ((np.cumsum(f * r) / SR) % 1) - 1 for r in (1, 1.5, 2.01)), 400) * np.minimum(1, (d - t) / .1)

B = .5
pat = [50, 50, 53, 50, 48, 50, 57, 50]
def ost(a, b, dens=1):
    for i in range(int(round((b - a) / (B / 4)))):
        at = a + i * B / 4
        if dens == 2 and i % 2: continue
        bar = int(at // 2); shift = {0: 0, 1: 0, 2: -4, 3: -2, 4: 0, 5: -4, 6: -5, 7: 0}.get(bar % 8, 0); m = pat[i % 8] + shift; acc = 1.0 if i % 4 == 0 else .6
        add(string_note(m, .22, 1300 + 1700 * min(1, at / 7)), at, .16 * acc, pan=-.3); add(string_note(m + 12, .18, 2600), at, .06 * acc, pan=.35)
def drums(a, b, busy=True):
    for k in range(int(round((b - a) / B))):
        at = a + k * B; add(taiko(), at, .7 * (.9 if k % 2 == 0 else .55))
        if busy and k % 2 == 1: add(taiko(.5, 160, 70, .5), at + .25, .35, pan=.4)
        if busy: add(snare(), at + .375, .16, pan=-.2)
def BIG(at, root=38, g=1.0): add(braam(root + 12), at, .55 * g); add(sub(), at, .9 * g); add(taiko(1.2, 90, 36, .6), at, 1.0 * g)

BIG(0.0, 38, 1.0); add(roar(.7), 0.25, .5)
ost(0.0, 13.5); drums(0.5, 13.5)
for at in (1.5, 4.0, 5.5, 8.0, 10.3): add(sub(.5, 90, 40), at, .45)
add(pad((50, 53, 57, 62), 2.0), 10.3, .3)
add(riser(1.0), 12.5, .55)
BIG(13.5, 38, .9); add(pad((50, 54, 57, 62, 66), 2.7, 4), 13.5, .42)
for at, m, d in [(13.5, 62, .3), (13.8, 69, .3), (14.1, 66, .2), (14.3, 67, .2), (14.5, 69, .6), (15.1, 74, 1.1)]: add(brass(m, d), at, .42, pan=-.1); add(brass(m - 12, d), at, .25, pan=.1)
for at in (14.5, 15.1): add(taiko(.6, 110, 50, .3), at, .45)
for at in (1.5, 4.0, 5.5, 8.0, 10.3, 13.5): add(whoosh(), at - .12, .45, pan=np.sin(at * 3) * .5)
AUD = '/home/user/territory-game-working/public/audio/'
def load(name):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', AUD + name + '.mp3', '-f', 'f32le', '-ac', '1', '-ar', str(SR), '-'], capture_output=True).stdout
    x = np.frombuffer(raw, np.float32).astype(float); return x / (np.abs(x).max() + 1e-9)
S = {n: load(n) for n in ['hit', 'impact', 'kill', 'coin', 'gem', 'level_up', 'big_kill', 'ui']}
fx = [(0.0, 'impact', .6), (2.85, 'coin', .4), (6.45, 'hit', .55), (8.25, 'ui', .4), (8.67, 'impact', .55), (9.33, 'coin', .35), (11.5, 'big_kill', .5), (12.1, 'gem', .35), (13.5, 'impact', .5), (13.9, 'level_up', .35)]
for at, n, g in fx: add(S[n], at, g)
mix = np.stack([L, R], 1)
ir_t = t_(1.6); ir = rng.standard_normal((len(ir_t), 2)) * np.exp(-ir_t * 3.2)[:, None]; ir[:, 0] = lp(ir[:, 0], 5000); ir[:, 1] = lp(ir[:, 1], 5000)
wet = np.stack([sg.fftconvolve(mix[:, c], ir[:, c])[:N] for c in range(2)], 1)
mix = mix + wet * (.12 / np.abs(wet).max() * np.abs(mix).max())
mix = np.tanh(mix / np.abs(mix).max() * 1.6) * .9
fade = np.ones(N); fl = int(.5 * SR); fade[-fl:] = np.linspace(1, 0, fl) ** 1.5; mix *= fade[:, None]
wf.write('/tmp/claude-0/-home-user/ee54ccb4-6c15-5187-8ee3-8a714708b0d9/scratchpad/gp/music4.wav', SR, (mix * 32767).astype(np.int16)); print('ok')
