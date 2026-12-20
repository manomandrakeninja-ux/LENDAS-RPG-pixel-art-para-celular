import Phaser from 'phaser';
import { PixelCanvas, hash } from './pixel.js';
import { renderQuantizedLightPool } from './light.js';
import { lanternFlicker } from './emissive.js';

// Vila do Vale (Acampamento) — composição arquitetônica organizada em distritos medievais:
// - 1 única textura NEAREST (760×680) para toda a praça (1 draw call, 0 custo de FPS no celular):
//   * Praça central ampla de terra quente ocre (sem pernas soltas nem linhas de grade)
//   * Anel central concêntrico de lajes de pedra encaixadas em volta da Fogueira
//   * Alamedas de paralelepípedos medievais em fiadas contínuas (Sul, Norte, Mercado Leste, Forja Oeste)
//   * Santuário circular de pedra sob o Portal Dourado (Oeste) e canteiro circular sob o Velho Abeto (Leste)
//   * Canteiros floridos com borda de madeira emoldurando os gramados simétricos da praça
// - Adereços do atlas 'biome' (Nano Banana) distribuídos em eixos simétricos sem sobreposição.
// - Piscinas douradas quantizadas (sem blur) sob os 4 lampiões, fogueira, forja e portal.

const PLAZA_KEY = 'village-plaza-ground-v3';
const POOL_WARM_KEY = 'village-pool-warm';
const POOL_PORTAL_KEY = 'village-pool-portal';
const MOTE_KEY = 'village-sun-mote';
const PLAZA_W = 760;
const PLAZA_H = 680;
const CX = PLAZA_W >> 1;
const CY = (PLAZA_H >> 1) - 10;

// Paleta 100% dentro de PALETTE (src/art/palette.js).
const DIRT = ['#391f21', '#5d2c28', '#8a4836', '#ad7954', '#cba36f', '#e69c69'];
const COBBLE = ['#391f21', '#5d5d5d', '#775c5b', '#918275', '#b4b4b4', '#cba36f'];
const MOSS = ['#1e6f50', '#33984b', '#5ac54f', '#99e65f'];
const WOOD = ['#391f21', '#5d2c28', '#8a4836', '#ad7954'];
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function distToSegment(px, py, ax, ay, bx, by) {
  const vx = bx - ax;
  const vy = by - ay;
  const len2 = vx * vx + vy * vy || 1;
  const t = clamp(((px - ax) * vx + (py - ay) * vy) / len2, 0, 1);
  return Math.hypot(px - (ax + vx * t), py - (ay + vy * t));
}

function roundedBoxDist(px, py, cx, cy, halfW, halfH, r) {
  const qx = Math.abs(px - cx) - (halfW - r);
  const qy = Math.abs(py - cy) - (halfH - r);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}

/**
 * Desenha uma área pavimentada de paralelepípedos medievais em fiadas contínuas (running bond)
 * com rejunte fino de 1 px e acabamento chanfrado — sem pedras soltas espalhadas.
 */
