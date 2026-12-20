import Phaser from 'phaser';
import { ARC_FRAMES, ARC_SIZE, ARC_TONES, WAVE_FRAMES, WAVE_SIZE, WAVE_TONES, arcTonesFor, hexRgb, swingArcTone, waveTone } from '../art/light.js';
import { OVERLAY_DEPTH } from './depths.js';
import { worldTextFactor } from './worldText.js';
import * as VfxBurst from './VfxBurst.js';

const ELEMENT_TINTS = Object.freeze({
  fire: 0xff8a3d,
  frost: 0x8ae8ff,
  poison: 0x62e06e,
  void: 0xc270ff,
  holy: 0xffe875,
  lightning: 0x9cf0ff,
  steel: 0xffe0a0
});

const BIOME_AMBIENT_TINTS = Object.freeze({
  vale: [0x78964e, 0x9c8a4e, 0xb08043],
  antiga: [0x4c7842, 0x6a904e, 0x8c7b48],
  outono: [0xe08a2e, 0xd85d32, 0xf2b84b],
  brejo: [0x6e8c54, 0x86a85c, 0x5c7246],
  esmeralda: [0x5ab856, 0x8ad46e, 0x70b28c],
  gelo: [0xdff4ff, 0xb8dcfa, 0xffffff],
  areia: [0xe6c87a, 0xd4a95a, 0xf2dfa4],
  canion: [0xd46f48, 0xb8583c, 0xe89c64],
  cristal: [0x7ef0ff, 0xb68aff, 0xa8f8ff],
  brasa: [0xff7838, 0xffb84a, 0xe0482c],
  brumas: [0xa6bcc8, 0xc8d8e0, 0x8ca2b4]
});

const randomBetween = (min, max) => Math.random() * (max - min) + min;

function ensureSwingArc(scene, variant, ramp = ARC_TONES[variant]) {
  const key = `swing-arc-${variant}`;
  if (scene.textures.exists(key)) return key;
  const texture = scene.textures.createCanvas(key, ARC_SIZE * ARC_FRAMES, ARC_SIZE);
  const context = texture.getContext();
  const image = context.createImageData(ARC_SIZE * ARC_FRAMES, ARC_SIZE);
  const tones = ramp.map(hexRgb);
  for (let frame = 0; frame < ARC_FRAMES; frame += 1) {
    for (let y = 0; y < ARC_SIZE; y += 1) {
      for (let x = 0; x < ARC_SIZE; x += 1) {
        const tone = swingArcTone(x, y, frame);
        if (tone < 0) continue;
        image.data.set([...tones[tone], 255], (y * ARC_SIZE * ARC_FRAMES + frame * ARC_SIZE + x) * 4);
      }
    }
    texture.add(frame, 0, frame * ARC_SIZE, 0, ARC_SIZE, ARC_SIZE);
  }
  context.putImageData(image, 0, 0);
  texture.setFilter(Phaser.Textures.FilterMode.NEAREST);
  texture.refresh();
  scene.anims.create({ key, frames: [0, 1, 2, 3].map((frame) => ({ key, frame })), frameRate: 24, repeat: 0 });
  return key;
}

/** Onda de choque do especial: 6 quadros de anel crescente em 3 tons e miolo pontilhado. */
function ensureWave(scene) {
  const key = 'special-wave';
  if (scene.textures.exists(key)) return key;
  const S = WAVE_SIZE;
  const texture = scene.textures.createCanvas(key, S * WAVE_FRAMES, S);
  const context = texture.getContext();
  const image = context.createImageData(S * WAVE_FRAMES, S);
  const tones = WAVE_TONES.map(hexRgb);
  for (let frame = 0; frame < WAVE_FRAMES; frame += 1) {
    for (let y = 0; y < S; y += 1) {
      for (let x = 0; x < S; x += 1) {
        const tone = waveTone(x, y, frame);
        if (tone >= 0) image.data.set([...tones[tone], 255], (y * S * WAVE_FRAMES + frame * S + x) * 4);
      }
    }
    texture.add(frame, 0, frame * S, 0, S, S);
  }
  context.putImageData(image, 0, 0);
  texture.setFilter(Phaser.Textures.FilterMode.NEAREST);
  texture.refresh();
  scene.anims.create({ key, frames: Array.from({ length: WAVE_FRAMES }, (_, frame) => ({ key, frame })), frameRate: 20, repeat: 0 });
  return key;
}

