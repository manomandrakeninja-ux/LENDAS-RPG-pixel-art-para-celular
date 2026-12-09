import Phaser from 'phaser';
import { OVERLAY_DEPTH } from './depths.js';

/**
 * Quadros Nano Banana disponíveis no atlas 'vfx' (public/assets/vfx/vfx-atlas.json).
 * Todos os quadros originais ('slash-0..2', 'spark-0..1', 'ember-0..1', 'leaf-0..1',
 * 'dust-0..1', 'firefly-0..1', 'ring-0..1', 'fog-dither') também continuam ativos e atualizados.
 */
export const VFX_ATLAS_FRAMES = Object.freeze({
  explosion: ['explosion-0', 'explosion-1', 'explosion-2', 'explosion-3'],
  slashSteel: ['slash-0', 'slash-1', 'slash-2'],
  slashSteelFull: 'slash-steel',
  slashFire: ['slash-fire-0', 'slash-fire-1', 'slash-fire-2'],
  slashFrost: 'slash-frost',
  slashVoid: 'slash-void',
  hitBurst: 'hit-burst',
  hitBurstSmall: 'hit-burst-sm',
  shockwave: ['shockwave-0', 'shockwave-1'],
  parryBurst: 'parry-burst',
  lightning: ['lightning-0', 'lightning-1'],
  frostNova: 'frost-nova',
  arcaneVortex: ['arcane-vortex-0', 'arcane-vortex-1'],
  levelUpPillar: 'levelup-pillar',
  healBurst: 'heal-burst',
  furyRing: 'fury-ring',
  portalSwirl: 'portal-swirl',
  dustPuff: 'dust-puff',
  woodChop: 'wood-chop',
  miningSparks: 'mining-sparks',
  lootFountain: 'loot-fountain',
  magmaEruption: 'magma-eruption',
  poisonSplash: 'poison-splash',
  holyNova: 'holy-nova',
  voidBurst: 'void-burst',
  dashStreak: 'dash-streak',
  chimneySmoke: 'chimney-smoke',
  forgeSparks: 'forge-sparks',
  potionBubbles: 'potion-bubbles',
  autumnSwirl: 'autumn-swirl',
  arcaneRunes: 'arcane-runes',
  snowSwirl: 'snow-swirl',
  questBurst: 'quest-burst'
});

function hasVfxFrame(scene, frame) {
  return Boolean(scene?.textures?.exists?.('vfx') && scene.textures.get('vfx')?.has?.(frame));
}

function registerAnim(scene, key, frames, frameRate, repeat = 0) {
  if (!scene?.anims || scene.anims.exists(key)) return;
  if (!frames.every((f) => hasVfxFrame(scene, f))) return;
  scene.anims.create({
    key,
    frames: frames.map((frame) => ({ key: 'vfx', frame })),
    frameRate,
    repeat
  });
}

/** Garante as animações de VFX do atlas 'vfx' (seguro chamar várias vezes). */
export function ensureVfxBurstAnims(scene) {
  registerAnim(scene, 'vfx-explosion', VFX_ATLAS_FRAMES.explosion, 14, 0);
  registerAnim(scene, 'vfx-slash-fire', VFX_ATLAS_FRAMES.slashFire, 20, 0);
  registerAnim(scene, 'vfx-shockwave', VFX_ATLAS_FRAMES.shockwave, 16, 0);
  registerAnim(scene, 'vfx-lightning', VFX_ATLAS_FRAMES.lightning, 18, 1);
  registerAnim(scene, 'vfx-arcane-vortex', VFX_ATLAS_FRAMES.arcaneVortex, 10, -1);
}

function prep(scene, obj, { depth = OVERLAY_DEPTH + 4215, billboard = false, additive = false, tint = null } = {}) {
  obj.setDepth(depth);
  if (!billboard) obj.skipBillboard = true;
  if (additive) obj.setBlendMode(Phaser.BlendModes.ADD);
  if (tint !== null && tint !== undefined) obj.setTint(tint);
  scene.hudCamera?.ignore(obj);
  return obj;
}