function drawRunningBondPaving(c, wx0, wy0, width, height, seed, {
  horizontal = false,
  fadeStart = true,
  fadeEnd = true,
  curbSides = true
} = {}) {
  const x0 = Math.round(CX + wx0);
  const y0 = Math.round(CY + wy0);
  const rowStep = 7;
  const stoneMin = 8;
  const stoneSpan = 4;

  // Base de argamassa escura onde houver pedra (mantém rejunte contínuo de 1 px).
  const putBrick = (bx, by, bw, bh, bSeed, isCurb = false) => {
    const roll = hash(bx, by, bSeed);
    const face = isCurb ? COBBLE[3] : roll > 0.52 ? COBBLE[3] : roll > 0.2 ? COBBLE[2] : '#858585';
    const hi = isCurb ? COBBLE[4] : hash(bx, by, bSeed + 1) > 0.5 ? COBBLE[5] : COBBLE[4];
    const shade = COBBLE[1];
    // Rejunte escuro em volta do bloco.
    c.rect(bx - 1, by - 1, bw + 2, bh + 2, COBBLE[0]);
    for (let py = 0; py < bh; py += 1) {
      for (let px = 0; px < bw; px += 1) {
        // Cantinho chanfrado para aspecto medieval artesanal.
        const corner = (px === 0 || px === bw - 1) && (py === 0 || py === bh - 1);
        if (corner && bw >= 5 && bh >= 4) continue;
        let col = face;
        if (py === bh - 1 || px === bw - 1) col = shade;
        else if (py === 0 && px < bw - 1) col = hi;
        else if (px === 0 && py < bh - 1) col = COBBLE[3];
        c.pixel(bx + px, by + py, col);
      }
    }
    // Toque sutil de musgo raro na borda externa do meio-fio.
    if (isCurb && hash(bx, by, bSeed + 7) > 0.72) {
      c.pixel(bx, by + bh, MOSS[1]);
      c.pixel(bx + 1, by + bh, MOSS[0]);
    }
  };

  if (!horizontal) {
    // Avenida vertical (ex.: Sul e Norte).
    const rows = Math.floor(height / rowStep);
    for (let r = 0; r < rows; r += 1) {
      const by = y0 + r * rowStep;
      const edgeT = Math.min(fadeStart ? r : 99, fadeEnd ? (rows - 1 - r) : 99);
      const stagger = (r % 2) * 5;
      // Meio-fio lateral contínuo nas bordas esquerda e direita.
      if (curbSides && edgeT >= 1) {
        putBrick(x0, by, 5, rowStep - 1, seed + r * 3, true);
        putBrick(x0 + width - 5, by, 5, rowStep - 1, seed + r * 3 + 1, true);
      }
      let cursor = x0 + (curbSides ? 6 : 0) - stagger;
      const maxX = x0 + width - (curbSides ? 6 : 0);
      let colIdx = 0;
      while (cursor < maxX) {
        const bw = stoneMin + Math.floor(hash(colIdx, r, seed + 17) * stoneSpan);
        const bx = Math.max(x0 + (curbSides ? 6 : 0), cursor);
        const clippedW = Math.min(maxX - bx, cursor + bw - 1 - bx);
        if (clippedW >= 4) {
          // Nas pontas (fade), omite só 2-3 pedras da última linha para transição orgânica na terra.
          const skip = edgeT === 0 && hash(colIdx, r, seed + 29) > 0.55;
          if (!skip) putBrick(bx, by, clippedW, rowStep - 1, seed + r * 31 + colIdx);
        }
        cursor += bw;
        colIdx += 1;
      }
    }
  } else {
    // Alameda horizontal (ex.: Leste Mercado e Oeste Forja).
    const cols = Math.floor(width / rowStep);
    for (let col = 0; col < cols; col += 1) {
      const bx = x0 + col * rowStep;
      const edgeT = Math.min(fadeStart ? col : 99, fadeEnd ? (cols - 1 - col) : 99);
      const stagger = (col % 2) * 5;
      if (curbSides && edgeT >= 1) {
        putBrick(bx, y0, rowStep - 1, 5, seed + col * 3, true);
        putBrick(bx, y0 + height - 5, rowStep - 1, 5, seed + col * 3 + 1, true);
      }
      let cursor = y0 + (curbSides ? 6 : 0) - stagger;
      const maxY = y0 + height - (curbSides ? 6 : 0);
      let rowIdx = 0;
      while (cursor < maxY) {
        const bh = stoneMin + Math.floor(hash(col, rowIdx, seed + 19) * stoneSpan);
        const by = Math.max(y0 + (curbSides ? 6 : 0), cursor);
        const clippedH = Math.min(maxY - by, cursor + bh - 1 - by);
        if (clippedH >= 4) {
          const skip = edgeT === 0 && hash(col, rowIdx, seed + 31) > 0.55;
          if (!skip) putBrick(bx, by, rowStep - 1, clippedH, seed + col * 31 + rowIdx);
        }
        cursor += bh;
        rowIdx += 1;
      }
    }
  }
}

