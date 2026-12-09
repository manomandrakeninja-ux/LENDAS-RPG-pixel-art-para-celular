// Luz local, piscinas douradas de lampião e rastro do golpe (só matemática e cores da paleta-mestre, sem Phaser).
/** Degraus da luz em volta de cada fonte e do halo quente. */
export const LEVELS = 12;
export const GLOW_LEVELS = 8;

// Rampas de halo (do centro para fora), todas estritamente em PALETTE (src/art/palette.js).
export const HALO = {
  fire: ['#ffeb57', '#ffc825', '#ffa214', '#ed7614', '#e07438', '#c64524', '#8e251d', '#571c27'],
  lamp: ['#ffeb57', '#ffc825', '#ffa214', '#edab50', '#ed7614', '#e07438', '#c64524', '#8e251d'],
  lantern: ['#ffeb57', '#ffc825', '#ffa214', '#edab50', '#e07438', '#8e251d'],
  waylight: ['#ffeb57', '#ffc825', '#ffa214', '#edab50', '#ed7614', '#e07438', '#c64524'],
  forge: ['#ffc825', '#ffa214', '#ff5000', '#e07438', '#c64524', '#8e251d', '#571c27'],
  lava: ['#ffa214', '#ff5000', '#c64524', '#8e251d', '#571c27'],
  crystal: ['#94fdff', '#00cdf9', '#0098dc', '#0069aa', '#00396d'],
  ice: ['#ffffff', '#d5e8ef', '#9cc8e6', '#657392', '#424c6e'],
  shroom: ['#d3fc7e', '#99e65f', '#5ac54f', '#33984b', '#1e6f50'],
  torch: ['#ffeb57', '#ffc825', '#ffa214', '#e07438', '#c64524', '#8e251d']
};
export const hexRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
export const HALO_RGB = Object.fromEntries(Object.entries(HALO).map(([key, ramp]) => [key, ramp.map(hexRgb)]));

// Força do halo e intensidade de tremulação por tipo de fonte.
export const KIND = {
  fire: { glow: 0.6, flicker: 0.07 },
  torch: { glow: 0.54, flicker: 0.07 },
  lamp: { glow: 0.58, flicker: 0.045 },
  lantern: { glow: 0.56, flicker: 0.04 },
  waylight: { glow: 0.62, flicker: 0.06 },
  forge: { glow: 0.54, flicker: 0.05 },
  lava: { glow: 0.4, flicker: 0.04 },
  crystal: { glow: 0.46, flicker: 0.02 },
  ice: { glow: 0.44, flicker: 0.02 },
  shroom: { glow: 0.34, flicker: 0.03 }
};

// Transição suave (0 no centro da luz, 1 no fim do degradê).
const smoothstep = (value) => {
  const t = Math.min(1, Math.max(0, value));
  return t * t * (3 - 2 * t);
};

/** Degrau de luz (0..1) a `distance` de uma fonte com núcleo `radius` e borda `falloff`. */
export function lightBand(distance, radius, falloff, levels = LEVELS) {
  const core = radius * 0.4;
  if (distance <= core) return 1;
  const raw = 1 - smoothstep((distance - core) / (radius - core + falloff));
  return raw <= 0 ? 0 : Math.ceil(raw * levels) / levels;
}

/**
 * Desenha uma piscina de luz quantizada em degraus pixel art (sem blur nem gradiente suave),
 * achatada em elipse para projetar calor dourado no chão sob lampiões, fogueira e faróis.
 */
export function renderQuantizedLightPool(width, height, kind = 'lantern', { steps = 5, maxAlpha = 180 } = {}) {
  const data = new Uint8ClampedArray(width * height * 4);
  const ramp = HALO_RGB[kind] ?? HALO_RGB.lamp;
  const cx = width / 2;
  const cy = height / 2;
  const rx = width / 2;
  const ry = height / 2;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const nx = (x + 0.5 - cx) / rx;
      const ny = (y + 0.5 - cy) / ry;
      const d = Math.hypot(nx, ny);
      if (d >= 1) continue;
      // Anéis concêntricos discretos + dither xadrez leve na fronteira entre anéis.
      const checker = ((x + y) & 1) ? 0.04 : -0.04;
      const raw = Math.max(0, Math.min(1, 1 - d + checker));
      const band = Math.ceil(raw * steps) / steps;
      if (band <= 0) continue;
      const toneIndex = Math.min(ramp.length - 1, Math.floor((1 - band) * (ramp.length - 1)));
      const [r, g, b] = ramp[toneIndex];
      const alpha = Math.round(band * band * maxAlpha);
      const offset = (y * width + x) * 4;
      data[offset] = r;
      data[offset + 1] = g;
      data[offset + 2] = b;
      data[offset + 3] = alpha;
    }
  }
  return data;
}

