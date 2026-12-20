import test from 'node:test';
import assert from 'node:assert/strict';
import { createLobby, handleClientMessage } from '../server/lan-server.mjs';
import { saveRelay } from '../server/save-relay.mjs';
import { frontierState, frontierAction, frontierKill, updateFrontier, equipEffect } from '../src/game/Frontier.js';
import { realmState, collectTribute } from '../src/game/realm.js';
import { claimTraining } from '../src/game/Training.js';
import { fitControl } from '../src/game/ControlLayout.js';

function setup() {
  return {
    frontier:frontierState(), realm:realmState(), realmStage:1,
    time:{now:10}, nextHonors:1000, progression:{level:10},
    player:{x:0,y:0,stamina:80,health:30,heal(n){this.health+=n;}},
    camp:{levels:{house:10},durability:{house:68,farm:23},isBuilt:()=>true,refreshVisuals(){}},
    economy:{coins:0,addCoins(n){this.coins+=n;}},
    campaign:{ui:{toast(){}},state:{completedCount:1}}, save(){}, setWaypoint(point){this.waypoint=point;}
  };
}

test('dragged touch controls remain within the safe margin after resizing',()=>{
  assert.deepEqual(fitControl({x:1.1,y:-2},90,52,375,812),{left:279,top:6});
});
test('training grants a single reward only after all six objectives',()=>{
  const s=setup();
  s.training={map:true,attack:true,hunt:true,dodge:true};
  assert.equal(claimTraining(s),false);
  s.realm.path='blade';
  assert.equal(claimTraining(s),true);
  assert.equal(claimTraining(s),false);
  assert.equal(s.economy.coins,25);
});
test('only tagged enemies advance the ambush, the route cannot be changed after committing',()=>{
  const s=setup();
  frontierAction(s,'start');
  frontierKill(s,{});
  assert.equal(s.frontier.kills,0);
  frontierKill(s,{caravan:'fight'});
  s.frontier=frontierState(JSON.parse(JSON.stringify(s.frontier)));
  frontierKill(s,{caravan:'fight'});
  assert.equal(s.frontier.phase,'choice');
  frontierAction(s,'captain');
  frontierAction(s,'escort');
  assert.equal(s.frontier.phase,'captain');
  frontierKill(s,{caravan:'captain'});
  assert.equal(s.frontier.phase,'watch');
  assert.equal(s.frontier.relic,'blade');
  frontierAction(s,'repairs');
  collectTribute(s,1);
  collectTribute(s,1);
  assert.deepEqual(s.camp.durability,{house:68,farm:41});
});
test('escort waits for the hero, resumes after loading and brings permanent income',()=>{
  const s=setup();
  s.frontier.phase='choice';
  frontierAction(s,'escort');
  const start=s.frontier.t;
  updateFrontier(s,500);
  assert.equal(s.frontier.t,start);
  for(let i=0;i<28;i++){
    if (!s.waypoint) break;
    Object.assign(s.player,s.waypoint);
    updateFrontier(s,500);
    s.frontier=frontierState(s.frontier);
  }
  assert.equal(s.frontier.phase,'home');
  assert.equal(s.waypoint,null);
  const other=setup();
  collectTribute(s,1);
  collectTribute(other,1);
  assert.equal(s.economy.coins-other.economy.coins,6);
});
test('unique relics require the quest and scale with the matching specialization',()=>{
  const s=setup();
  frontierAction(s,'blade');
  assert.equal(s.frontier.relic,'');
  s.frontier=frontierState({phase:'home',relic:'warden'});
  equipEffect(s,'counter');
  assert.equal(s.player.health,34);
  frontierAction(s,'blade');
  s.realm.path='blade';
  equipEffect(s,'combo');
  assert.equal(s.player.stamina,96);
  frontierAction(s,'scout');
  equipEffect(s,'kill');
  assert.equal(s.economy.coins,2);
});

test('a living ally can rally once per cooldown and the server controls the event',()=>{
  const lobby=createLobby();
  const {id}=lobby.add({}, {name:'Guard'}).player;
  const rally=()=>handleClientMessage(lobby,id,'{"t":"rally","id":999,"amount":100}');
  lobby.state(id,{hp:0});
  assert.deepEqual(rally(),[]);
  lobby.state(id,{hp:20});
  assert.deepEqual(rally(),[{to:'others',except:id,msg:{t:'rally',id}}]);
  assert.deepEqual(rally(),[]);
});

function room() {
  const players = new Map([1,2,3].map(id=>[id,{socket:id,name:'P'+id}]));
  const out=[];
  let time=0;
  const relay=saveRelay(players,(id,msg)=>out.push({id,...msg}),()=>time);
  const send=(id,t,extra={})=>relay.message(id,JSON.stringify({t,...extra}));
  send(1,'syncOffer');
  const code=out[0].code;
  return {send,out,code,relay,expire(){time=121000;relay.expire();}};
}
test('save relay requires receiver consent and never broadcasts a chunk',()=>{
  const {send,out,code}=room();
  assert.match(code,/^[0-9]{6}$/);
  send(2,'syncJoin',{code});
  const chunk={n:1,i:0,data:'sample'};
  send(2,'syncAccept');
  send(2,'syncChunk',chunk);
  assert.equal(out.filter(m=>m.t==='syncChunk').length,0);
  send(1,'syncAccept');
  for(const id of [1,2,3]) send(id,'syncChunk',chunk);
  assert.deepEqual(out.filter(m=>m.t==='syncChunk').map(m=>m.id),[1]);
  assert.equal(out.some(m=>m.id===3),false);
  send(1,'syncStop');
  send(2,'syncChunk',chunk);
  assert.equal(out.at(-1).t,'syncStop');
});
test('expired codes, broken order and incomplete transfers never authorize more data',()=>{
  const first=room();
  first.expire();
  first.send(2,'syncJoin',{code:first.code});
  assert.equal(first.out.at(-1).t,'syncInvalid');
  const {send,out,code}=room();
  send(2,'syncJoin',{code});
  send(1,'syncAccept');
  send(2,'syncChunk',{n:2,i:1,data:'sample'});
  assert.equal(out.at(-1).t,'syncStop');
  assert.equal(out.some(m=>m.t==='syncChunk'),false);
});
