#!/usr/bin/env python3
"""Soundtrack for the opencred launch film, v2.

Reads the cue list the stage exports (same clock as the picture) and writes a 48 kHz stereo
WAV: a warm, minimal Rhodes groove at 100 BPM (one bar = 2.4 s) plus UI foley placed on the
exact frame of every cut, click, key press and sweep. Everything is synthesised with numpy;
there are no samples. The renderer loudness-normalises the result with ffmpeg afterwards.

Usage: python3 soundtrack.py cues.json out.wav
"""

import json
import sys
import wave

import numpy as np

SR = 48000
STEMS_DIR = None  # set by --stems <dir> to write the pre-limiter buses for analysis
RNG = np.random.default_rng(20261205)
TAU = 2 * np.pi


# ---------------------------------------------------------------- helpers


def n_of(sec):
    return max(1, int(round(sec * SR)))


def tvec(sec):
    return np.arange(n_of(sec)) / SR


def midi_hz(m):
    return 440.0 * 2 ** ((m - 69) / 12)


def fft_filter(x, response):
    """Zero-phase filter: multiply the spectrum by response(freqs)."""
    n = len(x)
    size = 1 << int(np.ceil(np.log2(n + 1)))
    spec = np.fft.rfft(x, size)
    freqs = np.fft.rfftfreq(size, 1 / SR)
    return np.fft.irfft(spec * response(freqs), size)[:n]


def lowpass_resp(fc, order=2):
    return lambda f: 1 / np.sqrt(1 + (f / fc) ** (2 * order))


def highpass_resp(fc, order=2):
    return lambda f: 1 / np.sqrt(1 + (fc / np.maximum(f, 1e-3)) ** (2 * order))


def bandpass_resp(fc, octaves):
    return lambda f: np.exp(-0.5 * (np.log2(np.maximum(f, 1.0) / fc) / octaves) ** 2)