/** Partículas de 3 tons claros: o tint do emissor vira uma rampa de 3 degraus. */
function ensureParticle(scene, key, width, height, cells) {
  if (scene.textures.exists(key)) return key;
  const texture = scene.textures.createCanvas(key, width, height);
  const context = texture.getContext();
  const tones = ['#ffffff', '#c7cfdd', '#92a1b9'].map(hexRgb);
  const image = context.createImageData(width, height);
  cells.forEach((row, y) => [...row].forEach((cell, x) => {
    if (cell !== '.') image.data.set([...tones[Number(cell)], 255], (y * width + x) * 4);
  }));
  context.putImageData(image, 0, 0);
  texture.setFilter(Phaser.Textures.FilterMode.NEAREST);
  texture.refresh();
  return key;
}

export class PixelEffects {
  constructor(scene) {
    this.scene = scene;
    this.leafTimer = 0;
    this.fireflyTimer = 0;
    this.damageTexts = [];
    this._stepPuffCount = 0;
    VfxBurst.ensureVfxBurstAnims?.(scene);

    const spark = ensureParticle(scene, 'fx-spark3', 7, 7, [
      '...2...',
      '...1...',
      '..101..',
      '2100012',
      '..101..',
      '...1...',
      '...2...'
    ]);
    const dust = ensureParticle(scene, 'fx-dust3', 8, 6, [
      '..11....',
      '.1001...',
      '1000122.',
      '11012221',
      '.122222.',
      '........'
    ]);
    ensureParticle(scene, 'fx-crit-star', 11, 11, [
      '.....2.....',
      '.....1.....',
      '.....1.....',
      '....101....',
      '...10001...',
      '21100000112',
      '...10001...',
      '....101....',
      '.....1.....',
      '.....1.....',
      '.....2.....'
    ]);
    this.sparkEmitter = scene.add.particles(0, 0, spark, {
      lifespan: { min: 140, max: 280 },
      speed: { min: 55, max: 145 },
      angle: { min: 0, max: 360 },
      scale: 1,
      alpha: { start: 1, end: 0 },
      rotate: { min: 0, max: 360 },
      gravityY: 140,
      blendMode: Phaser.BlendModes.ADD,
      frequency: -1
    });

    this._coneDeg = 0;
    this.coneSparkEmitter = scene.add.particles(0, 0, spark, {
      lifespan: { min: 130, max: 250 },
      speed: { min: 90, max: 195 },
      angle: () => this._coneDeg + randomBetween(-38, 38),
      scale: { start: 1.1, end: 0.4 },
      alpha: { start: 1, end: 0 },
      gravityY: 90,
      blendMode: Phaser.BlendModes.ADD,
      frequency: -1
    }).setDepth(OVERLAY_DEPTH + 4215);
    scene.hudCamera?.ignore(this.coneSparkEmitter);

    this.dustEmitter = scene.add.particles(0, 0, dust, {
      lifespan: { min: 260, max: 460 },
      speed: { min: 12, max: 48 },
      angle: { min: 190, max: 350 },
      scale: 1,
      alpha: { start: 0.8, end: 0 },
      gravityY: -18,
      frequency: -1
    });

    this.leafEmitter = scene.add.particles(0, 0, 'vfx', {
      frame: 'leaf-0',
      lifespan: { min: 5200, max: 7600 },
      speedX: { min: -22, max: -8 },
      speedY: { min: 7, max: 16 },
      scale: 1,
      alpha: { start: 0.8, end: 0 },
      frequency: -1
    });

    this.fireflyEmitter = scene.add.particles(0, 0, 'vfx', {
      frame: 'firefly-0',
      lifespan: { min: 1800, max: 3200 },
      speed: { min: 2, max: 10 },
      angle: { min: 0, max: 360 },
      scale: 1,
      alpha: { start: 0.95, end: 0 },
      blendMode: Phaser.BlendModes.ADD,
      frequency: -1
    });
  }

  /** Modo gráfico: fração das partículas (folhas, vaga-lumes, faíscas e poeira). */
  setProfile(profile) {
    this.particleScale = profile.particleScale ?? 1;
    const scale = this.particleScale;
    for (const emitter of [this.sparkEmitter, this.coneSparkEmitter, this.dustEmitter]) {
      if (!emitter) continue;
      emitter.__emit ??= emitter.emitParticleAt.bind(emitter);
      emitter.emitParticleAt = scale >= 1
        ? emitter.__emit
        : (x, y, count = 1) => {
          const wanted = count * this.particleScale;
          const whole = Math.floor(wanted);
          const total = whole + (Math.random() < wanted - whole ? 1 : 0);
          return total > 0 ? emitter.__emit(x, y, total) : undefined;
        };
    }
  }