/**
 * Desenha uma praça circular de lajes de pedra concêntricas (com meio-fio chanfrado e rejunte radial),
 * usada na Fogueira central, no Santuário do Portal Dourado e no canteiro do Velho Abeto.
 */
function drawCircularStonePlaza(c, wx, wy, outerR, innerR, seed, { squashY = 0.84, fillCenter = null, rings = 3 } = {}) {
  const cx = Math.round(CX + wx);
  const cy = Math.round(CY + wy);
  const band = (outerR - innerR) / rings;
  for (let y = Math.floor(cy - outerR * squashY - 3); y <= Math.ceil(cy + outerR * squashY + 3); y += 1) {
    for (let x = Math.floor(cx - outerR - 3); x <= Math.ceil(cx + outerR + 3); x += 1) {
      const dx = x - cx;
      const dy = (y - cy) / squashY;
      const r = Math.hypot(dx, dy);
      if (r > outerR + 1.4) continue;
      if (r < innerR) {
        if (fillCenter) c.pixel(x, y, fillCenter);
        continue;
      }
      // Borda externa (sombra de contato no chão).
      if (r > outerR) {
        c.pixel(x, y, COBBLE[0]);
        continue;
      }
      const ringIdx = Math.min(rings - 1, Math.floor((r - innerR) / band));
      const localR = (r - innerR) - ringIdx * band;
      const ringRadius = innerR + (ringIdx + 0.5) * band;
      const sectors = Math.max(8, Math.round((2 * Math.PI * ringRadius) / 14));
      const angle = (Math.atan2(dy, dx) + Math.PI * 2 + (ringIdx % 2) * (Math.PI / sectors)) % (Math.PI * 2);
      const sectorF = (angle / (Math.PI * 2)) * sectors;
      const sectorIdx = Math.floor(sectorF);
      const fracA = sectorF - sectorIdx;
      const arcDist = Math.min(fracA, 1 - fracA) * (2 * Math.PI * ringRadius / sectors);
      // Rejunte escuro fino de 1 px entre anéis e entre lajes radiais.
      const isMortar = localR < 1.05 || (band - localR) < 0.7 || arcDist < 0.85;
      if (isMortar) {
        c.pixel(x, y, COBBLE[0]);
        continue;
      }
      const isOuterCurb = ringIdx === rings - 1;
      const roll = hash(sectorIdx, ringIdx, seed);
      let col = isOuterCurb ? COBBLE[3] : roll > 0.52 ? COBBLE[3] : roll > 0.22 ? COBBLE[2] : '#858585';
      // Chanfro iluminado (alto/esquerda) e sombra (baixo/direita) dentro de cada laje.
      const lightEdge = (dy < 0 && localR > band - 2.2) || (dy >= 0 && localR < 2.2) || (dx < 0 && fracA < 0.14);
      const shadowEdge = (dy >= 0 && localR > band - 1.9) || (dx > 0 && fracA > 0.86);
      if (lightEdge) col = isOuterCurb ? COBBLE[4] : COBBLE[5];
      else if (shadowEdge) col = COBBLE[1];
      c.pixel(x, y, col);
    }
  }
}

/** Canteiro florido com borda de madeira para emoldurar os gramados da praça. */
function drawFlowerbed(c, wx, wy, w, h, seed) {
  const x0 = Math.round(CX + wx - w / 2);
  const y0 = Math.round(CY + wy - h / 2);
  // Sombra embaixo da caixa.
  c.rect(x0 + 1, y0 + h, w, 2, '#1a1932', 120);
  // Moldura de tábuas de madeira.
  c.rect(x0, y0, w, h, WOOD[0]);
  c.rect(x0 + 1, y0 + 1, w - 2, h - 2, WOOD[2]);
  c.rect(x0 + 1, y0 + 1, w - 2, 1, WOOD[3]);
  // Terra escura e folhagem aparada dentro do canteiro.
  c.rect(x0 + 2, y0 + 2, w - 4, h - 4, DIRT[1]);
  for (let py = y0 + 2; py < y0 + h - 2; py += 1) {
    for (let px = x0 + 2; px < x0 + w - 2; px += 1) {
      const r = hash(px, py, seed);
      if (r > 0.32) c.pixel(px, py, r > 0.72 ? MOSS[2] : MOSS[1]);
      else c.pixel(px, py, MOSS[0]);
    }
  }
  // Florzinhas coloridas (branco, ouro, vermelho-rosa) bem distribuídas.
  const petals = ['#f9e6cf', '#ffeb57', '#f68187', '#ffc825'];
  for (let px = x0 + 4; px < x0 + w - 4; px += 5) {
    const fy = y0 + 3 + Math.floor(hash(px, y0, seed + 5) * Math.max(1, h - 6));
    const col = petals[Math.floor(hash(px, fy, seed + 9) * petals.length)];
    c.pixel(px, fy, col);
    c.pixel(px + 1, fy, col);
    c.pixel(px, fy - 1, '#ffffff');
  }
}

