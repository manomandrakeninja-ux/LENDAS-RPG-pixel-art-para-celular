// Sensação de impacto, buffer de comandos e utilitários de IA de combate (lógica pura + ganchos leves de cena).
// Sem import do Phaser no topo para permitir testes unitários diretos em Node.

export const INPUT_BUFFER_MS = 170;

export const COMBAT_FEEL_CONFIG = Object.freeze({
  inputBufferMs: INPUT_BUFFER_MS,
  hitstop: Object.freeze({
    normalMs: 24,
    finisherMs: 52,
    critMs: 60,
    parryMs: 50,
    killMs: 65,
    minGapMs: 110
  }),
  cameraPunch: Object.freeze({
    normalPx: 3,
    finisherPx: 5.5,
    critPx: 6.5,
    playerHitPx: 6,
    parryPx: 4.5,
    durationMs: 95
  }),
  recoil: Object.freeze({
    hitScaleX: 1.16,
    hitScaleY: 0.86,
    heavyScaleX: 1.24,
    heavyScaleY: 0.78,
    durationMs: 85
  }),
  telegraph: Object.freeze({
    normalMs: 240,
    heavyMs: 360,
    eliteMs: 340,
    paralyzeMs: 420,
    rangedMs: 220,
    whiffRangeMultiplier: 1.32
  }),
  ai: Object.freeze({
    separationRadius: 34,
    separationStrength: 0.65,
    flankRadius: 42,
    stuckCheckMs: 260,
    stuckMinDistance: 3.5,
    avoidDurationMs: 440,
    avoidAngleRad: (68 * Math.PI) / 180,
    leashMinDistance: 560,
    leashPerceptionMultiplier: 2.4,
    leashPlayerEscapeMultiplier: 0.85
  }),
  perfectDodge: Object.freeze({
    staminaRefund: 8,
    shoutCharge: 6,
    cooldownMs: 450
  }),
  attackLunge: Object.freeze({
    speed: 78,
    durationMs: 75
  })
});

/**
 * Fila curta de entrada (input buffer): se o jogador aperta ataque/esquiva/especial
 * instantes antes do cooldown zerar, o comando dispara no primeiro quadro livre.
 */
export class InputBuffer {
  constructor(windowMs = INPUT_BUFFER_MS) {
    this.windowMs = windowMs;
    this.entries = new Map();
  }

  queue(action, now = 0) {
    if (!action) return;
    this.entries.set(action, now);
  }

  has(action, now = 0) {
    const at = this.entries.get(action);
    if (at === undefined) return false;
    if (now - at > this.windowMs) {
      this.entries.delete(action);
      return false;
    }
    return true;
  }

  consume(action, now = 0) {
    if (!this.has(action, now)) return false;
    this.entries.delete(action);
    return true;
  }

  clear(action = null) {
    if (action === null) this.entries.clear();
    else this.entries.delete(action);
  }
}

/**
 * Converte vetor em coordenadas da tela (ex.: WASD ou joystick virtual)
 * para coordenadas do mundo quando a câmera 2D está rotacionada por `cameraRotationRad`.
 */
export function rotateScreenVector(x, y, cameraRotationRad = 0) {
  if (!cameraRotationRad || Math.abs(cameraRotationRad) < 1e-6) return { x, y };
  const cos = Math.cos(cameraRotationRad);
  const sin = Math.sin(cameraRotationRad);
  return {
    x: x * cos + y * sin,
    y: -x * sin + y * cos
  };
}

/** Força de separação suave para inimigos não se empilharem num único ponto. */
export function computeSeparation(self, peers, radius = COMBAT_FEEL_CONFIG.ai.separationRadius, strength = COMBAT_FEEL_CONFIG.ai.separationStrength) {
  if (!peers || peers.length <= 1) return { x: 0, y: 0 };
  const r2 = radius * radius;
  let pushX = 0;
  let pushY = 0;
  let count = 0;
  for (let i = 0; i < peers.length; i += 1) {
    const other = peers[i];
    if (!other || other === self || other.dead || other.active === false) continue;
    const dx = self.x - other.x;
    const dy = self.y - other.y;
    const d2 = dx * dx + dy * dy;
    if (d2 >= r2) continue;
    if (d2 < 0.01) {
      // Sobrepostos no mesmo pixel: separa usando ângulo determinístico pela fase.
      const angle = (self.phase ?? i * 1.7) + i;
      pushX += Math.cos(angle);
      pushY += Math.sin(angle);
      count += 1;
      continue;
    }
    const dist = Math.sqrt(d2);
    const weight = (radius - dist) / radius;
    pushX += (dx / dist) * weight;
    pushY += (dy / dist) * weight;
    count += 1;
  }
  if (count === 0) return { x: 0, y: 0 };
  const len = Math.hypot(pushX, pushY);
  if (len < 1e-4) return { x: 0, y: 0 };
  const scale = Math.min(1, len) * strength;
  return { x: (pushX / len) * scale, y: (pushY / len) * scale };
}

