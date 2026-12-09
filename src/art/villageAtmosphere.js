import Phaser from 'phaser';
import { PixelCanvas, hash } from './pixel.js';
import { renderQuantizedLightPool } from './light.js';
import { lanternFlicker } from './emissive.js';

// Composição da Vila do Vale (Acampamento):
// - 1 única textura NEAREST de chão da praça (terra quente ocre + calçamento medieval de pedra +
//   anel central de paralelepípedos em volta da fogueira + trilhas orgânicas para cada prédio) = 1 draw call!
// - Adereços artesanais do atlas 'biome' (poço, mural, barraquinha azul, barris, bandeirinhas festivas,
//   pinheiro enfeitado, portal dourado e lampiões medievais) com sombras de contato.
// - Piscinas douradas quantizadas sob lampiões, fogueira, forja e portal (sem blur).
// - Poeira dourada ao sol / vaga-lumes leves ao anoitecer (desligados no modo gráfico Leve).

const PLAZA_KEY = 'village-plaza-ground-v2';
const POOL_WARM_KEY = 'village-pool-warm';
const POOL_PORTAL_KEY = 'village-pool-portal';
const MOTE_KEY = 'village-sun-mote';
const PLAZA_W = 680;
const PLAZA_H = 600;
const CX = PLAZA_W >> 1;
const CY = (PLAZA_H >> 1) - 10;

// Paleta 100% dentro de PALETTE (src/art/palette.js).
const DIRT = ['#391f21', '#5d2c28', '#8a4836', '#ad7954', '#cba36f', '#e69c69'];
const COBBLE = ['#391f21', '#5d5d5d', '#775c5b', '#918275', '#b4b4b4', '#cba36f'];
const MOSS = ['#1e6f50', '#33984b', '#5ac54f', '#494834'];

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function distToSegment(px, py, ax, ay, bx, by) {
  const vx = bx - ax;
  const vy = by - ay;
  const len2 = vx * vx + vy * vy || 1;
  const t = clamp(((px - ax) * vx + (py - ay) * vy) / len2, 0, 1);
  return Math.hypot(px - (ax + vx * t), py - (ay + vy * t));
}

function drawCobbleBlock(canvas, x, y, w, h, seed, { mossy = false } = {}) {
  const mortar = COBBLE[0];
  const dark = COBBLE[1];
  const face = hash(x, y, seed) > 0.45 ? COBBLE[3] : COBBLE[2];
  const hi = hash(x, y, seed + 1) > 0.48 ? COBBLE[5] : COBBLE[4];
  for (let py = 0; py < h; py += 1) {
    for (let px = 0; px < w; px += 1) {
      const corner = (px === 0 || px === w - 1) && (py === 0 || py === h - 1);
      if (corner && w >= 4 && h >= 4) continue;
      let col = face;
      if (py === h - 1 || px === w - 1) col = dark;
      else if (py === 0 && px < w - 1) col = hi;
      else if (px === 0 && py < h - 1) col = COBBLE[3];
      canvas.pixel(x + px, y + py, col);
    }
  }
  for (let px = 1; px < w; px += 1) canvas.pixel(x + px, y + h, mortar);
  for (let py = 1; py < h; py += 1) canvas.pixel(x + w, y + py, mortar);
  if (mossy && hash(x, y, seed + 5) > 0.42) {
    canvas.pixel(x, y + h - 1, MOSS[1]);
    canvas.pixel(x + 1, y + h, MOSS[0]);
  }
}

