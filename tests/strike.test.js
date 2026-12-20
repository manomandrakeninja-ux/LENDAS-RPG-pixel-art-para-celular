import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveStrike } from '../src/game/strike.js';

test('contra-ataque e combo quebram a defesa de elite, sem executar chefes', () => {
  const unit = { health:15,maxHealth:100,state:'chase' };
  const elite = { ...unit, isElite:true };
  assert.equal(resolveStrike(elite,10).damage,7);
  assert.equal(resolveStrike(elite,10,{finisher:true}).damage,10);
  assert.equal(resolveStrike(elite,8,{counter:true}).damage,14);
  assert.equal(resolveStrike(unit,1,{counter:true}).damage,15);
  assert.equal(resolveStrike({...unit, isBoss:true},1,{counter:true}).damage,2);
  assert.equal(resolveStrike({...unit, definition:{boss:true}},1,{finisher:true}).damage,1);
});

test('choque térmico funciona nos dois sentidos e só com efeitos opostos', () => {
  assert.equal(resolveStrike({burn:{}},20,{element:'ice'}).damage,30);
  assert.equal(resolveStrike({slow:{}},20,{element:'fire'}).damage,30);
  assert.equal(resolveStrike({burn:{}},20,{element:'fire'}).damage,20);
});
