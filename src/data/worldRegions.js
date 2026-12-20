import { hash } from '../art/pixel.js';

// Mundo expandido de Eldoria (560x420 ladrilhos = 26.880 x 20.160 px, 11 biomas jogáveis,
// 12 vilas organizadas, 16 estruturas monumentais, 17 cavernas e 13 torres).
// A praça da vila marca o centro do continente jogável. O subterrâneo não entra no cálculo.
// Tudo aqui é determinístico (mesmo mapa em toda partida) e roda no Node (testes).

export const TILE = 48;
export const WORLD_COLS = 560;
export const OVERWORLD_ROWS = 420;
export const OVERWORLD = Object.freeze({ width: WORLD_COLS * TILE, height: OVERWORLD_ROWS * TILE });
// Helpers para posicionar POIs em frações do mundo: W(0.5) = meio da largura.
const W = (f) => Math.round(OVERWORLD.width * f);
const H = (f) => Math.round(OVERWORLD.height * f);
export const CAMP_POINT = Object.freeze({ x: W(0.5), y: H(0.5) });
export const VALLEY = Object.freeze({ x: CAMP_POINT.x - 1440, y: CAMP_POINT.y - 1080, width: 2880, height: 2160 });
export const inValley = (x, y) => ({ x: VALLEY.x + x, y: VALLEY.y + y });

// Subterrâneo: salas das cavernas e torres numa faixa abaixo do mar (fora do mapa visível).
export const ROOM_COLS = 30;
export const ROOM_ROWS = 20;
const ROOM_GAP = 4;
const UNDERGROUND_FIRST_ROW = OVERWORLD_ROWS + 4;
const ROOMS_PER_ROW = 4;
// 26 fileiras x 4 salas = 104 vagas (17 cavernas + 13 torres = 96 salas).
export const UNDERGROUND_ROWS = 26;
export const TOTAL_ROWS = UNDERGROUND_FIRST_ROW + UNDERGROUND_ROWS * (ROOM_ROWS + ROOM_GAP);
export const FULL_WORLD = Object.freeze({ width: WORLD_COLS * TILE, height: TOTAL_ROWS * TILE });

// ---------- Regiões (11 biomas jogáveis + mar + caverna) ----------

export const REGION_INFO = Object.freeze({
  vale: { name: 'Vale de Eldoria', levels: '1-15', levelRange: [1, 15], color: '#4a7b48', banner: 'O lar do acampamento.' },
  antiga: { name: 'Floresta Antiga', levels: '12-30', levelRange: [12, 30], color: '#24452c', banner: 'Árvores mais velhas que os reis. Goblins, bandidos e orcs vigiam as trilhas.' },
  outono: { name: 'Bosque Dourado', levels: '18-38', levelRange: [18, 38], color: '#c97b32', banner: 'Folhas cor de âmbar, cidadelas antigas e estradas tomadas por salteadores.' },
  brejo: { name: 'Brejo Sombrio', levels: '25-45', levelRange: [25, 45], color: '#3d4a33', banner: 'Água parada, névoa e coisas que se afogaram aqui.' },
  esmeralda: { name: 'Ilha Esmeralda', levels: '35-55', levelRange: [35, 55], color: '#5aa04a', banner: 'Praias brancas, coqueiros e piratas que não descansam.' },
  gelo: {
    name: 'Picos Gelados', levels: '50-75', levelRange: [50, 75], color: '#d8e6f0', banner: 'O vento corta como lâmina.',
    hazard: { flag: 'warmClothes', damage: 3, message: 'Frio intenso! Procure roupas quentes antes da subida.' }
  },
  canion: { name: 'Cânion Carmesim', levels: '55-80', levelRange: [55, 80], color: '#a84a36', banner: 'Desfiladeiros de arenito vermelho, fortalezas em ruínas e ventos áridos.' },
  areia: {
    name: 'Grande Deserto', levels: '70-95', levelRange: [70, 95], color: '#d8b56a', banner: 'Areia sem fim e tumbas de reis esquecidos.',
    hazard: { flag: 'desertSupplies', damage: 3, message: 'O sol do deserto drena suas forças! Prepare suprimentos antes da travessia.' }
  },
  cristal: { name: 'Bosque Cristalino', levels: '80-110', levelRange: [80, 110], color: '#58a6c8', banner: 'Clareiras arcanas onde torres de cristal guardam ecos do Primeiro Mundo.' },
  brasa: {
    name: 'Ilha de Brasa', levels: '90-120', levelRange: [90, 120], color: '#5a2a22', banner: 'O vulcão respira. Demônios guardam o fogo antigo.',
    hazard: { flag: 'ashMasks', damage: 4, message: 'Cinzas queimam seus pulmões! Use uma máscara para atravessar as cinzas.' }
  },
  brumas: { name: 'Arquipélago das Brumas', levels: '115-155', levelRange: [115, 155], color: '#566878', banner: 'Terras altas envoltas em neblina eterna, observatórios arcanos e sentinelas do abismo.' },
  mar: { name: 'Mar de Eldoria', levels: '-', color: '#2a5a8a', banner: '' },
  caverna: { name: 'Caverna', levels: '-', color: '#2a2630', banner: '' }
});

// Terrenos (tipo de chão de cada quadrado). 0..16 preservados; 17..20 = 4 novos biomas.
export const T = Object.freeze({
  VALLEY: 0, FOREST: 1, SWAMP: 2, SNOW: 3, SAND: 4, BEACH: 5, JUNGLE: 6, ASH: 7,
  SEA: 8, LAVA: 9, MURK: 10, ICE: 11, CAVE: 12, WALL: 13, VOID: 14, DUNE: 15, ROAD: 16,
  AUTUMN: 17, CANYON: 18, CRYSTAL: 19, MIST: 20
});
export const TERRAIN_NAMES = Object.freeze(Object.fromEntries(Object.entries(T).map(([key, value]) => [value, key])));
/** Água funda e lava bloqueiam a passagem; paredes da caverna e o vazio também. */
export const BLOCKING = new Set([T.SEA, T.LAVA, T.WALL, T.VOID]);
/** Terrenos que ficam na camada de baixo (animada) e recebem borda do chão vizinho. */
export const UNDER_TERRAINS = new Set([T.SEA, T.LAVA, T.MURK, T.ICE]);

// Ruído suave determinístico (valor interpolado) e soma de oitavas.
function valueNoise(x, y, seed) {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const a = hash(x0, y0, seed);
  const b = hash(x0 + 1, y0, seed);
  const c = hash(x0, y0 + 1, seed);
  const d = hash(x0 + 1, y0 + 1, seed);
  const top = a + (b - a) * sx;
  const bottom = c + (d - c) * sx;
  return top + (bottom - top) * sy;
}

export function fractal(x, y, seed = 0, octaves = 3) {
  let total = 0;
  let amplitude = 1;
  let norm = 0;
  let frequency = 1;
  for (let octave = 0; octave < octaves; octave += 1) {
    total += valueNoise(x * frequency, y * frequency, seed + octave * 101) * amplitude;
    norm += amplitude;
    amplitude *= 0.5;
    frequency *= 2;
  }
  return total / norm;
}

// Fronteiras irregulares entre as 8 regiões continentais e o mar ao sul (com 3 ilhas).
// Serra ao norte, várzea a oeste, corredor florestal em volta do Vale e litoral recortado.
const coastY = (x) => H(0.681 + 0.025 * Math.cos(x / 1600) + 0.015 * Math.sin(x / 680)
  + (fractal(x / 370, 5.2, 14, 4) - 0.5) * 0.046);

export const ISLANDS = Object.freeze({
  esmeralda: { cx: W(0.18), cy: H(0.848), rx: W(0.135), ry: H(0.108), seed: 21 },
  brumas: { cx: W(0.50), cy: H(0.852), rx: W(0.132), ry: H(0.105), seed: 23 },
  brasa: { cx: W(0.825), cy: H(0.848), rx: W(0.135), ry: H(0.108), seed: 22 }
});
// Cratera do vulcão (lago de lava) na Ilha de Brasa.
const CRATER = { cx: W(0.845), cy: H(0.83), rx: W(0.032), ry: H(0.028) };
// Oásis do deserto (água parada com coqueiros em volta).
export const OASES = Object.freeze([
  { x: W(0.84), y: H(0.39), r: W(0.018) },
  { x: W(0.79), y: H(0.55), r: W(0.016) }
]);

