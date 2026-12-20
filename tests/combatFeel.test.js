import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeOctagonVertices,
  computeTowerLayout,
  computeWallLayout
} from '../src/game/CampLayout.js';
import {
  AUXILIARY_ORDER,
  auxiliaryProduction,
  auxiliaryStockTypes
} from '../src/data/auxiliaryBuildings.js';
import { clearBakedMonsterCache, drawBakedFrame } from '../src/art/bakedMonsters.js';
import { BAKED_MONSTERS } from '../src/art/monsterSprites.js';
import {
  COMBAT_FEEL_CONFIG,
  InputBuffer,
  chooseDirectionWithHysteresis,
  computeActorMotion,
  computeFlankOffset,
  computeObstacleAvoidance,
  computeSeparation,
  dampVelocity,
  expDamp,
  footstepSurfaceFor,
  inferElementForCombat,
  inferWeaponAuraElement,
  monsterArchetypeFor,
  resolveFlipXWithHysteresis,
  rotateScreenVector,
  shieldAnchorFor,
  shieldLookFor,
  shouldLeash,
  telegraphDurationFor,
  walkTimeScale
} from '../src/game/CombatFeel.js';
import { SHIELD_BLOCK, ShieldBlocker, blockedDamage } from '../src/game/ShieldBlock.js';
import { touchButtonReadiness } from '../src/game/TouchControls.js';

test('InputBuffer guarda comandos por uma janela curta e consome exatamente uma vez', () => {
  const buf = new InputBuffer(160);
  buf.queue('attack', 1000);
  assert.equal(buf.has('attack', 1100), true);
  assert.equal(buf.consume('attack', 1120), true);
  assert.equal(buf.consume('attack', 1125), false);

  buf.queue('dodge', 2000);
  assert.equal(buf.has('dodge', 2161), false, 'expira fora da janela');
  assert.equal(buf.consume('dodge', 2161), false);

  buf.queue('attack', 3000);
  buf.queue('special', 3000);
  buf.clear('attack');
  assert.equal(buf.has('attack', 3050), false);
  assert.equal(buf.has('special', 3050), true);
});

test('rotateScreenVector converte movimento da tela para o mundo em qualquer ângulo de câmera', () => {
  const zero = rotateScreenVector(0, -1, 0);
  assert.deepEqual(zero, { x: 0, y: -1 });

  // Rotação 90°: cima na tela (0, -1) vira oeste (-1, 0) no mundo.
  const q = rotateScreenVector(0, -1, Math.PI / 2);
  assert.ok(Math.abs(q.x - (-1)) < 1e-6 && Math.abs(q.y) < 1e-6);

  // Rotação 180°: inverte ambos os eixos.
  const half = rotateScreenVector(1, 0, Math.PI);
  assert.ok(Math.abs(half.x - (-1)) < 1e-6 && Math.abs(half.y) < 1e-6);

  // Rotação 45° preserva comprimento unitário.
  const diag = rotateScreenVector(1, 0, Math.PI / 4);
  assert.ok(Math.abs(Math.hypot(diag.x, diag.y) - 1) < 1e-6);
});

