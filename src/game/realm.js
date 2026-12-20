import { CLASS_POWERS } from './ClassPowers.js';
import { MAX_DURABILITY } from '../data/buildings.js';
import { CAMP_POINT, ROADS, VILLAGES } from '../data/worldRegions.js';
import { VILLAGERS } from '../data/villagers.js';

const STAGES = [['Acampamento', 0], ['Povoado', 10], ['Vila', 18], ['Cidade', 30], ['Fortaleza', 44], ['Reino', 60]];
export const PATHS = [
  ['warden', 'Guarda', '+2 de defesa', 'Bastião', '+18 de vida', {defense:2}, {maxHealth:18}],
  ['blade', 'Duelista', '+3 de ataque', 'Espada real', '+8% de crítico', {attack:3}, {critChance:.08}],
  ['scout', 'Batedor', '+8% de velocidade', 'Andarilho', '+15% de resistência ao fogo', {speedPercent:.08}, {fireResistance:.15}],
  ['mage', 'Arcanista', '+2 de ataque', 'Piromante', '+20% de resistência ao fogo', {attack:2}, {fireResistance:.2}],
  ['archer', 'Arqueiro', '+7% de crítico', 'Olho de águia', '+2 de ataque', {critChance:.07}, {attack:2}],
  ['druid', 'Druida', '+15 de vida', 'Guardião do bosque', '+2 de defesa', {maxHealth:15}, {defense:2}],
  ['chrono', 'Cronomante', '+5% de velocidade', 'Vigia das eras', '+6% de crítico', {speedPercent:.05}, {critChance:.06}],
  ['reaper', 'Ceifador', '+2 de ataque', 'Arauto do eclipse', '+16 de vida', {attack:2}, {maxHealth:16}],
  ['smith', 'Ferreiro Rúnico', '+2 de defesa', 'Mestre da forja', '+2 de ataque', {defense:2}, {attack:2}],
  ['bard', 'Bardo', '+10 de vida', 'Voz do vale', '+8% de velocidade', {maxHealth:10}, {speedPercent:.08}]
];
const village = VILLAGES.find(v => v.id === 'vila-vale');
const [eastX,eastY] = ROADS[2].points[1];
const [southX,southY] = ROADS[3].points[1];
export const CLUES = [
  { x:eastX, y:eastY, title:'Investigue a saída leste', text:'A carroça de remédios sumiu. Lina viu uma roda solta na estrada do cânion.' },
  { x:village.x, y:village.y, title:'Visite a Aldeia da Colina Verde', text:'A roda tem tinta verde. As pegadas seguem para a aldeia ao sul da estrada.' },
  { x:southX, y:southY, title:'Siga a trilha até a estrada sul', text:'O cocheiro escondeu as caixas no caminho do porto. A escolta recebeu ordens falsas.' },
  { ...CAMP_POINT, title:'Volte à fogueira para reunir o conselho', text:'O selo da ordem é de um guarda da vila. A capitã pede que você decida o destino da carga.' }
];
export function realmState(saved = {}) {
  const step = Math.max(-1, Math.min(CLUES.length, Number.isInteger(saved?.step) ? saved.step : -1));
  return {
    path: PATHS.find(([id]) => saved?.path === id)?.[0] ?? '',
    day: Math.max(0, Math.floor(Number(saved?.day) || 0)), step,
    ending: step === CLUES.length && ['market','aid'].includes(saved.ending) ? saved.ending : ''
  };
}

export function settlement(levels, realm) {
  const score = Object.values(levels).reduce((a,b) => a + b, 0);
  const stage = STAGES.filter(([,min]) => min <= score).length - 1;
  const residents = VILLAGERS.filter(v => levels[v.building] >= v.level);
  const coins = stage * 2 + residents.length + (realm.ending === 'market' ? 8 : 0);
  return {stage, name:STAGES[stage][0], next:STAGES[stage+1], score, residents, coins};
}

export function realmBonuses(realm, level) {
  const path = PATHS.find(([id]) => id === realm?.path);
  const bonuses = { ...path?.[5], ...(level >= 10 && path?.[6]) };
  if (realm?.ending === 'aid') bonuses.maxHealth = (bonuses.maxHealth ?? 0) + 12;
  return bonuses;
}

function dailyIncome({coins,stage},f) {
  return coins + (f?.phase === 'home' ? 6 : 0) + (f?.work === 'trade' ? stage*2 : 0);
}

