import { BUILDING_DEFS, buildingStat } from '../data/buildings.js';
import { buildingVisual } from '../data/buildingVisuals.js';

const WALL = BUILDING_DEFS.wall;
const TOWER = BUILDING_DEFS.tower;
// Item 19: muralha, portão, porta, tocha e obra pintados 2,6x maiores (escala do herói); torres 3x.
export const DEFENSE_VISUAL_SCALE = 2.6;

/** Calcula os 8 vértices do octógono regular com lados planos N/S/L/O (puro, sem Phaser). */
export function computeOctagonVertices(centerX, centerY, apothem) {
  const radius = apothem / Math.cos(Math.PI / 8);
  return Array.from({ length: 8 }, (_, index) => {
    const angle = Math.PI / 8 + index * (Math.PI / 4);
    return {
      x: centerX + Math.cos(angle) * radius,
      y: centerY + Math.sin(angle) * radius
    };
  });
}

/** Layout determinístico da Muralha (compartilhado entre 2D, 3D World3DRenderer e testes). */
export function computeWallLayout({
  centerX,
  centerY,
  level = 0,
  hp = 0,
  apothem = WALL.radius,
  doorOpenRatio = 0
} = {}) {
  const wallLevel = Math.max(0, Math.floor(Number(level) || 0));
  const maxHp = buildingStat('wall', 'hp', wallLevel) ?? 0;
  const clampedHp = wallLevel >= 1 ? Math.max(0, Math.min(maxHp, Number.isFinite(hp) ? hp : maxHp)) : 0;
  const hpRatio = maxHp > 0 ? clampedHp / maxHp : 0;
  const standing = wallLevel >= 1 && clampedHp > 0;
  const broken = wallLevel >= 1 && clampedHp <= 0;
  const stage = wallLevel >= 1 ? (buildingVisual('wall', wallLevel)?.stage ?? 1) : 0;
  const gateX = centerX;
  const gateY = centerY + apothem;
  const gateHalfWidth = Math.round(34 * DEFENSE_VISUAL_SCALE); // 88 px
  const signPos = { x: gateX + 104, y: gateY - 10 };
  const hasDoors = wallLevel >= 1 ? Boolean(buildingStat('wall', 'gates', wallLevel)) : false;
  const hasMoat = wallLevel >= 1 ? (buildingStat('wall', 'moatDamageRatio', wallLevel) ?? 0) > 0 : false;
  const hasSpikes = wallLevel >= 1 ? (buildingStat('wall', 'spikeDamage', wallLevel) ?? 0) > 0 : false;
  const hasElectric = wallLevel >= 1 ? (buildingStat('wall', 'electricDamage', wallLevel) ?? 0) > 0 : false;
  const vertices = computeOctagonVertices(centerX, centerY, apothem);
  const segments = [];
  for (let i = 0; i < vertices.length; i += 1) {
    const from = vertices[i];
    const to = vertices[(i + 1) % vertices.length];
    const isSouthEdge = Math.abs(from.y - gateY) < 2 && Math.abs(to.y - gateY) < 2;
    if (isSouthEdge) {
      const minX = Math.min(from.x, to.x);
      const maxX = Math.max(from.x, to.x);
      const leftEnd = Math.max(minX, gateX - gateHalfWidth);
      const rightStart = Math.min(maxX, gateX + gateHalfWidth);
      if (leftEnd - minX > 1) {
        segments.push({ index: i, part: 'south-left', x1: minX, y1: gateY, x2: leftEnd, y2: gateY });
      }
      if (maxX - rightStart > 1) {
        segments.push({ index: i, part: 'south-right', x1: rightStart, y1: gateY, x2: maxX, y2: gateY });
      }
    } else {
      segments.push({ index: i, part: 'full', x1: from.x, y1: from.y, x2: to.x, y2: to.y });
    }
  }
  const torches = wallLevel >= 1
    ? [-1, 1].map((side) => ({ x: gateX + side * 30 * DEFENSE_VISUAL_SCALE, y: gateY + 4 }))
    : [];
  return {
    level: wallLevel,
    stage,
    standing,
    broken,
    hp: clampedHp,
    maxHp,
    hpRatio,
    centerX,
    centerY,
    apothem,
    vertices,
    segments,
    gate: {
      x: gateX,
      y: gateY,
      halfWidth: gateHalfWidth,
      hasDoors,
      doorOpenRatio: hasDoors ? Math.max(0, Math.min(1, Number(doorOpenRatio) || 0)) : 0
    },
    torches,
    hasMoat,
    moatApothem: apothem + 62,
    hasSpikes,
    hasElectric,
    signPos
  };
}

/** Layout determinístico das Torres de Vigia (compartilhado entre 2D, 3D World3DRenderer e testes). */
export function computeTowerLayout({ centerX, centerY, level = 0 } = {}) {
  const towerLevel = Math.max(0, Math.floor(Number(level) || 0));
  const stage = towerLevel >= 1 ? (buildingVisual('tower', towerLevel)?.stage ?? 1) : 0;
  const positions = [
    TOWER.position,
    TOWER.secondPosition,
    TOWER.thirdPosition,
    TOWER.fourthPosition
  ];
  const signPos = { x: centerX + positions[0].x, y: centerY + positions[0].y };
  const count = towerLevel >= 1 ? (buildingStat('tower', 'towers', towerLevel) ?? 0) : 0;
  const hasCannon = towerLevel >= TOWER.cannon.level;
  const archersPerTower = towerLevel >= 1 ? (buildingStat('tower', 'archers', towerLevel) ?? 0) : 0;
  const towers = [];
  for (let index = 0; index < count && index < positions.length; index += 1) {
    towers.push({
      index,
      x: centerX + positions[index].x,
      y: centerY + positions[index].y,
      hasCannon,
      archers: archersPerTower
    });
  }
  return {
    level: towerLevel,
    stage,
    count,
    hasCannon,
    archersPerTower,
    signPos,
    towers
  };
}
