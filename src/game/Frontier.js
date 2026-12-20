import { pointOnRoad, ROADS } from '../data/worldRegions.js';
import { PATHS, settlement } from './realm.js';

const relics = [
  ['warden','Broche do abrigo','cura 4 de vida ao contra-atacar'],
  ['blade','Rubi do capitão','recupera 8 de vigor ao finalizar o combo'],
  ['scout','Bússola âmbar','rende 2 moedas por inimigo derrotado'],
  ['mage','Cristal de cinzas','recupera 4 de vigor por inimigo derrotado'],
  ['archer','Pena dourada','rende 3 moedas ao contra-atacar'],
  ['druid','Semente do vale','cura 3 de vida ao finalizar o combo'],
  ['chrono','Ampulheta de areia azul','recupera 10 de vigor ao contra-atacar'],
  ['reaper','Lua de obsidiana','cura 2 de vida por inimigo derrotado'],
  ['smith','Bigorna de bolso','gera 6 de fúria ao contra-atacar'],
  ['bard','Corda de prata','gera 3 de fúria ao finalizar o combo']
];

export const honors = [
  [1,'barrels', 228, -106], [2,'board', 114, 116],
  [3,'pine-festive', -284, 126], [4,'bunting', -151, 174], [5,'bunting', 151, 174]
];

const stop = 0.085;
const road = t => pointOnRoad(ROADS[0], t);
const phases = ['idle','fight','choice','escort','captain','home','watch'];
export function frontierState(data = {}) {
  const phase = phases.includes(data?.phase) ? data.phase : 'idle';
  return { phase, kills: data?.kills === 1 ? 1 : 0,
    t: phase === 'escort' && Number.isFinite(data.t) ? Math.max(0,Math.min(stop,data.t)) : stop,
    relic: ['home','watch'].includes(phase) && relics.some(([id])=>id===data.relic) ? data.relic : '',
    work: data?.work === 'repairs' ? 'repairs' : 'trade' };
}

export function equipEffect(scene, event) {
  const relic = scene.frontier?.relic;
  if (!relic) return;
  const power = scene.realm.path === relic && scene.progression.level >= 10 ? 2 : 1;
  if (event === 'counter' && relic === 'chrono') scene.player.stamina = Math.min(100,scene.player.stamina+10*power);
  if (event === 'kill' && relic === 'reaper') scene.player.heal(2*power);
  if (event === 'counter' && relic === 'smith') scene.player.addShoutCharge(6*power);
  if (event === 'combo' && relic === 'bard') scene.player.addShoutCharge(3*power);
  if (event === 'kill' && relic === 'mage') scene.player.stamina = Math.min(100,scene.player.stamina+4*power);
  if (event === 'counter' && relic === 'archer') scene.economy.addCoins(3*power);
  if (event === 'combo' && relic === 'druid') scene.player.heal(3*power);
  if (event === 'kill' && relic === 'scout') scene.economy.addCoins(2*power);
  if (event === 'counter' && relic === 'warden') scene.player.heal(4*power);
  if (event === 'combo' && relic === 'blade') scene.player.stamina = Math.min(100,scene.player.stamina+8*power);
}

function routeTarget(f) {
  if (f.phase === 'captain') return road(0.127);
  return road(f.phase === 'escort' ? f.t : stop);
}
function notify(scene, msg) {
  scene.campaign.ui.toast(msg, 'gold');
  scene.save();
}

function finish(scene, phase) {
  const f = scene.frontier;
  const target = routeTarget(f);
  if (scene.waypoint && Math.hypot(scene.waypoint.x-target.x,scene.waypoint.y-target.y)<4) scene.waypoint = null;
  f.phase = phase;
  f.relic = scene.realm.path || (phase === 'home' ? 'warden' : 'blade');
  notify(scene,'Caravana a salvo! Escolha sua relíquia no Diário • Fronteira.');
}

export function frontierKill(scene, enemy) {
  equipEffect(scene,'kill');
  const f = scene.frontier;
  if (!enemy.caravan || enemy.caravan !== f.phase) return;
  if (f.phase === 'captain') finish(scene,'watch');
  else if (f.phase === 'fight') {
    if (f.kills === 1) {
      f.phase = 'choice';
      notify(scene,'A estrada está livre. Decida o destino da caravana no Diário • Fronteira.');
    } else {
      f.kills = 1;
      notify(scene,'Emboscada • Falta um salteador.');
    }
  }
}