function islandValue(island, x, y) {
  const dx = (x - island.cx) / island.rx;
  const dy = (y - island.cy) / island.ry;
  if (Math.abs(dx) > 1.2 || Math.abs(dy) > 1.2) return 2;
  const lobe = (cx, cy, rx, ry) => ((dx - cx) / rx) ** 2 + ((dy - cy) / ry) ** 2;
  // Enseada voltada ao sul, penínsulas das Brumas e encostas angulosas da caldeira.
  let shape;
  if (island === ISLANDS.esmeralda) {
    shape = Math.min(lobe(-.28, .05, .74, .92), lobe(.27, -.3, .82, .56), lobe(.66, .06, .31, .58));
  } else if (island === ISLANDS.brumas) {
    shape = Math.min(lobe(0, -.06, .71, .84), lobe(-.61, .33, .48, .51),
      lobe(.61, -.28, .45, .47), lobe(.49, .57, .39, .39), lobe(-.68,-.52,.23,.22));
  } else {
    shape = Math.abs(dx * .91 + dy * .39) ** 1.35 + Math.abs(dy * .96 - dx * .25) ** 1.35;
    shape = Math.min(shape, lobe(-.48, -.3, .44, .52), lobe(.5, .38, .43, .45));
  }
  return shape + (fractal(x / 350, y / 350, island.seed) - 0.5) * .4;
}

/** Região do ponto (x, y) em pixels do mundo. */
export function regionAt(x, y) {
  if (y >= OVERWORLD.height) return 'caverna';
  for (const [key, island] of Object.entries(ISLANDS)) {
    if (islandValue(island, x, y) < 1) return key;
  }
  if (y > coastY(x)) return 'mar';
  const u = x / OVERWORLD.width;
  const v = y / OVERWORLD.height;
  const warp = fractal(x / 580, y / 580, 18, 3) - 0.5;
  const rim = Math.hypot((u - 0.5) / 0.095, (v - 0.5) / 0.112);
  if (rim < 1 + 0.19 * warp + 0.052 * Math.sin(x / 390 + y / 510)) return 'vale';
  const north = v < 0.27 + 0.038 * Math.cos(u * 11) + 0.055 * warp;
  if (north) {
    if (u < 0.34 + 0.047 * Math.sin(v * 15) + 0.04 * warp) return 'outono';
    return u < 0.69 - 0.046 * Math.cos(v * 19) + 0.055 * warp ? 'gelo' : 'cristal';
  }
  if (u < 0.126 + 0.025 * Math.sin(14 * v) + 0.037 * warp) return 'brejo';
  if (u > 0.724 + 0.027 * Math.sin(12 * v) + 0.04 * warp) return 'areia';
  if (u > 0.568 + 0.043 * Math.cos(14 * v) + 0.055 * warp) return 'canion';
  return 'antiga';
}

/** Terreno base do ponto (sem bordas). */
export function terrainAt(x, y) {
  const region = regionAt(x, y);
  switch (region) {
    case 'vale': return T.VALLEY;
    case 'mar': return T.SEA;
    case 'caverna': return T.VOID;
    case 'antiga': return T.FOREST;
    case 'outono': return T.AUTUMN;
    case 'canion': return T.CANYON;
    case 'cristal': return T.CRYSTAL;
    case 'brejo': return fractal(x / 210, y / 210, 31) > 0.62 ? T.MURK : T.SWAMP;
    case 'gelo': return fractal(x / 260, y / 260, 32) > 0.68 ? T.ICE : T.SNOW;
    case 'areia': {
      for (const oasis of OASES) {
        if (Math.hypot(x - oasis.x, y - oasis.y) < oasis.r) return T.MURK;
      }
      return fractal(x / 180, y / 180, 33) > 0.6 ? T.DUNE : T.SAND;
    }
    case 'esmeralda': {
      const value = islandValue(ISLANDS.esmeralda, x, y);
      return value > 0.72 ? T.BEACH : T.JUNGLE;
    }
    case 'brumas': {
      const value = islandValue(ISLANDS.brumas, x, y);
      return value > 0.78 ? T.BEACH : T.MIST;
    }
    case 'brasa': {
      const value = islandValue(ISLANDS.brasa, x, y);
      const dx = (x - CRATER.cx) / CRATER.rx;
      const dy = (y - CRATER.cy) / CRATER.ry;
      const crater = dx * dx + dy * dy + (fractal(x / 90, y / 90, 34) - 0.5) * 0.5;
      if (crater < 1) return T.LAVA;
      if (value > 0.8) return T.BEACH;
      return fractal(x / 150, y / 150, 35) > 0.74 ? T.LAVA : T.ASH;
    }
    default: return T.VALLEY;
  }
}

// ---------- Monstros por região ----------

export const REGION_SPAWNS = Object.freeze({
  antiga: { day: ['goblin', 'goblin', 'bandit', 'bear', 'orc'], night: ['treant', 'orc', 'knight', 'werewolf', 'bat'] },
  outono: { day: ['bandit', 'wolf', 'boar', 'goblin', 'bear'], night: ['knight', 'werewolf', 'treant', 'bat'] },
  brejo: { day: ['frog', 'frog', 'snake', 'slime'], night: ['zombie', 'witch', 'knight', 'ghost', 'bat'] },
  gelo: { day: ['frostWolf', 'frostWolf', 'yeti', 'snowOwl', 'mammoth', 'golem'], night: ['iceElemental', 'frostWolf', 'yeti', 'snowOwl'] },
  canion: { day: ['golem', 'scorpion', 'cobra', 'orc', 'sandGolem'], night: ['knight', 'mummy', 'gargoyle', 'skeleton'] },
  areia: { day: ['scorpion', 'scorpion', 'sandworm', 'snake', 'cobra', 'scarab', 'sandGolem', 'golem'], night: ['mummy', 'scorpion', 'sandworm', 'djinn', 'scarab'] },
  cristal: { day: ['golem', 'iceElemental', 'sandGolem', 'snowOwl', 'scarab'], night: ['djinn', 'ashWraith', 'ghost', 'gargoyle'] },
  esmeralda: { day: ['crab', 'crab', 'snake', 'bandit'], night: ['pirate', 'crab', 'bat'] },
  brasa: { day: ['imp', 'salamander', 'imp', 'lavaHound', 'magmaSlime', 'phoenix', 'emberKnight'], night: ['demon', 'imp', 'salamander', 'fireElemental', 'obsidianKnight', 'emberKnight', 'lavaHound'] },
  brumas: { day: ['emberKnight', 'gargoyle', 'boneWyrm', 'obsidianKnight', 'voidStalker'], night: ['ashWraith', 'soulReaper', 'hellWarden', 'voidStalker', 'abyssHound'] }
});

// ---------- Cavernas (17 masmorras) ----------