/** Explosão em 4 quadros (clarão → anel de fogo → bola de fogo → nuvem de fumaça). */
export function spawnExplosion(scene, x, y, { scale = 1.05, depth = OVERLAY_DEPTH + 4225, tint = null, additive = false } = {}) {
  if (!hasVfxFrame(scene, 'explosion-0')) return null;
  ensureVfxBurstAnims(scene);
  const sprite = prep(scene, scene.add.sprite(x, y, 'vfx', 'explosion-0').setOrigin(0.5).setScale(scale * 0.85), { depth, additive, tint });
  if (scene.anims.exists('vfx-explosion')) {
    sprite.play('vfx-explosion');
    sprite.once('animationcomplete', () => sprite.destroy());
  } else {
    scene.time.delayedCall(280, () => sprite.destroy());
  }
  scene.tweens.add({ targets: sprite, scale: scale * 1.18, duration: 220, ease: 'Quad.easeOut' });
  return sprite;
}

/** Pancada / impacto físico: clarão estrelado + onda de choque expansiva. */
export function spawnPunchImpact(scene, x, y, { strong = false, scale = 1, tint = null, depth = OVERLAY_DEPTH + 4218 } = {}) {
  const burstFrame = strong ? 'hit-burst' : 'hit-burst-sm';
  if (!hasVfxFrame(scene, burstFrame)) return null;
  const burst = prep(scene, scene.add.image(x, y, 'vfx', burstFrame).setOrigin(0.5).setScale((strong ? 0.72 : 0.78) * scale), {
    depth: depth + 2,
    additive: true,
    tint
  });
  scene.tweens.add({
    targets: burst,
    scale: (strong ? 1.25 : 1.05) * scale,
    alpha: 0,
    duration: strong ? 210 : 145,
    ease: 'Quad.easeOut',
    onComplete: () => burst.destroy()
  });

  if (strong && hasVfxFrame(scene, 'shockwave-1')) {
    const wave = prep(scene, scene.add.image(x, y, 'vfx', 'shockwave-1').setOrigin(0.5).setScale(0.45 * scale), {
      depth,
      additive: true,
      tint
    });
    scene.tweens.add({
      targets: wave,
      scale: 1.35 * scale,
      alpha: 0,
      duration: 240,
      ease: 'Quad.easeOut',
      onComplete: () => wave.destroy()
    });
  }
  return burst;
}

/** Corte de espada estilizado ('steel' | 'fire' | 'frost' | 'void') alinhado ao ângulo do ataque. */
export function spawnElementalSlash(scene, x, y, angle = 0, { element = 'steel', scale = 1, flipY = false, depth = OVERLAY_DEPTH + 4208 } = {}) {
  ensureVfxBurstAnims(scene);
  if (element === 'fire' && hasVfxFrame(scene, 'slash-fire-0')) {
    const s = prep(scene, scene.add.sprite(x, y, 'vfx', 'slash-fire-0').setOrigin(0.5).setRotation(angle).setFlipY(flipY).setScale(scale), {
      depth,
      additive: true
    });
    if (scene.anims.exists('vfx-slash-fire')) {
      s.play('vfx-slash-fire');
      s.once('animationcomplete', () => s.destroy());
    } else {
      scene.time.delayedCall(170, () => s.destroy());
    }
    return s;
  }
  const frame = element === 'frost' ? 'slash-frost' : element === 'void' ? 'slash-void' : 'slash-steel';
  if (!hasVfxFrame(scene, frame)) return null;
  const img = prep(scene, scene.add.image(x, y, 'vfx', frame).setOrigin(0.5).setRotation(angle).setFlipY(flipY).setScale(scale * 0.85), {
    depth,
    additive: true
  });
  scene.tweens.add({
    targets: img,
    scale: scale * 1.12,
    alpha: 0,
    duration: 170,
    ease: 'Quad.easeOut',
    onComplete: () => img.destroy()
  });
  return img;
}

/** Clarão de aparar/defesa de escudo com estrela dourada e crescente ciano. */
export function spawnParryBurst(scene, x, y, { perfect = true, scale = 1, depth = OVERLAY_DEPTH + 4222 } = {}) {
  if (!hasVfxFrame(scene, 'parry-burst')) return null;
  const img = prep(scene, scene.add.image(x, y, 'vfx', 'parry-burst').setOrigin(0.5).setScale((perfect ? 0.55 : 0.42) * scale), {
    depth,
    additive: true
  });
  scene.tweens.add({
    targets: img,
    scale: (perfect ? 1.28 : 0.88) * scale,
    alpha: 0,
    duration: perfect ? 250 : 180,
    ease: 'Quad.easeOut',
    onComplete: () => img.destroy()
  });
  return img;
}

