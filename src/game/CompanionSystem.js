import Phaser from 'phaser';
import { PixelCanvas, darken, lighten } from '../art/pixel.js';
import {
  HORSE_DIRS, HORSE_FRAMES, HORSE_GALLOP, HORSE_GROUND, HORSE_H, HORSE_IDLE, HORSE_LAYERS, HORSE_START, HORSE_STOP, HORSE_W,
  horseFrameName, horseHits, horseSeat, horseSheetPixels
} from '../art/mountHorse.js';
import { Companions, PETS, petAbility, mountUnlocked, MOUNT_LEVEL } from '../data/companions.js';
import { quantizePixels } from '../art/palette.js';
import { riderLegs } from '../art/riderLegs.js';
import { ensureNpcAnims, hasNpcSheet, npcOriginY, npcSheetKey } from './npcArt.js';
import * as VfxBurst from './VfxBurst.js';

// Parte da cena dos mascotes e da montaria: desenho em pixel, seguir o herói e os efeitos.

function makeTexture(scene, key, width, height, draw) {
  if (scene.textures.exists(key)) return key;
  const canvas = new PixelCanvas(width, height);
  draw(canvas);
  canvas.outline();
  const texture = scene.textures.createCanvas(key, width, height);
  texture.getContext().putImageData(new ImageData(quantizePixels(canvas).data, width, height), 0, 0);
  texture.setFilter(Phaser.Textures.FilterMode.NEAREST);
  texture.refresh();
  return key;
}

/** Desenho 16x16 de cada mascote (corpo, cabeça, olho e um detalhe do papel). */
export function petTexture(scene, id) {
  const pet = PETS[id];
  return makeTexture(scene, `pet-${id}`, 16, 16, (c) => {
    const body = pet.color;
    const dark = darken(body, 0.35);
    const light = lighten(body, 0.3);
    if (id === 'fairy' || id === 'phoenix') {
      c.ellipse(8, 9, 3, 4, body);
      c.rect(7, 4, 3, 3, light);
      c.ellipse(3, 8, 3, 2, pet.accent, 200);
      c.ellipse(13, 8, 3, 2, pet.accent, 200);
      c.pixel(8, 5, '#1c1426');
      if (id === 'phoenix') c.rect(6, 12, 5, 3, pet.accent);
    } else if (id === 'magpie') {
      c.ellipse(8, 9, 4, 3, body);
      c.rect(10, 5, 4, 4, body);
      c.rect(13, 6, 2, 1, '#e8b53c');
      c.rect(4, 9, 4, 2, pet.accent);
      c.rect(1, 10, 4, 1, dark);
      c.pixel(12, 6, '#ffffff');
    } else {
      // Quadrúpede: lobinho ou dragãozinho.
      c.rect(3, 7, 9, 5, body);
      c.rect(10, 4, 5, 5, light);
      c.rect(10, 2, 2, 2, body);
      c.rect(13, 2, 2, 2, body);
      c.rect(3, 12, 2, 3, dark);
      c.rect(9, 12, 2, 3, dark);
      c.rect(1, 6, 3, 2, dark);
      c.pixel(13, 5, '#1c1426');
      if (id === 'dragonling') {
        c.rect(4, 4, 2, 3, pet.accent);
        c.rect(7, 4, 2, 3, pet.accent);
        c.rect(1, 8, 3, 1, pet.accent);
      }
    }
  });
}

/**
 * Pernas sentadas da própria skin (src/art/riderLegs.js) para o quadro atual do herói, numa textura
 * em cache por skin, quadro e direção. Devolve { key, ox, oy } ou null.
 */
function riderLegsTexture(scene, sprite, dir) {
  const frame = sprite.frame;
  const key = `rider-legs-${sprite.texture.key}-${frame.name}-${dir}-${sprite.flipX ? 1 : 0}`;
  riderLegsTexture.meta ??= new Map();
  if (riderLegsTexture.meta.has(key)) return riderLegsTexture.meta.get(key);
  let result = null;
  try {
    const w = frame.cutWidth; const h = frame.cutHeight;
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (sprite.flipX) { ctx.translate(w, 0); ctx.scale(-1, 1); }
    ctx.drawImage(frame.source.image, frame.cutX, frame.cutY, w, h, 0, 0, w, h);
    const legs = riderLegs(ctx.getImageData(0, 0, w, h), dir);
    if (legs) {
      const texture = scene.textures.createCanvas(key, legs.width, legs.height);
      texture.getContext().putImageData(new ImageData(legs.data, legs.width, legs.height), 0, 0);
      texture.setFilter(Phaser.Textures.FilterMode.NEAREST);
      texture.refresh();
      result = { key, ox: legs.ox, oy: legs.oy };
    }
  } catch {
    result = null;
  }
  riderLegsTexture.meta.set(key, result);
  return result;
}

