// LENDAS — Hybrid Medieval RPG Audio Engine (Synthesized WAV Assets + Web Audio DSP)
// Compatible with mobile browsers (iOS Safari / Android Chrome), desktop, and headless tests.

function isHeadless() {
  return typeof navigator !== 'undefined' && /HeadlessChrome/.test(navigator.userAgent);
}

// Escalas (semitons a partir da tônica) e andamento de cada região.
const MAJOR = [0, 2, 4, 7, 9, 12];
const MINOR = [0, 3, 5, 7, 10, 12];

// Cada tema tem 16 passos (duas frases de 8): a segunda frase varia para o laço não soar repetido.
const MUSIC = {
  vale: { root: 261.6, bpm: 84, wave: 'triangle', scale: MAJOR, pattern: [0, 2, 4, 2, 3, 1, 2, null, 4, 3, 2, 1, 0, null, 2, null] },
  floresta: { root: 220, bpm: 72, wave: 'triangle', scale: MINOR, pattern: [0, null, 2, 1, 3, null, 1, 0, 2, 3, null, 1, 0, null, null, null] },
  brejo: { root: 196, bpm: 60, wave: 'sine', scale: MINOR, pattern: [0, null, null, 2, 1, null, 3, null, 2, null, 1, null, 0, null, null, null] },
  ilha: { root: 293.7, bpm: 96, wave: 'triangle', scale: MAJOR, pattern: [0, 3, 2, 4, 3, 5, 4, 2, 1, 2, 3, 4, 5, null, 4, 2] },
  picos: { root: 246.9, bpm: 66, wave: 'sine', scale: MINOR, pattern: [4, null, 2, null, 3, 1, null, 0, 2, null, 1, null, 0, null, null, null] },
  deserto: { root: 233, bpm: 78, wave: 'square', scale: [0, 1, 4, 5, 7, 8], pattern: [0, 1, 2, 1, 3, 2, 1, null, 4, 3, 2, 3, 1, 0, null, null] },
  brasa: { root: 174.6, bpm: 90, wave: 'sawtooth', scale: MINOR, pattern: [0, 0, 2, 0, 3, 2, 1, 0, 4, null, 3, 2, 1, 0, null, null] },
  abismo: { root: 130.8, bpm: 54, wave: 'sawtooth', scale: [0, 1, 3, 6, 7, 10], pattern: [0, null, 1, null, 3, 2, null, 0, 0, null, 2, null, 1, null, null, null] },
  caverna: { root: 146.8, bpm: 58, wave: 'sine', scale: MINOR, pattern: [0, null, null, 3, null, 2, null, null, 1, null, 2, null, 3, null, null, 0] },
  outono: { root: 349.2, bpm: 80, wave: 'triangle', scale: MAJOR, pattern: [0, 2, 3, 4, 2, null, 1, 0, 4, 3, 2, 3, 1, null, 0, null] },
  canion: { root: 207.7, bpm: 86, wave: 'triangle', scale: [0, 1, 4, 5, 7, 10], pattern: [0, null, 2, 3, 2, 1, 0, null, 4, 3, 2, null, 1, 0, null, null] },
  cristal: { root: 329.6, bpm: 74, wave: 'sine', scale: [0, 2, 4, 6, 7, 11], pattern: [0, 3, 4, null, 5, 4, 2, null, 3, 4, 5, 4, 2, 1, 0, null] },
  brumas: { root: 185.0, bpm: 62, wave: 'sine', scale: MINOR, pattern: [0, null, 2, null, 3, 1, null, 0, 2, null, 4, 3, 1, null, 0, null] }
};

// Chaves de região reais do mundo (worldRegions.regionAt / RegionWorld.regionOf) -> tema.
const REGION_THEME = Object.freeze({
  vale: 'vale',
  antiga: 'floresta',
  brejo: 'brejo',
  gelo: 'picos',
  areia: 'deserto',
  esmeralda: 'ilha',
  mar: 'ilha',
  brasa: 'brasa',
  caverna: 'caverna',
  abismo: 'abismo',
  outono: 'outono',
  canion: 'canion',
  cristal: 'cristal',
  brumas: 'brumas'
});

// Mapa de região -> trilha WAV base + coloração acústica (semitons e filtro de calor).
const REGION_BGM_PROFILE = Object.freeze({
  vale: { track: 'bgm-village', semitones: 0, cutoff: 4800, gain: 0.44, campfire: 0.28 },
  floresta: { track: 'bgm-explore', semitones: 0, cutoff: 3400, gain: 0.40, campfire: 0.0 },
  brejo: { track: 'bgm-explore', semitones: -2, cutoff: 1950, gain: 0.36, campfire: 0.0 },
  ilha: { track: 'bgm-explore', semitones: 2, cutoff: 5200, gain: 0.42, campfire: 0.0 },
  picos: { track: 'bgm-explore', semitones: 3, cutoff: 5600, gain: 0.38, campfire: 0.0 },
  deserto: { track: 'bgm-explore', semitones: -1, cutoff: 3900, gain: 0.40, campfire: 0.0 },
  brasa: { track: 'bgm-boss', semitones: -1, cutoff: 3600, gain: 0.38, campfire: 0.16 },
  abismo: { track: 'bgm-boss', semitones: -3, cutoff: 2100, gain: 0.36, campfire: 0.0 },
  caverna: { track: 'bgm-explore', semitones: -4, cutoff: 1450, gain: 0.34, campfire: 0.0 },
  outono: { track: 'bgm-village', semitones: -2, cutoff: 3900, gain: 0.41, campfire: 0.10 },
  canion: { track: 'bgm-explore', semitones: -1, cutoff: 3200, gain: 0.41, campfire: 0.0 },
  cristal: { track: 'bgm-explore', semitones: 4, cutoff: 6000, gain: 0.39, campfire: 0.0 },
  brumas: { track: 'bgm-explore', semitones: -3, cutoff: 2250, gain: 0.36, campfire: 0.0 }
});

const STATE_BGM_PROFILE = Object.freeze({
  village: { track: 'bgm-village', semitones: 0, cutoff: 5000, gain: 0.45 },
  explore: { track: 'bgm-explore', semitones: 0, cutoff: 4000, gain: 0.41 },
  combat: { track: 'bgm-boss', semitones: 0, cutoff: 4600, gain: 0.42 },
  boss: { track: 'bgm-boss', semitones: 0, cutoff: 5600, gain: 0.48 }
});

