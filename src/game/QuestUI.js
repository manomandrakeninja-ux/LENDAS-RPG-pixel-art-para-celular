import { legacyPanel, useLegacy } from './Mastery.js';
import { ROUTES } from '../data/valeRoutes.js';
import { POWERS } from '../data/activeSkills.js';
import { lifeAction, renderLife } from './ValeLife.js';
import { frontierAction, frontierPanel } from './Frontier.js';
import { trainingList, trainingPanel, claimTraining } from './Training.js';
import { councilAction, renderClasses, renderCouncil } from './realm.js';
import { keyLabel } from './Keybinds.js';
import { BUILDING_DEFS } from '../data/buildings.js';
import { FARM_CROPS, ANIMAL_PRODUCTS, FORGE_RECIPES } from '../data/buildingSystems.js';
import { CAMPAIGN_TITLE, CHAPTERS, LORE, MISSIONS, MISSIONS_BY_ID, NPCS, REGIONS, SEALS, SITES } from '../data/campaign.js';
import { SIDE_QUESTS, SideQuestState } from '../data/sideQuests.js';
import { CHAPTER_STORY, SPEAKERS } from '../data/story.js';
import { CAVES_BY_ID as DUNGEONS_BY_ID, REGION_INFO } from '../data/worldRegions.js';
import { SKILLS, SKILL_MAX_LEVEL, skillLevelForXp, skillXpForLevel } from '../data/skills.js';
import { ENEMY_TYPES } from '../data/enemies.js';
import { RESOURCE_TYPES } from './config.js';
import { resourceIconHtml, textureUrl } from './iconUrls.js';

const escapeHtml = (value) => String(value)
  .replaceAll('&', '&#38;').replaceAll('<', '&#60;').replaceAll('>', '&#62;').replaceAll('"', '&#34;');

// Nome legível de inimigos de missão (etiqueta) e de espécies.
const TAG_NAMES = Object.fromEntries(Object.values(SITES).flatMap((site) => [
  ...(site.enemies ? [[site.enemies.tag, site.enemies.name]] : []),
  ...(site.boss ? [[site.boss.tag, site.boss.name]] : [])
]));

const STATE_LABEL = { locked: 'BLOQUEADA', available: 'DISPONÍVEL', active: 'ATIVA', done: 'CONCLUÍDA' };

/** Interface da campanha: Diário, rastreador, diálogos, avisos e recompensas (HTML sobre o jogo). */
export class QuestUI {
  constructor(scene, campaign) {
    this.scene = scene;
    this.campaign = campaign;
    this.tab = 'campaign';
    this.chapter = null;
    this.selected = null;
    this.root = document.getElementById('game');
    this.build();
  }

  get state() {
    return this.campaign.state;
  }