/** Folha da montaria (Fase 23): uma textura com os quadros `<dir>-<camada>-<n>`. */
export function mountTexture(scene) {
  const key = 'mount-horse';
  if (scene.textures.exists(key)) return key;
  const sheet = horseSheetPixels();
  const texture = scene.textures.createCanvas(key, sheet.width, sheet.height);
  texture.getContext().putImageData(new ImageData(sheet.data, sheet.width, sheet.height), 0, 0);
  HORSE_DIRS.forEach((dir, d) => HORSE_LAYERS.forEach((layer, l) => {
    for (let f = 0; f < HORSE_FRAMES; f += 1) {
      texture.add(horseFrameName(dir, layer, f), 0, f * HORSE_W, (d * HORSE_LAYERS.length + l) * HORSE_H, HORSE_W, HORSE_H);
    }
  }));
  texture.setFilter(Phaser.Textures.FilterMode.NEAREST);
  texture.refresh();
  return key;
}

// Herói montado: linha do quadril na folha 56x64 (o corte tira as pernas em pé; no lugar entram as
// pernas sentadas da própria skin, riderLegsTexture)
// e onde ficam os cascos do cavalo em relação ao ponto do herói.
const RIDER_HIP = 44;
const MOUNT_GROUND = 9;
const GALLOP_MS = 68;
const START_MS = 120;
const STOP_MS = 200;

export class CompanionSystem {
  constructor(scene, saved) {
    this.scene = scene;
    this.state = new Companions(saved);
    this.petSprite = null;
    this.petId = null;
    this.mountSprite = null;
    this.mountClock = 0;
    this.mountSide = 1;
    this.attackTimer = 0;
    this.healTimer = 0;
    this.bob = 0;
    this.px = 0;
    this.py = 0;
    // Anel dourado no ponto onde o mascote foi mandado esperar (X segurado).
    this.waitRing = scene.add.graphics();
  }

  serialize() { return this.state.serialize(); }

  get speed() { return this.state.speedMultiplier(this.scene.progression?.level); }

  /** Ações do menu da Fogueira. */
  action(kind, arg) {
    const scene = this.scene;
    const state = this.state;
    let result;
    if (kind === 'buy') {
      result = state.buy(arg, scene.economy.coins);
      if (result.ok) scene.economy.coins -= result.cost;
    } else if (kind === 'hatch') result = state.hatch();
    else if (kind === 'summon') result = state.summon(arg);
    else if (kind === 'mount') result = state.toggleMount(scene.progression.level);
    else if (kind === 'rally') result = state.rally();
    else if (kind === 'waitHere') result = state.waitHere(scene.player.x - 20, scene.player.y + 8);
    else result = { ok: false, message: '' };
    scene.ui?.showMessage(result.message);
    if (result.ok) {
      this.sync();
      scene.save?.();
    }
    return result;
  }

  /** Tecla H: convoca a montaria de onde ela ficou parada e monta nela. */
  summonMount() {
    const scene = this.scene;
    const state = this.state;
    const level = scene.progression.level;
    if (state.mounted) {
      scene.ui?.showMessage('Você já está montado (G desmonta).');
      return { ok: true, message: '' };
    }
    if (!mountUnlocked(level)) {
      scene.ui?.showMessage(`A montaria é liberada no nível ${MOUNT_LEVEL}.`);
      return { ok: false, message: '' };
    }
    const spot = this.horseSpot;
    const far = spot && Phaser.Math.Distance.Between(scene.player.x, scene.player.y, spot.x, spot.y) > 320;
    const result = state.toggleMount(level);
    if (result.ok) {
      if (far) {
        scene.effects?.spawnHarvest?.(scene.player.x, scene.player.y + 10, 0xcbb890);
        scene.audio?.playStep?.();
        scene.ui?.showMessage('🐴 O cavalo vem correndo de longe e você monta! (+35% velocidade)');
      } else {
        scene.ui?.showMessage(result.message);
      }
      this.horseSpot = null;
      this.sync();
      scene.save?.();
    } else {
      scene.ui?.showMessage(result.message);
    }
    return result;
  }