  updateAmbient(delta, { isNight, camera, player }) {
    const rate = this.particleScale ?? 1;
    this.leafTimer -= delta * rate;
    this.fireflyTimer -= delta * rate;
    const region = this.scene.regionWorld?.currentRegion?.() ?? 'vale';

    if (this.leafTimer <= 0 && !this.scene.regionWorld?.underground) {
      this.leafTimer = region === 'outono' || region === 'gelo' ? randomBetween(280, 620) : randomBetween(420, 900);
      const viewWidth = camera.width / camera.zoom;
      const x = camera.scrollX + randomBetween(-20, viewWidth + 20);
      const y = camera.scrollY - randomBetween(8, 26);
      const palette = BIOME_AMBIENT_TINTS[region] ?? BIOME_AMBIENT_TINTS.vale;
      this.leafEmitter.setParticleTint(Phaser.Math.RND.pick(palette));
      this.leafEmitter.emitParticleAt(x, y, 1);
    }

    const activeMotes = isNight || region === 'cristal' || region === 'brasa' || region === 'brejo';
    if (activeMotes && this.fireflyTimer <= 0) {
      this.fireflyTimer = randomBetween(260, 620);
      const x = player.x + randomBetween(-150, 150);
      const y = player.y + randomBetween(-110, 110);
      const moteTint = region === 'brasa'
        ? 0xff9244
        : region === 'cristal'
          ? 0x8ef2ff
          : region === 'brejo'
            ? 0x98f06c
            : 0xfff0a0;
      this.fireflyEmitter.setParticleTint(moteTint);
      this.fireflyEmitter.emitParticleAt(x, y, 1);
    }
  }

  /** Rastro fantasma da esquiva: brilho azul-claro, risco de vento e nuvem de poeira. */
  spawnDodgeGhost(x, y, angle = null) {
    if (angle !== null) {
      VfxBurst.spawnDashStreak?.(this.scene, x, y - 6, angle, { scale: 0.95 });
    }
    VfxBurst.spawnDustPuff?.(this.scene, x, y + 6, { scale: 0.65 });
    const ghost = this.scene.add.ellipse(x, y - 8, 26, 34, 0xbfe8ff, 0.35)
      .setDepth(OVERLAY_DEPTH + 4100)
      .setBlendMode(Phaser.BlendModes.ADD);
    this.scene.hudCamera?.ignore(ghost);
    this.scene.tweens.add({
      targets: ghost,
      scaleX: 1.25,
      scaleY: 1.1,
      alpha: 0,
      duration: 240,
      onComplete: () => ghost.destroy()
    });
  }

  spawnSlash(x, y, angle, size = 1) {
    const slash = this.scene.add.sprite(x, y, 'vfx', 'slash-0')
      .setOrigin(0.5)
      .setDepth(OVERLAY_DEPTH + 4200)
      .setRotation(angle)
      .setScale(size)
      .setBlendMode(Phaser.BlendModes.ADD);
    slash.skipBillboard = true;
    this.scene.hudCamera?.ignore(slash);
    slash.play('slash-swing');
    this.scene.time.delayedCall(170, () => slash.destroy());
  }

  /**
   * Rastro do golpe: meia-lua de 180° em volta da mão, acompanhando a espada (dourada no golpe final).
   * `look` é a aparência da arma (cores de destaque e do cabo): o arco ganha o tom do material (gelo azul, lava laranja...).
   * Alterna a inversão vertical no 2º passo do combo para dar cadência de corte cruzado.
   */
  spawnSwingTrail(x, y, angle, finisher = false, look = null, comboStep = null) {
    const step = comboStep ?? this.scene.comboStep ?? 0;
    const ramp = finisher ? ARC_TONES.finisher : arcTonesFor(look?.accent, look?.main);
    const variant = finisher ? 'finisher' : ramp === ARC_TONES.normal ? 'normal' : `tone-${ramp[2].slice(1)}`;
    const key = ensureSwingArc(this.scene, variant, ramp);
    // Mesmo pivô da espada em Player.poseGear (a espada gira de angle-1,5 a angle+1,5 rad).
    const trail = this.scene.add.sprite(x + Math.cos(angle) * 8, y - 11 + Math.sin(angle) * 5, key, 0)
      .setOrigin(0.5)
      .setDepth(OVERLAY_DEPTH + 4205)
      .setRotation(angle)
      .setFlipY(!finisher && step === 2)
      .setScale(finisher ? 1.38 : step === 2 ? 1.08 : 1);
    trail.skipBillboard = true;
    this.scene.hudCamera?.ignore(trail);
    trail.play(key);
    this.scene.tweens.add({ targets: trail, alpha: 0, duration: finisher ? 140 : 110, delay: 110, onComplete: () => trail.destroy() });
    // Corte estilizado Nano Banana para encantamentos elementais ou golpe final do combo.
    const enchant = this.scene.camp?.equipment?.activeEnchant;
    const slashEl = enchant === 'fire' ? 'fire' : enchant === 'ice' ? 'frost' : enchant === 'vampire' ? 'void' : (finisher ? 'steel' : null);
    if (slashEl) {
      VfxBurst.spawnElementalSlash?.(this.scene, x + Math.cos(angle) * 12, y - 10 + Math.sin(angle) * 8, angle, {
        element: slashEl,
        scale: finisher ? 1.22 : 0.95,
        flipY: !finisher && step === 2
      });
    }
    // Poeira de 3 tons levantada pelo pé de apoio.
    this.dustEmitter.setParticleTint(0xcba36f);
    this.dustEmitter.emitParticleAt(x - Math.cos(angle) * 4, y + 4, finisher ? 5 : 2);
  }