/** Gera a textura única (760×680 NEAREST) da praça arquitetônica da vila. */
function ensurePlazaTexture(scene) {
  if (scene.textures.exists(PLAZA_KEY)) return PLAZA_KEY;
  const c = new PixelCanvas(PLAZA_W, PLAZA_H);

  // 1. Base ampla e coesa de terra quente ocre (praça principal + 4 avenidas + santuário + abeto).
  for (let y = 10; y < PLAZA_H - 10; y += 1) {
    const wy = y - CY;
    for (let x = 10; x < PLAZA_W - 10; x += 1) {
      const wx = x - CX;
      const wobble = Math.sin(wx * 0.048 + wy * 0.025) * 4.2 + Math.cos(wy * 0.06 - wx * 0.035) * 3.0;
      // Praça central ampla unindo Fogueira, Forja, Mercado e Barraca Azul.
      let d = roundedBoxDist(wx, wy, 0, 8, 198, 92, 42) + wobble;
      // Avenida Sul larga e reta até o Portão (entre os postes ±78).
      d = Math.min(d, roundedBoxDist(wx, wy, 0, 174, 46, 108, 22) + wobble * 0.55);
      // Pátio Norte até a porta da Casa.
      d = Math.min(d, roundedBoxDist(wx, wy, 0, -104, 48, 62, 24) + wobble * 0.55);
      // Nook do Poço (Nordeste entre Casa e Mercado).
      d = Math.min(d, Math.hypot(wx - 116, (wy + 114) / 0.88) - 46 + wobble * 0.5);
      // Acesso suave à Fazenda (Sudoeste).
      d = Math.min(d, distToSegment(wx, wy, -58, 98, -148, 186) - 24 + wobble * 0.55);
      // Santuário do Portal Dourado (Oeste) + ponte curta.
      d = Math.min(d, Math.hypot(wx + 268, (wy - 56) / 0.88) - 56 + wobble * 0.45);
      d = Math.min(d, distToSegment(wx, wy, -175, 22, -268, 56) - 22 + wobble * 0.45);
      // Praça do Velho Abeto (Leste) + ponte curta.
      d = Math.min(d, Math.hypot(wx - 284, (wy - 74) / 0.88) - 52 + wobble * 0.45);
      d = Math.min(d, distToSegment(wx, wy, 172, 42, 284, 74) - 22 + wobble * 0.45);

      if (d > 2.2) continue;
      if (d > 0) {
        if (hash(x, y, 71) > 0.58) c.pixel(x, y, DIRT[1], 190);
        continue;
      }
      const n = (Math.sin(wx * 0.07) * Math.cos(wy * 0.065) + 1) * 0.5;
      const bayer = (BAYER[(y & 3) * 4 + (x & 3)] / 16 - 0.5) * 0.14;
      const val = n + bayer;
      let color = val < 0.28 ? DIRT[2] : val < 0.76 ? DIRT[3] : DIRT[4];
      if (d > -2.4) color = DIRT[1];
      else if (d > -5.0 && hash(x, y, 75) > 0.45) color = DIRT[2];
      else if (hash(x, y, 79) > 0.994) color = DIRT[5];
      c.pixel(x, y, color, 255);
    }
  }

  // 2. Pavimentação em fiadas contínuas (paralelepípedos medievais bem alinhados nos 4 eixos).
  // Avenida Sul principal (entre os postes ±78 até o anel central).
  drawRunningBondPaving(c, -26, 68, 52, 182, 301, { horizontal: false, fadeStart: false, fadeEnd: true });
  // Pátio Norte (do anel central até a Casa).
  drawRunningBondPaving(c, -22, -138, 44, 96, 311, { horizontal: false, fadeStart: true, fadeEnd: false });
  // Alameda Leste do Mercado (do anel central até o Mercado e Barraca Azul).
  drawRunningBondPaving(c, 58, -14, 128, 38, 321, { horizontal: true, fadeStart: false, fadeEnd: true });
  // Alameda Oeste da Forja (simétrica à Leste).
  drawRunningBondPaving(c, -182, -14, 124, 38, 331, { horizontal: true, fadeStart: true, fadeEnd: false });

  // 3. Anel central concêntrico de lajes de pedra em volta da Fogueira (0, +16) — peça central da praça!
  drawCircularStonePlaza(c, 0, 16, 66, 26, 401, { squashY: 0.84, rings: 3 });

  // 4. Santuário circular pavimentado sob o Portal Dourado (Oeste) — ecoando a referência!
  drawCircularStonePlaza(c, -268, 56, 44, 14, 421, { squashY: 0.82, fillCenter: DIRT[4], rings: 2 });

  // 5. Canteiro circular de pedra sob o Velho Abeto (Leste) — ecoando a referência!
  drawCircularStonePlaza(c, 284, 74, 40, 22, 431, { squashY: 0.82, fillCenter: DIRT[1], rings: 2 });

  // 6. Pequena base de pedra sob o Poço dos Desejos (+124, -148 — alinhado com o poço 3D e livre de Lívia).
  drawCircularStonePlaza(c, 124, -148, 28, 10, 441, { squashY: 0.82, rings: 2 });

  // 7. Canteiros floridos simétricos com borda de madeira emoldurando a praça norte e sul.
  drawFlowerbed(c, -58, -94, 28, 12, 501);
  drawFlowerbed(c, 58, -94, 28, 12, 502);
  drawFlowerbed(c, -56, 152, 26, 12, 503);
  drawFlowerbed(c, 56, 152, 26, 12, 504);

  const tex = scene.textures.createCanvas(PLAZA_KEY, PLAZA_W, PLAZA_H);
  tex.getContext().putImageData(new ImageData(c.data, PLAZA_W, PLAZA_H), 0, 0);
  tex.setFilter(Phaser.Textures.FilterMode.NEAREST);
  tex.refresh();
  return PLAZA_KEY;
}