test('IA: separação anti-aglomeração, flanqueamento, desvio de obstáculo e leash', () => {
  const self = { x: 100, y: 100, phase: 0.5 };
  const close = { x: 110, y: 100, active: true, dead: false };
  const far = { x: 300, y: 100, active: true, dead: false };
  const sep = computeSeparation(self, [self, close, far], 34, 0.65);
  assert.ok(sep.x < 0, 'empurra para longe do aliado à direita');
  assert.equal(Math.abs(sep.y) < 1e-6, true);

  // Sobrepostos no mesmo pixel ainda se separam sem NaN.
  const stacked = computeSeparation(self, [self, { x: 100, y: 100, active: true, dead: false }]);
  assert.ok(Number.isFinite(stacked.x) && Math.hypot(stacked.x, stacked.y) > 0);

  // Flanco: líder (slot 0) vai direto; seguidores abrem em lados opostos.
  assert.deepEqual(computeFlankOffset(0, 3, 0), { x: 0, y: 0 });
  const flankA = computeFlankOffset(1, 3, 0);
  const flankB = computeFlankOffset(2, 3, 0);
  assert.ok(flankA.y * flankB.y < 0, 'flancos 1 e 2 ficam em lados opostos');

  // Desvio de obstáculo mantém vetor unitário e vira para o lado indicado.
  const avoidL = computeObstacleAvoidance(1, 0, 1);
  const avoidR = computeObstacleAvoidance(1, 0, -1);
  assert.ok(Math.abs(Math.hypot(avoidL.x, avoidL.y) - 1) < 1e-6);
  assert.ok(avoidL.y > 0 && avoidR.y < 0);

  // Leash só vale para monstros comuns fora do território.
  assert.equal(shouldLeash({ definition: { perception: 200 } }, 300, 620), true);
  assert.equal(shouldLeash({ definition: { perception: 200 } }, 60, 620), false);
  assert.equal(shouldLeash({ isRaider: true, definition: { perception: 200 } }, 300, 900), false);
  assert.equal(shouldLeash({ isBoss: true, definition: { perception: 200 } }, 300, 900), false);
  assert.equal(shouldLeash({ isQuestEnemy: true, definition: { perception: 200 } }, 300, 900), false);
});

test('telegraphDurationFor diferencia inimigos comuns, pesados, elites, paralisantes e à distância', () => {
  assert.equal(telegraphDurationFor({ damage: 10, attackCooldown: 900 }, false), COMBAT_FEEL_CONFIG.telegraph.normalMs);
  assert.equal(telegraphDurationFor({ damage: 30, attackCooldown: 1200 }, false), COMBAT_FEEL_CONFIG.telegraph.heavyMs);
  assert.equal(telegraphDurationFor({ damage: 12, attackCooldown: 900 }, true), COMBAT_FEEL_CONFIG.telegraph.eliteMs);
  assert.equal(telegraphDurationFor({ paralyze: { durationMs: 1200 } }, false), COMBAT_FEEL_CONFIG.telegraph.paralyzeMs);
  assert.equal(telegraphDurationFor({ ranged: { range: 200 } }, false), COMBAT_FEEL_CONFIG.telegraph.rangedMs);
});

test('ShieldBlocker: bloqueia até 2 atacantes por janela e ativa Aparar (Parry) com bônus direcional', () => {
  const blocker = new ShieldBlocker();
  assert.equal(blocker.tryBlock('a', 1000), SHIELD_BLOCK.ratio);
  assert.equal(blocker.tryBlock('b', 1100), SHIELD_BLOCK.ratio);
  assert.equal(blocker.tryBlock('c', 1200), 0, 'terceiro atacante distinto estoura a janela');
  assert.equal(blocker.tryBlock('c', 2100), SHIELD_BLOCK.ratio, 'nova janela após 1 s');
  assert.equal(blockedDamage(100, 0.6), 40);

  // Janela de Aparar (Parry) logo após esquiva ou de frente com recarga pronta.
  const parryBlocker = new ShieldBlocker();
  parryBlocker.openParryWindow(5000, 300);
  const res = parryBlocker.evaluateBlock('wolf1', 5150, { facingDot: 0.9 });
  assert.equal(res.parried, true);
  assert.equal(res.ratio, SHIELD_BLOCK.parryRatio);

  // Durante recarga do Aparar, frente ainda recebe bônus direcional e costas penalidade.
  const frontBlock = parryBlocker.evaluateBlock('wolf2', 5250, { facingDot: 0.9, allowPassiveParry: true });
  assert.equal(frontBlock.parried, false);
  assert.ok(frontBlock.ratio > SHIELD_BLOCK.ratio);

  const backBlock = parryBlocker.evaluateBlock('wolf3', 6500, { facingDot: -0.9, allowPassiveParry: false });
  assert.equal(backBlock.parried, false);
  assert.ok(backBlock.ratio < SHIELD_BLOCK.ratio);
});

