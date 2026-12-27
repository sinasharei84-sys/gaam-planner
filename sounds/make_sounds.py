# Gaam's reminder sounds, made from scratch (no samples): small modal synths and a light room.
#   rem_gaam  - default: three rising "steps" on a soft marimba (G5 C6 E6), ending on a C-major chord
#   rem_chime - two bright chime-bar notes (B5, then E6), easier to hear in a noisy place
#   rem_drop  - two short water drops (D6, then G6), the quietest
# Rising, consonant and soft-edged: noticeable without the urgency of an alarm. Energy sits at
# 0.5-4 kHz, where phone speakers and ears are strongest. All three peak below -1 dBFS and are
# levelled to the same loudness (max momentary -11 LUFS, ITU-R BS.1770).
# alarm_* are seamless loops of the same tunes for reminders set to ring as an alarm: Android repeats
# them until the alarm is turned off. Each loop rises gently (a few dB) so the first ring doesn't startle.
# Run: python3 sounds/make_sounds.py   (needs numpy, scipy and ffmpeg with libvorbis + libmp3lame)
# Writes rem_*.ogg (Android notification channels, browsers), rem_*.mp3 (browsers without Ogg) and
# alarm_*.ogg (Android alarm channels).
import numpy as np, scipy.signal as sg, subprocess, json, os, tempfile, wave
SR = 48000
OUT = os.path.dirname(os.path.abspath(__file__))

def attack(t, a):
    e = np.ones_like(t); m = t < a
    e[m] = 0.5 - 0.5 * np.cos(np.pi * t[m] / a)
    return e

def band(x, lo, hi, order=2):
    if lo is None: b, a = sg.butter(order, hi / (SR / 2), 'low')
    elif hi is None: b, a = sg.butter(order, lo / (SR / 2), 'high')
    else: b, a = sg.butter(order, [lo / (SR / 2), hi / (SR / 2)], 'band')
    return sg.lfilter(b, a, x)

def click(n_ms, lo, hi, level, rng):
    n = int(n_ms / 1000 * SR)
    noise = rng.standard_normal(n) * np.exp(-np.arange(n) / (n / 4))
    return band(noise, lo, hi) * level

def marimba(f, dur, amp, rng):
    # tuned bar: partials near 1 : 4 : 10, the resonator keeps the fundamental ringing longest
    t = np.arange(int(dur * SR)) / SR
    y = 1.00 * np.sin(2 * np.pi * f * t) * np.exp(-t / 0.40)
    y += 0.30 * np.sin(2 * np.pi * f * 3.99 * t) * np.exp(-t / 0.075)
    if f * 9.85 < 15000: y += 0.045 * np.sin(2 * np.pi * f * 9.85 * t) * np.exp(-t / 0.018)
    c = click(5, 1200, 5000, 0.10, rng); y[:len(c)] += c
    return amp * y * attack(t, 0.0025)

def chimebar(f, dur, amp, rng):
    # free bar (glockenspiel / chime): inharmonic 1 : 2.76 : 5.40, a slow shimmer from a twin partial
    t = np.arange(int(dur * SR)) / SR
    y = 1.00 * np.sin(2 * np.pi * f * t) * np.exp(-t / 0.62)
    y += 0.32 * np.sin(2 * np.pi * (f + 1.6) * t + 0.7) * np.exp(-t / 0.58)
    y += 0.24 * np.sin(2 * np.pi * f * 2.756 * t) * np.exp(-t / 0.30)
    y += 0.07 * np.sin(2 * np.pi * f * 5.404 * t) * np.exp(-t / 0.11)
    c = click(4, 2500, 7000, 0.06, rng); y[:len(c)] += c
    return amp * y * attack(t, 0.003)

def drop(f, dur, amp, rng):
    # water drop: a short tone whose pitch glides up into place (bubble resonance)
    t = np.arange(int(dur * SR)) / SR
    fi = f * (1 - 0.32 * np.exp(-t / 0.022))
    ph = 2 * np.pi * np.cumsum(fi) / SR
    y = np.sin(ph) * np.exp(-t / 0.085) + 0.10 * np.sin(2 * ph) * np.exp(-t / 0.05)
    return amp * y * attack(t, 0.0018)

def room(dry, rt60, wet, seed=7):
    n = int(rt60 * 1.6 * SR); t = np.arange(n) / SR
    rng = np.random.default_rng(seed); ir = rng.standard_normal(n); out = np.zeros(n)
    for lo, hi, k in [(None, 1000, 1.1), (1000, 4000, 0.85), (4000, None, 0.5)]:
        out += band(ir, lo, hi) * 10 ** (-3 * t / (rt60 * k))
    out *= attack(t, 0.010)
    out = np.concatenate([np.zeros(int(0.015 * SR)), out]); out /= np.sqrt(np.sum(out ** 2))
    w = sg.fftconvolve(dry, out)[:len(dry)]
    return dry + wet * w

def place(total, parts):
    y = np.zeros(int(total * SR))
    for t0, sig in parts:
        i = int(t0 * SR); n = min(len(sig), len(y) - i); y[i:i + n] += sig[:n]
    return y

def fade_out(y, ms):
    n = int(ms / 1000 * SR); y[-n:] *= 0.5 + 0.5 * np.cos(np.linspace(0, np.pi, n)); return y

# ---- K-weighted loudness (ITU-R BS.1770), momentary (400 ms) maximum
def kweight(x):
    # coefficients for 48 kHz from BS.1770-4
    b1, a1 = [1.53512485958697, -2.69169618940638, 1.19839281085285], [1.0, -1.69065929318241, 0.73248077421585]
    b2, a2 = [1.0, -2.0, 1.0], [1.0, -1.99004745483398, 0.99007225036621]
    return sg.lfilter(b2, a2, sg.lfilter(b1, a1, x))