/** Raio elétrico vertical ancorado no ponto de impacto (x, y). */
export function spawnLightningStrike(scene, x, y, { scale = 1.1, depth = OVERLAY_DEPTH + 4224 } = {}) {
  if (!hasVfxFrame(scene, 'lightning-0')) return null;
  ensureVfxBurstAnims(scene);
  const bolt = prep(scene, scene.add.sprite(x, y, 'vfx', 'lightning-0').setOrigin(0.5, 0.92).setScale(scale), {
    depth,
    billboard: true,
    additive: true
  });
  if (scene.anims.exists('vfx-lightning')) bolt.play('vfx-lightning');
  scene.tweens.add({
    targets: bolt,
    alpha: 0,
    delay: 140,
    duration: 140,
    onComplete: () => bolt.destroy()
  });
  return bolt;
}

/** Explosão cristalina de gelo (Frost Nova). */
export function spawnFrostNova(scene, x, y, { scale = 1.1, depth = OVERLAY_DEPTH + 4216 } = {}) {
  if (!hasVfxFrame(scene, 'frost-nova')) return null;
  const img = prep(scene, scene.add.image(x, y, 'vfx', 'frost-nova').setOrigin(0.5).setScale(0.45 * scale), {
    depth,
    additive: true
  });
  scene.tweens.add({
    targets: img,
    scale: 1.35 * scale,
    rotation: 0.45,
    alpha: 0,
    duration: 320,
    ease: 'Quad.easeOut',
    onComplete: () => img.destroy()
  });
  return img;
}

/** Vórtice arcano/abissal giratório. */
export function spawnArcaneVortex(scene, x, y, { duration = 620, scale = 1.05, depth = OVERLAY_DEPTH + 4194 } = {}) {
  if (!hasVfxFrame(scene, 'arcane-vortex-0')) return null;
  ensureVfxBurstAnims(scene);
  const s = prep(scene, scene.add.sprite(x, y, 'vfx', 'arcane-vortex-0').setOrigin(0.5).setScale(0.5 * scale), {
    depth,
    additive: false
  });
  if (scene.anims.exists('vfx-arcane-vortex')) s.play('vfx-arcane-vortex');
  scene.tweens.add({
    targets: s,
    scale: 1.2 * scale,
    rotation: Math.PI * 1.5,
    alpha: 0,
    duration,
    ease: 'Quad.easeOut',
    onComplete: () => s.destroy()
  });
  return s;
}

/** Pilar dourado de subida de nível (ancorado nos pés do herói). */
export function spawnLevelUpPillar(scene, x, y, { scale = 1.25, depth = OVERLAY_DEPTH + 4226 } = {}) {
  if (!hasVfxFrame(scene, 'levelup-pillar')) return null;
  const img = prep(scene, scene.add.image(x, y + 4, 'vfx', 'levelup-pillar').setOrigin(0.5, 0.9).setScale(0.75 * scale, 0.4 * scale), {
    depth,
    billboard: true,
    additive: true
  });
  scene.tweens.add({
    targets: img,
    scaleX: scale,
    scaleY: 1.35 * scale,
    y: y - 10,
    alpha: 0,
    duration: 680,
    ease: 'Cubic.easeOut',
    onComplete: () => img.destroy()
  });
  return img;
}

/** Cruz verde esmeralda de cura com folhas subindo. */
export function spawnHealBurst(scene, x, y, { scale = 0.85, depth = OVERLAY_DEPTH + 4220 } = {}) {
  if (!hasVfxFrame(scene, 'heal-burst')) return null;
  const img = prep(scene, scene.add.image(x, y - 8, 'vfx', 'heal-burst').setOrigin(0.5).setScale(0.5 * scale), {
    depth,
    billboard: true,
    additive: true
  });
  scene.tweens.add({
    targets: img,
    scale: 1.05 * scale,
    y: y - 28,
    alpha: 0,
    duration: 520,
    ease: 'Quad.easeOut',
    onComplete: () => img.destroy()
  });
  return img;
}

/** Anel rubro espinhoso de Fúria / Enrage. */
export function spawnFuryRing(scene, x, y, { scale = 1.15, depth = OVERLAY_DEPTH + 4195 } = {}) {
  if (!hasVfxFrame(scene, 'fury-ring')) return null;
  const img = prep(scene, scene.add.image(x, y, 'vfx', 'fury-ring').setOrigin(0.5).setScale(0.45 * scale), {
    depth,
    additive: true
  });
  scene.tweens.add({
    targets: img,
    scale: 1.55 * scale,
    rotation: 0.6,
    alpha: 0,
    duration: 340,
    ease: 'Quad.easeOut',
    onComplete: () => img.destroy()
  });
  return img;
}