// Catálogo de WAVs gerados em public/assets/audio/ (scripts/generate-audio.mjs).
export const AUDIO_ASSETS = Object.freeze({
  'bgm-village': './assets/audio/bgm-village.wav',
  'bgm-explore': './assets/audio/bgm-explore.wav',
  'bgm-boss': './assets/audio/bgm-boss.wav',
  'amb-campfire': './assets/audio/amb-campfire.wav',
  'sfx-swing': './assets/audio/sfx/sfx-swing.wav',
  'sfx-hit': './assets/audio/sfx/sfx-hit.wav',
  'sfx-crit': './assets/audio/sfx/sfx-crit.wav',
  'sfx-block': './assets/audio/sfx/sfx-block.wav',
  'sfx-parry': './assets/audio/sfx/sfx-parry.wav',
  'sfx-dodge': './assets/audio/sfx/sfx-dodge.wav',
  'sfx-special': './assets/audio/sfx/sfx-special.wav',
  'sfx-telegraph': './assets/audio/sfx/sfx-telegraph.wav',
  'sfx-enemy-defeat': './assets/audio/sfx/sfx-enemy-defeat.wav',
  'sfx-step-grass': './assets/audio/sfx/sfx-step-grass.wav',
  'sfx-step-stone': './assets/audio/sfx/sfx-step-stone.wav',
  'sfx-coin': './assets/audio/sfx/sfx-coin.wav',
  'sfx-collect': './assets/audio/sfx/sfx-collect.wav',
  'sfx-herb': './assets/audio/sfx/sfx-herb.wav',
  'sfx-pick': './assets/audio/sfx/sfx-pick.wav',
  'sfx-chest': './assets/audio/sfx/sfx-chest.wav',
  'sfx-craft': './assets/audio/sfx/sfx-craft.wav',
  'sfx-enhance-ok': './assets/audio/sfx/sfx-enhance-ok.wav',
  'sfx-enhance-fail': './assets/audio/sfx/sfx-enhance-fail.wav',
  'sfx-quest-accept': './assets/audio/sfx/sfx-quest-accept.wav',
  'sfx-quest-complete': './assets/audio/sfx/sfx-quest-complete.wav',
  'sfx-levelup': './assets/audio/sfx/sfx-levelup.wav',
  'sfx-achievement': './assets/audio/sfx/sfx-achievement.wav',
  'sfx-click': './assets/audio/sfx/sfx-click.wav',
  'sfx-deny': './assets/audio/sfx/sfx-deny.wav',
  'sfx-camera-swoosh': './assets/audio/sfx/sfx-camera-swoosh.wav',
  'sfx-roar': './assets/audio/sfx/sfx-roar.wav',
  'sfx-death': './assets/audio/sfx/sfx-death.wav',
  'sfx-dawn': './assets/audio/sfx/sfx-dawn.wav',
  'sfx-nightfall': './assets/audio/sfx/sfx-nightfall.wav',
  'sfx-wood-chop': './assets/audio/sfx/sfx-wood-chop.wav',
  'sfx-mine-clink': './assets/audio/sfx/sfx-mine-clink.wav',
  'sfx-step-snow': './assets/audio/sfx/sfx-step-snow.wav',
  'sfx-step-sand': './assets/audio/sfx/sfx-step-sand.wav',
  'sfx-step-water': './assets/audio/sfx/sfx-step-water.wav',
  'sfx-horse-gallop': './assets/audio/sfx/sfx-horse-gallop.wav',
  'sfx-portal-warp': './assets/audio/sfx/sfx-portal-warp.wav',
  'sfx-build-hammer': './assets/audio/sfx/sfx-build-hammer.wav',
  'sfx-potion-drink': './assets/audio/sfx/sfx-potion-drink.wav',
  'sfx-explosion-big': './assets/audio/sfx/sfx-explosion-big.wav',
  'sfx-thunder': './assets/audio/sfx/sfx-thunder.wav',
  'sfx-ice-shatter': './assets/audio/sfx/sfx-ice-shatter.wav',
  'sfx-magic-cast': './assets/audio/sfx/sfx-magic-cast.wav',
  'sfx-loot-sparkle': './assets/audio/sfx/sfx-loot-sparkle.wav',
  'sfx-menu-open': './assets/audio/sfx/sfx-menu-open.wav',
  'sfx-menu-close': './assets/audio/sfx/sfx-menu-close.wav'
});

const PRIORITY_PRELOAD = [
  'bgm-village',
  'amb-campfire',
  'sfx-click',
  'sfx-menu-open',
  'sfx-menu-close',
  'sfx-swing',
  'sfx-hit',
  'sfx-crit',
  'sfx-block',
  'sfx-parry',
  'sfx-dodge',
  'sfx-explosion-big',
  'sfx-step-grass',
  'sfx-step-stone',
  'sfx-wood-chop',
  'sfx-mine-clink',
  'sfx-coin',
  'sfx-collect',
  'sfx-loot-sparkle',
  'sfx-potion-drink',
  'bgm-explore',
  'bgm-boss'
];

function canonicalRegion(region) {
  const key = String(region ?? '').toLowerCase();
  return REGION_THEME[key] ?? Object.keys(MUSIC).find((name) => key.includes(name)) ?? 'vale';
}

/** Frequência de uma nota com o modo noturno aplicado (puro, testável): à noite desce 2 semitons. */
export function nightFreq(root, semitones, night) {
  return root * 2 ** ((semitones + (night ? -2 : 0)) / 12);
}

/** Tema da região (puro, testável): { root, bpm, wave, notes } com notas em semitons ou null (pausa). */
export function musicTheme(region) {
  const named = canonicalRegion(region);
  const base = MUSIC[named];
  return {
    root: base.root,
    bpm: base.bpm,
    wave: base.wave,
    notes: base.pattern.map((i) => (i === null ? null : base.scale[i]))
  };
}

function clamp01(v) {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0;
}

export class AudioManager {
  constructor() {
    this.context = null;
    this.muted = false;
    this.masterGain = null;
    this.compressor = null;
    this.sfxGain = null;
    this.bgmGain = null;
    this.ambGain = null;
    this.volume = 0.7;
    this.sfxVolume = 1.0;
    this.bgmVolume = 0.78;
    this.ambVolume = 0.80;
    this.musicOn = true;
    this.music = null;
    this.musicState = null; // null (follows region) | 'village' | 'explore' | 'combat' | 'boss'
    this.currentRegion = 'vale';
    this.night = false;
    this.ambience = null;
    this.campfireOverride = null; // null = follow region, or 0..1 explicit proximity
    this.buffers = new Map();
    this.pendingLoads = new Map();
    this.failedLoads = new Set();
    this.lastPlayedAt = new Map();
    this.bgmDeck = null; // { key, track, source, filter, gain }
    this.fallbackMusicTimer = null;
    this.preloadStarted = false;
    this.gestureHooked = false;
    this.visibilityHooked = false;
    this.noiseBuffer = null;

    this._installMobileUnlockHooks();
  }

  // ---------- Mobile Unlock & Lifecycle Reliability ----------

  _installMobileUnlockHooks() {
    if (this.gestureHooked || typeof window === 'undefined' || typeof document === 'undefined' || isHeadless()) return;
    this.gestureHooked = true;
    const onGesture = () => {
      if (this.unlock() && this.context?.state === 'running') {
        for (const ev of ['pointerdown', 'touchstart', 'touchend', 'mousedown', 'keydown', 'click']) {
          window.removeEventListener(ev, onGesture, true);
        }
      }
    };
    for (const ev of ['pointerdown', 'touchstart', 'touchend', 'mousedown', 'keydown', 'click']) {
      window.addEventListener(ev, onGesture, { capture: true, passive: true });
    }
    if (!this.visibilityHooked) {
      this.visibilityHooked = true;
      document.addEventListener('visibilitychange', () => {
        if (!this.context) return;
        if (document.hidden) {
          this.context.suspend?.().catch(() => {});
        } else if (!this.muted && this.volume > 0) {
          this.context.resume?.().catch(() => {});
        }
      });
    }
  }

  /** Modo noturno da música: desce 2 semitons e suaviza o brilho (chamar ao anoitecer/amanhecer). */
  setNight(on) {
    const next = !!on;
    if (this.night === next) return;
    this.night = next;
    this._applyBgmMood();
  }

  unlock() {
    if (typeof window === 'undefined' || isHeadless()) return false;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return false;
    if (!this.context) {
      try {
        this.context = new AudioCtx({ latencyHint: 'interactive' });
      } catch {
        this.context = new AudioCtx();
      }
      this._buildGraph();
    }
    if (this.context.state === 'suspended' || this.context.state === 'interrupted') {
      this.context.resume().catch(() => {});
      // iOS Safari silent-buffer kick to guarantee hardware audio unlock inside touch gesture
      try {
        const silent = this.context.createBuffer(1, 1, 22050);
        const src = this.context.createBufferSource();
        src.buffer = silent;
        src.connect(this.masterGain);
        src.start(0);
      } catch {
        // Ignore if context is closing
      }
    }
    if (!this.preloadStarted) {
      this.preloadStarted = true;
      this.preloadAll();
    }
    return true;
  }

