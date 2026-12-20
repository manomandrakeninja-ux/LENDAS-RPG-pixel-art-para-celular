import { mobileTerrain } from './mobile-terrain.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { PixelCanvas } from '../src/art/pixel.js';
import { DECOR_KINDS, TILE_PX, UNDER_FRAME_COUNT, UNDER_KINDS, drawBaseTile, drawDecorTile, drawEdgeTile, drawFringeTile, drawUnderTile, drawWallTile } from '../src/art/terrain.js';
import { BIOME_PROP_ENTRIES } from '../src/art/biomeProps.js';
import { PNG } from 'pngjs';
import { computeRoadFringes, drawOrganicTile } from '../src/art/organicEdges.js';
import { T, CAMP_POINT, buildTerrainGrid } from '../src/data/worldRegions.js';
import { BASE_VARIANTS, DECOR_VARIANTS, UNDER_SUBTILES, baseName, decorName, layoutTiles, underName } from '../src/data/terrainLayout.js';
import { writePng } from './png.js';

// Gera o chão das regiões novas (folha de ladrilhos) e o atlas de objetos dos biomas.
// Só desenha as bordas que o mapa realmente usa.

const root = path.resolve('public/assets');
const SHEET_COLUMNS = 74;

export function generateWorldAssets({ tilesOnly = false, destination = root } = {}) {
  const tiles = new Map();
  const add = (name, draw) => {
    if (!tiles.has(name)) tiles.set(name, draw);
  };
  for (const kind of [T.FOREST, T.SWAMP, T.SNOW, T.SAND, T.DUNE, T.BEACH, T.JUNGLE, T.ASH, T.CAVE, T.ROAD]) {
    for (let variant = 0; variant < BASE_VARIANTS; variant += 1) add(baseName(kind, variant), () => drawBaseTile(kind, variant));
  }
  for (const kind of UNDER_KINDS) {
    for (let frame = 0; frame < UNDER_FRAME_COUNT; frame += 1) {
      for (let sub = 0; sub < UNDER_SUBTILES ** 2; sub += 1) add(underName(kind, frame, sub), () => drawUnderTile(kind, frame, sub));
    }
  }

  // Bordas: só as combinações (terreno, vizinho, lados) que existem no mapa.
  const grid = buildTerrainGrid();
  const { ground, overlay, overlay2, paths } = layoutTiles(grid, CAMP_POINT);
  const roads = computeRoadFringes(grid, paths);
  for (const name of ground) {
    if (typeof name === 'string' && (name.startsWith('orgr-') || name.startsWith('orgg-'))) {
      add(name, () => drawOrganicTile(name));
      continue;
    }
    if (typeof name === 'string' && name.startsWith('wall')) {
      const [kind, variant, rim] = name.split('-');
      add(name, () => drawWallTile(kind === 'wallface', Number(variant), Number(rim)));
      continue;
    }
    if (typeof name !== 'string' || !name.startsWith('edge-')) continue;
    const [, land, under, mask, core] = name.split('-').map(Number);
    add(name, () => drawEdgeTile(land, under, mask, core));
  }

  // Camada de cima: decoração solta de cada terreno e as franjas que o mapa usa.
  for (const kind of DECOR_KINDS) for (let n = 0; n < DECOR_VARIANTS; n += 1) add(decorName(kind, n), () => drawDecorTile(kind, n));
  for (const name of new Set([...overlay, ...overlay2, ...roads.overlay.values(), ...roads.overlay2.values()])) {
    if (typeof name !== 'string' || !name.startsWith('fringe-')) continue;
    const [, kind, mask] = name.split('-').map(Number);
    add(name, () => drawFringeTile(kind, mask));
  }

  // Conservar as variantes aprovadas e seus índices, acrescentando só as bordas inéditas.
  const jsonPath = path.join(destination, 'tiles/terrain-sheet.json');
  const pngPath = path.join(destination, 'tiles/terrain-sheet.png');
  const old = fs.existsSync(jsonPath) ? JSON.parse(fs.readFileSync(jsonPath, 'utf8')) : null;
  const columns = old?.columns ?? SHEET_COLUMNS;
  const index = old?.index ?? {};
  const first = Math.max(-1, ...Object.values(index)) + 1;
  const names = [...tiles.keys()].filter(name => index[name] == null);
  const rows = Math.ceil((first + names.length) / columns);
  if (rows * (TILE_PX + 2) > 4096 || columns * (TILE_PX + 2) > 4096) throw Error('Atlas excede o limite com extrusão.');
  if (names.length) {
    const sheet = new PixelCanvas(columns * TILE_PX, rows * TILE_PX);
    if (old) {
      const source = PNG.sync.read(fs.readFileSync(pngPath));
      if (old.tile !== TILE_PX || source.width !== sheet.width) throw Error('Dimensão de atlas incompatível.');
      sheet.data.set(source.data);
    }
    names.forEach((name, n) => {
      const position = first + n;
      const tile = tiles.get(name)();
      tile.quantize();
      sheet.blit(tile, (position % columns) * TILE_PX, Math.floor(position / columns) * TILE_PX);
      index[name] = position;
    });
    fs.writeFileSync(pngPath, PNG.sync.write({width:sheet.width,height:sheet.height,data:Buffer.from(sheet.data)}));
    fs.writeFileSync(jsonPath, JSON.stringify({columns, tile:TILE_PX, index}));
  }
  fs.writeFileSync(path.join(destination, 'tiles/terrain-mobile.png'), mobileTerrain(fs.readFileSync(pngPath)));
  if (tilesOnly) return {tiles:first + names.length, added:names.length, props:0};

  // Atlas dos objetos dos biomas (as transições agora são franjas na folha de ladrilhos).
  const entries = BIOME_PROP_ENTRIES.map((entry) => ({ name: entry.name, canvas: entry.draw() }));
  const atlasWidth = 512;
  let x = 2;
  let y = 2;
  let rowHeight = 0;
  const placed = [];
  for (const entry of entries) {
    const { width, height } = entry.canvas;
    if (x + width + 2 > atlasWidth) {
      x = 2;
      y += rowHeight + 2;
      rowHeight = 0;
    }
    placed.push({ ...entry, x, y });
    x += width + 2;
    rowHeight = Math.max(rowHeight, height);
  }
  const atlas = new PixelCanvas(atlasWidth, y + rowHeight + 2);
  const frames = {};
  for (const entry of placed) {
    atlas.blit(entry.canvas, entry.x, entry.y);
    const { width: w, height: h } = entry.canvas;
    frames[entry.name] = {
      frame: { x: entry.x, y: entry.y, w, h },
      rotated: false,
      trimmed: false,
      spriteSourceSize: { x: 0, y: 0, w, h },
      sourceSize: { w, h }
    };
  }
  writePng(path.join(root, 'nature/biome-atlas.png'), atlas);
  fs.writeFileSync(path.join(root, 'nature/biome-atlas.json'), JSON.stringify({
    frames,
    meta: { app: 'LENDAS asset generator', version: '2.0', image: 'biome-atlas.png', format: 'RGBA8888', size: { w: atlasWidth, h: atlas.height }, scale: '1' }
  }, null, 1));
  return { tiles: first + names.length, props: entries.length };
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve('scripts/generate-world-assets.js')) {
  const started = Date.now();
  const result = generateWorldAssets();
  console.log(`Mundo: ${result.tiles} ladrilhos, ${result.props} objetos (${Date.now() - started} ms).`);
}
