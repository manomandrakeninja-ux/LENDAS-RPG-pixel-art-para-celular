import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COMBAT_FEEL_CONFIG,
  InputBuffer,
  computeFlankOffset,
  computeObstacleAvoidance,
  computeSeparation,
  footstepSurfaceFor,
  inferElementForCombat,
  rotateScreenVector,
  shouldLeash,
  telegraphDurationFor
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
