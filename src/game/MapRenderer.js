import { WORLD } from './config.js';
import { DOCKS, dockPosition, WORLD_ROADS, FULL_WORLD, REGION_CENTERS as WORLD_REGION_LABELS, REGION_INFO, T, TILE } from '../data/worldRegions.js';
import { DUNGEON_CONFIG } from '../data/buildings.js';
import { REGIONS } from '../data/campaign.js';
import { paintParchment, paintClouds, drawTreeSymbol, PARCHMENT } from './mapParchment.js';

// Desenha o terreno do mundo (sob demanda ao abrir o Mapa-Múndi M) e a névoa de exploração,
// numa escala de 1 pixel do mapa = MAP_SCALE pixels do mundo.
// Economia crítica de RAM no celular/iPhone: no boot NENHUM canvas gigante (1169×2188 × 3 ≈ 31 MB)
// é alocado; o minimapa desenha os ~24×24 ladrilhos ao redor do herói direto da grade compacta.
export const MAP_SCALE = Math.max(4, Math.ceil(FULL_WORLD.width / 1200));
// O mapa grande exibe apenas a superfície (overworld); cavernas usam o desenho direto no minimapa.
const MAP_WIDTH = Math.ceil(FULL_WORLD.width / MAP_SCALE);
const MAP_HEIGHT = Math.ceil(WORLD.height / MAP_SCALE);

// Cores pré-calculadas (estilo pergaminho) para o minimapa sem alocar canvas gigante no boot.
const MINIMAP_COLORS = Object.fromEntries(Object.entries(PARCHMENT).map(([kind, style]) => {
  const w = style.wash;
  const r = Math.round(218 + (style.color[0] - 218) * w);
  const g = Math.round(196 + (style.color[1] - 196) * w);
  const b = Math.round(150 + (style.color[2] - 150) * w);
  return [kind, `rgb(${r},${g},${b})`];
}));
const MINIMAP_FALLBACK = MINIMAP_COLORS[T.VALLEY] ?? '#8eb366';

export class MapRenderer {
  constructor(scene) {
    this.scene = scene;
    this._terrain = null;
    this._fog = null;
    this.lastRevealed = -1;
    this.drawnFogCells = new Set();
    this.fogBrush = null;
    this.fogBrushCell = 0;
    this.fogBrushRadius = 0;
  }

  get hasWorldMapCanvases() {
    return Boolean(this._terrain && this._fog);
  }

  get terrain() {
    this.ensureWorldMapCanvases();
    return this._terrain;
  }

  get fog() {
    this.ensureWorldMapCanvases();
    return this._fog;
  }

  /** Aloca e pinta os canvases de pergaminho/névoa sob demanda (apenas ao abrir o Mapa-Múndi). */
  ensureWorldMapCanvases() {
    if (this._terrain && this._fog) return;
    this._terrain = document.createElement('canvas');
    this._terrain.width = MAP_WIDTH;
    this._terrain.height = MAP_HEIGHT;
    this._fog = document.createElement('canvas');
    this._fog.width = MAP_WIDTH;
    this._fog.height = MAP_HEIGHT;
    this.drawnFogCells.clear();
    this.fogSyncedCount = -1;
    this.drawTerrain();
  }

  /** Libera os canvases grandes do Mapa-Múndi (usado no shutdown e ao fechar o mapa no celular/iPhone). */
  releaseWorldMapCanvases() {
    if (this._terrain) {
      this._terrain.width = 0;
      this._terrain.height = 0;
      this._terrain = null;
    }
    if (this._fog) {
      this._fog.width = 0;
      this._fog.height = 0;
      this._fog = null;
    }
    if (this.fogBrush) {
      this.fogBrush.width = 0;
      this.fogBrush.height = 0;
      this.fogBrush = null;
      this.fogBrushCell = 0;
      this.fogBrushRadius = 0;
    }
    this.drawnFogCells.clear();
    this.fogSyncedCount = -1;
  }

  get width() {
    return MAP_WIDTH;
  }

