// Crônicas da Praça da Vila — cadeia opcional de missões secundárias de fronteira.
// Inspirada na praça medieval (Boticária Lívia, Lina Mercadora, Vigia da Ordem,
// Guardião de Durn, Velho Abeto e Portal Rúnico). Lógica pura (roda no Node e no browser),
// 100% compatível com o esquema de objetivos de CampaignState e com saves antigos.

export const SIDE_QUEST_VERSION = 1;

export const SIDE_QUEST_NPCS = Object.freeze({
  boticaLivia: Object.freeze({
    id: 'boticaLivia',
    name: 'Boticária Lívia',
    role: 'Boticária da Vila',
    portraitNpc: 'curandeira',
    lines: Object.freeze([
      'O telhado da botica precisa de telhas novas, mas nunca deixo faltar tônico para quem guarda a praça.',
      'Ervas colhidas antes do entardecer mantêm o cheiro doce e dobram a força da mistura.',
      'Desde que o Arco Dourado voltou a zumbir perto do poço, as flores da mata brilham mais à noite.'
    ])
  }),
  mercadoraLina: Object.freeze({
    id: 'mercadoraLina',
    name: 'Lina Mercadora',
    role: 'Mercadora da Feira',
    portraitNpc: 'mercador',
    lines: Object.freeze([
      'Maçãs frescas, tecidos resistentes e histórias de todas as estradas de Eldoria!',
      'Os bandidos do Capitão Malcor andam cobrando pedágio perto da Vila do Velho Abeto.',
      'Quando a caravana passa inteira, toda a praça celebra sob as bandeirinhas.'
    ])
  }),
  vigiaOrdem: Object.freeze({
    id: 'vigiaOrdem',
    name: 'Vigia da Ordem',
    role: 'Vigia do Mural',
    portraitNpc: 'vigia',
    lines: Object.freeze([
      'O mural de avisos nunca fica vazio por muito tempo — sempre há um contrato para braços firmes.',
      'Mantenha as lanternas acesas perto do Velho Abeto quando cair o crepúsculo.',
      'A Ordem vigia o portal há gerações; não deixaremos as chamas atravessarem para a vila.'
    ])
  }),
  guardiaoDurn: Object.freeze({
    id: 'guardiaoDurn',
    name: 'Guardião de Durn',
    role: 'Andarilho da Fronteira',
    portraitNpc: 'cacador',
    lines: Object.freeze([
      'Já caminhei da Ilha Esmeralda às dunas do Grande Deserto — e o vento hoje cheira a batalha.',
      'O Capitão Malcor se esconde no Reduto da Floresta Antiga; leve escudo firme e boas poções.',
      'Se ouvir um grasnido cortando o céu sobre o deserto, é o Grifo Guardião protegendo o selo.'
    ])
  })
});

const o = {
  gather: (target, count) => Object.freeze({ type: 'gather', target, count }),
  structure: (target, count) => Object.freeze({ type: 'structure', target, count }),
  deliver: (target, count) => Object.freeze({ type: 'deliver', target, count }),
  kill: (target, count, region) => Object.freeze({ type: 'kill', target, count, ...(region ? { region } : {}) }),
  craft: (target, count) => Object.freeze({ type: 'craft', target, count }),
  delve: (target, floor = 0) => Object.freeze({ type: 'delve', target, floor, count: 1 })
};

