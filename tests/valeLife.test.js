import test from 'node:test';
import assert from 'node:assert/strict';
import { Inventory } from '../src/game/Inventory.js';
import { migrateSave } from '../src/game/save.js';
import { inventorySlotsForLevel } from '../src/game/config.js';
import { ActiveSkills, powerTargets, ACTIVE_SKILLS_BY_ID } from '../src/data/activeSkills.js';
import { lifeState, practice, brew, rank, localAction, lifeAction, newDay, lifeKill, updateLife, destination } from '../src/game/ValeLife.js';
import { filterWorld } from '../src/game/viewportFilter.js';

function valley() {
  const inventory = new Inventory();
  return {
    life:lifeState(), inventory, timeState:{dayCount:1}, save(){},
    economy:{coins:0,addCoins(n){this.coins+=n;}},
    player:{health:100,x:0,y:0}, enemies:[],
    campaign:{state:{completedCount:1},ui:{toast(){}},emit(){}},
    camp:{levels:{farm:4},pay:cost=>inventory.remove(cost)},
    regionWorld:{endBossFight(){}},
    setWaypoint(p){this.waypoint=p;},progression:{level:1}
  };
}

test('Mochilas antigas ganham 12 espaços uma única vez em cada nível, mantendo todo o conteúdo',()=>{
  for (const level of [1,2,3]) {
    const slots=level*12;
    const data={version:2,camp:{inventoryLevel:level},inventory:{capacityVersion:3,maxSlots:slots,items:{wood:slots*1000}}};
    const migrated=migrateSave(migrateSave(data));
    const bag=new Inventory(migrated.inventory);
    assert.equal(bag.maxSlots,slots+12);
    assert.equal(bag.maxSlots,inventorySlotsForLevel(level));
    assert.equal(bag.items.wood,slots*1000);
    assert.deepEqual(bag.takeMigrationOverflow(),{});
  }
});

test('Poderes iniciais e seleção persistente respeitam o nível e a recarga do botão',()=>{
  const spells=new ActiveSkills();
  assert.equal(spells.skillAt(0,1).id,'chain');
  assert.equal(spells.skillAt(1,2).id,'nova');
  assert.equal(spells.equip('ward',2),false);
  spells.cast('chain',50);
  spells.equip('fireball',3);
  assert.equal(spells.canCast('fireball',{level:3,now:100,stamina:99}).ok,false);
  spells.equip('chain',3);
  assert.equal(new ActiveSkills(spells.serialize()).skillAt(0,3).id,'chain');
});

test('Raio encadeia três alvos distintos e Nova respeita o raio, ignorando mortos',()=>{
  const mobs=[60,170,300,310,100].map(x=>({x,y:0,active:true}));
  mobs.at(-1).dead=true;
  const hero={x:0,y:0};
  assert.deepEqual(powerTargets(ACTIVE_SKILLS_BY_ID.chain,hero,mobs),mobs.slice(0,3));
  assert.deepEqual(powerTargets(ACTIVE_SKILLS_BY_ID.nova,hero,mobs),mobs.slice(0,1));
});

test('Ofícios crescem a cada três ações e o bônus respeita o nível máximo',()=>{
  const s=valley();
  for (const key of Object.keys(s.life.trades)) for (let i=0;i<3;i++) practice(s,key);
  assert.deepEqual(['fish','stone','food','potion'].map(k=>s.inventory.items[k]),[1,1,1,1]);
  assert.equal(rank(300),5);
  assert.equal(lifeState(s.life).trades.fishing,3);
});

test('Alquimia só avança depois de pagar com ervas e guardar a poção',()=>{
  const s=valley();
  brew(s);
  assert.equal(s.life.trades.alchemy,0);
  s.inventory.add('herbs',3);
  brew(s);
  assert.equal(s.life.trades.alchemy,1);
  assert.equal(s.inventory.items.herbs,0);
  assert.equal(s.inventory.items.potion,1);
});

test('Trabalho do morador continua após recarregar, sem duplicar presentes',()=>{
  const s=valley();
  const request=key=>localAction(s,'joaquim',key);
  for (const action of ['talk','talk','job','collect']) request(action);
  assert.equal(s.inventory.items.food,0);
  s.timeState.dayCount++;
  s.life=lifeState(s.life);
  request('collect'); request('collect');
  assert.equal(s.inventory.items.food,1);
  request('job');
  assert.equal(s.life.people.joaquim.job,2);
});

test('Pedido de ajuda cobra uma vez e o sorteio seguinte muda o evento',()=>{
  const s=valley();
  newDay(s,()=>0.99);
  assert.equal(s.life.event,'aid');
  lifeAction(s,'event');
  assert.equal(s.life.done,false);
  s.inventory.add('food',4);
  lifeAction(s,'event'); lifeAction(s,'event');
  assert.equal(s.economy.coins,35);
  assert.equal(s.inventory.items.food,2);
  s.timeState.dayCount++;
  newDay(s,()=>0.99);
  assert.equal(s.life.event,'caravan');
  s.player=destination('caravan');
  updateLife(s,400); updateLife(s,400);
  assert.equal(s.economy.coins,70);
});

test('Invasão só conta saqueadores do evento atual, troféu é permanente',()=>{
  const s=valley();
  newDay(s,()=>0);
  for (const gateDay of [0,1,1,1,1]) lifeKill(s,{gateDay});
  assert.equal(s.life.kills,3);
  assert.equal(lifeAction(s,'hunt/north'),false);
  s.progression.level=3;
  assert.equal(lifeAction(s,'hunt/north'),true);
  lifeKill(s,{titanId:'north'}); lifeKill(s,{titanId:'north'});
  assert.equal(s.economy.coins,115);
  assert.equal(lifeState(s.life).trophies.north,true);
  assert.equal(lifeAction(s,'hunt/north'),false);
});

test('Filtro de câmera respeita rotação, bordas, HUD e invisibilidade',()=>{
  const camera={worldView:{centerX:0,centerY:0,width:800,height:400},rotation:Math.PI/2};
  const image={type:'Image',x:0,y:400,originX:0.5,originY:1,width:48,height:48,scrollFactorX:1,scrollFactorY:1,scaleX:1,scaleY:1,willRender:()=>true};
  const hud={...image,x:1500,scrollFactorX:0};
  assert.deepEqual(filterWorld([image,hud,{...image,x:800},{...image,willRender:()=>false}],camera),[image,hud]);
});