  _buildGraph() {
    const ctx = this.context;
    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : this.volume;

    // Master soft-limiting bus compressor: prevents mobile speaker clipping under heavy combat polyphony
    if (typeof ctx.createDynamicsCompressor === 'function') {
      this.compressor = ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -6;
      this.compressor.knee.value = 12;
      this.compressor.ratio.value = 6;
      this.compressor.attack.value = 0.003;
      this.compressor.release.value = 0.14;
      this.masterGain.connect(this.compressor);
      this.compressor.connect(ctx.destination);
    } else {
      this.masterGain.connect(ctx.destination);
    }

    this.sfxGain = ctx.createGain();
    this.sfxGain.gain.value = this.sfxVolume;
    this.sfxGain.connect(this.masterGain);

    this.bgmGain = ctx.createGain();
    this.bgmGain.gain.value = this.musicOn ? this.bgmVolume : 0;
    this.bgmGain.connect(this.masterGain);

    this.ambGain = ctx.createGain();
    this.ambGain.gain.value = this.ambVolume;
    this.ambGain.connect(this.masterGain);
  }

  _rampParam(param, value, timeConstant = 0.03) {
    if (!param || !this.context) return;
    const now = this.context.currentTime;
    try {
      param.cancelScheduledValues(now);
      param.setTargetAtTime(value, now, timeConstant);
    } catch {
      param.value = value;
    }
  }

  setMuted(muted) {
    this.muted = !!muted;
    this._rampParam(this.masterGain?.gain, this.muted ? 0 : this.volume, 0.025);
  }

  /** Volume geral de 0 a 1 (Configurações). */
  setVolume(volume) {
    this.volume = clamp01(volume);
    if (!this.muted) this._rampParam(this.masterGain?.gain, this.volume, 0.025);
  }

  /** Volume independente de SFX (0 a 1). */
  setSfxVolume(volume) {
    this.sfxVolume = clamp01(volume);
    this._rampParam(this.sfxGain?.gain, this.sfxVolume, 0.025);
  }

  /** Volume independente de BGM (0 a 1). */
  setBgmVolume(volume) {
    this.bgmVolume = clamp01(volume);
    if (this.musicOn) this._rampParam(this.bgmGain?.gain, this.bgmVolume, 0.04);
  }

  /** Volume independente de ambiente (0 a 1). */
  setAmbienceVolume(volume) {
    this.ambVolume = clamp01(volume);
    this._rampParam(this.ambGain?.gain, this.ambVolume, 0.05);
  }

  // ---------- Lazy WAV Preloading & Decoding ----------

  preloadAll() {
    if (!this.context || typeof fetch !== 'function') return;
    const ordered = [
      ...PRIORITY_PRELOAD,
      ...Object.keys(AUDIO_ASSETS).filter((k) => !PRIORITY_PRELOAD.includes(k))
    ];
    for (const id of ordered) {
      this._loadBuffer(id);
    }
  }