  /** Chefe derrotado: talvez cai um ovo. */
  onBossDefeated() {
    if (this.state.rollEgg()) {
      this.scene.ui?.showMessage('O chefe deixou um ovo raro! Choque-o na Fogueira.');
      return true;
    }
    return false;
  }

  onPlayerDamaged() {
    if (this.state.onDamaged()) {
      this.sync();
      this.scene.ui?.showMessage('Você caiu da montaria!');
    }
  }

  /** Cria/remove os sprites conforme o estado. */
  sync() {
    const scene = this.scene;
    const id = this.state.active;
    if (id !== this.petId) {
      this.petSprite?.destroy();
      this.petSprite = null;
      this.petId = id;
      if (id) {
        this.px = scene.player.x - 20;
        this.py = scene.player.y + 8;
        // Pintado (G-npcs): folha de 4 quadros (andar ou bater asas); reserva: desenho 16 x 16.
        this.petSprite = hasNpcSheet(scene, id) && ensureNpcAnims(scene, id)
          ? scene.add.sprite(this.px, this.py, npcSheetKey(id), 0).setOrigin(0.5, npcOriginY(id)).play(`${npcSheetKey(id)}-move`)
          : scene.add.image(this.px, this.py, petTexture(scene, id)).setOrigin(0.5, 0.8);
      }
    }
    if (this.state.mounted && !this.mountSprite) {
      const key = mountTexture(scene);
      const dir = scene.player.direction ?? 'down';
      this.mountSprite = scene.add.image(scene.player.x, scene.player.y, key, horseFrameName(dir, 'back', 8)).setOrigin(0, 0);
      this.mountFront = scene.add.image(scene.player.x, scene.player.y, key, horseFrameName(dir, 'front', 8)).setOrigin(0, 0);
      // De frente a cabeça do cavalo fica por cima das pernas do cavaleiro.
      this.mountHead = HORSE_LAYERS.includes('head') ? scene.add.image(scene.player.x, scene.player.y, key, horseFrameName(dir, 'head', 8)).setOrigin(0, 0) : null;
      this.riderLegs = scene.add.image(scene.player.x, scene.player.y, '__DEFAULT').setOrigin(0, 0).setVisible(false);
      this.mountMode = 'idle';
      this.mountT = 0;
      this.mountFrame = -1;
      this.placeMount(scene.player, 0);
    } else if (!this.state.mounted && this.mountSprite) {
      this.mountSprite.destroy();
      this.mountFront?.destroy();
      this.mountHead?.destroy();
      this.riderLegs?.destroy();
      this.mountSprite = null;
      this.mountFront = null;
      this.mountHead = null;
      this.riderLegs = null;
      this.releaseRider(scene.player);
    }
  }

  /** Quadro da montaria: parado ↔ arrancada → galope → parada → parado. */
  mountStep(delta, moving) {
    const mode = this.mountMode;
    this.mountT += delta;
    if (moving && (mode === 'idle' || mode === 'stop')) { this.mountMode = 'start'; this.mountT = 0; }
    else if (!moving && (mode === 'gallop' || mode === 'start')) { this.mountMode = 'stop'; this.mountT = 0; }
    else if (mode === 'start' && this.mountT >= START_MS) { this.mountMode = 'gallop'; this.mountT = 0; this.mountClock = 0; }
    else if (mode === 'stop' && this.mountT >= STOP_MS) { this.mountMode = 'idle'; this.mountT = 0; }
    if (this.mountMode === 'start') return HORSE_START;
    if (this.mountMode === 'stop') return HORSE_STOP;
    if (this.mountMode === 'gallop') {
      this.mountClock += delta;
      return HORSE_GALLOP[Math.floor(this.mountClock / GALLOP_MS) % HORSE_GALLOP.length];
    }
    const total = HORSE_IDLE.reduce((sum, [, ms]) => sum + ms, 0);
    let t = this.mountT % total;
    for (const [frame, ms] of HORSE_IDLE) { if (t < ms) return frame; t -= ms; }
    return HORSE_IDLE[0][0];
  }

