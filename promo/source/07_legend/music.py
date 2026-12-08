# Original score for PROMO 07 (synthesised here, no third-party music). 120 BPM, D minor, 16 s.
import numpy as np, subprocess, scipy.signal as sg, scipy.io.wavfile as wf
SR = 48000; DUR = 16.0; N = int(SR * DUR)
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

B = .5  # beat
# --- ostinato (16ths) over sections, D minor: D D F D | C D A D
pat = [50, 50, 53, 50, 48, 50, 57, 50]
ch_roots = {0: 0, 4: -2, 8: 1, 12: -2}  # semitone shift per bar-pair (Dm, Bb, Eb?, ...)
for i in range(int(12 / (B / 4))):
    at = i * B / 4
    if 7.0 <= at < 7.5: continue  # silence before boss drop
    if 10.0 <= at < 11.0 and i % 2: continue
    bar = int(at // 2); shift = {0: 0, 1: 0, 2: -4, 3: -2, 4: 0, 5: -4, 6: -5, 7: 0}.get(bar, 0)
    m = pat[i % 8] + shift
    acc = 1.0 if i % 4 == 0 else .6
    add(string_note(m, .22, 1200 + 1800 * min(1, at / 7)), at, .16 * acc, pan=-.3)
    add(string_note(m + 12, .18, 2600), at, .06 * acc, pan=.35)
# --- drums
hits = []
for b in range(32):
    at = b * B
    if at < .5 or 7.0 <= at < 7.5 or at >= 12.0: continue
    hits.append((at, .9 if b % 2 == 0 else .55))
    if at >= 4.0 and b % 2 == 1: add(taiko(.5, 160, 70, .5), at + .25, .35, pan=.4)
    if at >= 4.0: add(snare(), at + B / 2 if b % 2 else at + .375, .18, pan=-.2)
for at, g in hits: add(taiko(), at, .7 * g)
for at in np.arange(9.0, 9.5, .0625): add(taiko(.3, 200, 90, .4), at, .25 + (at - 9) * .6, pan=.2)  # pre-KO roll
for at in np.arange(5.5, 6.5, .125): pass
for at in np.arange(0, .5, .0625): add(taiko(.3, 210, 95, .5), at, .3 + at * 1.0, pan=.15 * np.sin(at * 40))
add(riser(.5), 0, .7); add(whoosh(.5), 0, .5)
# --- big moments
for at, root in [(.5, 38), (3.0, 38), (7.5, 34), (9.5, 38), (12.0, 38)]:
    add(braam(root + 12), at, .55); add(sub(), at, .9); add(taiko(1.2, 90, 36, .6), at, 1.0)
add(braam(41 + 12, 1.0), 2.0, .35); add(braam(46, 1.0), 2.5, .35, pan=.2)
for at in (4.5, 5.5, 6.5, 8.5, 9.0): add(sub(.5, 90, 40), at, .5)
# risers / whooshes
add(riser(1.0), 1.0, .5); add(riser(.9), 6.1, .55); add(riser(1.0), 11.0, .55)
for at in (1.88, 3.85, 4.0, 5.0, 6.0, 7.0, 10.0, 10.25, 10.5, 10.75, 11.0): add(whoosh(), at - .12, .55, pan=np.sin(at * 3) * .5)
# choir pad from boss onwards
for at, ch, d in [(7.5, (50, 53, 57, 62), 1.0), (8.5, (46, 50, 53, 58), 1.0), (9.5, (48, 52, 55, 60), .5), (10.0, (45, 49, 52, 57), 2.0)]:
    add(pad(ch, d), at, .32)
# end card: heroic brass in D major + pad
add(pad((50, 54, 57, 62, 66), 4.0, 4), 12.0, .42)
mel = [(12.0, 62, .5), (12.5, 69, .5), (13.0, 66, .25), (13.25, 67, .25), (13.5, 69, .9), (14.5, 74, 1.4)]
for at, m, d in mel: add(brass(m, d), at, .42, pan=-.1); add(brass(m - 12, d), at, .25, pan=.1)
for at in (13.0, 13.5, 14.0, 14.5): add(taiko(.6, 110, 50, .3), at, .45)
add(taiko(1.4, 80, 34, .6), 15.0, .6); add(sub(1.0, 60, 30), 15.0, .6)

# --- CC0 SFX (Kenney, see public/audio/LICENSE.txt)
def load(name):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', f'../../../../../../../home/user/territory-game-working/public/audio/{name}.mp3', '-f', 'f32le', '-ac', '1', '-ar', str(SR), '-'], capture_output=True).stdout
    return np.frombuffer(raw, np.float32).astype(float)
import os
AUD = '/home/user/territory-game-working/public/audio/'
def load(name):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', AUD + name + '.mp3', '-f', 'f32le', '-ac', '1', '-ar', str(SR), '-'], capture_output=True).stdout
    x = np.frombuffer(raw, np.float32).astype(float); return x / (np.abs(x).max() + 1e-9)
S = {n: load(n) for n in ['hit', 'impact', 'kill', 'coin', 'gem', 'level_up', 'big_kill', 'ui']}
fx = [(.5, 'impact', .8), (.5, 'hit', .6), (1.4, 'gem', .35), (3.0, 'impact', .7), (2.0, 'hit', .4), (2.5, 'hit', .4),
      (4.5, 'hit', .7), (5.5, 'hit', .7), (6.5, 'impact', .7), (6.5, 'kill', .5), (4.58, 'coin', .3), (5.58, 'coin', .3), (6.58, 'coin', .35),
      (7.5, 'impact', .8), (8.5, 'hit', .65), (9.0, 'hit', .65), (9.5, 'big_kill', .7), (9.5, 'impact', .7), (9.62, 'coin', .4), (9.75, 'coin', .3),
      (10.0, 'impact', .35), (10.25, 'impact', .35), (10.5, 'impact', .35), (10.75, 'impact', .35),
      (11.45, 'gem', .45), (11.5, 'coin', .4), (11.6, 'coin', .3), (12.0, 'impact', .6), (13.0, 'level_up', .45), (13.0, 'ui', .3)]
for at, n, g in fx: add(S[n], at, g, pan=0)

mix = np.stack([L, R], 1)
# simple reverb: decaying noise IR
ir_t = t_(1.6); ir = rng.standard_normal((len(ir_t), 2)) * np.exp(-ir_t * 3.2)[:, None]; ir[:, 0] = lp(ir[:, 0], 5000); ir[:, 1] = lp(ir[:, 1], 5000)
wet = np.stack([sg.fftconvolve(mix[:, c], ir[:, c])[:N] for c in range(2)], 1)
mix = mix + wet * (.12 / np.abs(wet).max() * np.abs(mix).max())
mix = np.tanh(mix / np.abs(mix).max() * 1.6) * .9
fade = np.ones(N); fl = int(.6 * SR); fade[-fl:] = np.linspace(1, 0, fl) ** 1.5
mix *= fade[:, None]
wf.write('music.wav', SR, (mix * 32767).astype(np.int16))
print('ok', mix.shape)