/**
 * Deslocamento angular de flanco ao redor do jogador para grupos de inimigos corpo a corpo.
 * Slot 0 ataca de frente; slots seguintes cercam pelos flancos (±58°, ±116°, ±160°).
 */
export function computeFlankOffset(slotIndex, slotCount, approachAngle, flankRadius = COMBAT_FEEL_CONFIG.ai.flankRadius) {
  if (slotCount <= 1 || slotIndex <= 0) return { x: 0, y: 0 };
  const pair = Math.ceil(slotIndex / 2);
  const side = slotIndex % 2 === 1 ? 1 : -1;
  const spread = Math.min(2.7, pair * 1.02);
  const angle = approachAngle + Math.PI + side * spread;
  return {
    x: Math.cos(angle) * flankRadius,
    y: Math.sin(angle) * flankRadius
  };
}

/** Desvio tangencial quando um inimigo fica travado contra árvore, pedra ou muro. */
export function computeObstacleAvoidance(dirX, dirY, avoidSide = 1, angleRad = COMBAT_FEEL_CONFIG.ai.avoidAngleRad) {
  const len = Math.hypot(dirX, dirY);
  if (len < 1e-4) return { x: 0, y: 0 };
  const nx = dirX / len;
  const ny = dirY / len;
  const signed = avoidSide >= 0 ? angleRad : -angleRad;
  const cos = Math.cos(signed);
  const sin = Math.sin(signed);
  return {
    x: nx * cos - ny * sin,
    y: nx * sin + ny * cos
  };
}

/** Duração legível do telegrafo de ataque (ms) conforme o perfil do inimigo. */
export function telegraphDurationFor(definition = {}, isElite = false) {
  const t = COMBAT_FEEL_CONFIG.telegraph;
  if (definition.ranged) return t.rangedMs;
  if (definition.paralyze) return t.paralyzeMs;
  if (isElite) return t.eliteMs;
  if ((definition.damage ?? 10) >= 24 || (definition.attackCooldown ?? 1000) >= 1350) return t.heavyMs;
  return t.normalMs;
}

/** Verifica se um inimigo comum foi puxado longe demais do ponto de origem e deve recuar (leash). */
export function shouldLeash(enemy, distanceToPlayer, homeDistance) {
  if (!enemy || enemy.isRaider || enemy.isQuestEnemy || enemy.isCaveEnemy || enemy.isInvader || enemy.isMineGuard || enemy.isBoss) {
    return false;
  }
  const perception = enemy.perception ?? enemy.definition?.perception ?? 220;
  const maxHome = Math.max(COMBAT_FEEL_CONFIG.ai.leashMinDistance, perception * COMBAT_FEEL_CONFIG.ai.leashPerceptionMultiplier);
  return homeDistance > maxHome && distanceToPlayer > perception * COMBAT_FEEL_CONFIG.ai.leashPlayerEscapeMultiplier;
}

const FIRE_KINDS = new Set([
  'imp', 'demon', 'salamander', 'lavaHound', 'magmaSlime', 'fireElemental',
  'emberKnight', 'emberKnightBoss', 'phoenix', 'dragon', 'cinderGiant', 'lavaWorm', 'boss', 'titan'
]);
const FROST_KINDS = new Set([
  'frostWolf', 'yeti', 'iceElemental', 'snowOwl', 'mammoth', 'frostGiant'
]);
const POISON_KINDS = new Set([
  'slime', 'frog', 'snake', 'cobra', 'spider', 'scorpion', 'hydra', 'witch', 'scarab'
]);
const VOID_KINDS = new Set([
  'ghost', 'zombie', 'skeleton', 'mummy', 'ashWraith', 'voidStalker',
  'soulReaper', 'abyssHound', 'abyssLord', 'obsidianKnight', 'ghostCaptain', 'hellWarden', 'boneWyrm'
]);
const LIGHTNING_KINDS = new Set(['djinn', 'griffin', 'waterSpirit']);
const HOLY_KINDS = new Set(['golem', 'gargoyle', 'sandGolem']);

/** Infere o elemento de VFX/SFX para um golpe ou abate conforme encantamento, espécie ou bioma. */
export function inferElementForCombat({ enchant = null, enemyKind = null, enemyDef = null, jewelPoison = 0, region = null } = {}) {
  if (enchant === 'fire') return 'fire';
  if (enchant === 'ice') return 'frost';
  if (enchant === 'vampire') return 'void';
  if (jewelPoison > 0) return 'poison';
  if (enemyKind) {
    if (FIRE_KINDS.has(enemyKind) || enemyDef?.projectile?.fire) return 'fire';
    if (FROST_KINDS.has(enemyKind)) return 'frost';
    if (POISON_KINDS.has(enemyKind) || enemyDef?.paralyze) return 'poison';
    if (VOID_KINDS.has(enemyKind)) return 'void';
    if (LIGHTNING_KINDS.has(enemyKind)) return 'lightning';
    if (HOLY_KINDS.has(enemyKind)) return 'holy';
  }
  if (region === 'brasa') return 'fire';
  if (region === 'gelo') return 'frost';
  if (region === 'cristal') return 'lightning';
  if (region === 'brejo') return 'poison';
  if (region === 'brumas') return 'void';
  return 'steel';
}