  terrainKind(x, y) {
    const grid = this.scene.regionWorld?.grid;
    if (!grid) return null;
    const col = Math.floor(x / TILE);
    const row = Math.floor(y / TILE);
    if (col < 0 || row < 0 || col >= grid.cols || row >= grid.rows) return T.VOID;
    return grid.terrain[row * grid.cols + col];
  }

  get height() {
    return MAP_HEIGHT;
  }

  drawTerrain() {
    // Fase 20H: o mapa é um pergaminho (src/game/mapParchment.js): aguadas por terreno, relevo,
    // tinta nas costas, símbolos pintados. Feito sob demanda ao abrir o mapa grande.
    const context = this._terrain.getContext('2d');
    paintParchment(context, MAP_WIDTH, MAP_HEIGHT, (x, y) => {
      const kind = this.terrainKind(x * MAP_SCALE + MAP_SCALE / 2, y * MAP_SCALE + MAP_SCALE / 2);
      return kind === null ? T.VALLEY : kind;
    });

    // Árvores do Vale: um símbolo a cada poucas árvores (o resto do bosque já está na aguada).
    const trees = [...(this.scene.world?.trees ?? [])].sort((a, b) => a.y - b.y);
    trees.forEach((tree, index) => {
      if (index % 3) return;
      drawTreeSymbol(context, Math.round(tree.x / MAP_SCALE), Math.round(tree.y / MAP_SCALE), tree.kind === 'pine' ? 'pine' : tree.kind === 'autumn-tree' ? 'autumn' : 'oak');
    });

    // Entrada da mina e da masmorra (sempre no terreno; o marcador aparece conforme a regra de cada uma).
    const mine = this.scene.harvestStructures?.state?.byType?.('mineMarker')?.[0];
    if (mine) {
      context.fillStyle = '#6f6469';
      context.beginPath();
      context.ellipse(mine.x / MAP_SCALE, mine.y / MAP_SCALE, 7, 5, 0, 0, Math.PI * 2);
      context.fill();
    }
    context.fillStyle = 'rgba(58, 31, 28, 0.6)';
    context.beginPath();
    context.ellipse(DUNGEON_CONFIG.x / MAP_SCALE, DUNGEON_CONFIG.y / MAP_SCALE, 9, 7, 0, 0, Math.PI * 2);
    context.fill();

    // A tinta segue os mesmos vértices que dão velocidade ao viajante.
    context.save();
    context.lineJoin = 'round';
    context.lineCap = 'round';
    for (const [ink, thickness] of [['#75482d', 4], ['#ffdb91', 2]]) {
      context.strokeStyle = ink;
      context.lineWidth = thickness;
      context.beginPath();
      for (const {points} of WORLD_ROADS) {
        points.forEach(([x,y],i) => i ? context.lineTo(x/MAP_SCALE, y/MAP_SCALE) : context.moveTo(x/MAP_SCALE, y/MAP_SCALE));
      }
      context.stroke();
    }
    context.restore();

    // Rotas marítimas tracejadas entre os portos (estilo carta náutica medieval).
    const docks = DOCKS.map(dock => ({ ...dock, ...dockPosition(dock) }));
    if (docks.length >= 2) {
      const mainland = docks.filter((d) => d.region !== 'esmeralda' && d.region !== 'brasa' && d.region !== 'brumas');
      const islands = docks.filter((d) => d.region === 'esmeralda' || d.region === 'brasa' || d.region === 'brumas');
      context.save();
      context.strokeStyle = 'rgba(241, 254, 247, 0.94)';
      context.lineWidth = 1.5;
      context.setLineDash([4, 5]);
      for (const isl of islands) {
        let best = mainland[0];
        let bestD = Infinity;
        for (const m of mainland) {
          const dist = Math.hypot(m.x - isl.x, m.y - isl.y);
          if (dist < bestD) { bestD = dist; best = m; }
        }
        if (!best) continue;
        const x1 = best.x / MAP_SCALE;
        const y1 = best.y / MAP_SCALE;
        const x2 = isl.x / MAP_SCALE;
        const y2 = isl.y / MAP_SCALE;
        const mx = (x1 + x2) / 2;
        const my = (y1 + y2) / 2 + 18;
        context.beginPath();
        context.moveTo(x1, y1);
        context.quadraticCurveTo(mx, my, x2, y2);
        context.stroke();
      }
      context.setLineDash([]);
      context.restore();
    }

    // Entradas das cavernas e portos do mundo grande.
    for (const feature of this.scene.regionWorld?.features ?? []) {
      const x = feature.x / MAP_SCALE;
      const y = feature.y / MAP_SCALE;
      if (feature.type === 'cave' && feature.cave.tower) {
        context.fillStyle = '#d8c8a0';
        context.fillRect(x - 4, y - 12, 8, 12);
        context.fillStyle = '#6b5a3a';
        context.fillRect(x - 4, y - 14, 2, 3);
        context.fillRect(x - 1, y - 14, 2, 3);
        context.fillRect(x + 2, y - 14, 2, 3);
        context.fillStyle = '#1a1416';
        context.fillRect(x - 1, y - 4, 3, 4);
      } else if (feature.type === 'cave') {
        context.fillStyle = '#1a1416';
        context.beginPath();
        context.ellipse(x, y - 4, 8, 6, 0, 0, Math.PI * 2);
        context.fill();
        context.fillStyle = '#000000';
        context.fillRect(x - 3, y - 6, 6, 5);
      } else if (feature.type === 'dock') {
        context.fillStyle = '#8a6440';
        context.fillRect(x - 3, y - 2, 6, 14);
        context.fillStyle = '#f4ecd8';
        context.fillRect(x + 2, y + 10, 5, 4);
      }
    }
  }