/** Círculo rúnico dourado de portal / teleporte. */
export function spawnPortalSwirl(scene, x, y, { duration = 700, scale = 1.1, depth = OVERLAY_DEPTH + 4192 } = {}) {
  if (!hasVfxFrame(scene, 'portal-swirl')) return null;
  const img = prep(scene, scene.add.image(x, y + 2, 'vfx', 'portal-swirl').setOrigin(0.5, 0.72).setScale(0.6 * scale), {
    depth,
    additive: true
  });
  scene.tweens.add({
    targets: img,
    scale: 1.25 * scale,
    alpha: 0,
    duration,
    ease: 'Quad.easeOut',
    onComplete: () => img.destroy()
  });
  return img;
}

// ---------- Ultra VFX Pack 2 (Ambiente, Coleta, Elemental & Celebração) ----------

/** Nuvem de poeira de passo, esquiva, galope ou pouso. */
export function spawnDustPuff(scene, x, y, { scale = 0.72, tint = null, flipX = false, depth = OVERLAY_DEPTH + 4180 } = {}) {
  if (!hasVfxFrame(scene, 'dust-puff')) return null;
  const img = prep(scene, scene.add.image(x, y, 'vfx', 'dust-puff').setOrigin(0.5, 0.85).setFlipX(flipX).setScale(0.55 * scale), {
    depth,
    billboard: true,
    tint
  });
  scene.tweens.add({
    targets: img,
    scale: 1.05 * scale,
    y: y - 8 * scale,
    alpha: 0,
    duration: 320,
    ease: 'Quad.easeOut',
    onComplete: () => img.destroy()
  });
  return img;
}

/** Lascas de madeira e folhas voando ao cortar árvores. */
export function spawnWoodChop(scene, x, y, { scale = 0.9, depth = OVERLAY_DEPTH + 4214 } = {}) {
  if (!hasVfxFrame(scene, 'wood-chop')) return null;
  const img = prep(scene, scene.add.image(x, y, 'vfx', 'wood-chop').setOrigin(0.5).setScale(0.5 * scale), {
    depth,
    billboard: true
  });
  scene.tweens.add({
    targets: img,
    scale: 1.12 * scale,
    y: y - 10,
    rotation: 0.25,
    alpha: 0,
    duration: 310,
    ease: 'Quad.easeOut',
    onComplete: () => img.destroy()
  });
  return img;
}

/** Faíscas douradas e pedregulhos ao minerar pedras/minérios. */
export function spawnMiningSparks(scene, x, y, { scale = 0.92, depth = OVERLAY_DEPTH + 4216 } = {}) {
  if (!hasVfxFrame(scene, 'mining-sparks')) return null;
  const img = prep(scene, scene.add.image(x, y + 4, 'vfx', 'mining-sparks').setOrigin(0.5, 0.85).setScale(0.55 * scale), {
    depth,
    billboard: true,
    additive: true
  });
  scene.tweens.add({
    targets: img,
    scale: 1.18 * scale,
    y: y - 6,
    alpha: 0,
    duration: 280,
    ease: 'Quad.easeOut',
    onComplete: () => img.destroy()
  });
  return img;
}

/** Fonte de moedas douradas e estrelas ao abrir baús ou derrubar tesouros. */
export function spawnLootFountain(scene, x, y, { scale = 0.92, depth = OVERLAY_DEPTH + 4224 } = {}) {
  if (!hasVfxFrame(scene, 'loot-fountain')) return null;
  const img = prep(scene, scene.add.image(x, y + 4, 'vfx', 'loot-fountain').setOrigin(0.5, 0.85).setScale(0.45 * scale), {
    depth,
    billboard: true,
    additive: true
  });
  scene.tweens.add({
    targets: img,
    scale: 1.15 * scale,
    y: y - 14,
    alpha: 0,
    duration: 520,
    ease: 'Cubic.easeOut',
    onComplete: () => img.destroy()
  });
  return img;
}