const SURFACE_DUST_TINTS = Object.freeze({
  grass: 0x9aa46c,
  stone: 0xb6b2a6,
  sand: 0xe0c17a,
  snow: 0xdff2ff,
  water: 0x8cc9d9
});

/** Mapeia bioma/terreno (todos os 11 biomas) para superfície de áudio e cor de poeira de passo. */
export function footstepSurfaceFor({ region = 'vale', underground = false, onRoad = false, slowMud = false } = {}) {
  let surface = 'grass';
  if (underground || onRoad || region === 'canion' || region === 'brasa') surface = 'stone';
  else if (slowMud || region === 'brejo') surface = 'water';
  else if (region === 'areia') surface = 'sand';
  else if (region === 'gelo') surface = 'snow';
  const dustTint = region === 'outono' && surface === 'grass'
    ? 0xc88a4b
    : region === 'cristal' && surface === 'grass'
      ? 0x8adcf0
      : region === 'brasa'
        ? 0x8a6054
        : region === 'canion'
          ? 0xc87a58
          : (SURFACE_DUST_TINTS[surface] ?? 0xcbb89a);
  return { surface, dustTint };
}

/**
 * Empurrão direcional sutil de câmera no impacto (sem conflitar com shake ou rotação).
 * Se `scene.cameraRig?.punch` existir, delega para ele; caso contrário usa `followOffset`.
 */
export function cameraPunch(scene, angle, pixels = COMBAT_FEEL_CONFIG.cameraPunch.normalPx, durationMs = COMBAT_FEEL_CONFIG.cameraPunch.durationMs) {
  if (!scene || !Number.isFinite(angle) || pixels <= 0) return;
  if (typeof scene.cameraRig?.punch === 'function') {
    scene.cameraRig.punch(angle, pixels, durationMs);
    return;
  }
  const cam = scene.cameras?.main;
  if (!cam || !scene.tweens || !cam.followOffset) return;
  scene.__combatPunchTween?.stop?.();
  // Compensa a rotação da câmera para o soco acompanhar a direção do golpe na tela.
  const rot = cam.rotation || 0;
  const cos = Math.cos(rot);
  const sin = Math.sin(rot);
  const wx = Math.cos(angle) * pixels;
  const wy = Math.sin(angle) * pixels;
  const ox = wx * cos - wy * sin;
  const oy = wx * sin + wy * cos;
  const state = { t: 0 };
  cam.setFollowOffset(ox, oy);
  scene.__combatPunchTween = scene.tweens.add({
    targets: state,
    t: 1,
    duration: durationMs,
    ease: 'Quad.easeOut',
    onUpdate: () => {
      if (!cam.followOffset) return;
      const k = 1 - state.t;
      cam.setFollowOffset(ox * k, oy * k);
    },
    onComplete: () => {
      cam.setFollowOffset(0, 0);
      scene.__combatPunchTween = null;
    }
  });
}

/**
 * Micro-hitstop seguro com intervalo mínimo para evitar travamentos em acertos múltiplos em área.
 */
export function microHitstop(scene, ms = COMBAT_FEEL_CONFIG.hitstop.normalMs) {
  if (!scene || typeof scene.hitstop !== 'function' || ms <= 0) return false;
  const now = scene.time?.now ?? 0;
  const last = scene.__lastMicroHitstopAt ?? -Infinity;
  if (now - last < COMBAT_FEEL_CONFIG.hitstop.minGapMs) return false;
  scene.__lastMicroHitstopAt = now;
  scene.hitstop(ms);
  return true;
}

/**
 * Recuo elástico curto (squash & stretch) no impacto preservando a escala exata original do pixel art.
 */
export function impactRecoil(scene, sprite, {
  scaleX = COMBAT_FEEL_CONFIG.recoil.hitScaleX,
  scaleY = COMBAT_FEEL_CONFIG.recoil.hitScaleY,
  durationMs = COMBAT_FEEL_CONFIG.recoil.durationMs
} = {}) {
  if (!scene?.tweens || !sprite || !sprite.active) return;
  if (sprite.__baseScaleX === undefined) sprite.__baseScaleX = sprite.scaleX || 1;
  if (sprite.__baseScaleY === undefined) sprite.__baseScaleY = sprite.scaleY || 1;
  sprite.__recoilTween?.stop?.();
  const bx = sprite.__baseScaleX;
  const by = sprite.__baseScaleY;
  sprite.setScale(bx * scaleX, by * scaleY);
  sprite.__recoilTween = scene.tweens.add({
    targets: sprite,
    scaleX: bx,
    scaleY: by,
    duration: durationMs,
    ease: 'Back.easeOut',
    onComplete: () => {
      if (sprite.active) sprite.setScale(bx, by);
      sprite.__recoilTween = null;
    }
  });
}
