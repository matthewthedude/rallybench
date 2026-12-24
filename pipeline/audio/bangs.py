"""Bangs in the open exhaust, cut and layered from public domain recordings (docs/sounds.md): three strengths, six versions of each, as heard close behind the car and in its bare cabin.

    python pipeline/audio/bangs.py RECORDINGS OUT        numpy and scipy, some seconds
    python pipeline/audio/clips.py OUT public/assets/audio/bang.pack rate=128

RECORDINGS holds <number on Freesound>.wav (or .ogg, then ffmpeg is needed). A real bang is one blow: up within a millisecond, 10 dB down after 5 to 15 ms, then the answer of the ground. Its parts here, all from recordings but the push:
    edge   the crack: high part of a bang that was recorded close by
    body   the blow itself: an anti-lag bang from the roadside, a little slower, or the bang of a car that revs
    tail   the same close bang as it is, with what ground and air do to it
    push   the gas that comes out: one low wave that gets lower
    after  in a third of them a second, weaker bang some hundredths of a second later"""
import os, subprocess, sys, wave
import numpy as np
from scipy import signal
from scipy.ndimage import gaussian_filter

SR = 48000; SRC, OUT = sys.argv[1], sys.argv[2]; HAVE = {}
db = lambda x: 10 ** (x / 20)
ms = lambda t: int(round(t * SR / 1000))


def recording(i):
    if i not in HAVE:
        f = next(p for p in (os.path.join(SRC, f"{i}.{e}") for e in ("wav", "ogg")) if os.path.exists(p)); n = subprocess.run(["ffmpeg", "-v", "error", "-i", f, "-f", "f32le", "-ar", str(SR), "-ac", "2", "-"], stdout=subprocess.PIPE, check=True).stdout
        HAVE[i] = np.frombuffer(n, "<f4").reshape(-1, 2).astype(np.float64)
    return HAVE[i]


def band(x, lo=None, hi=None, n=2):
    if lo: x = signal.sosfilt(signal.butter(n, lo, "high", fs=SR, output="sos"), x)
    if hi: x = signal.sosfilt(signal.butter(n, hi, "low", fs=SR, output="sos"), x)
    return x


