import test from 'node:test';
import assert from 'node:assert/strict';
import { CampaignState } from '../src/game/CampaignState.js';
import { PATHS } from '../src/game/realm.js';
import { specialties, swapLegend, traits, strikeBonus, chooseTalent } from '../src/game/Mastery.js';
import { advanceEcho, challenge, finale, memories } from '../src/game/Chronicle.js';
import { WildTrails, TRAILS, trailOrder } from '../src/game/WildTrails.js';
import { ValeBoss } from '../src/game/ValeBoss.js';
import * as base from '../src/game/save.js';

test('Partida 2 isola saves, migração, sincronização, corrupção e invasão',async()=>{
  const old=globalThis.location;
  try {
    globalThis.location={search:'?partida=2'};
    const other=await import('../src/game/save.js?slot-test');
    for (const id of Object.keys(base).filter(k=>k.includes('KEY')||k.startsWith('SYNC_')))
      assert.equal(other[id],base[id]+'-partida2');
    assert.equal(base.SAVE_KEY_V2,'lendas-save-v2');
  } finally {
    if(old===undefined) delete globalThis.location;
    else globalThis.location=old;
  }
});

function scene(path) {
  const s={realm:{path},campaign:{state:new CampaignState()},progression:{level:4},time:{now:1000},
    effects:{spawnDamage(){},spawnHit(){}},audio:{playTone(){}},player:{x:0,y:0,health:34,maxHealth:100,
      stamina:55,defense:5,shoutCharge:0,addShoutCharge(n){this.shoutCharge+=n;},heal(n){this.health+=n;}},
    activeSkills:{state:{hasten(now,n){s.haste=(s.haste||0)+n;}}}};
  return s;
}

test('Talentos independentes no nível 5, melhoria no 12 e persistência',()=>{
  const s=scene('blade');
  assert.equal(chooseTalent(s,'force'),false);
  s.progression.level=5;
  assert.ok(chooseTalent(s,'force'));
  assert.equal(strikeBonus(s,{},100,{charged:true}),118);
  s.progression.level=12;
  assert.equal(strikeBonus(s,{},100,{charged:true}),132);
  s.realm.path='mage';
  assert.ok(chooseTalent(s,'grace'));
  assert.equal(strikeBonus(s,{},100,{counter:true}),100);
  assert.equal(s.player.health,40);
  const {flags}=new CampaignState(s.campaign.state.serialize());
  assert.equal(flags.branch_blade,'force');
  assert.equal(flags.branch_mage,'grace');
});

for (const [id,name] of PATHS) test('Passiva de '+name,()=>{
  const s=scene(id), p=s.player;
  s.aimUntil=2100;
  s.souls=3;
  const e={slow:{},burn:true,applyBurn(d,ms){this.duration=ms;}};
  assert.ok(traits[id]);
  const damage=strikeBonus(s,e,100,{charged:true,counter:true,finisher:true});
  assert.equal(damage,({warden:120,blade:135,scout:140,mage:130,archer:160,reaper:175,smith:110})[id]??100);
  if(id==='druid') assert.equal(p.health,39);
  if(id==='chrono') assert.equal(s.haste,2000);
  if(id==='smith') assert.equal(e.duration,2000);
  if(id==='bard') assert.equal(p.shoutCharge,10);
  if(id==='blade') assert.equal(p.stamina,61);
  if(['archer','reaper'].includes(id)) assert.equal(strikeBonus(s,e,100,{charged:true}),100);
});

test('Relíquias dependem da conquista e do golpe correto',()=>{
  const s=scene('mage'), f=s.campaign.state.flags;
  f.blade=3;
  strikeBonus(s,{},1,{charged:true});
  assert.equal(s.player.shoutCharge,0);
  f.trophy_golem=true;
  strikeBonus(s,{},1,{charged:true});
  assert.equal(s.player.shoutCharge,8);
  f.abyssClosed=true;
  f.blade=4;
  strikeBonus(s,{},1,{finisher:true});
  assert.equal(s.haste,1000);
});

test('As escolhas chegam aos três cartões finais e à reprise',()=>{
  for(const ending of ['watch','village',null]) {
    const s=scene('bard'), cards=[];
    const state=s.campaign.state;
    Object.assign(state.flags,{ending,heroName:'Luna',betray:'truth',bread:'family',pup:'free'});
    state.choice='free';
    assert.equal(memories(state).length,4);
    s.campaign.ui={showChapter(n,data){cards.push(data);data.onClose?.();}};
    finale(s);
    assert.equal(cards.length,3);
    assert.match(cards[0].text,/Mel/);
    assert.match(cards[1].text,/Bram/);
    assert.match(cards[1].text,ending==='watch'?/torres/:ending==='village'?/janelas/:/viajantes/);
    assert.match(cards[2].title,/Luna/);
  }
});