test('touchButtonReadiness informa pronto, em recarga ou sem vigor', () => {
  const ready = touchButtonReadiness({ cooldownMs: 0, maxCooldownMs: 850, stamina: 80, staminaCost: 22 });
  assert.equal(ready.ready, true);
  assert.equal(ready.cooling, false);
  assert.equal(ready.labelSuffix, '');

  const cooling = touchButtonReadiness({ cooldownMs: 425, maxCooldownMs: 850, stamina: 80, staminaCost: 22 });
  assert.equal(cooling.ready, false);
  assert.equal(cooling.cooling, true);
  assert.equal(cooling.progress, 0.5);
  assert.equal(cooling.labelSuffix, '0.4s');

  const low = touchButtonReadiness({ cooldownMs: 0, maxCooldownMs: 4800, stamina: 10, staminaCost: 35 });
  assert.equal(low.ready, false);
  assert.equal(low.lowStamina, true);
});

test('inferElementForCombat e footstepSurfaceFor cobrem encantamentos, espécies e todos os 11 biomas', () => {
  assert.equal(inferElementForCombat({ enchant: 'fire' }), 'fire');
  assert.equal(inferElementForCombat({ enchant: 'ice' }), 'frost');
  assert.equal(inferElementForCombat({ enchant: 'vampire' }), 'void');
  assert.equal(inferElementForCombat({ enemyKind: 'frostGiant' }), 'frost');
  assert.equal(inferElementForCombat({ enemyKind: 'slime' }), 'poison');
  assert.equal(inferElementForCombat({ enemyKind: 'griffin' }), 'lightning');
  assert.equal(inferElementForCombat({ enemyKind: 'golem' }), 'holy');
  assert.equal(inferElementForCombat({ region: 'cristal' }), 'lightning');
  assert.equal(inferElementForCombat({ region: 'brumas' }), 'void');

  assert.equal(footstepSurfaceFor({ region: 'vale', onRoad: false }).surface, 'grass');
  assert.equal(footstepSurfaceFor({ region: 'vale', onRoad: true }).surface, 'stone');
  assert.equal(footstepSurfaceFor({ region: 'gelo' }).surface, 'snow');
  assert.equal(footstepSurfaceFor({ region: 'areia' }).surface, 'sand');
  assert.equal(footstepSurfaceFor({ region: 'brejo' }).surface, 'water');
  assert.equal(footstepSurfaceFor({ region: 'canion' }).surface, 'stone');
  assert.equal(footstepSurfaceFor({ region: 'outono' }).dustTint, 0xc88a4b);
  assert.equal(footstepSurfaceFor({ region: 'cristal' }).dustTint, 0x8adcf0);
});

test('cinemática fluida: amortecimento independente de FPS, histerese de direção/flip e cadência sincronizada', () => {
  // 1 passo de 32 ms == 2 passos de 16 ms em expDamp (framerate-independent).
  const oneStep = expDamp(0, 100, 50, 32);
  const twoSteps = expDamp(expDamp(0, 100, 50, 16), 100, 50, 16);
  assert.ok(Math.abs(oneStep - twoSteps) < 1e-9, `expDamp drift: ${oneStep} vs ${twoSteps}`);

  // Acelera rápido em direção ao alvo e para limpo sem patinar indefinidamente.
  let vel = { x: 0, y: 0 };
  for (let i = 0; i < 12; i += 1) vel = dampVelocity(vel.x, vel.y, 130, 0, 16, 50, 60);
  assert.ok(vel.x > 120, 'atinge velocidade máxima rapidamente');
  for (let i = 0; i < 20; i += 1) vel = dampVelocity(vel.x, vel.y, 0, 0, 16, 50, 60);
  assert.deepEqual(vel, { x: 0, y: 0 }, 'para exatamente em zero');

  // Histerese evita troca de direção em diagonais apertadas (~45°).
  assert.equal(chooseDirectionWithHysteresis(0.7, 0.72, 'right', 0.14), 'right');
  assert.equal(chooseDirectionWithHysteresis(0.3, 0.9, 'right', 0.14), 'down');
  assert.equal(chooseDirectionWithHysteresis(-0.8, 0.2, 'right', 0.14), 'left');

  // Histerese de flip horizontal para monstros alinhados verticalmente.
  assert.equal(resolveFlipXWithHysteresis(5, true, 14), true);
  assert.equal(resolveFlipXWithHysteresis(-5, false, 14), false);
  assert.equal(resolveFlipXWithHysteresis(22, true, 14), false);
  assert.equal(resolveFlipXWithHysteresis(-22, false, 14), true);

  // Cadência de caminhada cresce monotonicamente dentro de [0.55, 1.28].
  const slow = walkTimeScale(0.25);
  const normal = walkTimeScale(0.9);
  const sprint = walkTimeScale(1.5);
  assert.ok(slow >= 0.55 && slow < normal && normal < sprint && sprint <= 1.28);
});

