import Phaser from 'phaser';
import { WAYLIGHTS, WaylightTracker, WAYLIGHT_BONUS_XP } from '../data/waylights.js';
import { RESOURCE_TYPES } from './config.js';
import { PixelCanvas } from '../art/pixel.js';
import { renderQuantizedLightPool } from '../art/light.js';
import { lanternFlicker } from '../art/emissive.js';

// Farol (Waylight) de cada região: pilar medieval de pedra com braseiro pixel art, chama animada
// e piscina dourada de luz quantizada no chão (sem blur). Acender com recursos dá +10% XP na região,
// afasta encontros de estrada e ilumina a noite. Interação com E perto do farol apagado.

const PILLAR_KEY = 'waylight-pillar-fallback';
const POOL_KEY = 'waylight-light-pool';
const FLAME_KEYS = ['waylight-flame-0', 'waylight-flame-1', 'waylight-flame-2', 'waylight-flame-3'];
const SHADOW_KEY = 'waylight-contact-shadow';

function ensureWaylightTextures(scene) {
  if (!scene.textures.exists(PILLAR_KEY)) {
    const c = new PixelCanvas(28, 44);
    // Pedestal de pedra com musgo e taça de ferro para o braseiro (100% PALETTE).
    c.rect(5, 36, 18, 6, '#5d5d5d');
    c.rect(5, 36, 18, 2, '#918275');
    c.rect(20, 36, 3, 6, '#3d3d3d');
    c.rect(8, 16, 12, 20, '#775c5b');
    c.rect(8, 16, 4, 20, '#918275');
    c.rect(17, 16, 3, 20, '#3d3d3d');
    // Entalhes rúnicos sutis.
    c.rect(13, 21, 2, 10, '#494834');
    c.pixel(13, 23, '#cba36f');
    c.pixel(14, 27, '#cba36f');
    // Musgo na base.
    c.rect(6, 35, 5, 2, '#33984b');
    c.pixel(7, 34, '#5ac54f');
    c.rect(17, 38, 4, 2, '#1e6f50');
    // Bacia de ferro no topo.
    c.rect(5, 11, 18, 5, '#3d3d3d');
    c.rect(6, 11, 16, 2, '#858585');
    c.rect(7, 14, 14, 2, '#272727');
    c.outline({ strength: 0.72, ink: '#0e071b' });
    const tex = scene.textures.createCanvas(PILLAR_KEY, c.width, c.height);
    tex.getContext().putImageData(new ImageData(c.data, c.width, c.height), 0, 0);
    tex.setFilter(Phaser.Textures.FilterMode.NEAREST);
    tex.refresh();
  }

  for (let frame = 0; frame < 4; frame += 1) {
    const key = FLAME_KEYS[frame];
    if (scene.textures.exists(key)) continue;
    const c = new PixelCanvas(18, 22);
    const sway = [0, 1, 0, -1][frame];
    const tall = [3, 2, 4, 2][frame];
    c.polygon([[9 + sway, tall], [4, 14], [6, 19], [12, 19], [14, 14], [11 + sway, tall + 4]], '#c64524');
    c.polygon([[9 - sway, tall + 3], [5, 15], [7, 19], [11, 19], [13, 15]], '#ffa214');
    c.polygon([[9 + sway, tall + 7], [7, 16], [9, 19], [11, 16]], '#ffc825');
    c.rect(8, 16, 2, 2, '#ffeb57');
    if (frame % 2 === 0) c.pixel(5, tall + 3, '#ffc825');
    else c.pixel(13, tall + 2, '#ffa214');
    const tex = scene.textures.createCanvas(key, c.width, c.height);
    tex.getContext().putImageData(new ImageData(c.data, c.width, c.height), 0, 0);
    tex.setFilter(Phaser.Textures.FilterMode.NEAREST);
    tex.refresh();
  }

  if (!scene.textures.exists(POOL_KEY)) {
    const w = 128;
    const h = 92;
    const data = renderQuantizedLightPool(w, h, 'waylight', { steps: 5, maxAlpha: 165 });
    const tex = scene.textures.createCanvas(POOL_KEY, w, h);
    tex.getContext().putImageData(new ImageData(data, w, h), 0, 0);
    tex.setFilter(Phaser.Textures.FilterMode.NEAREST);
    tex.refresh();
  }

  if (!scene.textures.exists(SHADOW_KEY)) {
    const c = new PixelCanvas(34, 12);
    c.shadow(17, 6, 15, 5, 140);
    const tex = scene.textures.createCanvas(SHADOW_KEY, c.width, c.height);
    tex.getContext().putImageData(new ImageData(c.data, c.width, c.height), 0, 0);
    tex.setFilter(Phaser.Textures.FilterMode.NEAREST);
    tex.refresh();
  }
}