function ensurePoolTexture(scene, key, width, height, kind, maxAlpha) {
  if (scene.textures.exists(key)) return key;
  const data = renderQuantizedLightPool(width, height, kind, { steps: 5, maxAlpha });
  const tex = scene.textures.createCanvas(key, width, height);
  tex.getContext().putImageData(new ImageData(data, width, height), 0, 0);
  tex.setFilter(Phaser.Textures.FilterMode.NEAREST);
  tex.refresh();
  return key;
}

function ensureMoteTexture(scene) {
  if (scene.textures.exists(MOTE_KEY)) return MOTE_KEY;
  const c = new PixelCanvas(4, 4);
  c.rect(1, 1, 2, 2, '#ffeb57', 235);
  c.pixel(0, 1, '#f9e6cf', 120);
  c.pixel(3, 2, '#f9e6cf', 120);
  const tex = scene.textures.createCanvas(MOTE_KEY, 4, 4);
  tex.getContext().putImageData(new ImageData(c.data, 4, 4), 0, 0);
  tex.setFilter(Phaser.Textures.FilterMode.NEAREST);
  tex.refresh();
  return MOTE_KEY;
}

export class VillageAtmosphere {
  constructor(scene, shadowSystem) {
    this.scene = scene;
    this.shadows = shadowSystem;
    this.simple = false;
    this.props = [];
    this.pools = [];
    this.motes = [];
    this.allObjects = [];
    const camp = scene.camp;
    if (!camp) return;
    this.cx = camp.x;
    this.cy = camp.y;
    this.build();
  }