test('animação secundária por arquétipo: slime, voador, quadrúpede, pesado, herói e zero drift', () => {
  assert.equal(monsterArchetypeFor('slime'), 'slime');
  assert.equal(monsterArchetypeFor('bat'), 'flier');
  assert.equal(monsterArchetypeFor('wolf'), 'quadruped');
  assert.equal(monsterArchetypeFor('titan'), 'heavy');
  assert.equal(monsterArchetypeFor('goblin'), 'biped');

  // Slime salta para cima no pico da fase e estica verticalmente.
  const slimeHop = computeActorMotion({ archetype: 'slime', phase: Math.PI / 2, speedRatio: 1, moveDirX: 1 });
  assert.ok(slimeHop.offsetY < -4 && slimeHop.scaleY > 1.08 && slimeHop.scaleX < 0.95);

  // Voador flutua acima do chão e inclina para o lado do movimento.
  const flier = computeActorMotion({ archetype: 'flier', phase: 0, speedRatio: 1, moveDirX: 1, timeMs: 100 });
  assert.ok(flier.offsetY < -1 && flier.tiltRad > 0.04);

  // Telegrafo de ataque cria antecipação (encolhe Y, inclina para trás).
  const windup = computeActorMotion({ archetype: 'heavy', faceSign: 1, windupProgress: 0.9, timeMs: 0 });
  assert.ok(windup.scaleY < 0.95 && windup.tiltRad < -0.05 && windup.offsetX < 0);

  // Golpe ativo estica e avança para frente.
  const strike = computeActorMotion({ archetype: 'biped', faceSign: 1, attackProgress: 0.25, timeMs: 0 });
  assert.ok(strike.scaleX > 1.08 && strike.tiltRad > 0.05 && strike.offsetX > 2);

  // Herói e monstros bípedes/pesados/quadrúpedes andam com pés plantados no chão (ZERO pulo vertical).
  for (const arch of ['hero', 'biped', 'heavy', 'quadruped']) {
    const walk = computeActorMotion({ archetype: arch, phase: Math.PI / 2, speedRatio: 1, moveDirX: 1, timeMs: 300 });
    assert.equal(walk.offsetY, 0, `${arch} não deve pular verticalmente ao andar`);
  }

  // Herói em esquiva estica aerodinamicamente sem pular; parado volta centrado em 1 sem drift.
  const heroDash = computeActorMotion({ archetype: 'hero', dodging: true, moveDirX: 1 });
  assert.ok(heroDash.scaleX > 1.08 && heroDash.scaleY < 0.94 && heroDash.tiltRad > 0.04 && heroDash.offsetY === 0);
  const heroNeutral = computeActorMotion({ archetype: 'hero', speedRatio: 0, timeMs: 0 });
  assert.equal(heroNeutral.scaleX, 1);
  assert.equal(heroNeutral.scaleY, 1);
  assert.equal(heroNeutral.tiltRad, 0);
  assert.equal(heroNeutral.offsetX, 0);
  assert.equal(heroNeutral.offsetY, 0);
});