export function collectTribute(scene, day) {
  const {realm, camp, economy} = scene;
  if (!realm || day <= realm.day) return;
  realm.day = day;
  const { coins, stage } = settlement(camp.levels, realm);
  const f = scene.frontier;
  const income = dailyIncome({coins,stage}, f);
  if (income) economy.addCoins(income);
  const repair = (f?.phase === 'watch' ? 12 : 0) + (f?.work === 'repairs' ? stage*6 : 0);
  if (!repair) return;
  const d = camp.durability;
  const key = Object.keys(d).filter(k=>camp.isBuilt(k) && d[k]<MAX_DURABILITY).sort((a,b)=>d[a]-d[b])[0];
  if (key) {
    d[key] = Math.min(MAX_DURABILITY,d[key]+repair);
    camp.refreshVisuals();
  }
}

export function progressInvestigation(scene) {
  const { realm, player } = scene;
  const clue = CLUES[realm.step];
  if (!clue || Math.hypot(player.x - clue.x, player.y - clue.y) > 145) return;
  realm.step++;
  const next = CLUES[realm.step];
  if (scene.waypoint?.x === clue.x && scene.waypoint?.y === clue.y) {
    scene.waypoint = next ? {x:next.x, y:next.y} : null;
  }
  scene.campaign.ui.toast(next?.title ?? 'Carga recuperada! Decida o destino no Diário • Reino.', 'gold');
  scene.save();
}

export function councilAction(scene, action) {
  const {realm} = scene;
  if (action === 'track' && !realm.ending && realm.step < CLUES.length) {
    if (realm.step < 0) realm.step = 0;
    scene.setWaypoint(CLUES[realm.step]);
    return true;
  }
  if (PATHS.some(([id]) => id === action)) realm.path = action;
  else if (realm.step === CLUES.length && !realm.ending && ['aid','market'].includes(action)) realm.ending = action;
  else return false;
  scene.player.recalculateEquipment(scene.camp.equipment);
  scene.save();
  return false;
}

export function renderClasses(scene) {
  const {realm, progression} = scene;
  return `<section class="realm-paths class-picker"><h3>Escolha sua classe</h3>
    <p>Escolha entre 10 classes. Toque numa classe para equipar seu poder no 5º botão${scene.touch?.enabled ? '' : ' (tecla −)'}. Troque quando quiser. A recarga continua.</p>
    <div>${[...PATHS].reverse().map(([id,label,base,advanced,extra]) => {
      const power = CLASS_POWERS[id], current = realm.path === id;
      return `<button type="button" data-council="${id}" aria-pressed="${current}">
        <b>${current ? '✓ ' : ''}${label} · ${base}</b>
        <strong>${power.icon} ${power.name}</strong> · ${power.stamina} vigor · ${(power.cooldownMs/1000).toLocaleString('pt-BR')} s
        <small>${power.desc}</small>
        <small>${progression.level>=10 && current?'Ativo':'Nv. 10'} · ${advanced} · ${extra}</small></button>`;
    }).join('')}</div></section>`;
}

export function renderCouncil(scene) {
  const { realm } = scene;
  const town = settlement(scene.camp.levels, realm);
  const { name, score, next, residents } = town;
  const coins = dailyIncome(town,scene.frontier);
  const clue = CLUES[Math.max(0,realm.step)];
  const receipt = realm.ending === 'aid' ? 'A aldeia recebeu os remédios. A curandeira concedeu +12 de vida máxima.' :
    'Lina reabriu a rota mercante. O tesouro recebe mais 8 moedas por dia.';
  return `<div class="realm">
    <section><h3>${name} de Eldoria</h3>
      <p>${residents.length} moradores • Renda diária de ${coins} moedas</p>
      <progress max="${next?.[1] ?? 70}" value="${score}"></progress>
      <p>${next ? next[0] + ' em mais ' + (next[1]-score) + ' melhorias de prédios.' : 'O reino está consolidado.'}</p>
      <small>${residents.length ? residents.map(v => v.name.split(',')[0]).join(' • ') : 'Melhore um prédio até o nível 4 para receber os primeiros moradores.'}</small>
    </section>
    <section><h3>A carga desaparecida</h3>
      ${realm.ending ? '<p>' + receipt + '</p>' : clue ? `
      <p>${clue.text}</p><strong>${Math.max(0,realm.step)+1}/4 · ${clue.title}</strong>
      <button data-council="track">${realm.step < 0 ? 'Iniciar e marcar no mapa' : 'Marcar pista no mapa'}</button>` :
      `<p>A carga salva a aldeia ou reabre o comércio. Sua decisão é permanente.</p>
      <button data-council="aid">Entregar à aldeia · +12 de vida máxima</button>
      <button data-council="market">Financiar a caravana · +8 moedas/dia</button>`}
    </section>
    ${renderClasses(scene)}
  </div>`;
}