  /** Faíscas direcionais em pixel art seguindo o ângulo do golpe + estrela de impacto crítico. */
  spawnDirectionalHit(x, y, angle, { tint = 0xffe0a0, count = 8, crit = false } = {}) {
    if (this.coneSparkEmitter && Number.isFinite(angle)) {
      this._coneDeg = Phaser.Math.RadToDeg(angle);
      this.coneSparkEmitter.setParticleTint(tint);
      this.coneSparkEmitter.emitParticleAt(x, y, count);
    } else {
      this.sparkEmitter.setParticleTint(tint);
      this.sparkEmitter.emitParticleAt(x, y, count);
    }
    if (crit) {
      const star = this.scene.add.image(x, y, 'fx-crit-star')
        .setDepth(OVERLAY_DEPTH + 4220)
        .setTint(tint)
        .setScale(1.2)
        .setBlendMode(Phaser.BlendModes.ADD);
      this.scene.hudCamera?.ignore(star);
      this.scene.tweens.add({
        targets: star,
        scale: 2.3,
        alpha: 0,
        duration: 145,
        ease: 'Quad.easeOut',
        onComplete: () => star.destroy()
      });
    }
  }

  /** Clarão de bloqueio ou Aparar perfeito (Parry) com anel metálico e faíscas radiais. */
  spawnParry(x, y, perfect = false) {
    VfxBurst.spawnParryBurst?.(this.scene, x, y, { perfect, scale: perfect ? 1.05 : 0.85 });
    const tint = perfect ? 0xffe875 : 0xa9d8ff;
    const ring = this.scene.add.image(x, y, 'vfx', 'ring-1')
      .setDepth(OVERLAY_DEPTH + 4218)
      .setScale(perfect ? 0.45 : 0.32)
      .setTint(tint)
      .setBlendMode(Phaser.BlendModes.ADD);
    this.scene.hudCamera?.ignore(ring);
    this.scene.tweens.add({
      targets: ring,
      scale: perfect ? 1.55 : 0.95,
      alpha: 0,
      duration: perfect ? 260 : 180,
      ease: 'Quad.easeOut',
      onComplete: () => ring.destroy()
    });
    this.spawnHit(x, y, tint, perfect ? 14 : 7);
    if (perfect) {
      const star = this.scene.add.image(x, y, 'fx-crit-star')
        .setDepth(OVERLAY_DEPTH + 4222)
        .setTint(0xffffff)
        .setScale(1.4)
        .setBlendMode(Phaser.BlendModes.ADD);
      this.scene.hudCamera?.ignore(star);
      this.scene.tweens.add({
        targets: star,
        scale: 2.6,
        alpha: 0,
        duration: 170,
        ease: 'Quad.easeOut',
        onComplete: () => star.destroy()
      });
    }
  }

  /** Efeito de Esquiva Perfeita: anel ciano rápido + faíscas de reflexo. */
  spawnPerfectDodge(x, y) {
    const ring = this.scene.add.image(x, y - 4, 'vfx', 'ring-0')
      .setDepth(OVERLAY_DEPTH + 4212)
      .setScale(0.4)
      .setTint(0x7ff0ff)
      .setBlendMode(Phaser.BlendModes.ADD);
    this.scene.hudCamera?.ignore(ring);
    this.scene.tweens.add({
      targets: ring,
      scale: 1.35,
      alpha: 0,
      duration: 210,
      ease: 'Quad.easeOut',
      onComplete: () => ring.destroy()
    });
    this.sparkEmitter.setParticleTint(0x9bf4ff);
    this.sparkEmitter.emitParticleAt(x, y - 6, 8);
  }

