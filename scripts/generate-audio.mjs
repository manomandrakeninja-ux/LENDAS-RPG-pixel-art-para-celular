#!/usr/bin/env node
/**
 * LENDAS — Offline DSP Audio & Medieval Music Synthesizer
 * Generates compact, warm, tactile 16-bit PCM WAV assets under public/assets/audio/
 * using physical modeling (Karplus-Strong harp/lute, breathy wooden flute, bowed strings,
 * brass horns, modal metallic impacts, frame drums, and circular-folded room reverb).
 *
 * Run: node scripts/generate-audio.mjs
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'public', 'assets', 'audio');
const SFX_DIR = path.join(OUT_DIR, 'sfx');

const SFX_SR = 22050;
const BGM_SR = 14700;
const AMB_SR = 16000;

// ---------- Deterministic PRNG ----------
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- Music Pitch Helpers ----------
const NOTE_MAP = {
  C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4,
  F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11
};

function noteFreq(name) {
  const m = /^([A-G][#b]?)(-?\d+)$/.exec(name);
  if (!m) throw new Error(`Invalid note: ${name}`);
  const midi = (Number(m[2]) + 1) * 12 + NOTE_MAP[m[1]];
  return 440 * 2 ** ((midi - 69) / 12);
}

// ---------- Biquad Filter (Audio EQ Cookbook) ----------
function biquadFilter(input, sr, type, cutoff, q = 0.707) {
  const out = new Float64Array(input.length);
  const w0 = (2 * Math.PI * Math.max(20, Math.min(sr * 0.45, cutoff))) / sr;
  const cos = Math.cos(w0);
  const sin = Math.sin(w0);
  const alpha = sin / (2 * Math.max(0.1, q));

  let b0, b1, b2, a0, a1, a2;
  if (type === 'lowpass') {
    b0 = (1 - cos) / 2;
    b1 = 1 - cos;
    b2 = (1 - cos) / 2;
    a0 = 1 + alpha;
    a1 = -2 * cos;
    a2 = 1 - alpha;
  } else if (type === 'highpass') {
    b0 = (1 + cos) / 2;
    b1 = -(1 + cos);
    b2 = (1 + cos) / 2;
    a0 = 1 + alpha;
    a1 = -2 * cos;
    a2 = 1 - alpha;
  } else if (type === 'bandpass') {
    b0 = alpha;
    b1 = 0;
    b2 = -alpha;
    a0 = 1 + alpha;
    a1 = -2 * cos;
    a2 = 1 - alpha;
  } else {
    return Float64Array.from(input);
  }

  b0 /= a0; b1 /= a0; b2 /= a0; a1 /= a0; a2 /= a0;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < input.length; i++) {
    const x0 = input[i];
    const y0 = b0 * x0 + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    out[i] = y0;
    x2 = x1; x1 = x0;
    y2 = y1; y1 = y0;
  }
  return out;
}

// ---------- Warm Acoustic Room Reverb (Schroeder Comb + Allpass) ----------
function addRoomReverb(buf, sr, wet = 0.22, decay = 0.52) {
  const n = buf.length;
  const combDelays = [0.0297, 0.0371, 0.0411, 0.0437].map((s) => Math.max(16, Math.round(s * sr)));
  const apDelays = [0.0051, 0.0017].map((s) => Math.max(8, Math.round(s * sr)));
  const wetBuf = new Float64Array(n);

  for (let c = 0; c < combDelays.length; c++) {
    const d = combDelays[c];
    const fb = decay * (0.92 + c * 0.02);
    const delayLine = new Float64Array(d);
    let idx = 0;
    let lp = 0;
    for (let i = 0; i < n; i++) {
      const delayed = delayLine[idx];
      // Warm damping inside comb loop so reverb tail sounds wooden, not metallic
      lp = 0.62 * delayed + 0.38 * lp;
      delayLine[idx] = buf[i] + lp * fb;
      wetBuf[i] += delayed * 0.25;
      idx = (idx + 1) % d;
    }
  }

  // Two cascaded allpass diffusers
  let diffused = wetBuf;
  for (const d of apDelays) {
    const next = new Float64Array(n);
    const line = new Float64Array(d);
    let idx = 0;
    const g = 0.5;
    for (let i = 0; i < n; i++) {
      const x = diffused[i];
      const dl = line[idx];
      const y = -g * x + dl;
      line[idx] = x + g * dl;
      next[i] = y;
      idx = (idx + 1) % d;
    }
    diffused = next;
  }

  const out = new Float64Array(n);
  const dry = 1 - wet * 0.35;
  for (let i = 0; i < n; i++) {
    out[i] = buf[i] * dry + diffused[i] * wet;
  }
  return out;
}

// ---------- Circular Loop Folding (Zero-Seam Seamless Loops) ----------
function foldSeamlessLoop(extended, loopSamples) {
  const out = new Float64Array(loopSamples);
  for (let i = 0; i < loopSamples; i++) out[i] = extended[i];
  for (let i = loopSamples; i < extended.length; i++) {
    out[i % loopSamples] += extended[i];
  }
  // Tiny 48-sample edge smoothing to prevent any micro-click at sample 0
  const fade = Math.min(48, Math.floor(loopSamples / 16));
  const avgEdge = 0.5 * (out[0] + out[loopSamples - 1]);
  for (let i = 0; i < fade; i++) {
    const t = i / fade;
    out[i] = avgEdge * (1 - t) + out[i] * t;
    out[loopSamples - 1 - i] = avgEdge * (1 - t) + out[loopSamples - 1 - i] * t;
  }
  return out;
}

// ---------- Mix Utility ----------
function mixInto(dest, src, startSample, gain = 1.0) {
  const len = dest.length;
  for (let i = 0; i < src.length; i++) {
    const idx = startSample + i;
    if (idx >= 0 && idx < len) dest[idx] += src[i] * gain;
  }
}

// ---------- Mastering: DC Block + Soft Limiter + Peak Normalize ----------
function masterBuffer(buf, sr, targetPeak = 0.84, trimFadeOutMs = 0) {
  // 1. DC-block highpass at 24 Hz
  let x1 = 0, y1 = 0;
  const R = 1 - (2 * Math.PI * 24) / sr;
  const clean = new Float64Array(buf.length);
  for (let i = 0; i < buf.length; i++) {
    const x0 = buf[i];
    const y0 = x0 - x1 + R * y1;
    clean[i] = y0;
    x1 = x0; y1 = y0;
  }

  // 2. Gentle warm soft-clipping before peak scaling
  let peak = 0;
  for (let i = 0; i < clean.length; i++) {
    const v = Math.abs(clean[i]);
    if (v > peak) peak = v;
  }
  if (peak < 1e-6) return clean;

  // Apply mild saturation only if dynamic peaks exceed 1.15x average headroom
  const drive = peak > 1.0 ? 1.0 / peak * 1.15 : 1.0;
  let postPeak = 0;
  for (let i = 0; i < clean.length; i++) {
    const s = Math.tanh(clean[i] * drive * 1.15) / Math.tanh(1.15);
    clean[i] = s;
    const av = Math.abs(s);
    if (av > postPeak) postPeak = av;
  }

  const scale = postPeak > 1e-6 ? targetPeak / postPeak : 1;
  for (let i = 0; i < clean.length; i++) clean[i] *= scale;

  // Optional clean fade-out at end of one-shot SFX so zero trailing click
  if (trimFadeOutMs > 0) {
    const fSamples = Math.min(clean.length, Math.round((trimFadeOutMs / 1000) * sr));
    const start = clean.length - fSamples;
    for (let i = 0; i < fSamples; i++) {
      const env = 0.5 * (1 + Math.cos((Math.PI * i) / fSamples));
      clean[start + i] *= env;
    }
  } else if (trimFadeOutMs === -1) {
    // Seamless loop boundary weld AFTER DC-block/limiter so sample[0] === sample[N-1]
    const n = clean.length;
    const fade = Math.min(64, Math.floor(n / 16));
    const target = 0.5 * (clean[0] + clean[n - 1]);
    for (let i = 0; i < fade; i++) {
      const w = 0.5 * (1 - Math.cos((Math.PI * i) / fade));
      clean[i] = target * (1 - w) + clean[i] * w;
      clean[n - 1 - i] = target * (1 - w) + clean[n - 1 - i] * w;
    }
  }
  return clean;
}

// ---------- WAV 16-bit Mono Encoder ----------
function writeWav(filePath, samples, sr) {
  const numSamples = samples.length;
  const dataSize = numSamples * 2;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16); // PCM chunk size
  buf.writeUInt16LE(1, 20);  // AudioFormat = PCM
  buf.writeUInt16LE(1, 22);  // NumChannels = 1 (mono)
  buf.writeUInt32LE(sr, 24);
  buf.writeUInt32LE(sr * 2, 28); // ByteRate
  buf.writeUInt16LE(2, 32);  // BlockAlign
  buf.writeUInt16LE(16, 34); // BitsPerSample
  buf.write('data', 36);
  buf.writeUInt32LE(dataSize, 40);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    buf.writeInt16LE(Math.round(clamped * 32767), offset);
    offset += 2;
  }
  fs.writeFileSync(filePath, buf);
  return buf.length;
}

// =========================================================================
// PHYSICAL MODELING INSTRUMENTS (Medieval Harp, Lute, Flute, Strings, Horn)
// =========================================================================

/** Karplus-Strong plucked string with fractional delay & wooden body warmth. */
function synthPluck(freq, duration, sr, rand, { brightness = 0.55, decay = 0.994, bodyMix = 0.25 } = {}) {
  const n = Math.round(duration * sr);
  const out = new Float64Array(n);
  const exactDelay = sr / Math.max(40, freq);
  const N = Math.max(2, Math.floor(exactDelay));
  const frac = exactDelay - N;
  const ring = new Float64Array(N + 2);

  // Filtered noise + gentle sine pluck excitation (warm finger attack)
  let prev = 0;
  for (let i = 0; i < N; i++) {
    const white = rand() * 2 - 1;
    prev = brightness * white + (1 - brightness) * prev;
    const harmonic = Math.sin((2 * Math.PI * i) / N) * 0.45 + Math.sin((4 * Math.PI * i) / N) * 0.18;
    ring[i] = prev * 0.72 + harmonic * 0.35;
  }

  let idx = 0;
  let lastOut = 0;
  const damp = Math.min(0.9985, decay);
  const attackSamples = Math.max(8, Math.round(0.004 * sr));
  const releaseSamples = Math.max(32, Math.round(0.04 * sr));

  for (let i = 0; i < n; i++) {
    const nextIdx = (idx + 1) % N;
    // Fractional interpolation for accurate musical tuning
    const s0 = ring[idx];
    const s1 = ring[nextIdx];
    const interp = s0 * (1 - frac) + s1 * frac;
    // Low-pass averaging damping filter
    const filtered = damp * (0.52 * interp + 0.48 * lastOut);
    lastOut = filtered;
    ring[idx] = filtered;
    idx = nextIdx;

    // Gentle wooden soundboard resonance body
    const body = bodyMix * Math.sin(2 * Math.PI * freq * (i / sr)) * Math.exp(-i / (sr * 0.35));
    let env = 1;
    if (i < attackSamples) env = i / attackSamples;
    else if (i > n - releaseSamples) env = (n - i) / releaseSamples;
    out[i] = (interp + body) * env;
  }
  return out;
}

