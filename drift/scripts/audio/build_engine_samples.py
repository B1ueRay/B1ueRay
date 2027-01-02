#!/usr/bin/env python3
"""Build the sampled engine sets (public/audio/engines/*.mp3 + src/engine/engineSampleManifest.ts).

Sources are real CC0 recordings (see public/audio/LICENSES.md). Fetch them first:
  git clone --filter=blob:none https://github.com/theworker02/car-engine-sound-library  (commit e8f9d456)
  git clone --filter=blob:none https://github.com/Jxstrr0/350Chev                      (commit f3b50f77)
and put the files named in SOURCES into one folder (the 350Chev loops as chev_<name>.mp3).

  python3 scripts/audio/build_engine_samples.py <source folder> [--out-dir public/audio/engines]

How a loop is made:
 1. a guide polyline (time:frequency of one engine order, read off a spectrogram) is refined
    frame by frame to the exact ridge (harmonic comb around the guide);
 2. the ridge gives rpm(t); the audio is time-warped so the engine holds exactly one rpm
    (variable-rate cubic resampling over engine revolutions);
 3. a whole number of engine cycles (2 revolutions) is cut at an integer sample length and the
    seam is crossfaded with the next cycles (phase-coherent, equal-gain);
 4. every loop is high-passed (28 Hz), RMS-normalised to -17 dBFS (peak <= -1 dBFS) —
    loudness versus rpm/load is applied at runtime;
 5. each loop is written twice back to back into one mono MP3 per set; the manifest points at the
    middle period, so MP3 encoder/decoder padding (< half a period) can never reach the seam.
Needs numpy, scipy, soundfile and ffmpeg (libmp3lame).
"""
import argparse, json, os, subprocess, sys, tempfile
import numpy as np
import soundfile as sf
from scipy.interpolate import CubicSpline
from scipy.signal import stft, savgol_filter, butter, sosfiltfilt, resample_poly

SR = 44100
TARGET_RMS_DB = -17.0

# --- sources: guide polyline on one engine order (Hz), refined to the ridge ---
# order = engine order of the guided ridge (4-stroke: firing order = cylinders/2).
TRACKS = {
    # Scion FR-S (FA20 flat-4, NA) DynoJet pull: rising sweep under load, then lift and coast-down
    "frs_up": dict(src="frs-dyno.wav", order=2, nper=8192, tol=0.05, harm=[0.5, 1, 1.5, 2],
                   guide=[(3.5, 64.4), (8.2, 106.6), (13.7, 155.3), (18.4, 205.1), (23.13, 245.4)]),
    "frs_down": dict(src="frs-dyno.wav", order=2, nper=4096, tol=0.07, harm=[1, 1.5, 2],
                     guide=[(23.25, 238), (23.85, 193), (24.5, 150), (25.0, 125), (26.0, 90), (26.5, 66), (27.0, 51), (27.4, 45)]),
    # Subaru Impreza (EJ flat-4) settled idle
    "imp_idle": dict(src="impreza-limiter.wav", order=4, nper=8192, tol=0.06, harm=[0.5, 1, 1.5, 2],
                     guide=[(0.15, 57), (1.35, 57)]),
    # "Import car on chassis dyno with turbo" (inline-6: cam-order comb at f/6): three pulls and lifts
    "su_s1": dict(src="supra-dyno.wav", order=3, nper=4096, tol=0.07, harm=[0.6667, 1, 1.3333, 2], guide=[(0.2, 115), (0.8, 160), (1.45, 215)]),
    "su_r1": dict(src="supra-dyno.wav", order=3, nper=2048, tol=0.08, harm=[0.6667, 1, 1.3333, 2], guide=[(1.52, 210), (1.8, 175), (2.1, 140)]),
    "su_s2": dict(src="supra-dyno.wav", order=3, nper=4096, tol=0.07, harm=[0.6667, 1, 1.3333, 2], guide=[(2.1, 140), (2.7, 155), (3.5, 185), (4.4, 215)]),
    "su_r2": dict(src="supra-dyno.wav", order=3, nper=2048, tol=0.08, harm=[0.6667, 1, 1.3333, 2], guide=[(4.5, 210), (5.1, 160)]),
    "su_s3": dict(src="supra-dyno.wav", order=3, nper=4096, tol=0.07, harm=[0.6667, 1, 1.3333, 2], guide=[(5.15, 160), (6.0, 175), (7.0, 195), (7.7, 215)]),
    "su_r3": dict(src="supra-dyno.wav", order=3, nper=2048, tol=0.08, harm=[0.6667, 1, 1.3333, 2], guide=[(7.85, 210), (8.5, 155)]),
    # Mustang GT500 (V8): idle after start-up, top of a free rev and the coast back down (same take)
    "gt_idle": dict(src="gt500-start.wav", order=4, nper=8192, tol=0.05, harm=[0.5, 1, 2], guide=[(7.6, 67), (9.2, 67)]),
    "gt_down": dict(src="gt500-start.wav", order=4, nper=2048, tol=0.1, harm=[0.5, 1, 1.5, 2],
                    guide=[(4.3, 280), (4.6, 250), (5.0, 200), (5.5, 150), (6.0, 105), (6.5, 85), (7.2, 70)]),
    "gt_peak": dict(src="gt500-start.wav", order=4, nper=2048, tol=0.08, harm=[0.5, 1, 1.5, 2],
                    guide=[(3.95, 250), (4.05, 278), (4.3, 270), (4.5, 250)]),
    # Mustang GT500 pass-by (same recordist): steady cruise on approach
    "gt_pass": dict(src="gt500-pass.wav", order=4, nper=8192, tol=0.05, harm=[0.5, 1, 1.5, 2], guide=[(0.5, 117), (5.0, 117)]),
}
# already steady loops from 350Chev (their measured rpm; re-verified by spectrum peaks)
STEADY = {
    "chev_i6_idle": dict(src="chev_i6_idle.mp3", rpm=757),       # BMW 320 (M20 inline-6) idle
    "chev_v8xsc_hi": dict(src="chev_v8xsc_hi.mp3", rpm=6478),    # Holden supercharged V8 dyno run-up
}

