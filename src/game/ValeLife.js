import { VILLAGERS } from '../data/villagers.js';
import { pointOnRoad, ROADS } from '../data/worldRegions.js';

export const TRADES = {
  fishing:['Pesca','Fisgue no píer','peixe','fish'],
  mining:['Mineração','Conclua uma extração','pedra','stone'],
  farming:['Agricultura','Colha na fazenda','comida','food'],
  alchemy:['Alquimia','Prepare um tônico','poção','potion']
};
const TASKS = {
  farm:['Colheita','food'], forge:['Fundição','iron'], market:['Feira','coins'],
  campfire:['Cozinha','food'], house:['Horta','herbs'], wall:['Pedreira','stone']
};
export const STYLES = {
  blade:['Corte duplo','Um segundo arco causa 55% do ataque após 280 ms.'],
  guard:['Impacto','Atordoa inimigos comuns por 1,1 s e recupera 10 de vigor ao acertar.'],
  ice:['Geada','Amplia o raio em 25% e desacelera alvos por 2,6 s.']
};
export const TITANS = {
  north:{name:'Orum, o Inverno',kind:'yeti',level:3,road:1,t:.078,health:340,damage:15,prize:'Coração de gelo • +5 de vigor ao finalizar um combo'},
  east:{name:'Aru, o Monólito',kind:'sandGolem',level:8,road:2,t:.111,health:760,damage:24,prize:'Pedra solar • +20% de dano no contra-ataque'}
};
const EVENT_NAMES = {siege:'Saqueadores no portão',caravan:'Comboio de especiarias',aid:'Pedido da enfermaria'};
const safeInt = (value,max=1e7) => Number.isInteger(value) ? Math.max(0, Math.min(value,max)) : 0;
export function lifeState(raw) {
  const v=raw ?? {};
  const state={style:Object.hasOwn(STYLES,v.style)?v.style:'blade', trades:{}, people:{},
    day:safeInt(v.day), event:Object.hasOwn(EVENT_NAMES,v.event)?v.event:'', done:v.done===true,
    kills:safeInt(v.kills,3), hunt:Object.hasOwn(TITANS,v.hunt)?v.hunt:'', trophies:{}, rooms:{}};
  for (const k of Object.keys(TRADES)) state.trades[k]=safeInt(v.trades?.[k]);
  for (const k of Object.keys(TITANS)) state.trophies[k]=v.trophies?.[k]===true;
  if (state.trophies[state.hunt]) state.hunt='';
  for (const def of VILLAGERS) {
    const p=v.people?.[def.id];
    state.people[def.id]={bond:safeInt(p?.bond,5), talked:safeInt(p?.talked),job:safeInt(p?.job),last:safeInt(p?.last)};
  }
  for (const key of ['house','tavern','market']) state.rooms[key]=safeInt(v.rooms?.[key]);
  return state;
}
export const today = scene=>Math.max(1,scene.timeState?.dayCount || 1);
export const rank = xp=>Math.min(5,1+Math.floor(xp/3));
export function practice(scene,key) {
  const life=scene.life;
  if (!life || !TRADES[key]) return;
  const xp=++life.trades[key];
  const [, ,label,item]=TRADES[key];
  const level=rank(xp);
  if (level>1 && xp%3===0) {
    const bonus=level-1;
    const accepted=scene.inventory.add(item,bonus);
    if (!accepted) scene.economy.addCoins(bonus*3);
    scene.campaign.ui.toast(TRADES[key][0]+' • Nv. '+level+' • '+(accepted?'+'+bonus+' '+label:'+'+bonus*3+' moedas'),'gold');
  }
}
export function brew(scene) {
  if (!scene.inventory.canAddBundle({potion:1})) return 'Libere espaço para a poção.';
  if (!scene.camp.pay({herbs:3})) return 'Colete três ervas para preparar uma poção.';
  scene.inventory.add('potion',1);
  practice(scene,'alchemy');
  scene.campaign.emit({type:'craft',target:'potion'});
  scene.save();
  return 'Poção preparada e guardada na mochila.';
}
export function localAction(scene,id,action) {
  const def=VILLAGERS.find(v=>v.id===id);
  if (!def || !(scene.camp.levels[def.building]>=def.level)) return '';
  const life=scene.life.people[id], day=today(scene);
  const [task,item]=TASKS[def.building];
  let reply='';
  if (action==='talk' && life.talked!==day) {
    life.talked=day;
    const line=def.lines[life.bond%def.lines.length];
    life.bond=Math.min(5,life.bond+1);
    reply=life.bond===5?'Somos da família agora. '+line:line;
    const person=scene.villagers?.villagers.get(id);
    if (person) scene.villagers.say(person,reply,4000);
  } else if (action==='job' && life.bond && !life.job && life.last!==day) {
    life.job=day;
    life.last=day;
    reply=task+' começa hoje. Volte amanhã para buscar minha produção.';
  } else if (action==='collect' && life.job && day>life.job) {
    const count=life.bond*(item==='coins'?4:1);
    if (item==='coins') scene.economy.addCoins(count);
    else if (!scene.inventory.canAddBundle({[item]:count})) return 'Mochila cheia. Seu pedido continua guardado.';
    else scene.inventory.add(item,count);
    life.job=0;
    reply=task+' entregue. Obrigado pela confiança!';
  }
  if (reply) scene.save();
  return reply;
}