def cut(i, t, long, ch=0, fine=False, keep=1.9):
    """`long` ms of recording i from t ms on, without the engine and the wind behind it: what sounded in the 25 ms before is taken off every band."""
    x = recording(i)[:, ch]; a = ms(t); y = x[a:a + ms(long)].copy(); n = 144 if fine else 384; spec = lambda q: signal.stft(q, SR, nperseg=n, noverlap=7 * n // 8)[2]
    floor = np.percentile(np.abs(spec(x[ms(t - 25):ms(t - 1.5)]))[:, 1:-1], 60, axis=1, keepdims=True); Z = spec(y); p = gaussian_filter(np.abs(Z) ** 2, (.6, .75)); m = gaussian_filter((p / (p + (floor * (2.6 if i in (478756, 828733) else keep)) ** 2 + 1e-15)) ** 1.3, (.6, .7))
    y = signal.istft(Z * m, SR, nperseg=n, noverlap=7 * n // 8)[1][:len(y)]; k = ms(.2 if fine else .4); y[:k] *= np.sin(np.linspace(0, np.pi / 2, k)) ** 2; return y


def unit(x): return x / np.sqrt((x ** 2).sum())


def fall(x, hold, tau, end):
    """As it is for `hold` ms, then down by a factor e every `tau` ms; the last part `end` (0 … 1) fades out."""
    t = np.arange(len(x)) * 1000 / SR; x = x * np.exp(-np.maximum(t - hold, 0) / tau); k = int(len(x) * end); x[-k:] *= np.cos(np.linspace(0, np.pi / 2, k)) ** 2; return x


def slower(x, k): return np.interp(np.arange(0, len(x) - 1, k), np.arange(len(x)), x) if k <= 1 else np.interp(np.arange(0, len(x) - 1, k), np.arange(len(x)), band(x, None, 19000 / k, 4))


def push(f, tau, n):
    t = np.arange(n) / SR; ph = 2 * np.pi * f * (.72 * t + .0042 * (1 - np.exp(-t / .007))); return np.sin(ph) * np.exp(-t * 1000 / tau) * np.sin(np.clip(t * 1000 / 1.1, 0, 1) * np.pi / 2) ** 2


def put(y, x, at, g=1.0): a = ms(at); n = min(len(x), len(y) - a); y[a:a + n] += g * x[:n]


# body (recording, ms, length, channel), its speed; edge; tail; push Hz; second bang (…, after ms, dB)
R, D, P, L, V = 797835, 828733, 659559, 659548, 478756
BANK = {
    "hard": [((R, 5282.6, 52), .66, (D, 4178.94, 8, 1), (L, 6964.65, 90), 92, ((P, 6722.93, 12), 18.6, -9)), ((R, 1577.8, 60), .70, (L, 6964.65, 19), (L, 6764.0, 60), 104, None), ((V, 6547.9, 40), .96, (D, 5002.32, 7), (L, 6864.93, 70), 84, ((L, 6999.8, 10), 31, -11)),
             ((R, 1775.55, 50), .63, (P, 6854.88, 17), (L, 6964.65, 90), 98, ((P, 6888.88, 14), 24, -9)), ((R, 6738.7, 60), .72, (D, 4458.84, 7), (L, 6764.0, 60), 88, None), ((R, 7511.4, 60), .68, (L, 6864.93, 18), (L, 6964.65, 90), 110, ((R, 7708.6, 16), 14.2, -10))],
    "mid": [((R, 2182.2, 45), .78, (P, 6689.48, 18), (L, 6764.0, 60), 118, None), ((R, 4639.98, 40), .82, (D, 4268.0, 6, 1), (L, 6864.93, 70), 100, ((P, 6756.1, 10), 22.1, -10)), ((R, 1978.1, 40), .74, (L, 6864.93, 20), (L, 6964.65, 80), 112, None),
            ((R, 7110.48, 45), .80, (D, 4535.44, 6.8, 1), (L, 6764.0, 60), 124, None), ((V, 11347.42, 26), 1.05, (P, 6822.08, 16), (L, 6864.93, 70), 106, ((R, 5495.9, 15), 16.8, -12)), ((R, 6910.55, 40), .85, (P, 6921.56, 14), (L, 6964.65, 80), 99, None)],
    "soft": [((R, 2947.13, 30), 1.06, (L, 6763.0, 13), (L, 6764.0, 45), 137, None), ((R, 1224.9, 32), .94, (P, 6788.49, 11), (L, 6864.93, 45), 113, None), ((R, 2623.76, 28), 1.0, (D, 3683.76, 5.3, 1), (L, 6764.0, 45), 143, ((L, 6799.02, 10), 26.8, -12)),
             ((R, 4870.29, 28), .92, (P, 6985.91, 11), (L, 6864.93, 45), 132, None), ((R, 7294.68, 30), 1.02, (P, 7050.18, 10), (L, 6764.0, 45), 125, None), ((R, 1419.96, 30), .90, (D, 4357.10, 5.8, 1), (L, 6864.93, 45), 146, None)]}
# per strength: length ms, fall of the body ms, edge dB, tail dB, push dB, how full the pipe is, level of the first 30 ms dB, highest frequency of the edge
KIND = {"hard": (230, 22, 3.0, -2.0, -6.5, 1.9, -13.0, 14500), "mid": (160, 14, 1.0, -3.0, -11.0, 1.3, -18.0, 12000), "soft": (110, 9, -2.5, -5.0, -17.0, .8, -23.5, 8500)}


def bang(kind, k):
    (b, speed, e, tl, f, after), (long, tau, eg, tg, pg, full, _, top) = BANK[kind][k], KIND[kind]; y = np.zeros(ms(long)); body = slower(cut(*b), speed); body = unit(fall(band(body, 150, 2200), 6, tau, .4)); edge = cut(*e, fine=True); drag = e[0] == D
    if (kind, k) in (("hard", 2), ("mid", 0)): body = -body                                            # so that its first push and that of the edge go the same way
    put(y, body, .15); put(y, unit(fall(band(edge, 1000, 7500 if drag else top, 3), 2.5, 7, .6)), 0, db(eg)); put(y, unit(fall(band(cut(*tl, keep=1.4), 170, 6000), 12, 1.9 * tau, .5)), .05, db(tg)); put(y, unit(push(f, 9.5 if kind == "hard" else 6, len(y))), .5, db(pg)); y += db(-11) * np.r_[np.zeros(ms(.9)), band(y, None, 2600)][:len(y)]                       # the wet road, a hand below the pipe
    if after: a, at, g = after; q = cut(*a, fine=True); put(y, unit(fall(band(q, 280, 7000), 3, 6, .6)) * np.sqrt((y[:ms(20)] ** 2).sum()), at, db(g))
    return band(y, 45)


def shell(x):
    """The same bang in the cabin: a direct way through sheet metal and gaps, the floor and the rear wall that answer with their own tones, a trace of steel."""
    def ring(f, tau): a, z = signal.iirpeak(f, np.pi * f * tau / 1000, fs=SR); return signal.lfilter(a, z, x)
    later = lambda q, t: np.r_[np.zeros(ms(t)), q][:len(q)]; y = later(.62 * band(x, None, 1700) + .21 * band(x, None, 5200), .3) + 1.05 * ring(107, 12) + 1.05 * ring(174, 10) + .95 * ring(303, 7.5) + later(.34 * ring(416, 6) + .34 * ring(741, 5.6), .6) + later(.17 * band(x, None, 2050), 1.6) - later(.12 * band(x, None, 1200), 3.05) + later(.1 * band(x, None, 1820), 5)
    steel = ring(937, 13) + .9 * ring(1484, 9.5) + .65 * ring(2215, 7.7); return band(y + later(unit(steel) * np.sqrt((y ** 2).sum()) * db(-20), .9), 50)


def write(name, x, full, level):
    x = np.tanh(full * x / np.abs(x).max()); x *= db(level) / np.sqrt((x[:ms(30)] ** 2).mean()); top = np.abs(x).max(); x = x * min(1, .97 / top); k = ms(12); x[-k:] *= np.cos(np.linspace(0, np.pi / 2, k)) ** 2
    with wave.open(os.path.join(OUT, name + ".wav"), "wb") as w: w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes((x * 32767).astype("<i2").tobytes())


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    for kind, (*_, full, level, _) in KIND.items():
        for k in range(6): x = bang(kind, k); write(f"bang_{kind}_{k}", x, full, level); write(f"bang_in_{kind}_{k}", shell(x), full, level)