/** Erupção vulcânica de magma com rochas incandescentes. */
export function spawnMagmaEruption(scene, x, y, { scale = 1.08, depth = OVERLAY_DEPTH + 4222 } = {}) {
  if (!hasVfxFrame(scene, 'magma-eruption')) return null;
  const img = prep(scene, scene.add.image(x, y + 6, 'vfx', 'magma-eruption').setOrigin(0.5, 0.88).setScale(0.55 * scale), {
    depth,
    billboard: true
  });
  scene.tweens.add({
    targets: img,
    scale: 1.25 * scale,
    y: y - 6,
    alpha: 0,
    duration: 420,
    ease: 'Quad.easeOut',
    onComplete: () => img.destroy()
  });
  return img;
}

/** Explosão tóxica de veneno esmeralda. */
export function spawnPoisonSplash(scene, x, y, { scale = 0.96, depth = OVERLAY_DEPTH + 4216 } = {}) {
  if (!hasVfxFrame(scene, 'poison-splash')) return null;
  const img = prep(scene, scene.add.image(x, y + 4, 'vfx', 'poison-splash').setOrigin(0.5, 0.82).setScale(0.5 * scale), {
    depth,
    billboard: true
  });
  scene.tweens.add({
    targets: img,
    scale: 1.18 * scale,
    y: y - 10,
    alpha: 0,
    duration: 380,
    ease: 'Quad.easeOut',
    onComplete: () => img.destroy()
  });
  return img;
}

/** Nova sagrada dourada radiante. */
export function spawnHolyNova(scene, x, y, { scale = 1.0, depth = OVERLAY_DEPTH + 4224 } = {}) {
  if (!hasVfxFrame(scene, 'holy-nova')) return null;
  const img = prep(scene, scene.add.image(x, y, 'vfx', 'holy-nova').setOrigin(0.5).setScale(0.45 * scale), {
    depth,
    additive: true
  });
  scene.tweens.add({
    targets: img,
    scale: 1.32 * scale,
    rotation: 0.4,
    alpha: 0,
    duration: 340,
    ease: 'Quad.easeOut',
    onComplete: () => img.destroy()
  });
  return img;
}

/** Implosão abissal de vazio roxo-escuro. */
export function spawnVoidBurst(scene, x, y, { scale = 1.05, depth = OVERLAY_DEPTH + 4218 } = {}) {
  if (!hasVfxFrame(scene, 'void-burst')) return null;
  const img = prep(scene, scene.add.image(x, y, 'vfx', 'void-burst').setOrigin(0.5).setScale(1.18 * scale), {
    depth
  });
  scene.tweens.add({
    targets: img,
    scale: 0.35 * scale,
    rotation: -Math.PI * 0.9,
    alpha: 0,
    duration: 340,
    ease: 'Quad.easeIn',
    onComplete: () => img.destroy()
  });
  return img;
}

/** Rastro veloz de esquiva/investida alinhado ao ângulo do movimento. */
export function spawnDashStreak(scene, x, y, angle = 0, { scale = 1.0, tint = null, depth = OVERLAY_DEPTH + 4186 } = {}) {
  if (!hasVfxFrame(scene, 'dash-streak')) return null;
  const img = prep(scene, scene.add.image(x, y, 'vfx', 'dash-streak').setOrigin(0.65, 0.5).setRotation(angle).setScale(0.85 * scale, 0.72 * scale), {
    depth,
    additive: true,
    tint
  });
  scene.tweens.add({
    targets: img,
    scaleX: 1.25 * scale,
    scaleY: 0.45 * scale,
    alpha: 0,
    duration: 210,
    ease: 'Quad.easeOut',
    onComplete: () => img.destroy()
  });
  return img;
}

/** Fumaça suave subindo de chaminés, forjas ou fogueiras. */
export function spawnChimneySmoke(scene, x, y, { scale = 0.75, depth = OVERLAY_DEPTH + 4160 } = {}) {
  if (!hasVfxFrame(scene, 'chimney-smoke')) return null;
  const img = prep(scene, scene.add.image(x, y, 'vfx', 'chimney-smoke').setOrigin(0.5, 0.9).setScale(0.45 * scale).setAlpha(0.75), {
    depth,
    billboard: true
  });
  scene.tweens.add({
    targets: img,
    scale: 1.15 * scale,
    x: x + 10,
    y: y - 28 * scale,
    alpha: 0,
    duration: 950,
    ease: 'Sine.easeOut',
    onComplete: () => img.destroy()
  });
  return img;
}