// Cada caverna tem andares (salas no subterrâneo); o chefe espera no último.
export const CAVES = Object.freeze([
  {
    id: 'toca-orc', name: 'Toca dos Orcs', region: 'antiga', entrance: { x: W(0.32), y: H(0.54) }, floors: 2, theme: 'earth',
    monsters: ['goblin', 'orc', 'bat'], boss: 'orcChief'
  },
  {
    id: 'gruta-afogada', name: 'Gruta Afogada', region: 'brejo', entrance: { x: W(0.08), y: H(0.55) }, floors: 2, theme: 'swamp',
    monsters: ['frog', 'zombie', 'bat'], boss: 'hydra'
  },
  {
    id: 'caverna-cristal', name: 'Caverna de Cristal', region: 'gelo', entrance: { x: W(0.56), y: H(0.14) }, floors: 3, theme: 'ice',
    monsters: ['iceElemental', 'frostWolf', 'yeti'], boss: 'frostGiant'
  },
  {
    id: 'tumba-farao', name: 'Tumba do Faraó', region: 'areia', entrance: { x: W(0.88), y: H(0.42) }, floors: 3, theme: 'tomb',
    monsters: ['mummy', 'scorpion', 'snake'], boss: 'pharaoh'
  },
  {
    id: 'gruta-piratas', name: 'Gruta dos Piratas', region: 'esmeralda', entrance: { x: W(0.145), y: H(0.82) }, floors: 2, theme: 'sea',
    monsters: ['crab', 'pirate', 'bat'], boss: 'ghostCaptain'
  },
  {
    id: 'coracao-vulcao', name: 'Coração do Vulcão', region: 'brasa', entrance: { x: W(0.76), y: H(0.86) }, floors: 3, theme: 'fire',
    monsters: ['imp', 'salamander', 'demon', 'fireElemental', 'obsidianKnight'], boss: 'dragon'
  },
  {
    id: 'abismo-brasa', name: 'Abismo de Brasa', region: 'brasa', entrance: { x: W(0.87), y: H(0.885) }, floors: 4, theme: 'fire',
    levelRange: [115, 150],
    monsters: ['ashWraith', 'gargoyle', 'boneWyrm', 'voidStalker', 'cinderGiant', 'hellWarden', 'lavaWorm', 'soulReaper', 'abyssHound'], boss: 'abyssLord'
  },
  {
    id: 'caverna-vento', name: 'Caverna do Vento Eterno', region: 'gelo', entrance: { x: W(0.61), y: H(0.08) }, floors: 3, theme: 'ice',
    levelRange: [60, 85],
    monsters: ['snowOwl', 'yeti', 'iceElemental', 'frostWolf'], boss: 'frostGiant'
  },
  {
    id: 'gruta-penhasco', name: 'Gruta do Penhasco', region: 'antiga', entrance: { x: W(0.28), y: H(0.45) }, floors: 3, theme: 'earth',
    levelRange: [30, 50],
    monsters: ['orc', 'bear', 'werewolf', 'treant'], boss: 'orcChief'
  },
  {
    id: 'caverna-abismo-sul', name: 'Caverna do Abismo Sul', region: 'brejo', entrance: { x: W(0.055), y: H(0.47) }, floors: 3, theme: 'swamp',
    levelRange: [40, 60],
    monsters: ['witch', 'zombie', 'frog', 'ghost'], boss: 'hydra'
  },
  {
    id: 'santuario-ouro', name: 'Santuário de Ouro', region: 'areia', entrance: { x: W(0.93), y: H(0.55) }, floors: 4, theme: 'tomb',
    levelRange: [80, 100],
    monsters: ['mummy', 'djinn', 'sandGolem', 'sandworm'], boss: 'pharaoh'
  },
  // --- Masmorras de Fronteira e Endgame (Crônicas da Praça da Vila) ---
  {
    id: 'covil-bandidos', name: 'Reduto do Capitão Bandido', region: 'antiga', entrance: { x: W(0.22), y: H(0.38) }, floors: 3, theme: 'earth',
    levelRange: [152, 175],
    monsters: ['bandit', 'knight', 'orc', 'werewolf'], boss: 'banditBoss'
  },
  {
    id: 'ninho-grifo', name: 'Pico do Grifo Guardião', region: 'areia', entrance: { x: W(0.84), y: H(0.58) }, floors: 3, theme: 'tomb',
    levelRange: [165, 195],
    monsters: ['golem', 'emberKnight', 'djinn', 'sandGolem'], boss: 'griffin'
  },
  // --- 4 Novas Cavernas dos Novos Biomas ---
  {
    id: 'gruta-ambar', name: 'Gruta de Âmbar', region: 'outono', entrance: { x: W(0.29), y: H(0.11) }, floors: 3, theme: 'earth',
    levelRange: [22, 40],
    monsters: ['bandit', 'bear', 'goblin', 'knight'], boss: 'orcChief'
  },
  {
    id: 'abismo-carmesim', name: 'Fenda Carmesim', region: 'canion', entrance: { x: W(0.665), y: H(0.405) }, floors: 3, theme: 'tomb',
    levelRange: [60, 82],
    monsters: ['golem', 'scorpion', 'sandGolem', 'knight'], boss: 'banditBoss'
  },
  {
    id: 'santuario-cristal', name: 'Santuário Cristalino', region: 'cristal', entrance: { x: W(0.84), y: H(0.12) }, floors: 3, theme: 'ice',
    levelRange: [85, 112],
    monsters: ['golem', 'iceElemental', 'djinn', 'gargoyle'], boss: 'frostGiant'
  },
  {
    id: 'cripta-brumas', name: 'Cripta das Brumas', region: 'brumas', entrance: { x: W(0.54), y: H(0.88) }, floors: 3, theme: 'swamp',
    levelRange: [120, 155],
    monsters: ['ashWraith', 'voidStalker', 'hellWarden', 'soulReaper'], boss: 'abyssLord'
  }
]);

/** Faixa de níveis de uma caverna (a da própria caverna ou a da região onde fica). */
export function caveLevelRange(cave) {
  return cave?.levelRange ?? REGION_INFO[cave?.region]?.levelRange ?? null;
}

// ---------- Torres (13 torres — pelo menos uma por região fora do Vale) ----------

const TOWER_SPOTS = {
  antiga: { name: 'Torre do Carvalho', x: W(0.35), y: H(0.58), floors: 3, theme: 'earth' },
  brejo: { name: 'Torre Afogada', x: W(0.085), y: H(0.50), floors: 3, theme: 'swamp' },
  gelo: { name: 'Torre de Gelo', x: W(0.50), y: H(0.14), floors: 3, theme: 'ice' },
  areia: { name: 'Torre dos Ventos', x: W(0.81), y: H(0.47), floors: 4, theme: 'tomb' },
  esmeralda: { name: 'Torre do Farol', x: W(0.24), y: H(0.86), floors: 3, theme: 'sea' },
  brasa: { name: 'Torre de Cinzas', x: W(0.79), y: H(0.80), floors: 4, theme: 'fire' },
  geloLeste: { name: 'Torre do Horizonte', region: 'gelo', x: W(0.59), y: H(0.18), floors: 4, theme: 'ice' },
  brejoSul: { name: 'Torre do Pântano', region: 'brejo', x: W(0.045), y: H(0.56), floors: 4, theme: 'swamp' },
  antigaSul: { name: 'Torre das Sombras', region: 'antiga', x: W(0.37), y: H(0.48), floors: 4, theme: 'earth' },
  // 4 Torres dos novos biomas
  outono: { name: 'Torre do Carvalho Dourado', region: 'outono', x: W(0.24), y: H(0.21), floors: 3, theme: 'earth' },
  canion: { name: 'Torre do Desfiladeiro', region: 'canion', x: W(0.655), y: H(0.58), floors: 4, theme: 'tomb' },
  cristal: { name: 'Torre da Espiral Arcana', region: 'cristal', x: W(0.91), y: H(0.19), floors: 4, theme: 'ice' },
  brumas: { name: 'Torre da Neblina Eterna', region: 'brumas', x: W(0.44), y: H(0.87), floors: 4, theme: 'swamp' }
};

export const TOWERS = Object.freeze(Object.entries(TOWER_SPOTS).map(([key, spot]) => {
  const region = spot.region ?? key;
  return Object.freeze({
    id: `torre-${key}`,
    name: spot.name,
    region,
    tower: true,
    entrance: Object.freeze({ x: spot.x, y: spot.y }),
    floors: spot.floors,
    theme: spot.theme,
    monsters: Object.freeze([...new Set([...REGION_SPAWNS[region].day, ...REGION_SPAWNS[region].night])]),
    boss: null
  });
}));
export const TOWERS_BY_REGION = Object.freeze(Object.fromEntries(TOWERS.map((tower) => [tower.region, tower])));