  /** Impacto: anel de choque, faíscas e lascas. */
  spawnImpact(x, y, { tint = 0xffe0a0, strong = false, angle = null } = {}) {
    VfxBurst.spawnPunchImpact?.(this.scene, x, y, { strong, scale: strong ? 1.05 : 0.9, tint: strong ? tint : null });
    const ring = this.scene.add.image(x, y, 'vfx', 'ring-1')
      .setDepth(OVERLAY_DEPTH + 4210)
      .setScale(0.3)
      .setTint(tint)
      .setBlendMode(Phaser.BlendModes.ADD);
    this.scene.hudCamera?.ignore(ring);
    this.scene.tweens.add({
      targets: ring,
      scale: strong ? 1.35 : 0.82,
      alpha: 0,
      duration: strong ? 280 : 195,
      ease: 'Quad.easeOut',
      onComplete: () => ring.destroy()
    });
    if (angle !== null) {
      this.spawnDirectionalHit(x, y, angle, { tint, count: strong ? 12 : 7, crit: strong });
    } else {
      this.spawnHit(x, y, tint, strong ? 14 : 8);
      if (strong) {
        const star = this.scene.add.image(x, y, 'fx-crit-star')
          .setDepth(OVERLAY_DEPTH + 4220)
          .setTint(tint)
          .setScale(1.1)
          .setBlendMode(Phaser.BlendModes.ADD);
        this.scene.hudCamera?.ignore(star);
        this.scene.tweens.add({
          targets: star,
          scale: 2.1,
          alpha: 0,
          duration: 140,
          ease: 'Quad.easeOut',
          onComplete: () => star.destroy()
        });
      }
    }
    this.dustEmitter.setParticleTint(0xb8a982);
    this.dustEmitter.emitParticleAt(x, y + 6, strong ? 5 : 3);
  }

  /** Golpe de picareta: faíscas laranja, lascas de pedra e som metálico. */
  spawnMiningHit(x, y) {
    VfxBurst.spawnMiningSparks?.(this.scene, x, y, { scale: 0.9 });
    this.sparkEmitter.setParticleTint(0xffb04a);
    this.sparkEmitter.emitParticleAt(x, y, 7);
    this.dustEmitter.setParticleTint(0x8d9496);
    this.dustEmitter.emitParticleAt(x, y + 4, 5);
    this.scene.audio?.playMineClink?.();
  }

  /** Explosão/impacto elemental completo (fogo, gelo, veneno, vazio, luz, raio, aço). */
  spawnElementalBurst(x, y, element = 'steel', { strong = false, angle = null } = {}) {
    const tint = ELEMENT_TINTS[element] ?? ELEMENT_TINTS.steel;
    const scale = strong ? 1.05 : 0.78;
    if (element === 'fire') {
      VfxBurst.spawnExplosion?.(this.scene, x, y, { scale });
      if (strong) this.scene.audio?.playExplosion?.({ heavy: true });
    } else if (element === 'frost') {
      VfxBurst.spawnFrostNova?.(this.scene, x, y, { scale });
      if (strong) this.scene.audio?.playIceShatter?.();
    } else if (element === 'poison') {
      VfxBurst.spawnPoisonSplash?.(this.scene, x, y, { scale });
      if (strong) this.scene.audio?.playMagicCast?.();
    } else if (element === 'void') {
      if (VfxBurst.spawnVoidBurst) VfxBurst.spawnVoidBurst(this.scene, x, y, { scale });
      else VfxBurst.spawnArcaneVortex?.(this.scene, x, y, { scale, duration: 420 });
      if (strong) this.scene.audio?.playMagicCast?.();
    } else if (element === 'holy') {
      if (VfxBurst.spawnHolyNova) VfxBurst.spawnHolyNova(this.scene, x, y, { scale });
      else VfxBurst.spawnParryBurst?.(this.scene, x, y, { perfect: true, scale });
      if (strong) this.scene.audio?.playMagicCast?.();
    } else if (element === 'lightning') {
      VfxBurst.spawnLightningStrike?.(this.scene, x, y, { scale });
      if (strong) this.scene.audio?.playThunder?.();
    } else {
      VfxBurst.spawnPunchImpact?.(this.scene, x, y, { strong, scale, tint });
    }
    if (angle !== null) {
      this.spawnDirectionalHit(x, y, angle, { tint, count: strong ? 10 : 6, crit: strong });
    } else {
      this.spawnHit(x, y, tint, strong ? 10 : 6);
    }
  }