// Rastro do golpe (Fase 20E): meia-lua em pixel art, como o "ATAQUE" da referência.
export const ARC_SIZE = 56;
export const ARC_FRAMES = 4;
export const ARC_TONES = {
  normal: ['#ffffff', '#c7cfdd', '#92a1b9', '#657392'],
  finisher: ['#ffffff', '#ffeb57', '#ffa214', '#c64524']
};

const mixHex = (a, b, t) => '#' + hexRgb(a).map((v, i) => Math.round(v + (hexRgb(b)[i] - v) * t).toString(16).padStart(2, '0')).join('');

/**
 * Cor do arco pelo material da arma (cor de destaque da lâmina): gelo azul, lava laranja...
 * Armas cinzentas (ferro, enferrujada) ficam com o arco branco-aço de sempre.
 */
export function arcTonesFor(accent, main = null) {
  const ok = (hex) => /^#[0-9a-f]{6}$/i.test(hex ?? '');
  const chroma = (hex) => { const c = hexRgb(hex); return Math.max(...c) - Math.min(...c); };
  if (!ok(accent)) return ARC_TONES.normal;
  if (chroma(accent) < 48 && Math.min(...hexRgb(accent)) > 190 && ok(main) && chroma(main) >= 48) accent = main;
  if (chroma(accent) < 48) return ARC_TONES.normal;
  const max = Math.max(...hexRgb(accent));
  const lift = max < 200 ? mixHex(accent, '#ffffff', (200 - max) / 255) : accent;
  return ['#ffffff', mixHex(lift, '#ffffff', 0.5), lift, mixHex(accent, '#1a1420', 0.4)];
}

// Onda do especial: 6 quadros de anel em 3 tons (+ pontilhado de dentro), do raio 18 ao 108.
export const WAVE_FRAMES = 6;
export const WAVE_SIZE = 224;
export const WAVE_TONES = ['#ffffff', '#ffeb57', '#ffa214', '#c64524'];
export const waveRadius = (frame) => 18 + frame * 18;

/** Pixel da onda: tom 0..3 ou -1 fora (o miolo do anel é pontilhado, o fio de fora é o mais claro). */
export function waveTone(x, y, frame) {
  const r = waveRadius(frame);
  const d = Math.hypot(x + 0.5 - WAVE_SIZE / 2, y + 0.5 - WAVE_SIZE / 2);
  const depth = r - d;
  const thin = frame >= WAVE_FRAMES - 2 ? 0.6 : 1;
  if (depth < 0 || depth > 15 * thin) return -1;
  if (depth < 2) return 0;
  if (depth < 5 * thin) return 1;
  if (depth < 9 * thin) return 2;
  return (x + y) % 2 === 0 ? 3 : -1;
}

/** Pixel do arco: tom (0 = fio claro ... 3 = borda) ou -1 fora. */
export function swingArcTone(x, y, frame) {
  const R = 25;
  const dx = x + 0.5 - ARC_SIZE / 2;
  const dy = y + 0.5 - ARC_SIZE / 2;
  const outer = Math.hypot(dx, dy);
  const inner = Math.hypot(dx + 12, dy);
  if (outer > R || inner < R) return -1;
  const angle = Math.atan2(dy, dx);
  const sweep = [-0.3, 0.6, 1.85, 1.85][frame];
  if (angle > sweep || angle < -1.85) return -1;
  const depth = R - outer;
  if (frame === 3 && (depth > 3.2 || angle < -0.6)) return -1;
  if (frame === 2 && angle < -1.2 && depth > 2.2) return -1;
  if (depth < 1.2) return 0;
  if (depth < 2.8) return 1;
  if (inner - R > 1.2) return 2;
  return 3;
}