test('HeroAnimator: empunhadura usa WEAPON_SPRITE_SIZE (40) e caminhada sem pulo vertical', async () => {
  const fs = await import('node:fs');
  const src = fs.readFileSync(new URL('../src/game/HeroAnimator.js', import.meta.url), 'utf8');
  assert.ok(src.includes('WEAPON_SPRITE_SIZE'), 'HeroAnimator deve usar WEAPON_SPRITE_SIZE (40)');
  assert.equal(src.includes('const size = 32'), false, 'tamanho antigo 32 deslocava a espada da mão');
  assert.ok(src.includes('frames: [first, first + 1, first + 2, first + 3]'), 'ciclo de caminhada simétrico de 4 tempos');
});

test('Item #9: escudo visível na mão esquerda (4 direções + bloqueio/aparar) e aura elemental da arma', () => {
  assert.equal(shieldLookFor({}), null);
  assert.deepEqual(shieldLookFor({ forgeShield: 'shield' }), { key: 'forge-shield', iconId: 'ferro-shield', isForge: true });
  assert.deepEqual(shieldLookFor({ lootId: 'gelo-shield', forgeShield: 'shield' }), { key: 'loot-gelo-shield', iconId: 'gelo-shield', isForge: false });

  for (const dir of ['down', 'left', 'right', 'up']) {
    const idle = shieldAnchorFor(dir, { blocking: false });
    const block = shieldAnchorFor(dir, { blocking: true, parried: false });
    const parry = shieldAnchorFor(dir, { blocking: true, parried: true });
    assert.ok(Array.isArray(idle.point) && idle.point.length === 2, dir);
    assert.ok(block.scaleX > idle.scaleX && parry.scaleX > block.scaleX, `${dir} cresce ao bloquear/aparar`);
  }
  assert.equal(shieldAnchorFor('down').front, true);
  assert.equal(shieldAnchorFor('left').front, true);
  assert.equal(shieldAnchorFor('right').front, false);
  assert.equal(shieldAnchorFor('right', { blocking: true }).front, true);
  assert.equal(shieldAnchorFor('up').front, false);

  assert.equal(inferWeaponAuraElement({ enchant: 'fire', weaponId: 'ferro-weapon' }), 'fire');
  assert.equal(inferWeaponAuraElement({ enchant: 'ice' }), 'frost');
  assert.equal(inferWeaponAuraElement({ enchant: 'vampire' }), 'void');
  assert.equal(inferWeaponAuraElement({ weaponId: 'titanBlade' }), 'fire');
  assert.equal(inferWeaponAuraElement({ weaponId: 'frostSpear' }), 'frost');
  assert.equal(inferWeaponAuraElement({ weaponId: 'griffinTalon' }), 'arcane');
  assert.equal(inferWeaponAuraElement({ weaponId: 'hydraFang' }), 'poison');
  assert.equal(inferWeaponAuraElement({ weaponId: 'malcorSabre' }), 'void');
  assert.equal(inferWeaponAuraElement({ weaponId: 'forge-rusty' }), null);
});

test('Wave 7: computeWallLayout expõe octógono determinístico, portão sul dividido e estágios 0/1/4/8', () => {
  const cx = 2000;
  const cy = 2000;
  const lv0 = computeWallLayout({ centerX: cx, centerY: cy, level: 0, hp: 0 });
  assert.equal(lv0.level, 0);
  assert.equal(lv0.stage, 0);
  assert.equal(lv0.standing, false);
  assert.equal(lv0.broken, false);
  assert.equal(lv0.vertices.length, 8);
  assert.equal(lv0.segments.length, 9, '7 lados cheios + sul dividido em esquerda/direita');
  assert.equal(lv0.torches.length, 0);
  assert.equal(lv0.gate.halfWidth, 88);

  const lv1 = computeWallLayout({ centerX: cx, centerY: cy, level: 1, hp: NaN });
  assert.equal(lv1.stage, 1);
  assert.equal(lv1.standing, true);
  assert.equal(lv1.broken, false);
  assert.equal(lv1.hp, lv1.maxHp, 'hp NaN/null restaura para maxHp');
  assert.equal(lv1.hpRatio, 1);
  assert.equal(lv1.torches.length, 2);
  const southLeft = lv1.segments.find((s) => s.part === 'south-left');
  const southRight = lv1.segments.find((s) => s.part === 'south-right');
  assert.ok(southLeft && southRight, 'lado sul dividido ao redor do portão');
  assert.equal(Math.round(southRight.x1 - southLeft.x2), 176, 'vão do portão = 2 * 88 px');

  const broken = computeWallLayout({ centerX: cx, centerY: cy, level: 4, hp: 0 });
  assert.equal(broken.stage, 4);
  assert.equal(broken.standing, false);
  assert.equal(broken.broken, true);
  assert.equal(broken.hpRatio, 0);
  assert.equal(broken.hasSpikes, true);

  const lv8 = computeWallLayout({ centerX: cx, centerY: cy, level: 8, hp: 4000, doorOpenRatio: 0.75 });
  assert.equal(lv8.stage, 8);
  assert.equal(lv8.standing, true);
  assert.equal(lv8.hpRatio, 0.5);
  assert.equal(lv8.hasMoat, true);
  assert.equal(lv8.hasElectric, true);
  assert.equal(lv8.gate.hasDoors, true);
  assert.equal(lv8.gate.doorOpenRatio, 0.75);
  assert.equal(computeOctagonVertices(cx, cy, 400).length, 8);
});

