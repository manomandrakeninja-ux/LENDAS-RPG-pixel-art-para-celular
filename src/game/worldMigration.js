import { VALLEY, BLOCKING, TILE, OVERWORLD, terrainAt, inValley } from '../data/worldRegions.js';

export const MAP_REVISION = 2;
const oldValley = (x,y) => x >= 0 && y >= 0 && x < VALLEY.width && y < VALLEY.height;
function relocate(point) {
  if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return point;
  const {x,y} = point;
  if (oldValley(x,y)) return { ...point, ...inValley(x,y) };
  if (y >= OVERWORLD.height || !BLOCKING.has(terrainAt(x,y))) return point;
  // A costa mudou. Nunca deixar uma mochila antiga em alto-mar.
  for (let i = 1; i < 100; i++) for (const dy of [-i, i]) {
    const next = y + dy * TILE;
    if (next > 0 && next < OVERWORLD.height && !BLOCKING.has(terrainAt(x,next))) return {...point,y:next};
  }
  return point;
}

export function migrateWorld(save) {
  if (!save || save.mapRevision >= MAP_REVISION) return save;
  const result = { ...save, mapRevision: MAP_REVISION, waypoint: relocate(save.waypoint) };
  if (save.companions?.waitPoint) result.companions = {...save.companions, waitPoint: relocate(save.companions.waitPoint)};
  for (const key of ['harvestStructures','deathBackpacks']) {
    if (Array.isArray(save[key])) result[key] = save[key].map(relocate);
  }
  if (Array.isArray(save.fog)) {
    const size = TILE * 2;
    result.fog = save.fog.map(cell => {
      if (!Array.isArray(cell)) return cell;
      const x = (cell[0] + 0.5) * size, y = (cell[1] + 0.5) * size;
      return oldValley(x,y) ? [Math.floor((x+VALLEY.x)/size),Math.floor((y+VALLEY.y)/size)] : cell;
    });
  }
  return result;
}