  build() {
    const make = (tag, className, html = '') => {
      const element = document.createElement(tag);
      element.className = className;
      element.innerHTML = html;
      this.root.appendChild(element);
      return element;
    };
    this.tracker = make('aside', 'quest-tracker');
    this.tracker.tabIndex = 0;
    this.tracker.setAttribute('role', 'button');
    this.tracker.setAttribute('aria-label', 'Abrir diário de missões');
    this.tracker.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        this.toggleJournal();
      }
    });
    this.tracker.addEventListener('click', () => this.toggleJournal());
    this.toasts = make('div', 'quest-toasts');
    this.journal = make('section', 'quest-journal', '');
    this.journal.hidden = true;
    this.journal.setAttribute('role', 'dialog');
    this.journal.addEventListener('click', (event) => this.handleJournalClick(event));
    this.dialog = make('section', 'quest-dialog');
    this.dialog.hidden = true;
    this.reward = make('section', 'quest-reward');
    this.reward.hidden = true;
    this.chapterCard = make('section', 'quest-chapter');
    this.chapterCard.hidden = true;
    this.chapterCard.setAttribute('role', 'dialog');
    this.chapterCard.addEventListener('click', (event) => {
      if (event.target.closest('button')) this.closeChapter();
    });
    this.reward.addEventListener('click', (event) => {
      if (!event.target.closest('button')) return;
      this.closeReward();
    });
    // Impede que toques nos painéis de missão/diálogo atravessem para o canvas do jogo embaixo (iOS/mobile).
    this.stopDown = (event) => event.stopPropagation();
    for (const panel of [this.tracker, this.journal, this.dialog, this.reward, this.chapterCard]) {
      for (const type of ['pointerdown', 'mousedown', 'touchstart']) panel.addEventListener(type, this.stopDown);
    }
    this.handleSideQuestsEvent = () => {
      if (this.isOpen && this.tab === 'village') this.renderJournal();
    };
    window.addEventListener('lendas:sidequests', this.handleSideQuestsEvent);
    this.refreshTracker();
  }

  destroy() {
    window.removeEventListener('lendas:sidequests', this.handleSideQuestsEvent);
    for (const element of [this.tracker, this.toasts, this.journal, this.dialog, this.reward, this.chapterCard]) element?.remove();
  }

  /** Retorna a instância ativa de SideQuestState (do GameScene ou fallback local). */
  get sideQuests() {
    if (this.scene.sideQuests) return this.scene.sideQuests;
    this._fallbackSideQuests ??= new SideQuestState();
    return this._fallbackSideQuests;
  }

  /** Abre o Diário diretamente na aba "Vila" (Crônicas da Praça da Vila). */
  openVillageTab() {
    this.tab = 'village';
    this.toggleJournal(true);
  }

  get isOpen() {
    return !this.journal.hidden;
  }

  /** Diário, conversa ou tela de missão concluída abertos: o jogo pausa. */
  get isBlocking() {
    return !this.journal.hidden || !this.dialog.hidden || !this.reward.hidden || !this.chapterCard.hidden;
  }

  closeReward() {
    this.reward.hidden = true;
    const next = this.afterReward;
    this.afterReward = null;
    next?.();
  }

  /** Tela de abertura do capítulo: ilustração em pixel art, título e a história. */
  showChapter(number, { title = null, kicker = null, text = null, image = null, onClose = null } = {}) {
    const chapter = CHAPTERS[number - 1];
    const story = CHAPTER_STORY[number] ?? {};
    const art = `assets/story/${image ?? `capitulo-${number}`}.png`;
    this.chapterOnClose = onClose;
    this.chapterCard.innerHTML = `
      <div class="quest-chapter__card">
        <div class="quest-chapter__art"><img src="${art}" alt="" onerror="this.parentElement.hidden = true"></div>
        <div class="quest-chapter__text">
          <p class="quest-chapter__kicker">${escapeHtml(title ? kicker ?? '' : `CAPÍTULO ${number} • ${story.kicker ?? ''}`)}</p>
          <h2>${escapeHtml(title ?? chapter?.title ?? '')}</h2>
          <p>${escapeHtml(text ?? story.text ?? '')}</p>
          <button type="button" class="button--primary">CONTINUAR</button>
        </div>
      </div>`;
    this.chapterCard.hidden = false;
    this.reward.hidden = true;
    this.chapterCard.querySelector('button')?.focus({ preventScroll: true });
  }

  closeChapter() {
    if (this.chapterCard.hidden) return;
    this.chapterCard.hidden = true;
    const next = this.chapterOnClose;
    this.chapterOnClose = null;
    next?.();
  }

  // ---------- Textos ----------

  enemyName(target) {
    if (target === 'any') return 'criaturas';
    if (target === 'elite') return 'inimigos elite';
    return TAG_NAMES[target] ?? ENEMY_TYPES[target]?.name ?? target;
  }

  siteName(target) {
    return SITES[target]?.name ?? NPCS[target]?.name ?? target;
  }

  objectiveLabel(objective) {
    const item = (type) => RESOURCE_TYPES[type]?.label ?? type;
    const region = objective.region === 'noite' ? ' à noite' : objective.region ? ` (${REGIONS[objective.region]?.name})` : '';
    switch (objective.type) {
      case 'gather': return objective.target === 'wood'
        ? 'Cortar madeira em árvores e tocos'
        : `Obter ${item(objective.target)}`;
      case 'structure': return objective.target === 'chest' ? 'Abrir baús' : objective.target === 'mushroom' ? 'Colher cogumelos' : `Coletar ${objective.target}`;
      case 'kill': return `Derrotar ${this.enemyName(objective.target)}${region}`;
      case 'boss': return `Derrotar ${this.enemyName(objective.target)}`;
      case 'bossPhase': return `Levar ${this.enemyName(objective.target)} a ${Math.round(objective.ratio * 100)}% da vida`;
      case 'owns': return `Forjar ${FORGE_RECIPES[objective.target[0]]?.name ?? 'equipamento'}${objective.target.length > 1 ? ' (ou melhor)' : ''}`;
      case 'craft': return objective.target === 'torch' ? 'Fabricar tocha na Fogueira' : `Fabricar ${objective.target}`;
      case 'building': return `${BUILDING_DEFS[objective.target]?.name ?? objective.target} nível ${objective.level}`;
      case 'animal': return `Liberar: ${ANIMAL_PRODUCTS[objective.target]?.animal ?? objective.target} na Fazenda`;
      case 'plant': return `Plantar ${objective.target === 'any' ? 'sementes' : FARM_CROPS[objective.target]?.name ?? objective.target}`;
      case 'harvest': return `Colher ${objective.target === 'any' ? 'plantações' : FARM_CROPS[objective.target]?.name ?? objective.target}`;
      case 'buy': return 'Comprar no Mercado';
      case 'sell': return 'Vender no Mercado';
      case 'deliver': return `Entregar ${item(objective.target)}`;
      case 'reach': return `Chegar a: ${this.siteName(objective.target)}`;
      case 'interact': return `Investigar: ${this.siteName(objective.target)}`;
      case 'rescue': return `Resgatar: ${SITES[objective.target]?.name ?? objective.target}`;
      case 'talk': return `Conversar: ${this.siteName(objective.target)}`;
      case 'puzzle': return 'Ativar os pilares na ordem certa';
      case 'defend': return `Resistir no ${this.siteName(objective.target)} (segundos)`;
      case 'flag': return 'Preparação concluída';
      case 'seals': return 'Selos elementais';
      case 'choice': return 'Tomar a decisão final';
      case 'residents': return 'Moradores no acampamento';
      case 'level': return `Chegar ao nível ${objective.count}`;
      case 'delve': return `Alcançar o andar ${(objective.floor ?? 0) + 1}: ${DUNGEONS_BY_ID[objective.target]?.name ?? objective.target}`;
      default: return objective.type;
    }
  }

  rewardHtml(rewards = {}) {
    const chips = [];
    if (rewards.xp) chips.push(`<span class="quest-chip quest-chip--xp">+${rewards.xp} XP</span>`);
    if (rewards.coins) chips.push(`<span class="quest-chip">${resourceIconHtml(this.scene, 'coins', 16)}+${rewards.coins}</span>`);
    for (const [type, amount] of Object.entries(rewards.items ?? {})) {
      chips.push(`<span class="quest-chip">${resourceIconHtml(this.scene, type, 16)}${amount} ${escapeHtml(RESOURCE_TYPES[type]?.label ?? type)}</span>`);
    }
    return chips.join('');
  }

  // ---------- Rastreador ----------

  refreshTracker() {
    const state = this.state;
    const ctx = this.campaign.ctx;
    const tracked = state.tracked ? MISSIONS_BY_ID[state.tracked] : null;
    const available = state.availableMissions()[0];
    const touch = this.scene.touch?.enabled;
    const interact = touch ? 'Toque em COLETAR' : 'Pressione ' + keyLabel(this.scene.keybinds?.interact ?? 'KeyE');
    const first = tracked?.number === 1;
    const vale = this.scene.vale;
    const alt = tracked && vale && ROUTES[tracked.number];
    const alternate = alt && !vale.flags['classic'+tracked.number] && (!state.isComplete(tracked,ctx) || (tracked.number===160 && !vale.flags.valeRoute160));
    if (vale && (alternate || vale.secrets.track())) {
      const target = this.campaign.trackedTarget();
      const secret = vale.secrets.track();
      const cave=this.scene.regionWorld?.underground;
      const inAbyss=cave?.cave==='abismo-brasa';
      const stairs=alt?.floor!=null && (!inAbyss || cave.floor!==alt.floor);
      const defending=!secret && vale.trials.running && alt.kind==='protect';
      const action = target?.name==='Voltar à superfície'||target?.name?.startsWith('Voltar •') ? target.name : defending ? (vale.trials.cart?'Defenda a carroça':alt.number===156?'Defenda o altar':'Defenda a bandeira') : secret ? secret.name : first && !touch ? 'Acenda a fogueira com Raio' : stairs ? (target?.name||'Abismo')+' → andar '+(alt.floor+1)
        : vale.trials.running ? target?.name || alt.hint : alt.hint;
      const route = defending ? 'Inimigos restantes • '+vale.trials.guards.filter(e=>e.active && !e.dead).length :
        target && target.distance>70 ? target.direction+' • '+target.steps+' passos' : touch ? 'Toque no botão de ação' : interact;
      this.tracker.innerHTML = '<p class="quest-tracker__kicker">'+(secret?'Mapa da Lua':inAbyss?'Abismo • andar '+(cave.floor+1)+'/4':'Capítulo '+tracked.chapter)+'</p>'+
        '<h3>'+escapeHtml(secret?'Véu da Lua':alt.title)+'</h3><p class="quest-short">'+escapeHtml(defending ? route : target?.distance>75 ? route+' · '+action : action)+'</p>'+
        '<p class="quest-tracker__route">'+escapeHtml(action+' · '+route)+'</p>';
      return;
    }
    if (!tracked) {
      this.tracker.innerHTML = available
        ? `<p class="quest-tracker__kicker">Capítulo ${available.chapter} • nova missão</p><h3>${escapeHtml(this.scene.vale?.nextTitle(available) ?? available.title)}</h3><p class="quest-tracker__hint">${touch ? 'Toque para aceitar' : 'L ou clique para aceitar'}</p>`
        : `<p class="quest-tracker__kicker">${escapeHtml(CAMPAIGN_TITLE)}</p><h3>Campanha concluída</h3><p class="quest-tracker__hint">Diário e diárias</p>`;
      return;
    }
    let currentStep = '';
    const lines = tracked.objectives.map((objective, index) => {
      const value = state.objectiveValue(tracked, index, ctx);
      const count = objective.count ?? 1;
      const done = value >= count;
      if (!done && !currentStep) {
        const label = tracked.number === 3 && index === 0 ? 'Forje a Espada Simples' : this.objectiveLabel(objective);
        currentStep = label + (count > 1 ? ' ' + Math.floor(value) + '/' + count : '');
      }
      return `<li class="${done ? 'is-done' : ''}">${done ? '✔' : '•'} ${escapeHtml(this.objectiveLabel(objective))} <b>${Math.floor(value)}/${count}</b></li>`;
    }).join('');
    const ready = state.isComplete(tracked, ctx);
    const target = this.campaign.trackedTarget();
    const route = target
      ? `<p class="quest-tracker__route">${target.steps <= 5 ? 'Você chegou' : `Rumo ${target.direction} • ${target.steps} passos`}: ${escapeHtml(target.name)}</p>`
      : '';
    this.tracker.innerHTML = `
      <p class="quest-tracker__kicker">Capítulo ${tracked.chapter} • missão ${tracked.number}/${MISSIONS.length}</p>
      <h3>${escapeHtml(tracked.title)}</h3>
      ${first && !ready ? '<p class="quest-tracker__guide">Siga a bússola até um toco. ' + escapeHtml(interact) + ' para pegar a madeira.</p>' : ''}
      <p class="quest-short">${ready ? 'Entregar • ' + escapeHtml(NPCS[tracked.npc]?.name ?? 'Diário') : first ? 'Madeira ' + Math.min(5, state.objectiveValue(tracked, 0, ctx)) + '/5 · ' + (target?.distance < 58 ? 'Coletar' : 'Siga a seta') : escapeHtml(currentStep || tracked.title)}${!first && target?.distance>70?' · '+target.direction+' '+target.steps+' passos':''}</p>
      <ul>${lines}</ul>
      ${route}
      ${ready ? `<p class="quest-tracker__ready">Pronta! Entregue a ${escapeHtml(NPCS[tracked.npc]?.name ?? 'pelo Diário')}</p>` : ''}`;
  }

  // ---------- Diário ----------

  toggleJournal(force) {
    const open = force ?? this.journal.hidden;
    const changed = this.journal.hidden === open;
    this.journal.hidden = !open;
    if (changed) {
      if (open) this.scene.audio?.playMenuOpen?.();
      else this.scene.audio?.playMenuClose?.();
    }
    if (open) {
      const focus = this.state.tracked ?? this.state.currentMission?.id ?? MISSIONS[MISSIONS.length - 1].id;
      this.selected ??= focus;
      this.chapter ??= MISSIONS_BY_ID[this.selected]?.chapter ?? 1;
      this.renderJournal();
    }
  }

  refresh() {
    this.refreshTracker();
    if (this.isOpen) this.renderJournal();
  }

  renderPowers() {
    const level = this.scene.progression.level;
    const skills = this.scene.activeSkills.state;
    const cards = POWERS.map(power => {
      const ready = skills.unlocked(power.id,level);
      const current = ready && skills.skillAt(power.slot,level) === power;
      const key = this.scene.touch.enabled ? 'Botão ' + (power.slot+1) : 'Tecla ' + power.key;
      return `<li class="${current?'done':''}"><div><strong>${power.icon} ${power.name}</strong>
        <p>${key} • ${power.stamina} vigor • ${(power.cooldownMs/1000).toLocaleString('pt-BR')} s</p>
        <p>${power.desc} ${({chain:'Ativa mecanismos e reacende a praça.',nova:'Congela a água e rompe a armadura do Golem.',fireball:'Queima espinhos.',burst:'O vento remove escombros.',heal:'A natureza ergue pontes de raízes.',ward:'A sombra abre passagens pelo véu.'})[power.id] ?? ''}</p>
        <button data-power="${power.id}" ${!ready || current?'disabled':''}>${current?'Equipado':ready?'Equipar':'Nível '+power.unlockLevel}</button></div></li>`;
    }).join('');
    return `<section class="training"><h3>Poderes</h3><p>Toque no nome do poder na barra para usá-lo. A barra troca Raio por Fogo no nível 3 e Gelo por Muralha no nível 5. Você pode equipar os anteriores aqui. Raio e Gelo precisam de inimigos ou mecanismos por perto. Poderes do mesmo botão compartilham a recarga. O 5º botão usa o poder da sua classe.</p><ol>${cards}</ol></section>`;
  }

  renderJournal() {
    const state = this.state;
    const current = state.currentChapter;
    const sideCtx = this.scene.sideQuestContext?.() ?? this.campaign.ctx;
    const sideGroups = this.sideQuests.listByStatus(sideCtx);
    const villageBadge = sideGroups.ready.length > 0 ? ' ?' : sideGroups.available.length > 0 ? ' !' : '';
    const tabs = [
      ['campaign', 'Campanha'], ['powers', 'Poderes'], ['classes', 'Classes'], ['legacy','Legado'], ['vale', 'Vale Vivo'],
      ['realm', 'Reino'],
      ['training', this.scene.training?.claimed ? 'Guia' : 'Guia ' + trainingList(this.scene).filter(([done])=>done).length + '/6'],
      ['frontier', 'Fronteira'],
      ['life', 'Eventos'], ['workshop', 'Ofícios'],
      ['village', `Vila${villageBadge}`],
      ['daily', 'Diárias'],
      ['discoveries', 'Descobertas'],
      ['records', 'Registros']
    ]
      .map(([id, label]) => `<button type="button" data-q-tab="${id}" aria-selected="${this.tab === id}">${label}</button>`).join('');
    let body = '';
    if (this.tab === 'campaign') body = this.renderCampaign(current);
    else if (this.tab === 'life' || this.tab === 'workshop') body = renderLife(this.scene, this.tab === 'workshop');
    else if (this.tab === 'legacy') body = legacyPanel(this.scene);
    else if (this.tab === 'vale') body = this.scene.vale.panel();
    else if (this.tab === 'classes') body = `<div class="realm">${renderClasses(this.scene)}</div>`;
    else if (this.tab === 'powers') body = this.renderPowers();
    else if (this.tab === 'frontier') body = frontierPanel(this.scene);
    else if (this.tab === 'training') body = trainingPanel(this.scene);
    else if (this.tab === 'realm') body = renderCouncil(this.scene);
    else if (this.tab === 'village') body = this.renderVillageQuests(sideGroups);
    else if (this.tab === 'daily') body = this.renderDaily();
    else if (this.tab === 'discoveries') body = this.renderDiscoveries();
    else body = this.renderRecords();
    this.journal.innerHTML = `
      <div class="quest-journal__window">
        <header class="quest-journal__header">
          <img class="pixel-icon" src="${textureUrl(this.scene, 'hud-journal')}" width="48" height="48" alt="">
          <div>
            <p class="quest-journal__kicker">LENDAS RPG • ${escapeHtml(CAMPAIGN_TITLE)}</p>
            <h2>Diário de Missões</h2>
            <p class="quest-journal__progress">Capítulo ${current}: ${escapeHtml(CHAPTERS[current - 1].title)} • ${state.completedCount}/${MISSIONS.length} concluídas</p>
          </div>
          <button type="button" class="panel-close" data-q-close>FECHAR</button>
        </header>
        <nav class="quest-journal__tabs">${tabs}<button type="button" data-q-bestiary>Bestiário</button><button type="button" data-q-ach>Conquistas</button></nav>
        <div class="quest-journal__body">${body}</div>
      </div>`;
    const tabsBar = this.journal.querySelector('.quest-journal__tabs');
    const selected = tabsBar?.querySelector('[aria-selected=true]');
    if (selected && tabsBar.scrollWidth > tabsBar.clientWidth) {
      const left = selected.getBoundingClientRect().left - tabsBar.getBoundingClientRect().left;
      tabsBar.scrollLeft = left - (tabsBar.clientWidth - selected.offsetWidth) / 2;
    }
  }

  renderCampaign(current) {
    const state = this.state;
    const chapters = CHAPTERS.map((chapter) => `
      <button type="button" data-q-chapter="${chapter.number}" aria-selected="${this.chapter === chapter.number}" ${chapter.number > current ? 'disabled' : ''}>
        ${chapter.number}
      </button>`).join('');
    const list = MISSIONS.filter((mission) => mission.chapter === this.chapter).map((mission) => {
      const status = state.stateOf(mission.id);
      return `
        <button type="button" class="quest-item quest-item--${status}" data-q-mission="${mission.id}" aria-selected="${this.selected === mission.id}" ${status === 'locked' ? 'disabled' : ''}>
          <span class="quest-item__number">${mission.number}</span>
          <span class="quest-item__title">${status === 'locked' ? '???' : escapeHtml(mission.title)}</span>
          <span class="quest-item__state">${STATE_LABEL[status]}</span>
        </button>`;
    }).join('');
    return `
      <div class="quest-campaign">
        <div class="quest-campaign__list">
          <div class="quest-chapters" aria-label="Capítulos">${chapters}</div>
          <p class="quest-chapter-title">${escapeHtml(CHAPTERS[this.chapter - 1].title)}</p>
          ${list}
        </div>
        <div class="quest-campaign__detail">${this.renderDetail()}</div>
      </div>`;
  }

  renderDetail() {
    const mission = MISSIONS_BY_ID[this.selected];
    if (!mission) return '<p>Escolha uma missão.</p>';
    const state = this.state;
    const status = state.stateOf(mission.id);
    if (status === 'locked') return '<p>Conclua as missões anteriores para liberar esta.</p>';
    const ctx = this.campaign.ctx;
    const npc = NPCS[mission.npc];
    const objectives = mission.objectives.map((objective, index) => {
      const value = status === 'done' ? objective.count ?? 1 : state.objectiveValue(mission, index, ctx);
      const count = objective.count ?? 1;
      const ratio = Math.min(1, value / count);
      return `
        <li class="${ratio >= 1 ? 'is-done' : ''}">
          <span>${escapeHtml(this.objectiveLabel(objective))}</span>
          <b>${Math.floor(value)}/${count}</b>
          <i style="--progress:${Math.round(ratio * 100)}%"></i>
        </li>`;
    }).join('');
    const canTurnIn = state.canTurnIn(mission.id, ctx);
    const buttons = [
      status === 'available' ? `<button type="button" class="button--primary" data-q-accept="${mission.id}">ACEITAR MISSÃO</button>` : '',
      canTurnIn ? `<button type="button" class="button--primary" data-q-turnin="${mission.id}">ENTREGAR E RECEBER</button>` : '',
      status === 'active' && state.tracked !== mission.id ? `<button type="button" data-q-track="${mission.id}">RASTREAR</button>` : ''
    ].join('');
    return `
      <article class="quest-detail">
        <div class="quest-detail__head">
          ${npc ? `<img class="pixel-icon quest-portrait" src="${textureUrl(this.scene, `npc-${mission.npc}-0`)}" alt="">` : ''}
          <div>
            <p class="quest-detail__kicker">Missão ${mission.number} • ${escapeHtml(REGIONS[mission.region]?.name ?? '')} • ${STATE_LABEL[status]}</p>
            <h3>${escapeHtml(mission.title)}</h3>
            ${npc ? `<p class="quest-detail__npc">${escapeHtml(npc.name)}</p>` : ''}
          </div>
        </div>
        <p class="quest-detail__text">${escapeHtml(this.scene.touch?.enabled ? mission.description.replace(/com E\b/g, 'pelo botão de ação') : mission.description)}</p>
        ${ROUTES[mission.number] && status==='active' ? '<div class="realm"><section class="realm-paths"><h3>'+escapeHtml(ROUTES[mission.number].title)+'</h3><p>'+escapeHtml(ROUTES[mission.number].hint)+'</p><button data-vale="story">'+(state.flags['classic'+mission.number]?'Seguir aventura':'Seguir pedido original')+'</button></section></div>' : ''}
        <h4>${ROUTES[mission.number]?'Pedido original':'Objetivos'}</h4>
        <ul class="quest-objectives">${objectives}</ul>
        <h4>Recompensas</h4>
        <div class="quest-rewards">${this.rewardHtml(mission.rewards)}</div>
        <div class="quest-actions">${buttons}</div>
      </article>`;
  }

  /** Aba Vila: Crônicas da Praça da Vila (6 missões secundárias com Boticária Lívia, Lina Mercadora, Vigia e Durn). */
  renderVillageQuests(groups) {
    const side = this.sideQuests;
    const ctx = this.scene.sideQuestContext?.() ?? this.campaign.ctx;
    const data = groups ?? side.listByStatus(ctx);
    const doneCount = side.completedCount;
    const total = SIDE_QUESTS.length;
    const cards = data.all.map((entry) => {
      const { quest, npc, status, objectives, canClaim } = entry;
      const locked = status === 'locked';
      const portraitKey = npc?.portraitNpc ? `npc-${npc.portraitNpc}-0` : '';
      const portraitSrc = portraitKey ? textureUrl(this.scene, portraitKey) : '';
      const statusText = canClaim ? 'PRONTA!' : STATE_LABEL[status] ?? status.toUpperCase();
      const objRows = objectives.map((obj) => {
        const pct = Math.round(Math.min(1, obj.value / Math.max(1, obj.count)) * 100);
        return `
          <li class="${obj.done ? 'is-done' : ''}">
            <span>${escapeHtml(this.objectiveLabel(obj))}</span>
            <b>${Math.floor(obj.value)}/${obj.count}</b>
            <i style="--progress:${pct}%"></i>
          </li>`;
      }).join('');
      let actionHtml = '';
      if (status === 'available') {
        actionHtml = `<button type="button" class="button--primary" data-sq-accept="${quest.id}">ACEITAR CRÔNICA</button>`;
      } else if (canClaim) {
        actionHtml = `<button type="button" class="button--primary" data-sq-claim="${quest.id}">ENTREGAR E RECEBER</button>`;
      } else if (status === 'active') {
        actionHtml = '<span class="quest-chip">EM ANDAMENTO</span>';
      } else if (status === 'done') {
        actionHtml = '<span class="quest-chip">✔ CONCLUÍDA</span>';
      } else {
        actionHtml = '<span class="quest-chip">CONCLUA A ANTERIOR</span>';
      }
      return `
        <article class="quest-detail quest-village-card quest-village-card--${canClaim ? 'ready' : status} ${status === 'done' ? 'is-claimed' : ''}">
          <div class="quest-detail__head">
            ${portraitSrc ? `<img class="pixel-icon quest-portrait" src="${portraitSrc}" alt="">` : ''}
            <div>
              <p class="quest-detail__kicker">Crônica #${quest.order}/${total} • ${escapeHtml(statusText)}</p>
              <h3>${locked ? '???' : escapeHtml(quest.title)}</h3>
              ${npc ? `<p class="quest-detail__npc">${escapeHtml(npc.name)} — ${escapeHtml(npc.role)}</p>` : ''}
            </div>
          </div>
          ${locked
            ? '<p class="quest-detail__text">Conclua a crônica anterior da praça para desbloquear esta história.</p>'
            : `<p class="quest-detail__text">${escapeHtml(quest.description)}</p>
               <ul class="quest-objectives">${objRows}</ul>
               <div class="quest-rewards">${this.rewardHtml(quest.rewards)}</div>`}
          <div class="quest-actions">${actionHtml}</div>
        </article>`;
    }).join('');
    return `
      <p class="quest-chapter-title">Crônicas da Praça da Vila • ${doneCount}/${total} concluídas</p>
      <div class="quest-daily-grid">${cards}</div>`;
  }

  renderDaily() {
    const state = this.state;
    if (!state.dailiesUnlocked) return '<p class="quest-empty">As missões diárias são liberadas depois da missão 10 (O Uivo do Primeiro Monstro).</p>';
    const ctx = this.campaign.ctx;
    const rows = state.daily.list.map((daily, index) => {
      const template = state.dailyTemplate(daily);
      const value = state.dailyValue(daily, ctx);
      const count = template.objective.count;
      return `
        <article class="quest-detail quest-daily ${daily.rewarded ? 'is-claimed' : ''}">
          <h3>${escapeHtml(template.title)}</h3>
          <ul class="quest-objectives"><li class="${value >= count ? 'is-done' : ''}"><span>${escapeHtml(this.objectiveLabel(template.objective))}</span><b>${Math.min(value, count)}/${count}</b><i style="--progress:${Math.round(Math.min(1, value / count) * 100)}%"></i></li></ul>
          <div class="quest-rewards">${this.rewardHtml(template.rewards)}</div>
          <div class="quest-actions">${daily.rewarded ? '<span class="quest-chip">RECEBIDA</span>' : `<button type="button" class="button--primary" data-q-daily="${index}" ${state.canClaimDaily(index, ctx) ? '' : 'disabled'}>RECEBER</button>`}</div>
        </article>`;
    }).join('');
    return `<p class="quest-chapter-title">Dia ${state.daily.day} • renovam a cada amanhecer</p><div class="quest-daily-grid">${rows}</div>`;
  }

  renderRecords() {
    const state = this.state;
    const seals = Object.entries(SEALS).map(([id, seal]) => `
      <div class="quest-seal ${state.seals.includes(id) ? 'is-found' : ''}">
        <img class="pixel-icon" src="${textureUrl(this.scene, `resource-code-${seal.icon}`) || ''}" width="40" height="40" alt="">
        <span>${escapeHtml(seal.name)}</span>
      </div>`).join('');
    const npcs = Object.keys(NPCS).filter((id) => this.campaign.npcInCamp(id)).map((id) => `
      <div class="quest-npc"><img class="pixel-icon" src="${textureUrl(this.scene, `npc-${id}-0`)}" alt=""><span>${escapeHtml(NPCS[id].name)}</span></div>`).join('');
    const lore = state.lore.map((key) => LORE[key]).filter(Boolean).map((entry) => `
      <article class="quest-lore"><h4>${escapeHtml(entry.title)}</h4><p>${escapeHtml(entry.text)}</p></article>`).join('') || '<p class="quest-empty">Nenhum registro ainda.</p>';
    // Skills por uso: barras de progresso treinadas em combate (Lâmina, Arco, Esquiva, Bloqueio).
    const skills = Object.entries(SKILLS).map(([key, def]) => {
      const xp = this.scene.skills?.xp?.[key] ?? 0;
      const level = skillLevelForXp(xp);
      const maxed = level >= SKILL_MAX_LEVEL;
      const current = skillXpForLevel(level);
      const next = skillXpForLevel(level + 1);
      const pct = maxed ? 100 : Math.min(100, Math.round(((xp - current) / Math.max(1, next - current)) * 100));
      return `<div class="quest-skill">
        <span class="quest-skill__name">${def.icon} ${def.name} <b>Nv ${level}${maxed ? ' (MÁX)' : ''}</b></span>
        <div class="quest-skill__bar"><i style="width:${pct}%"></i></div>
        <small>${def.desc}</small>
      </div>`;
    }).join('');
    return `
      <h4 class="quest-section">Skills — treinam com o uso em combate</h4>
      <div class="quest-daily-grid">${skills}</div>
      <h4 class="quest-section">Selos elementais (${state.seals.length}/5)</h4>
      <div class="quest-seals">${seals}</div>
      <h4 class="quest-section">Moradores • ${state.residents + 1} no acampamento${state.choice ? ` • Decisão: ${{ restore: 'restaurar o guardião', destroy: 'destruir o Golem', free: 'libertar o Coração' }[state.choice]}` : ''}</h4>
      <div class="quest-npcs">${npcs}</div>
      ${state.currentChapter >= 5 ? (() => {
        const secret = state.secretProgress();
        return `<p class="quest-secret">${secret.unlocked ? 'Tudo foi descoberto. Na Última Escolha haverá outro caminho.' : 'Algo ainda está incompleto…'} Memórias do rei ${secret.echoes}/${secret.totals.echoes} • Laços ${secret.bonds}/${secret.totals.bonds} • Provas do Eclipse ${secret.evidence}/${secret.totals.evidence}</p>`;
      })() : ''}
      <h4 class="quest-section">Capítulos</h4>
      <div class="quest-chapters-list">${CHAPTERS.filter((chapter) => chapter.number <= state.currentChapter).map((chapter) => `
        <button type="button" data-q-story="${chapter.number}">${chapter.number}. ${escapeHtml(chapter.title)}</button>`).join('')}</div>
      <h4 class="quest-section">Registros da história</h4>
      ${lore}`;
  }

  /** Aba Descobertas: regiões e locais já visitados no mundo grande (com cor da região). */
  renderDiscoveries() {
    const discovered = this.scene.regionWorld?.discovered ?? new Set();
    const regionKeys = Object.keys(REGION_INFO).filter((key) => key !== 'caverna' && key !== 'mar');
    const regions = regionKeys
      .filter((key) => discovered.has(key))
      .map((key) => {
        const info = REGION_INFO[key];
        return `<article class="quest-lore quest-discovery" style="border-left:4px solid ${info.color}">
          <h4>${escapeHtml(info.name)}</h4>
          <p>Nível ${escapeHtml(info.levels)}${info.banner ? ` — ${escapeHtml(info.banner)}` : ''}</p>
        </article>`;
      }).join('');
    const renderer = this.scene.ui?.mapRenderer;
    const pois = (this.scene.regionWorld?.features ?? [])
      .filter((feature) => (feature.type === 'cave' || feature.type === 'dock') && (!renderer || renderer.isExplored(feature.x, feature.y)))
      .map((feature) => `<li>${feature.cave ? `${feature.cave.tower ? '🏰' : '🕳️'} ${escapeHtml(feature.cave.name)}` : `⚓ ${escapeHtml(feature.dock.name)}`}</li>`)
      .join('');
    const found = regionKeys.filter((key) => discovered.has(key)).length;
    return `
      <h4 class="quest-section">Regiões descobertas (${found}/${regionKeys.length}) — cada nova região vale +30 XP</h4>
      <div class="quest-daily-grid">${regions || '<p class="quest-empty">Explore o mundo para descobrir regiões novas.</p>'}</div>
      <h4 class="quest-section">Locais descobertos • selecione o anel dourado no mapa para viajar</h4>
      <ul class="quest-poi-list">${pois || '<p class="quest-empty">Nenhum local marcado ainda.</p>'}</ul>`;
  }

  handleJournalClick(event) {
    const button = event.target.closest('button');
    if (!button || button.disabled) return;
    const data = button.dataset;
    if (data.legacy) return useLegacy(this,data.legacy);
    if (data.vale) {
      this.scene.vale.command(data.vale);
      this.renderJournal();
      return;
    }
    if (data.training) {
      if (claimTraining(this.scene)) this.scene.audio?.playCollect?.();
      this.renderJournal();
      return;
    }
    if (data.power) {
      if (this.scene.activeSkills.state.equip(data.power, this.scene.progression.level)) this.scene.save();
      const top = this.journal.querySelector('.quest-journal__body').scrollTop;
      this.renderJournal();
      this.journal.querySelector('.quest-journal__body').scrollTop = top;
      return;
    }
    if (data.council && this.tab === 'classes') {
      councilAction(this.scene,data.council);
      this.toggleJournal(false);
      this.scene.ui.showMessage(this.scene.activeSkills.classPowers.skill.name + ' no 5º botão!');
      return;
    }
    if (data.council || data.front || data.life) {
      if (data.life ? lifeAction(this.scene, data.life) : data.front ? frontierAction(this.scene,data.front) : councilAction(this.scene, data.council)) this.toggleJournal(false);
      else {
        const top = this.journal.querySelector('.quest-journal__body').scrollTop;
        this.renderJournal();
        this.journal.querySelector('.quest-journal__body').scrollTop = top;
      }
      return;
    }
    if ('qClose' in data) { this.toggleJournal(false); return; }
    if ('qAch' in data) { this.toggleJournal(false); this.scene.achievements?.open(); return; }
    if ('qBestiary' in data) {
      // Bestiário: fecha o diário e abre o painel dos monstros.
      this.toggleJournal(false);
      this.scene.bestiaryPanel?.open();
      return;
    }
    if (data.qStory) {
      // Rever a abertura de um capítulo: fecha o diário e reabre depois.
      this.toggleJournal(false);
      this.showChapter(Number(data.qStory), { onClose: () => this.toggleJournal(true) });
      return;
    }
    if (data.qTab) { this.scene.audio?.playClick?.(); this.tab = data.qTab; }
    if (data.qChapter) {
      this.chapter = Number(data.qChapter);
      this.selected = MISSIONS.find((mission) => mission.chapter === this.chapter && this.state.stateOf(mission.id) !== 'locked')?.id ?? this.selected;
    }
    if (data.qMission) this.selected = data.qMission;
    if (data.qAccept) this.campaign.accept(data.qAccept);
    if (data.qTurnin) this.campaign.turnIn(data.qTurnin);
    if (data.qTrack) this.state.tracked = data.qTrack;
    if (data.qDaily) this.campaign.claimDaily(Number(data.qDaily));
    if (data.sqAccept) {
      this.scene.audio?.playClick?.();
      const res = this.scene.acceptSideQuest?.(data.sqAccept);
      if (res === undefined) this.sideQuests.accept(data.sqAccept);
      else if (res?.message) this.toast(res.message, 'gold');
    }
    if (data.sqClaim) {
      this.scene.audio?.playClick?.();
      const ctx = this.scene.sideQuestContext?.() ?? this.campaign.ctx;
      const res = this.scene.claimSideQuest?.(data.sqClaim);
      if (res === undefined) this.sideQuests.claim(data.sqClaim, ctx);
      else if (res?.message) this.toast(res.message, 'gold');
    }
    this.refresh();
  }

  // ---------- Diálogo ----------

  /** Caixa de diálogo com retrato. options: [{label, action, primary?, disabled?}] */
  dialogue(npcId, text, options = [], { title = null, keepOpen = false } = {}) {
    const npc = npcId ? NPCS[npcId] ?? SPEAKERS[npcId] : null;
    const portrait = npc ? textureUrl(this.scene, `npc-${npcId}-0`) : '';
    if (this.scene.touch?.enabled) text = text.replace(/com E\b/g, 'pelo botão de ação');
    this.dialogOptions = options;
    this.dialog.innerHTML = `
      <div class="quest-dialog__box">
        ${portrait ? `<img class="pixel-icon quest-portrait quest-portrait--big" src="${portrait}" alt="">` : ''}
        <div class="quest-dialog__text">
          <h3>${escapeHtml(npc?.name ?? title ?? 'Eldoria')}</h3>
          <p>${escapeHtml(text)}</p>
          <div class="quest-actions">
            ${options.map((option, index) => `<button type="button" class="${option.primary ? 'button--primary' : ''}" data-dialog="${index}" ${option.disabled ? 'disabled' : ''}>${escapeHtml(option.label)}</button>`).join('')}
          </div>
        </div>
      </div>`;
    this.dialog.hidden = false;
    this.dialog.querySelector('button:not(:disabled)')?.focus({preventScroll:true});
    this.dialog.onclick = (event) => {
      const button = event.target.closest('button[data-dialog]');
      if (!button || button.disabled) return;
      const option = this.dialogOptions[Number(button.dataset.dialog)];
      if (!keepOpen || option?.label === 'SAIR') this.dialog.hidden = true;
      option?.action?.();
      if (keepOpen && option?.label === 'SAIR') this.dialog.hidden = true;
    };
  }

  closeDialogue() {
    this.dialog.hidden = true;
  }

  // ---------- Avisos e recompensa ----------

  /** Aviso em fila: no máximo 2 na tela; os outros esperam a vez (nada de 4 "Novo morador" empilhados). */
  toast(text, tone = '') {
    this.toastQueue ??= [];
    const visible = [...this.toasts.children].filter((el) => !el.classList.contains('is-leaving'));
    if (visible.some((el) => el.textContent === text) || this.toastQueue.some((t) => t.text === text)) return;
    if (visible.length >= 2) { this.toastQueue.push({ text, tone }); return; }
    const item = document.createElement('div');
    item.className = `quest-toast ${tone ? `quest-toast--${tone}` : ''}`;
    item.textContent = text;
    this.toasts.appendChild(item);
    window.setTimeout(() => item.classList.add('is-leaving'), 2600);
    window.setTimeout(() => {
      item.remove();
      const next = this.toastQueue.shift();
      if (next) this.toast(next.text, next.tone);
    }, 3200);
  }

  showReward(mission, rewards, lore) {
    this.reward.innerHTML = `
      <div class="quest-reward__card">
        <p class="quest-reward__kicker">MISSÃO CONCLUÍDA • ${mission.number}/${MISSIONS.length}</p>
        <h2>${escapeHtml(mission.title)}</h2>
        ${mission.outro ? `<p class="quest-reward__text">${escapeHtml(mission.outro)}</p>` : ''}
        ${lore ? `<p class="quest-reward__lore"><b>${escapeHtml(lore.title)}:</b> ${escapeHtml(lore.text)}</p>` : ''}
        <div class="quest-rewards">${this.rewardHtml(rewards)}</div>
        <button type="button" class="button--primary">CONTINUAR</button>
      </div>`;
    this.reward.hidden = false;
    this.reward.querySelector('button')?.focus({ preventScroll: true });
  }
}