export const SIDE_QUESTS = Object.freeze([
  Object.freeze({
    id: 'sq01',
    order: 1,
    requires: null,
    npc: 'boticaLivia',
    region: 'acampamento',
    title: 'Ervas da Boticária Lívia',
    description: 'Boticária Lívia está recompondo o estoque de tônicos da praça. Colha ervas medicinais e cogumelos frescos para sua bancada.',
    intro: 'Ah, viajante! Os frascos da botica esvaziaram depois das últimas rondas. Pode colher algumas ervas e cogumelos?',
    outro: 'Cheiro perfeito! Leve estas poções e sementes — a praça inteira agradece pela sua ajuda.',
    lore: 'boticaLivia',
    objectives: Object.freeze([o.gather('herbs', 8), o.structure('mushroom', 3)]),
    rewards: Object.freeze({ xp: 95, coins: 45, items: Object.freeze({ potion: 2, seeds: 3 }) })
  }),
  Object.freeze({
    id: 'sq02',
    order: 2,
    requires: 'sq01',
    npc: 'mercadoraLina',
    region: 'antiga',
    title: 'Remessa da Mercadora Lina',
    description: 'Bandidos da Estrada saquearam os fardos de tecido destinados à barraca de Lina Mercadora. Entregue tecido e afaste os bandidos.',
    intro: 'Minhas lonas listradas quase ficaram sem estoque! Os Bandidos da Estrada rondam a fronteira levando nossos fardos.',
    outro: 'Com a estrada mais limpa e a barraca abastecida, os negócios voltam a prosperar. Pegue isto pela força!',
    lore: 'feiraLina',
    objectives: Object.freeze([o.deliver('fabric', 6), o.kill('bandit', 4)]),
    rewards: Object.freeze({ xp: 150, coins: 80, items: Object.freeze({ food: 4, staminaPotion: 1 }) })
  }),
  Object.freeze({
    id: 'sq03',
    order: 3,
    requires: 'sq02',
    npc: 'vigiaOrdem',
    region: 'acampamento',
    title: 'Sinais no Velho Abeto',
    description: 'O Vigia da Ordem notou marcas estranhas junto ao Velho Abeto da praça. Prepare tochas na Fogueira e patrulhe a noite contra criaturas.',
    intro: 'O quadro de avisos amanheceu arranhado e as lanternas piscaram perto do Velho Abeto. Prepare tochas e limpe a ronda noturna.',
    outro: 'Ronda concluída sem baixar a guarda. O posto está seguro até o amanhecer — fique com estas armadilhas.',
    lore: 'velhoAbeto',
    objectives: Object.freeze([o.craft('torch', 2), o.kill('any', 6, 'noite')]),
    rewards: Object.freeze({ xp: 210, coins: 105, items: Object.freeze({ trap: 2, potionStrong: 1 }) })
  }),
  Object.freeze({
    id: 'sq04',
    order: 4,
    requires: 'sq03',
    npc: 'guardiaoDurn',
    region: 'antiga',
    title: 'O Arco Dourado da Fronteira',
    description: 'O Portal Rúnico perto do poço oscila com energia instável. Reúna cristais e ervas lunares e derrote Cavaleiros Corrompidos.',
    intro: 'O Guardião de Durn já viu portais assim antes: quando as runas douradas tremem, Cavaleiros Corrompidos aparecem logo atrás.',
    outro: 'Os cristais acalmaram o arco por ora, mas a origem da perturbação está nas profundezas da fronteira.',
    lore: 'portalRunico',
    objectives: Object.freeze([o.gather('crystal', 4), o.gather('moonherb', 3), o.kill('knight', 4)]),
    rewards: Object.freeze({ xp: 360, coins: 170, items: Object.freeze({ elixir: 1, potionStrong: 2 }) })
  }),
  Object.freeze({
    id: 'sq05',
    order: 5,
    requires: 'sq04',
    npc: 'guardiaoDurn',
    region: 'antiga',
    title: 'O Reduto de Malcor',
    description: 'Capitão Malcor montou um reduto fortificado na Floresta Antiga para lucrar com relíquias do portal. Alcance o último andar e derrote-o.',
    intro: 'Localizei a entrada do Reduto do Capitão Bandido na Floresta Antiga. Malcor guarda mapas e relíquias roubadas das vilas.',
    outro: 'Malcor caiu e as rotas da Vila do Velho Abeto respiram livres de novo! Você luta como um verdadeiro guardião.',
    lore: 'capitaoMalcor',
    objectives: Object.freeze([o.delve('covil-bandidos', 2), o.kill('banditBoss', 1)]),
    rewards: Object.freeze({ xp: 980, coins: 450, items: Object.freeze({ gold: 4, elixir: 2 }) })
  }),
  Object.freeze({
    id: 'sq06',
    order: 6,
    requires: 'sq05',
    npc: 'boticaLivia',
    region: 'areia',
    title: 'Asas Sobre o Portal Dourado',
    description: 'No Pico do Grifo Guardião, no Grande Deserto, o Grifo Guardião do Portal protege a âncora antiga. Derrote-o e entregue núcleos de magma para estabilizar o arco.',
    intro: 'Com as anotações de Malcor, descobrimos o par do nosso Portal Rúnico no Grande Deserto. Só um herói lendário sobrevive ao Grifo Guardião.',
    outro: 'O Arco Dourado brilha sereno outra vez! Seu nome será lembrado em toda feira, botica e vigília de Eldoria.',
    lore: 'grifoPortal',
    objectives: Object.freeze([o.delve('ninho-grifo', 2), o.kill('griffin', 1), o.deliver('magmaCore', 2)]),
    rewards: Object.freeze({ xp: 1650, coins: 780, items: Object.freeze({ potionGreat: 3, titanCore: 1 }) })
  })
]);