/** Cavernas e torres: tudo que tem entrada no mapa e andares no subterrâneo. */
// Ao fim para manter as coordenadas de todos os andares antigos.
export const SECRET_FALLS = Object.freeze({
  id:'veu-da-lua', name:'Gruta do Véu da Lua', region:'vale', secret:true,
  entrance:{x:CAMP_POINT.x-690,y:CAMP_POINT.y+520}, floors:2, theme:'sea',
  monsters:['bat','wolf'], levelRange:[6,12], boss:'frostWolf'
});
export const DUNGEONS = Object.freeze([...CAVES, ...TOWERS, SECRET_FALLS]);
export const CAVES_BY_ID = Object.freeze(Object.fromEntries(DUNGEONS.map((cave) => [cave.id, cave])));

/** Faixa de níveis de um andar da torre: sobe a cada andar até o teto da região. */
export function towerFloorRange(tower, floor) {
  const [lo, hi] = REGION_INFO[tower.region].levelRange;
  const span = hi - lo;
  const index = Math.max(0, Math.min(tower.floors - 1, floor));
  return [lo + Math.round((span * index) / tower.floors), lo + Math.round((span * (index + 1)) / tower.floors)];
}

/** Faixa de níveis de uma sala (andar da torre) ou da caverna inteira. */
export function dungeonLevelRange(dungeon, floor = 0) {
  return dungeon?.tower ? towerFloorRange(dungeon, floor) : caveLevelRange(dungeon);
}

/** Lista de salas (caverna, andar) na ordem do subterrâneo. */
export const CAVE_ROOMS = Object.freeze(DUNGEONS.flatMap((cave) =>
  Array.from({ length: cave.floors }, (_, floor) => ({ cave: cave.id, floor }))
).map((room, index) => {
  const column = index % ROOMS_PER_ROW;
  const row = Math.floor(index / ROOMS_PER_ROW);
  const col0 = 5 + column * (ROOM_COLS + ROOM_GAP);
  const row0 = UNDERGROUND_FIRST_ROW + row * (ROOM_ROWS + ROOM_GAP);
  return Object.freeze({ ...room, index, col0, row0, x: col0 * TILE, y: row0 * TILE, width: ROOM_COLS * TILE, height: ROOM_ROWS * TILE });
}));

export function caveRoom(caveId, floor) {
  return CAVE_ROOMS.find((room) => room.cave === caveId && room.floor === floor) ?? null;
}

export function roomAt(x, y) {
  return CAVE_ROOMS.find((room) => x >= room.x && x < room.x + room.width && y >= room.y && y < room.y + room.height) ?? null;
}

/**
 * Planta de uma sala: túnel sinuoso da escada de subida (esquerda) até a de
 * descida/arena do chefe (direita), com câmaras laterais. Devolve uma grade
 * ROOM_COLS x ROOM_ROWS (1 = chão) e os pontos de entrada e saída (em quadrados).
 */
export function carveRoom(room) {
  const cols = ROOM_COLS;
  const rows = ROOM_ROWS;
  const grid = new Uint8Array(cols * rows);
  if (room.cave === SECRET_FALLS.id && room.floor===0) {
    // Seis gargalos de um piso, separados por pequenas salas de descanso.
    for (let x=1; x<cols-1; x++) {
      const width = x>=5 && (x-5)%4===0 ? 1 : 3;
      for (let y=10-width; y<=10+width; y++) grid[y*cols+x]=1;
    }
    return {grid,entry:{col:2,row:10},exit:{col:27,row:10},chambers:[]};
  }
  const seed = 500 + room.index * 17;
  const open = (cx, cy, radius) => {
    for (let y = Math.floor(cy - radius); y <= Math.ceil(cy + radius); y += 1) {
      for (let x = Math.floor(cx - radius); x <= Math.ceil(cx + radius); x += 1) {
        if (x < 1 || y < 1 || x >= cols - 1 || y >= rows - 1) continue;
        const rough = radius + (hash(x, y, seed) - 0.5) * 0.9;
        if ((x - cx) ** 2 + (y - cy) ** 2 <= rough * rough) grid[y * cols + x] = 1;
      }
    }
  };
  const entry = { col: 3, row: 3 + Math.floor(hash(1, 2, seed) * (rows - 6)) };
  const exit = { col: cols - 5, row: 3 + Math.floor(hash(3, 4, seed) * (rows - 6)) };
  const points = [entry];
  for (let step = 1; step <= 4; step += 1) {
    points.push({ col: 3 + step * ((cols - 8) / 5), row: 3 + hash(step, 9, seed) * (rows - 6) });
  }
  points.push(exit);
  for (let index = 0; index + 1 < points.length; index += 1) {
    const a = points[index];
    const b = points[index + 1];
    const length = Math.max(1, Math.hypot(b.col - a.col, b.row - a.row));
    for (let t = 0; t <= length; t += 0.5) {
      const k = t / length;
      open(a.col + (b.col - a.col) * k, a.row + (b.row - a.row) * k, 1.6 + hash(Math.round(t), index, seed) * 1.1);
    }
  }
  const chambers = [];
  for (let index = 0; index < 4; index += 1) {
    const col = 6 + hash(index, 30, seed) * (cols - 12);
    const row = 4 + hash(index, 31, seed) * (rows - 8);
    const radius = 2.6 + hash(index, 32, seed) * 1.6;
    open(col, row, radius);
    const nearest = points.reduce((best, point) =>
      Math.hypot(point.col - col, point.row - row) < Math.hypot(best.col - col, best.row - row) ? point : best, points[0]);
    const length = Math.hypot(nearest.col - col, nearest.row - row);
    for (let t = 0; t <= length; t += 0.5) {
      const k = t / Math.max(1, length);
      open(col + (nearest.col - col) * k, row + (nearest.row - row) * k, 1.4);
    }
    chambers.push({ col: Math.round(col), row: Math.round(row) });
  }
  open(entry.col, entry.row, 2.4);
  open(exit.col, exit.row, room.isLast ? 4.2 : 2.4);
  return { grid, entry, exit, chambers };
}

// Custo em moedas para viajar pelo mapa (M) até um local já descoberto; o acampamento é grátis.
export const FAST_TRAVEL_COST = 10;

// ---------- Portos (viagem de barco entre continente e as 3 ilhas) ----------

export const DOCKS = Object.freeze([
  { id: 'porto-brejo', name: 'Porto do Brejo', region: 'brejo', x: W(0.08), price: 0 },
  { id: 'porto-austral', name: 'Porto Austral', region: 'brejo', x: W(0.045), price: 0 },
  { id: 'porto-leste', name: 'Porto do Leste', region: 'antiga', x: W(0.32), price: 0 },
  { id: 'porto-canion', name: 'Porto Carmesim', region: 'canion', x: W(0.655), price: 0 },
  { id: 'porto-areia', name: 'Porto das Dunas', region: 'areia', x: W(0.86), price: 0 },
  { id: 'porto-esmeralda', name: 'Porto Esmeralda', region: 'esmeralda', x: W(0.20), island: 'esmeralda', price: 0 },
  { id: 'ancoradouro-piratas', name: 'Ancoradouro dos Piratas', region: 'esmeralda', x: W(0.145), island: 'esmeralda', price: 0 },
  { id: 'porto-brumas', name: 'Porto das Brumas', region: 'brumas', x: W(0.50), island: 'brumas', price: 0 },
  { id: 'porto-brasa', name: 'Porto de Brasa', region: 'brasa', x: W(0.79), island: 'brasa', price: 0 }
]);
// Preço da passagem (moedas) entre portos.
export const BOAT_FARE = 15;