test('Wave 7: computeTowerLayout retorna posições das 4 torres, estágios e canhão', () => {
  const lv0 = computeTowerLayout({ centerX: 1000, centerY: 1000, level: 0 });
  assert.equal(lv0.count, 0);
  assert.equal(lv0.stage, 0);
  assert.deepEqual(lv0.towers, []);
  assert.ok(Number.isFinite(lv0.signPos.x) && Number.isFinite(lv0.signPos.y));

  const lv1 = computeTowerLayout({ centerX: 1000, centerY: 1000, level: 1 });
  assert.equal(lv1.stage, 1);
  assert.equal(lv1.count, 4);
  assert.equal(lv1.towers.length, 4);
  assert.equal(lv1.hasCannon, false);
  assert.equal(lv1.archersPerTower, 1);

  const lv8 = computeTowerLayout({ centerX: 1000, centerY: 1000, level: 8 });
  assert.equal(lv8.stage, 8);
  assert.equal(lv8.count, 4);
  assert.ok(lv8.archersPerTower >= 2);

  const lv10 = computeTowerLayout({ centerX: 1000, centerY: 1000, level: 10 });
  assert.equal(lv10.stage, 8);
  assert.equal(lv10.hasCannon, true);
  assert.ok(lv10.towers.every((t) => t.hasCannon === true && t.archers === lv10.archersPerTower));
});

test('Wave 7: todas as 5 construções auxiliares produzem apenas seus tipos temáticos', () => {
  assert.deepEqual([...AUXILIARY_ORDER], ['sawmill', 'mine', 'apothecary', 'merchantStall', 'runeArch']);
  for (const key of AUXILIARY_ORDER) {
    const allowed = new Set(auxiliaryStockTypes(key));
    for (const level of [1, 4, 8, 10]) {
      const prod = auxiliaryProduction(key, level);
      const entries = Object.entries(prod);
      assert.ok(entries.length >= 1, `${key} nv ${level} produz algo`);
      for (const [type, amount] of entries) {
        assert.ok(allowed.has(type), `${key} nv ${level}: ${type} está em stockTypes`);
        assert.ok(amount > 0, `${key} nv ${level}: ${type} > 0`);
      }
    }
  }
});

test('Wave 7: cache LRU de bakedMonsters decodifica >10 monstros e limpa sem falhas', () => {
  const kinds = Object.keys(BAKED_MONSTERS).slice(0, 12);
  assert.ok(kinds.length >= 10);
  for (const kind of kinds) {
    const { size } = BAKED_MONSTERS[kind];
    const frame = drawBakedFrame(kind, size, 0);
    assert.equal(frame.width, size);
    assert.equal(frame.height, size);
  }
  clearBakedMonsterCache();
  const first = kinds[0];
  const afterClear = drawBakedFrame(first, BAKED_MONSTERS[first].size, 0);
  assert.equal(afterClear.width, BAKED_MONSTERS[first].size);
});