test('Revanche só após a campanha e prêmio pago uma vez',()=>{
  const s=scene('mage'), f=s.campaign.state.flags;
  let paid=0;
  Object.assign(s,{camp:{x:0,y:0},regionWorld:{},ui:{showMessage(){}},economy:{addCoins(n){paid+=n;}}});
  const a=s.arena={scene:s,bosses:[{active:true,health:1}],summonBoss(){return {ok:true};},end(){this.echo=null;}};
  assert.equal(challenge(s,'griffin'),false);
  f.abyssClosed=true;
  assert.ok(challenge(s,'griffin'));
  advanceEcho(a,3100);
  assert.equal(s.player.stamina,50);
  a.bosses[0].health=0;
  advanceEcho(a,16);
  assert.ok(challenge(s,'griffin'));
  advanceEcho(a,16);
  assert.equal(paid,150);
  assert.ok(challenge(s,'banditBoss'));
  a.bosses[0].health=100;
  advanceEcho(a,61000);
  assert.equal(a.echo,null);
  assert.equal(paid,150);
});

test('O gelo cancela a erupção anunciada sem causar dano',()=>{
  const s=scene('warden');
  s.boss={enraged:true};
  s.ui={showMessage(){}};
  const boss=new ValeBoss({s,t:0,dist:()=>40,draw(){}});
  for(let i=0;i<25;i++) boss.heat(100);
  assert.ok(boss.vent);
  s.boss.brittleUntil=2000;
  boss.heat(100);
  assert.equal(boss.vent,null);
});

for(const [region,data] of Object.entries(TRAILS)) test('Trilha diária de '+region,()=>{
  const s=scene('scout'), p=s.player, day=5, flags={};
  let coins=0;
  Object.assign(s,{timeState:{dayCount:day},regionWorld:{currentRegion:()=>region,regionOf:()=>region,walkable:()=>true},
    nearestEnemy:()=>null,camp:{x:-700,y:0},ui:{showMessage(){}},economy:{addCoins(n){coins+=n;}},save(){}});
  s.audio.playCollect=()=>{};
  s.effects.spawnElementalBurst=()=>{};
  s.campaign.nearestBoss=()=>null;
  const world={s,t:1,flags,trials:{},draw(){},land:(x,y)=>({x,y}),dist:z=>Math.hypot(z.x-p.x,z.y-p.y),
    offer(z,r,name,action){if(this.dist(z)<r) this.action=action;}};
  const w=new WildTrails(world);
  w.tick(16);
  const e=w.event;
  Object.assign(p,e.start);
  w.tick(16);
  world.action();
  const kind=data[1];
  if(kind==='order'||kind==='reverse') {
    for(let j=0;j<27;j++) w.tick(100);
    const order=trailOrder(day,false);
    for(const i of kind==='order'?order:order.reverse()) {
      Object.assign(p,e.nodes[i]);w.tick(16);world.action();
    }
  } else if(kind==='guide'||kind==='hold') {
    for(let j=0;j<60 && w.event;j++) {
      p.x=Math.min(e.nodes[1].x,p.x+10);
      w.tick(100);
    }
  } else {
    for(const node of e.nodes) {Object.assign(p,node);w.tick(100);}
  }
  assert.equal(w.event,null);
  assert.equal(flags['trail_'+region],day);
  w.finish(e);
  w.locate();
  assert.equal(w.event,null);
  assert.equal(coins,18+7*Object.keys(TRAILS).indexOf(region));
  s.timeState.dayCount++;
  w.locate();
  assert.ok(w.event);
});

for(const [id] of PATHS)test('Especialidade funcional • '+id,()=>{
  const play=unique=>{
    const s=scene(id);
    s.progression.level=5;s.souls=3;s.aimUntil=2500;
    if(unique)assert.ok(chooseTalent(s,'unique'));
    strikeBonus(s,{burn:true,slow:true,applyBurn(){}},100,{charged:true,counter:true,finisher:true});
    return [s.player.health,s.player.stamina,s.player.shoutCharge,s.haste];
  };
  assert.ok(specialties[id]);
  assert.notDeepEqual(play(true),play(false));
});

test('A carga do batedor não prepara o próprio bônus',()=>{
  const s=scene('scout');
  assert.equal(strikeBonus(s,{stunMs:240},100,{charged:true,prepared:false}),100);
  assert.equal(strikeBonus(s,{stunMs:240},100,{charged:true,prepared:true}),140);
});

test('Trocar lâmina por relíquia lembra o efeito anterior',()=>{
  const f={blade:1};
  swapLegend(f,4);
  assert.deepEqual(f,{blade:4,lastBlade:1});
  swapLegend(f,4);
  assert.deepEqual(f,{blade:0,lastBlade:4});
});
