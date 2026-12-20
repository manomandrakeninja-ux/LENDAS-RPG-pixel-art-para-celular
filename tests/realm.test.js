import test from 'node:test';
import assert from 'node:assert/strict';
import { CLUES, collectTribute, councilAction, progressInvestigation, realmBonuses, realmState, settlement } from '../src/game/realm.js';
import { BLOCKING, terrainAt, regionAt } from '../src/data/worldRegions.js';

test('classes, especialização e bônus da aldeia não se acumulam ao trocar', () => {
  const r = realmState({path:'warden',step:4,ending:'aid'});
  assert.deepEqual(realmBonuses(r,9),{defense:2,maxHealth:12});
  assert.deepEqual(realmBonuses(r,10),{defense:2,maxHealth:30});
  assert.deepEqual(realmBonuses({...r,path:'blade'},10),{attack:3,critChance:.08,maxHealth:12});
  assert.deepEqual(realmBonuses(realmState({path:'invalid',ending:'aid'}),15),{});
});

test('a investigação passa por quatro lugares do Vale e a decisão é persistente', () => {
  const scene = { realm:realmState(), camp:{}, player:{recalculateEquipment(){}}, campaign:{ui:{toast(){}}},
    setWaypoint(p){this.waypoint=p;}, save(){} };
  councilAction(scene,'market');
  assert.equal(scene.realm.ending,'');
  councilAction(scene,'track');
  for (const p of CLUES) {
    assert.equal(regionAt(p.x,p.y),'vale');
    assert.ok(!BLOCKING.has(terrainAt(p.x,p.y)));
    assert.equal(scene.waypoint.x,p.x);
    Object.assign(scene.player,p);
    progressInvestigation(scene);
    scene.realm = realmState(JSON.parse(JSON.stringify(scene.realm)));
  }
  assert.equal(scene.waypoint,null);
  councilAction(scene,'market');
  councilAction(scene,'aid');
  assert.equal(scene.realm.ending,'market');
});

test('seis etapas, moradores e renda paga somente uma vez por dia', () => {
  const levels = {campfire:10,house:10,market:10,tower:10,forge:10,farm:10,wall:10};
  const realm = realmState();
  const max = settlement(levels,realm);
  assert.equal(max.stage,5);
  assert.equal(max.residents.length,12);
  assert.equal(settlement({campfire:1},realm).stage,0);
  let total = 0;
  const scene = {realm,camp:{levels},economy:{addCoins(c){total+=c;}}};
  collectTribute(scene,2);
  collectTribute(scene,2);
  assert.equal(total,max.coins);
  collectTribute(scene,3);
  assert.equal(total,max.coins*2);
});