const EVENT_ROADS={siege:[0,.044],caravan:[2,.062]};
export function destination(id) {
  const t=TITANS[id];
  const [r,f]=t?[t.road,t.t]:EVENT_ROADS[id];
  return pointOnRoad(ROADS[r],f);
}
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
function clearPin(scene,id) {
  if (scene.waypoint && distance(scene.waypoint,destination(id))<2) scene.waypoint=null;
}
function finishEvent(scene) {
  const v=scene.life;
  if (v.done || !v.event) return;
  v.done=true;
  if (EVENT_ROADS[v.event]) clearPin(scene,v.event);
  scene.economy.addCoins(35);
  scene.campaign.ui.toast(EVENT_NAMES[v.event]+' • +35 moedas','gold');
  scene.save();
}
export function lifeKill(scene,enemy) {
  const v=scene.life;
  if (enemy.gateDay===v.day && v.event==='siege' && !v.done && ++v.kills===3) finishEvent(scene);
  if (!enemy.titanId || enemy.titanId!==v.hunt) return;
  const id=v.hunt;
  v.trophies[id]=true;
  v.hunt='';
  clearPin(scene,id);
  scene.regionWorld.endBossFight();
  scene.economy.addCoins(80);
  scene.showEpic?.('TROFÉU • +80 MOEDAS',TITANS[id].prize,4200);
  scene.save();
}
function retire(scene,enemy) {
  if (enemy.titanId && scene.regionWorld.bossFight?.boss===enemy) scene.regionWorld.endBossFight();
  scene.enemyDirector.remove(enemy);
}
export function newDay(scene,rng=Math.random) {
  const v=scene.life;
  if (EVENT_ROADS[v.event] && !v.done) clearPin(scene,v.event);
  const pool=Object.keys(EVENT_NAMES).filter(k=>k!==v.event);
  v.day=today(scene);
  v.event=pool[Math.floor(rng()*pool.length)];
  v.done=false;
  v.kills=0;
  scene.campaign.ui.toast(EVENT_NAMES[v.event]+' • Diário → Vale','gold');
  scene.save();
}
export function updateLife(scene,delta) {
  const v=scene.life;
  if (scene.aftercut) {
    scene.aftercut.ms-=delta;
    if (scene.aftercut.ms<=0) {
      const {x,y,damage,targets}=scene.aftercut;
      scene.aftercut=null;
      if (scene.player.health>0 && distance(scene.player,{x,y})<150) {
        scene.effects.spawnSlash(x,y-14,Math.PI*0.75,2);
        for (const e of targets) if (e.active && !e.dead && distance(e,{x,y})<150) scene.damageEnemy(e,damage,{color:'#ffdf84'});
      }
    }
  }
  scene.lifeTimer=(scene.lifeTimer||0)-delta;
  if (scene.lifeTimer>0) return;
  scene.lifeTimer=350;
  if ((!v.event || v.day<today(scene)) && scene.campaign.state.completedCount>0) newDay(scene);
  const under=scene.regionWorld.underground;
  const enemies=scene.enemies.filter(e=>e.gateDay || e.titanId);
  for (const e of enemies) {
    if (under || (e.gateDay && e.gateDay!==v.day) || (e.titanId && (e.titanId!==v.hunt || distance(e,scene.player)>970))) retire(scene,e);
  }
  if (under) return;
  if (v.event==='siege' && !v.done) {
    const p=destination('siege');
    if (distance(scene.player,p)<260) {
      const present=enemies.filter(e=>e.gateDay===v.day && e.active && !e.dead).length;
      for (let i=present;i<3-v.kills;i++) {
        const pt=pointOnRoad(ROADS[0],.044+(i-1)*.003);
        const raider=scene.enemyDirector.addEnemy('bandit',pt.x,pt.y,{name:'Saqueador do portão'});
        Object.assign(raider,{gateDay:v.day,isQuestEnemy:true,noFlee:true,perception:440});
      }
    }
  } else if (v.event==='caravan' && !v.done && distance(scene.player,destination('caravan'))<120) {
    finishEvent(scene);
  }
  const boss=TITANS[v.hunt];
  if (!boss || scene.regionWorld.bossFight || enemies.some(e=>e.active && e.titanId===v.hunt)) return;
  const p=destination(v.hunt);
  if (distance(scene.player,p)>285) return;
  const giant=scene.enemyDirector.addEnemy(boss.kind,p.x,p.y,{name:boss.name,level:boss.level,elite:true});
  Object.assign(giant,{isQuestEnemy:true,titanId:v.hunt,noFlee:true,perception:560,damage:boss.damage,
    health:boss.health,maxHealth:boss.health,scaledXp:boss.level*12,coinScale:1});
  giant.setScale(1.55);
  scene.regionWorld.startBossFight(giant,{name:'Caçada do Vale'});
}