/** Warm breathy medieval wooden flute / recorder with expressive vibrato. */
function synthFlute(freq, duration, sr, rand, { vibratoHz = 4.9, vibratoDepth = 0.0085, breath = 0.065 } = {}) {
  const n = Math.round(duration * sr);
  const raw = new Float64Array(n);
  const noise = new Float64Array(n);
  let phase = 0;
  const att = Math.max(16, Math.round(0.065 * sr));
  const rel = Math.max(32, Math.round(0.095 * sr));

  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const vibRamp = Math.min(1, Math.max(0, (t - 0.11) / 0.22));
    const f = freq * (1 + Math.sin(2 * Math.PI * vibratoHz * t) * vibratoDepth * vibRamp);
    phase += (2 * Math.PI * f) / sr;

    let env = 1;
    if (i < att) env = Math.sin((Math.PI * 0.5 * i) / att);
    else if (i > n - rel) env = Math.sin((Math.PI * 0.5 * (n - i)) / rel);

    // Subtle soft chiff at attack
    const chiff = Math.exp(-t * 28) * 0.16;
    raw[i] = (
      Math.sin(phase) * 0.78 +
      Math.sin(phase * 2) * 0.19 +
      Math.sin(phase * 3) * 0.055 +
      Math.sin(phase * 4) * 0.015
    ) * env;
    noise[i] = (rand() * 2 - 1) * (breath * env + chiff);
  }
  const breathFilt = biquadFilter(noise, sr, 'bandpass', Math.min(sr * 0.4, freq * 2.1), 1.8);
  for (let i = 0; i < n; i++) raw[i] += breathFilt[i];
  return raw;
}

/** Warm medieval bowed cello/strings ensemble pad. */
function synthStrings(freq, duration, sr, { cutoff = 1050, attack = 0.18, release = 0.25 } = {}) {
  const n = Math.round(duration * sr);
  const raw = new Float64Array(n);
  const detunes = [0.9975, 1.0, 1.0028];
  const phases = [0, 0.7, 1.9];
  const att = Math.max(16, Math.round(attack * sr));
  const rel = Math.max(32, Math.round(release * sr));

  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const vib = 1 + Math.sin(2 * Math.PI * 4.6 * t) * 0.0035;
    let sum = 0;
    for (let v = 0; v < detunes.length; v++) {
      phases[v] += (freq * detunes[v] * vib) / sr;
      if (phases[v] >= 1) phases[v] -= 1;
      // Softened sawtooth (triangle-saw hybrid for cello warmth)
      const saw = phases[v] * 2 - 1;
      const tri = 4 * Math.abs(phases[v] - 0.5) - 1;
      sum += saw * 0.58 + tri * 0.42;
    }
    let env = 1;
    if (i < att) env = (i / att) ** 1.3;
    else if (i > n - rel) env = ((n - i) / rel) ** 1.3;
    raw[i] = (sum / detunes.length) * env;
  }
  return biquadFilter(raw, sr, 'lowpass', cutoff, 0.8);
}

/** Bold medieval brass horn (for boss theme, fanfares, nightfall). */
function synthHorn(freq, duration, sr, { brightness = 1.0 } = {}) {
  const n = Math.round(duration * sr);
  const raw = new Float64Array(n);
  let phase = 0;
  const att = Math.max(16, Math.round(0.055 * sr));
  const rel = Math.max(32, Math.round(0.11 * sr));

  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const vib = 1 + Math.sin(2 * Math.PI * 5.1 * t) * 0.004 * Math.min(1, t * 4);
    phase += (2 * Math.PI * freq * vib) / sr;
    let env = 1;
    if (i < att) env = i / att;
    else if (i > n - rel) env = (n - i) / rel;
    const br = Math.min(1, t / 0.09) * brightness;
    // Additive brass harmonics with opening bloom
    raw[i] = (
      Math.sin(phase) * 0.65 +
      Math.sin(phase * 2) * (0.42 * br) +
      Math.sin(phase * 3) * (0.28 * br) +
      Math.sin(phase * 4) * (0.16 * br) +
      Math.sin(phase * 5) * (0.08 * br)
    ) * env * 0.72;
  }
  return biquadFilter(raw, sr, 'lowpass', Math.min(sr * 0.42, freq * 5.2), 0.9);
}

/** Frame drum (bodhran) or heavy war drum (taiko). */
function synthDrum(sr, rand, { fStart = 145, fEnd = 58, duration = 0.26, punch = 0.35 } = {}) {
  const n = Math.round(duration * sr);
  const out = new Float64Array(n);
  const clickNoise = new Float64Array(n);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const f = fEnd + (fStart - fEnd) * Math.exp(-t * 26);
    phase += (2 * Math.PI * f) / sr;
    const env = Math.exp(-t * (duration > 0.32 ? 6.5 : 13.5)) * Math.min(1, t / 0.003);
    out[i] = (Math.sin(phase) * 0.85 + Math.sin(phase * 1.52) * 0.18) * env;
    clickNoise[i] = (rand() * 2 - 1) * Math.exp(-t * 65) * punch;
  }
  const beater = biquadFilter(clickNoise, sr, 'bandpass', 650, 1.2);
  for (let i = 0; i < n; i++) out[i] += beater[i];
  return out;
}

/** Soft tambourine / shaker tap. */
function synthShaker(sr, rand, duration = 0.09, bright = 4600) {
  const n = Math.round(duration * sr);
  const noise = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const env = Math.min(1, t / 0.004) * Math.exp(-t * 36);
    noise[i] = (rand() * 2 - 1) * env;
  }
  return biquadFilter(noise, sr, 'highpass', Math.min(sr * 0.42, bright), 0.9);
}

// =========================================================================
// 1. BGM COMPOSITIONS (Seamless Circular-Folded Loops)
// =========================================================================

function generateBgmVillage() {
  const sr = BGM_SR;
  const rand = mulberry32(1001);
  const bpm = 84;
  const beat = 60 / bpm;
  const bars = 4;
  const loopDur = bars * 4 * beat; // 11.4285s
  const loopSamples = Math.round(loopDur * sr);
  const tailSamples = Math.round(2.0 * sr);
  const buf = new Float64Array(loopSamples + tailSamples);

  // Chords: Gmaj -> Em7 -> Cmaj9 -> Dsus4/D (Warm sunlit medieval village)
  const chords = [
    { bass: 'G2', arp: ['G3', 'B3', 'D4', 'G4', 'D4', 'B3', 'D4', 'G4'], lute: ['G3', 'B3', 'D4'] },
    { bass: 'E2', arp: ['E3', 'B3', 'E4', 'G4', 'E4', 'B3', 'D4', 'G4'], lute: ['E3', 'G3', 'B3'] },
    { bass: 'C2', arp: ['C3', 'G3', 'C4', 'E4', 'D4', 'C4', 'G3', 'E4'], lute: ['C3', 'E3', 'G3'] },
    { bass: 'D2', arp: ['D3', 'A3', 'D4', 'G4', 'F#4', 'D4', 'A3', 'D4'], lute: ['D3', 'A3', 'F#4'] }
  ];

  // Warm lyrical wooden flute melody [beatOffset, note, durBeats, vel]
  const fluteNotes = [
    // Bar 1 (G)
    [0.0, 'B4', 1.4, 0.22], [1.5, 'D5', 0.5, 0.20], [2.0, 'G5', 1.0, 0.24], [3.0, 'F#5', 0.5, 0.20], [3.5, 'D5', 0.5, 0.19],
    // Bar 2 (Em7)
    [4.0, 'E5', 1.5, 0.23], [5.5, 'D5', 0.5, 0.19], [6.0, 'B4', 1.4, 0.21], [7.5, 'A4', 0.5, 0.18],
    // Bar 3 (Cmaj9)
    [8.0, 'G4', 0.75, 0.20], [8.75, 'A4', 0.25, 0.18], [9.0, 'B4', 1.0, 0.22], [10.0, 'C5', 1.0, 0.23], [11.0, 'E5', 1.0, 0.23],
    // Bar 4 (Dsus4 -> D)
    [12.0, 'D5', 1.5, 0.23], [13.5, 'C5', 0.5, 0.19], [14.0, 'A4', 1.7, 0.21]
  ];

  for (let b = 0; b < bars; b++) {
    const barStart = b * 4 * beat;
    const ch = chords[b];

    // Warm cello drone per bar
    const cello = synthStrings(noteFreq(ch.bass), 4.25 * beat, sr, { cutoff: 620, attack: 0.22, release: 0.35 });
    mixInto(buf, cello, Math.round(barStart * sr), 0.28);

    // Subtle fifth string halo
    const pad = synthStrings(noteFreq(ch.lute[1]), 4.15 * beat, sr, { cutoff: 900, attack: 0.35, release: 0.45 });
    mixInto(buf, pad, Math.round(barStart * sr), 0.11);

    // Flowing Celtic Harp 8th-note arpeggios
    for (let step = 0; step < 8; step++) {
      const t = barStart + step * 0.5 * beat;
      const accent = step === 0 ? 0.26 : step === 4 ? 0.22 : 0.17;
      const harp = synthPluck(noteFreq(ch.arp[step]), 1.35, sr, rand, { brightness: 0.58, decay: 0.9955, bodyMix: 0.22 });
      mixInto(buf, harp, Math.round(t * sr), accent);
    }

    // Medieval Lute warm chord strums on beats 1 & 3 (plus gentle upbeat strum on 3.5)
    for (const strumBeat of [0, 2.0, 3.5]) {
      const vol = strumBeat === 0 ? 0.15 : strumBeat === 2.0 ? 0.12 : 0.08;
      ch.lute.forEach((nName, idx) => {
        const t = barStart + strumBeat * beat + idx * 0.022;
        const lute = synthPluck(noteFreq(nName), 0.85, sr, rand, { brightness: 0.38, decay: 0.992, bodyMix: 0.32 });
        mixInto(buf, lute, Math.round(t * sr), vol);
      });
    }

    // Soft hearth percussion (gentle bodhran on beat 1 & 3, whisper shaker on offbeats)
    mixInto(buf, synthDrum(sr, rand, { fStart: 120, fEnd: 56, duration: 0.22, punch: 0.18 }), Math.round(barStart * sr), 0.16);
    mixInto(buf, synthDrum(sr, rand, { fStart: 138, fEnd: 68, duration: 0.18, punch: 0.14 }), Math.round((barStart + 2 * beat) * sr), 0.11);
    for (let s = 1; s < 8; s += 2) {
      mixInto(buf, synthShaker(sr, rand, 0.06, 3800), Math.round((barStart + s * 0.5 * beat) * sr), 0.045);
    }
  }

  for (const [bOff, nName, durB, vel] of fluteNotes) {
    const fl = synthFlute(noteFreq(nName), durB * beat + 0.08, sr, rand, { vibratoHz: 4.8, vibratoDepth: 0.008, breath: 0.055 });
    mixInto(buf, fl, Math.round(bOff * beat * sr), vel);
  }

  const reverbed = addRoomReverb(buf, sr, 0.26, 0.54);
  const looped = foldSeamlessLoop(reverbed, loopSamples);
  return { samples: masterBuffer(looped, sr, 0.66, -1), sr };
}

