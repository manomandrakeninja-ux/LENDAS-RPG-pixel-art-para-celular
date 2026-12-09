import { PixelCanvas, hash } from './pixel.js';
import { T } from '../data/worldRegions.js';
import { FRINGE_PRIORITY, fringeName } from '../data/terrainLayout.js';
import { drawBaseTile, drawValleyTile, TILE_PX } from './terrain.js';

// Bordas orgânicas entre estrada (T.ROAD) e grama do Vale (VALLEY plana).
// Cada aresta compartilhada tem UMA curva de fronteira, deslocada de s(lane, lado) pixels em relação ao
// meio da aresta. As duas células da aresta leem a mesma curva (mesma linha/coluna de pixels e mesma lane),
// então a fronteira emenda sem degrau. A lane é a linha (para arestas verticais) ou a coluna (horizontais)
// do mapa mod 5: a mesma aresta tem sempre a mesma lane nos dois lados, e lanes diferentes dão curvas diferentes.
//
// Nome do tile: orgr-<v>-<mask>-<rc>-<cc> (célula de estrada que vê grama)  ou  orgg-<v>-<mask>-<rc>-<cc>
//   v    = variante do ladrilho base (0..47)
//   mask = lados com vizinho do outro tipo: N 1, L 2, S 4, O 8
//   rc   = linha mod 5 (lane das arestas verticais);  cc = coluna mod 5 (lane das horizontais)

const S = TILE_PX;
const LAST = S - 1;
const SHIFT_AMP = 8;
const SHIFT_FINE = 2;
const N_BIT = 1; const E_BIT = 2; const S_BIT = 4; const W_BIT = 8;

function smooth(t) { return t * t * (3 - 2 * t); }
// Ruído de valor 1D determinístico (período `period` pixels), em [0, 1).
function valueNoise(t, period, seed) {
  const i = Math.floor(t / period);
  const f = smooth((t - i * period) / period);
  const a = hash(i, 0, seed);
  const b = hash(i + 1, 0, seed);
  return a + (b - a) * f;
}

/** Deslocamento (inteiro, pixels) da fronteira numa aresta: `t` = posição ao longo da aresta, `lane` = lane. */
export function edgeShift(t, lane, vertical) {
  const seed = (vertical ? 101 : 211) + lane * 37;
  const coarse = valueNoise(t + lane * 13, 10, seed) * 2 - 1;
  const fine = valueNoise(t, 4, seed + 9) * 2 - 1;
  return Math.round(coarse * SHIFT_AMP + fine * SHIFT_FINE);
}

/** Pixel (x, y) pertence ao tipo oposto ao do ladrilho (grama numa estrada, ou estrada numa grama)? */
export function otherSideAt(x, y, mask, rc, cc) {
  if (mask & E_BIT && x >= S + edgeShift(y, rc, true)) return true;
  if (mask & W_BIT && x < edgeShift(y, rc, true)) return true;
  if (mask & S_BIT && y >= S + edgeShift(x, cc, false)) return true;
  if (mask & N_BIT && y < edgeShift(x, cc, false)) return true;
  return false;
}

// Cores estritamente dentro do conjunto aprovado da borda orgânica (tests/organic-edges.test.js).
const GRASS_TUFT = ['#33984b', '#5ac54f', '#99e65f'];
const ROAD_PEBBLE = ['#8a4836', '#cba36f', '#5d2c28'];

/**
 * Acabamento da fronteira terra/grama: sombra sutil de barranco do lado da estrada,
 * brilho na borda superior da grama e tufinhos/seixos internos que nunca cruzam a emenda.
 */