export class WaylightSystem {
  constructor(scene, saved) {
    this.scene = scene;
    this.tracker = new WaylightTracker(saved);
    this.items = new Map(); // region -> { w, pillar, flame, pool, shadow, hint }
    ensureWaylightTextures(scene);
    const hasBiomePillar = scene.textures.exists('biome') && scene.textures.get('biome').has('village-waylight-unlit');
    for (const w of WAYLIGHTS) {
      const shadow = scene.add.image(w.x, w.y - 2, SHADOW_KEY)
        .setOrigin(0.5, 0.5)
        .setDepth(-997.4);
      shadow.skipBillboard = true;
      const pool = scene.add.image(w.x, w.y - 4, POOL_KEY)
        .setOrigin(0.5, 0.5)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDepth(-998.2)
        .setAlpha(0.55)
        .setVisible(false);
      pool.skipBillboard = true;
      const pillar = hasBiomePillar
        ? scene.add.image(w.x, w.y, 'biome', 'village-waylight-unlit').setOrigin(0.5, 0.94).setDepth(w.y + 10)
        : scene.add.image(w.x, w.y, PILLAR_KEY).setOrigin(0.5, 0.94).setDepth(w.y + 10);
      const flameY = hasBiomePillar ? w.y - 46 : w.y - 38;
      const flame = scene.add.image(w.x, flameY, FLAME_KEYS[0])
        .setOrigin(0.5, 0.85)
        .setDepth(w.y + 12)
        .setVisible(false);
      const hint = scene.add.text(w.x, flameY - 26, '', {
        fontFamily: 'Press Start 2P', fontSize: '8px', color: '#ffe9a8',
        backgroundColor: '#14161ee0', padding: { x: 6, y: 4 }, align: 'center'
      }).setOrigin(0.5).setDepth(w.y + 40).setVisible(false);
      scene.hudCamera?.ignore([shadow, pool, pillar, flame, hint]);
      this.items.set(w.region, { w, pillar, flame, pool, shadow, hint });
    }
    this.sync();
  }

  sync() {
    for (const [region, item] of this.items) {
      const lit = this.tracker.isLit(region);
      item.flame.setVisible(lit);
      item.pool.setVisible(lit);
      if (lit) item.pillar.setTint(0xffe9b5);
      else item.pillar.clearTint();
    }
  }

  nearestUnlit(x, y, range = 100) {
    for (const [region, item] of this.items) {
      if (this.tracker.isLit(region)) continue;
      if (Math.hypot(item.w.x - x, item.w.y - y) <= range) return item;
    }
    return null;
  }

  /** E perto de um farol apagado: tenta acender pagando o custo. Devolve true se interagiu. */
  interact(player) {
    const item = this.nearestUnlit(player.x, player.y);
    if (!item) return false;
    const scene = this.scene;
    const { w } = item;
    if (scene.camp?.canPay?.(w.cost) === false && !scene.payCost?.(w.cost)) {
      scene.ui?.showMessage(`Farol apagado: faltam recursos (${formatCost(w.cost)}).`);
      return true;
    }
    if (!scene.payCost(w.cost)) {
      scene.ui?.showMessage(`Farol apagado: faltam recursos (${formatCost(w.cost)}).`);
      return true;
    }
    this.tracker.light(w.region);
    this.sync();
    scene.showEpic?.('🔥 FAROL ACESO', `${w.name}: +${Math.round(WAYLIGHT_BONUS_XP * 100)}% XP nesta região e menos encontros na estrada!`, 4200);
    scene.effects?.spawnHarvest(w.x, w.y - 30, 0xffd76b);
    scene.audio?.playLevelUp?.();
    scene.ui?.showMessage(`Faróis acesos: ${this.tracker.count}/${this.tracker.total}`);
    scene.save?.();
    return true;
  }

  update(delta) {
    const scene = this.scene;
    const player = scene.player;
    if (!player) return;
    const t = scene.time.now;
    const frameIndex = Math.floor(t / 140) % FLAME_KEYS.length;
    const nightBoost = 0.22 + 0.26 * (scene.timeState?.lightLevel ?? 0);
    for (const [region, item] of this.items) {
      const near = Math.hypot(item.w.x - player.x, item.w.y - player.y) < 240;
      const lit = this.tracker.isLit(region);
      if (lit) {
        const key = FLAME_KEYS[(frameIndex + Math.abs(Math.round(item.w.x))) % FLAME_KEYS.length];
        if (item.flame.texture.key !== key) item.flame.setTexture(key);
        const flick = lanternFlicker(t, item.w.x * 0.13, 0.08);
        item.pool.setAlpha(Math.min(0.5, nightBoost * flick));
      }
      const showHint = near && !lit && scene.ui?.bossBar?.hidden!==false;
      item.hint.setVisible(showHint);
      if (showHint) item.hint.setText(`ACENDER FAROL\n${formatCost(item.w.cost)}`);
    }
  }

  /** Fontes de luz à noite para o sistema de iluminação. */
  lightSources() {
    const out = [];
    for (const [region, item] of this.items) {
      if (this.tracker.isLit(region)) out.push({ x: item.w.x, y: item.w.y - 24, radius: 185, kind: 'waylight' });
    }
    return out;
  }

  mapMarkers() {
    return WAYLIGHTS.map((w) => ({ x: w.x, y: w.y, type: 'waylight', lit: this.tracker.isLit(w.region) }));
  }

  serialize() { return this.tracker.serialize(); }
}

function formatCost(cost) {
  return Object.entries(cost).map(([type, amount]) => `${amount} ${RESOURCE_TYPES[type]?.label.toLowerCase() ?? type}`).join(', ');
}