function generateBgmExplore() {
  const sr = BGM_SR;
  const rand = mulberry32(2002);
  const bpm = 96;
  const beat = 60 / bpm;
  const bars = 4;
  const loopDur = bars * 4 * beat; // 10.0s
  const loopSamples = Math.round(loopDur * sr);
  const tailSamples = Math.round(1.9 * sr);
  const buf = new Float64Array(loopSamples + tailSamples);

  // Heroic D Dorian progression: Dm -> C -> Bbmaj7 -> Am7
  const chords = [
    { bass: 'D2', fifth: 'A3', arp: ['D3', 'A3', 'D4', 'F4', 'A4', 'F4', 'D4', 'A3'] },
    { bass: 'C2', fifth: 'G3', arp: ['C3', 'G3', 'C4', 'E4', 'G4', 'E4', 'C4', 'G3'] },
    { bass: 'Bb1', fifth: 'F3', arp: ['Bb2', 'F3', 'Bb3', 'D4', 'F4', 'D4', 'A3', 'F3'] },
    { bass: 'A1', fifth: 'E3', arp: ['A2', 'E3', 'A3', 'C4', 'E4', 'C4', 'A3', 'G3'] }
  ];

  // Adventurous flute lead
  const lead = [
    [0.0, 'D5', 1.0, 0.22], [1.0, 'F5', 0.5, 0.21], [1.5, 'A5', 1.5, 0.24], [3.0, 'G5', 1.0, 0.21],
    [4.0, 'E5', 1.0, 0.21], [5.0, 'G5', 1.0, 0.22], [6.0, 'C5', 1.5, 0.20], [7.5, 'D5', 0.5, 0.19],
    [8.0, 'F5', 1.25, 0.23], [9.25, 'E5', 0.25, 0.18], [9.5, 'D5', 1.0, 0.21], [10.5, 'C5', 0.5, 0.19], [11.0, 'D5', 1.0, 0.21],
    [12.0, 'E5', 1.5, 0.23], [13.5, 'D5', 0.5, 0.20], [14.0, 'C5', 1.0, 0.20], [15.0, 'A4', 0.9, 0.19]
  ];

  for (let b = 0; b < bars; b++) {
    const barStart = b * 4 * beat;
    const ch = chords[b];

    // Bowed string bed (root + open fifth)
    mixInto(buf, synthStrings(noteFreq(ch.bass), 4.2 * beat, sr, { cutoff: 760, attack: 0.18, release: 0.3 }), Math.round(barStart * sr), 0.26);
    mixInto(buf, synthStrings(noteFreq(ch.fifth), 4.2 * beat, sr, { cutoff: 1100, attack: 0.25, release: 0.35 }), Math.round(barStart * sr), 0.15);

    // Lute traveling arpeggio
    for (let s = 0; s < 8; s++) {
      const t = barStart + s * 0.5 * beat;
      const gain = (s % 2 === 0) ? 0.23 : 0.16;
      const lute = synthPluck(noteFreq(ch.arp[s]), 1.05, sr, rand, { brightness: 0.48, decay: 0.9935, bodyMix: 0.28 });
      mixInto(buf, lute, Math.round(t * sr), gain);
    }

    // Adventurous Bodhran rhythm: 1, 2.5, 3, 4.5 (syncopated march)
    mixInto(buf, synthDrum(sr, rand, { fStart: 138, fEnd: 58, duration: 0.24, punch: 0.28 }), Math.round(barStart * sr), 0.24);
    mixInto(buf, synthDrum(sr, rand, { fStart: 155, fEnd: 74, duration: 0.16, punch: 0.22 }), Math.round((barStart + 1.5 * beat) * sr), 0.15);
    mixInto(buf, synthDrum(sr, rand, { fStart: 132, fEnd: 56, duration: 0.22, punch: 0.25 }), Math.round((barStart + 2.0 * beat) * sr), 0.21);
    mixInto(buf, synthDrum(sr, rand, { fStart: 165, fEnd: 82, duration: 0.14, punch: 0.20 }), Math.round((barStart + 3.5 * beat) * sr), 0.14);

    for (let s = 0; s < 8; s++) {
      mixInto(buf, synthShaker(sr, rand, 0.055, 4200), Math.round((barStart + s * 0.5 * beat) * sr), s % 2 === 1 ? 0.065 : 0.035);
    }
  }

  for (const [bOff, nName, durB, vel] of lead) {
    const fl = synthFlute(noteFreq(nName), durB * beat + 0.06, sr, rand, { vibratoHz: 5.2, vibratoDepth: 0.0085, breath: 0.06 });
    mixInto(buf, fl, Math.round(bOff * beat * sr), vel);
  }

  const reverbed = addRoomReverb(buf, sr, 0.24, 0.50);
  const looped = foldSeamlessLoop(reverbed, loopSamples);
  return { samples: masterBuffer(looped, sr, 0.67, -1), sr };
}

function generateBgmBoss() {
  const sr = BGM_SR;
  const rand = mulberry32(3003);
  const bpm = 120;
  const beat = 60 / bpm;
  const bars = 4;
  const loopDur = bars * 4 * beat; // 8.0s
  const loopSamples = Math.round(loopDur * sr);
  const tailSamples = Math.round(1.6 * sr);
  const buf = new Float64Array(loopSamples + tailSamples);

  // Driving D Minor battle ostinato: Dm -> Bb -> Gm -> A7
  const ostinato = [
    ['D2', 'D2', 'F2', 'D2', 'A2', 'G2', 'F2', 'E2'],
    ['Bb1', 'Bb1', 'D2', 'Bb1', 'F2', 'E2', 'D2', 'C2'],
    ['G1', 'G1', 'Bb1', 'G1', 'D2', 'C2', 'Bb1', 'A1'],
    ['A1', 'A1', 'C#2', 'A1', 'E2', 'G2', 'F2', 'E2']
  ];

  const harpUrgent = [
    ['D4', 'F4', 'A4', 'D5', 'A4', 'F4', 'E4', 'F4'],
    ['Bb3', 'D4', 'F4', 'Bb4', 'F4', 'D4', 'C4', 'D4'],
    ['G3', 'Bb3', 'D4', 'G4', 'D4', 'Bb3', 'A3', 'Bb3'],
    ['A3', 'C#4', 'E4', 'A4', 'G4', 'E4', 'C#4', 'E4']
  ];

  // Epic brass war horn motif
  const horns = [
    [0.0, 'D4', 1.4, 0.28], [1.5, 'F4', 0.5, 0.24], [2.0, 'A4', 1.5, 0.30], [3.5, 'G4', 0.5, 0.24],
    [4.0, 'F4', 1.5, 0.27], [5.5, 'E4', 0.5, 0.24], [6.0, 'D4', 1.8, 0.28],
    [8.0, 'G4', 1.2, 0.29], [9.5, 'A4', 0.5, 0.26], [10.0, 'Bb4', 1.5, 0.31], [11.5, 'A4', 0.5, 0.26],
    [12.0, 'A4', 1.5, 0.30], [13.5, 'G4', 0.5, 0.25], [14.0, 'E4', 1.7, 0.28]
  ];

  for (let b = 0; b < bars; b++) {
    const barStart = b * 4 * beat;

    // Driving spiccato bass strings + dark drone
    mixInto(buf, synthStrings(noteFreq(ostinato[b][0]), 4.05 * beat, sr, { cutoff: 950, attack: 0.08, release: 0.16 }), Math.round(barStart * sr), 0.25);

    for (let s = 0; s < 8; s++) {
      const t = barStart + s * 0.5 * beat;
      // Spiccato string pulse
      const st = synthStrings(noteFreq(ostinato[b][s]), 0.42 * beat, sr, { cutoff: 1450, attack: 0.012, release: 0.07 });
      mixInto(buf, st, Math.round(t * sr), s % 2 === 0 ? 0.28 : 0.20);

      // Urgent lute/harp arpeggio
      const hp = synthPluck(noteFreq(harpUrgent[b][s]), 0.55, sr, rand, { brightness: 0.68, decay: 0.991, bodyMix: 0.16 });
      mixInto(buf, hp, Math.round(t * sr), 0.15);
    }

    // War Taiko & Battle Percussion
    for (const [off, fS, fE, vol] of [
      [0.0, 128, 48, 0.36],
      [0.75, 140, 56, 0.20],
      [1.5, 132, 52, 0.26],
      [2.0, 118, 46, 0.34],
      [3.0, 150, 62, 0.28],
      [3.5, 136, 54, 0.24]
    ]) {
      mixInto(buf, synthDrum(sr, rand, { fStart: fS, fEnd: fE, duration: 0.26, punch: 0.42 }), Math.round((barStart + off * beat) * sr), vol);
    }
    // Sharp metallic rim/shaker accents on beats 2 & 4
    for (const off of [1.0, 2.5, 3.0, 3.75]) {
      mixInto(buf, synthShaker(sr, rand, 0.07, 2900), Math.round((barStart + off * beat) * sr), 0.13);
    }
  }

  for (const [bOff, nName, durB, vel] of horns) {
    const h = synthHorn(noteFreq(nName), durB * beat + 0.06, sr, { brightness: 0.95 });
    mixInto(buf, h, Math.round(bOff * beat * sr), vel);
  }

  const reverbed = addRoomReverb(buf, sr, 0.20, 0.45);
  const looped = foldSeamlessLoop(reverbed, loopSamples);
  return { samples: masterBuffer(looped, sr, 0.70, -1), sr };
}

// =========================================================================
// 2. CAMPFIRE CRACKLE AMBIENCE (Seamless Loop)
// =========================================================================