export function lifeAction(scene,value) {
  const v=scene.life;
  const [action,id]=value.split('/');
  if (action==='style' && Object.hasOwn(STYLES,id)) v.style=id;
  else if (action==='hunt' && TITANS[id] && !v.trophies[id] && scene.progression.level>=TITANS[id].level && (!v.hunt || v.hunt===id)) {
    v.hunt=id;
    scene.setWaypoint(destination(id));
    return true;
  } else if (action==='event' && v.event && !v.done) {
    if (v.event!=='aid') {
      scene.setWaypoint(destination(v.event));
      return true;
    }
    if (!scene.camp.pay({food:2})) scene.campaign.ui.toast('Faltam duas comidas para a enfermaria.');
    else finishEvent(scene);
  } else if (action==='brew') scene.campaign.ui.toast(brew(scene),'gold');
  else {
    const line=localAction(scene,id,action);
    if (line) scene.campaign.ui.toast(line,'gold');
  }
  scene.save();
  return false;
}
const btn=(key,text,disabled=false)=>`<button data-life="${key}" ${disabled?'disabled':''}>${text}</button>`;
const products={food:'comida',iron:'ferro',stone:'pedra',coins:'moedas',herbs:'ervas'};
export function renderLife(scene,workshop=false) {
  const v=scene.life;
  if (workshop) {
    const villagers=VILLAGERS.filter(d=>scene.camp.levels[d.building]>=d.level);
    const workers=villagers.map(def=>{
      const p=v.people[def.id], [task,item]=TASKS[def.building], ready=p.job && p.job<today(scene);
      return `<li><div><strong>${def.name}</strong><p>Amizade ${p.bond}/5 • ${task} • ${products[item]}</p>
        ${btn('talk/'+def.id,p.talked===today(scene)?'Conversamos hoje':'Conversar',p.talked===today(scene))}
        ${btn((ready?'collect':'job')+'/'+def.id,ready?'Receber produção':p.job?'Em andamento':'Pedir ajuda',!ready && (!p.bond || p.job || p.last===today(scene)))}</div></li>`;
    }).join('');
    return `<section class="training"><h3>Ofícios do Vale</h3><p>A cada três ações, receba uma produção extra. O bônus cresce até o nível 5.</p>
    <ol>${Object.entries(TRADES).map(([key,[title,tip]])=>`<li><div><strong>${title} • Nv. ${rank(v.trades[key])}</strong><p>${tip} • ${v.trades[key]%3}/3</p>${key==='alchemy'?btn('brew','Preparar poção • 3 ervas'):''}</div></li>`).join('')}</ol>
    <h3>Vizinhos</h3><p>Converse uma vez por dia. Peça ajuda e receba a produção no dia seguinte. A quantidade cresce com a amizade.</p>
    ${workers?`<ol>${workers}</ol>`:'Melhore um prédio até o nível 4 para receber os primeiros moradores.'}</section>`;
  }
  const hints={siege:'Defenda o portão oeste • '+v.kills+'/3',caravan:'Encontre o comboio na estrada leste até o amanhecer.',aid:'Entregue duas comidas à enfermaria.'};
  return `<section class="training"><h3>${EVENT_NAMES[v.event] || 'Notícias do Vale'}</h3>
  ${!v.event?'Conclua a primeira missão para liberar eventos diários.':v.done?'Resolvido • 35 moedas recebidas.':`<p>${hints[v.event]} • 35 moedas</p>${btn('event',v.event==='aid'?'Entregar comida':'Marcar no mapa')}`}
  <h3>Técnica especial • ${scene.touch?.enabled?'Especial':'Q'}</h3>
  <ol>${Object.entries(STYLES).map(([id,[name,tip]])=>`<li class="${id===v.style?'done':''}"><div>${btn('style/'+id,(v.style===id?'✓ ':'')+name,v.style===id)}<p>${tip}</p></div></li>`).join('')}</ol>
  <h3>Caçada aos gigantes</h3><p>Evite os círculos no chão. Cada vitória concede um troféu permanente e 80 moedas.</p>
  <ol>${Object.entries(TITANS).map(([id,t])=>`<li class="${v.trophies[id]?'done':''}"><div><strong>${t.name} • Nv. ${t.level}</strong><p>${t.prize}</p>
  ${v.trophies[id]?'Troféu ativo':btn('hunt/'+id,v.hunt===id?'Retomar caçada':'Caçar',scene.progression.level<t.level || (v.hunt && v.hunt!==id))}</div></li>`).join('')}</ol></section>`;
}
