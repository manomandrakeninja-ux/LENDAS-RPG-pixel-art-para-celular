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

/**
 * Amortecimento exponencial independente de taxa de quadros (30/60/120+ FPS idênticos).
 * `tauMs` é a constante de tempo (quanto menor, mais ágil a resposta).
 */
export function expDamp(current, target, tauMs, deltaMs) {
  if (!Number.isFinite(deltaMs) || deltaMs <= 0) return current;
  if (!Number.isFinite(tauMs) || tauMs <= 0) return target;
  const alpha = 1 - Math.exp(-deltaMs / tauMs);
  return current + (target - current) * alpha;
}

/**
 * Interpolação exponencial de velocidade 2D: aceleração ágil (~50 ms) e parada firme (~60 ms)
 * sem sensação de "patinar no gelo".
 */
export function dampVelocity(curX, curY, targetX, targetY, deltaMs, accelMs = 50, decelMs = 60, out = { x: 0, y: 0 }) {
  const targetMoving = targetX * targetX + targetY * targetY > 1e-3;
  const tau = targetMoving ? accelMs : decelMs;
  let vx = expDamp(curX, targetX, tau, deltaMs);
  let vy = expDamp(curY, targetY, tau, deltaMs);
  if (!targetMoving && vx * vx + vy * vy < 4) {
    vx = 0;
    vy = 0;
  }
  out.x = vx;
  out.y = vy;
  return out;
}

/**
 * Escolha de direção cardinal com histerese para evitar tremulação em diagonais de ~45° no joystick.
 */
export function chooseDirectionWithHysteresis(screenX, screenY, currentDir = 'down', margin = 0.14) {
  const ax = Math.abs(screenX);
  const ay = Math.abs(screenY);
  if (ax < 1e-4 && ay < 1e-4) return currentDir;
  const horiz = screenX < 0 ? 'left' : 'right';
  const vert = screenY < 0 ? 'up' : 'down';
  const isCurrentlyHoriz = currentDir === 'left' || currentDir === 'right';
  if (isCurrentlyHoriz) {
    if (ay > ax + margin) return vert;
    return horiz;
  }
  if (ax > ay + margin) return horiz;
  return vert;
}

/**
 * Histerese de inversão horizontal (`flipX`) para monstros: evita trocar esquerda/direita
 * quadro a quadro quando o alvo está quase alinhado verticalmente.
 */
export function resolveFlipXWithHysteresis(vx, currentFlipX = false, threshold = 14) {
  if (!Number.isFinite(vx)) return currentFlipX;
  if (vx <= -threshold) return true;
  if (vx >= threshold) return false;
  return currentFlipX;
}

/** Escala de velocidade da animação de caminhada proporcional à velocidade real do corpo. */
export function walkTimeScale(speedRatio, minScale = 0.55, maxScale = 1.28) {
  if (!Number.isFinite(speedRatio) || speedRatio <= 0.02) return 1;
  const scaled = 0.52 + speedRatio * 0.68;
  return Math.max(minScale, Math.min(maxScale, scaled));
}

const SLIME_ARCHETYPES = new Set(['slime', 'magmaSlime', 'iceElemental']);
const FLIER_ARCHETYPES = new Set([
  'bat', 'ghost', 'dragon', 'griffin', 'phoenix', 'snowOwl', 'djinn',
  'ashWraith', 'voidStalker', 'soulReaper', 'waterSpirit', 'ghostCaptain',
  'abyssLord', 'fireElemental'
]);
const QUADRUPED_ARCHETYPES = new Set([
  'wolf', 'frostWolf', 'boar', 'bear', 'werewolf', 'wolfBoss',
  'lavaHound', 'abyssHound', 'mammoth', 'rat', 'crab', 'spider',
  'scarab', 'scorpion', 'frog', 'snake', 'cobra', 'salamander',
  'sandworm', 'lavaWorm', 'boneWyrm', 'hydra'
]);
const HEAVY_ARCHETYPES = new Set([
  'boss', 'titan', 'golem', 'sandGolem', 'treant', 'yeti', 'frostGiant',
  'cinderGiant', 'orc', 'orcChief', 'obsidianKnight', 'hellWarden',
  'gargoyle', 'emberKnight', 'emberKnightBoss'
]);