function generateCampfireAmbience() {
  const sr = AMB_SR;
  const rand = mulberry32(4004);
  const loopDur = 4.0;
  const loopSamples = Math.round(loopDur * sr);
  const tailSamples = Math.round(0.4 * sr);
  const buf = new Float64Array(loopSamples + tailSamples);

  // Warm hearth flame rumble (modulated pink-ish low noise)
  const rawNoise = new Float64Array(buf.length);
  let p0 = 0, p1 = 0, p2 = 0;
  for (let i = 0; i < buf.length; i++) {
    const w = rand() * 2 - 1;
    p0 = 0.99 * p0 + 0.01 * w;
    p1 = 0.95 * p1 + 0.05 * w;
    p2 = 0.80 * p2 + 0.20 * w;
    const t = i / sr;
    const flicker = 0.72 + 0.20 * Math.sin(2 * Math.PI * 0.5 * t) + 0.12 * Math.sin(2 * Math.PI * 1.25 * t + 1.1);
    rawNoise[i] = (p0 * 2.2 + p1 * 1.1 + p2 * 0.35) * flicker;
  }
  const rumble = biquadFilter(rawNoise, sr, 'bandpass', 115, 0.65);
  for (let i = 0; i < buf.length; i++) buf[i] += rumble[i] * 0.62;

  // Stochastic cozy wood pops & crisp ember crackles
  const numCrackles = 52;
  for (let c = 0; c < numCrackles; c++) {
    const start = Math.floor(rand() * loopSamples);
    const isPop = rand() < 0.28;
    const dur = isPop ? 0.026 : 0.011;
    const n = Math.round(dur * sr);
    const snap = new Float64Array(n);
    const freq = isPop ? 900 + rand() * 900 : 2200 + rand() * 3400;
    let ph = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      ph += (2 * Math.PI * freq * Math.exp(-t * 18)) / sr;
      const env = Math.exp(-t * (isPop ? 140 : 320));
      snap[i] = ((rand() * 2 - 1) * 0.65 + Math.sin(ph) * 0.55) * env;
    }
    const filt = biquadFilter(snap, sr, 'bandpass', Math.min(sr * 0.42, freq), 1.6);
    mixInto(buf, filt, start, isPop ? 0.38 + rand() * 0.25 : 0.20 + rand() * 0.22);
  }

  const looped = foldSeamlessLoop(buf, loopSamples);
  return { samples: masterBuffer(looped, sr, 0.62, -1), sr };
}

// =========================================================================
// 3. TACTILE MEDIEVAL RPG SFX (30 Synthesized WAVs at 22,050 Hz)
// =========================================================================