def max_momentary(x):
    k = kweight(x) ** 2; n = int(0.4 * SR); hop = int(0.01 * SR)
    pad = np.concatenate([k, np.zeros(n)])
    ms = [pad[i:i + n].mean() for i in range(0, len(k), hop)]
    return -0.691 + 10 * np.log10(max(ms) + 1e-12)

def limiter(x, ceiling_db=-1.0, look_ms=3, rel_ms=60):
    # look-ahead peak limiter: hold the needed gain reduction a few ms early, release smoothly
    c = 10 ** (ceiling_db / 20); look = int(look_ms / 1000 * SR)
    need = np.maximum(1.0, np.abs(x) / c)
    hold = np.array([need[i:i + look + 1].max() for i in range(len(need))])
    g = np.empty_like(hold); cur = 1.0; r = np.exp(-1 / (rel_ms / 1000 * SR))
    for i, h in enumerate(hold):
        cur = h if h > cur else h + (cur - h) * r
        g[i] = cur
    return x / g

SOUNDS = {}
def build():
    rng = np.random.default_rng(3)
    # 1) "Gaam": three rising steps, G5 C6 E6, ending on a soft C-major chord
    G5, C6, E6, C5 = 783.99, 1046.50, 1318.51, 523.25
    y = place(1.7, [(0.00, marimba(G5, 1.7, 0.80, rng)), (0.14, marimba(C6, 1.56, 0.86, rng)),
                    (0.28, marimba(E6, 1.42, 1.00, rng)), (0.28, marimba(C5, 1.42, 0.22, rng))])
    SOUNDS['rem_gaam'] = fade_out(room(y, 0.75, 0.22), 160)
    # 2) "Chime": two bright bell notes, B5 then E6 (a rising fourth), ringing together
    B5 = 987.77
    y = place(2.3, [(0.00, chimebar(B5, 2.3, 0.85, rng)), (0.24, chimebar(E6, 2.06, 1.00, rng))])
    SOUNDS['rem_chime'] = fade_out(room(y, 0.9, 0.18), 220)
    # 3) "Drop": two light water drops, D6 then G6
    D6, G6 = 1174.66, 1567.98
    y = place(0.8, [(0.00, drop(D6, 0.6, 0.9, rng)), (0.13, drop(G6, 0.6, 1.0, rng))])
    SOUNDS['rem_drop'] = fade_out(room(y, 0.55, 0.30), 100)

# alarm loops: the tune every `period` seconds with a gentle rise; tails wrap around to the start, so the
# file loops without a seam
ALARMS = {'alarm_gaam': ('rem_gaam', 2.0, [-4, -2, -0.5, 0]), 'alarm_chime': ('rem_chime', 2.6, [-4, -1.5, 0]),
          'alarm_drop': ('rem_drop', 1.25, [-5, -3.5, -2, -1, -0.3, 0])}
def alarm_loop(tune, period, gains_db):
    n = int(round(period * SR)); L = n * len(gains_db); y = np.zeros(L)
    for i, g in enumerate(gains_db):
        idx = (np.arange(len(tune)) + i * n) % L
        np.add.at(y, idx, tune * 10 ** (g / 20))
    return y

def write_wav(path, x):
    pcm = np.clip(np.round(x * 32767), -32768, 32767).astype('<i2')
    with wave.open(path, 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())

TARGET = -11.0   # max momentary loudness (LUFS); peaks are then held under -1 dBFS
if __name__ == '__main__':
    build(); report = {}; tmp = tempfile.mkdtemp()
    for name, x in SOUNDS.items():
        x = x - x.mean()
        x *= 10 ** ((TARGET - max_momentary(x)) / 20)
        if np.abs(x).max() > 10 ** (-1 / 20): x = limiter(x, -1.0)
        x *= 10 ** ((TARGET - max_momentary(x)) / 20)       # re-level after limiting
        if np.abs(x).max() > 10 ** (-1 / 20): x *= 10 ** (-1 / 20) / np.abs(x).max()
        wav = os.path.join(tmp, name + '.wav'); write_wav(wav, x)
        common = ['ffmpeg', '-y', '-v', 'error', '-i', wav, '-map_metadata', '-1', '-fflags', '+bitexact', '-flags:a', '+bitexact']
        subprocess.run(common + ['-c:a', 'libvorbis', '-q:a', '5', os.path.join(OUT, name + '.ogg')], check=True)
        subprocess.run(common + ['-c:a', 'libmp3lame', '-q:a', '3', os.path.join(OUT, name + '.mp3')], check=True)
        report[name] = dict(seconds=round(len(x) / SR, 2), peak_dbfs=round(20 * np.log10(np.abs(x).max()), 2), max_momentary_lufs=round(max_momentary(x), 2))
        SOUNDS[name] = x
    for name, (src, period, gains) in ALARMS.items():
        x = alarm_loop(SOUNDS[src], period, gains)
        if np.abs(x).max() > 10 ** (-1 / 20): x *= 10 ** (-1 / 20) / np.abs(x).max()
        wav = os.path.join(tmp, name + '.wav'); write_wav(wav, x)
        subprocess.run(['ffmpeg', '-y', '-v', 'error', '-i', wav, '-map_metadata', '-1', '-fflags', '+bitexact', '-flags:a', '+bitexact',
                        '-c:a', 'libvorbis', '-q:a', '5', os.path.join(OUT, name + '.ogg')], check=True)
        report[name] = dict(seconds=round(len(x) / SR, 2), peak_dbfs=round(20 * np.log10(np.abs(x).max()), 2))
    print(json.dumps(report))