export function updateFrontier(scene, delta) {
  const f = scene.frontier;
  if (!scene.nextHonors || scene.time.now >= scene.nextHonors) {
    scene.nextHonors = scene.time.now + 1000;
    scene.realmStage = settlement(scene.camp.levels,scene.realm).stage;
    scene.honorProps ??= [];
    for (const [rank,kind,dx,dy] of honors) {
      if (rank > scene.realmStage || scene.honorProps[rank]) continue;
      const y = scene.camp.y+dy;
      const prop = scene.add.image(scene.camp.x+dx,y,'biome','village-'+kind).setOrigin(0.5,0.9).setDepth(y+4);
      prop.skipBillboard = true;
      scene.hudCamera.ignore(prop);
      scene.honorProps[rank] = prop;
    }
  }
  if (!['fight','captain','choice','escort'].includes(f.phase)) return;
  const goal = routeTarget(f);
  const distance = Math.hypot(scene.player.x-goal.x, scene.player.y-goal.y);
  if (f.phase === 'escort') {
    if (distance > 185) return;
    const tracking = scene.waypoint && Math.hypot(scene.waypoint.x-goal.x,scene.waypoint.y-goal.y)<4;
    f.t = Math.max(0, f.t - delta / 145000);
    if (tracking) scene.waypoint = road(f.t);
    if (f.t <= 0.009) finish(scene,'home');
    return;
  }
  if (distance > 260 || f.phase === 'choice') return;
  const captain = f.phase === 'captain';
  const count = scene.enemies.filter(e=>e.caravan===f.phase && e.active && !e.dead).length;
  for (let i=count; i<(captain ? 1 : 2-f.kills); i++) {
    const p = road((captain ? 0.127 : stop) + (i ? 0.003 : -0.003));
    const enemy = scene.enemyDirector.addEnemy('bandit',p.x,p.y,{elite:captain});
    enemy.isQuestEnemy = true;
    enemy.noFlee = true;
    enemy.perception = 550;
    enemy.caravan = f.phase;
    scene.effects.spawnSwirl(p.x,p.y,380);
  }
}

export function frontierAction(scene, action) {
  const f = scene.frontier;
  if (action === 'start' && f.phase === 'idle') f.phase = 'fight';
  else if (['escort','captain'].includes(action) && f.phase === 'choice') f.phase = action;
  else if (['trade','repairs'].includes(action) && scene.realmStage >= 1) f.work = action;
  else if (f.relic && relics.some(([id])=>id===action)) f.relic = action;
  else if (action !== 'track') return false;
  if (['start','track','escort','captain'].includes(action)) {
    scene.setWaypoint(routeTarget(f));
    return true;
  }
  scene.save();
  return false;
}

export function frontierPanel(scene) {
  const f = scene.frontier;
  const {name,stage} = settlement(scene.camp.levels,scene.realm);
  const btn = (id,label,active=false)=>`<button data-front="${id}" ${active?'disabled':''}>${active?'✓ ':''}${label}</button>`;
  const text = {
    idle:'Uma família de mercadores aguarda socorro na estrada oeste. Leve uma arma e provisões.',
    fight:`Derrote os dois salteadores na estrada oeste. ${f.kills}/2 derrotados.`,
    choice:'Escolha permanente. Acolher a família rende 6 moedas por dia. Derrotar o capitão recruta vigias que restauram 12 de durabilidade por dia.',
    escort:'Caminhe com a família até a praça. Ela espera se você se afastar.',
    captain:'O capitão se esconde mais a oeste. Vença o inimigo de elite para libertar os vigias.',
    home:'A família abriu uma rota de comércio. A vila recebe mais 6 moedas a cada amanhecer.',
    watch:'Os vigias protegem a vila e reparam 12 pontos por dia na construção mais danificada.'
  };
  const choices = f.phase==='idle' ? btn('start','Socorrer a caravana') : f.phase==='choice'
    ? btn('escort','Acolher a família') + btn('captain','Enfrentar o capitão') : f.relic ? '' : btn('track','Marcar destino');
  return `<section class="training"><h3>A caravana do poente</h3><p>${text[f.phase]}</p>${choices}
  <h3>Ofícios • ${name}</h3>${stage?`<p>Prioridade dos moradores ao amanhecer</p>${btn('trade','Feira • +'+stage*2+' moedas',f.work==='trade')}${btn('repairs','Oficina • +'+stage*6+' de reparo',f.work==='repairs')}`:'A partir de Povoado, organize a feira ou a oficina.'}
  <h3>Relíquia equipada</h3>${f.relic ? `<p>Use uma por vez. O efeito dobra no nível 10 com a classe correspondente.</p>
  <ol>${relics.map(([id,title,effect])=>`<li class="${id===f.relic?'done':''}"><div>${btn(id,title,id===f.relic)}<p>${PATHS.find(([key])=>key===id)[1]} • ${effect}.</p></div></li>`).join('')}</ol>` : 'Conclua a missão da caravana para abrir este espaço.'}</section>`;
}