export const SIDE_QUESTS_BY_ID = Object.freeze(
  Object.fromEntries(SIDE_QUESTS.map((quest) => [quest.id, quest]))
);

const clampInt = (value, min, max) => Math.max(min, Math.min(max, Math.floor(Number(value) || 0)));

function matchSideEvent(objective, event) {
  if (!event || event.type !== objective.type) return 0;
  switch (objective.type) {
    case 'gather':
      return objective.target === event.target ? Math.max(0, Math.floor(event.amount ?? 1)) : 0;
    case 'kill': {
      const target = objective.target;
      const hits = target === 'any' || (target === 'elite' && event.elite) || event.kind === target || event.tag === target || event.target === target;
      if (!hits) return 0;
      if (objective.region === 'noite') return event.night ? 1 : 0;
      if (objective.region && objective.region !== event.region) return 0;
      return Math.max(1, Math.floor(event.amount ?? 1));
    }
    case 'delve':
      return objective.target === event.target && (event.floor ?? 0) >= (objective.floor ?? 0) ? 1 : 0;
    case 'craft':
    case 'structure':
      return objective.target === 'any' || objective.target === event.target ? 1 : 0;
    default:
      return objective.target === event.target ? 1 : 0;
  }
}

export class SideQuestState {
  constructor(saved = {}) {
    this.version = SIDE_QUEST_VERSION;
    this.quests = {};
    this.deserialize(saved);
  }

  /** Restaura o estado salvo em memória (compatível com saves antigos/vazios). */
  deserialize(saved = {}) {
    const data = saved && typeof saved === 'object' ? saved : {};
    this.version = SIDE_QUEST_VERSION;
    this.quests = {};
    for (const quest of SIDE_QUESTS) {
      const entry = data.quests?.[quest.id] ?? {};
      const state = ['available', 'active', 'done'].includes(entry.state) ? entry.state : 'locked';
      this.quests[quest.id] = {
        state,
        progress: quest.objectives.map((objective, index) => clampInt(entry.progress?.[index], 0, objective.count ?? 1)),
        rewarded: Boolean(entry.rewarded) && state === 'done'
      };
    }
    this.refreshAvailability();
    return this;
  }

  static deserialize(saved = {}) {
    return new SideQuestState(saved);
  }

  stateOf(id) {
    return this.quests[id]?.state ?? 'locked';
  }

  refreshAvailability() {
    for (const quest of SIDE_QUESTS) {
      const entry = this.quests[quest.id];
      const reqMet = !quest.requires || this.stateOf(quest.requires) === 'done';
      if (entry.state === 'done') continue;
      if (reqMet && entry.state === 'locked') entry.state = 'available';
      if (!reqMet && entry.state !== 'locked') {
        entry.state = 'locked';
        entry.progress = entry.progress.map(() => 0);
      }
    }
  }

  availableQuests() {
    return SIDE_QUESTS.filter((quest) => this.stateOf(quest.id) === 'available');
  }

  activeQuests() {
    return SIDE_QUESTS.filter((quest) => this.stateOf(quest.id) === 'active');
  }

  get completedCount() {
    return SIDE_QUESTS.filter((quest) => this.stateOf(quest.id) === 'done').length;
  }

  accept(id) {
    if (this.stateOf(id) !== 'available') return false;
    this.quests[id].state = 'active';
    return true;
  }

  objectiveValue(quest, index, ctx = {}) {
    const objective = quest.objectives[index];
    const count = objective.count ?? 1;
    if (objective.type === 'deliver') return Math.min(count, ctx.available?.(objective.target) ?? 0);
    return Math.min(count, this.quests[quest.id]?.progress?.[index] ?? 0);
  }

  isComplete(quest, ctx = {}) {
    return quest.objectives.every((objective, index) => this.objectiveValue(quest, index, ctx) >= (objective.count ?? 1));
  }

