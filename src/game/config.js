import { OVERWORLD, CAMP_POINT, VALLEY } from '../data/worldRegions.js';

export const INVENTORY_CONFIG = Object.freeze({
  maxSlots: 24,
  unitsPerSlot: 1000,
  capacityVersion: 4,
  fullMessage: 'Mochila cheia! Volte ao acampamento'
});

export const INVENTORY_LEVELS = Object.freeze([
  { level: 1, slots: INVENTORY_CONFIG.maxSlots },
  { level: 2, slots: 36 },
  { level: 3, slots: 48 }
]);
export const INVENTORY_MAX_LEVEL = INVENTORY_LEVELS.length;

/** Quantos slots a mochila tem no nível informado (1, 2 ou 3). */
export function inventorySlotsForLevel(level) {
  const entry = INVENTORY_LEVELS.find((l) => l.level === level);
  return entry ? entry.slots : INVENTORY_CONFIG.maxSlots;
}

// Saves v3 tinham 12, 24 ou 36 espaços. Converte antes de distribuir os itens.
export function restoredSlots(saved = {}, level = 1) {
  const version = Number(saved.capacityVersion) || 0;
  const slots = Math.floor(Number(saved.maxSlots)) || INVENTORY_CONFIG.maxSlots;
  const max = inventorySlotsForLevel(INVENTORY_MAX_LEVEL);
  if (version >= INVENTORY_CONFIG.capacityVersion) return Math.min(max, Math.max(1, slots));
  const previous = version === 3 && Number(saved.maxSlots) > 0 ? slots + 12 : 0;
  return Math.min(max, Math.max(inventorySlotsForLevel(Number(level)), previous));
}

/** Custo para evoluir a mochila para o nível alvo (pago na Casa/armazém). */
export function inventoryUpgradeCost(targetLevel) {
  const costs = {
    2: { wood: 80, stone: 40, iron: 15, coins: 300 },
    3: { wood: 200, stone: 100, iron: 50, gold: 5, coins: 1000 }
  };
  return costs[targetLevel] ? { ...costs[targetLevel] } : null;
}

/** Descrição curta de cada nível, para mostrar na interface. */
export function inventoryLevelDescription(level) {
  const name = {1:'Simples', 2:'Grande', 3:'Enorme'}[level];
  return name ? name + ' (' + inventorySlotsForLevel(level) + ' espaços)' : '';
}

// As dimensões do mapa excluem o subterrâneo.
export const WORLD = {
  width: OVERWORLD.width,
  height: OVERWORLD.height,
  tileSize: 48,
  camp: CAMP_POINT,
  valley: VALLEY
};

export const RESOURCE_TYPES = {
  wood: { label: 'Madeira', color: 0x9d633b, accent: 0xd79a56, icon: 0 },
  stone: { label: 'Pedra', color: 0x87918b, accent: 0xc5c8ad, icon: 1 },
  herbs: { label: 'Ervas', color: 0x75b56a, accent: 0xd7d77c, icon: 2 },
  food: { label: 'Comida', color: 0xd87854, accent: 0xf2c778, icon: 3 },
  seeds: { label: 'Sementes', color: 0x8daa45, accent: 0xd6d66a, icon: null, codeIcon: 'seeds' },
  iron: { label: 'Ferro', color: 0x69757d, accent: 0xc1cbd0, icon: null, codeIcon: 'iron' },
  coal: { label: 'Carvão', color: 0x25272a, accent: 0x62666a, icon: null, codeIcon: 'coal' },
  gold: { label: 'Ouro', color: 0xb88b24, accent: 0xffdc5a, icon: null, codeIcon: 'gold' },
  potion: { label: 'Poção de Vida', color: 0xb13f57, accent: 0xff7b8f, icon: null, codeIcon: 'potion' },
  potionStrong: { label: 'Poção Forte', color: 0xc8502a, accent: 0xffa060, icon: null, codeIcon: 'potionStrong' },
  potionGreat: { label: 'Poção Grande', color: 0x8a2a6a, accent: 0xf08ad0, icon: null, codeIcon: 'potionGreat' },
  torch: { label: 'Tocha', color: 0x8d4d27, accent: 0xffa53d, icon: null, codeIcon: 'torch' },
  egg: { label: 'Ovo', color: 0xc9b994, accent: 0xf4e8c8, icon: null, codeIcon: 'egg' },
  wool: { label: 'Lã', color: 0xbdb9a8, accent: 0xf1eddf, icon: null, codeIcon: 'wool' },
  milk: { label: 'Leite', color: 0xaebfd0, accent: 0xf2f4e8, icon: null, codeIcon: 'milk' },
  moonherb: { label: 'Erva Lunar', color: 0x879bd8, accent: 0xc8d5ff, icon: 4 },
  ectoplasm: { label: 'Ectoplasma', color: 0x58b8b0, accent: 0x9ef0df, icon: 5 },
  bone: { label: 'Ossos', color: 0xd1c9aa, accent: 0xf4edcf, icon: 6 },
  silk: { label: 'Seda', color: 0xa28ab8, accent: 0xdac6e5, icon: 7 },
  titanCore: { label: 'Núcleo do Titã', color: 0x8e4939, accent: 0xf0a05d, icon: null, codeIcon: 'titanCore' },
  staminaPotion: { label: 'Poção de Vigor', color: 0x3f8f5b, accent: 0x9be08f, icon: null, codeIcon: 'staminaPotion' },
  trap: { label: 'Armadilha', color: 0x6b6f73, accent: 0xc9ced1, icon: null, codeIcon: 'trap' },
  elixir: { label: 'Elixir de Força', color: 0x8b3fb1, accent: 0xf0a6ff, icon: null, codeIcon: 'elixir' },
  // Itens da campanha "As Cinzas do Primeiro Mundo" (src/data/campaign.js).
  water: { label: 'Água', color: 0x4f84c4, accent: 0xa9d4ff, icon: null, codeIcon: 'water' },
  fabric: { label: 'Tecido', color: 0xb8473b, accent: 0xe8b0a0, icon: null, codeIcon: 'fabric' },
  leather: { label: 'Couro', color: 0x8a5a32, accent: 0xc98d55, icon: null, codeIcon: 'leather' },
  fish: { label: 'Peixe', color: 0x6c9cc4, accent: 0xd4e8f7, icon: null, codeIcon: 'fish' },
  crystal: { label: 'Cristal Azul', color: 0x4fa8d8, accent: 0xc8f0ff, icon: null, codeIcon: 'crystal' },
  magmaCore: { label: 'Núcleo de Magma', color: 0xb8401e, accent: 0xffb04a, icon: null, codeIcon: 'magmaCore' },
  book: { label: 'Livro Antigo', color: 0x6b3a2a, accent: 0xe8c15a, icon: null, codeIcon: 'book' },
  mapPiece: { label: 'Parte do Mapa', color: 0xd9c08c, accent: 0xf4e6c6, icon: null, codeIcon: 'mapPiece' }
};