// ---------- Estradas continentais (terra batida: +30% de velocidade) ----------
// Os quatro caminhos partem das avenidas da praça. Ramais usam os mesmos
// entroncamentos para navegação, placas, encontros e mapa de pergaminho.
const pt = (x, y) => [W(x), H(y)];
const capital = pt(.50,.50);
const bosque = pt(.347,.317);
const passos = pt(.50,.294);
const ponte = pt(.323,.456);
const feira = pt(.668,.478);
const cais = (id) => {
  const dock = dockPosition(DOCKS.find(d => d.id === id));
  return [dock.x, dock.y - TILE];
};
export const ROADS = Object.freeze([
  { name: 'Estrada da Floresta', points: [capital, pt(.465,.50),pt(.414,.483),pt(.374,.489),ponte,pt(.25,.416),pt(.196,.445),pt(.125,.416),pt(.065,.397)] },
  { name: 'Caminho dos Reis', points: [capital,pt(.50,.46),pt(.479,.403),pt(.487,.351),passos,pt(.465,.227),pt(.441,.129),pt(.50,.146),pt(.56,.14)] },
  { name: 'Estrada do Cânion', points: [capital,pt(.542,.50),pt(.582,.475),pt(.628,.47),feira,pt(.72,.443),pt(.754,.457),pt(.81,.47),pt(.88,.42)] },
  { name: 'Estrada do Porto', points: [capital,pt(.50,.54),pt(.467,.578),pt(.405,.607),pt(.35,.58),cais('porto-leste')] },
  { name: 'Estrada do Outono', points: [passos,pt(.417,.311),bosque,pt(.285,.24),pt(.28,.19),pt(.20,.167),pt(.162,.117)] },
  { name: 'Trilha do Âmbar', points: [ponte,pt(.306,.402),bosque] },
  { name: 'Estrada do Brejo', points: [pt(.065,.397),pt(.055,.47),pt(.08,.55),cais('porto-brejo')] },
  { name: 'Estrada do Penhasco', points: [ponte,pt(.32,.54),pt(.35,.58)] },
  { name: 'Rota das Dunas', points: [pt(.88,.42),pt(.90,.497),pt(.93,.55),pt(.86,.59),cais('porto-areia')] },
  { name: 'Estrada de Cristal', points: [pt(.56,.14),pt(.628,.178),pt(.756,.158),pt(.84,.12),pt(.91,.19)] },
  { name: 'Passagem do Bastião', points: [feira,pt(.665,.405),pt(.613,.335),pt(.628,.178)] },
  { name: 'Estrada Carmesim', points: [feira,pt(.669,.522),pt(.655,.58),cais('porto-canion')] },
  { name: 'Trilha dos Lenheiros', points: [pt(.25,.416),pt(.188,.516),pt(.23,.568),pt(.32,.54)] },
  { name: 'Caminho Austral', points: [pt(.055,.47),pt(.045,.56),cais('porto-austral')] },
  { name: 'Caminho da Colina Verde', points: [pt(.542,.50),pt(.542,.52), pt(.534,.528),pt(.525,.538),pt(.50,.54)] }
]);
const ROAD_HALF_WIDTH = TILE * 0.8;
// Os barcos ligam a malha continental às trilhas locais de cada ilha.
const landing = id => {
  const dock = dockPosition(DOCKS.find(d => d.id === id));
  return [dock.x, dock.y + TILE];
};
export const ISLAND_TRAILS = Object.freeze([
  { name: 'Trilha do Farol', points: [landing('porto-esmeralda'), pt(.20,.81), pt(.19,.84), pt(.225,.845), pt(.248,.815)] },
  { name: 'Caminho da Enseada', points: [landing('ancoradouro-piratas'), pt(.155,.829), pt(.19,.84), pt(.18,.882)] },
  { name: 'Trilha da Neblina', points: [landing('porto-brumas'), pt(.505,.807),pt(.49,.84), pt(.458,.848), pt(.445,.865)] },
  { name: 'Passo do Observatório', points: [pt(.49,.84), pt(.518,.852),pt(.552,.82)] },
  { name: 'Trilha das Cinzas', points: [landing('porto-brasa'), pt(.785,.805), pt(.78,.85), pt(.795,.856), pt(.81,.875), pt(.845,.895),pt(.87,.885)] }
]);
export const WORLD_ROADS = Object.freeze([...ROADS, ...ISLAND_TRAILS]);
const ROAD_SEGMENTS = WORLD_ROADS.flatMap((road) => {
  const segments = [];
  for (let i = 0; i < road.points.length - 1; i += 1) {
    const [ax, ay] = road.points[i];
    const [bx, by] = road.points[i + 1];
    segments.push({ ax, ay, bx, by });
  }
  return segments;
});

function segmentDistance(px, py, seg) {
  const dx = seg.bx - seg.ax;
  const dy = seg.by - seg.ay;
  const lengthSq = dx * dx + dy * dy;
  let t = lengthSq === 0 ? 0 : ((px - seg.ax) * dx + (py - seg.ay) * dy) / lengthSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (seg.ax + t * dx), py - (seg.ay + t * dy));
}

/** O ponto (x, y) do mundo está em cima de uma estrada? */
export function roadAt(x, y) {
  for (const seg of ROAD_SEGMENTS) {
    if (x < Math.min(seg.ax, seg.bx) - ROAD_HALF_WIDTH || x > Math.max(seg.ax, seg.bx) + ROAD_HALF_WIDTH ||
        y < Math.min(seg.ay, seg.by) - ROAD_HALF_WIDTH || y > Math.max(seg.ay, seg.by) + ROAD_HALF_WIDTH) continue;
    if (segmentDistance(x, y, seg) < ROAD_HALF_WIDTH) return true;
  }
  return false;
}

/**
 * Posição de cada porto: começa na terra e anda para o sul (continente) ou
 * para o norte (ilhas) até achar o mar. Devolve o ponto do píer na areia e o barco na água.
 */
export function dockPosition(dock) {
  const direction = dock.island ? -1 : 1;
  let y = dock.island ? ISLANDS[dock.island].cy : H(0.57);
  let lastLand = y;
  for (let step = 0; step < 520; step += 1) {
    const terrain = terrainAt(dock.x, y);
    if (terrain === T.SEA) break;
    lastLand = y;
    y += direction * 12;
  }
  const shore = Math.floor(lastLand / TILE) * TILE + TILE / 2;
  return {
    x: Math.floor(dock.x / TILE) * TILE + TILE / 2,
    y: shore - direction * TILE,
    boatY: shore + direction * TILE * 2.2
  };
}