  build() {
    const scene = this.scene;
    // 1. Praça e calçamento arquitetônico (1 único sprite NEAREST no chão).
    const plazaKey = ensurePlazaTexture(scene);
    this.plaza = scene.add.image(this.cx, this.cy + 10, plazaKey)
      .setOrigin(0.5, 0.5)
      .setDepth(-998.5);
    this.plaza.skipBillboard = true;
    this.allObjects.push(this.plaza);

    // 2. Adereços medievais organizados por distrito (simetria exata, caminhos 100% livres).
    const hasBiome = scene.textures.exists('biome');
    const biomeTex = hasBiome ? scene.textures.get('biome') : null;
    const placeProp = (frame, dx, dy, { scale = 1, originY = 0.94, depthOffset = 8, shadow = true } = {}) => {
      if (!biomeTex?.has(frame)) return null;
      const x = this.cx + dx;
      const y = this.cy + dy;
      const sprite = scene.add.image(x, y, 'biome', frame)
        .setOrigin(0.5, originY)
        .setScale(scale)
        .setDepth(y + depthOffset);
      this.props.push(sprite);
      this.allObjects.push(sprite);
      if (shadow) this.shadows?.register([sprite]);
      return sprite;
    };

    // --- Centro da Praça: 4 lampiões simétricos (±78, -68 com os postes do acampamento ±78, +120) + bandeirinhas (±106, -98) ---
    placeProp('village-lantern-lit', -78, -68, { scale: 1.0, depthOffset: 10 });
    placeProp('village-lantern-lit', 78, -68, { scale: 1.0, depthOffset: 10 });
    placeProp('village-bunting', -106, -98, { scale: 0.96, originY: 0.95, depthOffset: 14, shadow: false });
    placeProp('village-bunting', 106, -98, { scale: 0.96, originY: 0.95, depthOffset: 14, shadow: false });
    placeProp('village-board', -112, 116, { scale: 0.94, depthOffset: 8 });

    // --- Ala do Mercado (Leste): Poço no recanto nordeste, Barraca Azul alinhada, Barris junto à barraca, Velho Abeto no canteiro ---
    placeProp('village-well', 124, -148, { scale: 0.98, depthOffset: 8 });
    placeProp('village-stall-blue', 148, 56, { scale: 0.96, depthOffset: 10 });
    placeProp('village-barrels', 214, 52, { scale: 0.9, depthOffset: 6 });
    placeProp('village-pine-festive', 284, 74, { scale: 1.12, depthOffset: 12 });

    // --- Ala da Forja & Santuário do Portal (Oeste): Barris junto à Forja e Portal Dourado no santuário circular ---
    placeProp('village-barrels', -132, -10, { scale: 0.9, depthOffset: 6 });
    placeProp('village-portal', -268, 56, { scale: 1.08, depthOffset: 12 });

    // 3. Piscinas douradas de luz no chão (estritamente abaixo dos personagens, com alfa calibrado
    //    para nunca estourar o herói à noite — correção QA #60).
    const warmPoolKey = ensurePoolTexture(scene, POOL_WARM_KEY, 116, 82, 'lantern', 125);
    const portalPoolKey = ensurePoolTexture(scene, POOL_PORTAL_KEY, 132, 92, 'waylight', 135);
    const addPool = (dx, dy, scaleX, scaleY, baseDay, baseNight, seed, key = warmPoolKey) => {
      const img = scene.add.image(this.cx + dx, this.cy + dy, key)
        .setOrigin(0.5, 0.5)
        .setScale(scaleX, scaleY)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDepth(-998.2)
        .setAlpha(baseDay);
      img.skipBillboard = true;
      this.pools.push({ img, baseDay, baseNight, seed });
      this.allObjects.push(img);
    };
    addPool(0, 16, 1.35, 1.3, 0.16, 0.34, 1.1);            // Fogueira central
    addPool(-78, 114, 0.88, 0.88, 0.14, 0.32, 2.3);       // Lampião sul-oeste
    addPool(78, 114, 0.88, 0.88, 0.14, 0.32, 3.7);        // Lampião sul-leste
    addPool(-78, -72, 0.88, 0.88, 0.14, 0.32, 4.9);       // Lampião norte-oeste
    addPool(78, -72, 0.88, 0.88, 0.14, 0.32, 6.1);        // Lampião norte-leste
    addPool(-195, -42, 0.95, 0.88, 0.16, 0.32, 7.4);      // Forja
    addPool(-268, 54, 1.0, 0.94, 0.22, 0.42, 8.8, portalPoolKey); // Portal Dourado

    // 4. Partículas ambientais leves adaptativas por bioma (14 sprites em pool, desligados no modo Leve):
    //    folhas de outono, cristais arcanos, flocos de neve, brasas vulcânicas, poeira de cânion e vaga-lumes.
    const moteKey = ensureMoteTexture(scene);
    for (let i = 0; i < 14; i += 1) {
      const ox = (hash(i, 1, 901) - 0.5) * 560;
      const oy = (hash(i, 2, 902) - 0.5) * 420;
      const sprite = scene.add.image(this.cx + ox, this.cy + oy, moteKey)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDepth(this.cy + oy + 160)
        .setAlpha(0.3);
      this.motes.push({
        sprite,
        ox,
        oy,
        phase: hash(i, 3, 903) * Math.PI * 2,
        speed: 0.45 + hash(i, 4, 904) * 0.55,
        rx: 12 + hash(i, 5, 905) * 18,
        ry: 8 + hash(i, 6, 906) * 12
      });
      this.allObjects.push(sprite);
    }

    // 5. Fumaça suave subindo da chaminé da Casa e fagulhas rúnicas no Portal Dourado (6 sprites).
    this.chimneyPuffs = [];
    for (let i = 0; i < 4; i += 1) {
      const puff = scene.add.image(this.cx + 38, this.cy - 235, moteKey)
        .setTint(0xd5e8ef)
        .setScale(1.6)
        .setDepth(this.cy + 120)
        .setAlpha(0.18);
      this.chimneyPuffs.push({ sprite: puff, phase: i * 0.25, baseX: this.cx + 38, baseY: this.cy - 228 });
      this.allObjects.push(puff);
    }
    this.portalSparks = [];
    for (let i = 0; i < 4; i += 1) {
      const sp = scene.add.image(this.cx - 268, this.cy + 40, moteKey)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setTint(0xffeb57)
        .setDepth(this.cy + 80)
        .setAlpha(0.45);
      this.portalSparks.push({ sprite: sp, phase: i * 0.25 });
      this.allObjects.push(sp);
    }

    scene.hudCamera?.ignore(this.allObjects);
  }