  /** Carimbo radial pré-calculado para recortar a névoa sem recriar gradientes a cada célula. */
  ensureFogBrush(cell) {
    if (this.fogBrush && this.fogBrushCell === cell) return this.fogBrush;
    const radius = Math.ceil(cell * 1.1);
    const size = radius * 2;
    const brush = document.createElement('canvas');
    brush.width = size;
    brush.height = size;
    const ctx = brush.getContext('2d');
    const gradient = ctx.createRadialGradient(radius, radius, cell * 0.2, radius, radius, cell * 1.05);
    gradient.addColorStop(0, 'rgba(0,0,0,1)');
    gradient.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, size, size);
    this.fogBrush = brush;
    this.fogBrushCell = cell;
    this.fogBrushRadius = radius;
    return brush;
  }

  /** Névoa: nuvens claras onde ainda não foi explorado, com recorte incremental sem alocar arrays. */
  updateFog() {
    const world = this.scene.world;
    const revealedSet = world?.revealedCells;
    const total = revealedSet ? revealedSet.size : (world?.getRevealedCells?.().length ?? 0);
    this.lastRevealed = total;
    if (!this._fog) this.ensureWorldMapCanvases();
    if (total === this.fogSyncedCount) return false;

    const context = this._fog.getContext('2d');
    const cell = (WORLD.tileSize * 2) / MAP_SCALE;
    const brush = this.ensureFogBrush(cell);
    const radius = this.fogBrushRadius;

    // Primeira pintura ou reset do mapa (menos células reveladas que antes): repinta a base de nuvens
    // sem manter uma cópia permanente de 4-10 MB em memória.
    const fullReset = this.fogSyncedCount < 0 || total < this.drawnFogCells.size;
    if (fullReset) {
      this.drawnFogCells.clear();
      context.globalCompositeOperation = 'source-over';
      context.clearRect(0, 0, MAP_WIDTH, MAP_HEIGHT);
      const clouds = paintClouds(MAP_WIDTH, MAP_HEIGHT);
      context.drawImage(clouds, 0, 0);
      clouds.width = 0;
      clouds.height = 0;
    }

    this.fogSyncedCount = total;
    context.globalCompositeOperation = 'destination-out';

    if (revealedSet) {
      for (const key of revealedSet) {
        if (this.drawnFogCells.has(key)) continue;
        this.drawnFogCells.add(key);
        const comma = key.indexOf(',');
        const column = Number(key.slice(0, comma));
        const row = Number(key.slice(comma + 1));
        const cx = (column + 0.5) * cell;
        const cy = (row + 0.5) * cell;
        if (cy - radius > MAP_HEIGHT) continue;
        context.drawImage(brush, cx - radius, cy - radius);
      }
    } else {
      const cells = world?.getRevealedCells?.() ?? [];
      for (const { column, row } of cells) {
        const key = `${column},${row}`;
        if (this.drawnFogCells.has(key)) continue;
        this.drawnFogCells.add(key);
        const cx = (column + 0.5) * cell;
        const cy = (row + 0.5) * cell;
        if (cy - radius > MAP_HEIGHT) continue;
        context.drawImage(brush, cx - radius, cy - radius);
      }
    }

    context.globalCompositeOperation = 'source-over';
    return true;
  }

  /**
   * Desenha o terreno local no minimapa direto da grade compacta (0 MB de canvas extra no boot!).
   * Funciona tanto na superfície quanto nas cavernas subterrâneas.
   */
  drawMinimapTerrain(context, left, top, span, size) {
    // Se o pergaminho grande já estiver alocado e estivermos na superfície, recorta dele.
    if (this._terrain && top >= 0 && top + span <= WORLD.height) {
      const sx = left / MAP_SCALE;
      const sy = top / MAP_SCALE;
      const sw = span / MAP_SCALE;
      const cx = Math.max(0, sx);
      const cy = Math.max(0, sy);
      const cw = Math.min(this._terrain.width, sx + sw) - cx;
      const ch = Math.min(this._terrain.height, sy + sw) - cy;
      if (cw > 0 && ch > 0) {
        const ratio = size / sw;
        context.drawImage(this._terrain, cx, cy, cw, ch, (cx - sx) * ratio, (cy - sy) * ratio, cw * ratio, ch * ratio);
        return;
      }
    }
    const grid = this.scene.regionWorld?.grid;
    const scale = size / span;
    if (!grid) {
      context.fillStyle = MINIMAP_FALLBACK;
      context.fillRect(0, 0, size, size);
      return;
    }
    const minCol = Math.max(0, Math.floor(left / TILE));
    const maxCol = Math.min(grid.cols - 1, Math.ceil((left + span) / TILE));
    const minRow = Math.max(0, Math.floor(top / TILE));
    const maxRow = Math.min(grid.rows - 1, Math.ceil((top + span) / TILE));
    const terrain = grid.terrain;
    const cols = grid.cols;

    for (let row = minRow; row <= maxRow; row += 1) {
      const y0 = Math.floor((row * TILE - top) * scale);
      const y1 = Math.ceil(((row + 1) * TILE - top) * scale);
      const h = Math.max(1, y1 - y0);
      const rowOffset = row * cols;
      let col = minCol;
      while (col <= maxCol) {
        const kind = terrain[rowOffset + col];
        let end = col + 1;
        while (end <= maxCol && terrain[rowOffset + end] === kind) end += 1;
        const x0 = Math.floor((col * TILE - left) * scale);
        const x1 = Math.ceil((end * TILE - left) * scale);
        context.fillStyle = MINIMAP_COLORS[kind] ?? MINIMAP_FALLBACK;
        context.fillRect(x0, y0, Math.max(1, x1 - x0), h);
        col = end;
      }
    }

    // A grade já inclui todas as estradas e trilhas do Vale.
  }

  /**
   * Desenha a névoa de exploração no minimapa sem alocar o canvas gigante da névoa mundial.
   * Mantém `lastRevealed` atualizado para telemetria e testes.
   */
  drawMinimapFog(context, left, top, span, size) {
    const world = this.scene.world;
    const revealedSet = world?.revealedCells;
    const total = revealedSet ? revealedSet.size : (world?.getRevealedCells?.().length ?? 0);
    this.lastRevealed = total;
    if (this._fog && top >= 0 && top + span <= WORLD.height) {
      this.updateFog();
      const sx = left / MAP_SCALE;
      const sy = top / MAP_SCALE;
      const sw = span / MAP_SCALE;
      const cx = Math.max(0, sx);
      const cy = Math.max(0, sy);
      const cw = Math.min(this._fog.width, sx + sw) - cx;
      const ch = Math.min(this._fog.height, sy + sw) - cy;
      if (cw > 0 && ch > 0) {
        const ratio = size / sw;
        context.drawImage(this._fog, cx, cy, cw, ch, (cx - sx) * ratio, (cy - sy) * ratio, cw * ratio, ch * ratio);
      }
      return;
    }
    if (!revealedSet) return;
    const cellWorld = WORLD.tileSize * 2;
    const scale = size / span;
    const minCol = Math.floor(left / cellWorld);
    const maxCol = Math.ceil((left + span) / cellWorld);
    const minRow = Math.floor(top / cellWorld);
    const maxRow = Math.ceil((top + span) / cellWorld);
    context.fillStyle = 'rgba(232, 220, 192, 0.72)';
    for (let row = minRow; row <= maxRow; row += 1) {
      const y0 = Math.floor((row * cellWorld - top) * scale);
      const y1 = Math.ceil(((row + 1) * cellWorld - top) * scale);
      const h = Math.max(1, y1 - y0);
      for (let col = minCol; col <= maxCol; col += 1) {
        if (revealedSet.has(`${col},${row}`)) continue;
        const x0 = Math.floor((col * cellWorld - left) * scale);
        const x1 = Math.ceil(((col + 1) * cellWorld - left) * scale);
        context.fillRect(x0, y0, Math.max(1, x1 - x0), h);
      }
    }
  }

  isExplored(x, y) {
    const size = WORLD.tileSize * 2;
    return this.scene.world?.revealedCells?.has?.(`${Math.floor(x / size)},${Math.floor(y / size)}`) ?? false;
  }

  /** Prédios do acampamento, muralha e torres como pequenas formas (desenhadas por cima do terreno). */
  drawCamp(context, toX, toY, scale) {
    const scene = this.scene;
    const camp = scene.camp;
    if (!camp) return;
    const defense = camp.defense;
    if (defense?.wallLevel > 0) {
      context.strokeStyle = defense.wallStanding ? '#c9b27a' : 'rgba(201, 178, 122, 0.4)';
      context.lineWidth = Math.max(1.5, 4 * scale);
      context.setLineDash(defense.wallStanding ? [] : [4, 4]);
      context.beginPath();
      defense.octagonVertices(defense.radius).forEach((vertex, index) => {
        if (index === 0) context.moveTo(toX(vertex.x), toY(vertex.y));
        else context.lineTo(toX(vertex.x), toY(vertex.y));
      });
      context.closePath();
      context.stroke();
      context.setLineDash([]);
    }
    const roofs = { farm: '#a83f33', forge: '#4a4648', house: '#4f6286', market: '#9a3e35' };
    for (const [key, color] of Object.entries(roofs)) {
      const sprite = camp.buildings?.[key]?.sprite;
      if (!sprite || !camp.isBuilt(key)) continue;
      const w = Math.max(4, 40 * scale);
      const h = Math.max(3, 26 * scale);
      const x = toX(sprite.x) - w / 2;
      const y = toY(sprite.y - 20) - h / 2;
      context.fillStyle = '#7a5236';
      context.fillRect(x, y + h * 0.45, w, h * 0.55);
      context.fillStyle = camp.durability[key] > 0 ? color : '#3a3337';
      context.beginPath();
      context.moveTo(x - 1, y + h * 0.5);
      context.lineTo(x + w / 2, y - h * 0.15);
      context.lineTo(x + w + 1, y + h * 0.5);
      context.closePath();
      context.fill();
    }
    for (const tower of defense?.towers ?? []) {
      context.fillStyle = '#8d9496';
      const size = Math.max(3, 12 * scale);
      context.fillRect(toX(tower.x) - size / 2, toY(tower.y + 40) - size, size, size);
    }
    // Fogueira.
    const fire = Math.max(2.5, 8 * scale);
    context.fillStyle = '#ffb04a';
    context.beginPath();
    context.arc(toX(camp.x), toY(camp.y + 10), fire, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = '#fff0b0';
    context.beginPath();
    context.arc(toX(camp.x), toY(camp.y + 10), fire * 0.45, 0, Math.PI * 2);
    context.fill();
  }

  /** Locais de missão ativos: losango (dourado = missão rastreada). */
  drawQuestSites(context, toX, toY, { labels = false, size = 5, reserve = null } = {}) {
    const campaign = this.scene.campaign;
    if (!campaign) return [];
    const points = campaign.mapPoints();
    for (const point of points) {
      const x = toX(point.x);
      const y = toY(point.y);
      context.fillStyle = point.tracked ? '#ffd76b' : '#c59cff';
      context.strokeStyle = '#1a120d';
      context.lineWidth = 2;
      context.beginPath();
      context.moveTo(x, y - size);
      context.lineTo(x + size, y);
      context.lineTo(x, y + size);
      context.lineTo(x - size, y);
      context.closePath();
      context.fill();
      context.stroke();
      if (labels && point.name) {
        context.font = '8px "Press Start 2P", monospace';
        const tw = Math.ceil(context.measureText(point.name).width) + 8;
        const ly = y - size - 6;
        if (reserve && !reserve(x, ly - 3, tw, 12, 2)) continue;
        context.textAlign = 'center';
        context.lineWidth = 3;
        context.strokeStyle = 'rgba(20, 14, 10, 0.9)';
        context.strokeText(point.name, x, ly);
        context.fillStyle = point.tracked ? '#ffe08a' : '#e3d4ff';
        context.fillText(point.name, x, ly);
      }
    }
    return points;
  }

  /** Moradores no acampamento (pontinhos dourados). */
  drawNpcs(context, toX, toY, size = 2) {
    for (const npc of this.scene.campaign?.npcs?.values() ?? []) {
      context.fillStyle = '#ffe08a';
      context.fillRect(Math.round(toX(npc.x)) - size / 2, Math.round(toY(npc.y)) - size / 2, size, size);
    }
  }

  /** Seta do jogador apontando para onde ele anda. */
  drawPlayer(context, x, y, size = 6) {
    const facing = this.scene.player?.facing;
    const angle = facing ? Math.atan2(facing.y, facing.x) : -Math.PI / 2;
    context.save();
    context.translate(x, y);
    // Marcador do herói: medalhão de ouro velho com a seta vermelha apontando para onde ele anda.
    const ring = size * 1.45;
    context.fillStyle = 'rgba(26, 16, 10, 0.4)';
    context.beginPath(); context.arc(1, 2, ring + 2, 0, Math.PI * 2); context.fill();
    context.fillStyle = '#1a120d';
    context.beginPath(); context.arc(0, 0, ring + 2, 0, Math.PI * 2); context.fill();
    context.fillStyle = '#cba36f';
    context.beginPath(); context.arc(0, 0, ring + 1, 0, Math.PI * 2); context.fill();
    context.fillStyle = '#f4e6c6';
    context.beginPath(); context.arc(0, 0, ring - 1, 0, Math.PI * 2); context.fill();
    context.rotate(angle);
    context.fillStyle = '#c42430';
    context.strokeStyle = '#1a120d';
    context.lineWidth = 1.5;
    context.beginPath();
    context.moveTo(size + 2, 0);
    context.lineTo(-size, -size * 0.8);
    context.lineTo(-size * 0.45, 0);
    context.lineTo(-size, size * 0.8);
    context.closePath();
    context.fill();
    context.stroke();
    // Miolo dourado (o herói é o ponto mais claro do mapa).
    context.fillStyle = '#ffe08a';
    context.fillRect(-1.5, -1.5, 3, 3);
    context.restore();
  }

  /** Nome das regiões (descobertas em destaque; demais em tinta suave no atlas de 11 biomas). */
  regionLabels() {
    const labels = Object.entries(REGIONS)
      .filter(([, region]) => region.radius && this.isExplored(region.x, region.y))
      .map(([key, region]) => ({ key, name: region.name, levels: '', x: region.x, y: region.y, discovered: true, sub: true }));
    const discovered = this.scene.regionWorld?.discovered ?? new Set();
    for (const [key, point] of Object.entries(WORLD_REGION_LABELS)) {
      const info = REGION_INFO[key];
      if (!info) continue;
      labels.push({
        key,
        name: info.name,
        levels: info.levels && info.levels !== '-' ? `NV ${info.levels}` : '',
        color: info.color,
        x: point.x,
        y: point.y,
        discovered: key === 'vale' || discovered.has(key) || this.isExplored(point.x, point.y)
      });
    }
    return labels;
  }
}