  /** Põe o cavalo sob o herói e encaixa o herói na sela (sobe e desce com o galope, pernas escondidas). */
  placeMount(player, delta, moving = false) {
    const dir = HORSE_DIRS.includes(player.direction) ? player.direction : 'down';
    const frame = this.mountStep(delta, moving);
    const rest = horseSeat(dir, 8);
    const seat = horseSeat(dir, frame);
    const left = Math.round(player.x - rest[0]);
    const top = Math.round(player.y + MOUNT_GROUND - HORSE_GROUND);
    this.mountSprite.setFrame(horseFrameName(dir, 'back', frame)).setPosition(left, top).setDepth(player.y + 29.5);
    this.mountFront.setFrame(horseFrameName(dir, 'front', frame)).setPosition(left, top).setDepth(player.y + 30.5);
    this.mountHead?.setFrame(horseFrameName(dir, 'head', frame)).setPosition(left, top).setDepth(player.y + 31);
    const sprite = player.sprite;
    if (!sprite) return;
    // Montado não anda: o quadro de andar vira o parado da mesma direção.
    if (sprite.anims?.currentAnim?.key?.includes('-walk-')) {
      const cols = player.animator?.cols ?? 4;
      const row = Math.floor(Number(sprite.frame.name) / cols);
      if (Number.isFinite(row)) sprite.setFrame(row * cols + 1);
    }
    const hipRow = Math.round(sprite.frame.height * (RIDER_HIP / 64));
    if (!sprite.isCropped || this.riderCrop !== hipRow) { sprite.setCrop(0, 0, sprite.frame.width, hipRow); this.riderCrop = hipRow; }
    // Linha do quadril do herói (no contêiner) vai para o assento do quadro.
    const hipY = sprite.y + (hipRow - sprite.displayOriginY) * sprite.scaleY;
    const dy = Math.round(top + seat[1] - player.y - hipY);
    const dx = Math.round(seat[0] - rest[0]);
    for (const part of [sprite, player.animator?.back, player.animator?.hand, player.animator?.shield]) {
      if (part) { part.y += dy; part.x += dx; }
    }
    // Pernas sentadas da skin: por cima da sela (de costas, por baixo da garupa).
    const legs = this.riderLegs && riderLegsTexture(this.scene, sprite, dir);
    if (this.riderLegs) {
      this.riderLegs.setVisible(Boolean(legs));
      if (legs) {
        this.riderLegs.setTexture(legs.key)
          .setScale(sprite.scaleX, sprite.scaleY)
          .setPosition(Math.round(player.x + sprite.x + (legs.ox - sprite.displayOriginX) * sprite.scaleX),
            Math.round(player.y + sprite.y + (legs.oy - sprite.displayOriginY) * sprite.scaleY))
          .setDepth(player.y + (dir === 'up' ? 30.2 : 30.8));
      }
    }
    if (frame !== this.mountFrame) {
      this.mountFrame = frame;
      const hits = horseHits(dir, frame);
      for (const [hx, hy] of hits) this.scene.effects?.spawnDust(left + hx, top + hy, 2, 0x9a9a72);
      if (hits.length > 0 && moving) {
        this.scene.audio?.playHorseGallop?.();
        VfxBurst.spawnDustPuff?.(this.scene, player.x, player.y + 8, { scale: 0.55 });
      }
    }
  }

  /** Desmontou: devolve o herói inteiro ao chão. */
  releaseRider(player) {
    const sprite = player?.sprite;
    if (!sprite) return;
    sprite.setCrop();
    this.riderCrop = null;
    player.animator?.update?.(0, player.direction, false);
  }

