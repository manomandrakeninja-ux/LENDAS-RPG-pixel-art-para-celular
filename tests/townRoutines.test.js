import test from 'node:test';
import assert from 'node:assert/strict';
import { pointOnRoad } from '../src/data/worldRegions.js';
import { VILLAGERS } from '../src/data/villagers.js';
import { JOURNEYS, advanceJourney, startJourney, nextErrand } from '../src/game/TownRoutines.js';

const scene={player:{x:-2000,y:-2000},timeState:{dayCount:1,hour:9,isNight:false}};
test('Doze viajantes percorrem distâncias reais e fazem pausas de trabalho',()=>{
  assert.equal(new Set(JOURNEYS.map(t=>t.id)).size,12);
  for (const plan of JOURNEYS) {
    const tr=startJourney(plan), actions=new Set();
    for (let i=0;i<600;i++) {
      const {x,y}=tr;
      advanceJourney(tr,100,scene);
      const pos=pointOnRoad(plan.road,tr.t);
      assert.ok(Math.hypot(tr.x-pos.x,tr.y-pos.y)<.01);
      assert.ok(Math.hypot(tr.x-x,tr.y-y)<=tr.speed*.1+.01);
      actions.add(tr.activity);
    }
    assert.ok(actions.has(tr.work),tr.name);
    assert.ok(actions.size>=3);
  }
});
test('Uma saudação dá tempo de conversar, sem congelar o viajante para sempre',()=>{
  const tr=startJourney(JOURNEYS[10]), hero={x:tr.x,y:tr.y};
  for(let i=0;i<30;i++) advanceJourney(tr,100,{...scene,player:hero});
  assert.equal(tr.activity,'cumprimentando');
  assert.equal(tr.x,hero.x);
  for(let i=0;i<20;i++) advanceJourney(tr,100,{...scene,player:hero});
  assert.notEqual(tr.x,hero.x);
});
test('As posições das missões da caravana e da feira têm prioridade',()=>{
  const a=startJourney(JOURNEYS[0]), b=startJourney(JOURNEYS[1]);
  for(const phase of ['choice','fight','captain','escort']) {
    advanceJourney(a,20,{...scene,frontier:{phase,t:.045}});
    assert.equal(a.t,.045);
  }
  advanceJourney(b,20,{...scene,life:{event:'caravan',done:false}});
  assert.equal(b.t,.062);
  advanceJourney(b,100,scene);
  assert.ok(b.t<.062);
});
test('Moradores visitam mais de dois destinos e preservam refeições, turnos e encomendas',()=>{
  for (const def of VILLAGERS) {
    const trip=(turn,patch={},job)=>nextErrand(def,turn,{...scene.timeState,...patch},job).post;
    assert.ok(new Set([0,1,2,3,4].map(t=>trip(t))).size>=3);
    assert.equal(trip(2,{hour:12}),'campfire');
    assert.equal(trip(1,{},1),def.building==='house'?'farm':def.building);
    if(def.building!=='wall') assert.equal(trip(2,{isNight:true}),'house');
  }
});