  /** Grito (Z): anel roxo expansivo até o alcance + clarão violeta no centro. */
  spawnShout(x, y, radius = 300) {
    const scene = this.scene;
    VfxBurst.spawnArcaneVortex?.(scene, x, y, { scale: 1.35, duration: 540 });
    VfxBurst.spawnFuryRing?.(scene, x, y, { scale: 1.45 });
    const graphics = scene.add.graphics().setDepth(OVERLAY_DEPTH + 4195);
    graphics.skipBillboard = true;
    scene.hudCamera?.ignore(graphics);
    let r = 24;
    const step = () => {
      r += (radius - 24) / 18;
      const alpha = Math.max(0, 1 - r / radius);
      graphics.clear();
      graphics.lineStyle(Math.max(1, 8 * alpha), 0xc86bff, alpha);
      graphics.beginPath();
      graphics.arc(x, y, r, 0, Math.PI * 2);
      graphics.stroke();
      graphics.fillStyle(0x8a2be2, alpha * 0.22);
      graphics.fillCircle(x, y, r);
      if (r < radius) scene.time.delayedCall(16, step);
      else graphics.destroy();
    };
    step();
    const flash = scene.add.image(x, y - 6, 'vfx', 'ring-1')
      .setDepth(OVERLAY_DEPTH + 4196)
      .setScale(0.8)
      .setTint(0xc86bff)
      .setBlendMode(Phaser.BlendModes.ADD);
    scene.hudCamera?.ignore(flash);
    scene.tweens.add({ targets: flash, scale: 3.2, alpha: 0, duration: 380, ease: 'Quad.easeOut', onComplete: () => flash.destroy() });
  }

  /** Especial: onda de choque de 3 tons que corre até o alcance, clarão no centro e faíscas para fora. */
  spawnSpecial(x, y) {
    const scene = this.scene;
    VfxBurst.spawnPunchImpact?.(scene, x, y - 4, { strong: true, scale: 1.3, tint: 0xffd76b });
    const key = ensureWave(scene);
    const wave = scene.add.sprite(x, y + 2, key, 0)
      .setOrigin(0.5)
      .setDepth(OVERLAY_DEPTH + 4190)
      .setBlendMode(Phaser.BlendModes.ADD);
    wave.skipBillboard = true;
    scene.hudCamera?.ignore(wave);
    wave.play(key);
    scene.tweens.add({ targets: wave, alpha: 0, delay: 220, duration: 100, onComplete: () => wave.destroy() });

    const flash = scene.add.image(x, y - 6, 'vfx', 'ring-1')
      .setDepth(OVERLAY_DEPTH + 4191)
      .setScale(0.6)
      .setTint(0xffeb57)
      .setBlendMode(Phaser.BlendModes.ADD);
    scene.hudCamera?.ignore(flash);
    scene.tweens.add({ targets: flash, scale: 1.6, alpha: 0, duration: 220, ease: 'Quad.easeOut', onComplete: () => flash.destroy() });

    // Faíscas aditivas correndo para fora junto com a onda (300 ms).
    if (!this.waveSparks) {
      this.waveSparks = scene.add.particles(0, 0, 'fx-spark3', {
        lifespan: { min: 240, max: 320 },
        speed: { min: 230, max: 330 },
        angle: { min: 0, max: 360 },
        scale: { start: 1.2, end: 0.6 },
        alpha: { start: 1, end: 0 },
        tint: [0xffeb57, 0xffa214, 0xffffff],
        blendMode: Phaser.BlendModes.ADD,
        frequency: -1
      }).setDepth(OVERLAY_DEPTH + 4192);
      scene.hudCamera?.ignore(this.waveSparks);
    }
    this.waveSparks.emitParticleAt(x, y, Math.max(8, Math.round(26 * (this.particleScale ?? 1))));
    this.dustEmitter.setParticleTint(0xcba36f);
    this.dustEmitter.emitParticleAt(x, y + 6, 8);
  }

  spawnHit(x, y, tint = 0xffe0a0, count = 8) {
    this.sparkEmitter.setParticleTint(tint);
    this.sparkEmitter.emitParticleAt(x, y, count);

    const flash = this.scene.add.image(x, y, 'vfx', 'spark-0')
      .setDepth(OVERLAY_DEPTH + 4210)
      .setScale(1)
      .setBlendMode(Phaser.BlendModes.ADD);
    this.scene.hudCamera?.ignore(flash);
    this.scene.time.delayedCall(80, () => flash.destroy());
  }