def band_noise(dur, fc, bw, seed_shift=0):
    """Noise whose band (centre fc(u) Hz, width bw(u) octaves) moves over u = 0..1 (STFT synthesis)."""
    n = n_of(dur)
    hop, nfft = 256, 1024
    frames = n // hop + 5
    freqs = np.fft.rfftfreq(nfft, 1 / SR)
    lf = np.log2(np.maximum(freqs, 1.0))
    win = np.hanning(nfft)
    out = np.zeros(frames * hop + nfft)
    norm = np.zeros_like(out)
    rng = np.random.default_rng(1000 + seed_shift)
    for k in range(frames):
        u = min(1.0, k * hop / n)
        mag = np.exp(-0.5 * ((lf - np.log2(fc(u))) / bw(u)) ** 2)
        ph = rng.uniform(0, TAU, len(freqs))
        frame = np.fft.irfft(mag * np.exp(1j * ph), nfft) * win
        out[k * hop : k * hop + nfft] += frame
        norm[k * hop : k * hop + nfft] += win**2
    out = out / np.maximum(norm, 1e-3)
    out = out[nfft // 2 : nfft // 2 + n]
    return out / (np.max(np.abs(out)) + 1e-9)


def pan_gains(p):
    """Equal-power pan, p in -1..1."""
    a = (np.clip(p, -1, 1) + 1) * np.pi / 4
    return np.cos(a), np.sin(a)


def stereo(x, pan=0.0):
    if np.ndim(pan) == 0:
        l, r = pan_gains(pan)
    else:
        l, r = pan_gains(np.asarray(pan))
    return np.vstack([x * l, x * r])


def layer(*sigs):
    """Sum stereo signals of different lengths."""
    n = max(x.shape[-1] for x in sigs)
    out = np.zeros((2, n))
    for x in sigs:
        out[:, : x.shape[-1]] += x
    return out


def fade(x, a=0.002, r=0.01):
    x = x.copy()
    na, nr = n_of(a), n_of(r)
    if na > 1:
        x[..., :na] *= np.linspace(0, 1, na)
    if nr > 1:
        x[..., -nr:] *= np.linspace(1, 0, nr)
    return x


class Bus:
    def __init__(self, dur):
        self.buf = np.zeros((2, n_of(dur) + SR * 4))

    def add(self, t, sig, gain=1.0):
        if sig.ndim == 1:
            sig = stereo(sig)
        i = int(round(t * SR))
        if i < 0:
            sig = sig[:, -i:]
            i = 0
        j = min(self.buf.shape[1], i + sig.shape[1])
        self.buf[:, i:j] += sig[:, : j - i] * gain


# ---------------------------------------------------------------- instruments


def rhodes_note(midi, dur, vel, detune_cents=0.0):
    """Electric piano voice: FM pair (ratio 1) for the body plus a fast-decaying tine partial."""
    f = midi_hz(midi) * 2 ** (detune_cents / 1200)
    ring = dur + 1.6
    t = tvec(ring)
    tau = float(np.clip(2.4 * (130.0 / f) ** 0.55, 0.5, 3.0))
    # FM body: a bright bark on the attack that mellows into a near-sine sustain
    index = 2.6 * vel * np.exp(-t / 0.09) + 0.35 * np.exp(-t / 1.2) + 0.1
    body = np.sin(TAU * f * t + index * np.sin(TAU * f * t))
    # tine overtones: two octaves up (bell) and the short metallic 7th partial
    onset = 1 - np.exp(-t / 0.001)
    tine = (np.sin(TAU * f * 4.0 * t) * np.exp(-t / 0.32) * 0.16 + np.sin(TAU * f * 7.02 * t) * np.exp(-t / 0.07) * 0.1) * vel * onset
    amp = (1 - np.exp(-t / 0.002)) * np.exp(-t / tau)
    # key release: damp after the held duration
    rel = np.where(t > dur, np.exp(-(t - dur) / 0.16), 1.0)
    return (body * amp + tine) * rel * vel


def rhodes_chord(notes, dur, vel, spread=0.006):
    """Stereo chord with a little strum, per-side detune and suitcase tremolo."""
    length = n_of(dur + 1.7)
    out = np.zeros((2, length))
    for k, m in enumerate(notes):
        off = n_of(k * spread)
        v = vel * (0.92 + 0.08 * (k / max(1, len(notes) - 1)))
        for side, cents in ((0, -3.0), (1, 3.0)):
            x = rhodes_note(m, dur, v, cents)
            seg = x[: length - off]
            out[side, off : off + len(seg)] += seg
    # hammer: a few milliseconds of bandpassed noise for definition
    hn = n_of(0.03)
    hammer = fft_filter(RNG.standard_normal(hn) * np.exp(-np.arange(hn) / SR / 0.004), bandpass_resp(2600, 1.0))
    hammer *= 0.05 * vel / (np.max(np.abs(hammer)) + 1e-9)
    out[:, :hn] += hammer
    t = np.arange(length) / SR
    trem = 0.16 * np.sin(TAU * 4.6 * t)
    out[0] *= 1 + trem
    out[1] *= 1 - trem
    # the 1:1 FM pair leaves a DC sideband: keep the keys out of the bass register
    for side in (0, 1):
        out[side] = fft_filter(out[side], highpass_resp(95, 2))
    return out / max(1, len(notes)) * 1.6


def bass_note(midi, dur, vel):
    f = midi_hz(midi)
    t = tvec(dur + 0.25)
    amp = (1 - np.exp(-t / 0.006)) * np.exp(-t / 1.1)
    amp *= np.where(t > dur, np.exp(-(t - dur) / 0.06), 1.0)
    x = np.sin(TAU * f * t) + 0.3 * np.sin(TAU * 2 * f * t) + 0.1 * np.sin(TAU * 3 * f * t)
    x = np.tanh(1.8 * x * amp) / np.tanh(1.8)
    return fft_filter(x, lowpass_resp(900, 2)) * vel


def kick(vel=1.0):
    t = tvec(0.45)
    freq = 54 + 110 * np.exp(-t / 0.022)
    phase = TAU * np.cumsum(freq) / SR
    body = np.sin(phase) * np.exp(-t / 0.16)
    knock = np.sin(TAU * 160 * t) * np.exp(-t / 0.025) * 0.22
    beater = fft_filter(RNG.standard_normal(len(t)) * np.exp(-t / 0.0018), bandpass_resp(3200, 1.2))
    beater *= 0.18 / (np.max(np.abs(beater)) + 1e-9)
    return np.tanh(1.4 * (body + knock + beater)) * vel


def snap(vel=1.0):
    t = tvec(0.3)
    tone = np.sin(TAU * 1820 * t) * np.exp(-t / 0.011) * 0.5
    noise = fft_filter(RNG.standard_normal(len(t)), bandpass_resp(2600, 0.9)) * np.exp(-t / 0.028)
    noise /= np.max(np.abs(noise)) + 1e-9
    return (tone + noise * 0.8) * vel


def shaker(vel=1.0):
    t = tvec(0.12)
    x = fft_filter(RNG.standard_normal(len(t)), highpass_resp(5200, 3))
    env = (1 - np.exp(-t / 0.006)) * np.exp(-t / 0.032)
    x = x * env
    return x / (np.max(np.abs(x)) + 1e-9) * vel


def hat(vel=1.0):
    t = tvec(0.09)
    x = fft_filter(RNG.standard_normal(len(t)), highpass_resp(7800, 3))
    x *= (1 - np.exp(-t / 0.0008)) * np.exp(-t / 0.022)
    return x / (np.max(np.abs(x)) + 1e-9) * vel


def pad_chord(notes, dur, vel, attack=0.8, release=1.6):
    t = tvec(dur + release)
    out = np.zeros((2, len(t)))
    for k, m in enumerate(notes):
        f = midi_hz(m)
        for side, cents in ((0, -6.0), (1, 6.0)):
            g = f * 2 ** (cents / 1200)
            ph = RNG.uniform(0, TAU)
            out[side] += np.sin(TAU * g * t + ph) + 0.18 * np.sin(TAU * 2 * g * t + ph) + 0.05 * np.sin(TAU * 3 * g * t)
    env = np.minimum(1, t / attack) * np.where(t > dur, np.exp(-(t - dur) / (release / 4)), 1.0)
    out *= env / len(notes)
    for side in (0, 1):
        out[side] = fft_filter(out[side], lambda f: lowpass_resp(3800, 1)(f) * highpass_resp(110, 2)(f))
    return out * vel


def bell(f, dur=1.4, vel=1.0):
    """Soft glass/bell: inharmonic partials with fast high decay."""
    t = tvec(dur)
    parts = ((1.0, 1.0, 0.9), (2.76, 0.32, 0.32), (5.4, 0.12, 0.12), (8.93, 0.05, 0.06))
    x = np.zeros_like(t)
    for ratio, amp, tau in parts:
        x += amp * np.sin(TAU * f * ratio * t) * np.exp(-t / (tau * dur / 1.4))
    x *= 1 - np.exp(-t / 0.0015)
    return x * vel


def marimba(f, vel=1.0):
    t = tvec(0.5)
    x = np.sin(TAU * f * t) * np.exp(-t / 0.13)
    x += 0.32 * np.sin(TAU * f * 3.93 * t) * np.exp(-t / 0.028)
    x += 0.08 * np.sin(TAU * f * 9.2 * t) * np.exp(-t / 0.01)
    x *= 1 - np.exp(-t / 0.0008)
    return x * vel


# ---------------------------------------------------------------- foley


def whoosh(dur, pan=(0.0, 0.0), gain=0.5, lo=380, hi=2400, seed=0):
    u = np.linspace(0, 1, n_of(dur))
    peak = 0.55
    shape = np.where(u < peak, (u / peak) ** 1.6, ((1 - u) / (1 - peak)) ** 1.25)
    x = band_noise(dur, lambda v: lo * (hi / lo) ** np.sin(np.pi * min(v, 1) * 0.92), lambda v: 0.75, seed)
    x *= shape
    p = np.linspace(pan[0], pan[1], len(x))
    return stereo(x * gain, p)


def click_sound(vel=1.0):
    t = tvec(0.14)
    press = fft_filter(RNG.standard_normal(len(t)) * np.exp(-t / 0.0016), bandpass_resp(3000, 1.0))
    press /= np.max(np.abs(press)) + 1e-9
    thunk = np.sin(TAU * 190 * t) * np.exp(-t / 0.012) * 0.55
    rel = np.zeros_like(t)
    k = n_of(0.07)
    r = fft_filter(RNG.standard_normal(len(t) - k) * np.exp(-np.arange(len(t) - k) / SR / 0.0012), bandpass_resp(4200, 0.8))
    rel[k:] = r / (np.max(np.abs(r)) + 1e-9) * 0.45
    return (press * 0.8 + thunk + rel) * vel


def tick(vel=1.0, f=2400):
    t = tvec(0.06)
    x = np.sin(TAU * f * t) * np.exp(-t / 0.006)
    n = fft_filter(RNG.standard_normal(len(t)) * np.exp(-t / 0.002), bandpass_resp(6000, 0.7))
    n /= np.max(np.abs(n)) + 1e-9
    return (x * 0.7 + n * 0.3) * vel


def pop(up=True, bright=False, vel=1.0):
    t = tvec(0.22)
    f0, f1 = (520, 980) if up else (960, 520)
    if bright:
        f0, f1 = f0 * 1.35, f1 * 1.35
    freq = f0 + (f1 - f0) * (1 - np.exp(-t / 0.018))
    x = np.sin(TAU * np.cumsum(freq) / SR) * np.exp(-t / 0.045) * (1 - np.exp(-t / 0.001))
    return x * vel


def key_tap(i, vel=1.0):
    t = tvec(0.12)
    centre = (1900, 2300, 2050)[i % 3]
    n = fft_filter(RNG.standard_normal(len(t)) * np.exp(-t / 0.006), bandpass_resp(centre, 0.8))
    n /= np.max(np.abs(n)) + 1e-9
    thock = np.sin(TAU * (240 + 25 * i) * t) * np.exp(-t / 0.014)
    return (n * 0.65 + thock * 0.6) * vel


def riser(dur, lo=300, hi=7000, seed=7):
    u = np.linspace(0, 1, n_of(dur))
    x = band_noise(dur, lambda v: lo * (hi / lo) ** (v**1.6), lambda v: 1.1 - 0.5 * v, seed)
    x *= u**2.2
    return x


# ---------------------------------------------------------------- reverb


def make_ir(seconds=2.6, rt60=2.1, predelay=0.018, seed=3):
    rng = np.random.default_rng(seed)
    t = tvec(seconds)
    tau = rt60 / 6.91
    ir = np.zeros((2, len(t)))
    for side in (0, 1):
        x = rng.standard_normal(len(t)) * np.exp(-t / tau)
        # darker tail: blend in a low-passed copy as the tail ages
        dark = fft_filter(x, lowpass_resp(2200, 1))
        w = np.clip(t / (seconds * 0.6), 0, 1)
        ir[side] = (1 - w) * fft_filter(x, lowpass_resp(7500, 1)) + w * dark
        for k in range(6):
            d = n_of(0.009 + 0.006 * k + 0.003 * side)
            if d < len(t):
                ir[side, d] += rng.uniform(0.25, 0.5) * (-1) ** k
    pd = n_of(predelay)
    ir = np.concatenate([np.zeros((2, pd)), ir], axis=1)
    return ir / np.sqrt(np.sum(ir**2) / 2)


def convolve(x, ir):
    n = x.shape[1] + ir.shape[1]
    size = 1 << int(np.ceil(np.log2(n)))
    out = np.zeros((2, n))
    for side in (0, 1):
        out[side] = np.fft.irfft(np.fft.rfft(x[side], size) * np.fft.rfft(ir[side], size), size)[:n]
    return out[:, : x.shape[1]]


# ---------------------------------------------------------------- arrangement

CHORDS = {
    # rootless voicings (3, 7, 9, 5) in the middle register, bass an octave below the root
    'Fmaj9': ([57, 64, 67, 72], 41),
    'Em7': ([55, 62, 64, 71], 40),
    'Dm9': ([53, 60, 64, 69], 38),
    'Cmaj9': ([52, 59, 62, 67], 36),
    'G13sus': ([53, 57, 60, 64], 43),
}
CYCLE = ['Fmaj9', 'Em7', 'Dm9', 'Cmaj9']


def scroll_texture(dur, gain, pan, seed):
    """A trackpad flick: soft air whose level follows the flick's velocity curve."""
    d = dur + 0.08
    u = np.clip(tvec(d) / dur, 0, 1)
    vel = (1 - np.exp(-u / 0.05)) * (1 - u) ** 2.4
    x = band_noise(d, lambda v: 2600 - 1300 * v, lambda v: 0.9, seed)
    return stereo(x * vel * gain, pan)


def card_tap(i, vel=1.0):
    """A card settling onto the page: a felt thump with a small papery top."""
    t = tvec(0.2)
    f = 150 + 18 * i
    body = np.sin(TAU * f * t) * np.exp(-t / 0.03) * (1 - np.exp(-t / 0.002))
    paper = fft_filter(RNG.standard_normal(len(t)) * np.exp(-t / 0.012), bandpass_resp(3400, 0.9))
    paper /= np.max(np.abs(paper)) + 1e-9
    return (body * 0.8 + paper * 0.22) * vel


def switch_click(on, vel=1.0):
    """A small toggle: two close ticks, the second a touch higher when switching on."""
    a = tick(0.8, 2000)
    b = tick(0.6, 2600 if on else 1700)
    gap = n_of(0.028)
    out = np.zeros(len(a) + gap)
    out[: len(a)] += a
    out[gap : gap + len(b)] += b
    return out * vel


def build(cues_doc):
    bpm = cues_doc['bpm']
    beat = 60.0 / bpm
    bar = 4 * beat
    dur = cues_doc['duration']
    sec = cues_doc['sections']
    drums_in, drums_out, end_t = sec['drumsIn'], sec['drumsOut'], sec['endChord']

    music = Bus(dur)
    drums = Bus(dur)
    fx = Bus(dur)
    send = Bus(dur)  # reverb send

    # Intro under the hook (three bars, no drums): Fmaj9, Em7, then Dm9 turning on G13sus into
    # the groove. Kept a few dB under the groove so the cut into the timeline lifts.
    first_bar = int(round(drums_in / bar))
    intro = [('Fmaj9', None), ('Em7', None), ('Dm9', 'G13sus')]
    for b in range(first_bar):
        name, turn = intro[b % len(intro)]
        t0 = b * bar
        notes, root = CHORDS[name]
        length = 2 * beat if turn else bar
        keys = rhodes_chord(notes, length * 0.85, 0.42)
        music.add(t0, keys, 0.64)
        send.add(t0, keys, 0.5)
        music.add(t0, pad_chord(notes, length * 0.95, 0.5, attack=0.5 if b == 0 else 0.3, release=0.6), 0.34)
        if b > 0:
            music.add(t0, bass_note(root, beat * 2.2, 0.16))
        if turn:
            g_notes, g_root = CHORDS[turn]
            c = rhodes_chord(g_notes, beat * 1.7, 0.4)
            music.add(t0 + 2 * beat, c, 0.64)
            send.add(t0 + 2 * beat, c, 0.5)
            music.add(t0 + 2 * beat, pad_chord(g_notes, beat * 1.9, 0.5, attack=0.3, release=0.5), 0.34)
            music.add(t0 + 2 * beat, bass_note(g_root, beat * 1.8, 0.18))

    last_bar = int(np.floor((drums_out - 1e-6) / bar))
    for b in range(first_bar, last_bar + 1):
        t0 = b * bar
        name = CYCLE[(b - first_bar) % 4]
        final = b == last_bar
        if final:
            # the turnaround into the ending: ii for two beats, then V (the end chord lands on beat 4)
            name = 'Dm9'
        notes, root = CHORDS[name]
        c1 = rhodes_chord(notes, beat * 1.7, 0.62)
        music.add(t0, c1)
        send.add(t0, c1, 0.32)
        music.add(t0, pad_chord(notes, (2 * beat if final else bar) * 0.95, 0.16, attack=0.6, release=0.8), 1.0)
        music.add(t0, bass_note(root, beat * 1.6, 0.3))
        if final:
            g_notes, g_root = CHORDS['G13sus']
            c3 = rhodes_chord(g_notes, beat * 1.0, 0.5)
            music.add(t0 + 2 * beat, c3)
            send.add(t0 + 2 * beat, c3, 0.4)
            music.add(t0 + 2 * beat, bass_note(g_root, beat * 0.95, 0.3))
        else:
            c2 = rhodes_chord(notes[1:], beat * 0.9, 0.38)
            music.add(t0 + 2.5 * beat, c2)
            send.add(t0 + 2.5 * beat, c2, 0.3)
            music.add(t0 + 2.5 * beat, bass_note(root, beat * 0.8, 0.23))

        # drums: kick on 1 and the and-of-3, snaps on 2 and 4, shaker on the eighths
        for k_beat, v in ((0.0, 0.9), (2.5, 0.62)):
            tk = t0 + k_beat * beat
            if tk < drums_out:
                drums.add(tk, kick(v))
        for s_beat in (1.0, 3.0):
            ts = t0 + s_beat * beat
            if ts < drums_out:
                s = stereo(snap(0.34), 0.08)
                drums.add(ts, s)
                send.add(ts, s, 0.5)
        if b > first_bar:
            for e in range(8):
                te = t0 + e * beat / 2 + (0.018 if e % 2 else 0.0)
                if te < drums_out:
                    drums.add(te, stereo(shaker(0.16 if e % 2 else 0.09), 0.35))
        if b > first_bar + 1:
            for e in (1, 3, 5, 7):
                th = t0 + e * beat / 2 + 0.018
                if th < drums_out:
                    drums.add(th, stereo(hat(0.1), -0.25))

    # ---------------------------------------------------------------- cues
    for cue in cues_doc['cues']:
        t = cue['t']
        kind = cue['type']
        if kind == 'soft_tick':
            s = stereo(tick(0.3, 2100 * 2 ** (cue.get('pitch', 0) / 12)), -0.05)
            fx.add(t, s)
            send.add(t, s, 0.4)
        elif kind == 'card_in':
            i = cue['i']
            s = stereo(card_tap(i, 0.3), (-0.3, 0.3, -0.25, 0.25)[i % 4])
            fx.add(t, s)
            send.add(t, s, 0.35)
        elif kind == 'receipt':
            # the outcome strip drops in: one note of the bar's chord per card, climbing; the same
            # timbre whatever the outcome
            i = cue['i']
            f = midi_hz((76, 79, 83, 86)[i % 4])
            s = stereo(marimba(f, 0.22), (-0.3, 0.3, -0.25, 0.25)[i % 4])
            fx.add(t, s)
            send.add(t, s, 0.7)
            fx.add(t, stereo(tick(0.12, 3200), 0.0))
        elif kind == 'ring_pop':
            f = midi_hz((76, 79, 81, 84, 86)[cue['note'] % 5])
            s = stereo(marimba(f, 0.2 * cue.get('gain', 1.0)), cue.get('pan', 0.0) - 0.1 + 0.05 * (cue['note'] % 5))
            fx.add(t, s)
            send.add(t, s, 0.6)
        elif kind == 'scroll':
            s = scroll_texture(cue['dur'], 0.05 * (0.4 + 0.6 * cue['gain']), cue.get('pan', 0.0), int(t * 100))
            fx.add(t, s)
        elif kind == 'whoosh':
            d = cue['dur']
            if cue.get('down'):
                w = whoosh(d, tuple(cue['pan']), cue['gain'] * 0.42, lo=2400, hi=420, seed=int(t * 100))
            else:
                w = whoosh(d, tuple(cue['pan']), cue['gain'] * 0.42, seed=int(t * 100))
            fx.add(t - 0.08, w)
            send.add(t - 0.08, w, 0.3)
        elif kind == 'window_slide':
            p = cue.get('pan', 0.0)
            w = whoosh(0.7, (p * 1.3, p * 0.8), 0.07, lo=300, hi=1800, seed=int(t * 100) + 5)
            fx.add(t, w)
            send.add(t, w, 0.3)
        elif kind == 'hover_tick':
            fx.add(t, stereo(tick(0.2, 2800), 0.0))
        elif kind == 'pop_open':
            s = stereo(pop(True, bool(cue.get('bright')), 0.3), 0.05)
            fx.add(t, s)
            send.add(t, s, 0.45)
        elif kind == 'pop_close':
            s = stereo(pop(False, True, 0.24), 0.1)
            fx.add(t, s)
            send.add(t, s, 0.3)
        elif kind == 'click':
            fx.add(t - 0.004, stereo(click_sound(0.3), 0.05))
        elif kind == 'modal_open':
            w = whoosh(0.32, (-0.05, 0.05), 0.07, lo=320, hi=2600, seed=41)
            fx.add(t, w)
            b1 = bell(midi_hz(79), 1.1, 0.07)
            b2 = np.pad(bell(midi_hz(86), 1.0, 0.045), (n_of(0.07), 0))
            b2 = np.pad(b2, (0, max(0, len(b1) - len(b2))))[: len(b1)]
            b = stereo(b1, 0.05) + stereo(b2, -0.05)
            fx.add(t + 0.03, b)
            send.add(t + 0.03, b, 0.8)
        elif kind == 'modal_close':
            w = whoosh(0.3, (0.05, -0.05), 0.13, lo=2400, hi=300, seed=43)
            fx.add(t, w)
            fx.add(t + 0.02, stereo(np.sin(TAU * 150 * tvec(0.12)) * np.exp(-tvec(0.12) / 0.03) * 0.16))
        elif kind == 'glass_ping':
            s = stereo(bell(midi_hz(88 + cue.get('pitch', 0)), 1.6, 0.075), 0.15)
            fx.add(t, s)
            send.add(t, s, 1.0)
        elif kind == 'swap':
            fx.add(t, stereo(tick(0.16, 1900), -0.1))
            fx.add(t + 0.01, whoosh(0.22, (-0.2, 0.1), 0.08, lo=600, hi=3200, seed=53))
        elif kind == 'key':
            fx.add(t - 0.003, stereo(key_tap(cue['i'], 0.45), 0.12))
        elif kind == 'toggle':
            s = stereo(switch_click(bool(cue['on']), 0.26), 0.15)
            fx.add(t, s)
            send.add(t, s, 0.3)
        elif kind == 'sweep':
            d = cue['dur'] + 0.5
            tt = tvec(d)
            u = tt / d
            x = band_noise(d, lambda v: 260 * (5200 / 260) ** np.sin(np.pi * 0.85 * v), lambda v: 1.0, 61)
            shape = np.sin(np.pi * np.clip(u, 0, 1)) ** 1.3
            s = stereo(x * shape * 0.22, np.linspace(-0.7, 0.7, len(x)))
            fx.add(t - 0.12, s)
            send.add(t - 0.12, s, 0.5)
            # a low bloom as the frame turns dark
            bloom = pad_chord([45, 52, 57], d * 0.7, 0.18, attack=0.35, release=1.2)
            music.add(t + 0.1, bloom)
        elif kind == 'rise':
            d = cue['dur']
            r = riser(d, 250, 6500, 71) * 0.34
            fx.add(t, stereo(r, 0.0))
            send.add(t, stereo(r), 0.5)
            swell = pad_chord(CHORDS['G13sus'][0], d, 0.32, attack=d * 0.9, release=0.25)
            music.add(t, swell)
        elif kind == 'end_hit':
            notes, root = CHORDS['Cmaj9']
            final = rhodes_chord(notes + [76], 4.0, 0.68)
            music.add(t, final)
            send.add(t, final, 0.55)
            music.add(t, pad_chord(notes + [72], 4.6, 0.42, attack=0.06, release=2.0))
            music.add(t, bass_note(root, 3.6, 0.6))
            tt = tvec(1.2)
            boom = np.sin(TAU * np.cumsum(50 + 55 * np.exp(-tt / 0.06)) / SR) * np.exp(-tt / 0.36) * (1 - np.exp(-tt / 0.003))
            fx.add(t, stereo(np.tanh(2.0 * boom) * 0.19))
            sh = layer(stereo(bell(midi_hz(91), 2.6, 0.05), 0.2), stereo(bell(midi_hz(96), 2.4, 0.025), -0.2))
            fx.add(t + 0.05, sh)
            send.add(t + 0.05, sh, 1.0)
        else:
            raise ValueError(f'unknown cue type {kind!r}')

    # ---------------------------------------------------------------- mix
    ir = make_ir()
    wet = convolve(send.buf, ir)
    # a gentle presence shelf on the keys bus: +4 dB from ~3 kHz up
    shelf = lambda f: 1 + 0.58 * (1 - 1 / np.sqrt(1 + (f / 3000) ** 4))
    for side in (0, 1):
        music.buf[side] = fft_filter(music.buf[side], shelf)
    stems = {'music': music.buf * 0.48, 'drums': drums.buf * 0.55, 'fx': fx.buf * 1.6, 'wet': wet * 0.2}
    if STEMS_DIR:
        for name, x in stems.items():
            write_wav(f'{STEMS_DIR}/{name}.wav', x[:, : n_of(dur)] * 0.5)
    mix = sum(stems.values())
    for side in (0, 1):
        mix[side] = fft_filter(mix[side], highpass_resp(32, 4))

    # gentle glue: soft saturation of the sum, then a smooth peak limiter with look-ahead
    mix = np.tanh(mix * 1.15) / 1.15
    n_total = n_of(dur)
    mix = mix[:, :n_total]
    # fade the very end so the loop point (X replays the clip) is silent
    tail = n_of(1.2)
    mix[:, -tail:] *= np.linspace(1, 0, tail) ** 1.5
    mix[:, : n_of(0.004)] *= np.linspace(0, 1, n_of(0.004))
    return limiter(mix, ceiling=0.5)


def limiter(x, ceiling=0.5, look=0.004, release=0.12):
    """Look-ahead peak limiter: gain follows the windowed peak with a smooth release."""
    peak = np.max(np.abs(x), axis=0)
    la = n_of(look)
    # windowed max over the look-ahead window
    pad = np.concatenate([peak, np.zeros(la)])
    win_max = np.maximum.reduce([pad[k : k + len(peak)] for k in range(0, la, max(1, la // 16))])
    target = np.minimum(1.0, ceiling / np.maximum(win_max, 1e-9))
    # smooth: instant attack (already looked ahead), exponential release
    a = np.exp(-1 / (release * SR))
    g = np.empty_like(target)
    cur = 1.0
    for i in range(len(target)):
        v = target[i]
        cur = v if v < cur else v + (cur - v) * a
        g[i] = cur
    return x * g


def write_wav(path, x):
    """24-bit PCM, stereo, 48 kHz."""
    x = np.clip(x, -1, 1)
    pcm = np.round(x.T * 8388607).astype('<i4').reshape(-1)
    raw = pcm.view(np.uint8).reshape(-1, 4)[:, :3]
    with wave.open(path, 'wb') as w:
        w.setnchannels(2)
        w.setsampwidth(3)
        w.setframerate(SR)
        w.writeframes(raw.tobytes())


def main():
    global STEMS_DIR
    cues_path, out_path = sys.argv[1], sys.argv[2]
    if '--stems' in sys.argv:
        STEMS_DIR = sys.argv[sys.argv.index('--stems') + 1]
    with open(cues_path) as f:
        doc = json.load(f)
    mix = build(doc)
    write_wav(out_path, mix)
    peak = np.max(np.abs(mix))
    rms = np.sqrt(np.mean(mix**2))
    print(f'soundtrack: {mix.shape[1] / SR:.2f}s peak {20 * np.log10(peak):.1f} dBFS rms {20 * np.log10(rms):.1f} dBFS')


if __name__ == '__main__':
    main()