/** Classifica cada monstro/chefe num arquétipo de movimento secundário fluido. */
export function monsterArchetypeFor(kind, definition = {}) {
  if (SLIME_ARCHETYPES.has(kind)) return 'slime';
  if (FLIER_ARCHETYPES.has(kind) || definition?.ignoresObstacles) return 'flier';
  if (QUADRUPED_ARCHETYPES.has(kind)) return 'quadruped';
  if (HEAVY_ARCHETYPES.has(kind) || definition?.boss) return 'heavy';
  return 'biped';
}

const clampMotion = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

/**
 * Calcula animação secundária orgânica (respiração, salto elástico, voo, inclinação na corrida,
 * antecipação no telegrafo e avanço no golpe) sempre centrada em (1, 1, 0, 0, 0) sem drift.
 */
export function computeActorMotion({
  archetype = 'biped',
  phase = 0,
  speedRatio = 0,
  moveDirX = 0,
  faceSign = 1,
  timeMs = 0,
  windupProgress = -1,
  attackProgress = -1,
  dodging = false,
  dodgeLandRatio = 0
} = {}) {
  const r = clampMotion(Number.isFinite(speedRatio) ? speedRatio : 0, 0, 1.4);
  const mx = clampMotion(Number.isFinite(moveDirX) ? moveDirX : 0, -1, 1);
  const fSign = faceSign < 0 ? -1 : 1;
  let scaleX = 1;
  let scaleY = 1;
  let tiltRad = 0;
  let offsetX = 0;
  let offsetY = 0;

  // 1. Movimento base (parado / andando / voando / saltando) por arquétipo.
  // Pés plantados no chão para herói, bípedes, pesados e quadrúpedes (ZERO pulo ao andar);
  // salto elástico vertical apenas em slimes e flutuação suave apenas em voadores.
  if (archetype === 'hero') {
    if (dodging) {
      scaleX = 1.11;
      scaleY = 0.91;
      tiltRad = clampMotion(mx * 0.075, -0.08, 0.08);
    } else if (r > 0.08) {
      // Caminhada plantada e fluida: apenas leve inclinação na direção da corrida (sem pulo vertical).
      tiltRad = clampMotion(mx * Math.min(1, r) * 0.034, -0.038, 0.038);
    } else {
      const breath = Math.sin(timeMs / 580);
      scaleY = 1 + breath * 0.014;
      scaleX = 1 - breath * 0.008;
    }
    if (dodgeLandRatio > 0) {
      const land = clampMotion(dodgeLandRatio, 0, 1);
      scaleX *= 1 + land * 0.05;
      scaleY *= 1 - land * 0.045;
    }
  } else if (archetype === 'slime') {
    if (r > 0.08) {
      const hop = Math.max(0, Math.sin(phase));
      const plant = Math.max(0, -Math.sin(phase));
      offsetY = -hop * 6.2 * Math.min(1.15, r);
      scaleY = 1 + hop * 0.14 * Math.min(1, r) - plant * 0.12 * Math.min(1, r);
      scaleX = 1 - hop * 0.1 * Math.min(1, r) + plant * 0.13 * Math.min(1, r);
      tiltRad = clampMotion(mx * 0.06, -0.07, 0.07);
    } else {
      const jelly = Math.sin(timeMs / 360 + phase);
      scaleX = 1 + jelly * 0.055;
      scaleY = 1 - jelly * 0.055;
    }
  } else if (archetype === 'flier') {
    const hover = Math.sin(timeMs / 290 + phase);
    const wing = Math.sin(timeMs / 170 + phase);
    offsetY = -4.2 + hover * 3.1;
    scaleY = 1 + wing * 0.036;
    scaleX = 1 - wing * 0.022;
    tiltRad = clampMotion(mx * (0.06 + r * 0.055), -0.12, 0.12);
  } else if (archetype === 'quadruped') {
    if (r > 0.08) {
      // Galope/corrida rente ao chão: estiramento horizontal suave sem quicar no ar.
      const stride = Math.sin(phase);
      scaleX = 1 + Math.abs(stride) * 0.04 * Math.min(1, r);
      scaleY = 1 - Math.abs(stride) * 0.024 * Math.min(1, r);
      tiltRad = clampMotion(mx * 0.038 + stride * 0.02 * Math.min(1, r), -0.055, 0.055);
    } else {
      const breath = Math.sin(timeMs / 500 + phase);
      scaleY = 1 + breath * 0.018;
      scaleX = 1 - breath * 0.012;
    }
  } else if (archetype === 'heavy') {
    if (r > 0.08) {
      // Marcha pesada com balanço lateral sutil e pés firmes no chão.
      const stride = Math.sin(phase);
      tiltRad = clampMotion(stride * 0.032 * Math.min(1, r) + mx * 0.02, -0.05, 0.05);
    } else {
      const breath = Math.sin(timeMs / 680 + phase);
      scaleY = 1 + breath * 0.022;
      scaleX = 1 - breath * 0.014;
    }
  } else {
    // 'biped': caminhada humana firme no solo com inclinação natural na direção do passo.
    if (r > 0.08) {
      tiltRad = clampMotion(mx * Math.min(1, r) * 0.036, -0.042, 0.042);
    } else {
      const breath = Math.sin(timeMs / 540 + phase);
      scaleY = 1 + breath * 0.016;
      scaleX = 1 - breath * 0.01;
    }
  }

  // 2. Antecipação durante telegrafo de ataque (encolhe e puxa para trás antes de bater).
  if (windupProgress >= 0 && windupProgress <= 1) {
    const p = clampMotion(windupProgress, 0, 1);
    const coil = p * p;
    scaleX *= 1 + coil * 0.11;
    scaleY *= 1 - coil * 0.1;
    tiltRad += -fSign * coil * 0.085;
    offsetX += -fSign * coil * 2.4;
    if (p > 0.72) {
      offsetX += Math.sin(timeMs * 0.09) * 1.1;
    }
  }

  // 3. Avanço explosivo no golpe e retorno elástico suave.
  if (attackProgress >= 0 && attackProgress <= 1) {
    const p = clampMotion(attackProgress, 0, 1);
    if (p < 0.32) {
      const t = p / 0.32;
      scaleX *= 1 + t * 0.14;
      scaleY *= 1 - t * 0.1;
      tiltRad += fSign * t * 0.095;
      offsetX += fSign * t * (archetype === 'hero' ? 2.6 : 4.2);
    } else {
      const settle = 1 - (p - 0.32) / 0.68;
      const ease = settle * settle;
      scaleX *= 1 + ease * 0.14;
      scaleY *= 1 - ease * 0.1;
      tiltRad += fSign * ease * 0.095;
      offsetX += fSign * ease * (archetype === 'hero' ? 2.6 : 4.2);
    }
  }

  return { scaleX, scaleY, tiltRad, offsetX, offsetY };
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

const FIRE_WEAPON_RE = /(titan|lava|flame|ember|fire|brasa|dragon|inferno|magma|sol)/i;
const FROST_WEAPON_RE = /(frost|ice|gelo|snow|glac|neve|inverno)/i;
const ARCANE_WEAPON_RE = /(crystal|cristal|arcane|arcano|rune|runic|portal|lightning|storm|divin|cosmic|etern|griffin|ouro|gold)/i;
const VOID_WEAPON_RE = /(void|abyss|abismo|shadow|sombra|reaper|vampir|malcor|obsidian|necro|maldit|espectr)/i;
const POISON_WEAPON_RE = /(poison|venen|hydra|hidra|fang|cobra|brejo|toxic)/i;

/** Infere o elemento da aura visual da arma equipada (encantamento tem prioridade sobre a espécie/tier). */
export function inferWeaponAuraElement({ weaponId = null, weaponKey = null, enchant = null } = {}) {
  if (enchant === 'fire') return 'fire';
  if (enchant === 'ice') return 'frost';
  if (enchant === 'vampire') return 'void';
  const id = `${weaponId ?? ''} ${weaponKey ?? ''}`;
  if (!id.trim()) return null;
  if (FIRE_WEAPON_RE.test(id)) return 'fire';
  if (FROST_WEAPON_RE.test(id)) return 'frost';
  if (VOID_WEAPON_RE.test(id)) return 'void';
  if (POISON_WEAPON_RE.test(id)) return 'poison';
  if (ARCANE_WEAPON_RE.test(id)) return 'arcane';
  return null;
}

/** Resolve qual escudo visual renderizar na mão esquerda do herói (peça vestida ou escudo da Forja). */
export function shieldLookFor({ lootId = null, forgeShield = null } = {}) {
  if (lootId) return { key: `loot-${lootId}`, iconId: lootId, isForge: false };
  if (forgeShield) return { key: `forge-${forgeShield}`, iconId: forgeShield === 'shield' ? 'ferro-shield' : forgeShield, isForge: true };
  return null;
}

/**
 * Âncora do escudo na mão esquerda do herói (folha 56×64) em todas as 4 direções,
 * incluindo pose erguida para bloqueio e Aparar (Parry).
 */
export function shieldAnchorFor(dir = 'down', { blocking = false, parried = false } = {}) {
  const boost = parried ? 1.18 : blocking ? 1.1 : 1;
  switch (dir) {
    case 'left':
      return blocking
        ? { point: [19, 39], front: true, scaleX: 0.56 * boost, scaleY: 0.6 * boost, rotation: -0.18 }
        : { point: [24, 42], front: true, scaleX: 0.52, scaleY: 0.58, rotation: -0.05 };
    case 'right':
      return blocking
        ? { point: [38, 39], front: true, scaleX: 0.56 * boost, scaleY: 0.6 * boost, rotation: 0.18 }
        : { point: [34, 42], front: false, scaleX: 0.5, scaleY: 0.56, rotation: 0.05 };
    case 'up':
      return blocking
        ? { point: [14, 39], front: false, scaleX: 0.56 * boost, scaleY: 0.6 * boost, rotation: -0.14 }
        : { point: [17, 42], front: false, scaleX: 0.54, scaleY: 0.58, rotation: 0 };
    case 'down':
    default:
      return blocking
        ? { point: [34, 39], front: true, scaleX: 0.6 * boost, scaleY: 0.62 * boost, rotation: -0.12 }
        : { point: [39, 42], front: true, scaleX: 0.56, scaleY: 0.58, rotation: 0.04 };
  }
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
 * Quando o sprite usa composição fluida (`sprite.__fluidManaged`), escreve em `__recoilScaleX/__recoilScaleY`
 * para nunca competir com respiração, caminhada ou escala 2.5D do CameraRig.
 */
export function impactRecoil(scene, sprite, {
  scaleX = COMBAT_FEEL_CONFIG.recoil.hitScaleX,
  scaleY = COMBAT_FEEL_CONFIG.recoil.hitScaleY,
  durationMs = COMBAT_FEEL_CONFIG.recoil.durationMs
} = {}) {
  if (!scene?.tweens || !sprite || !sprite.active) return;
  sprite.__recoilTween?.stop?.();
  if (sprite.__fluidManaged) {
    const state = { sx: scaleX, sy: scaleY };
    sprite.__recoilScaleX = scaleX;
    sprite.__recoilScaleY = scaleY;
    sprite.__recoilTween = scene.tweens.add({
      targets: state,
      sx: 1,
      sy: 1,
      duration: durationMs,
      ease: 'Back.easeOut',
      onUpdate: () => {
        if (!sprite.active) return;
        sprite.__recoilScaleX = state.sx;
        sprite.__recoilScaleY = state.sy;
      },
      onComplete: () => {
        if (sprite.active) {
          sprite.__recoilScaleX = 1;
          sprite.__recoilScaleY = 1;
        }
        sprite.__recoilTween = null;
      }
    });
    return;
  }
  if (sprite.__baseScaleX === undefined) sprite.__baseScaleX = sprite.scaleX || 1;
  if (sprite.__baseScaleY === undefined) sprite.__baseScaleY = sprite.scaleY || 1;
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