# loops per set: (track, target rpm or None for a steady source, layer, loop seconds)
# tyre squeal: steady part of a screech, looped with an equal-power crossfade (noise-like, uncorrelated seam)
TYRE = dict(src="skid-01.wav", a=0.30, b=1.85, xfade=0.15)

CYL = {"i4": 4, "i6": 6, "v8": 8}
SETS = {
    "i4": [
        ("imp_idle", None, "idle", 1.0),
        ("frs_up", 2000, "on", 0.9), ("frs_up", 2800, "on", 0.8), ("frs_up", 3700, "on", 0.7),
        ("frs_up", 4700, "on", 0.6), ("frs_up", 5700, "on", 0.6), ("frs_up", 6600, "on", 0.5), ("frs_up", 7250, "on", 0.5),
        ("frs_down", 1500, "off", 0.35), ("frs_down", 2200, "off", 0.4), ("frs_down", 3100, "off", 0.45),
        ("frs_down", 4100, "off", 0.4), ("frs_down", 5200, "off", 0.35), ("frs_down", 6300, "off", 0.3),
    ],
    "i6": [
        ("chev_i6_idle", None, "idle", 1.0),
        ("su_s1", 2500, "on", 0.3), ("su_s2", 3000, "on", 0.6), ("su_s3", 3550, "on", 0.7), ("su_s3", 4050, "on", 0.6),
        ("su_r1", 3000, "off", 0.3), ("su_r2", 3600, "off", 0.3), ("su_r3", 4000, "off", 0.3),
    ],
    "v8": [
        ("gt_idle", None, "idle", 1.0),
        ("gt_pass", None, "on", 1.0), ("gt_peak", None, "on", 0.3),
        ("chev_v8xsc_hi", None, "on", 0.6),
        ("gt_down", 1500, "off", 0.35), ("gt_down", 2200, "off", 0.4), ("gt_down", 3000, "off", 0.35), ("gt_down", 3900, "off", 0.3),
    ],
}


def load_mono(path):
    x, sr = sf.read(path, always_2d=True)
    return x.mean(1), sr


