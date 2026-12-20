import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { SITES, MISSIONS } from '../src/data/campaign.js';
import { ENEMY_TYPES } from '../src/data/enemies.js';
import { CAVES_BY_ID } from '../src/data/worldRegions.js';
import { guideObjective, surfaceStep } from '../src/game/Guidance.js';
import { buildMonster3DRig, animateMonster3D, SUPPORTED_MONSTERS } from '../src/game/Monster3DRigs.js';
import { bossKind, isFurious } from '../src/game/BossVisual.js';
import { normalizeSettings } from '../src/game/Settings.js';
import { recoveryOptions } from '../src/game/Recovery.js';
import { SAVE_KEY_PRE_RAID, SYNC_PREVIOUS, SYNC_COPY } from '../src/game/save.js';
import { JOURNEYS, startJourney, advanceJourney, MEETING_SPOTS } from '../src/game/TownRoutines.js';

test('Arte da campanha prevalece sobre a espécie de combate',()=>{
  for(const {boss} of Object.values(SITES)){
    if(!boss || boss.worldBoss)continue;
    const kind=bossKind({kind:boss.kind,visualKind:boss.visual});
    assert.equal(kind,boss.visual);
    assert.ok(SUPPORTED_MONSTERS.includes(kind));
  }
  assert.equal(bossKind({kind:'boss'}),'titan');
  for(const kind of Object.keys(ENEMY_TYPES))assert.ok(SUPPORTED_MONSTERS.includes(kind),kind);
});

test('Fúria independe da rotação e respeita o limiar de cada criatura',()=>{
  const b={health:100,maxHealth:100,phase:4.2};
  assert.equal(isFurious(b),false);
  b.health=50;
  assert.equal(isFurious(b),true);
  b.definition={rage:{healthRatio:.2}};
  assert.equal(isFurious(b),false);
  b.enraged=true;
  assert.equal(isFurious(b),true);
  b.dead=true;
  assert.equal(isFurious(b),false);
});

test('Animação de todas as criaturas mantém coordenadas finitas, sem grandes blocos',()=>{
  for(const kind of SUPPORTED_MONSTERS){
    const rig=buildMonster3DRig(THREE,kind);
    for(const time of [0,.3,.8]){
      animateMonster3D(rig,{time,moving:true,fx:1,fz:0,speedRatio:1,attacking:true,attackT:time},.016);
      rig.updateMatrixWorld(true);
      rig.traverse(o=>assert.ok(o.matrixWorld.elements.every(Number.isFinite),kind));
    }
    let count=0;
    rig.traverse(o=>{
      if(!o.isMesh)return;
      count++;
      if(o.geometry.type==='BoxGeometry')assert.ok(Math.min(...o.scale.toArray())<8,kind);
    });
    assert.ok(count>0,kind);
  }
});

test('A rota distingue os andares da torre, a escada de volta e o trono',()=>{
  const world={roomPoint:(_,p)=>p},s={regionWorld:world,player:{},enemies:[]};
  const tower=MISSIONS[104].objectives[0];
  const throne=MISSIONS[157].objectives[0];
  assert.match(guideObjective(s,tower).name,/andar 3/);
  assert.match(guideObjective(s,throne).name,/andar 4/);
  assert.equal(guideObjective(s,throne).x,CAVES_BY_ID['abismo-brasa'].entrance.x);
  const plan={entry:{x:5,y:9},exit:{x:7,y:11}};
  world.underground={cave:tower.target,floor:1,room:{plan}};
  assert.equal(guideObjective(s,tower).x,7);
  assert.match(guideObjective(s,tower).name,/Avançar • andar 3/);
  assert.equal(surfaceStep(world).x,5);
  world.underground.floor=0;
  assert.match(surfaceStep(world).name,/superfície/);
});

test('Preferências de carga e barra completa persistem sem aceitar valores inválidos',()=>{
  const s=normalizeSettings({combatHold:'combo',firstBar:'full'});
  assert.equal(s.combatHold,'combo');
  assert.equal(s.firstBar,'full');
  assert.equal(normalizeSettings({combatHold:'?'}).combatHold,'charge');
});

test('Recuperação ignora cópias inválidas ou mais novas sem alterar o armazenamento',()=>{
  const data=new Map([[SYNC_COPY,'{'],[SYNC_PREVIOUS,'{"version":2,"progression":{"level":28}}'],
    [SAVE_KEY_PRE_RAID,'{"version":99,"progression":{}}']]);
  const options=recoveryOptions({getItem:k=>data.get(k)});
  assert.equal(options.length,1);
  assert.equal(options[0].save.progression.level,28);
  assert.equal(data.get(SYNC_COPY),'{');
});

for(const plan of JOURNEYS.slice(10,12))test('Rotina de amizade de '+plan.name,()=>{
  const tr=startJourney(plan), point=MEETING_SPOTS[tr.id];
  const scene={campaign:{state:{flags:{['friend_'+tr.id]:3}}},player:{x:0,y:0},timeState:{isNight:plan.name==='Tomé'}};
  for(let i=0;i<180;i++)advanceJourney(tr,100,scene);
  assert.equal(tr.x,point.x);
  assert.equal(tr.y,point.y);
  assert.equal(tr.activity,point.activity);
  scene.timeState.isNight=!scene.timeState.isNight;
  for(let i=0;i<180;i++)advanceJourney(tr,100,scene);
  assert.equal(tr.returnTo,null);
});