/** Chuva de faíscas de bigorna ao forjar, aprimorar ou construir. */
export function spawnForgeSparks(scene, x, y, { scale = 0.96, depth = OVERLAY_DEPTH + 4220 } = {}) {
  if (!hasVfxFrame(scene, 'forge-sparks')) return null;
  const img = prep(scene, scene.add.image(x, y + 6, 'vfx', 'forge-sparks').setOrigin(0.5, 0.88).setScale(0.5 * scale), {
    depth,
    billboard: true,
    additive: true
  });
  scene.tweens.add({
    targets: img,
    scale: 1.22 * scale,
    y: y - 8,
    alpha: 0,
    duration: 360,
    ease: 'Quad.easeOut',
    onComplete: () => img.destroy()
  });
  return img;
}

/** Corações e bolhas brilhantes de poções/cura/afeto de mascote. */
export function spawnPotionBubbles(scene, x, y, { scale = 0.85, depth = OVERLAY_DEPTH + 4222 } = {}) {
  if (!hasVfxFrame(scene, 'potion-bubbles')) return null;
  const img = prep(scene, scene.add.image(x, y - 6, 'vfx', 'potion-bubbles').setOrigin(0.5).setScale(0.5 * scale), {
    depth,
    billboard: true
  });
  scene.tweens.add({
    targets: img,
    scale: 1.05 * scale,
    y: y - 26,
    alpha: 0,
    duration: 540,
    ease: 'Quad.easeOut',
    onComplete: () => img.destroy()
  });
  return img;
}

/** Redemoinho de folhas douradas de outono. */
export function spawnAutumnSwirl(scene, x, y, { scale = 0.95, depth = OVERLAY_DEPTH + 4196 } = {}) {
  if (!hasVfxFrame(scene, 'autumn-swirl')) return null;
  const img = prep(scene, scene.add.image(x, y, 'vfx', 'autumn-swirl').setOrigin(0.5).setScale(0.55 * scale), {
    depth
  });
  scene.tweens.add({
    targets: img,
    scale: 1.22 * scale,
    rotation: 1.1,
    alpha: 0,
    duration: 480,
    ease: 'Quad.easeOut',
    onComplete: () => img.destroy()
  });
  return img;
}

/** Cristais e runas arcanas flutuando em brilho ciano-violeta. */
export function spawnArcaneRunes(scene, x, y, { scale = 0.92, depth = OVERLAY_DEPTH + 4218 } = {}) {
  if (!hasVfxFrame(scene, 'arcane-runes')) return null;
  const img = prep(scene, scene.add.image(x, y - 4, 'vfx', 'arcane-runes').setOrigin(0.5).setScale(0.55 * scale), {
    depth,
    billboard: true,
    additive: true
  });
  scene.tweens.add({
    targets: img,
    scale: 1.12 * scale,
    y: y - 22,
    alpha: 0,
    duration: 520,
    ease: 'Quad.easeOut',
    onComplete: () => img.destroy()
  });
  return img;
}

/** Rajada congelante de neve e flocos de gelo. */
export function spawnSnowSwirl(scene, x, y, { scale = 0.98, depth = OVERLAY_DEPTH + 4214 } = {}) {
  if (!hasVfxFrame(scene, 'snow-swirl')) return null;
  const img = prep(scene, scene.add.image(x, y, 'vfx', 'snow-swirl').setOrigin(0.5).setScale(0.55 * scale), {
    depth,
    additive: true
  });
  scene.tweens.add({
    targets: img,
    scale: 1.25 * scale,
    rotation: 0.75,
    alpha: 0,
    duration: 420,
    ease: 'Quad.easeOut',
    onComplete: () => img.destroy()
  });
  return img;
}

/** Estrela dourada festiva de missão concluída / conquista desbloqueada. */
export function spawnQuestBurst(scene, x, y, { scale = 1.15, depth = OVERLAY_DEPTH + 4228 } = {}) {
  if (!hasVfxFrame(scene, 'quest-burst')) return null;
  const img = prep(scene, scene.add.image(x, y - 8, 'vfx', 'quest-burst').setOrigin(0.5).setScale(0.45 * scale), {
    depth,
    billboard: true,
    additive: true
  });
  scene.tweens.add({
    targets: img,
    scale: 1.32 * scale,
    y: y - 24,
    alpha: 0,
    duration: 560,
    ease: 'Back.easeOut',
    onComplete: () => img.destroy()
  });
  return img;
}