  spawnDamage(x, y, amount, tint = '#fff0b8') {
    let label = this.damageTexts.find((entry) => !entry.active);
    if (!label) {
      const text = this.scene.add.text(0, 0, '0', {
        fontFamily: 'Press Start 2P',
        fontSize: '8px',
        color: tint,
        stroke: '#2a1d1a',
        strokeThickness: 3
      })
        .setOrigin(0.5)
        .setDepth(OVERLAY_DEPTH + 4300)
        .setResolution(this.scene.mobileTerrain ? 2 : Math.min(6, Math.ceil(3 * Math.min(3, window.devicePixelRatio || 1))))
        .setVisible(false);
      text.skipWorldScale = true;
      this.scene.hudCamera?.ignore(text);
      label = { text, active: false };
      this.damageTexts.push(label);
    }
    label.active = true;
    const isNumeric = typeof amount === 'number';
    const crit = tint === '#ffe28a' || tint === '#ffd76b' || tint === '#ffe875';
    // Câmera afastada: o texto cresce para continuar legível (zoom 2 ou mais = tamanho normal).
    const boost = worldTextFactor(this.scene) * 0.75;
    const camRot = this.scene.cameras?.main?.rotation ?? 0;
    const scatterX = randomBetween(-8, 8);
    const startX = x + scatterX;
    const startY = y - 18;
    // Mantém o texto sempre em pé mesmo com a câmera rotacionada.
    const upX = Math.sin(camRot);
    const upY = -Math.cos(camRot);
    const rise = crit ? 30 : 24;
    label.text
      .setText(crit && isNumeric ? `${amount}!` : String(amount))
      .setPosition(startX, startY)
      .setRotation(-camRot)
      .setAlpha(1)
      .setScale((crit ? 2.05 : 1.4) * boost)
      .setVisible(true)
      .setColor(tint);
    // Salta ao aparecer e depois sobe na vertical da tela sumindo.
    this.scene.tweens.add({ targets: label.text, scale: (crit ? 1.35 : 1) * boost, duration: 120, ease: 'Back.out' });
    this.scene.tweens.add({
      targets: label.text,
      x: startX + upX * rise + scatterX * 0.4,
      y: startY + upY * rise,
      alpha: 0,
      delay: crit ? 150 : 120,
      duration: crit ? 620 : 540,
      ease: 'Quad.easeOut',
      onComplete: () => {
        label.active = false;
        label.text.setVisible(false);
      }
    });
  }

  spawnDust(x, y, count = 4, tint = 0xd0c49d) {
    this.dustEmitter.setParticleTint(tint);
    this.dustEmitter.emitParticleAt(x, y, count);
  }

  spawnHarvest(x, y, tint = 0xd7d77c) {
    VfxBurst.spawnWoodChop?.(this.scene, x, y, { scale: 0.88 });
    this.dustEmitter.setParticleTint(tint);
    this.dustEmitter.emitParticleAt(x, y, 10);
    this.spawnHit(x, y, tint, 4);
    this.scene.audio?.playWoodChop?.();
  }

  spawnDeath(x, y, tint = 0xb4d27c, element = 'fire') {
    this.dustEmitter.setParticleTint(tint);
    this.dustEmitter.emitParticleAt(x, y, 14);
    if (element && element !== 'fire') {
      this.spawnElementalBurst(x, y - 6, element, { strong: true });
    } else {
      VfxBurst.spawnExplosion?.(this.scene, x, y - 6, { scale: 0.85 });
    }
    VfxBurst.spawnLootFountain?.(this.scene, x, y - 4, { scale: 0.78 });
    this.spawnImpact(x, y, { tint: 0xffe2a0, strong: true });
    // Brilhos subindo (a "alma" da criatura).
    this.fireflyEmitter.emitParticleAt(x, y - 6, 6);
  }