function decorate(canvas, road, mask, rc, cc, seedBase) {
  const isRoad = (x, y) => {
    if (x < 0 || x >= S || y < 0 || y >= S) return null;
    return road !== otherSideAt(x, y, mask, rc, cc);
  };
  // 1. Sombra de barranco (1 px na terra encostada na grama) e lábio iluminado da grama.
  for (let y = 1; y < LAST; y += 1) {
    for (let x = 1; x < LAST; x += 1) {
      const onRoad = isRoad(x, y);
      const nearOther = isRoad(x - 1, y) !== onRoad || isRoad(x + 1, y) !== onRoad || isRoad(x, y - 1) !== onRoad || isRoad(x, y + 1) !== onRoad;
      if (!nearOther) continue;
      if (onRoad) {
        // Sombra mais forte quando a grama está acima ou à esquerda (luz do alto à esquerda).
        const grassAboveOrLeft = isRoad(x, y - 1) === false || isRoad(x - 1, y) === false;
        canvas.pixel(x, y, grassAboveOrLeft ? ROAD_PEBBLE[2] : ROAD_PEBBLE[0]);
      } else if (isRoad(x, y + 1) === true || isRoad(x + 1, y) === true) {
        // Borda iluminada da relva encontrando a estrada.
        canvas.pixel(x, y, hash(x, y, seedBase + 11) > 0.72 ? GRASS_TUFT[2] : GRASS_TUFT[1]);
      }
    }
  }
  // 2. Tufos de grama e pedrinhas de terra só dentro da própria região (longe 3 px da fronteira).
  for (let y = 4; y < LAST - 3; y += 1) {
    for (let x = 4; x < LAST - 3; x += 1) {
      const roll = hash(x, y, seedBase);
      if (roll > 0.042) continue;
      const other = otherSideAt(x, y, mask, rc, cc);
      const onRoad = road !== other;
      if (
        otherSideAt(x + 2, y, mask, rc, cc) !== other ||
        otherSideAt(x - 2, y, mask, rc, cc) !== other ||
        otherSideAt(x, y + 2, mask, rc, cc) !== other ||
        otherSideAt(x, y - 2, mask, rc, cc) !== other
      ) continue;
      if (onRoad) {
        const tone = ROAD_PEBBLE[Math.floor(hash(x, y, seedBase + 3) * 3)];
        canvas.pixel(x, y, tone);
        if (hash(x, y, seedBase + 13) > 0.68) {
          canvas.pixel(x + 1, y, ROAD_PEBBLE[0]);
          canvas.pixel(x, y + 1, ROAD_PEBBLE[2]);
        }
      } else {
        const c = GRASS_TUFT[Math.floor(hash(x, y, seedBase + 5) * 3)];
        canvas.pixel(x, y, c);
        if (hash(x, y, seedBase + 7) > 0.45) canvas.pixel(x, y - 1, GRASS_TUFT[2]);
        if (hash(x, y, seedBase + 9) > 0.65) canvas.pixel(x + 1, y, GRASS_TUFT[0]);
      }
    }
  }
}

/** Monta o ladrilho de uma borda orgânica pelo nome (ver cabeçalho). Determinístico. */
export function drawOrganicTile(name) {
  const [prefix, v, mask, rc, cc] = name.split('-');
  const road = prefix === 'orgr';
  const variant = Number(v);
  const base = road ? drawBaseTile(T.ROAD, variant) : drawValleyTile(variant);
  const other = road ? drawValleyTile(variant) : drawBaseTile(T.ROAD, variant);
  const canvas = new PixelCanvas(S, S);
  canvas.blit(base, 0, 0);
  const m = Number(mask); const lr = Number(rc); const lc = Number(cc);
  if (m) {
    for (let y = 0; y < S; y += 1) {
      for (let x = 0; x < S; x += 1) {
        if (otherSideAt(x, y, m, lr, lc)) canvas.pixel(x, y, other.colorAt(x, y));
      }
    }
    decorate(canvas, road, m, lr, lc, 700 + variant * 13 + m * 7);
  }
  return canvas;
}

/** Nome do ladrilho de borda para uma célula (ou null se a célula não precisa). */
export function organicName(road, variant, mask, row, col) {
  return `${road ? 'orgr' : 'orgg'}-${variant}-${mask}-${row % 5}-${col % 5}`;
}

const ROAD_N8 = [[0, -1], [1, 0], [0, 1], [-1, 0], [1, -1], [1, 1], [-1, 1], [-1, -1]];

/**
 * Calcula franjas orgânicas curvas para estradas (T.ROAD) fora do Vale onde encontram
 * qualquer bioma terrestre (incluindo Outono, Cânion, Cristal, Brumas, Floresta, Neve, Deserto...).
 * Elimina cantos retos de 48×48 sem alterar layoutTiles().
 */
export function computeRoadFringes(grid, paths = null) {
  const { cols, rows, terrain } = grid;
  const overlay = new Map();
  const overlay2 = new Map();
  const at = (c, r) => (c < 0 || r < 0 || c >= cols || r >= rows ? T.VOID : terrain[r * cols + c]);
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const index = row * cols + col;
      if (terrain[index] !== T.ROAD) continue;
      if (paths && paths[index]) continue;
      const around = ROAD_N8.map(([dx, dy]) => at(col + dx, row + dy));
      const invaders = [...new Set(around)]
        .filter((other) => FRINGE_PRIORITY[other] !== undefined)
        .sort((a, b) => FRINGE_PRIORITY[b] - FRINGE_PRIORITY[a]);
      if (!invaders.length) continue;
      const maskOf = (kindAround) => around.reduce((sum, value, bit) => sum + (value === kindAround ? 1 << bit : 0), 0);
      overlay.set(index, fringeName(invaders[0], maskOf(invaders[0])));
      if (invaders[1] !== undefined) overlay2.set(index, fringeName(invaders[1], maskOf(invaders[1])));
    }
  }
  return { overlay, overlay2 };
}

export { N_BIT, E_BIT, S_BIT, W_BIT };
