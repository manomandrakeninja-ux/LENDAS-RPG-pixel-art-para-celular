import { WORLD } from '../game/config.js';

export const BOSS_CONFIG = Object.freeze({
  id: 'biomeBoss',
  // O golem de lava do mapa é o Golem de Fogo das missões 96 e 97 (etiqueta "golem").
  name: 'Golem de Fogo',
  campaignTag: 'golem',
  x: WORLD.valley.x + 360,
  y: WORLD.valley.y + 330,
  maxHealth: 10000,
  // 70 por golpe, sem a redução de dano dos inimigos comuns (só a defesa reduz).
  damage: 70,
  speed: 54,
  detectionRange: 720,
  attackRange: 560,
  // Mais tempo entre um ataque e outro para compensar o dano alto.
  patternCooldownMs: 3500,
  healthBarRange: 720,
  rareItem: 'titanCore',
  rareItemAmount: 1,
  coinDrop: 50,
  recipeId: 'titanBlade',
  patterns: Object.freeze(['charge', 'slam', 'volley']),
  // Ponto fraco (estilo "mirar no olho" do Dragon's Dogma): golpes que acertarem dentro do
  // círculo no peito do golem (calculado a partir da posição dele) causam dano dobrado.
  weakPoint: Object.freeze({
    dx: 0, dy: -34, radius: 44, multiplier: 2,
    label: 'Cristal incandescente no peito'
  })
});

export const BOSS_CAMP_DISTANCE = Math.hypot(
  BOSS_CONFIG.x - WORLD.camp.x,
  BOSS_CONFIG.y - WORLD.camp.y
);

// Sub-chefes e chefes de fronteira (Reduto do Capitão Bandido e Pico do Grifo Guardião).
// Parametriza telégrafos, fases, tabela de saque e notas de bestiário para chefes de masmorra.
export const SUB_BOSSES = Object.freeze({
  banditBoss: Object.freeze({
    id: 'banditBoss',
    name: 'Capitão Malcor',
    title: 'Rei dos Bandidos da Fronteira',
    region: 'antiga',
    caveId: 'covil-bandidos',
    level: 160,
    telegraphMs: Object.freeze({ charge: 620, slam: 760, volley: 520 }),
    patternCooldownMs: 2800,
    patterns: Object.freeze(['charge', 'volley', 'slam']),
    phases: Object.freeze([
      Object.freeze({ ratio: 1.0, name: 'Saqueador Estratégico', speedMultiplier: 1.0, damageMultiplier: 1.0, banner: 'Malcor saca o sabre roubado!' }),
      Object.freeze({ ratio: 0.35, name: 'Fúria do Contrabando', speedMultiplier: 1.3, damageMultiplier: 1.35, banner: 'Malcor entra em fúria: "Ninguém leva meu tesouro!"' })
    ]),
    weakPoint: Object.freeze({ dx: 0, dy: -26, radius: 34, multiplier: 1.75, label: 'Fivela dourada da armadura' }),
    lootTable: Object.freeze({
      guaranteed: Object.freeze({ gold: [6, 10], iron: [6, 10] }),
      rareGear: Object.freeze(['malcorSabre']),
      coinDrop: 120
    }),
    lore: 'Antigo mercenário que organizou os salteadores da Floresta Antiga para lucrar com as caravanas da Vila do Velho Abeto e relíquias do Portal Rúnico.'
  }),
  griffin: Object.freeze({
    id: 'griffin',
    name: 'Grifo Guardião do Portal',
    title: 'Asas do Arco Dourado',
    region: 'areia',
    caveId: 'ninho-grifo',
    level: 180,
    telegraphMs: Object.freeze({ charge: 560, slam: 820, volley: 480 }),
    patternCooldownMs: 2600,
    patterns: Object.freeze(['charge', 'slam', 'volley']),
    phases: Object.freeze([
      Object.freeze({ ratio: 1.0, name: 'Sentinela dos Ventos', speedMultiplier: 1.0, damageMultiplier: 1.0, banner: 'O Grifo Guardião abre as asas douradas!' }),
      Object.freeze({ ratio: 0.4, name: 'Tempestade do Portal', speedMultiplier: 1.35, damageMultiplier: 1.4, banner: 'O ar vibra com runas antigas — o Grifo mergulha em fúria!' })
    ]),
    weakPoint: Object.freeze({ dx: 0, dy: -32, radius: 40, multiplier: 1.85, label: 'Cristal solar no peitoral emplumado' }),
    lootTable: Object.freeze({
      guaranteed: Object.freeze({ gold: [8, 12], crystal: [4, 7] }),
      rareGear: Object.freeze(['griffinTalon', 'portalSigil']),
      coinDrop: 180
    }),
    lore: 'Fera ancestral vinculada aos arcos dourados de Eldoria. Protege o Pico do Grifo contra qualquer um que tente forçar a passagem entre os portais.'
  })
});