  /** Redemoinho azul (só visual) no lugar onde um monstro vai nascer. */
  spawnSwirl(x, y, duration = 600) {
    const scene = this.scene;
    VfxBurst.spawnArcaneVortex?.(scene, x, y, { duration, scale: 0.92 });
    const graphics = scene.add.graphics().setPosition(x, y).setDepth(y + 20);
    graphics.skipBillboard = true;
    scene.hudCamera?.ignore(graphics);
    const state = { t: 0 };
    scene.tweens.add({
      targets: state,
      t: 1,
      duration,
      onUpdate: () => {
        const t = state.t;
        graphics.clear();
        graphics.fillStyle(0x6fd0ff, 0.22 * (1 - t));
        graphics.fillEllipse(0, 2, 34 * (0.6 + t * 0.4), 16 * (0.6 + t * 0.4));
        for (let arm = 0; arm < 3; arm += 1) {
          const angle = t * Math.PI * 5 + arm * 2.09;
          graphics.lineStyle(2, 0x9fe4ff, 1 - t * 0.7);
          graphics.beginPath();
          graphics.arc(0, 0, (18 - arm * 4) * (1 - t * 0.3), angle, angle + 2.1);
          graphics.strokePath();
        }
      },
      onComplete: () => graphics.destroy()
    });
    return graphics;
  }

  spawnHeal(x, y) {
    VfxBurst.spawnHealBurst?.(this.scene, x, y);
    VfxBurst.spawnPotionBubbles?.(this.scene, x, y - 6, { scale: 0.9 });
    VfxBurst.spawnHolyNova?.(this.scene, x, y - 4, { scale: 0.62 });
    this.dustEmitter.setParticleTint(0x9ed47a);
    this.dustEmitter.emitParticleAt(x, y, 8);
    this.spawnHit(x, y, 0xa9e28a, 5);
    this.scene.audio?.playPotionDrink?.();
  }

  spawnExplosion(x, y, options = {}) {
    return VfxBurst.spawnExplosion?.(this.scene, x, y, options);
  }

  spawnFrostNova(x, y, options = {}) {
    return VfxBurst.spawnFrostNova?.(this.scene, x, y, options);
  }

  spawnLightning(x, y, options = {}) {
    return VfxBurst.spawnLightningStrike?.(this.scene, x, y, options);
  }

  spawnLevelUp(x, y, options = {}) {
    return VfxBurst.spawnLevelUpPillar?.(this.scene, x, y, options);
  }

  spawnFuryRing(x, y, options = {}) {
    return VfxBurst.spawnFuryRing?.(this.scene, x, y, options);
  }

  spawnPortal(x, y, options = {}) {
    return VfxBurst.spawnPortalSwirl?.(this.scene, x, y, options);
  }

  spawnLootFountain(x, y, options = {}) {
    return VfxBurst.spawnLootFountain?.(this.scene, x, y, options);
  }

  spawnQuestBurst(x, y, options = {}) {
    return VfxBurst.spawnQuestBurst?.(this.scene, x, y, options);
  }

  spawnForgeSparks(x, y, options = {}) {
    return VfxBurst.spawnForgeSparks?.(this.scene, x, y, options);
  }

  spawnDustPuff(x, y, options = {}) {
    return VfxBurst.spawnDustPuff?.(this.scene, x, y, options);
  }

  /** Partícula leve de aura elemental na ponta da arma equipada (respeita `particleScale`). */
  spawnWeaponAuraParticle(x, y, element) {
    if (!element || !this.fireflyEmitter) return;
    if ((this.particleScale ?? 1) < 0.35) return;
    const palette = element === 'fire'
      ? [0xff7b2e, 0xffc84a, 0xffe885]
      : element === 'frost'
        ? [0x8ef2ff, 0xc8f8ff, 0xffffff]
        : element === 'arcane' || element === 'holy'
          ? [0xffe875, 0xb88cff, 0x94fdff]
          : element === 'void'
            ? [0xc270ff, 0x8a3cff, 0xf2a8ff]
            : [0x6be86b, 0xa8ff7a, 0x4bc058];
    this.fireflyEmitter.setParticleTint(Phaser.Math.RND.pick(palette));
    this.fireflyEmitter.emitParticleAt(x + randomBetween(-2, 2), y + randomBetween(-2, 2), 1);
  }

  /** Poeira do passo ao andar/correr (montado levanta mais e solta nuvens periódicas). */
  spawnStepDust(x, y, mounted = false, tint = null) {
    this.dustEmitter.setParticleTint(tint ?? (mounted ? 0xd8c8a8 : 0xcbb89a));
    this.dustEmitter.emitParticleAt(x + Phaser.Math.Between(-4, 4), y, mounted ? 3 : 2);
    this._stepPuffCount = (this._stepPuffCount ?? 0) + 1;
    if (mounted || this._stepPuffCount % 3 === 0) {
      VfxBurst.spawnDustPuff?.(this.scene, x, y, { scale: mounted ? 0.62 : 0.44 });
    }
  }
}
