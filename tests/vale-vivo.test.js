import test from 'node:test';
import assert from 'node:assert/strict';
import { MISSIONS } from '../src/data/campaign.js';
import { ROUTES, ELEMENTS } from '../src/data/valeRoutes.js';
import { BLOCKING, buildTerrainGrid, caveRoom, SECRET_FALLS, TILE } from '../src/data/worldRegions.js';
import { CampaignState } from '../src/game/CampaignState.js';
import { ValeTrials } from '../src/game/ValeTrials.js';
import { ValeBoss, lordSafe, arenaKind } from '../src/game/ValeBoss.js';
import { ValeSecrets } from '../src/game/ValeSecrets.js';
import { ACTIVE_SKILLS_BY_ID } from '../src/data/activeSkills.js';

const grid=buildTerrainGrid();
const rooms=new Map(grid.rooms.map(r=>[r.cave+':'+r.floor,r]));
const land=(x,y)=>!BLOCKING.has(grid.terrain[Math.floor(y/TILE)*grid.cols+Math.floor(x/TILE)]);
const roomPoint=(room,tile)=>({x:room.x+TILE*(tile.col+.5),y:room.y+TILE*(tile.row+.5)});

function setup(n) {
  const m=MISSIONS[n-1];
  const missions=Object.fromEntries(MISSIONS.slice(0,n-1).map(o=>[o.id,{state:'done',rewarded:true}]));
  const state=new CampaignState({missions,seals:['earth','wind','water','fire','light']});
  assert.ok(state.accept(m.id));
  const s={camp:{x:13440,y:10080},player:{x:0,y:0,health:100},regionWorld:{rooms,roomPoint},
    campaign:{state,ctx:{},turnIn:id=>state.turnIn(id),ui:{refreshTracker(){},dialogue(n,t,opts){s.choices=opts;}}},
    audio:{playCollect(){}},progression:{level:30},ui:{showMessage(){}},enemyDirector:{remove(e){e.active=false;}}};
  const v={s,land:(x,y)=>({x,y}),flags:state.flags,dist:o=>Math.hypot(s.player.x-o.x,s.player.y-o.y),
    sync(){},invoke(kind){assert.ok(ELEMENTS[kind]);v.trials.end();},enemy:()=>({active:true}),
    t:0,draw(){},offer(){}};
  const trial=v.trials=new ValeTrials(v);
  trial.sync(m);
  return {s,v,state,trial,m};
}

for (const r of Object.values(ROUTES)) test('Aventura '+r.number+' • '+r.title,()=>{
  const {s,state,trial,m}=setup(r.number);
  assert.ok(!state.canTurnIn(m.id));
  assert.ok(land(trial.start.x,trial.start.y),'ponto de partida deve ser chão');
  if (r.floor!=null) {
    assert.equal(trial.target(m).name,'Abismo de Brasa');
    s.regionWorld.underground={cave:'abismo-brasa',floor:r.floor};
    assert.equal(trial.target(m).name,r.title);
  }
  const jump=()=>Object.assign(s.player,{x:trial.goal.x,y:trial.goal.y});
  jump();
  trial.begin();
  if (s.choices) {
    if (r.answers) {
      s.choices[(r.correct+1)%r.answers.length].action();
      assert.equal(state.stateOf(m.id),'active');
    }
    s.choices[r.correct??0].action();
  } else if (r.kind==='protect') {
    trial.tick(120);
    assert.equal(state.stateOf(m.id),'active');
    trial.guards.forEach(e=>{e.dead=true;});
    trial.tick(100);
  } else if (r.kind==='sneak') {
    jump();
    trial.tick(100);
  } else if (r.kind==='chase') {
    for(let i=0;i<3;i++){jump();trial.tick(120);}
  } else if (['rescue','escort'].includes(r.kind)) {
    for(let i=0;i<120 && trial.running;i++) {
      const d=Math.max(1,Math.hypot(s.player.x-trial.goal.x,s.player.y-trial.goal.y));
      s.player.x+=(trial.goal.x-s.player.x)*Math.min(1,10/d);
      s.player.y+=(trial.goal.y-s.player.y)*Math.min(1,10/d);
      trial.tick(90);
    }
  }
  assert.deepEqual(state.deliveryCost(m),{});
  assert.equal(state.stateOf(m.id),'done');
  assert.equal(state.turnIn(m.id),null);
  const restored=new CampaignState(JSON.parse(JSON.stringify(state.serialize())));
  assert.equal(restored.flags['valeRoute'+m.number],true);
  assert.equal(restored.completedCount,r.number);
  assert.equal(restored.currentMission?.number,MISSIONS[r.number]?.number);
  if (r.number===7) assert.ok(restored.recruited.includes('curandeira'));
});