function buildSfxCatalog() {
  const sr = SFX_SR;

  return {
    // --- COMBAT ---
    'sfx-swing': () => {
      const rand = mulberry32(101);
      const n = Math.round(0.21 * sr);
      const noise = new Float64Array(n);
      const tonal = new Float64Array(n);
      let ph = 0;
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        const env = Math.sin(Math.min(1, t / 0.055) * Math.PI * 0.5) * Math.exp(-Math.max(0, t - 0.04) * 20);
        noise[i] = (rand() * 2 - 1) * env;
        // Blade air-slice pitch drop
        const f = 580 * Math.exp(-t * 9.5) + 120;
        ph += (2 * Math.PI * f) / sr;
        tonal[i] = Math.sin(ph) * env * 0.26;
      }
      const whoosh = biquadFilter(noise, sr, 'bandpass', 1050, 1.15);
      const airHigh = biquadFilter(noise, sr, 'highpass', 2400, 0.8);
      const out = new Float64Array(n);
      for (let i = 0; i < n; i++) out[i] = whoosh[i] * 0.88 + airHigh[i] * 0.28 + tonal[i];
      return masterBuffer(out, sr, 0.82, 12);
    },

    'sfx-hit': () => {
      const rand = mulberry32(102);
      const n = Math.round(0.22 * sr);
      const out = new Float64Array(n);
      const crunch = new Float64Array(n);
      let ph = 0;
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        // Meatier low-mid impact punch
        const f = 195 * Math.exp(-t * 24) + 52;
        ph += (2 * Math.PI * f) / sr;
        const thud = Math.sin(ph) * Math.exp(-t * 16) * 0.85;
        // Crisp leather/steel transient slap
        crunch[i] = (rand() * 2 - 1) * Math.exp(-t * 48);
        out[i] = thud;
      }
      const snap = biquadFilter(crunch, sr, 'bandpass', 1450, 1.0);
      for (let i = 0; i < n; i++) out[i] += snap[i] * 0.65;
      return masterBuffer(out, sr, 0.88, 12);
    },

    'sfx-crit': () => {
      const rand = mulberry32(103);
      const n = Math.round(0.46 * sr);
      const out = new Float64Array(n);
      const burst = new Float64Array(n);
      let phSub = 0;
      const ringModes = [880, 1320, 2112, 3168];
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        // Heavy sub-bass boom
        const fSub = 165 * Math.exp(-t * 14) + 42;
        phSub += (2 * Math.PI * fSub) / sr;
        const boom = Math.sin(phSub) * Math.exp(-t * 7.5) * 0.95;
        // Shimmering heroic blade ring
        let ring = 0;
        for (let m = 0; m < ringModes.length; m++) {
          ring += Math.sin(2 * Math.PI * ringModes[m] * t) * Math.exp(-t * (8 + m * 4)) * (0.24 / (m + 1));
        }
        burst[i] = (rand() * 2 - 1) * Math.exp(-t * 32);
        out[i] = boom + ring;
      }
      const crack = biquadFilter(burst, sr, 'bandpass', 1800, 0.9);
      for (let i = 0; i < n; i++) out[i] += crack[i] * 0.72;
      return masterBuffer(addRoomReverb(out, sr, 0.16, 0.35), sr, 0.92, 20);
    },

    'sfx-block': () => {
      const rand = mulberry32(104);
      const n = Math.round(0.30 * sr);
      const out = new Float64Array(n);
      const click = new Float64Array(n);
      // Modal steel shield frequencies
      const modes = [
        [420, 0.48, 15],
        [795, 0.42, 18],
        [1480, 0.35, 22],
        [2490, 0.25, 28],
        [3710, 0.16, 36]
      ];
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        let s = 0;
        for (const [f, a, d] of modes) s += Math.sin(2 * Math.PI * f * t) * a * Math.exp(-t * d);
        // Wood backing thump
        s += Math.sin(2 * Math.PI * 145 * t) * 0.38 * Math.exp(-t * 28);
        click[i] = (rand() * 2 - 1) * Math.exp(-t * 95);
        out[i] = s;
      }
      const clang = biquadFilter(click, sr, 'highpass', 1600, 0.9);
      for (let i = 0; i < n; i++) out[i] += clang[i] * 0.55;
      return masterBuffer(out, sr, 0.88, 16);
    },

    'sfx-parry': () => {
      const rand = mulberry32(105);
      const n = Math.round(0.54 * sr);
      const out = new Float64Array(n);
      const spark = new Float64Array(n);
      // Resonant perfect-parry steel chime (harmonic + metallic sparkle)
      const modes = [
        [659.25, 0.38, 6.5],
        [987.77, 0.34, 7.2],
        [1318.5, 0.40, 6.0],
        [1975.5, 0.32, 8.0],
        [2793.8, 0.22, 10.5],
        [4186.0, 0.14, 14.0]
      ];
      let ph = 0;
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        let s = 0;
        for (const [f, a, d] of modes) s += Math.sin(2 * Math.PI * f * t) * a * Math.exp(-t * d);
        // Shockwave sweep
        ph += (2 * Math.PI * (240 * Math.exp(-t * 16) + 68)) / sr;
        s += Math.sin(ph) * Math.exp(-t * 14) * 0.42;
        spark[i] = (rand() * 2 - 1) * Math.exp(-t * 60);
        out[i] = s;
      }
      const hi = biquadFilter(spark, sr, 'highpass', 2800, 1.0);
      for (let i = 0; i < n; i++) out[i] += hi[i] * 0.45;
      return masterBuffer(addRoomReverb(out, sr, 0.24, 0.45), sr, 0.90, 24);
    },

    'sfx-dodge': () => {
      const rand = mulberry32(106);
      const n = Math.round(0.23 * sr);
      const noise = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        const env = Math.sin(Math.min(1, t / 0.05) * Math.PI * 0.5) * Math.exp(-Math.max(0, t - 0.04) * 16);
        noise[i] = (rand() * 2 - 1) * env;
      }
      // Cloth/wind dash sweep
      const mid = biquadFilter(noise, sr, 'bandpass', 720, 0.9);
      const air = biquadFilter(noise, sr, 'bandpass', 1950, 1.3);
      const out = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        const w = Math.exp(-t * 10);
        out[i] = mid[i] * 0.7 + air[i] * 0.55 * w;
      }
      return masterBuffer(out, sr, 0.76, 14);
    },

    'sfx-special': () => {
      const rand = mulberry32(107);
      const n = Math.round(0.62 * sr);
      const out = new Float64Array(n);
      const air = new Float64Array(n);
      // Arcane/martial burst: rising power sweep + harmonic chord shimmer
      const chord = [523.25, 659.25, 783.99, 1046.5, 1567.98];
      let sweepPh = 0;
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        const sweepF = 180 + 720 * (1 - Math.exp(-t * 9));
        sweepPh += (2 * Math.PI * sweepF) / sr;
        const sweepEnv = Math.min(1, t / 0.03) * Math.exp(-t * 7.5);
        let s = Math.sin(sweepPh) * sweepEnv * 0.45;
        for (let k = 0; k < chord.length; k++) {
          const delay = k * 0.025;
          if (t >= delay) {
            const dt = t - delay;
            const vib = 1 + Math.sin(2 * Math.PI * 6.5 * dt) * 0.006;
            s += Math.sin(2 * Math.PI * chord[k] * vib * dt) * Math.exp(-dt * 5.2) * (0.22 - k * 0.025);
          }
        }
        air[i] = (rand() * 2 - 1) * Math.min(1, t / 0.04) * Math.exp(-t * 9.5);
        out[i] = s;
      }
      const shimmer = biquadFilter(air, sr, 'bandpass', 2400, 1.4);
      for (let i = 0; i < n; i++) out[i] += shimmer[i] * 0.35;
      return masterBuffer(addRoomReverb(out, sr, 0.26, 0.48), sr, 0.88, 25);
    },

    'sfx-telegraph': () => {
      const n = Math.round(0.32 * sr);
      const out = new Float64Array(n);
      // Tense rising glint cue (sharp tritone/minor warning ping)
      let ph1 = 0, ph2 = 0;
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        const f1 = 620 + 260 * Math.min(1, t / 0.14);
        const f2 = f1 * 1.414; // tense tritone shimmer
        ph1 += (2 * Math.PI * f1) / sr;
        ph2 += (2 * Math.PI * f2) / sr;
        const env = Math.min(1, t / 0.012) * Math.exp(-t * 9.5);
        out[i] = (Math.sin(ph1) * 0.65 + Math.sin(ph2) * 0.30 + Math.sin(ph1 * 2) * 0.15) * env;
      }
      return masterBuffer(out, sr, 0.80, 16);
    },

    'sfx-enemy-defeat': () => {
      const rand = mulberry32(109);
      const n = Math.round(0.42 * sr);
      const out = new Float64Array(n);
      const puff = new Float64Array(n);
      let ph = 0;
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        // Descending spirit/body vanquish thud + airy dissolve
        const f = 280 * Math.exp(-t * 6.8) + 65;
        ph += (2 * Math.PI * f) / sr;
        out[i] = (Math.sin(ph) * 0.65 + Math.sin(ph * 1.5) * 0.22) * Math.exp(-t * 8.5);
        puff[i] = (rand() * 2 - 1) * Math.min(1, t / 0.02) * Math.exp(-t * 9.0);
      }
      const dissolve = biquadFilter(puff, sr, 'bandpass', 1200, 0.9);
      for (let i = 0; i < n; i++) out[i] += dissolve[i] * 0.48;
      // Gentle victorious mini-chime tail
      const chime = synthPluck(noteFreq('D5'), 0.28, sr, rand, { brightness: 0.55, decay: 0.992 });
      mixInto(out, chime, Math.round(0.08 * sr), 0.34);
      return masterBuffer(out, sr, 0.84, 18);
    },

    // --- WORLD & FOOTSTEPS ---
    'sfx-step-grass': () => {
      const rand = mulberry32(110);
      const n = Math.round(0.13 * sr);
      const noise = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        // Soft rustle + gentle earth heel tap
        const env = Math.sin(Math.min(1, t / 0.025) * Math.PI * 0.5) * Math.exp(-Math.max(0, t - 0.015) * 32);
        noise[i] = (rand() * 2 - 1) * env;
      }
      const rustle = biquadFilter(noise, sr, 'bandpass', 1350, 0.85);
      const earth = biquadFilter(noise, sr, 'lowpass', 260, 0.8);
      const out = new Float64Array(n);
      for (let i = 0; i < n; i++) out[i] = rustle[i] * 0.55 + earth[i] * 0.65;
      return masterBuffer(out, sr, 0.55, 10);
    },

    'sfx-step-stone': () => {
      const rand = mulberry32(111);
      const n = Math.round(0.11 * sr);
      const noise = new Float64Array(n);
      const out = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        noise[i] = (rand() * 2 - 1) * Math.exp(-t * 70);
        // Cobblestone crisp boot tap
        out[i] = Math.sin(2 * Math.PI * 310 * Math.exp(-t * 14) * t) * Math.exp(-t * 48) * 0.55;
      }
      const grit = biquadFilter(noise, sr, 'bandpass', 2100, 1.4);
      for (let i = 0; i < n; i++) out[i] += grit[i] * 0.72;
      return masterBuffer(out, sr, 0.62, 10);
    },

    'sfx-coin': () => {
      const rand = mulberry32(112);
      const n = Math.round(0.34 * sr);
      const out = new Float64Array(n);
      // Two bright metallic gold coin clinks (clink-cling!)
      const coins = [
        { start: 0.0, freqs: [1318.5, 1975.5, 2960, 4435], gain: 0.55 },
        { start: 0.068, freqs: [1760.0, 2637.0, 3951, 5274], gain: 0.70 }
      ];
      for (const c of coins) {
        const s0 = Math.round(c.start * sr);
        for (let i = s0; i < n; i++) {
          const t = (i - s0) / sr;
          let v = 0;
          c.freqs.forEach((f, idx) => {
            v += Math.sin(2 * Math.PI * f * t) * Math.exp(-t * (12 + idx * 5)) * (0.42 / (idx + 1));
          });
          v += (rand() * 2 - 1) * Math.exp(-t * 180) * 0.14;
          out[i] += v * c.gain;
        }
      }
      return masterBuffer(out, sr, 0.80, 18);
    },

    'sfx-collect': () => {
      const rand = mulberry32(113);
      const n = Math.round(0.28 * sr);
      const out = new Float64Array(n);
      mixInto(out, synthPluck(noteFreq('G4'), 0.18, sr, rand, { brightness: 0.62, decay: 0.992 }), 0, 0.58);
      mixInto(out, synthPluck(noteFreq('B4'), 0.18, sr, rand, { brightness: 0.64, decay: 0.993 }), Math.round(0.055 * sr), 0.64);
      mixInto(out, synthPluck(noteFreq('D5'), 0.22, sr, rand, { brightness: 0.68, decay: 0.994 }), Math.round(0.11 * sr), 0.72);
      return masterBuffer(out, sr, 0.78, 16);
    },

    'sfx-herb': () => {
      const rand = mulberry32(114);
      const n = Math.round(0.28 * sr);
      const noise = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        noise[i] = (rand() * 2 - 1) * Math.sin(Math.min(1, t / 0.04) * Math.PI * 0.5) * Math.exp(-t * 18);
      }
      const leaf = biquadFilter(noise, sr, 'bandpass', 2700, 1.2);
      const out = new Float64Array(n);
      for (let i = 0; i < n; i++) out[i] = leaf[i] * 0.52;
      mixInto(out, synthPluck(noteFreq('A4'), 0.20, sr, rand, { brightness: 0.5, decay: 0.993 }), Math.round(0.03 * sr), 0.42);
      mixInto(out, synthPluck(noteFreq('E5'), 0.22, sr, rand, { brightness: 0.58, decay: 0.994 }), Math.round(0.095 * sr), 0.48);
      return masterBuffer(out, sr, 0.74, 16);
    },

    'sfx-pick': () => {
      const rand = mulberry32(115);
      const n = Math.round(0.23 * sr);
      const out = new Float64Array(n);
      const grit = new Float64Array(n);
      // Crisp iron pickaxe hitting stone/ore
      const modes = [[920, 0.42, 24], [1690, 0.38, 28], [2840, 0.26, 36]];
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        let s = Math.sin(2 * Math.PI * 165 * Math.exp(-t * 18) * t) * Math.exp(-t * 26) * 0.52;
        for (const [f, a, d] of modes) s += Math.sin(2 * Math.PI * f * t) * a * Math.exp(-t * d);
        grit[i] = (rand() * 2 - 1) * Math.exp(-t * 65);
        out[i] = s;
      }
      const chip = biquadFilter(grit, sr, 'bandpass', 2200, 1.1);
      for (let i = 0; i < n; i++) out[i] += chip[i] * 0.55;
      return masterBuffer(out, sr, 0.84, 14);
    },

    'sfx-chest': () => {
      const rand = mulberry32(116);
      const n = Math.round(0.72 * sr);
      const out = new Float64Array(n);
      // 1. Iron latch click + wooden lid thump
      const latch = new Float64Array(Math.round(0.09 * sr));
      for (let i = 0; i < latch.length; i++) {
        const t = i / sr;
        latch[i] = (Math.sin(2 * Math.PI * 1180 * t) * 0.45 + Math.sin(2 * Math.PI * 240 * t) * 0.5) * Math.exp(-t * 45);
      }
      mixInto(out, latch, 0, 0.72);
      // 2. Golden Celtic Harp treasure cascade
      const notes = ['G4', 'B4', 'D5', 'G5', 'B5'];
      notes.forEach((nt, idx) => {
        const hp = synthPluck(noteFreq(nt), 0.55, sr, rand, { brightness: 0.72, decay: 0.9955, bodyMix: 0.22 });
        mixInto(out, hp, Math.round((0.085 + idx * 0.068) * sr), 0.52);
      });
      return masterBuffer(addRoomReverb(out, sr, 0.26, 0.48), sr, 0.84, 24);
    },

    'sfx-craft': () => {
      const rand = mulberry32(117);
      const n = Math.round(0.66 * sr);
      const out = new Float64Array(n);
      // Anvil hammer strike
      const anvil = new Float64Array(Math.round(0.24 * sr));
      const modes = [[740, 0.42, 16], [1410, 0.36, 20], [2390, 0.25, 25]];
      for (let i = 0; i < anvil.length; i++) {
        const t = i / sr;
        let s = Math.sin(2 * Math.PI * 180 * t) * Math.exp(-t * 32) * 0.45;
        for (const [f, a, d] of modes) s += Math.sin(2 * Math.PI * f * t) * a * Math.exp(-t * d);
        anvil[i] = s;
      }
      mixInto(out, anvil, 0, 0.75);
      // Warm forged chord shimmer
      ['C4', 'E4', 'G4', 'C5'].forEach((nt, idx) => {
        const hp = synthPluck(noteFreq(nt), 0.46, sr, rand, { brightness: 0.65, decay: 0.9945 });
        mixInto(out, hp, Math.round((0.12 + idx * 0.065) * sr), 0.46);
      });
      return masterBuffer(addRoomReverb(out, sr, 0.22, 0.44), sr, 0.84, 22);
    },

    'sfx-enhance-ok': () => {
      const rand = mulberry32(118);
      const n = Math.round(0.70 * sr);
      const out = new Float64Array(n);
      // Forge chime + sparkling upgrade triad
      const strike = new Float64Array(Math.round(0.18 * sr));
      for (let i = 0; i < strike.length; i++) {
        const t = i / sr;
        strike[i] = (Math.sin(2 * Math.PI * 880 * t) * 0.45 + Math.sin(2 * Math.PI * 1760 * t) * 0.3) * Math.exp(-t * 22);
      }
      mixInto(out, strike, 0, 0.72);
      ['D4', 'F#4', 'A4', 'D5', 'A5'].forEach((nt, idx) => {
        const hp = synthPluck(noteFreq(nt), 0.48, sr, rand, { brightness: 0.74, decay: 0.995 });
        mixInto(out, hp, Math.round((0.09 + idx * 0.06) * sr), 0.48);
      });
      return masterBuffer(addRoomReverb(out, sr, 0.26, 0.50), sr, 0.86, 24);
    },

    'sfx-enhance-fail': () => {
      const rand = mulberry32(119);
      const n = Math.round(0.42 * sr);
      const out = new Float64Array(n);
      const crack = new Float64Array(n);
      let ph = 0;
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        const f = 220 * Math.exp(-t * 3.8) + 85;
        ph += (2 * Math.PI * f) / sr;
        out[i] = (Math.sin(ph) * 0.55 + Math.sin(ph * 1.41) * 0.28) * Math.exp(-t * 6.5);
        crack[i] = (rand() * 2 - 1) * Math.exp(-t * 45);
      }
      const dull = biquadFilter(crack, sr, 'bandpass', 620, 1.1);
      for (let i = 0; i < n; i++) out[i] += dull[i] * 0.42;
      return masterBuffer(out, sr, 0.82, 18);
    },

    // --- QUESTS, PROGRESSION & UI ---
    'sfx-quest-accept': () => {
      const rand = mulberry32(120);
      const n = Math.round(0.76 * sr);
      const out = new Float64Array(n);
      // Warm medieval parchment flutter + noble herald fifth
      const paper = new Float64Array(Math.round(0.14 * sr));
      for (let i = 0; i < paper.length; i++) {
        const t = i / sr;
        paper[i] = (rand() * 2 - 1) * Math.sin(Math.min(1, t / 0.03) * Math.PI * 0.5) * Math.exp(-t * 24);
      }
      mixInto(out, biquadFilter(paper, sr, 'bandpass', 1800, 0.9), 0, 0.32);
      mixInto(out, synthHorn(noteFreq('D4'), 0.22, sr, { brightness: 0.72 }), Math.round(0.05 * sr), 0.42);
      mixInto(out, synthHorn(noteFreq('A4'), 0.46, sr, { brightness: 0.85 }), Math.round(0.22 * sr), 0.50);
      mixInto(out, synthPluck(noteFreq('D5'), 0.42, sr, rand, { brightness: 0.64, decay: 0.994 }), Math.round(0.24 * sr), 0.42);
      return masterBuffer(addRoomReverb(out, sr, 0.25, 0.48), sr, 0.84, 24);
    },

    'sfx-quest-complete': () => {
      const rand = mulberry32(121);
      const n = Math.round(1.12 * sr);
      const out = new Float64Array(n);
      // Triumphant medieval lute + horn cadence (G -> B -> D -> G5!)
      const motif = [
        [0.0, 'G4', 0.18],
        [0.14, 'B4', 0.18],
        [0.28, 'D5', 0.22],
        [0.44, 'G5', 0.58]
      ];
      for (const [t, nt, dur] of motif) {
        mixInto(out, synthHorn(noteFreq(nt), dur, sr, { brightness: 0.88 }), Math.round(t * sr), 0.44);
        mixInto(out, synthPluck(noteFreq(nt), dur + 0.22, sr, rand, { brightness: 0.70, decay: 0.995 }), Math.round(t * sr), 0.36);
      }
      // Final rich chord shimmer
      for (const nt of ['G3', 'B3', 'D4', 'B4']) {
        mixInto(out, synthPluck(noteFreq(nt), 0.58, sr, rand, { brightness: 0.62, decay: 0.995 }), Math.round(0.45 * sr), 0.24);
      }
      return masterBuffer(addRoomReverb(out, sr, 0.28, 0.52), sr, 0.86, 30);
    },

    'sfx-levelup': () => {
      const rand = mulberry32(122);
      const n = Math.round(1.22 * sr);
      const out = new Float64Array(n);
      // Heroic harp arpeggio sweep + soaring warm brass fanfare
      const arp = ['C4', 'E4', 'G4', 'B4', 'C5', 'E5', 'G5'];
      arp.forEach((nt, idx) => {
        mixInto(out, synthPluck(noteFreq(nt), 0.65, sr, rand, { brightness: 0.72, decay: 0.9955 }), Math.round(idx * 0.062 * sr), 0.34);
      });
      // Noble horn cadence on top
      mixInto(out, synthHorn(noteFreq('C4'), 0.22, sr, { brightness: 0.8 }), Math.round(0.08 * sr), 0.36);
      mixInto(out, synthHorn(noteFreq('G4'), 0.24, sr, { brightness: 0.85 }), Math.round(0.28 * sr), 0.40);
      mixInto(out, synthHorn(noteFreq('C5'), 0.65, sr, { brightness: 0.95 }), Math.round(0.46 * sr), 0.48);
      mixInto(out, synthFlute(noteFreq('E5'), 0.62, sr, rand, { breath: 0.04 }), Math.round(0.48 * sr), 0.26);
      return masterBuffer(addRoomReverb(out, sr, 0.30, 0.54), sr, 0.88, 34);
    },

    'sfx-achievement': () => {
      const rand = mulberry32(123);
      const n = Math.round(0.88 * sr);
      const out = new Float64Array(n);
      const notes = ['E5', 'G#5', 'B5', 'E6'];
      notes.forEach((nt, idx) => {
        const t0 = Math.round(idx * 0.085 * sr);
        mixInto(out, synthPluck(noteFreq(nt), 0.52, sr, rand, { brightness: 0.78, decay: 0.9955 }), t0, 0.46);
      });
      // Bell-like crystalline sparkle at top
      const bell = new Float64Array(Math.round(0.46 * sr));
      for (let i = 0; i < bell.length; i++) {
        const t = i / sr;
        bell[i] = (Math.sin(2 * Math.PI * 1318.5 * t) * 0.45 + Math.sin(2 * Math.PI * 2637 * t) * 0.35 + Math.sin(2 * Math.PI * 3951 * t) * 0.18) * Math.exp(-t * 6.5);
      }
      mixInto(out, bell, Math.round(0.28 * sr), 0.42);
      return masterBuffer(addRoomReverb(out, sr, 0.28, 0.50), sr, 0.84, 26);
    },

    'sfx-click': () => {
      const rand = mulberry32(124);
      const n = Math.round(0.065 * sr);
      const out = new Float64Array(n);
      const noise = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        // Crisp warm wooden UI button click
        out[i] = (Math.sin(2 * Math.PI * 820 * Math.exp(-t * 28) * t) * 0.65 + Math.sin(2 * Math.PI * 1640 * t) * 0.22) * Math.exp(-t * 85);
        noise[i] = (rand() * 2 - 1) * Math.exp(-t * 140);
      }
      const tick = biquadFilter(noise, sr, 'bandpass', 2400, 1.5);
      for (let i = 0; i < n; i++) out[i] += tick[i] * 0.35;
      return masterBuffer(out, sr, 0.72, 6);
    },

    'sfx-deny': () => {
      const n = Math.round(0.19 * sr);
      const out = new Float64Array(n);
      // Soft wooden double-thud for locked/invalid action
      for (const [start, freq] of [[0.0, 210], [0.075, 165]]) {
        const s0 = Math.round(start * sr);
        for (let i = s0; i < n; i++) {
          const t = (i - s0) / sr;
          out[i] += (Math.sin(2 * Math.PI * freq * t) * 0.7 + Math.sin(2 * Math.PI * freq * 1.5 * t) * 0.22) * Math.exp(-t * 28);
        }
      }
      return masterBuffer(out, sr, 0.74, 14);
    },

    'sfx-camera-swoosh': () => {
      const rand = mulberry32(126);
      const n = Math.round(0.22 * sr);
      const noise = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        // Smooth symmetric airy swell
        const env = Math.sin(Math.PI * (i / n)) ** 1.4;
        noise[i] = (rand() * 2 - 1) * env;
      }
      const breeze = biquadFilter(noise, sr, 'bandpass', 920, 1.4);
      const silk = biquadFilter(noise, sr, 'bandpass', 1850, 1.8);
      const out = new Float64Array(n);
      for (let i = 0; i < n; i++) out[i] = breeze[i] * 0.65 + silk[i] * 0.32;
      return masterBuffer(out, sr, 0.62, 16);
    },

    // --- ATMOSPHERE & DRAMA ---
    'sfx-roar': () => {
      const rand = mulberry32(127);
      const n = Math.round(1.15 * sr);
      const out = new Float64Array(n);
      const breath = new Float64Array(n);
      let ph1 = 0, ph2 = 0;
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        const env = Math.min(1, t / 0.14) * Math.exp(-Math.max(0, t - 0.32) * 3.1);
        const growl = 1 + 0.14 * Math.sin(2 * Math.PI * 24 * t);
        const f1 = (98 - 38 * (t / 1.15)) * growl;
        const f2 = f1 * 1.48;
        ph1 += (2 * Math.PI * f1) / sr;
        ph2 += (2 * Math.PI * f2) / sr;
        // Distorted vocal-cord saw/sine blend
        const voice = Math.tanh((Math.sin(ph1) * 1.4 + Math.sin(ph2) * 0.8 + Math.sin(ph1 * 3) * 0.5) * 1.6);
        out[i] = voice * env * 0.55;
        breath[i] = (rand() * 2 - 1) * env;
      }
      const throat = biquadFilter(breath, sr, 'bandpass', 420, 1.3);
      const hiss = biquadFilter(breath, sr, 'bandpass', 1150, 1.1);
      for (let i = 0; i < n; i++) out[i] += throat[i] * 0.55 + hiss[i] * 0.25;
      return masterBuffer(addRoomReverb(out, sr, 0.28, 0.55), sr, 0.88, 36);
    },

    'sfx-death': () => {
      const rand = mulberry32(128);
      const n = Math.round(0.92 * sr);
      const out = new Float64Array(n);
      // Solemn descending medieval minor cadence (D4 -> C4 -> A3 -> D3)
      const notes = [[0.0, 'D4', 0.25], [0.18, 'C4', 0.25], [0.36, 'A3', 0.28], [0.54, 'D3', 0.38]];
      for (const [t, nt, dur] of notes) {
        mixInto(out, synthPluck(noteFreq(nt), dur + 0.25, sr, rand, { brightness: 0.34, decay: 0.993 }), Math.round(t * sr), 0.46);
        mixInto(out, synthHorn(noteFreq(nt), dur + 0.1, sr, { brightness: 0.45 }), Math.round(t * sr), 0.34);
      }
      return masterBuffer(addRoomReverb(out, sr, 0.30, 0.55), sr, 0.82, 32);
    },

    'sfx-dawn': () => {
      const rand = mulberry32(129);
      const n = Math.round(0.84 * sr);
      const out = new Float64Array(n);
      // Warm pastoral morning flute + gentle harp bloom
      mixInto(out, synthFlute(noteFreq('G4'), 0.26, sr, rand, { breath: 0.05 }), 0, 0.45);
      mixInto(out, synthFlute(noteFreq('B4'), 0.28, sr, rand, { breath: 0.05 }), Math.round(0.16 * sr), 0.48);
      mixInto(out, synthFlute(noteFreq('D5'), 0.48, sr, rand, { breath: 0.05 }), Math.round(0.32 * sr), 0.52);
      ['G3', 'B3', 'D4', 'G4'].forEach((nt, idx) => {
        mixInto(out, synthPluck(noteFreq(nt), 0.52, sr, rand, { brightness: 0.62, decay: 0.995 }), Math.round((0.06 + idx * 0.08) * sr), 0.32);
      });
      return masterBuffer(addRoomReverb(out, sr, 0.28, 0.52), sr, 0.80, 28);
    },

    'sfx-nightfall': () => {
      const rand = mulberry32(130);
      const n = Math.round(0.88 * sr);
      const out = new Float64Array(n);
      // Deep dusk watchtower horn descending (A3 -> E3) + low lute pluck
      mixInto(out, synthHorn(noteFreq('A3'), 0.38, sr, { brightness: 0.55 }), 0, 0.52);
      mixInto(out, synthHorn(noteFreq('E3'), 0.58, sr, { brightness: 0.45 }), Math.round(0.24 * sr), 0.58);
      mixInto(out, synthPluck(noteFreq('E3'), 0.60, sr, rand, { brightness: 0.32, decay: 0.994 }), Math.round(0.22 * sr), 0.36);
      return masterBuffer(addRoomReverb(out, sr, 0.30, 0.55), sr, 0.82, 30);
    },

    // --- ULTRA SFX EXPANSION (16 NEW TACTILE SOUNDS) ---
    'sfx-wood-chop': () => {
      const rand = mulberry32(201);
      const n = Math.round(0.24 * sr);
      const out = new Float64Array(n);
      const splinter = new Float64Array(n);
      let ph = 0;
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        // Hollow wooden trunk thwack + axe bite
        const f = 260 * Math.exp(-t * 20) + 92;
        ph += (2 * Math.PI * f) / sr;
        out[i] = (Math.sin(ph) * 0.72 + Math.sin(ph * 2.38) * 0.32) * Math.exp(-t * 19);
        // Crisp wood chip crackle slightly after impact
        const chipEnv = t > 0.018 ? Math.exp(-(t - 0.018) * 52) : Math.exp(-t * 90) * 0.5;
        splinter[i] = (rand() * 2 - 1) * chipEnv;
      }
      const crack = biquadFilter(splinter, sr, 'bandpass', 1650, 1.3);
      for (let i = 0; i < n; i++) out[i] += crack[i] * 0.62;
      return masterBuffer(out, sr, 0.85, 14);
    },

    'sfx-mine-clink': () => {
      const rand = mulberry32(202);
      const n = Math.round(0.28 * sr);
      const out = new Float64Array(n);
      const chips = new Float64Array(n);
      // Bright pickaxe-on-ore metallic ring + mineral stone scatter
      const modes = [
        [1140, 0.42, 18],
        [2080, 0.44, 20],
        [3320, 0.32, 26],
        [4780, 0.18, 34]
      ];
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        let s = Math.sin(2 * Math.PI * 210 * Math.exp(-t * 18) * t) * Math.exp(-t * 32) * 0.40;
        for (const [f, a, d] of modes) s += Math.sin(2 * Math.PI * f * t) * a * Math.exp(-t * d);
        chips[i] = (rand() * 2 - 1) * (Math.exp(-t * 75) + (t > 0.045 ? Math.exp(-(t - 0.045) * 48) * 0.55 : 0));
        out[i] = s;
      }
      const pebble = biquadFilter(chips, sr, 'bandpass', 2700, 1.4);
      for (let i = 0; i < n; i++) out[i] += pebble[i] * 0.50;
      return masterBuffer(out, sr, 0.85, 16);
    },

    'sfx-step-snow': () => {
      const rand = mulberry32(203);
      const n = Math.round(0.16 * sr);
      const noise = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        // Crisp powdery snow compression crunch
        const crunchMod = 0.72 + 0.28 * Math.sin(2 * Math.PI * 52 * t);
        const env = Math.sin(Math.min(1, t / 0.032) * Math.PI * 0.5) * Math.exp(-Math.max(0, t - 0.025) * 24);
        noise[i] = (rand() * 2 - 1) * env * crunchMod;
      }
      const powder = biquadFilter(noise, sr, 'bandpass', 3200, 0.9);
      const pack = biquadFilter(noise, sr, 'lowpass', 380, 0.8);
      const out = new Float64Array(n);
      for (let i = 0; i < n; i++) out[i] = powder[i] * 0.78 + pack[i] * 0.48;
      return masterBuffer(out, sr, 0.58, 12);
    },

    'sfx-step-sand': () => {
      const rand = mulberry32(204);
      const n = Math.round(0.15 * sr);
      const noise = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        // Soft granular sand shuffle & slide
        const env = Math.sin(Math.min(1, t / 0.038) * Math.PI * 0.5) * Math.exp(-Math.max(0, t - 0.03) * 26);
        noise[i] = (rand() * 2 - 1) * env;
      }
      const grains = biquadFilter(noise, sr, 'bandpass', 2400, 0.75);
      const thump = biquadFilter(noise, sr, 'lowpass', 220, 0.7);
      const out = new Float64Array(n);
      for (let i = 0; i < n; i++) out[i] = grains[i] * 0.72 + thump[i] * 0.52;
      return masterBuffer(out, sr, 0.55, 12);
    },

    'sfx-step-water': () => {
      const rand = mulberry32(205);
      const n = Math.round(0.20 * sr);
      const noise = new Float64Array(n);
      const out = new Float64Array(n);
      let ph = 0;
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        const env = Math.sin(Math.min(1, t / 0.022) * Math.PI * 0.5) * Math.exp(-t * 18);
        noise[i] = (rand() * 2 - 1) * env;
        // Quick water bubble plop rising pitch
        const bf = 340 + 520 * (1 - Math.exp(-t * 28));
        ph += (2 * Math.PI * bf) / sr;
        out[i] = Math.sin(ph) * Math.exp(-t * 26) * 0.34;
      }
      const splash = biquadFilter(noise, sr, 'bandpass', 1850, 1.0);
      const droplets = biquadFilter(noise, sr, 'highpass', 3400, 0.8);
      for (let i = 0; i < n; i++) out[i] += splash[i] * 0.68 + droplets[i] * 0.30;
      return masterBuffer(out, sr, 0.64, 14);
    },

    'sfx-horse-gallop': () => {
      const rand = mulberry32(206);
      const n = Math.round(0.42 * sr);
      const out = new Float64Array(n);
      // Iconic medieval horse hoof triple-clop ("ka-clop-clop!")
      const clops = [
        { t: 0.0, f: 280, g: 0.68 },
        { t: 0.115, f: 345, g: 0.82 },
        { t: 0.235, f: 245, g: 0.74 }
      ];
      for (const c of clops) {
        const len = Math.round(0.11 * sr);
        const hoof = new Float64Array(len);
        const grit = new Float64Array(len);
        for (let i = 0; i < len; i++) {
          const t = i / sr;
          hoof[i] = (
            Math.sin(2 * Math.PI * c.f * Math.exp(-t * 14) * t) * 0.62 +
            Math.sin(2 * Math.PI * (c.f * 2.15) * t) * 0.28
          ) * Math.exp(-t * 42);
          grit[i] = (rand() * 2 - 1) * Math.exp(-t * 68);
        }
        const earth = biquadFilter(grit, sr, 'bandpass', 1100, 1.1);
        for (let i = 0; i < len; i++) hoof[i] += earth[i] * 0.55;
        mixInto(out, hoof, Math.round(c.t * sr), c.g);
      }
      return masterBuffer(out, sr, 0.72, 16);
    },

    'sfx-portal-warp': () => {
      const rand = mulberry32(207);
      const n = Math.round(0.84 * sr);
      const out = new Float64Array(n);
      const swirl = new Float64Array(n);
      let phSweep = 0;
      // Shimmering runic vortex + ascending crystalline fifths
      const tones = ['D4', 'A4', 'D5', 'F#5', 'A5', 'D6'];
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        const env = Math.sin(Math.min(1, t / 0.12) * Math.PI * 0.5) * Math.exp(-Math.max(0, t - 0.25) * 4.2);
        const sweepF = 190 + 580 * (t / 0.84) ** 1.3 + 45 * Math.sin(2 * Math.PI * 9 * t);
        phSweep += (2 * Math.PI * sweepF) / sr;
        out[i] = (Math.sin(phSweep) * 0.45 + Math.sin(phSweep * 1.5) * 0.25) * env;
        swirl[i] = (rand() * 2 - 1) * env * (0.65 + 0.35 * Math.sin(2 * Math.PI * 7.5 * t));
      }
      const air = biquadFilter(swirl, sr, 'bandpass', 1600, 1.6);
      for (let i = 0; i < n; i++) out[i] += air[i] * 0.42;
      tones.forEach((nt, idx) => {
        const hp = synthPluck(noteFreq(nt), 0.55, sr, rand, { brightness: 0.78, decay: 0.995 });
        mixInto(out, hp, Math.round((0.05 + idx * 0.075) * sr), 0.30);
      });
      return masterBuffer(addRoomReverb(out, sr, 0.32, 0.58), sr, 0.86, 30);
    },

    'sfx-build-hammer': () => {
      const rand = mulberry32(208);
      const n = Math.round(0.34 * sr);
      const out = new Float64Array(n);
      // Double carpenter hammer strike on solid timber ("tok-TOK!")
      for (const [start, pitch, gain] of [[0.0, 1.0, 0.78], [0.145, 1.12, 0.92]]) {
        const len = Math.round(0.16 * sr);
        const hit = new Float64Array(len);
        const snap = new Float64Array(len);
        for (let i = 0; i < len; i++) {
          const t = i / sr;
          hit[i] = (
            Math.sin(2 * Math.PI * 190 * pitch * Math.exp(-t * 16) * t) * 0.65 +
            Math.sin(2 * Math.PI * 520 * pitch * t) * 0.30 +
            Math.sin(2 * Math.PI * 1240 * pitch * t) * 0.18
          ) * Math.exp(-t * 28);
          snap[i] = (rand() * 2 - 1) * Math.exp(-t * 85);
        }
        const nail = biquadFilter(snap, sr, 'bandpass', 2100, 1.3);
        for (let i = 0; i < len; i++) hit[i] += nail[i] * 0.5;
        mixInto(out, hit, Math.round(start * sr), gain);
      }
      return masterBuffer(out, sr, 0.84, 16);
    },

    'sfx-potion-drink': () => {
      const rand = mulberry32(209);
      const n = Math.round(0.46 * sr);
      const out = new Float64Array(n);
      // 1. Cork pop
      for (let i = 0; i < Math.round(0.05 * sr); i++) {
        const t = i / sr;
        out[i] += Math.sin(2 * Math.PI * (240 + 900 * t * 14) * t) * Math.exp(-t * 75) * 0.55;
      }
      // 2. Two warm liquid gulps
      for (const start of [0.075, 0.195]) {
        const s0 = Math.round(start * sr);
        let ph = 0;
        for (let i = 0; i < Math.round(0.11 * sr); i++) {
          const t = i / sr;
          const f = 220 + 360 * Math.sin(Math.min(1, t / 0.09) * Math.PI);
          ph += (2 * Math.PI * f) / sr;
          const env = Math.sin(Math.min(1, t / 0.095) * Math.PI);
          if (s0 + i < n) out[s0 + i] += Math.sin(ph) * env * 0.45;
        }
      }
      // 3. Gentle restorative sparkle at finish
      mixInto(out, synthPluck(noteFreq('G5'), 0.24, sr, rand, { brightness: 0.72, decay: 0.994 }), Math.round(0.28 * sr), 0.36);
      mixInto(out, synthPluck(noteFreq('B5'), 0.22, sr, rand, { brightness: 0.75, decay: 0.994 }), Math.round(0.33 * sr), 0.34);
      return masterBuffer(out, sr, 0.82, 18);
    },

    'sfx-explosion-big': () => {
      const rand = mulberry32(210);
      const n = Math.round(0.78 * sr);
      const out = new Float64Array(n);
      const roar = new Float64Array(n);
      const crack = new Float64Array(n);
      let phSub = 0;
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        // Deep seismic shockwave sub-boom
        const fSub = 135 * Math.exp(-t * 9.5) + 34;
        phSub += (2 * Math.PI * fSub) / sr;
        out[i] = Math.sin(phSub) * Math.min(1, t / 0.006) * Math.exp(-t * 4.8) * 0.95;
        roar[i] = (rand() * 2 - 1) * Math.min(1, t / 0.01) * Math.exp(-t * 4.4);
        crack[i] = (rand() * 2 - 1) * Math.exp(-t * 28);
      }
      const fireLow = biquadFilter(roar, sr, 'lowpass', 520, 0.8);
      const debrisMid = biquadFilter(roar, sr, 'bandpass', 1100, 0.9);
      const blastSnap = biquadFilter(crack, sr, 'highpass', 1800, 0.8);
      for (let i = 0; i < n; i++) {
        out[i] += fireLow[i] * 0.92 + debrisMid[i] * 0.52 + blastSnap[i] * 0.55;
      }
      return masterBuffer(addRoomReverb(out, sr, 0.22, 0.45), sr, 0.92, 32);
    },

    'sfx-thunder': () => {
      const rand = mulberry32(211);
      const n = Math.round(1.12 * sr);
      const crack = new Float64Array(n);
      const rumble = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        // Sharp electrical lightning snap
        crack[i] = (rand() * 2 - 1) * (Math.exp(-t * 36) + (t > 0.06 ? Math.exp(-(t - 0.06) * 24) * 0.65 : 0));
        // Rolling multi-peak sky rumble
        const roll = 0.65 + 0.35 * Math.sin(2 * Math.PI * 3.4 * t) + 0.22 * Math.sin(2 * Math.PI * 7.1 * t + 1.3);
        const env = Math.min(1, t / 0.04) * Math.exp(-Math.max(0, t - 0.14) * 2.5);
        rumble[i] = (rand() * 2 - 1) * env * roll;
      }
      const bolt = biquadFilter(crack, sr, 'bandpass', 2300, 0.85);
      const sky = biquadFilter(rumble, sr, 'lowpass', 240, 0.75);
      const mid = biquadFilter(rumble, sr, 'bandpass', 520, 0.9);
      const out = new Float64Array(n);
      for (let i = 0; i < n; i++) out[i] = bolt[i] * 0.78 + sky[i] * 1.15 + mid[i] * 0.42;
      return masterBuffer(addRoomReverb(out, sr, 0.30, 0.58), sr, 0.90, 42);
    },

    'sfx-ice-shatter': () => {
      const rand = mulberry32(212);
      const n = Math.round(0.45 * sr);
      const out = new Float64Array(n);
      const frost = new Float64Array(n);
      // Sparkling crystalline shard impacts scattered over 0..180ms
      for (let s = 0; s < 14; s++) {
        const start = Math.floor((s * 0.011 + rand() * 0.014) * sr);
        const f = 1900 + rand() * 4200;
        const len = Math.round((0.06 + rand() * 0.09) * sr);
        const shard = new Float64Array(len);
        for (let i = 0; i < len; i++) {
          const t = i / sr;
          shard[i] = (
            Math.sin(2 * Math.PI * f * t) * 0.55 +
            Math.sin(2 * Math.PI * f * 1.63 * t) * 0.30
          ) * Math.exp(-t * (28 + rand() * 18));
        }
        mixInto(out, shard, start, 0.22 + rand() * 0.22);
      }
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        frost[i] = (rand() * 2 - 1) * Math.exp(-t * 22);
      }
      const crisp = biquadFilter(frost, sr, 'highpass', 3200, 0.9);
      for (let i = 0; i < n; i++) out[i] += crisp[i] * 0.48;
      return masterBuffer(addRoomReverb(out, sr, 0.22, 0.42), sr, 0.86, 20);
    },

    'sfx-magic-cast': () => {
      const rand = mulberry32(213);
      const n = Math.round(0.52 * sr);
      const out = new Float64Array(n);
      const air = new Float64Array(n);
      let ph = 0;
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        const env = Math.sin(Math.min(1, t / 0.06) * Math.PI * 0.5) * Math.exp(-Math.max(0, t - 0.06) * 6.5);
        const f = 320 + 680 * (1 - Math.exp(-t * 10));
        ph += (2 * Math.PI * f) / sr;
        out[i] = (Math.sin(ph) * 0.45 + Math.sin(ph * 2) * 0.22) * env;
        air[i] = (rand() * 2 - 1) * env;
      }
      const whoosh = biquadFilter(air, sr, 'bandpass', 2100, 1.5);
      for (let i = 0; i < n; i++) out[i] += whoosh[i] * 0.40;
      ['A4', 'C#5', 'E5', 'A5'].forEach((nt, idx) => {
        mixInto(out, synthPluck(noteFreq(nt), 0.36, sr, rand, { brightness: 0.76, decay: 0.994 }), Math.round((0.03 + idx * 0.045) * sr), 0.34);
      });
      return masterBuffer(addRoomReverb(out, sr, 0.26, 0.48), sr, 0.84, 22);
    },

    'sfx-loot-sparkle': () => {
      const rand = mulberry32(214);
      const n = Math.round(0.50 * sr);
      const out = new Float64Array(n);
      // Celesta / golden treasure glitter cascade
      const notes = ['G5', 'B5', 'D6', 'G6'];
      notes.forEach((nt, idx) => {
        const s0 = Math.round(idx * 0.062 * sr);
        const f = noteFreq(nt);
        const len = Math.round(0.28 * sr);
        const chime = new Float64Array(len);
        for (let i = 0; i < len; i++) {
          const t = i / sr;
          chime[i] = (
            Math.sin(2 * Math.PI * f * t) * 0.58 +
            Math.sin(2 * Math.PI * f * 2.0 * t) * 0.22 +
            Math.sin(2 * Math.PI * f * 3.01 * t) * 0.12
          ) * Math.min(1, t / 0.004) * Math.exp(-t * 10.5);
        }
        mixInto(out, chime, s0, 0.45);
      });
      return masterBuffer(addRoomReverb(out, sr, 0.28, 0.48), sr, 0.80, 22);
    },

    'sfx-menu-open': () => {
      const rand = mulberry32(215);
      const n = Math.round(0.18 * sr);
      const paper = new Float64Array(n);
      const out = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        paper[i] = (rand() * 2 - 1) * Math.sin(Math.min(1, t / 0.035) * Math.PI * 0.5) * Math.exp(-t * 22);
      }
      const rustle = biquadFilter(paper, sr, 'bandpass', 1900, 1.0);
      for (let i = 0; i < n; i++) out[i] = rustle[i] * 0.42;
      mixInto(out, synthPluck(noteFreq('D4'), 0.13, sr, rand, { brightness: 0.5, decay: 0.99 }), 0, 0.40);
      mixInto(out, synthPluck(noteFreq('A4'), 0.14, sr, rand, { brightness: 0.58, decay: 0.992 }), Math.round(0.045 * sr), 0.48);
      return masterBuffer(out, sr, 0.72, 12);
    },

    'sfx-menu-close': () => {
      const rand = mulberry32(216);
      const n = Math.round(0.15 * sr);
      const paper = new Float64Array(n);
      const out = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        paper[i] = (rand() * 2 - 1) * Math.exp(-t * 32);
      }
      const fold = biquadFilter(paper, sr, 'bandpass', 1400, 1.0);
      for (let i = 0; i < n; i++) out[i] = fold[i] * 0.38;
      mixInto(out, synthPluck(noteFreq('G4'), 0.10, sr, rand, { brightness: 0.42, decay: 0.988 }), 0, 0.38);
      mixInto(out, synthPluck(noteFreq('D4'), 0.11, sr, rand, { brightness: 0.36, decay: 0.988 }), Math.round(0.04 * sr), 0.44);
      return masterBuffer(out, sr, 0.70, 12);
    }
  };
}