def refine(spec, srcdir):
    x, sr = load_mono(os.path.join(srcdir, spec["src"]))
    gp = np.array(spec["guide"], dtype=float)
    nper, tol, harm = spec["nper"], spec["tol"], spec["harm"]
    hop = sr // 200
    f, t, Z = stft(x, sr, nperseg=nper, noverlap=nper - hop, boundary=None, padded=False)
    L = np.log(np.abs(Z) + 1e-9)
    df = f[1] - f[0]
    idx = np.where((t >= gp[0, 0]) & (t <= gp[-1, 0]))[0]
    res = []
    for i in idx:
        fg = np.interp(t[i], gp[:, 0], gp[:, 1])
        c = fg * np.linspace(1 - tol, 1 + tol, 121)
        sc = np.zeros(len(c))
        for h in harm:
            b = c * h / df
            k = b.astype(int)
            w = b - k
            ok = k + 1 < L.shape[0]
            sc[ok] += L[k[ok], i] * (1 - w[ok]) + L[k[ok] + 1, i] * w[ok]
        j = int(np.argmax(sc))
        fj = c[j]
        if 0 < j < len(c) - 1:
            a, b_, cc = sc[j - 1], sc[j], sc[j + 1]
            fj += 0.5 * (a - cc) / (a - 2 * b_ + cc + 1e-12) * (c[1] - c[0])
        res.append(fj)
    res = np.array(res)
    sm = savgol_filter(res, min(41, (len(res) // 2) * 2 - 1), 2)
    return x, sr, t[idx], sm * 60 / spec["order"]


def pitch_error(y, R, cyl):
    """Relative error of the engine's real rpm in a warped segment vs R (harmonic comb on log spectrum)."""
    fire = R / 60 * cyl / 2
    nfft = 1 << 19
    S = np.log(np.abs(np.fft.rfft(y * np.hanning(len(y)), nfft)) + 1e-9)
    df = SR / nfft
    best, arg = -1e18, 0.0
    for e in np.linspace(-0.04, 0.04, 321):
        sc = 0.0
        for h in (0.5, 1, 1.5, 2, 3, 4):
            b = fire * h * (1 + e) / df
            k = int(b); w = b - k
            sc += (S[k] * (1 - w) + S[k + 1] * w) * (1.0 if h in (1, 2) else 0.6)
        if sc > best:
            best, arg = sc, e
    return arg


def make_loop(x, sr, tt, rpm, target, loop_s, cyl, centre=None, xfade_s=0.05):
    """Warp + cut; re-measures the real rpm of the warped audio and corrects the track until the
    loop holds a whole number of cycles (pitch error < 0.15 %)."""
    rpm = np.asarray(rpm, float).copy()
    err_total = 0.0
    for _ in range(4):
        loop, R, info, y = _make_loop(x, sr, tt, rpm, target, loop_s, centre, xfade_s)
        e = pitch_error(y, R, cyl)
        if abs(e) < 0.0015:
            break
        rpm *= 1 + e  # the engine really turned (1+e) faster than the track said
        err_total = (1 + err_total) * (1 + e) - 1
    if abs(err_total) > 0.06:
        raise ValueError(f"pitch correction diverged ({err_total:+.1%}) at {target} rpm")
    info["corr%"] = round(float(err_total) * 100, 2)
    info["resid%"] = round(float(e) * 100, 2)
    return loop, R, info


def _make_loop(x, sr, tt, rpm, target, loop_s, centre=None, xfade_s=0.05):
    t_s = np.arange(len(x)) / sr
    lo = max(0, int(tt[0] * sr) + 1)
    hi = min(len(x), int(tt[-1] * sr) - 1)
    t_s, xs = t_s[lo:hi], x[lo:hi]
    rpm_s = np.interp(t_s, tt, rpm)
    rev = np.concatenate([[0], np.cumsum((rpm_s[1:] + rpm_s[:-1]) * 0.5 / 60 / sr)])
    ncyc = max(4, round(loop_s * target / 120))
    M = round(ncyc * 120 / target * SR)
    R = ncyc * 120 * SR / M
    X = int(min(xfade_s * SR, M * 0.3))
    n_out = M + X
    span = R / 60 * n_out / SR
    if span > rev[-1] - rev[0]:
        raise ValueError(f"track too short for {target} rpm x {loop_s}s")
    k = int(np.argmin(np.abs(rpm_s - target))) if centre is None else int(np.argmin(np.abs(t_s - centre)))
    r0 = min(max(rev[k] - span / 2, rev[0]), rev[-1] - span)
    r_out = r0 + R / 60 * np.arange(n_out) / SR
    t_src = np.interp(r_out, rev, t_s)
    i0 = max(0, int((t_src[0] - t_s[0]) * sr) - 8)
    i1 = min(len(xs), int((t_src[-1] - t_s[0]) * sr) + 8)
    y = CubicSpline(t_s[i0:i1], xs[i0:i1])(t_src)
    ratio = np.interp(t_src, t_s, rpm_s) / R
    loop = y[:M].copy()
    w = 0.5 - 0.5 * np.cos(np.pi * np.arange(X) / X)
    loop[:X] = y[:X] * w + y[M:M + X] * (1 - w)
    return loop, R, dict(t0=round(float(t_src[0]), 3), t1=round(float(t_src[-1]), 3),
                         warp=(round(float(ratio.min()), 3), round(float(ratio.max()), 3)), cycles=ncyc), y


def normalise(loop):
    y = sosfiltfilt(butter(2, 28, "highpass", fs=SR, output="sos"), np.concatenate([loop, loop, loop]))[len(loop):2 * len(loop)]
    rms = np.sqrt(np.mean(y ** 2)) + 1e-12
    g = 10 ** (TARGET_RMS_DB / 20) / rms
    peak = np.max(np.abs(y)) * g
    if peak > 0.89:
        g *= 0.89 / peak
    return y * g


def encode(data, out, bitrate):
    with tempfile.TemporaryDirectory() as td:
        wav = os.path.join(td, "set.wav")
        sf.write(wav, data.astype(np.float32), SR, subtype="FLOAT")
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", wav, "-ac", "1", "-c:a", "libmp3lame", "-b:a", bitrate,
                        "-map_metadata", "-1", "-id3v2_version", "0", "-write_xing", "0", out], check=True)


def tyre_loop(srcdir):
    x, sr = load_mono(os.path.join(srcdir, TYRE["src"]))
    if sr != SR:
        x = resample_poly(x, SR, sr)
    seg = x[int(TYRE["a"] * SR):int(TYRE["b"] * SR)]
    X = int(TYRE["xfade"] * SR)
    M = len(seg) - X
    loop = seg[:M].copy()
    ph = np.arange(X) / X * np.pi / 2
    loop[:X] = seg[:X] * np.sin(ph) + seg[M:M + X] * np.cos(ph)
    return normalise(loop)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("srcdir")
    ap.add_argument("--out-dir", default=os.path.join(os.path.dirname(__file__), "../../public/audio/engines"))
    ap.add_argument("--manifest", default=os.path.join(os.path.dirname(__file__), "../../src/engine/engineSampleManifest.ts"))
    ap.add_argument("--wav-dir", default=None, help="also write every loop as WAV here (for analysis)")
    ap.add_argument("--bitrate", default="128k")
    a = ap.parse_args()
    os.makedirs(a.out_dir, exist_ok=True)
    cache = {}
    manifest = {}
    for name, items in SETS.items():
        parts, entries, pos = [], [], 0
        for track, target, layer, loop_s in items:
            if track in STEADY:
                st = STEADY[track]
                if track not in cache:
                    x, sr = load_mono(os.path.join(a.srcdir, st["src"]))
                    cache[track] = (x, sr, np.array([0.0, len(x) / sr]), np.array([st["rpm"], st["rpm"]], float))
            elif track not in cache:
                cache[track] = refine(TRACKS[track], a.srcdir)
            x, sr, tt, rpm = cache[track]
            tgt = target if target is not None else float(np.median(rpm))
            loop, R, info = make_loop(x, sr, tt, rpm, tgt, loop_s, CYL[name])
            loop = normalise(loop)
            if a.wav_dir:
                os.makedirs(a.wav_dir, exist_ok=True)
                sf.write(os.path.join(a.wav_dir, f"{name}_{layer}_{round(R)}.wav"), loop.astype(np.float32), SR, subtype="FLOAT")
            d = len(loop) / SR
            parts += [loop, loop]
            entries.append(dict(rpm=round(R, 1), layer=layer, start=round(pos + d / 2, 6), dur=round(d, 6)))
            pos += 2 * d
            print(f"{name:3} {layer:4} {R:7.1f} rpm  {d:5.3f}s  {info}")
        data = np.concatenate(parts)
        out = os.path.join(a.out_dir, f"{name}.mp3")
        encode(data, out, a.bitrate)
        print(f"{name}: {len(data) / SR:.1f}s -> {os.path.getsize(out) / 1024:.0f} KB")
        manifest[name] = entries
    tl = tyre_loop(a.srcdir)
    if a.wav_dir:
        sf.write(os.path.join(a.wav_dir, "tyre_squeal.wav"), tl.astype(np.float32), SR, subtype="FLOAT")
    out = os.path.join(a.out_dir, "tyres.mp3")
    encode(np.concatenate([tl, tl]), out, a.bitrate)
    d = len(tl) / SR
    tyre = dict(start=round(d / 2, 6), dur=round(d, 6))
    print(f"tyres: {d:.2f}s loop -> {os.path.getsize(out) / 1024:.0f} KB")
    with open(a.manifest, "w") as fh:
        fh.write("// Generated by scripts/audio/build_engine_samples.py. Do not edit by hand.\n")
        fh.write("// start/dur (seconds) point at the middle period of a loop written twice into the set's MP3.\n")
        fh.write("export interface SampleLoop { rpm: number; layer: \"idle\" | \"on\" | \"off\"; start: number; dur: number }\n")
        fh.write("export const ENGINE_SAMPLE_SETS = {\n")
        for name, entries in manifest.items():
            fh.write(f"  {name}: [\n")
            for e in entries:
                fh.write(f"    {{ rpm: {e['rpm']}, layer: \"{e['layer']}\", start: {e['start']}, dur: {e['dur']} }},\n")
            fh.write("  ],\n")
        fh.write("} as const satisfies Record<string, readonly SampleLoop[]>;\n")
        fh.write(f"export const TYRE_SQUEAL_LOOP = {{ start: {tyre['start']}, dur: {tyre['dur']} }} as const;\n")
    print("manifest ->", a.manifest)


if __name__ == "__main__":
    sys.exit(main())
