export const AUXILIARY_BUILDINGS = Object.freeze({
  sawmill: {
    name: 'Serraria', icon: 'SR', position: { x: -260, y: -155 },
    stockTypes: Object.freeze(['wood']),
    perkLabel: 'Produção contínua de madeira',
    levels: Object.fromEntries(Array.from({ length: 10 }, (_, i) => [String(i + 1), i < 3 ? 'Corta madeira e organiza toras.' : i < 7 ? 'Aumenta a produção de madeira.' : 'Serraria lendária com produção máxima.']))
  },
  mine: {
    name: 'Mina', icon: 'MN', position: { x: 260, y: -155 },
    stockTypes: Object.freeze(['stone', 'iron', 'coal']),
    perkLabel: 'Extração contínua de pedra, ferro e carvão',
    levels: Object.fromEntries(Array.from({ length: 10 }, (_, i) => [String(i + 1), i < 3 ? 'Extrai pedra e minério comum.' : i < 7 ? 'Abre novos veios e melhora a extração.' : 'Complexo mineiro lendário com cristais.']))
  },
  apothecary: {
    name: 'Botica da Vila', icon: 'BT', position: { x: -245, y: 120 },
    stockTypes: Object.freeze(['herbs', 'potion', 'moonherb']),
    perkLabel: 'Seca ervas, destila poções e aumenta a eficácia das curas',
    levels: Object.fromEntries(Array.from({ length: 10 }, (_, i) => [
      String(i + 1),
      i < 3
        ? 'Bancada de Boticária Lívia: seca ervas e prepara tônicos básicos.'
        : i < 7
          ? 'Alambique reforçado: destila poções de vida e conserva ervas lunares.'
          : 'Botica mestra da praça: produção máxima de ervas, poções e essências lunares.'
    ]))
  },
  merchantStall: {
    name: 'Tenda da Mercadora', icon: 'TM', position: { x: 245, y: 120 },
    stockTypes: Object.freeze(['food', 'seeds', 'fabric', 'gold']),
    perkLabel: 'Recebe fardos de caravana e melhora o giro comercial da vila',
    levels: Object.fromEntries(Array.from({ length: 10 }, (_, i) => [
      String(i + 1),
      i < 3
        ? 'Barraca listrada de Lina Mercadora: estoca mantimentos e sementes frescas.'
        : i < 7
          ? 'Posto de caravana: traz tecidos finos e melhores remessas das estradas.'
          : 'Empório da fronteira: rotas seguras entregam provisões e pepitas de ouro.'
    ]))
  },
  runeArch: {
    name: 'Marco Rúnico', icon: 'MR', position: { x: 0, y: -235 },
    stockTypes: Object.freeze(['crystal', 'ectoplasm', 'staminaPotion']),
    perkLabel: 'Canaliza energia do portal dourado para cristais e vigor de viagem',
    levels: Object.fromEntries(Array.from({ length: 10 }, (_, i) => [
      String(i + 1),
      i < 3
        ? 'Arco de pedra antigo: condensa poeira rúnica e revigora viajantes.'
        : i < 7
          ? 'Portal estabilizado: cristaliza ectoplasma e poções de vigor na praça.'
          : 'Santuário do Arco Dourado: ressonância plena com cristais azuis da fronteira.'
    ]))
  }
});

export const AUXILIARY_ORDER = Object.freeze(Object.keys(AUXILIARY_BUILDINGS));
export const auxiliaryLevelDescription = (key, level) => AUXILIARY_BUILDINGS[key]?.levels?.[String(level)] ?? '';
export const auxiliaryStockTypes = (key) => AUXILIARY_BUILDINGS[key]?.stockTypes ?? ['stone', 'iron', 'coal'];

/** Produção por coleta de cada construção auxiliar, escalando com o nível (1–10). */
export function auxiliaryProduction(key, level = 1) {
  const lv = Math.max(1, Math.min(10, Math.floor(Number(level) || 1)));
  switch (key) {
    case 'sawmill':
      return { wood: 4 + lv * 2 };
    case 'mine':
      return { stone: 3 + lv, iron: Math.max(1, Math.floor(lv / 2)), coal: Math.max(1, Math.floor(lv / 3)) };
    case 'apothecary':
      return {
        herbs: 3 + lv,
        ...(lv >= 2 ? { potion: Math.max(1, Math.floor(lv / 3)) } : {}),
        ...(lv >= 5 ? { moonherb: Math.max(1, Math.floor((lv - 3) / 2)) } : {})
      };
    case 'merchantStall':
      return {
        food: 3 + lv,
        seeds: 2 + Math.floor(lv / 2),
        ...(lv >= 3 ? { fabric: Math.max(1, Math.floor(lv / 3)) } : {}),
        ...(lv >= 7 ? { gold: Math.max(1, Math.floor((lv - 5) / 2)) } : {})
      };
    case 'runeArch':
      return {
        staminaPotion: Math.max(1, Math.floor((lv + 1) / 3)),
        ...(lv >= 3 ? { ectoplasm: Math.max(1, Math.floor(lv / 3)) } : {}),
        ...(lv >= 4 ? { crystal: Math.max(1, Math.floor((lv - 2) / 2)) } : {})
      };
    default:
      return { stone: 3 + lv };
  }
}

/** Bônus passivo temático (fração) conferido pelo nível da construção auxiliar. */
export function auxiliaryPerkBonus(key, level = 0) {
  const lv = Math.max(0, Math.min(10, Math.floor(Number(level) || 0)));
  if (lv <= 0) return {};
  if (key === 'apothecary') return { healBonusRatio: Number((lv * 0.03).toFixed(2)) };
  if (key === 'merchantStall') return { tradeBonusRatio: Number((lv * 0.025).toFixed(3)) };
  if (key === 'runeArch') return { xpBonusRatio: Number((lv * 0.015).toFixed(3)) };
  return {};
}

export function auxiliaryUpgradeCost(key, nextLevel) {
  if (!AUXILIARY_BUILDINGS[key] || nextLevel < 1 || nextLevel > 10) return null;
  if (key === 'apothecary') {
    const wood = 16 + (nextLevel - 1) * 10;
    const herbs = 8 + (nextLevel - 1) * 6;
    const stone = 6 + (nextLevel - 1) * 5;
    const moonherb = nextLevel >= 5 ? nextLevel - 4 : 0;
    return { wood, herbs, stone, ...(moonherb ? { moonherb } : {}), coins: 18 + (nextLevel - 1) * 14 };
  }
  if (key === 'merchantStall') {
    const wood = 18 + (nextLevel - 1) * 10;
    const fabric = 4 + (nextLevel - 1) * 3;
    const iron = nextLevel >= 4 ? 2 + (nextLevel - 4) * 3 : 0;
    return { wood, fabric, ...(iron ? { iron } : {}), coins: 22 + (nextLevel - 1) * 15 };
  }
  if (key === 'runeArch') {
    const stone = 18 + (nextLevel - 1) * 12;
    const iron = 4 + (nextLevel - 1) * 3;
    const crystal = nextLevel >= 4 ? 1 + Math.floor((nextLevel - 3) / 2) : 0;
    return { stone, iron, ...(crystal ? { crystal } : {}), coins: 25 + (nextLevel - 1) * 18 };
  }
  const wood = 20 + (nextLevel - 1) * 12;
  const stone = 10 + (nextLevel - 1) * 9;
  const iron = nextLevel >= 4 ? 4 + (nextLevel - 4) * 5 : 0;
  return { wood, stone, ...(iron ? { iron } : {}), coins: 15 + (nextLevel - 1) * 12 };
}