/** Gera a textura única (680×600 NEAREST) da praça de terra batida e calçamento da vila. */
function ensurePlazaTexture(scene) {
  if (scene.textures.exists(PLAZA_KEY)) return PLAZA_KEY;
  const c = new PixelCanvas(PLAZA_W, PLAZA_H);

  // Segmentos de caminhos saindo da praça central da fogueira (0, +16) até cada prédio e portão sul.
  const roads = [
    [0, 16, 0, 268, 38],     // avenida sul até o portão (entre os postes de luz)
    [0, 16, 0, -135, 30],    // trilha norte até a Casa
    [0, 10, -180, -32, 30],  // praça oeste até a Forja
    [0, 10, 184, -30, 34],   // praça leste até o Mercado
    [-16, 62, -148, 178, 24], // caminho até a Fazenda
    [32, 42, 128, 72, 24],   // pátio da barraquinha azul
    [-130, -10, -242, 66, 22] // acesso ao Portal Dourado
  ];

  // 1. Base orgânica de terra batida quente (ocre/terracota) com borda sinuosa e sombra de barranco.
  for (let y = 8; y < PLAZA_H - 8; y += 1) {
    const wy = y - CY;
    for (let x = 8; x < PLAZA_W - 8; x += 1) {
      const wx = x - CX;
      // Ondulação orgânica determinística na borda da praça.
      const wobble = Math.sin(wx * 0.055 + wy * 0.03) * 6 + Math.cos(wy * 0.07 - wx * 0.04) * 4;
      // Praça central elíptica em torno da fogueira + caminhos irradiados.
      const plazaD = Math.hypot(wx / 1.12, (wy - 14) / 0.92) - 86 + wobble;
      let d = plazaD;
      for (const [ax, ay, bx, by, width] of roads) {
        const rd = distToSegment(wx, wy, ax, ay, bx, by) - width + wobble * 0.65;
        if (rd < d) d = rd;
      }
      if (d > 2.5) continue;
      // Borda externa: transição suave pontilhada com terra úmida / sombra de grama.
      if (d > 0) {
        if (hash(x, y, 71) > 0.56) c.pixel(x, y, DIRT[1], 195);
        continue;
      }
      const n = (Math.sin(wx * 0.09) * Math.cos(wy * 0.08) + 1) * 0.5;
      const fine = hash(x >> 1, y >> 1, 73);
      const val = n * 0.65 + fine * 0.35;
      let color = val < 0.34 ? DIRT[2] : val < 0.72 ? DIRT[3] : DIRT[4];
      if (d > -2.5) color = DIRT[1];
      else if (d > -5.5 && fine > 0.45) color = DIRT[2];
      else if (hash(x, y, 79) > 0.992) color = DIRT[5];
      c.pixel(x, y, color, 255);
    }
  }

  // 2. Anel central de paralelepípedos medievais em volta da Fogueira (como a praça circular da referência).
  const ringCx = CX;
  const ringCy = CY + 16;
  for (const radius of [36, 48, 60]) {
    const count = Math.round((2 * Math.PI * radius) / 13);
    for (let i = 0; i < count; i += 1) {
      if (radius === 60 && hash(i, radius, 111) > 0.64) continue; // anel externo desgastado/orgânico
      const a = (i / count) * Math.PI * 2 + (radius === 48 ? 0.14 : 0);
      const px = Math.round(ringCx + Math.cos(a) * radius) - 4;
      const py = Math.round(ringCy + Math.sin(a) * radius * 0.76) - 3;
      drawCobbleBlock(c, px, py, 8 + (i % 3), 6 + (i % 2), 200 + radius + i, { mossy: radius === 60 });
    }
  }

  // 3. Faixas de calçamento medieval desgastado nas entradas (sul, mercado, forja e casa).
  const cobbleStrip = (x0, y0, x1, y1, halfW, density, seed) => {
    const len = Math.hypot(x1 - x0, y1 - y0);
    const ux = (x1 - x0) / (len || 1);
    const uy = (y1 - y0) / (len || 1);
    const nx = -uy;
    const ny = ux;
    for (let along = 0; along < len; along += 10) {
      for (let across = -halfW; across <= halfW; across += 11) {
        if (hash(along, across + 50, seed) > density) continue;
        const jx = Math.round((hash(along, across, seed + 1) - 0.5) * 4);
        const jy = Math.round((hash(across, along, seed + 2) - 0.5) * 4);
        const px = Math.round(CX + x0 + ux * along + nx * across) + jx - 4;
        const py = Math.round(CY + y0 + uy * along + ny * across) + jy - 3;
        const w = 7 + Math.floor(hash(along, across, seed + 3) * 4);
        const h = 5 + Math.floor(hash(along, across, seed + 4) * 3);
        const edge = Math.abs(across) >= halfW - 6;
        drawCobbleBlock(c, px, py, w, h, seed + along + across, { mossy: edge });
      }
    }
  };
  // Avenida sul (entre os postes de luz até a fogueira) — faixa marcante da referência.
  cobbleStrip(0, 76, 0, 246, 22, 0.78, 301);
  // Pátio da Casa (norte).
  cobbleStrip(0, -54, 0, -124, 15, 0.68, 311);
  // Caminho do Mercado (leste).
  cobbleStrip(68, 6, 170, -14, 16, 0.72, 321);
  // Caminho da Forja (oeste).
  cobbleStrip(-68, 6, -162, -16, 15, 0.66, 331);
  // Pedras soltas até a barraquinha azul e o portal dourado.
  cobbleStrip(56, 48, 120, 72, 10, 0.55, 341);
  cobbleStrip(-148, 6, -240, 66, 10, 0.52, 351);

  // 4. Tufinhos de grama e trevos nas beiradas do calçamento (integração natural com a relva).
  for (let i = 0; i < 65; i += 1) {
    const rx = 24 + Math.floor(hash(i, 1, 411) * (PLAZA_W - 48));
    const ry = 24 + Math.floor(hash(i, 2, 412) * (PLAZA_H - 48));
    if (c.alphaAt(rx, ry) < 200) continue;
    // Só perto das bordas da praça (onde há pixel transparente a até 10 px).
    if (c.alphaAt(rx - 10, ry) >= 200 && c.alphaAt(rx + 10, ry) >= 200 && c.alphaAt(rx, ry - 10) >= 200 && c.alphaAt(rx, ry + 10) >= 200) continue;
    c.pixel(rx, ry, MOSS[0]);
    c.pixel(rx - 1, ry - 1, MOSS[1]);
    c.pixel(rx + 1, ry - 1, MOSS[2]);
    c.pixel(rx, ry - 2, MOSS[2]);
  }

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
    // 1. Praça e calçamento da vila (1 único sprite NEAREST no chão).
    const plazaKey = ensurePlazaTexture(scene);
    this.plaza = scene.add.image(this.cx, this.cy + 10, plazaKey)
      .setOrigin(0.5, 0.5)
      .setDepth(-998.5);
    this.plaza.skipBillboard = true;
    this.allObjects.push(this.plaza);

    // 2. Adereços medievais do atlas 'biome' (gerados com Nano Banana).
    const hasBiome = scene.textures.exists('biome');
    const biomeTex = hasBiome ? scene.textures.get('biome') : null;
    const placeProp = (frame, dx, dy, { scale = 1, originY = 0.94, depthOffset = 8, shadow = true, flat = false } = {}) => {
      if (!biomeTex?.has(frame)) return null;
      const x = this.cx + dx;
      const y = this.cy + dy;
      const sprite = scene.add.image(x, y, 'biome', frame)
        .setOrigin(0.5, originY)
        .setScale(scale)
        .setDepth(y + depthOffset);
      if (flat) sprite.skipBillboard = true;
      this.props.push(sprite);
      this.allObjects.push(sprite);
      if (shadow) this.shadows?.register([sprite]);
      return sprite;
    };

    // Layout cuidadosamente distribuído em volta da praça (sem colidir com prédios nem caminhos):
    placeProp('village-well', 104, -118, { scale: 1.0, depthOffset: 8 });
    placeProp('village-board', -106, 134, { scale: 0.96, depthOffset: 8 });
    placeProp('village-stall-blue', 124, 72, { scale: 0.96, depthOffset: 10 });
    placeProp('village-barrels', -126, 2, { scale: 0.92, depthOffset: 6 });
    placeProp('village-barrels', 252, 24, { scale: 0.9, depthOffset: 6 });
    placeProp('village-bunting', -96, -104, { scale: 1.0, originY: 0.95, depthOffset: 16, shadow: false });
    placeProp('village-bunting', 102, -32, { scale: 1.0, originY: 0.95, depthOffset: 16, shadow: false });
    placeProp('village-pine-festive', 284, 86, { scale: 1.12, depthOffset: 12 });
    placeProp('village-portal', -276, 68, { scale: 1.08, depthOffset: 12 });
    // Dois lampiões adicionais na praça norte (combinando com os 2 postes do sul em ±78, +120).
    placeProp('village-lantern-lit', -82, -82, { scale: 1.0, depthOffset: 10 });
    placeProp('village-lantern-lit', 84, -82, { scale: 1.0, depthOffset: 10 });

    // 3. Piscinas douradas de luz no chão (quantizadas, sem blur, BlendModes.ADD).
    const warmPoolKey = ensurePoolTexture(scene, POOL_WARM_KEY, 120, 84, 'lantern', 175);
    const portalPoolKey = ensurePoolTexture(scene, POOL_PORTAL_KEY, 136, 96, 'waylight', 185);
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
    addPool(0, 18, 1.55, 1.5, 0.24, 0.68, 1.1);            // Fogueira central
    addPool(-78, 114, 0.95, 0.95, 0.2, 0.62, 2.3);        // Poste sul-oeste
    addPool(78, 114, 0.95, 0.95, 0.2, 0.62, 3.7);         // Poste sul-leste
    addPool(-82, -86, 0.92, 0.92, 0.2, 0.6, 4.9);         // Lampião norte-oeste
    addPool(84, -86, 0.92, 0.92, 0.2, 0.6, 6.1);          // Lampião norte-leste
    addPool(-195, -42, 1.05, 0.95, 0.22, 0.58, 7.4);      // Calor da Forja
    addPool(-276, 64, 1.05, 1.0, 0.3, 0.72, 8.8, portalPoolKey); // Portal Dourado

    // 4. Poeira dourada ao sol / vaga-lumes leves à noite (apenas 12 sprites).
    const moteKey = ensureMoteTexture(scene);
    for (let i = 0; i < 12; i += 1) {
      const bx = this.cx + (hash(i, 1, 901) - 0.5) * 540;
      const by = this.cy + (hash(i, 2, 902) - 0.5) * 440;
      const sprite = scene.add.image(bx, by, moteKey)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDepth(by + 160)
        .setAlpha(0.35);
      this.motes.push({
        sprite,
        bx,
        by,
        phase: hash(i, 3, 903) * Math.PI * 2,
        speed: 0.45 + hash(i, 4, 904) * 0.55,
        rx: 10 + hash(i, 5, 905) * 16,
        ry: 6 + hash(i, 6, 906) * 10
      });
      this.allObjects.push(sprite);
    }

    scene.hudCamera?.ignore(this.allObjects);
  }

  setSimple(simple) {
    this.simple = Boolean(simple);
    for (const mote of this.motes) mote.sprite.setVisible(!this.simple);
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
      const flick = this.simple ? 1 : lanternFlicker(timeMs, pool.seed, 0.08);
      pool.img.setAlpha(Math.min(0.85, target * flick));
    }

    if (this.simple || underground) {
      for (const mote of this.motes) if (mote.sprite.visible) mote.sprite.setVisible(false);
      return;
    }

    const t = timeMs / 1000;
    for (const mote of this.motes) {
      if (!mote.sprite.active) continue;
      mote.sprite.setVisible(true);
      const x = mote.bx + Math.sin(t * mote.speed + mote.phase) * mote.rx;
      const y = mote.by + Math.cos(t * mote.speed * 0.8 + mote.phase) * mote.ry;
      mote.sprite.setPosition(x, y);
      const pulse = 0.5 + 0.5 * Math.sin(t * 2.4 + mote.phase * 2);
      mote.sprite.setAlpha(isDuskOrNight ? 0.25 + pulse * 0.65 : 0.12 + pulse * 0.26);
      mote.sprite.setTint(isDuskOrNight ? 0xd3fc7e : 0xffeb57);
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