// ---------- Estruturas Monumentais do Mundo (16 marcos icônicos nos 11 biomas) ----------
// Cada estrutura referencia um quadro de `structures-atlas` (`spriteKey`) e alimenta
// RegionWorld.js, MapRenderer.js e WorldMapOverlay.js.
export const WORLD_STRUCTURES = Object.freeze([
  Object.freeze({
    id: 'botica-fronteira', kind: 'bazaar', name: 'Botica da Fronteira', region: 'vale',
    ...inValley(680, 1720), spriteKey: 'bakery-herbalist', radius: 74, solid: true,
    banner: 'Bancada de ervas frescas onde Boticária Lívia seca tônicos do Vale.'
  }),
  Object.freeze({
    id: 'castelo-eldoria', kind: 'castle', name: 'Cidadela de Eldoria', region: 'outono',
    x: W(0.28), y: H(0.18), spriteKey: 'castle-keep', radius: 112, solid: true,
    banner: 'Fortaleza antiga erguida sobre o Bosque Dourado para guardar as estradas do norte.'
  }),
  Object.freeze({
    id: 'taverna-encruzilhada', kind: 'hall', name: 'Estalagem da Encruzilhada', region: 'outono',
    x: W(0.16), y: H(0.11), spriteKey: 'tavern', radius: 82, solid: true,
    banner: 'Parada acolhedora de mercadores e viajantes entre o Vale e o Bosque Dourado.'
  }),
  Object.freeze({
    id: 'camara-penhasco', kind: 'hall', name: 'Salão do Conselho Antigo', region: 'antiga',
    x: W(0.32), y: H(0.36), spriteKey: 'town-hall', radius: 92, solid: true,
    banner: 'Antiga casa de conselho onde os guardiões selavam pactos da Floresta Antiga.'
  }),
  Object.freeze({
    id: 'ponte-raizes', kind: 'ruin', name: 'Arco das Raízes Antigas', region: 'antiga',
    x: W(0.18), y: H(0.51), spriteKey: 'ruin-arch', radius: 86, solid: false,
    banner: 'Arco de pedra coberto de musgo que marca a antiga estrada real da mata.'
  }),
  Object.freeze({
    id: 'farol-brejo', kind: 'lighthouse', name: 'Farol do Brejo', region: 'brejo',
    x: W(0.095), y: H(0.59), spriteKey: 'coastal-lighthouse', radius: 72, solid: true,
    banner: 'Torre costeira que guia barcos através das águas turvas do Brejo Sombrio.'
  }),
  Object.freeze({
    id: 'salao-nordico', kind: 'hall', name: 'Salão dos Caçadores do Norte', region: 'gelo',
    x: W(0.48), y: H(0.21), spriteKey: 'nordic-lodge', radius: 86, solid: true,
    banner: 'Refúgio de troncos aquecido por grandes braseiros no coração dos Picos Gelados.'
  }),
  Object.freeze({
    id: 'fortaleza-carmesim', kind: 'castle', name: 'Cidadela do Cânion Carmesim', region: 'canion',
    x: W(0.62), y: H(0.335), spriteKey: 'castle-keep', radius: 112, solid: true,
    banner: 'Bastião de pedra talhada vigiando as gargantas vermelhas do Cânion Carmesim.'
  }),
  Object.freeze({
    id: 'arco-carmesim', kind: 'ruin', name: 'Ponte de Pedra do Cânion', region: 'canion',
    x: W(0.66), y: H(0.505), spriteKey: 'ruin-arch', radius: 86, solid: false,
    banner: 'Antigo arco de pedra que ligava as caravanas do cânion ao Grande Deserto.'
  }),
  Object.freeze({
    id: 'piramide-sol', kind: 'pyramid', name: 'Pirâmide do Sol Esquecido', region: 'areia',
    x: W(0.88), y: H(0.51), spriteKey: 'desert-pyramid', radius: 118, solid: true,
    banner: 'Monumento dourado erguido pelos reis antigos sobre as dunas sem fim.'
  }),
  Object.freeze({
    id: 'bazar-oasis', kind: 'bazaar', name: 'Bazar do Grande Oásis', region: 'areia',
    x: W(0.81), y: H(0.39), spriteKey: 'oasis-bazaar', radius: 84, solid: true,
    banner: 'Mercado de tendas coloridas onde nômades negociam especiarias e água fresca.'
  }),
  Object.freeze({
    id: 'espiral-arcana', kind: 'spire', name: 'Torre dos Magos de Cristal', region: 'cristal',
    x: W(0.80), y: H(0.20), spriteKey: 'arcane-spire', radius: 88, solid: true,
    banner: 'Pináculo reluzente onde sábios estudam as linhas de energia dos portais.'
  }),
  Object.freeze({
    id: 'farol-esmeralda', kind: 'lighthouse', name: 'Farol da Costa Esmeralda', region: 'esmeralda',
    x: W(0.255), y: H(0.81), spriteKey: 'coastal-lighthouse', radius: 72, solid: true,
    banner: 'Sentinelas acendem esta lanterna para orientar embarcações na Ilha Esmeralda.'
  }),
  Object.freeze({
    id: 'porto-palafitas', kind: 'bazaar', name: 'Casa dos Navegantes', region: 'esmeralda',
    x: W(0.175), y: H(0.89), spriteKey: 'harbor-house', radius: 78, solid: true,
    banner: 'Trapiche de madeira sobre palafitas onde pescadores trocam mapas e pérolas.'
  }),
  Object.freeze({
    id: 'bastiao-obsidiana', kind: 'bastion', name: 'Bastião de Obsidiana', region: 'brasa',
    x: W(0.88), y: H(0.83), spriteKey: 'volcanic-bastion', radius: 108, solid: true,
    banner: 'Fortaleza negra forjada na rocha vulcânica perto das portas do Abismo.'
  }),
  Object.freeze({
    id: 'espiral-brumas', kind: 'spire', name: 'Observatório das Brumas', region: 'brumas',
    x: W(0.56), y: H(0.82), spriteKey: 'arcane-spire', radius: 88, solid: true,
    banner: 'Pináculo envolto em névoa onde antigos vigias observavam o mar de Eldoria.'
  })
]);

export const WORLD_STRUCTURES_BY_ID = Object.freeze(
  Object.fromEntries(WORLD_STRUCTURES.map((structure) => [structure.id, structure]))
);

// ---------- Vilarejos nomeados (12 vilas organizadas pelos 11 biomas) ----------
// Cada vilarejo tem tema visual (`theme`), 3 casas organizadas em praça, morador (tecla E),
// cama e Pedra Rúnica.
export const VILLAGES = Object.freeze([
  {
    id: 'vila-vale', name: 'Aldeia da Colina Verde', region: 'vale', theme: 'vale', ...inValley(2340, 1740),
    houses: [[-105, -25], [0, -78], [105, -20]],
    lines: [
      'A Aldeia da Colina Verde vive sob a proteção do acampamento principal!',
      'Boticária Lívia costuma trocar ervas com a Botica da Fronteira, a oeste.',
      'Siga a Estrada do Outono a nordeste para conhecer o Bosque Dourado.'
    ]
  },
  {
    id: 'vila-abeto', name: 'Vila do Velho Abeto', region: 'outono', theme: 'outono', x: W(0.20), y: H(0.16),
    houses: [[-105, -25], [0, -78], [105, -20]],
    lines: [
      'Boticária Lívia prepara tônicos sob as bandeirinhas da praça — e Lina Mercadora sempre traz novidades da feira!',
      'O Vigia da Ordem disse que a Cidadela de Eldoria fica logo a leste daqui.',
      'Toque a Pedra Rúnica junto ao Velho Abeto antes de seguir pela Estrada do Outono!'
    ]
  },
  {
    id: 'vila-penhasco', name: 'Vila do Penhasco', region: 'antiga', theme: 'antiga', x: W(0.25), y: H(0.41),
    houses: [[-110, -30], [0, -80], [110, -20]],
    lines: ['Bem-vindo à Vila do Penhasco! A Gruta do Penhasco fica logo a sudeste.', 'Cuidado com os bandidos do Capitão Malcor na Floresta Antiga.', 'Se precisar de suprimentos, volte ao acampamento pela estrada.']
  },
  {
    id: 'vila-lenheiros', name: 'Vila dos Lenheiros', region: 'antiga', theme: 'antiga', x: W(0.23), y: H(0.56),
    houses: [[-100, -20], [10, -72], [105, -15]],
    lines: ['Aqui cortamos madeira antiga para os navios do Porto do Leste.', 'O Arco das Raízes Antigas fica a oeste — ótimo lugar para explorar.', 'À noite, cavaleiros corrompidos rondam as clareiras mais fundas.']
  },
  {
    id: 'vila-brejo', name: 'Vila do Brejo Fundo', region: 'brejo', theme: 'brejo', x: W(0.065), y: H(0.39),
    houses: [[-90, -20], [20, -60], [100, 10]],
    lines: ['Cuidado onde pisa, forasteiro. A Gruta Afogada é logo ali embaixo.', 'O Porto do Brejo leva às ilhas de barco.', 'As bruxas do brejo gostam de visitantes... à noite.']
  },
  {
    id: 'aldeia-gelo', name: 'Aldeia do Gelo Branco', region: 'gelo', theme: 'gelo', x: W(0.44), y: H(0.12),
    houses: [[-100, 20], [10, -55], [100, 30]],
    lines: ['Frio de rachar aqui em cima... A Caverna de Cristal guarda o gigante de gelo.', 'O Salão dos Caçadores do Norte fica ao sul daqui, sempre com fogo aceso.', 'Compre peles antes de seguir para o Bosque Cristalino!']
  },
  {
    id: 'vila-canion', name: 'Vila do Desfiladeiro', region: 'canion', theme: 'canion', x: W(0.628), y: H(0.462),
    houses: [[-105, -20], [0, -75], [105, -15]],
    lines: ['Bem-vindo ao Cânion Carmesim! A Cidadela vigia as rotas do norte.', 'Golens rúnicos despertam entre as rochas vermelhas ao meio-dia.', 'O Porto Carmesim ao sul liga o cânion às ilhas do mar!']
  },
  {
    id: 'vila-dunas', name: 'Vila das Dunas', region: 'areia', theme: 'areia', x: W(0.75), y: H(0.45),
    houses: [[-100, 0], [0, -70], [100, 10]],
    lines: ['Areia nos ouvidos, ouro nos bolsos. Bem-vindo à Vila das Dunas!', 'A Pirâmide do Sol Esquecido e a Tumba do Faraó ficam a leste.', 'Não ande à noite: as múmias saem das tumbas.']
  },
  {
    id: 'vila-cristal', name: 'Vila da Clareira Arcana', region: 'cristal', theme: 'cristal', x: W(0.75), y: H(0.15),
    houses: [[-100, -20], [0, -74], [105, -15]],
    lines: ['Os cristais cantam quando o vento desce dos Picos Gelados.', 'A Torre dos Magos de Cristal brilha a sudeste da nossa praça.', 'Se precisar de cristais azuis para a forja, o Santuário Cristalino fica logo ali!']
  },
  {
    id: 'vila-esmeralda', name: 'Vila da Enseada Esmeralda', region: 'esmeralda', theme: 'esmeralda', x: W(0.19), y: H(0.84),
    houses: [[-95, -20], [10, -70], [95, 15]],
    lines: [
      'Brisa do mar e peixe fresco! Descansar aqui renova as forças antes da Torre do Farol.',
      'Bandidos e piratas disputam os baús escondidos entre os coqueiros.',
      'O Guardião de Durn passou por esta enseada procurando sinais dos arcos dourados.'
    ]
  },
  {
    id: 'posto-portal', name: 'Posto do Portal Rúnico', region: 'brasa', theme: 'brasa', x: W(0.78), y: H(0.85),
    houses: [[-95, -15], [5, -65], [95, 10]],
    lines: [
      'Mesmo sob cinzas, mantemos as lanternas acesas para os viajantes do Abismo.',
      'Sentinelas das Brasas patrulham as encostas — leve poções grandes da botica!',
      'Dizem que o arco dourado da vila ressoa com o Pico do Grifo no Grande Deserto.'
    ]
  },
  {
    id: 'vila-brumas', name: 'Vila do Cais Nebuloso', region: 'brumas', theme: 'brumas', x: W(0.49), y: H(0.84),
    houses: [[-95, -20], [0, -70], [95, 15]],
    lines: [
      'Poucos navios ousam atracar no Arquipélago das Brumas. Fique perto das lanternas.',
      'O Observatório das Brumas a leste ainda preserva mapas das eras antigas.',
      'Apenas heróis veteranos saem vivos da Cripta das Brumas ao sul.'
    ]
  }
]);