  update(delta, paused) {
    const scene = this.scene;
    const player = scene.player;
    if (!player) return;
    // Desmontado: o cavalo fica parado onde você desmontou (H convoca de volta).
    if (!this.state.mounted) this.horseSpot = { x: player.x, y: player.y };
    if (this.mountSprite) {
      const moved = Math.hypot(player.x - (this.lastPx ?? player.x), player.y - (this.lastPy ?? player.y)) > 0.3;
      this.lastPx = player.x;
      this.lastPy = player.y;
      // Tolera um quadro parado no meio do galope (sem piscar para a parada).
      this.stillMs = moved ? 0 : (this.stillMs ?? 0) + delta;
      this.placeMount(player, delta, this.stillMs < 90);
    }
    const sprite = this.petSprite;
    // Comando "esperar aqui" (X segurado): o mascote vai até o ponto e fica parado lá, sem atacar.
    const waiting = this.state.command === 'wait' && this.state.waitPoint;
    if (waiting) {
      this.waitRing.clear();
      this.waitRing.lineStyle(2, 0xffd76b, 0.9);
      this.waitRing.strokeCircle(this.state.waitPoint.x, this.state.waitPoint.y + 6, 18);
      this.waitRing.setDepth(this.state.waitPoint.y + 4);
    } else {
      this.waitRing.clear();
    }
    if (!sprite) return;
    this.bob += delta;
    const tx = waiting ? this.state.waitPoint.x : player.x - 20;
    const ty = waiting ? this.state.waitPoint.y : player.y + 8;
    const distance = Phaser.Math.Distance.Between(this.px, this.py, tx, ty);
    if (distance > 240) {
      this.px = tx;
      this.py = ty;
    } else if (distance > 6) {
      const step = Math.min(distance, (60 + distance * 3) * (delta / 1000));
      const angle = Math.atan2(ty - this.py, tx - this.px);
      this.px += Math.cos(angle) * step;
      this.py += Math.sin(angle) * step;
      if (Math.abs(Math.cos(angle)) > 0.2) sprite.setFlipX(Math.cos(angle) < 0);
    }
    const flying = PETS[this.petId].role === 'heal';
    // Pintados: quem anda para as patas quando para; quem voa bate asas sempre.
    if (sprite.anims?.currentAnim) {
      const moving = flying || distance > 6;
      if (moving && sprite.anims.isPaused) sprite.anims.resume();
      else if (!moving && !sprite.anims.isPaused) sprite.anims.pause(sprite.anims.currentAnim.frames[1]);
    }
    const lift = flying ? -10 + Math.sin(this.bob / 220) * 3 : -Math.abs(Math.sin(this.bob / 160)) * 1.5;
    sprite.setPosition(this.px, this.py + lift).setDepth(this.py + 8);
    if (!paused && !waiting) this.runAbility(delta, player);
  }

  runAbility(delta, player) {
    const scene = this.scene;
    const ability = petAbility(this.petId);
    if (!ability) return;
    const role = PETS[this.petId].role;
    if (role === 'attack') {
      this.attackTimer += delta;
      if (this.attackTimer < ability.everyMs) return;
      let best = null;
      let bestDistance = ability.range;
      for (const enemy of scene.enemyDirector.enemies) {
        if (!enemy.active || enemy.dead || enemy.isBoss) continue;
        const d = Phaser.Math.Distance.Between(this.px, this.py, enemy.x, enemy.y);
        if (d < bestDistance) { best = enemy; bestDistance = d; }
      }
      if (!best) return;
      this.attackTimer = 0;
      if (this.petId === 'dragonling') {
        scene.effects?.spawnElementalBurst?.(best.x, best.y - 8, 'fire', { strong: false });
      } else {
        VfxBurst.spawnPunchImpact?.(scene, best.x, best.y - 8, { strong: false, scale: 0.72, tint: 0xffd56b });
        scene.effects?.spawnHit(best.x, best.y - 8, 0xffd56b, 4);
      }
      scene.damageEnemy(best, Math.max(1, Math.round(player.attack * ability.power)), { color: '#ffd56b' });
    } else if (role === 'heal') {
      this.healTimer += delta;
      if (this.healTimer < ability.everyMs) return;
      if (player.health >= player.maxHealth || player.health <= 0) return;
      this.healTimer = 0;
      const amount = Math.max(1, Math.round(player.maxHealth * ability.power));
      player.health = Math.min(player.maxHealth, player.health + amount);
      VfxBurst.spawnHealBurst?.(scene, player.x, player.y);
      scene.effects?.spawnDamage(player.x, player.y - 26, amount, '#8affc0');
    } else if (role === 'coins') {
      scene.coinPickups.update(delta, { x: this.px, y: this.py }, (amount) => {
        VfxBurst.spawnLootFountain?.(scene, this.px, this.py - 4, { scale: 0.55 });
        scene.collectCoins(amount);
      }, false);
    }
  }
}