  deliveryCost(quest) {
    const cost = {};
    for (const objective of quest.objectives) {
      if (objective.type === 'deliver') cost[objective.target] = (cost[objective.target] ?? 0) + objective.count;
    }
    return cost;
  }

  canTurnIn(id, ctx = {}) {
    const quest = SIDE_QUESTS_BY_ID[id];
    return Boolean(quest) && this.stateOf(id) === 'active' && this.isComplete(quest, ctx);
  }

  canClaim(id, ctx = {}) {
    return this.canTurnIn(id, ctx);
  }

  emit(event) {
    const changes = [];
    for (const quest of this.activeQuests()) {
      const entry = this.quests[quest.id];
      quest.objectives.forEach((objective, index) => {
        if (objective.type === 'deliver') return;
        const count = objective.count ?? 1;
        if (entry.progress[index] >= count) return;
        const delta = matchSideEvent(objective, event);
        if (delta <= 0) return;
        const next = Math.min(count, entry.progress[index] + delta);
        if (next !== entry.progress[index]) {
          entry.progress[index] = next;
          changes.push({ quest, index, value: next, count });
        }
      });
    }
    return changes;
  }

  /** Alias ergonômico de emit() para registro de eventos de gameplay (abate, coleta, craft, masmorra). */
  recordEvent(event) {
    return this.emit(event);
  }

  turnIn(id, ctx = {}) {
    if (!this.canTurnIn(id, ctx)) return null;
    const quest = SIDE_QUESTS_BY_ID[id];
    const entry = this.quests[id];
    if (entry.rewarded) return null;
    entry.state = 'done';
    entry.rewarded = true;
    this.refreshAvailability();
    return { quest, rewards: quest.rewards, lore: quest.lore ?? null };
  }

  /** Alias ergonômico de turnIn() para concluir e resgatar recompensas da crônica. */
  claim(id, ctx = {}) {
    return this.turnIn(id, ctx);
  }

  /** Monta um resumo pronto para UI de todas as crônicas agrupadas por estado. */
  listByStatus(ctx = {}) {
    const groups = { ready: [], active: [], available: [], done: [], locked: [], all: [] };
    for (const quest of SIDE_QUESTS) {
      const status = this.stateOf(quest.id);
      const objectives = quest.objectives.map((objective, index) => {
        const count = objective.count ?? 1;
        const value = status === 'done' ? count : this.objectiveValue(quest, index, ctx);
        return { ...objective, value, count, done: value >= count };
      });
      const complete = status === 'done' || objectives.every((obj) => obj.done);
      const canClaim = status === 'active' && complete;
      const item = {
        id: quest.id,
        quest,
        npc: SIDE_QUEST_NPCS[quest.npc] ?? null,
        status,
        objectives,
        complete,
        canClaim,
        deliveryCost: this.deliveryCost(quest)
      };
      groups.all.push(item);
      if (canClaim) groups.ready.push(item);
      if (status === 'active') groups.active.push(item);
      else if (status === 'available') groups.available.push(item);
      else if (status === 'done') groups.done.push(item);
      else groups.locked.push(item);
    }
    return groups;
  }

  /** Estado de marcador sobre um NPC da praça ('?' pronta para entregar, '!' nova crônica, '…' em andamento). */
  npcQuestState(npcId, ctx = {}) {
    const { ready, available, active } = this.listByStatus(ctx);
    const readyMatch = ready.find((item) => item.quest.npc === npcId);
    if (readyMatch) return { badge: '?', status: 'ready', quest: readyMatch.quest, item: readyMatch };
    const availMatch = available.find((item) => item.quest.npc === npcId);
    if (availMatch) return { badge: '!', status: 'available', quest: availMatch.quest, item: availMatch };
    const activeMatch = active.find((item) => item.quest.npc === npcId);
    if (activeMatch) return { badge: '…', status: 'active', quest: activeMatch.quest, item: activeMatch };
    return { badge: null, status: null, quest: null, item: null };
  }

  serialize() {
    return {
      version: this.version,
      quests: Object.fromEntries(Object.entries(this.quests).map(([id, entry]) => [id, {
        state: entry.state,
        progress: [...entry.progress],
        rewarded: entry.rewarded
      }]))
    };
  }
}

export function deserializeSideQuests(saved = {}) {
  return SideQuestState.deserialize(saved);
}