// ---------- Placas de sinalização ao longo das estradas ----------
function roadSigns() {
  const pois = [
    ...CAVES.map((cave) => ({ x: cave.entrance.x, y: cave.entrance.y, name: cave.name })),
    ...Object.values(TOWERS).map((tower) => ({ x: tower.entrance.x, y: tower.entrance.y, name: tower.name })),
    ...DOCKS.map((dock) => ({ x: dock.x, y: dockPosition(dock).y, name: dock.name })),
    ...VILLAGES.map((village) => ({ x: village.x, y: village.y, name: village.name })),
    ...WORLD_STRUCTURES.map((structure) => ({ x: structure.x, y: structure.y, name: structure.name }))
  ];
  const signs = [];
  for (const road of ROADS) {
    const end = road.points[road.points.length - 1];
    let poi = null;
    let bestDistance = Infinity;
    for (const candidate of pois) {
      const distance = Math.hypot(candidate.x - end[0], candidate.y - end[1]);
      if (distance < bestDistance) { bestDistance = distance; poi = candidate; }
    }
    if (!poi || bestDistance > 1200) poi = { x: end[0], y: end[1], name: road.name };
    for (let i = 0; i < road.points.length - 1; i += 1) {
      const [ax, ay] = road.points[i];
      const [bx, by] = road.points[i + 1];
      const length = Math.hypot(bx - ax, by - ay);
      if (length < 1) continue;
      const nx = -(by - ay) / length;
      const ny = (bx - ax) / length;
      const steps = Math.max(1, Math.floor(length / 360));
      for (let s = 1; s <= steps; s += 1) {
        const t = s / steps;
        const side = s % 2 === 0 ? 1 : -1;
        let placed = null;
        for (const [ox, oy] of [[nx * 34 * side, ny * 34 * side], [nx * 34 * -side, ny * 34 * -side], [0, 0]]) {
          const x = Math.round(ax + (bx - ax) * t + ox);
          const y = Math.round(ay + (by - ay) * t + oy);
          if (!BLOCKING.has(terrainAt(x, y))) { placed = { x, y }; break; }
        }
        if (!placed) continue;
        const { x, y } = placed;
        if (Math.hypot(x - CAMP_POINT.x, y - CAMP_POINT.y) < 540 ||
            signs.some(sign => Math.hypot(x - sign.x, y - sign.y) < 240)) continue;
        let near = null;
        let nearBest = Infinity;
        for (const candidate of pois) {
          const distance = Math.hypot(candidate.x - x, candidate.y - y);
          if (distance < nearBest) { nearBest = distance; near = candidate; }
        }
        const target = near && nearBest <= 1600 ? near : poi;
        signs.push({ x, y, label: target.name, poi: target });
      }
    }
  }
  return signs;
}

/** Direção cardeal (8 ventos) de um vetor (dx, dy) em coordenadas de tela (y para baixo = sul). */
export function compass8(dx, dy) {
  const names = ['L', 'SE', 'S', 'SO', 'O', 'NO', 'N', 'NE'];
  const angle = Math.atan2(dy, dx);
  return names[((Math.round(angle / (Math.PI / 4)) % 8) + 8) % 8];
}

/** Ponto na polyline da estrada no parâmetro t (0..1, proporcional ao comprimento). */
export function pointOnRoad(road, t) {
  const clamped = Math.max(0, Math.min(1, t));
  const points = road.points;
  let total = 0;
  const lengths = [];
  for (let i = 0; i < points.length - 1; i += 1) {
    const length = Math.hypot(points[i + 1][0] - points[i][0], points[i + 1][1] - points[i][1]);
    lengths.push(length);
    total += length;
  }
  let target = clamped * total;
  for (let i = 0; i < lengths.length; i += 1) {
    if (target <= lengths[i] || i === lengths.length - 1) {
      const local = lengths[i] > 0 ? target / lengths[i] : 0;
      const [ax, ay] = points[i];
      const [bx, by] = points[i + 1];
      return { x: ax + (bx - ax) * local, y: ay + (by - ay) * local };
    }
    target -= lengths[i];
  }
  return { x: points[points.length - 1][0], y: points[points.length - 1][1] };
}

/** Placas de estrada do mundo inteiro (px): { x, y, label, poi }. */
export const ROAD_SIGNS = Object.freeze(roadSigns());

// ---------- Baús de tesouro escondidos no overworld ----------
function treasureSpots() {
  const spots = [];
  const blockers = [
    ...CAVES.map((cave) => ({ x: cave.entrance.x, y: cave.entrance.y })),
    ...Object.values(TOWERS).map((tower) => tower.entrance ?? { x: tower.x, y: tower.y }),
    ...DOCKS.map((dock) => ({ x: dock.x, y: dockPosition(dock).y })),
    ...VILLAGES.flatMap((village) => [{ x: village.x, y: village.y }, ...village.houses.map(([dx, dy]) => ({ x: village.x + dx, y: village.y + dy }))]),
    ...WORLD_STRUCTURES.map((structure) => ({ x: structure.x, y: structure.y })),
    CAMP_POINT
  ];
  for (let row = 6; row < OVERWORLD_ROWS - 6; row += 16) {
    for (let col = 6; col < WORLD_COLS - 6; col += 16) {
      const x = col * TILE + TILE / 2;
      const y = row * TILE + TILE / 2;
      const terrain = terrainAt(x, y);
      if (BLOCKING.has(terrain) || terrain === T.MURK || terrain === T.ICE) continue;
      if (Math.hypot(x - CAMP_POINT.x, y - CAMP_POINT.y) < 1400) continue;
      if (blockers.some((blocker) => Math.hypot(blocker.x - x, blocker.y - y) < 420)) continue;
      if (hash(col, row, 551) < 0.14) spots.push({ id: `w${col}_${row}`, x, y, region: regionAt(x, y) });
    }
  }
  return spots;
}

