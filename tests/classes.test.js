import test from 'node:test';
import assert from 'node:assert/strict';
import { ClassPowers, CLASS_POWERS } from '../src/game/ClassPowers.js';
import { ActiveSkills } from '../src/data/activeSkills.js';
import { PATHS, councilAction, realmState, realmBonuses } from '../src/game/realm.js';
import { frontierState, equipEffect } from '../src/game/Frontier.js';

function setup(path) {
  const player = { x:0,y:0,health:60,maxHealth:100,stamina:80,attack:20,defense:4,invulnerable:0,shoutCharge:0,
    recalculateEquipment(){}, heal(n){ this.health=Math.min(100,this.health+n); },
    addShoutCharge(n){ this.shoutCharge=Math.min(100,this.shoutCharge+n); } };
  const scene = { realm:realmState({path}), player, time:{now:1000},progression:{level:10},camp:{},save(){},arrows:[],
    activeSkills:{state:new ActiveSkills()}, ui:{showMessage(){}},audio:{playSpecial(){},playTone(){}},
    effects:{spawnSpecial(){},spawnElementalBurst(){},spawnDamage(){},spawnDirectionalHit(){}},
    enemies:[20,40,70,90].map(x=>({x,y:0,health:100,active:true,stun(n){this.stunned=n;},applyKnockback(){this.pushed=true;}})),
    damageEnemy(e,n,opts){e.health-=n;e.options=opts;},launchArrow(e){this.arrows.push(e);} };
  scene.skill = new ClassPowers(scene);
  return scene;
}

test('As dez classes, suas especializações e relíquias sobrevivem ao save',()=>{
  assert.equal(PATHS.length,10);
  const s=setup('scout');
  for (const [id,,,,,base,advanced] of PATHS) {
    councilAction(s,id);
    const restored=realmState(JSON.parse(JSON.stringify(s.realm)));
    assert.equal(restored.path,id);
    assert.ok(CLASS_POWERS[id]);
    assert.deepEqual(realmBonuses(restored,9),base);
    assert.deepEqual(realmBonuses(restored,10),{...base,...advanced});
    assert.equal(frontierState({phase:'home',relic:id}).relic,id);
  }
  s.frontier={relic:'bard'};
  equipEffect(s,'combo');
  assert.equal(s.player.shoutCharge,6);
});

test('Sem alvo, com vigor baixo ou durante recarga, não gasta vigor nem ignora imunidade',()=>{
  const s=setup('mage');
  s.boss={x:20,y:0,active:true,isBoss:true,locked:true,health:100};
  s.enemies[0].dead=true;
  s.enemies.length=1;
  assert.equal(s.skill.cast(),false);
  assert.equal(s.player.stamina,80);
  s.realm.path='warden';
  s.player.stamina=19;
  assert.equal(s.skill.cast(),false);
  s.player.stamina=30;
  assert.equal(s.skill.cast(),true);
  assert.equal(s.player.invulnerable,2000);
  councilAction(s,'bard');
  assert.equal(s.skill.cast(),false);
  assert.equal(s.player.stamina,10);
  s.time.now=s.skill.readyAt;
  assert.ok(s.skill.cast());
  assert.equal(s.player.stamina,50);
  assert.equal(s.player.shoutCharge,25);
});

test('Cronomante adianta só poderes em recarga, inclusive opções não equipadas',()=>{
  const s=setup('chrono'), state=s.activeSkills.state;
  assert.equal(s.skill.cast(),false);
  state.cast('chain',1000);state.cast('ward',1000);
  assert.ok(s.skill.cast());
  assert.equal(state.remainingMs('chain',1000),0);
  assert.equal(state.remainingMs('fireball',1000),0);
  assert.equal(state.remainingMs('nova',1000),9000);
  assert.equal(state.remainingMs('ward',1000),9000);
  assert.equal(s.skill.readyAt,19000);
});

test('Dreno respeita o dano real, três alvos e o limite de cura',()=>{
  const s=setup('reaper');
  s.enemies[0].health=1;
  assert.ok(s.skill.cast());
  assert.equal(s.player.health,80);
  assert.equal(s.enemies[3].health,100);
  s.time.now=s.skill.readyAt;s.player.attack=200;s.player.health=15;
  s.enemies.shift();
  assert.ok(s.skill.cast());
  assert.equal(s.player.health,40);
});

test('Corte, Laço e Forja respeitam alcance e não empurram ou atordoam chefes',()=>{
  for (const id of ['blade','scout','smith']) {
    const s=setup(id), [e,boss,far]=s.enemies;
    boss.isBoss=true;far.x=500;
    assert.ok(s.skill.cast());
    assert.equal(far.health,100);
    assert.ok(!boss.stunned && !boss.pushed);
    if (id==='blade') assert.equal(e.health,58);
    if (id==='scout') assert.equal(e.stunned,2000);
    if (id==='smith') {assert.equal(e.health,68);assert.ok(e.pushed);}
  }
});

test('Meteoro queima a área, Salva concentra as flechas e Raízes pode curar sem inimigos',()=>{
  const mage=setup('mage');
  mage.enemies[2].x=190;
  mage.skill.cast();
  assert.equal(mage.enemies[1].options.burn.ms,3000);
  assert.equal(mage.enemies[2].health,100);
  const archer=setup('archer');
  archer.enemies.length=1;
  archer.skill.cast();
  assert.deepEqual(archer.arrows,Array(3).fill(archer.enemies[0]));
  const druid=setup('druid');
  druid.skill.cast();
  assert.equal(druid.enemies[0].options.slow.ms,4000);
  druid.enemies=[];druid.time.now=druid.skill.readyAt;
  assert.ok(druid.skill.cast());
  assert.equal(druid.player.health,100);
  druid.time.now=druid.skill.readyAt;
  assert.equal(druid.skill.cast(),false);
});