  _loadBuffer(id) {
    if (!this.context || !AUDIO_ASSETS[id]) return Promise.resolve(null);
    if (this.buffers.has(id)) return Promise.resolve(this.buffers.get(id));
    if (this.failedLoads.has(id)) return Promise.resolve(null);
    if (this.pendingLoads.has(id)) return this.pendingLoads.get(id);
    if (typeof fetch !== 'function') return Promise.resolve(null);

    const url = AUDIO_ASSETS[id];
    const promise = fetch(url)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.arrayBuffer();
      })
      .then((arr) => this.context.decodeAudioData(arr))
      .then((decoded) => {
        this.buffers.set(id, decoded);
        this.pendingLoads.delete(id);
        this._onBufferReady(id, decoded);
        return decoded;
      })
      .catch(() => {
        this.pendingLoads.delete(id);
        this.failedLoads.add(id);
        return null;
      });
    this.pendingLoads.set(id, promise);
    return promise;
  }

  _onBufferReady(id) {
    // If BGM is waiting for this WAV track, smoothly crossfade from procedural fallback into the studio WAV!
    if (this.music && this.musicOn && !this.muted && id === this.music.track && !this.bgmDeck) {
      this._startBgmWavDeck(this.music.profile, 1.0);
    }
    // If ambience started before campfire WAV finished decoding, bring up the campfire deck!
    if (id === 'amb-campfire' && this.ambience && !this.ambience.fireSource) {
      this._attachCampfireLoop();
    }
  }

  _getNoiseBuffer() {
    if (this.noiseBuffer || !this.context) return this.noiseBuffer;
    const sr = this.context.sampleRate;
    const len = sr * 2;
    const buf = this.context.createBuffer(1, len, sr);
    const data = buf.getChannelData(0);
    // Warm pink-tinted noise so wind and whooshes sound organic, never harsh
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + w * 0.029;
      b1 = 0.985 * b1 + w * 0.032;
      b2 = 0.950 * b2 + w * 0.048;
      data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + w * 0.14) * 1.4));
    }
    this.noiseBuffer = buf;
    return buf;
  }

  // ---------- Continuous Ambience (Wind + Campfire Crackle + Nature) ----------

  /** Inicia o ambiente contínuo (brisa + lareira da vila + pássaros/grilos). */
  startAmbience() {
    if (this.ambience || !this.unlock()) return;
    const ctx = this.context;
    const gain = ctx.createGain();
    gain.gain.value = 0.0001;
    gain.connect(this.ambGain);

    const noise = ctx.createBufferSource();
    noise.buffer = this._getNoiseBuffer();
    noise.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 340;
    filter.Q.value = 0.7;

    noise.connect(filter);
    filter.connect(gain);
    noise.start();
    gain.gain.setTargetAtTime(0.055, ctx.currentTime, 0.7);

    const fireGain = ctx.createGain();
    fireGain.gain.value = 0.0001;
    fireGain.connect(this.ambGain);

    this.ambience = {
      gain,
      filter,
      fireGain,
      fireSource: null,
      isNight: this.night,
      region: this.currentRegion || 'vale',
      timer: null
    };

    this._attachCampfireLoop();
    this._updateCampfireGain();
    this.ambience.timer = setInterval(() => this.ambienceBlip(), 2600);
  }

  _attachCampfireLoop() {
    const amb = this.ambience;
    if (!amb || !this.context || amb.fireSource) return;
    const buf = this.buffers.get('amb-campfire');
    if (!buf) {
      this._loadBuffer('amb-campfire');
      return;
    }
    const src = this.context.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.connect(amb.fireGain);
    src.start();
    amb.fireSource = src;
    this._updateCampfireGain();
  }

  /** Ajusta a proximidade da fogueira/lareira (0 = longe, 1 = ao lado, null = automático por região). */
  setCampfireNear(intensity = null) {
    this.campfireOverride = intensity === null ? null : clamp01(intensity);
    this._updateCampfireGain();
  }

  _updateCampfireGain() {
    const amb = this.ambience;
    if (!amb || !this.context) return;
    const reg = canonicalRegion(amb.region);
    const defaultLevel = REGION_BGM_PROFILE[reg]?.campfire ?? 0;
    const level = this.campfireOverride !== null ? this.campfireOverride : defaultLevel;
    // Slightly warmer hearth glow at night
    const target = level * (amb.isNight ? 0.24 : 0.16);
    this._rampParam(amb.fireGain.gain, Math.max(0.0001, target), 0.45);
  }

  /** Ajusta o vento e fogueira conforme a região e dia/noite. */
  setAmbience(region, isNight, opts = {}) {
    const amb = this.ambience;
    if (!amb || !this.context) return;
    const wind = {
      gelo: 700,
      areia: 640,
      brasa: 760,
      esmeralda: 440,
      mar: 540,
      brejo: 240,
      antiga: 310,
      vale: 320,
      caverna: 165,
      outono: 380,
      canion: 580,
      cristal: 480,
      brumas: 460
    }[region] ?? 320;
    this._rampParam(amb.filter.frequency, wind, 0.5);
    amb.isNight = !!isNight;
    amb.region = region;
    if (typeof opts?.nearCamp === 'boolean') {
      this.campfireOverride = opts.nearCamp ? 0.85 : null;
    } else if (typeof opts?.campfire === 'number') {
      this.campfireOverride = clamp01(opts.campfire);
    }
    this._updateCampfireGain();
  }

  /** Pássaros suaves de dia, grilos delicados à noite ou gotas em cavernas. */
  ambienceBlip() {
    const amb = this.ambience;
    if (!amb || this.muted || this.volume <= 0 || !this.context || this.context.state !== 'running') return;
    if (Math.random() > 0.46) return;
    const ctx = this.context;
    const t = ctx.currentTime + 0.04;
    const reg = canonicalRegion(amb.region);

    if (reg === 'caverna') {
      // Gentle water droplet echo in caves
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const base = 1100 + Math.random() * 500;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(base, t);
      osc.frequency.exponentialRampToValueAtTime(base * 1.48, t + 0.065);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.022, t + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
      osc.connect(gain);
      gain.connect(this.ambGain);
      osc.start(t);
      osc.stop(t + 0.16);
      return;
    }

    if (reg === 'cristal') {
      // Ethereal crystalline glade shimmer chime
      const chord = [1318.5, 1760, 2093, 2637];
      const base = chord[Math.floor(Math.random() * chord.length)];
      for (let i = 0; i < 2; i++) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const t0 = t + i * 0.09;
        osc.type = 'sine';
        osc.frequency.setValueAtTime(base * (i === 0 ? 1 : 1.5), t0);
        gain.gain.setValueAtTime(0.0001, t0);
        gain.gain.linearRampToValueAtTime(0.014, t0 + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.42);
        osc.connect(gain);
        gain.connect(this.ambGain);
        osc.start(t0);
        osc.stop(t0 + 0.45);
      }
      return;
    }

    if (reg === 'brumas') {
      // Distant misty archipelago harbor bell resonance
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const base = 370 + Math.random() * 50;
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(base, t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.012, t + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.85);
      osc.connect(gain);
      gain.connect(this.ambGain);
      osc.start(t);
      osc.stop(t + 0.9);
      return;
    }

    if (reg === 'canion') {
      // Distant crimson canyon hawk/wind glide whistle
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const base = 1550 + Math.random() * 320;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(base, t);
      osc.frequency.exponentialRampToValueAtTime(base * 0.72, t + 0.28);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.012, t + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.30);
      osc.connect(gain);
      gain.connect(this.ambGain);
      osc.start(t);
      osc.stop(t + 0.34);
      return;
    }

    if (reg === 'outono' && !amb.isNight && Math.random() < 0.45) {
      // Soft autumn rustling leaf whisper
      this._playNoiseBurst({ duration: 0.26, cutoff: 2100, q: 1.4, gain: 0.018 });
      return;
    }

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(this.ambGain);

    if (amb.isNight) {
      // Delicate cricket double-chirp (soft sine/triangle, never harsh square)
      osc.type = 'triangle';
      const f = 3850 + Math.random() * 350;
      osc.frequency.setValueAtTime(f, t);
      for (let p = 0; p < 2; p++) {
        const tp = t + p * 0.075;
        gain.gain.setValueAtTime(0.0001, tp);
        gain.gain.linearRampToValueAtTime(0.009, tp + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.0001, tp + 0.055);
      }
      osc.start(t);
      osc.stop(t + 0.17);
    } else {
      // Pastoral songbird melodic chirp with graceful pitch glide
      const base = 1950 + Math.random() * 850;
      osc.type = 'sine';
      const notes = 2 + Math.floor(Math.random() * 2);
      let t0 = t;
      for (let i = 0; i < notes; i++) {
        const fStart = base + i * 240;
        osc.frequency.setValueAtTime(fStart, t0);
        osc.frequency.exponentialRampToValueAtTime(fStart * 1.18, t0 + 0.09);
        gain.gain.setValueAtTime(0.0001, t0);
        gain.gain.linearRampToValueAtTime(0.015, t0 + 0.018);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.11);
        t0 += 0.14;
      }
      osc.start(t);
      osc.stop(t0 + 0.04);
    }
  }

  // ---------- Low-Level Warm Web Audio Tone Helper (Preserved Public API) ----------

  playMotif(notes,tempo=.23,volume=.032) {
    if(!this.musicOn || this.muted || !this.bgmVolume || !this.context) return;
    notes.forEach((note,i)=>this.playTone(note,tempo*1.9,'triangle',volume,i*tempo,true));
  }

  score(state,region,night,danger,homecoming,now) {
    const motif=state==='boss'?(danger?'rage':'boss'):state==='combat'?'chase':
      homecoming?'return':night?'night':state==='village'?'hearth':
      ['brasa','canion','areia'].includes(region)?'south':['gelo','cristal','brumas'].includes(region)?'wind':'forest';
    if((now<this.nextAccent && motif===this.lastAccent) || now<this.accentEnd) return;
    const notes={
      boss:[110,165,110,146.8],rage:[110,110,165,220,165,110],chase:[146.8,196,220],
      return:[294,440,523,494,440,587],night:[294,440,523,494],hearth:[392,494,587,494],
      wind:[587,880,784,587],forest:[294,392,440,392],south:[220,330,294,247]
    };
    this.playMotif(notes[motif],danger ? .15 : night ? .42 : .27,danger ? .044 : .024);
    this.lastAccent=motif;
    this.accentEnd=now+3200;
    this.nextAccent=now+(danger?5300:state?13000:24000);
  }

  playTone(frequency, duration = 0.12, type = 'triangle', volume = 0.05, delay = 0, musical = false) {
    if (this.muted || this.volume <= 0 || !this.unlock()) return;
    const ctx = this.context;
    const start = ctx.currentTime + Math.max(0, delay);
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(30, frequency), start);
    filter.type = 'lowpass';
    filter.frequency.value = type === 'sawtooth' || type === 'square' ? Math.min(2800, frequency * 4.5) : 6500;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(Math.max(0.0002, volume), start + Math.min(0.015, duration * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, start + Math.max(0.02, duration));
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(musical?this.bgmGain:this.sfxGain);
    osc.start(start);
    osc.stop(start + Math.max(0.03, duration) + 0.02);
  }

  // ---------- WAV Buffer SFX Player (with Micro-Variation & Throttle) ----------

  _playSfxBuffer(id, { gain = 0.55, pitch = 1.0, jitter = 0.04, minGapMs = 25, fallback = null } = {}) {
    if (this.muted || this.volume <= 0 || !this.unlock()) return false;
    if (minGapMs > 0) {
      const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const prev = this.lastPlayedAt.get(id) ?? -Infinity;
      if (nowMs - prev < minGapMs) return false;
      this.lastPlayedAt.set(id, nowMs);
    }
    const buf = this.buffers.get(id);
    if (!buf) {
      this._loadBuffer(id);
      if (typeof fallback === 'function') fallback();
      return false;
    }
    const ctx = this.context;
    const src = ctx.createBufferSource();
    const g = ctx.createGain();
    src.buffer = buf;
    const rate = pitch * (1 + (Math.random() * 2 - 1) * jitter);
    src.playbackRate.value = Math.max(0.5, Math.min(2.0, rate));
    g.gain.value = gain * (0.94 + Math.random() * 0.12);
    src.connect(g);
    g.connect(this.sfxGain);
    src.start();
    return true;
  }

  _playNoiseBurst({ duration = 0.14, cutoff = 1200, q = 1.0, type = 'bandpass', gain = 0.12 } = {}) {
    if (!this.context) return;
    const ctx = this.context;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this._getNoiseBuffer();
    const flt = ctx.createBiquadFilter();
    flt.type = type;
    flt.frequency.value = cutoff;
    flt.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(gain, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    src.connect(flt);
    flt.connect(g);
    g.connect(this.sfxGain);
    src.start(now, Math.random() * 0.8, duration + 0.02);
  }

  // ---------- Adaptive BGM System (Equal-Power Crossfading + Hybrid Fallback) ----------

  setMusicOn(on) {
    this.musicOn = !!on;
    this._rampParam(this.bgmGain?.gain, this.musicOn ? this.bgmVolume : 0, 0.08);
    if (!this.musicOn) this.stopMusic();
  }

  stopMusic() {
    if (this.music?.timer) clearInterval(this.music.timer);
    if (this.fallbackMusicTimer) {
      clearInterval(this.fallbackMusicTimer);
      this.fallbackMusicTimer = null;
    }
    this._fadeOutDeck(this.bgmDeck, 0.35);
    this.bgmDeck = null;
    this.music = null;
  }

  /**
   * Muda o estado adaptativo da trilha sonora com crossfade suave:
   * 'village' | 'explore' | 'combat' | 'boss' | null (volta a seguir a região atual).
   */
  setMusicState(state = null) {
    const valid = state && STATE_BGM_PROFILE[state] ? state : null;
    if (this.musicState === valid) return;
    this.musicState = valid;
    if (this.musicOn && !this.muted && this.volume > 0 && this.context) {
      this._activateMusic(this.currentRegion, valid);
    }
  }

  /** Música adaptativa por região (com crossfade suave entre vila, exploração e combate/chefe). */
  playMusic(region) {
    this.currentRegion = region ?? 'vale';
    if (!this.musicOn || this.muted || this.volume <= 0) return this.stopMusic();
    const targetKey = this._musicKey(this.currentRegion, this.musicState);
    if (this.music?.key === targetKey) return;
    if (!this.unlock()) return;
    this._activateMusic(this.currentRegion, this.musicState);
  }

  _musicKey(region, state) {
    return state ? `state:${state}` : `region:${canonicalRegion(region)}`;
  }

  _resolveBgmProfile(region, state) {
    if (state && STATE_BGM_PROFILE[state]) {
      return { ...STATE_BGM_PROFILE[state], region: canonicalRegion(region), state };
    }
    const canon = canonicalRegion(region);
    return { ...(REGION_BGM_PROFILE[canon] ?? REGION_BGM_PROFILE.vale), region: canon, state: null };
  }

  _activateMusic(region, state) {
    const profile = this._resolveBgmProfile(region, state);
    const key = this._musicKey(region, state);
    const theme = musicTheme(region);

    if (this.fallbackMusicTimer) {
      clearInterval(this.fallbackMusicTimer);
      this.fallbackMusicTimer = null;
    }

    this.music = { key, region: this.currentRegion, track: profile.track, profile, theme, timer: null };

    if (this.buffers.has(profile.track)) {
      this._startBgmWavDeck(profile, 1.35);
    } else {
      this._loadBuffer(profile.track);
      this._startProceduralFallback(region, theme);
    }
  }

  _startBgmWavDeck(profile, fadeSec = 1.35) {
    if (!this.context || !this.musicOn) return;
    const buf = this.buffers.get(profile.track);
    if (!buf) return;

    // Stop procedural fallback if it was holding the fort while WAV decoded
    if (this.fallbackMusicTimer) {
      clearInterval(this.fallbackMusicTimer);
      this.fallbackMusicTimer = null;
    }

    const ctx = this.context;
    const now = ctx.currentTime;

    // If same track is already playing, smoothly retune & re-filter without restarting loop!
    if (this.bgmDeck && this.bgmDeck.track === profile.track) {
      this.bgmDeck.profile = profile;
      this._applyBgmMood(fadeSec * 0.5);
      return;
    }

    const prevDeck = this.bgmDeck;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 0.65;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.bgmGain);

    const { rate, cutoff, targetGain } = this._computeMoodParams(profile);
    src.playbackRate.setValueAtTime(rate, now);
    filter.frequency.setValueAtTime(cutoff, now);
    src.start(now);
    gain.gain.linearRampToValueAtTime(targetGain, now + fadeSec);

    this.bgmDeck = { track: profile.track, profile, source: src, filter, gain };
    if (prevDeck) this._fadeOutDeck(prevDeck, fadeSec);
  }

  _fadeOutDeck(deck, fadeSec = 0.8) {
    if (!deck || !this.context) return;
    const now = this.context.currentTime;
    try {
      deck.gain.gain.cancelScheduledValues(now);
      deck.gain.gain.setValueAtTime(Math.max(0.0001, deck.gain.gain.value), now);
      deck.gain.gain.linearRampToValueAtTime(0.0001, now + fadeSec);
      deck.source.stop(now + fadeSec + 0.08);
    } catch {
      // Source may already be stopped
    }
  }

  _computeMoodParams(profile) {
    const nightShift = this.night ? -2 : 0;
    const rate = 2 ** (((profile.semitones ?? 0) + nightShift) / 12);
    const cutoff = (profile.cutoff ?? 4200) * (this.night ? 0.72 : 1.0);
    const targetGain = (profile.gain ?? 0.42) * (this.night ? 0.78 : 1.0);
    return { rate, cutoff, targetGain };
  }

  _applyBgmMood(rampSec = 0.6) {
    if (!this.bgmDeck || !this.context) return;
    const { rate, cutoff, targetGain } = this._computeMoodParams(this.bgmDeck.profile);
    const tc = Math.max(0.05, rampSec / 3);
    this._rampParam(this.bgmDeck.source.playbackRate, rate, tc);
    this._rampParam(this.bgmDeck.filter.frequency, cutoff, tc);
    this._rampParam(this.bgmDeck.gain.gain, targetGain, tc);
  }

  /** Fallback warm lute+flute+cello sequencer while WAVs finish initial fetch. */
  _startProceduralFallback(region, theme) {
    const step = 60 / theme.bpm;
    const length = theme.notes.length;
    let index = 0;
    const tick = () => {
      if (this.muted || !this.musicOn || !this.context || this.bgmDeck) return;
      const loop = Math.floor(index / length);
      const note = theme.notes[index % length];
      index += 1;
      if (note === null) return;
      const variation = loop % 2 === 1 ? 7 : 0;
      const volScale = (this.night ? 0.7 : 1) * this.bgmVolume;
      const freq = nightFreq(theme.root, note + variation, this.night);
      this._playWarmPluck(freq, step * 0.95, 0.045 * volScale);
      if (index % 8 === 5) this._playWarmPluck(freq * 1.5, step * 0.85, 0.022 * volScale);
      if (index % 4 === 1) this.playTone(freq / 2, step * 3.2, 'sine', 0.03 * volScale);
    };
    tick();
    this.fallbackMusicTimer = setInterval(tick, step * 1000);
    if (this.music) this.music.timer = this.fallbackMusicTimer;
  }

  _playWarmPluck(freq, dur, vol) {
    if (!this.context) return;
    const ctx = this.context;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const flt = ctx.createBiquadFilter();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    flt.type = 'lowpass';
    flt.frequency.setValueAtTime(Math.min(4000, freq * 5), now);
    flt.frequency.exponentialRampToValueAtTime(Math.max(280, freq * 1.4), now + dur);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(vol, now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(flt);
    flt.connect(g);
    g.connect(this.bgmGain);
    osc.start(now);
    osc.stop(now + dur + 0.03);
  }

  // =========================================================================
  // COMBAT SFX (Tactile Layered Medieval Palette)
  // =========================================================================

  /** Golpe de espada no ar (suporta comboStep 0..2 para variação crescente). */
  playSwing(comboStep = 0, weapon = '') {
    const id = String(weapon).toLowerCase();
    const base = /axe|machado|hammer|marte|titan/.test(id) ? 0.71
      : /bow|arco|dagger|adaga/.test(id) ? 1.32 : /sword|espada|blade|sabre/.test(id) ? 1.1 : 1;
    const pitch = base * (1 + Math.max(0, Math.min(3, Number(comboStep) || 0)) * 0.06);
    this._playSfxBuffer('sfx-swing', {
      gain: 0.48,
      pitch,
      jitter: 0.05,
      minGapMs: 45,
      fallback: () => {
        this._playNoiseBurst({ duration: 0.14, cutoff: 1100 * pitch, q: 1.2, gain: 0.11 });
        this.playTone(260 * pitch, 0.07, 'triangle', 0.03);
      }
    });
  }

  /** Impacto de golpe (aceita { crit, heavy } opcional). */
  playHit(opts = {}) {
    if (opts?.crit) return this.playCrit();
    const heavy = !!opts?.heavy;
    this._playSfxBuffer('sfx-hit', {
      gain: heavy ? 0.68 : 0.54,
      pitch: heavy ? 0.88 : 1.0,
      jitter: 0.06,
      minGapMs: 35,
      fallback: () => {
        this.playTone(heavy ? 115 : 155, 0.09, 'triangle', 0.07);
        this._playNoiseBurst({ duration: 0.08, cutoff: 1400, gain: 0.1 });
      }
    });
  }

  /** Golpe crítico pesado: sub-boom + estalo metálico heroico. */
  playCrit() {
    this._playSfxBuffer('sfx-crit', {
      gain: 0.72,
      pitch: 1.0,
      jitter: 0.03,
      minGapMs: 60,
      fallback: () => {
        this.playTone(110, 0.22, 'triangle', 0.09);
        this.playTone(880, 0.2, 'sine', 0.045, 0.01);
        this._playNoiseBurst({ duration: 0.12, cutoff: 1900, gain: 0.14 });
      }
    });
  }

  /** Bloqueio com escudo: clang metálico com corpo de madeira. */
  playBlock() {
    this._playSfxBuffer('sfx-block', {
      gain: 0.62,
      pitch: 1.0,
      jitter: 0.04,
      minGapMs: 45,
      fallback: () => {
        this.playTone(420, 0.08, 'triangle', 0.06);
        this.playTone(1480, 0.09, 'sine', 0.04, 0.005);
      }
    });
  }

  /** Aparar perfeito (Parry): sino de aço ressonante + onda de impacto. */
  playParry() {
    this._playSfxBuffer('sfx-parry', {
      gain: 0.72,
      pitch: 1.0,
      jitter: 0.025,
      minGapMs: 70,
      fallback: () => {
        this.playTone(659, 0.18, 'sine', 0.06);
        this.playTone(1318, 0.28, 'sine', 0.055, 0.01);
        this.playTone(1975, 0.24, 'sine', 0.035, 0.02);
      }
    });
  }

  /** Esquiva / dash: deslocamento de ar e capa. */
  playDodge() {
    this._playSfxBuffer('sfx-dodge', {
      gain: 0.48,
      pitch: 1.0,
      jitter: 0.05,
      minGapMs: 70,
      fallback: () => {
        this._playNoiseBurst({ duration: 0.15, cutoff: 950, q: 0.9, gain: 0.1 });
      }
    });
  }

  /** Habilidade especial / magia arcana (já chamada por ActiveSkillsSystem e GameScene). */
  playSpecial() {
    this._playSfxBuffer('sfx-special', {
      gain: 0.64,
      pitch: 1.0,
      jitter: 0.03,
      minGapMs: 80,
      fallback: () => {
        [523, 659, 784, 1046].forEach((f, i) => this.playTone(f, 0.18, 'sine', 0.04, i * 0.03));
      }
    });
  }

  /** Aviso de ataque telegrafado de inimigo/chefe (brilho agudo tenso). */
  playTelegraph() {
    this._playSfxBuffer('sfx-telegraph', {
      gain: 0.56,
      pitch: 1.0,
      jitter: 0.02,
      minGapMs: 90,
      fallback: () => {
        this.playTone(660, 0.14, 'triangle', 0.045);
        this.playTone(932, 0.16, 'sine', 0.035, 0.03);
      }
    });
  }

  /** Inimigo derrotado: baque + dissipação ressonante. */
  playEnemyDefeat() {
    this._playSfxBuffer('sfx-enemy-defeat', {
      gain: 0.56,
      pitch: 1.0,
      jitter: 0.05,
      minGapMs: 55,
      fallback: () => {
        this.playTone(220, 0.16, 'triangle', 0.05);
        this.playTone(587, 0.16, 'sine', 0.035, 0.06);
      }
    });
  }

  // =========================================================================
  // WORLD, FOOTSTEPS, HARVEST & UI SFX
  // =========================================================================

  /** Passos suaves diferenciando terreno: 'grass' | 'stone' | 'wood' | 'sand' | 'snow' | 'water'. */
  playStep(surface = 'grass') {
    const key = String(surface ?? 'grass').toLowerCase();
    if (key === 'snow' || key === 'ice' || key === 'gelo') return this.playStepSnow();
    if (key === 'sand' || key === 'areia' || key === 'desert') return this.playStepSand();
    if (key === 'water' || key === 'shallow' || key === 'mud' || key === 'swamp' || key === 'brejo') return this.playStepWater();
    const isHard = key === 'stone' || key === 'cobble' || key === 'road' || key === 'brick' || key === 'wood' || key === 'cave' || key === 'canion' || key === 'cristal';
    const assetId = isHard ? 'sfx-step-stone' : 'sfx-step-grass';
    const pitch = key === 'wood' ? 0.84 : key === 'cristal' ? 1.18 : 1.0;
    this._playSfxBuffer(assetId, {
      gain: isHard ? 0.24 : 0.22,
      pitch,
      jitter: 0.08,
      minGapMs: 190,
      fallback: () => {
        this._playNoiseBurst({ duration: 0.065, cutoff: isHard ? 1900 : 1100, gain: 0.035 });
      }
    });
  }

  /** Passo na neve: estalo crocante de neve fofa. */
  playStepSnow() {
    this._playSfxBuffer('sfx-step-snow', {
      gain: 0.24,
      pitch: 1.0,
      jitter: 0.08,
      minGapMs: 190,
      fallback: () => {
        this._playNoiseBurst({ duration: 0.08, cutoff: 3100, gain: 0.04 });
      }
    });
  }

  /** Passo na areia: arrasto macio de grãos. */
  playStepSand() {
    this._playSfxBuffer('sfx-step-sand', {
      gain: 0.23,
      pitch: 1.0,
      jitter: 0.08,
      minGapMs: 190,
      fallback: () => {
        this._playNoiseBurst({ duration: 0.08, cutoff: 2300, gain: 0.035 });
      }
    });
  }

  /** Passo na água / brejo: respingo suave com bolha. */
  playStepWater() {
    this._playSfxBuffer('sfx-step-water', {
      gain: 0.26,
      pitch: 1.0,
      jitter: 0.08,
      minGapMs: 210,
      fallback: () => {
        this._playNoiseBurst({ duration: 0.1, cutoff: 1850, gain: 0.045 });
      }
    });
  }

  /** Galope de cavalo: cadência de cascos no solo. */
  playHorseGallop() {
    this._playSfxBuffer('sfx-horse-gallop', {
      gain: 0.34,
      pitch: 1.0,
      jitter: 0.05,
      minGapMs: 320,
      fallback: () => {
        this.playTone(260, 0.05, 'triangle', 0.04);
        this.playTone(320, 0.05, 'triangle', 0.045, 0.11);
      }
    });
  }

  /** Corte de madeira / árvore: golpe seco de machado + lascas. */
  playWoodChop() {
    this._playSfxBuffer('sfx-wood-chop', {
      gain: 0.56,
      pitch: 1.0,
      jitter: 0.06,
      minGapMs: 65,
      fallback: () => {
        this.playTone(190, 0.08, 'triangle', 0.06);
        this._playNoiseBurst({ duration: 0.09, cutoff: 1650, gain: 0.08 });
      }
    });
  }

  /** Mineração em pedra / minério: tinido brilhante de aço na rocha. */
  playMineClink() {
    this._playSfxBuffer('sfx-mine-clink', {
      gain: 0.58,
      pitch: 1.0,
      jitter: 0.06,
      minGapMs: 65,
      fallback: () => {
        this.playTone(1140, 0.06, 'sine', 0.045);
        this.playTone(2080, 0.08, 'sine', 0.035, 0.01);
      }
    });
  }

  /** Construção / melhoria de prédio: martelada dupla em madeira firme. */
  playBuildHammer() {
    this._playSfxBuffer('sfx-build-hammer', {
      gain: 0.60,
      pitch: 1.0,
      jitter: 0.04,
      minGapMs: 120,
      fallback: () => {
        this.playTone(210, 0.08, 'triangle', 0.055);
        this.playTone(240, 0.09, 'triangle', 0.06, 0.14);
      }
    });
  }

  /** Poção consumida: rolha + goles + brilho restaurador. */
  playPotionDrink() {
    this._playSfxBuffer('sfx-potion-drink', {
      gain: 0.56,
      pitch: 1.0,
      jitter: 0.035,
      minGapMs: 140,
      fallback: () => {
        this.playTone(340, 0.09, 'sine', 0.04);
        this.playTone(520, 0.11, 'sine', 0.04, 0.11);
        this.playTone(784, 0.14, 'sine', 0.035, 0.22);
      }
    });
  }

  /** Teleporte / Portal Rúnico: vórtice arcano ascendente. */
  playPortalWarp() {
    this._playSfxBuffer('sfx-portal-warp', {
      gain: 0.66,
      pitch: 1.0,
      jitter: 0.02,
      minGapMs: 220,
      fallback: () => {
        [294, 440, 587, 880].forEach((f, i) => this.playTone(f, 0.24, 'sine', 0.045, i * 0.07));
      }
    });
  }

  /** Explosão grande (chefes, meteoros, bombas, erupções). */
  playExplosion(opts = {}) {
    const heavy = !!opts?.heavy;
    this._playSfxBuffer('sfx-explosion-big', {
      gain: heavy ? 0.78 : 0.68,
      pitch: heavy ? 0.86 : 1.0,
      jitter: 0.05,
      minGapMs: 90,
      fallback: () => {
        this.playTone(85, 0.35, 'triangle', 0.09);
        this._playNoiseBurst({ duration: 0.32, cutoff: 480, q: 0.8, gain: 0.16 });
      }
    });
  }

  /** Trovão / raio elemental: estalo elétrico + ribombo no céu. */
  playThunder() {
    this._playSfxBuffer('sfx-thunder', {
      gain: 0.72,
      pitch: 1.0,
      jitter: 0.04,
      minGapMs: 180,
      fallback: () => {
        this._playNoiseBurst({ duration: 0.14, cutoff: 2400, gain: 0.14 });
        this._playNoiseBurst({ duration: 0.55, cutoff: 260, type: 'lowpass', gain: 0.12 });
      }
    });
  }

  /** Estilhaço de gelo / congelamento: cristais quebrando. */
  playIceShatter() {
    this._playSfxBuffer('sfx-ice-shatter', {
      gain: 0.62,
      pitch: 1.0,
      jitter: 0.05,
      minGapMs: 80,
      fallback: () => {
        [1950, 2600, 3400].forEach((f, i) => this.playTone(f, 0.09, 'sine', 0.04, i * 0.025));
      }
    });
  }

  /** Conjuração mágica / feitiço elemental. */
  playMagicCast() {
    this._playSfxBuffer('sfx-magic-cast', {
      gain: 0.60,
      pitch: 1.0,
      jitter: 0.04,
      minGapMs: 75,
      fallback: () => {
        [440, 554, 659, 880].forEach((f, i) => this.playTone(f, 0.16, 'sine', 0.04, i * 0.035));
      }
    });
  }

  /** Brilho de saque / loot raro caindo ou coletado. */
  playLootSparkle() {
    this._playSfxBuffer('sfx-loot-sparkle', {
      gain: 0.56,
      pitch: 1.0,
      jitter: 0.03,
      minGapMs: 90,
      fallback: () => {
        [784, 988, 1175, 1568].forEach((f, i) => this.playTone(f, 0.14, 'sine', 0.038, i * 0.05));
      }
    });
  }

  /** Abertura de menu / mochila / mapa (pergaminho + acorde suave). */
  playMenuOpen() {
    this._playSfxBuffer('sfx-menu-open', {
      gain: 0.44,
      pitch: 1.0,
      jitter: 0.03,
      minGapMs: 60,
      fallback: () => {
        this.playTone(294, 0.08, 'triangle', 0.03);
        this.playTone(440, 0.10, 'triangle', 0.035, 0.04);
      }
    });
  }

  /** Fechamento de menu / modal (pergaminho dobrando). */
  playMenuClose() {
    this._playSfxBuffer('sfx-menu-close', {
      gain: 0.40,
      pitch: 1.0,
      jitter: 0.03,
      minGapMs: 60,
      fallback: () => {
        this.playTone(392, 0.07, 'triangle', 0.03);
        this.playTone(294, 0.09, 'triangle', 0.03, 0.035);
      }
    });
  }

  /** Moeda medieval: tinido metálico dourado. */
  playCoin() {
    this._playSfxBuffer('sfx-coin', {
      gain: 0.48,
      pitch: 1.0,
      jitter: 0.045,
      minGapMs: 45,
      fallback: () => {
        this.playTone(1318, 0.08, 'sine', 0.035);
        this.playTone(1760, 0.14, 'sine', 0.035, 0.055);
      }
    });
  }

  /** Coleta de item ou erva (aceita 'herb' | 'item'). */
  playCollect(kind = 'item') {
    if (kind === 'herb' || kind === 'plant' || kind === 'flower') return this.playHerb();
    this._playSfxBuffer('sfx-collect', {
      gain: 0.48,
      pitch: 1.0,
      jitter: 0.04,
      minGapMs: 45,
      fallback: () => {
        this.playTone(587, 0.08, 'triangle', 0.035);
        this.playTone(880, 0.12, 'triangle', 0.035, 0.05);
      }
    });
  }

  /** Coleta de erva / planta: farfalhar de folhas + harpa suave. */
  playHerb() {
    this._playSfxBuffer('sfx-herb', {
      gain: 0.48,
      pitch: 1.0,
      jitter: 0.05,
      minGapMs: 55,
      fallback: () => {
        this._playNoiseBurst({ duration: 0.09, cutoff: 2600, gain: 0.045 });
        this.playTone(659, 0.12, 'sine', 0.03, 0.02);
      }
    });
  }

  /** Picaretada / machadada de coleta. */
  playPick() {
    this._playSfxBuffer('sfx-pick', {
      gain: 0.54,
      pitch: 1.0,
      jitter: 0.06,
      minGapMs: 55,
      fallback: () => {
        this.playTone(920, 0.05, 'triangle', 0.045);
        this.playTone(180, 0.08, 'triangle', 0.05, 0.015);
      }
    });
  }

  /** Baú aberto: trinco de ferro + cascata de harpa dourada. */
  playChest() {
    this._playSfxBuffer('sfx-chest', {
      gain: 0.62,
      pitch: 1.0,
      jitter: 0.02,
      minGapMs: 120,
      fallback: () => {
        [587, 740, 880, 1174].forEach((f, i) => this.playTone(f, 0.16, 'triangle', 0.045, i * 0.06));
      }
    });
  }

  /** Fabricação na forja: bigorna + acorde caloroso. */
  playCraft() {
    this._playSfxBuffer('sfx-craft', {
      gain: 0.60,
      pitch: 1.0,
      jitter: 0.025,
      minGapMs: 100,
      fallback: () => {
        this.playPick();
        [523, 659, 784].forEach((f, i) => this.playTone(f, 0.14, 'triangle', 0.04, 0.1 + i * 0.07));
      }
    });
  }

  /** Aprimorar equipamento: bigorna + brilho (sucesso) ou estalo grave (falha). */
  playEnhance(success = true) {
    const id = success ? 'sfx-enhance-ok' : 'sfx-enhance-fail';
    this._playSfxBuffer(id, {
      gain: 0.62,
      pitch: 1.0,
      jitter: 0.02,
      minGapMs: 100,
      fallback: () => {
        if (success) [587, 880, 1175].forEach((f, i) => this.playTone(f, 0.16, 'triangle', 0.045, i * 0.07));
        else this.playTone(145, 0.26, 'sawtooth', 0.045);
      }
    });
  }

  /** Missão aceita: pergaminho + trompa medieval acolhedora. */
  playQuestAccept() {
    this._playSfxBuffer('sfx-quest-accept', {
      gain: 0.62,
      pitch: 1.0,
      jitter: 0.015,
      minGapMs: 140,
      fallback: () => {
        this.playTone(293.7, 0.18, 'triangle', 0.05);
        this.playTone(440, 0.34, 'triangle', 0.055, 0.14);
      }
    });
  }

  /** Missão concluída: fanfarra triunfante de alaúde e trompa. */
  playQuestComplete() {
    this._playSfxBuffer('sfx-quest-complete', {
      gain: 0.68,
      pitch: 1.0,
      jitter: 0.01,
      minGapMs: 180,
      fallback: () => {
        [392, 494, 587, 784].forEach((f, i) => this.playTone(f, 0.22, 'triangle', 0.055, i * 0.11));
      }
    });
  }

  /** Subiu de nível: harpa + trompa heroica. */
  playLevelUp() {
    this._playSfxBuffer('sfx-levelup', {
      gain: 0.70,
      pitch: 1.0,
      jitter: 0.01,
      minGapMs: 200,
      fallback: () => {
        [523, 659, 784, 1047].forEach((f, i) => this.playTone(f, 0.2, 'triangle', 0.055, i * 0.1));
      }
    });
  }

  /** Conquista desbloqueada: cascata cristalina. */
  playAchievement() {
    this._playSfxBuffer('sfx-achievement', {
      gain: 0.64,
      pitch: 1.0,
      jitter: 0.015,
      minGapMs: 150,
      fallback: () => {
        [659, 830, 988, 1319].forEach((f, i) => this.playTone(f, 0.16, 'triangle', 0.05, i * 0.075));
      }
    });
  }

  /** Clique tátil de botão da interface (madeira/pergaminho). */
  playClick() {
    this._playSfxBuffer('sfx-click', {
      gain: 0.42,
      pitch: 1.0,
      jitter: 0.04,
      minGapMs: 30,
      fallback: () => {
        this.playTone(760, 0.04, 'triangle', 0.03);
      }
    });
  }

  /** Ação bloqueada / negada (já chamada por RegionWorld). */
  playDeny() {
    this._playSfxBuffer('sfx-deny', {
      gain: 0.48,
      pitch: 1.0,
      jitter: 0.03,
      minGapMs: 90,
      fallback: () => {
        this.playTone(200, 0.08, 'triangle', 0.04);
        this.playTone(155, 0.11, 'triangle', 0.04, 0.07);
      }
    });
  }

  /** Rotação suave da câmera 2.5D (dir = 1 horário, -1 anti-horário). */
  playCameraSwoosh(dir = 1) {
    const pitch = dir >= 0 ? 1.04 : 0.94;
    this._playSfxBuffer('sfx-camera-swoosh', {
      gain: 0.34,
      pitch,
      jitter: 0.03,
      minGapMs: 100,
      fallback: () => {
        this._playNoiseBurst({ duration: 0.16, cutoff: 1000 * pitch, q: 1.3, gain: 0.055 });
      }
    });
  }

  // =========================================================================
  // ATMOSPHERE, TIME-OF-DAY & DRAMATIC CUES
  // =========================================================================

  /** Rugido grave de dragão / chefe. */
  playRoar() {
    this._playSfxBuffer('sfx-roar', {
      gain: 0.68,
      pitch: 1.0,
      jitter: 0.04,
      minGapMs: 250,
      fallback: () => {
        this.playTone(90, 0.75, 'sawtooth', 0.055);
        this.playTone(62, 0.95, 'triangle', 0.06, 0.12);
      }
    });
  }

  /** Derrota do herói: cadência solene em ré menor. */
  playDeath() {
    this._playSfxBuffer('sfx-death', {
      gain: 0.64,
      pitch: 1.0,
      jitter: 0.01,
      minGapMs: 200,
      fallback: () => {
        this.playTone(220, 0.25, 'triangle', 0.055);
        this.playTone(146.8, 0.4, 'triangle', 0.05, 0.18);
      }
    });
  }

  /** Alerta de anoitecer / invasão / raid (respeita config opcional de frequência). */
  playNightWarning(config = {}) {
    const f1 = Number(config?.frequency) || 440;
    const f2 = Number(config?.secondFrequency) || 330;
    const dur = Number(config?.duration) || 0.22;
    const vol = Math.min(0.08, Number(config?.volume) || 0.055);
    this.playTone(f1, dur, 'triangle', vol);
    this.playTone(f1 * 1.5, dur * 0.85, 'sine', vol * 0.45, 0.01);
    this.playTone(f2, dur * 1.15, 'triangle', vol, dur + 0.12);
    this.playTone(f2 * 1.5, dur, 'sine', vol * 0.4, dur + 0.13);
  }

  /** Anoitecer: trompa grave da vigília. */
  playNightfall() {
    this._playSfxBuffer('sfx-nightfall', {
      gain: 0.58,
      pitch: 1.0,
      jitter: 0.01,
      minGapMs: 300,
      fallback: () => {
        this.playTone(220, 0.3, 'triangle', 0.05);
        this.playTone(165, 0.42, 'triangle', 0.045, 0.2);
      }
    });
  }

  /** Amanhecer: flauta pastoral matinal e harpa. */
  playDawn() {
    this._playSfxBuffer('sfx-dawn', {
      gain: 0.56,
      pitch: 1.0,
      jitter: 0.01,
      minGapMs: 300,
      fallback: () => {
        this.playTone(392, 0.22, 'sine', 0.045);
        this.playTone(587, 0.32, 'sine', 0.045, 0.16);
      }
    });
  }
}