// =========================================================================
// MAIN GENERATION RUNNER
// =========================================================================

function main() {
  fs.mkdirSync(SFX_DIR, { recursive: true });

  const manifest = { generatedAt: new Date().toISOString(), bgm: {}, ambience: {}, sfx: {} };
  let totalBytes = 0;

  // 1. BGM Loops
  const bgmJobs = [
    ['bgm-village', generateBgmVillage],
    ['bgm-explore', generateBgmExplore],
    ['bgm-boss', generateBgmBoss]
  ];
  for (const [id, fn] of bgmJobs) {
    const { samples, sr } = fn();
    const rel = `${id}.wav`;
    const bytes = writeWav(path.join(OUT_DIR, rel), samples, sr);
    totalBytes += bytes;
    manifest.bgm[id] = { file: rel, sr, duration: +(samples.length / sr).toFixed(3), bytes };
    console.log(`[BGM] ${rel.padEnd(20)} ${(samples.length / sr).toFixed(2)}s @ ${sr}Hz -> ${(bytes / 1024).toFixed(1)} KB`);
  }

  // 2. Campfire Ambience Loop
  {
    const { samples, sr } = generateCampfireAmbience();
    const rel = 'amb-campfire.wav';
    const bytes = writeWav(path.join(OUT_DIR, rel), samples, sr);
    totalBytes += bytes;
    manifest.ambience['amb-campfire'] = { file: rel, sr, duration: +(samples.length / sr).toFixed(3), bytes };
    console.log(`[AMB] ${rel.padEnd(20)} ${(samples.length / sr).toFixed(2)}s @ ${sr}Hz -> ${(bytes / 1024).toFixed(1)} KB`);
  }

  // 3. SFX Catalog
  const sfxCatalog = buildSfxCatalog();
  for (const [id, fn] of Object.entries(sfxCatalog)) {
    const samples = fn();
    const rel = `sfx/${id}.wav`;
    const bytes = writeWav(path.join(OUT_DIR, rel), samples, SFX_SR);
    totalBytes += bytes;
    manifest.sfx[id] = { file: rel, sr: SFX_SR, duration: +(samples.length / SFX_SR).toFixed(3), bytes };
    console.log(`[SFX] ${rel.padEnd(26)} ${(samples.length / SFX_SR).toFixed(2)}s @ ${SFX_SR}Hz -> ${(bytes / 1024).toFixed(1)} KB`);
  }

  manifest.totalBytes = totalBytes;
  fs.writeFileSync(path.join(OUT_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  console.log(`\nGenerated ${Object.keys(manifest.bgm).length} BGM + 1 Ambience + ${Object.keys(manifest.sfx).length} SFX WAVs.`);
  console.log(`Total audio bundle size: ${(totalBytes / 1024).toFixed(1)} KB (${(totalBytes / (1024 * 1024)).toFixed(2)} MB)`);
}

main();