/** Baús de tesouro do overworld: { id, x, y, region }. */
export const TREASURE_SPOTS = Object.freeze(treasureSpots());

// Monstros novos também aparecem no Vale (somados às zonas antigas).
export const VALLEY_EXTRA_SPAWNS = Object.freeze({ day: ['rat', 'snake'], night: ['bat'] });

export const REGION_KEYS = Object.freeze(Object.keys(REGION_INFO).filter((key) => key !== 'caverna'));

/** Remove poças/lagos encostados no Vale (lá o chão é a grama antiga, sem borda). */
function cleanGrid(grid) {
  const { cols, rows, terrain } = grid;
  const fallback = { [T.MURK]: T.SWAMP, [T.ICE]: T.SNOW };
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const kind = terrain[row * cols + col];
      if (!fallback[kind]) continue;
      let nearValley = false;
      for (let dy = -1; dy <= 1 && !nearValley; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          const c = col + dx;
          const r = row + dy;
          if (c < 0 || r < 0 || c >= cols || r >= rows) continue;
          if (terrain[r * cols + c] === T.VALLEY) { nearValley = true; break; }
        }
      }
      if (nearValley) terrain[row * cols + col] = fallback[kind];
    }
  }
  return grid;
}

// ---------- Grade de terreno (todo o mundo, inclusive as salas das cavernas) ----------

let cachedTerrainGrid = null;

/** Monta (ou devolve do cache) a grade de terrenos do mundo inteiro. */
export function buildTerrainGrid() {
  if (cachedTerrainGrid) return cachedTerrainGrid;
  cachedTerrainGrid = buildTerrainGridUncached();
  return cachedTerrainGrid;
}

/** Versão sem cache (testes que precisam de uma grade nova). */
export function buildTerrainGridUncached() {
  const cols = WORLD_COLS;
  const rows = TOTAL_ROWS;
  const terrain = new Uint8Array(cols * rows).fill(T.VOID);
  for (let row = 0; row < OVERWORLD_ROWS; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      terrain[row * cols + col] = terrainAt(col * TILE + TILE / 2, row * TILE + TILE / 2);
    }
  }
  cleanGrid({ cols, rows: OVERWORLD_ROWS, terrain });
  // Estradas: terra batida por cima de qualquer chão firme (nunca sobre água, lava, lodo ou gelo).
  for (let row = 0; row < OVERWORLD_ROWS; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const index = row * cols + col;
      const kind = terrain[index];
      if (BLOCKING.has(kind) || kind === T.MURK || kind === T.ICE) continue;
      const cx = col * TILE + TILE / 2;
      const cy = row * TILE + TILE / 2;
      const raw = terrainAt(cx, cy);
      if (BLOCKING.has(raw) || raw === T.MURK || raw === T.ICE) continue;
      if (roadAt(cx, cy)) terrain[index] = T.ROAD;
    }
  }
  const rooms = [];
  for (const room of CAVE_ROOMS) {
    const cave = CAVES_BY_ID[room.cave];
    const plan = carveRoom({ ...room, isLast: room.floor === cave.floors - 1 });
    for (let r = 0; r < ROOM_ROWS; r += 1) {
      for (let c = 0; c < ROOM_COLS; c += 1) {
        terrain[(room.row0 + r) * cols + room.col0 + c] = plan.grid[r * ROOM_COLS + c] ? T.CAVE : T.WALL;
      }
    }
    rooms.push({ ...room, plan });
  }
  return { cols, rows, terrain, rooms };
}

// ---------- Recursos das regiões ----------

export const REGION_NODES = Object.freeze({
  wood: { atlas: 'nature', frame: 'resource-wood', amount: [2, 4] },
  stone: { atlas: 'nature', frame: 'resource-stone', amount: [2, 4], requiresPickaxe: true },
  herbs: { atlas: 'nature', frame: 'resource-herbs', amount: [2, 3] },
  food: { atlas: 'biome', frame: 'node-food', amount: [2, 3] },
  iron: { atlas: 'biome', frame: 'node-iron', amount: [1, 3], requiresPickaxe: true },
  coal: { atlas: 'biome', frame: 'node-coal', amount: [2, 3], requiresPickaxe: true },
  gold: { atlas: 'biome', frame: 'node-gold', amount: [1, 2], requiresPickaxe: true },
  crystal: { atlas: 'biome', frame: 'node-crystal', amount: [1, 2], requiresPickaxe: true },
  magmaCore: { atlas: 'biome', frame: 'node-magmaCore', amount: [1, 1], requiresPickaxe: true }
});

/** Quais recursos nascem em cada terreno (peso). */
export const TERRAIN_NODES = Object.freeze({
  [T.FOREST]: { wood: 4, herbs: 2, stone: 1 },
  [T.AUTUMN]: { wood: 3, herbs: 3, food: 2, iron: 1 },
  [T.JUNGLE]: { wood: 2, food: 2, herbs: 2 },
  [T.SWAMP]: { herbs: 3, wood: 1 },
  [T.SNOW]: { stone: 2, crystal: 1.5, iron: 1 },
  [T.CANYON]: { stone: 3, iron: 2.5, coal: 1.5, gold: 1 },
  [T.SAND]: { stone: 1, gold: 1 },
  [T.DUNE]: { gold: 1 },
  [T.CRYSTAL]: { crystal: 3, gold: 1.5, stone: 1, herbs: 1 },
  [T.BEACH]: { food: 1, stone: 0.5 },
  [T.ASH]: { coal: 2, iron: 1.5, magmaCore: 0.4 },
  [T.MIST]: { crystal: 2, coal: 2, iron: 2, magmaCore: 0.5 }
});

/** Minérios no chão das cavernas, por tema. */
export const CAVE_NODES = Object.freeze({
  earth: { iron: 2, coal: 2 }, swamp: { herbs: 2, coal: 1 }, ice: { crystal: 3, iron: 1 },
  tomb: { gold: 3, stone: 1 }, sea: { gold: 2, iron: 1 }, fire: { magmaCore: 1.5, coal: 2 }
});

/** Dias até um recurso coletado nascer de novo. */
export const NODE_REGROW_DAYS = 2;

/** Centro de cada região (nome no mapa e destino dos atalhos "ver no mapa"). */
export const REGION_CENTERS = Object.freeze({
  antiga: { x: W(0.28), y: H(0.46) },
  outono: { x: W(0.24), y: H(0.15) },
  brejo: { x: W(0.071), y: H(0.44) },
  gelo: { x: W(0.52), y: H(0.14) },
  canion: { x: W(0.648), y: H(0.466) },
  areia: { x: W(0.84), y: H(0.47) },
  cristal: { x: W(0.82), y: H(0.15) },
  esmeralda: { x: W(0.18), y: H(0.845) },
  brumas: { x: W(0.50), y: H(0.85) },
  brasa: { x: W(0.825), y: H(0.87) }
});

/** Regiões onde cada terreno aparece (para dizer onde achar cada recurso). */
export const TERRAIN_REGIONS = Object.freeze({
  [T.FOREST]: ['antiga'],
  [T.AUTUMN]: ['outono'],
  [T.JUNGLE]: ['esmeralda'],
  [T.SWAMP]: ['brejo'],
  [T.SNOW]: ['gelo'],
  [T.CANYON]: ['canion'],
  [T.SAND]: ['areia'],
  [T.DUNE]: ['areia'],
  [T.CRYSTAL]: ['cristal'],
  [T.BEACH]: ['esmeralda', 'brumas', 'brasa'],
  [T.ASH]: ['brasa'],
  [T.MIST]: ['brumas']
});