  setSimple(simple) {
    this.simple = Boolean(simple);
    for (const mote of this.motes) mote.sprite.setVisible(!this.simple);
    for (const puff of this.chimneyPuffs ?? []) puff.sprite.setVisible(!this.simple);
    for (const sp of this.portalSparks ?? []) sp.sprite.setVisible(!this.simple);
  }

  update(timeMs, timeState) {
    const underground = Boolean(this.scene.regionWorld?.underground);
    const lightLevel = timeState?.lightLevel ?? 0;
    const isDuskOrNight = lightLevel > 0.15;

    for (const pool of this.pools) {
      if (!pool.img.active) continue;
      pool.img.setVisible(!underground);
      if (underground) continue;
      const target = pool.baseDay + (pool.baseNight - pool.baseDay) * lightLevel;
      const flick = this.simple ? 1 : lanternFlicker(timeMs, pool.seed, 0.06);
      pool.img.setAlpha(Math.min(0.46, target * flick));
    }

    if (this.simple || underground) {
      for (const mote of this.motes) if (mote.sprite.visible) mote.sprite.setVisible(false);
      for (const puff of this.chimneyPuffs ?? []) if (puff.sprite.visible) puff.sprite.setVisible(false);
      for (const sp of this.portalSparks ?? []) if (sp.sprite.visible) sp.sprite.setVisible(false);
      return;
    }

    const t = timeMs / 1000;
    const region = this.scene.regionWorld?.currentRegion?.() ?? 'vale';
    const anchorX = this.scene.player?.x ?? this.cx;
    const anchorY = this.scene.player?.y ?? this.cy;
    const biomeAmbient = {
      outono: { tint: [0xffa214, 0xe07438, 0xc64524], driftX: 18, driftY: 10, scale: 1.35, alpha: 0.55 },
      cristal: { tint: [0x94fdff, 0x00cdf9, 0xca52c9], driftX: 4, driftY: -8, scale: 1.2, alpha: 0.6 },
      gelo: { tint: [0xffffff, 0xd5e8ef], driftX: 14, driftY: 22, scale: 1.15, alpha: 0.5 },
      brasa: { tint: [0xffeb57, 0xffa214, 0xff5000], driftX: 6, driftY: -20, scale: 1.25, alpha: 0.65 },
      areia: { tint: [0xf6ca9f, 0xe69c69], driftX: 24, driftY: 4, scale: 1.1, alpha: 0.35 },
      canion: { tint: [0xe69c69, 0xf6ca9f], driftX: 20, driftY: 6, scale: 1.1, alpha: 0.38 },
      brejo: { tint: [0xd3fc7e, 0x99e65f], driftX: 4, driftY: -4, scale: 1.15, alpha: 0.45 },
      brumas: { tint: [0x9cc8e6, 0xd5e8ef], driftX: 10, driftY: -4, scale: 1.3, alpha: 0.42 }
    }[region] ?? { tint: [isDuskOrNight ? 0xd3fc7e : 0xffeb57], driftX: 5, driftY: -3, scale: 1.0, alpha: isDuskOrNight ? 0.62 : 0.28 };

    for (let i = 0; i < this.motes.length; i += 1) {
      const mote = this.motes[i];
      if (!mote.sprite.active) continue;
      mote.sprite.setVisible(true);
      const wrapX = ((mote.ox + t * biomeAmbient.driftX) % 560 + 840) % 560 - 280;
      const wrapY = ((mote.oy + t * biomeAmbient.driftY) % 420 + 630) % 420 - 210;
      const x = anchorX + wrapX + Math.sin(t * mote.speed + mote.phase) * mote.rx;
      const y = anchorY + wrapY + Math.cos(t * mote.speed * 0.8 + mote.phase) * mote.ry;
      mote.sprite.setPosition(x, y).setDepth(y + 160).setScale(biomeAmbient.scale);
      const pulse = 0.5 + 0.5 * Math.sin(t * 2.4 + mote.phase * 2);
      mote.sprite.setAlpha(biomeAmbient.alpha * (0.35 + pulse * 0.65));
      mote.sprite.setTint(biomeAmbient.tint[i % biomeAmbient.tint.length]);
    }

    // Fumaça da chaminé da Casa e fagulhas rúnicas do Portal Dourado.
    for (const puff of this.chimneyPuffs ?? []) {
      if (!puff.sprite.active) continue;
      puff.sprite.setVisible(true);
      const life = (t * 0.28 + puff.phase) % 1;
      puff.sprite.setPosition(puff.baseX + Math.sin(life * 5) * 4 + life * 10, puff.baseY - life * 34);
      puff.sprite.setScale(1.1 + life * 1.4).setAlpha(Math.sin(life * Math.PI) * 0.22);
    }
    for (const sp of this.portalSparks ?? []) {
      if (!sp.sprite.active) continue;
      sp.sprite.setVisible(true);
      const life = (t * 0.55 + sp.phase) % 1;
      const angle = life * Math.PI * 2 + sp.phase * 6;
      sp.sprite.setPosition(this.cx - 268 + Math.cos(angle) * 20, this.cy + 46 - life * 48);
      sp.sprite.setAlpha(Math.sin(life * Math.PI) * 0.6);
    }
  }

  destroy() {
    for (const obj of this.allObjects) obj?.destroy?.();
    this.allObjects = [];
    this.props = [];
    this.pools = [];
    this.motes = [];
  }
}