test('Desistir preserva o save antigo, o custo e a progressão original',()=>{
  const {state,m,trial,v}=setup(5);
  v.flags.classic5=true;
  trial.sync(m);
  assert.equal(trial.target(m),null);
  assert.deepEqual(state.deliveryCost(m),{water:5});
  assert.equal(state.turnIn(m.id),null);
  assert.equal(new CampaignState(state.serialize()).tracked,m.id);
  assert.ok(state.turnIn(m.id,{available:()=>5}));
});

test('O portão e o filhote são escolhas mutuamente exclusivas',()=>{
  const {state,trial,s}=setup(2);
  trial.begin();s.choices[1].action();s.choices[0].action();
  assert.equal(state.flags.pup,'gate');
});

test('Uma perseguição expirada volta ao ponto inicial',()=>{
  const {state,trial,s}=setup(4);
  Object.assign(s.player,trial.start);
  trial.begin();trial.tick(26000);
  assert.equal(trial.running,false);
  assert.equal(trial.goal.x,trial.start.x);
  assert.equal(state.completedCount,3);
});

test('As seis pontes têm custo, colisão, desbloqueio e estado persistente',()=>{
  const {s,v}=setup(6);
  const room=rooms.get('veu-da-lua:0');
  assert.equal(caveRoom('torre-brumas',3).index,96);
  assert.equal(room.index,97);
  assert.ok(land(SECRET_FALLS.entrance.x,SECRET_FALLS.entrance.y+46));
  s.regionWorld.underground={cave:'veu-da-lua',room,floor:0};
  s.obstacles={add:(x,y)=>({x,y}),remove:()=>{}};
  s.save=()=>{};
  const secrets=new ValeSecrets(v);
  secrets.tick();
  assert.equal(secrets.walls.size,6);
  for(const [name,gate] of [...secrets.walls]) {
    assert.ok(ACTIVE_SKILLS_BY_ID[ELEMENTS[name][1]].stamina>0);
    assert.ok(land(gate.x,gate.y));
    Object.assign(s.player,gate);
    secrets.tick();
    assert.equal(secrets.near.kind,name);
    secrets.unlock(name);
  }
  secrets.tick();
  assert.equal(secrets.walls.size,0);
  assert.ok(caveRoom('veu-da-lua',1));
});

test('A fronteira da área segura do Senhor do Abismo muda a cada fase',()=>{
  assert.ok(lordSafe(0,0) && !lordSafe(110,0));
  assert.ok(!lordSafe(0,1) && lordSafe(110,1));
  assert.ok(!lordSafe(20,2) && lordSafe(97,2) && !lordSafe(205,2));
  assert.equal(arenaKind({active:true,kind:'wolf'}),null);
});

for (const kind of ['wolf','banditBoss','griffin','abyssLord']) test('Aviso e resolução • '+kind,()=>{
  const {s,v}=setup(10);
  const b={active:true,kind,isRegionBoss:true,x:110,y:0,damage:20,maxHealth:100,health:45,questTag:kind==='wolf'?'loboCinzento':null};
  s.regionWorld.bossFight={boss:b};
  s.audio.playTone=()=>{};
  s.effects={spawnDamage(){}};
  let damage=0;
  s.player.damage=n=>{damage+=n;};
  const boss=new ValeBoss(v);
  boss.tick(1600);
  assert.equal(boss.kind,kind);
  assert.equal(damage,0);
  assert.ok(boss.cast);
  boss.tick(2500);
  assert.equal(boss.cast,null);
  if (kind==='banditBoss') assert.equal(boss.gaps.length,3);
  if (kind==='wolf') assert.equal(boss.allies.length,2);
  b.dead=true;boss.tick(50);
  assert.equal(boss.boss,null);
});
