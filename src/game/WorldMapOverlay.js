import { WORLD } from './config.js';
import { MAP_SCALE } from './MapRenderer.js';
import { FAST_TRAVEL_COST, REGION_CENTERS, REGION_INFO, regionAt, TREASURE_SPOTS, VILLAGES, WORLD_STRUCTURES } from '../data/worldRegions.js';
import { WEATHER_ICONS, weatherAt } from '../data/weather.js';
import { DUNGEON_CONFIG } from '../data/buildings.js';
import { regionCardAt } from './RegionCard.js';
import { paintBurntEdge } from './mapParchment.js';
// Lógica pura dos marcadores vive em worldMapMarkers.js (sem Phaser) para rodar no Node.
export { WORLD_MAP_MARKER_TYPES, collectWorldMapMarkers } from './worldMapMarkers.js';
import { WORLD_MAP_MARKER_TYPES, collectWorldMapMarkers } from './worldMapMarkers.js';

// Ícones pintados da interface + 8 ícones de cartografia Nano Banana (public/assets/ui/map/*.png).
const MAP_ICON_URLS = {
  camp: new URL('../ui-skin/icon-tent.png', import.meta.url).href,
  mine: new URL('../ui-skin/icon-pick.png', import.meta.url).href,
  dungeon: './assets/ui/map/boss.png',
  chest: './assets/ui/map/treasure.png',
  cave: new URL('../ui-skin/icon-cave.png', import.meta.url).href,
  tower: new URL('../ui-skin/icon-tower.png', import.meta.url).href,
  dock: new URL('../ui-skin/icon-anchor.png', import.meta.url).href,
  flag: new URL('../ui-skin/icon-flag.png', import.meta.url).href,
  compass: './assets/ui/map/compass.png',
  castle: './assets/ui/map/castle.png',
  village: './assets/ui/map/village.png',
  boss: './assets/ui/map/boss.png',
  pyramid: './assets/ui/map/pyramid.png',
  spire: './assets/ui/map/spire.png',
  runestone: './assets/ui/map/runestone.png',
  treasure: './assets/ui/map/treasure.png'
};

const STRUCTURE_ICON_KEY = {
  castle: 'castle',
  hall: 'castle',
  pyramid: 'pyramid',
  bazaar: 'pyramid',
  spire: 'spire',
  lighthouse: 'spire',
  bastion: 'boss',
  ruin: 'runestone'
};

function loadMapIcons() {
  if (typeof Image === 'undefined') return {};
  return Object.fromEntries(Object.entries(MAP_ICON_URLS).map(([key, url]) => {
    const image = new Image();
    image.src = url;
    return [key, image];
  }));
}

/** Ícone pintado com sombra de tinta embaixo; devolve false se a imagem ainda não carregou. */
function drawIcon(context, image, x, y, scale = 1, maxPx = 32) {
  if (!image?.complete || !image.naturalWidth) return false;
  const rawW = image.naturalWidth * scale;
  const rawH = image.naturalHeight * scale;
  const fit = maxPx && Math.max(rawW, rawH) > maxPx ? maxPx / Math.max(rawW, rawH) : 1;
  const w = Math.max(8, Math.round(rawW * fit));
  const h = Math.max(8, Math.round(rawH * fit));
  context.fillStyle = 'rgba(28, 18, 10, 0.42)';
  context.beginPath();
  context.ellipse(Math.round(x), Math.round(y + h / 2 - 2), w * 0.42, Math.max(3, Math.round(h * 0.14)), 0, 0, Math.PI * 2);
  context.fill();
  context.drawImage(image, Math.round(x - w / 2), Math.round(y - h / 2), w, h);
  return true;
}

/** Pílula escura legível com borda dourada para rótulos de vilas e estruturas monumentais (com anti-sobreposição AABB). */
function drawMapPill(context, text, x, y, { color = '#ffe8a8', border = '#c9a76b', fontSize = 8, reserve = null } = {}) {
  context.save();
  context.font = `${fontSize}px "Press Start 2P", monospace`;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  const metrics = context.measureText(text);
  const padX = 5;
  const boxW = Math.ceil(metrics.width) + padX * 2;
  const boxH = fontSize + 6;
  if (reserve && !reserve(x, y, boxW, boxH, 3)) {
    context.restore();
    return false;
  }
  const bx = Math.round(x - boxW / 2);
  const by = Math.round(y - boxH / 2);
  context.fillStyle = 'rgba(14, 15, 22, 0.88)';
  context.fillRect(bx, by, boxW, boxH);
  context.strokeStyle = border;
  context.lineWidth = 1;
  context.strokeRect(bx + 0.5, by + 0.5, boxW - 1, boxH - 1);
  context.fillStyle = color;
  context.fillText(text, Math.round(x), Math.round(y + 0.5));
  context.restore();
  return true;
}

/** Controlador leve de caixas AABB em espaço de tela para impedir sobreposição de textos no mapa. */
function createLabelPlacer(width, height) {
  const placed = [];
  return (cx, cy, w, h, pad = 4) => {
    const left = cx - w / 2 - pad;
    const right = cx + w / 2 + pad;
    const top = cy - h / 2 - pad;
    const bottom = cy + h / 2 + pad;
    if (left < 6 || right > width - 6 || top < 6 || bottom > height - 6) return false;
    for (const box of placed) {
      if (left < box.right && right > box.left && top < box.bottom && bottom > box.top) return false;
    }
    placed.push({ left, right, top, bottom });
    return true;
  };
}

const PRIORITY_STRUCTURE_KINDS = new Set(['castle', 'pyramid', 'spire', 'bastion']);

function drawMarker(context, marker, toX, toY, icons = {}) {
  const x = toX(marker.x);
  const y = toY(marker.y);
  const iconKey = { camp: 'camp', mine: 'mine', dungeon: 'dungeon', chest: 'chest' }[marker.type];
  context.save();
  if (iconKey && drawIcon(context, icons[iconKey], x, y - 8, 2)) {
    context.restore();
    return;
  }
  context.translate(Math.round(x), Math.round(y));
  context.lineWidth = 2;
  context.strokeStyle = '#2a1a10';
  if (marker.type === WORLD_MAP_MARKER_TYPES.player) {
    context.beginPath();
    context.arc(0, 0, 7, 0, Math.PI * 2);
    context.fillStyle = '#ffe06a';
    context.fill();
    context.stroke();
  } else if (marker.type === WORLD_MAP_MARKER_TYPES.camp) {
    context.beginPath();
    context.moveTo(0, -9);
    context.lineTo(9, 8);
    context.lineTo(-9, 8);
    context.closePath();
    context.fillStyle = '#e1a65f';
    context.fill();
    context.stroke();
  } else if (marker.type === WORLD_MAP_MARKER_TYPES.enemy) {
    // Inimigo forte: losango vermelho a tinta, com brilho.
    context.rotate(Math.PI / 4);
    context.fillStyle = '#a8343c';
    context.fillRect(-6, -6, 12, 12);
    context.strokeRect(-6, -6, 12, 12);
    context.fillStyle = '#f68187';
    context.fillRect(-4, -4, 4, 4);
  } else if (marker.type === WORLD_MAP_MARKER_TYPES.mine || marker.type === WORLD_MAP_MARKER_TYPES.dungeon || marker.type === WORLD_MAP_MARKER_TYPES.chest) {
    context.fillStyle = marker.type === WORLD_MAP_MARKER_TYPES.dungeon ? '#a8343c' : '#8a5a2a';
    context.fillRect(-7, -7, 14, 14);
    context.strokeRect(-7, -7, 14, 14);
  } else if (marker.type === WORLD_MAP_MARKER_TYPES.waylight) {
    // Farol: chama dourada acesa ou círculo cinza apagado.
    if (marker.lit) {
      context.fillStyle = '#ffd76b';
      context.beginPath();
      context.moveTo(0, -9);
      context.quadraticCurveTo(7, -2, 0, 8);
      context.quadraticCurveTo(-7, -2, 0, -9);
      context.fill();
      context.stroke();
      context.fillStyle = '#fff0b0';
      context.beginPath();
      context.arc(0, 1, 3, 0, Math.PI * 2);
      context.fill();
    } else {
      context.strokeStyle = '#8a8f96';
      context.beginPath();
      context.arc(0, 0, 6, 0, Math.PI * 2);
      context.stroke();
    }
  } else if (marker.type === WORLD_MAP_MARKER_TYPES.curiosity) {
    // Curiosidade: estrela dourada (achada) ou "?" cinza (só rumor).
    if (marker.found) {
      context.fillStyle = '#ffd76b';
      context.beginPath();
      for (let i = 0; i < 8; i += 1) {
        const r = i % 2 === 0 ? 8 : 3.4;
        const a = (Math.PI / 4) * i - Math.PI / 2;
        const px = Math.cos(a) * r;
        const py = Math.sin(a) * r;
        if (i === 0) context.moveTo(px, py); else context.lineTo(px, py);
      }
      context.closePath();
      context.fill();
      context.stroke();
    } else {
      context.fillStyle = '#9fb4c8';
      context.font = '10px "Press Start 2P", monospace';
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillText('?', 0, 1);
      context.textAlign = 'left';
      context.textBaseline = 'alphabetic';
    }
  } else {
    // Estrutura descoberta: selo verde a tinta.
    context.beginPath();
    context.arc(0, 0, 5, 0, Math.PI * 2);
    context.fillStyle = marker.structureType === 'mineMarker' ? '#5e9a96' : '#5a8a46';
    context.fill();
    context.stroke();
    context.fillStyle = '#d3fc7e';
    context.fillRect(-2, -2, 2, 2);
  }
  context.restore();
}

const ZOOM_LEVELS = [1, 1.5, 2.2, 3.2, 5, 8, 12];
const ATLAS = { vale: WORLD.camp, ...REGION_CENTERS };
const SHORT_NAMES = { vale:'Vila central', antiga:'Floresta', outono:'Bosque', brejo:'Brejo', gelo:'Picos', canion:'Cânion', areia:'Deserto', cristal:'Cristal', esmeralda:'Esmeralda', brumas:'Brumas', brasa:'Brasa' };

export class WorldMapOverlay {
  constructor(scene) {
    this.scene = scene;
    this.root = document.getElementById('world-map');
    this.canvas = document.getElementById('world-map-canvas');
    this.closeButton = document.getElementById('world-map-close');
    this.filtersBar = document.getElementById('world-map-filters');
    this.context = this.canvas.getContext('2d');
    // Ícones carregados sob demanda na primeira abertura do mapa (economia de RAM no boot iOS/mobile).
    this.icons = null;
    this.isOpen = false;
    this.filters = { villages: true, structures: true, dungeons: true, quests: true };
    // Zoom e centro do mapa ficam salvos entre aberturas (localStorage).
    const savedView = this.loadView();
    this.zoomIndex = Math.max(0, Math.min(ZOOM_LEVELS.length - 1, Math.trunc(savedView?.zoom ?? 0)));
    this.index = this.root.querySelector('.atlas-index');
    this.index.innerHTML = Object.keys(ATLAS)
      .sort((a,b) => REGION_INFO[a].levelRange[0] - REGION_INFO[b].levelRange[0])
      .map(id => '<button type="button" data-region="'+id+'" style="--ink:'+REGION_INFO[id].color+'"><i></i><span>'+
        (id === 'vale' ? 'Vila central' : REGION_INFO[id].name)+'</span><small>Nv. '+REGION_INFO[id].levels+'</small></button>').join('');
    this.onIndex = event => {
      const id = event.target.closest('[data-region]')?.dataset.region;
      if (!id || !ATLAS[id]) return;
      this.card.hidden = true;
      this.centerOverride = { ...ATLAS[id] };
      const index = {vale:5, brejo:4, antiga:2, areia:2, canion:2};
      this.setZoom(index[id] ?? 3);
    };
    this.index.addEventListener('click', this.onIndex);
    this.savedCenter = savedView?.center ?? null;
    this.lastMarkerCounts = { camp: 0, structures: 0, chests: 0, strongEnemies: 0, player: 0 };

    this.handleClose = () => {
      this.scene.audio?.playClick?.();
      this.close();
    };
    this.closeButton.addEventListener('click', this.handleClose);
    // Zoom: botões + e − ao lado do FECHAR e roda do mouse no mapa.
    this.zoomBar = document.getElementById('world-map-zoom') ?? this.createZoomBar();
    this.handleZoomClick = (event) => {
      if (event.target.closest('[data-atlas-all]')) {
        this.card.hidden = true;
        this.setZoom(0);
        return;
      }
      if (event.target.closest('button[data-map-center]')) {
        this.scene.audio?.playClick?.();
        this.card.hidden = true;
        this.centerOverride = null;
        this.setZoom(Math.max(this.zoomIndex, 4));
        return;
      }
      const button = event.target.closest('button[data-zoom]');
      if (!button) return;
      this.scene.audio?.playClick?.();
      this.setZoom(this.zoomIndex + Number(button.dataset.zoom));
    };
    this.handleWheel = (event) => {
      if (!this.isOpen) return;
      event.preventDefault();
      this.setZoom(this.zoomIndex + (event.deltaY < 0 ? 1 : -1));
    };
    // Pinça no celular: os níveis continuam discretos para manter a arte
    // pixelada, mas o gesto usa a distância real entre os dois dedos.
    this.pinchStartDistance = 0;
    this.pinchStartZoom = this.zoomIndex;
    this.pinchMoved = false;
    this.handleTouchStart = (event) => {
      if (!this.isOpen || event.touches.length !== 2) return;
      const [a, b] = event.touches;
      this.dragState = null;
      this.pinchStartDistance = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
      this.pinchStartZoom = this.zoomIndex;
      this.pinchMoved = false;
      event.preventDefault();
    };
    this.handleTouchMove = (event) => {
      if (!this.isOpen || event.touches.length !== 2 || !this.pinchStartDistance) return;
      const [a, b] = event.touches;
      const distance = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
      const ratio = distance / this.pinchStartDistance;
      if (Math.abs(ratio - 1) < 0.08) return;
      const next = ratio > 1 ? this.pinchStartZoom + 1 : this.pinchStartZoom - 1;
      if (next !== this.zoomIndex) {
        this.setZoom(next);
        this.pinchMoved = true;
      }
      event.preventDefault();
    };
    this.handleTouchEnd = (event) => {
      if (event.touches.length < 2) this.pinchStartDistance = 0;
    };
    // Arrastar com mouse ou 1 dedo para mover o mapa quando ampliado (zoom > 1x).
    this.dragState = null;
    this.dragMoved = false;
    this.handlePointerDown = (event) => {
      if (!this.isOpen || event.button === 2) return;
      if (this.pinchStartDistance > 0) return;
      this.pinchMoved = false;
      this.dragMoved = false;
      const view = this.view();
      if (view.width >= WORLD.width - 4 && view.height >= WORLD.height - 4) return;
      this.dragState = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        centerX: view.left + view.width / 2,
        centerY: view.top + view.height / 2
      };
      this.dragMoved = false;
    };
    this.handlePointerMove = (event) => {
      if (!this.dragState || event.pointerId !== this.dragState.pointerId || this.pinchStartDistance > 0) return;
      const dx = event.clientX - this.dragState.startX;
      const dy = event.clientY - this.dragState.startY;
      if (!this.dragMoved && Math.hypot(dx, dy) < 8) return;
      this.dragMoved = true;
      const rect = this.canvasRect();
      if (!rect.width || !rect.height) return;
      const view = this.view();
      const worldDx = (dx / rect.width) * view.width;
      const worldDy = (dy / rect.height) * view.height;
      this.centerOverride = {
        x: Math.max(view.width / 2, Math.min(WORLD.width - view.width / 2, this.dragState.centerX - worldDx)),
        y: Math.max(view.height / 2, Math.min(WORLD.height - view.height / 2, this.dragState.centerY - worldDy))
      };
      this.render();
    };
    this.handlePointerUp = (event) => {
      if (!this.dragState || event.pointerId !== this.dragState.pointerId) return;
      this.dragState = null;
      if (this.dragMoved) this.saveView();
    };
    this.zoomBar.addEventListener('click', this.handleZoomClick);
    this.handleFilterClick = (event) => {
      const btn = event.target.closest('button[data-map-filter]');
      if (!btn) return;
      const key = btn.dataset.mapFilter;
      if (!(key in this.filters)) return;
      this.scene.audio?.playClick?.();
      this.filters[key] = !this.filters[key];
      btn.classList.toggle('is-active', this.filters[key]);
      btn.setAttribute('aria-pressed', String(this.filters[key]));
      this.render();
    };
    this.filtersBar?.addEventListener('click', this.handleFilterClick);
    this.handleResize = () => {
      if (!this.isOpen) return;
      this.syncCanvasSize();
      this.render();
    };
    window.addEventListener('resize', this.handleResize);
    // Cartão da região: tocar ou clicar no mapa mostra nome, nível, monstros, cavernas e portos.
    this.card = document.createElement('div');
    this.card.id = 'region-card';
    this.card.className = 'region-card';
    this.card.hidden = true;
    this.root.append(this.card);
    this.handleCanvasClick = (event) => {
      if (this.pinchMoved || this.dragMoved) {
        this.pinchMoved = false;
        this.dragMoved = false;
        return;
      }
      const rect = this.canvasRect();
      if (!rect.width) return;
      const view = this.view();
      const x = view.left + ((event.clientX - rect.left) / rect.width) * view.width;
      const y = view.top + ((event.clientY - rect.top) / rect.height) * view.height;
      // Shift+clique: marca um waypoint personalizado (X no mapa + seta verde no minimapa).
      if (event.shiftKey) {
        const current = this.scene.waypoint;
        if (current && Math.hypot(current.x - x, current.y - y) < 300) this.scene.setWaypoint(null);
        else this.scene.setWaypoint({ x, y });
        this.render();
        return;
      }
      // Clique perto de um local já descoberto (caverna/torre/porto/acampamento) abre a viagem rápida.
      const travel = this.findTravelTarget(x, y, view, rect);
      if (travel) {
        this.showTravelCard(travel);
        return;
      }
      // Clique perto de uma estrutura monumental ou vila exibe o cartão de marco.
      const landmark = this.findLandmarkAt(x, y, view, rect);
      if (landmark) {
        this.showLandmarkCard(landmark);
        return;
      }
      this.showRegionAt(x, y);
    };
    this.canvas.addEventListener('click', this.handleCanvasClick);
    this.card.addEventListener('click', (event) => {
      if (event.target.closest('[data-card-close]')) this.card.hidden = true;
      if (event.target.closest('[data-destination]')) {
        this.scene.setWaypoint(event.target.closest('[data-destination]').dataset.destination === 'set' ? this.cardPoint : null);
        this.card.hidden = true;
        this.render();
        return;
      }
      const go = event.target.closest('[data-travel-go]');
      if (go && this.travelTarget) {
        const target = this.travelTarget;
        this.card.hidden = true;
        this.travelTarget = null;
        this.close();
        this.scene.regionWorld?.fastTravelTo(target);
      }
    });
    this.canvas.addEventListener('wheel', this.handleWheel, { passive: false });
    this.canvas.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerUp);
    this.canvas.addEventListener('touchstart', this.handleTouchStart, { passive: false });
    this.canvas.addEventListener('touchmove', this.handleTouchMove, { passive: false });
    this.canvas.addEventListener('touchend', this.handleTouchEnd, { passive: false });
    this.canvas.addEventListener('touchcancel', this.handleTouchEnd, { passive: false });
    scene.events?.once?.('shutdown', () => {
      this.index.removeEventListener('click', this.onIndex);
      this.closeButton.removeEventListener('click', this.handleClose);
      this.zoomBar.removeEventListener('click', this.handleZoomClick);
      this.filtersBar?.removeEventListener('click', this.handleFilterClick);
      window.removeEventListener('resize', this.handleResize);
      this.canvas.removeEventListener('click', this.handleCanvasClick);
      this.canvas.removeEventListener('wheel', this.handleWheel);
      this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
      window.removeEventListener('pointermove', this.handlePointerMove);
      window.removeEventListener('pointerup', this.handlePointerUp);
      window.removeEventListener('pointercancel', this.handlePointerUp);
      this.canvas.removeEventListener('touchstart', this.handleTouchStart);
      this.canvas.removeEventListener('touchmove', this.handleTouchMove);
      this.canvas.removeEventListener('touchend', this.handleTouchEnd);
      this.canvas.removeEventListener('touchcancel', this.handleTouchEnd);
      this.card?.remove();
      if (this.burnt) {
        this.burnt.width = 0;
        this.burnt.height = 0;
        this.burnt = null;
      }
      this.root.hidden = true;
    });
  }

  ensureIcons() {
    if (this.icons) return this.icons;
    this.icons = loadMapIcons();
    for (const image of Object.values(this.icons)) {
      image.addEventListener?.('load', () => { if (this.isOpen) this.render(); }, { once: true });
    }
    return this.icons;
  }

  createZoomBar() {
    const bar = document.createElement('div');
    bar.id = 'world-map-zoom';
    bar.className = 'world-map__zoom';
    bar.innerHTML = '<button type="button" data-atlas-all aria-label="Ver mundo inteiro">MUNDO</button><button type="button" data-map-center aria-label="Centralizar no herói" title="Centralizar no herói">⌖</button><button type="button" data-zoom="-1" aria-label="Afastar">−</button><button type="button" data-zoom="1" aria-label="Aproximar">+</button>';
    this.closeButton.before(bar);
    return bar;
  }

  setZoom(index) {
    this.zoomIndex = Math.max(0, Math.min(ZOOM_LEVELS.length - 1, index));
    if (this.zoomIndex === 0) this.centerOverride = null;
    this.canvas?.classList.toggle('is-zoomed', this.zoomIndex > 0);
    this.saveView();
    this.render();
  }

  /** Persiste zoom + centro do mapa (localStorage 'lendas-map-view-central'). */
  saveView() {
    try {
      const view = this.view();
      this.savedCenter = { x: view.left + view.width / 2, y: view.top + view.height / 2 };
      localStorage.setItem('lendas-map-view-central', JSON.stringify({
        zoom: this.zoomIndex,
        center: this.savedCenter
      }));
    } catch { /* modo privado: ignora */ }
  }

  loadView() {
    try {
      const raw = localStorage.getItem('lendas-map-view-central');
      if (!raw) return null;
      const view = JSON.parse(raw);
      if (!Number.isFinite(view?.zoom) || !Number.isFinite(view?.center?.x) || !Number.isFinite(view?.center?.y)) return null;
      return view;
    } catch { return null; }
  }

  /** O ponto (x,y) do mundo está explorado? (usa a neblina do World; sem renderer, permite). */
  isExplored(x, y) {
    return this.scene.ui?.mapRenderer?.isExplored?.(x, y) ?? this.scene.world?.revealedCells?.has?.(`${Math.floor(x / (WORLD.tileSize * 2))},${Math.floor(y / (WORLD.tileSize * 2))}`) ?? true;
  }

  /** Procura um local viajável (acampamento, caverna, torre ou porto descoberto) perto do clique. */
  findTravelTarget(x, y, view, rect) {
    // Raio de tolerance: ~22 px na tela, convertido para coordenadas do mundo.
    const radius = 22 * (view.width / Math.max(1, rect.width));
    const camp = { x: WORLD.camp.x, y: WORLD.camp.y + 85 };
    if (this.isExplored(camp.x, camp.y) && Math.hypot(x - camp.x, y - camp.y) < Math.max(radius, 90)) {
      return { type: 'camp', name: 'Vila central', cost: 0 };
    }
    if (!this.filters.dungeons) return null;
    let best = null;
    let bestDistance = radius;
    for (const feature of this.scene.regionWorld?.features ?? []) {
      if (feature.type !== 'cave' && feature.type !== 'dock') continue;
      if (!this.isExplored(feature.x, feature.y)) continue;
      const distance = Math.hypot(x - feature.x, y - feature.y);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = {
          type: 'feature',
          feature,
          name: feature.cave?.name ?? feature.dock?.name ?? 'Local',
          cost: FAST_TRAVEL_COST
        };
      }
    }
    return best;
  }

  showDestinationActions(point) {
    this.cardPoint = point;
    const actions = document.createElement('div');
    actions.className = 'region-card__actions';
    actions.innerHTML = '<button type="button" data-destination="set">Marcar destino</button>' +
      (this.scene.waypoint ? '<button type="button" data-destination="clear">Limpar destino</button>' : '');
    this.card.append(actions);
    this.card.hidden = false;
    this.card.scrollTop = 0;
  }

  /** Card de viagem rápida: mostra o destino e o custo, com botão VIAJAR. */
  showTravelCard(target) {
    this.travelTarget = target;
    const coins = this.scene.economy?.coins ?? 0;
    const canAfford = target.cost === 0 || coins >= target.cost;
    this.regionCard = null;
    this.card.innerHTML = `
      <button type="button" class="region-card__close" data-card-close aria-label="Fechar cartão">✕</button>
      <h3>✦ Viagem rápida</h3>
      <p><strong>Destino:</strong> ${target.name}</p>
      <p><strong>Custo:</strong> ${target.cost === 0 ? 'grátis' : `${target.cost} moedas (você tem ${coins})`}</p>
      <div class="region-card__actions">
        <button type="button" data-travel-go ${canAfford ? '' : 'disabled'}>VIAJAR</button>
        <button type="button" data-card-close>FICAR</button>
      </div>`;
    this.showDestinationActions(target.feature ?? WORLD.camp);
  }

  /** Mostra o cartão da região do ponto (x, y) do mundo; sem região (mar), esconde. */
  showRegionAt(x, y) {
    const card = regionCardAt(x, y);
    if (card) card.invasion = this.scene.invasion?.active?.region === card.region;
    this.regionCard = card;
    if (!card) {
      this.card.hidden = true;
      return null;
    }
    const list = (items) => items.length ? items.join(', ') : '—';
    // Clima de hoje nessa região (neve no gelo, poeira no deserto, cinzas em brasa, chuva nos demais).
    const weather = weatherAt(card.region, this.scene.timeState ?? { dayCount: 1, isNight: false });
    const weatherLabel = { rain: 'Chuva hoje', snow: 'Neve hoje', dust: 'Poeira (vento) hoje', ash: 'Cinzas hoje', clear: 'Tempo limpo hoje' }[weather] ?? 'Tempo limpo hoje';
    const villagesHere = VILLAGES.filter((village) => village.region === card.region).map((village) => village.name);
    this.card.innerHTML = `
      <button type="button" class="region-card__close" data-card-close aria-label="Fechar cartão">✕</button>
      <h3>${card.name}</h3>
      <p>Nível ${card.levels} • ${WEATHER_ICONS[weather] ?? ''} ${weatherLabel}</p>
      ${card.banner ? `<p>${card.banner}</p>` : ''}
      ${villagesHere.length ? `<p><strong>Vilarejos:</strong> ${villagesHere.join(', ')}</p>` : ''}
      <p><strong>Monstros:</strong> ${list(card.monsters)}</p>
      <p><strong>Cavernas:</strong> ${list(card.caves)}</p>
      <p><strong>Torre:</strong> ${list(card.towers ?? [])}</p>
      ${card.invasion ? '<p class="region-card__invasion"><strong>INVASÃO!</strong> Invasores de aura laranja nesta região.</p>' : ''}
      <p><strong>Portos:</strong> ${list(card.docks)}</p>`;
    this.showDestinationActions({x,y});
    return card;
  }

  /** Procura uma estrutura monumental ou vila clicada no mapa. */
  findLandmarkAt(x, y, view, rect) {
    const radius = 24 * (view.width / Math.max(1, rect.width));
    if (this.filters.structures) {
      for (const s of WORLD_STRUCTURES ?? []) {
        if (Math.hypot(x - s.x, y - s.y) < Math.max(radius, 220)) {
          return { kind: 'structure', item: s, explored: this.isExplored(s.x, s.y) };
        }
      }
    }
    if (this.filters.villages) {
      for (const v of VILLAGES ?? []) {
        if (Math.hypot(x - v.x, y - v.y) < Math.max(radius, 220)) {
          return { kind: 'village', item: v, explored: this.isExplored(v.x, v.y) };
        }
      }
    }
    return null;
  }

  /** Cartão de detalhes para Estruturas Monumentais e Vilas do mapa-múndi. */
  showLandmarkCard({ kind, item, explored }) {
    const region = REGION_INFO[item.region];
    const title = kind === 'village' ? `🏘 ${item.name}` : `🏛 ${item.name}`;
    const desc = kind === 'village'
      ? (item.lines?.[0] ?? 'Vilarejo acolhedor com moradores, cama e Pedra Rúnica.')
      : (item.banner ?? 'Marco monumental antigo de Eldoria.');
    this.travelTarget = null;
    this.regionCard = null;
    this.card.innerHTML = `
      <button type="button" class="region-card__close" data-card-close aria-label="Fechar cartão">✕</button>
      <h3>${title}</h3>
      <p><strong>Bioma:</strong> ${region?.name ?? item.region}${region?.levels && region.levels !== '-' ? ` (Nv ${region.levels})` : ''}</p>
      <p>${desc}</p>
      <p><strong>Estado:</strong> ${explored ? 'Explorado' : 'Rumor de cartógrafo — explore para descobrir'}</p>`;
    this.showDestinationActions(item);
  }

  canvasRect() {
    const rect = this.canvas.getBoundingClientRect();
    return { left: rect.left + this.canvas.clientLeft, top: rect.top + this.canvas.clientTop,
      width: this.canvas.clientWidth, height: this.canvas.clientHeight };
  }

  syncCanvasSize() {
    const {width,height} = this.canvasRect();
    if (!width || !height) return;
    const w = Math.min(1440, Math.max(800, Math.round(width / 4) * 4));
    const h = w * 3 / 4;
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
      this.burnt = null;
    }
  }

  open() {
    if (this.scene.training) this.scene.training.map = true;
    this.isOpen = true;
    this.root.hidden = false;
    this.ensureIcons();
    this.scene.audio?.playMenuOpen?.();
    this.dragMoved = false;
    this.canvas?.classList.toggle('is-zoomed', this.zoomIndex > 0);
    // Reabre no zoom/centro da última vez (salvo em localStorage); se o jogador andou muito
    // desde então, volta a centrar nele.
    const player = this.surfacePlayer();
    this.centerOverride = this.savedCenter && player && Math.hypot(this.savedCenter.x - player.x, this.savedCenter.y - player.y) < 3600
      ? this.savedCenter
      : null;
    this.syncCanvasSize();
    this.render();
  }

  close() {
    if (this.isOpen) this.scene.audio?.playMenuClose?.();
    this.isOpen = false;
    this.root.hidden = true;
    this.card.hidden = true;
    this.target = null;
    this.travelTarget = null;
    this.saveView();
    // No celular/iPhone libera os canvases grandes do mapa ao fechar para manter a RAM sob controle.
    const isCompactMemory = typeof window !== 'undefined' && (
      window.innerWidth <= 900 ||
      (typeof navigator !== 'undefined' && (/iPhone|iPad|iPod|Android/i.test(navigator.userAgent) || navigator.maxTouchPoints > 1))
    );
    if (isCompactMemory) {
      if (this.burnt) {
        this.burnt.width = 0;
        this.burnt.height = 0;
        this.burnt = null;
      }
      this.scene.ui?.mapRenderer?.releaseWorldMapCanvases?.();
    }
  }

  /** Abre o mapa inteiro com um alfinete num ponto (fonte de um item, por exemplo). */
  showTarget({ x, y, label }) {
    this.target = { x, y, label };
    this.zoomIndex = 0;
    this.open();
  }

  drawTarget(context, toX, toY) {
    const target = this.target;
    if (!target) return;
    const x = Math.round(toX(target.x));
    const y = Math.round(toY(target.y));
    context.save();
    context.strokeStyle = '#ffd76b';
    context.lineWidth = 3;
    context.beginPath();
    context.arc(x, y, 14, 0, Math.PI * 2);
    context.stroke();
    context.fillStyle = '#e0452f';
    context.strokeStyle = '#1a120d';
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(x, y);
    context.arc(x, y - 18, 8, Math.PI * 0.75, Math.PI * 0.25);
    context.closePath();
    context.fill();
    context.stroke();
    context.fillStyle = '#fff1ce';
    context.fillRect(x - 2, y - 20, 4, 4);
    context.font = '9px "Press Start 2P", monospace';
    context.textAlign = 'center';
    context.lineWidth = 4;
    context.strokeStyle = 'rgba(20, 14, 10, 0.9)';
    context.strokeText(target.label.toUpperCase(), x, y - 32);
    context.fillStyle = '#ffd76b';
    context.fillText(target.label.toUpperCase(), x, y - 32);
    context.restore();
  }

  toggle() {
    if (this.isOpen) this.close();
    else this.open();
  }

  /** Posição do jogador no mapa (dentro de uma caverna, a entrada dela). */
  surfacePlayer() {
    const player = this.scene.player;
    const underground = this.scene.regionWorld?.underground;
    if (!player || !underground) return player;
    const cave = this.scene.regionWorld.features.find((feature) => feature.type === 'cave' && feature.cave.id === underground.cave);
    return cave ? { x: cave.x, y: cave.y } : player;
  }

  // A folha usa a mesma proporção 4:3 da superfície, inclusive no celular.
  view() {
    const zoom = ZOOM_LEVELS[this.zoomIndex] ?? 1;
    const width = WORLD.width / zoom;
    const height = WORLD.height / zoom;
    const anchor = this.centerOverride ?? this.surfacePlayer() ?? WORLD.camp;
    const left = Math.max(0, Math.min(WORLD.width - width, anchor.x - width / 2));
    const top = Math.max(0, Math.min(WORLD.height - height, anchor.y - height / 2));
    return { left, top, width, height, zoom };
  }

  render() {
    if (!this.isOpen) return;
    this.ensureIcons();
    const context = this.context;
    const width = this.canvas.width;
    const height = this.canvas.height;
    const view = this.view();
    const scale = width / view.width;
    const overview = view.zoom === 1;
    const local = view.zoom >= 3.2;
    const center = regionAt(view.left + view.width / 2, view.top + view.height / 2);
    for (const button of this.index.children) {
      const selected = !overview && button.dataset.region === center;
      if (button.classList.contains('selected') !== selected) button.classList.toggle('selected', selected);
    }
    this.zoomBar.querySelector('[data-atlas-all]').classList.toggle('selected',overview);
    const toX = (x) => (x - view.left) * scale;
    const toY = (y) => (y - view.top) * scale;
    const renderer = this.scene.ui?.mapRenderer;

    context.save();
    context.clearRect(0, 0, width, height);
    context.fillStyle = '#e2cfa0';
    context.fillRect(0, 0, width, height);
    context.imageSmoothingEnabled = false;
    if (renderer) {
      renderer.updateFog();
      const crop = (source) => context.drawImage(
        source,
        view.left / MAP_SCALE, view.top / MAP_SCALE, view.width / MAP_SCALE, view.height / MAP_SCALE,
        0, 0, width, height
      );
      crop(renderer.terrain);
      renderer.drawCamp(context, toX, toY, scale);
      if (local) renderer.drawNpcs(context, toX, toY, 4);
      context.globalAlpha = overview ? 0.58 : 0.88;
      crop(renderer.fog);
      context.globalAlpha = 1;
    }

    // Locais do mundo grande já explorados: cavernas, torres e portos com ícones pintados.
    // Anel dourado = dá para viajar até ali clicando (viagem rápida).
    if (this.filters.dungeons) {
      for (const feature of this.scene.regionWorld?.features ?? []) {
        if (renderer && !renderer.isExplored(feature.x, feature.y)) continue;
        const key = feature.type === 'dock' ? 'dock' : feature.type === 'cave' ? (feature.cave?.tower ? 'tower' : 'cave') : null;
        if (key) drawIcon(context, this.icons[key], toX(feature.x), toY(feature.y) - 8, 1.5, 26);
        if (feature.type === 'cave' || feature.type === 'dock') {
          context.strokeStyle = 'rgba(255, 215, 107, 0.9)';
          context.lineWidth = Math.max(1.5, 2 * scale);
          context.beginPath();
          context.arc(toX(feature.x), toY(feature.y) - 6, Math.max(10, 12 * scale + 3), 0, Math.PI * 2);
          context.stroke();
        }
      }
    }

    if (!overview) {
    // Grade com coordenadas (A–T, 1–15) a tinta sépia, para orientar o jogador.
    context.strokeStyle = 'rgba(74, 52, 36, 0.14)';
    context.lineWidth = 1;
    context.font = '8px "Press Start 2P", monospace';
    context.fillStyle = 'rgba(74, 52, 36, 0.72)';
    const GRID_COLS = 20;
    const GRID_ROWS = 15;
    const cellX = WORLD.width / GRID_COLS;
    const cellY = WORLD.height / GRID_ROWS;
    for (let column = 0; column <= GRID_COLS; column += 1) {
      const x = Math.round(toX(column * cellX)) + 0.5;
      if (x < 0 || x > width) continue;
      context.beginPath();
      context.moveTo(x, 0);
      context.lineTo(x, height);
      context.stroke();
      if (column < GRID_COLS) context.fillText(String.fromCharCode(65 + column), toX((column + 0.5) * cellX) - 4, 24);
    }
    for (let row = 0; row <= GRID_ROWS; row += 1) {
      const y = Math.round(toY(row * cellY)) + 0.5;
      if (y < 0 || y > height) continue;
      context.beginPath();
      context.moveTo(0, y);
      context.lineTo(width, y);
      context.stroke();
      if (row < GRID_ROWS) context.fillText(String(row + 1), 16, toY((row + 0.5) * cellY) + 4);
    }

    }
    // Controlador AABB de anti-sobreposição: reserva rosa-dos-ventos e barra de escala primeiro.
    const reserveLabel = createLabelPlacer(width, height);
    const compassMargin = width < 500 ? 48 : 66;
    reserveLabel(width - compassMargin, compassMargin + 4, 86, 86, 4);
    reserveLabel(width < 500 ? 94 : 124, height - (width < 500 ? 28 : 38), width < 500 ? 156 : 196, 32, 4);

    // Nomes dos 11 biomas com faixa de nível (prioridade sobre rótulos secundários no zoom 1x).
    const activeFilterCount = Object.values(this.filters).filter(Boolean).length;
    const focusedFilter = activeFilterCount <= 2;
    const zoomedLabels = view.zoom >= 1.3;
    const centerX = toX(WORLD.camp.x), centerY = toY(WORLD.camp.y);
    if (overview) {
      const mobile = this.canvas.clientWidth < 600;
      const fontSize = mobile ? 22 : 17;
      const centers = {
        outono:[.207,.136], gelo:[.507,.116], cristal:[.815,.162],
        brejo:[.09,.363], antiga:[.29,.385], vale:[.50,.441],
        canion:[.65,.405], areia:[.85,.418],
        esmeralda:[.18,.852], brumas:[.50,.852], brasa:[.825,.852]
      };
      context.save();
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.lineJoin = 'round';
      for (const [key,[u,v]] of Object.entries(centers)) {
        const title = mobile || key === 'vale' ? SHORT_NAMES[key] : REGION_INFO[key].name;
        const x = u * width, y = v * height;
        const max = width * (key === 'canion' || key === 'brejo' ? .15 : .225);
        context.font = 'bold '+fontSize+'px Georgia, serif';
        context.strokeStyle = '#f4e4bc';
        context.lineWidth = 4;
        context.fillStyle = '#352119';
        context.strokeText(title.toUpperCase(),x,y,max);
        context.fillText(title.toUpperCase(),x,y,max);
        reserveLabel(x,y,Math.min(max,context.measureText(title.toUpperCase()).width),fontSize,4);
      }
      context.restore();
    } else {
      drawMapPill(context, 'VILA CENTRAL', centerX, centerY - 36, {fontSize:10,reserve:reserveLabel});
    }
    context.textAlign = 'center';
    const regionList = [...(renderer?.regionLabels() ?? [])].sort((a, b) => (a.sub ? 1 : 0) - (b.sub ? 1 : 0));
    for (const region of overview ? [] : regionList) {
      const rx = toX(region.x);
      const ry = toY(region.y);
      if (rx < -120 || rx > width + 120 || ry < -40 || ry > height + 40) continue;
      if (region.sub && !zoomedLabels) continue;
      const fontSize = region.sub ? 8 : (width < 520 ? 9 : 11);
      context.font = `${fontSize}px "Press Start 2P", monospace`;
      const titleW = Math.ceil(context.measureText(region.name.toUpperCase()).width) + 10;
      const totalH = region.levels ? fontSize * 2 + 6 : fontSize + 6;
      const centerY = region.levels ? ry + 3 : ry - fontSize * 0.25;
      if (!reserveLabel(rx, centerY, titleW, totalH, 6)) continue;
      context.save();
      context.globalAlpha = region.discovered ? 1 : 0.68;
      context.lineWidth = 5;
      context.lineJoin = 'round';
      context.strokeStyle = 'rgba(242, 228, 194, 0.94)';
      context.strokeText(region.name.toUpperCase(), rx, ry);
      context.fillStyle = region.discovered ? '#2f1d10' : '#5e432b';
      context.fillText(region.name.toUpperCase(), rx, ry);
      if (region.levels) {
        context.font = `${Math.max(6, fontSize - 3)}px "Press Start 2P", monospace`;
        context.lineWidth = 3;
        context.strokeText(region.levels, rx, ry + fontSize + 3);
        context.fillStyle = '#7a4518';
        context.fillText(region.levels, rx, ry + fontSize + 3);
      }
      context.restore();
    }
    // Baús de tesouro: só aparecem no mapa depois que a área foi explorada.
    if (renderer && !overview) {
      for (const spot of TREASURE_SPOTS) {
        if (!renderer.isExplored(spot.x, spot.y)) continue;
        const bx = toX(spot.x);
        const by = toY(spot.y);
        if (bx < -16 || bx > width + 16 || by < -16 || by > height + 16) continue;
        if (!drawIcon(context, this.icons.treasure, bx, by, 0.55, 18)) {
          context.fillStyle = '#c8a030';
          context.fillRect(bx - 3, by - 2, 6, 4);
        }
      }
    }
    // 16 Estruturas Monumentais: ícones sempre nítidos; rótulos respeitam zoom >= 1.3 (ou filtro/prioridade) + AABB.
    if (this.filters.structures) {
      for (const s of WORLD_STRUCTURES ?? []) {
        const sx = toX(s.x);
        const sy = toY(s.y);
        if (sx < -40 || sx > width + 40 || sy < -40 || sy > height + 40) continue;
        const explored = !renderer || renderer.isExplored(s.x, s.y);
        const iconKey = STRUCTURE_ICON_KEY[s.kind] ?? 'castle';
        context.save();
        if (!explored) context.globalAlpha = 0.65;
        const iconPx = overview ? 14 : 26;
        if (overview && !reserveLabel(sx, sy - 4, iconPx, iconPx, 1)) { context.restore(); continue; }
        if (!drawIcon(context, this.icons[iconKey], sx, sy - 4, 1, iconPx)) {
          context.fillStyle = '#c9a76b';
          context.fillRect(sx - 5, sy - 5, 10, 10);
        }
        const showPill = zoomedLabels || focusedFilter || (explored && PRIORITY_STRUCTURE_KINDS.has(s.kind));
        if (showPill) {
          drawMapPill(context, s.name.toUpperCase(), sx, sy + iconPx * 0.5 + 4, {
            color: explored ? '#ffe8a8' : '#d2c29d',
            border: explored ? '#e6ba62' : '#7a6345',
            fontSize: width < 520 ? 6 : 7,
            reserve: reserveLabel
          });
        }
        context.restore();
      }
    }
    // 12 Vilas organizadas: ícones sempre visíveis; pílulas só sem colisão (completas no zoom >= 1.3 ou filtradas).
    if (this.filters.villages) {
      for (const village of VILLAGES ?? []) {
        const vx = toX(village.x);
        const vy = toY(village.y);
        if (vx < -40 || vx > width + 40 || vy < -40 || vy > height + 40) continue;
        const explored = !renderer || renderer.isExplored(village.x, village.y);
        context.save();
        if (!explored) context.globalAlpha = 0.68;
        const iconPx = overview ? 15 : 24;
        if (overview && !reserveLabel(vx, vy - 3, iconPx, iconPx, 1)) { context.restore(); continue; }
        if (!drawIcon(context, this.icons.village, vx, vy - 3, 1, iconPx)) {
          context.fillStyle = '#8a5a2a';
          context.fillRect(vx - 4, vy - 4, 8, 7);
        }
        const showPill = zoomedLabels || focusedFilter;
        if (showPill) {
          drawMapPill(context, village.name.toUpperCase(), vx, vy + iconPx * 0.5 + 3, {
            color: explored ? '#9ef5b8' : '#cbbd9c',
            border: explored ? '#6ad48a' : '#6c5a44',
            fontSize: width < 520 ? 6 : 7,
            reserve: reserveLabel
          });
        }
        context.restore();
      }
    }
    context.textAlign = 'left';

    const markers = collectWorldMapMarkers({
      structures: this.scene.harvestStructures?.state?.structures ?? [],
      enemies: this.scene.enemies ?? [],
      boss: this.scene.boss ?? null,
      player: this.surfacePlayer(),
      dungeonRevealed: Boolean(this.scene.camp?.dungeonRevealed || this.scene.camp?.defense?.dragonRadar),
      waylights: this.scene.waylights?.mapMarkers?.() ?? [],
      curiosities: this.scene.curiosities?.mapMarkers?.() ?? []
    });
    drawMarker(context, markers.camp, toX, toY, this.icons);
    if (local && markers.mine) drawMarker(context, markers.mine, toX, toY, this.icons);
    if (local && markers.dungeon) drawMarker(context, markers.dungeon, toX, toY, this.icons);
    if (local) markers.structures.forEach((marker) => drawMarker(context, marker, toX, toY, this.icons));
    if (local) markers.chests.forEach((marker) => drawMarker(context, marker, toX, toY, this.icons));
    if (!overview) markers.strongEnemies.forEach((marker) => drawMarker(context, marker, toX, toY, this.icons));
    if (!overview) markers.waylights.forEach((marker) => drawMarker(context, marker, toX, toY, this.icons));
    if (!overview) markers.curiosities.forEach((marker) => drawMarker(context, marker, toX, toY, this.icons));
    const invasion = this.scene.invasion;
    let invasionMarkers = 0;
    if (invasion?.active) {
      for (const enemy of invasion.invaders) {
        context.fillStyle = enemy.isInvasionLeader ? '#ffd56b' : '#ff8a2a';
        context.strokeStyle = '#101713';
        context.lineWidth = 2;
        context.beginPath();
        context.arc(Math.round(toX(enemy.x)), Math.round(toY(enemy.y)), enemy.isInvasionLeader ? 6 : 4, 0, Math.PI * 2);
        context.fill();
        context.stroke();
        invasionMarkers += 1;
      }
      const center = invasion.center;
      if (center) {
        const px = Math.round(toX(center.x));
        const py = Math.round(toY(center.y));
        context.fillStyle = 'rgba(255, 138, 42, 0.25)';
        context.beginPath();
        context.arc(px, py, 26, 0, Math.PI * 2);
        context.fill();
        context.fillStyle = '#ff8a2a';
        context.strokeStyle = '#101713';
        context.lineWidth = 3;
        context.beginPath();
        context.moveTo(px, py - 12);
        context.lineTo(px + 11, py + 8);
        context.lineTo(px - 11, py + 8);
        context.closePath();
        context.fill();
        context.stroke();
        context.fillStyle = '#101713';
        context.font = '9px "Press Start 2P", monospace';
        context.textAlign = 'center';
        context.fillText('!', px, py + 6);
        context.textAlign = 'left';
        invasionMarkers += 1;
      }
    }
    if (this.filters.quests) {
      renderer?.drawQuestSites(context, toX, toY, { labels: local, size: overview ? 4 : 7, reserve: reserveLabel });
    }
    if (markers.player) {
      const px = toX(markers.player.x);
      const py = toY(markers.player.y);
      // Halo pulsante dourado em volta do herói para localização instantânea.
      const pulse = 1 + Math.sin((this.scene.time?.now ?? 0) / 260) * 0.16;
      context.save();
      context.strokeStyle = 'rgba(255, 224, 138, 0.85)';
      context.lineWidth = 2.5;
      context.beginPath();
      context.arc(px, py, 16 * pulse, 0, Math.PI * 2);
      context.stroke();
      context.restore();
      if (renderer) renderer.drawPlayer(context, px, py, 9);
      else drawMarker(context, markers.player, toX, toY);
    }

    const lan = this.scene.lan;
    if (lan?.connected) {
      context.save();
      context.strokeStyle = '#132e42';
      context.lineWidth = 2;
      context.fillStyle = '#71e6ff';
      for (const remote of lan.remotes.values()) {
        const x = toX(remote.tx), y = toY(remote.ty);
        context.beginPath();
        context.arc(x, y, 6, 0, Math.PI * 2);
        context.fill();
        context.stroke();
        if (!overview) drawMapPill(context, remote.name, x, y - 18);
      }
      if (lan.lastPing?.until > Date.now()) {
        context.strokeStyle = '#74eaff';
        context.lineWidth = 4;
        context.beginPath();
        context.arc(toX(lan.lastPing.x), toY(lan.lastPing.y), 14, 0, Math.PI * 2);
        context.stroke();
      }
      context.restore();
    }
    this.drawTarget(context, toX, toY);
    // Waypoint personalizado (Shift+clique): X verde pulsante.
    const waypoint = this.scene.waypoint;
    if (waypoint) {
      const wx = Math.round(toX(waypoint.x));
      const wy = Math.round(toY(waypoint.y));
      const pulse = 1 + Math.sin(this.scene.time.now / 240) * 0.15;
      context.save();
      context.strokeStyle = '#5aff8a';
      context.lineWidth = 3;
      context.translate(wx, wy);
      context.scale(pulse, pulse);
      context.beginPath();
      context.moveTo(-7, -7); context.lineTo(7, 7);
      context.moveTo(7, -7); context.lineTo(-7, 7);
      context.stroke();
      context.restore();
    }
    // Borda queimada por cima de tudo (pintada uma vez no tamanho do canvas).
    if (!this.burnt || this.burnt.width !== width || this.burnt.height !== height) this.burnt = paintBurntEdge(width, height);
    context.drawImage(this.burnt, 0, 0);
    this.drawCompass(context, width - compassMargin, compassMargin + 4, width < 500 ? 52 : 68);
    if (!overview) this.drawScaleBar(context, width < 500 ? 22 : 38, height - (width < 500 ? 28 : 38), scale, width < 500);
    context.restore();

    this.lastMarkerCounts = {
      camp: 1,
      structures: markers.structures.length,
      chests: markers.chests.length,
      strongEnemies: markers.strongEnemies.length,
      invasion: invasionMarkers,
      player: markers.player ? 1 : 0
    };
  }

  /** Rosa dos ventos ornamentada (ícone Nano Banana + rótulo N nítido). */
  drawCompass(context, x, y, size = 64) {
    context.save();
    context.translate(x, y);
    const img = this.icons?.compass;
    if (img?.complete && img.naturalWidth) {
      context.fillStyle = 'rgba(20, 12, 6, 0.35)';
      context.beginPath();
      context.arc(2, 3, size * 0.5, 0, Math.PI * 2);
      context.fill();
      context.drawImage(img, Math.round(-size / 2), Math.round(-size / 2), size, size);
      context.font = `${size < 58 ? 8 : 10}px "Press Start 2P", monospace`;
      context.textAlign = 'center';
      context.lineWidth = 4;
      context.strokeStyle = 'rgba(24, 15, 10, 0.92)';
      context.strokeText('N', 0, -size * 0.5 - 3);
      context.fillStyle = '#ffe08a';
      context.fillText('N', 0, -size * 0.5 - 3);
      context.restore();
      return;
    }
    context.fillStyle = 'rgba(40, 24, 12, 0.25)';
    context.beginPath(); context.arc(2, 3, 34, 0, Math.PI * 2); context.fill();
    context.strokeStyle = '#4a3424';
    context.lineWidth = 1.5;
    context.fillStyle = 'rgba(244, 230, 198, 0.75)';
    context.beginPath(); context.arc(0, 0, 32, 0, Math.PI * 2); context.fill(); context.stroke();
    context.beginPath(); context.arc(0, 0, 27, 0, Math.PI * 2); context.stroke();
    for (let tick = 0; tick < 32; tick += 1) {
      const angle = (tick / 32) * Math.PI * 2;
      const inner = tick % 4 === 0 ? 22 : 25;
      context.beginPath();
      context.moveTo(Math.cos(angle) * inner, Math.sin(angle) * inner);
      context.lineTo(Math.cos(angle) * 27, Math.sin(angle) * 27);
      context.stroke();
    }
    const point = (angle, length, width, light, dark) => {
      context.save();
      context.rotate(angle);
      context.fillStyle = light;
      context.beginPath(); context.moveTo(0, -length); context.lineTo(width, 0); context.lineTo(0, 0); context.closePath(); context.fill();
      context.fillStyle = dark;
      context.beginPath(); context.moveTo(0, -length); context.lineTo(-width, 0); context.lineTo(0, 0); context.closePath(); context.fill();
      context.strokeStyle = '#2a1a10';
      context.lineWidth = 1;
      context.beginPath(); context.moveTo(0, -length); context.lineTo(width, 0); context.lineTo(0, 0); context.lineTo(-width, 0); context.closePath(); context.stroke();
      context.restore();
    };
    for (let k = 0; k < 4; k += 1) point(Math.PI / 4 + k * Math.PI / 2, 18, 4, '#cba36f', '#8a5a2a');
    for (let k = 0; k < 4; k += 1) point(k * Math.PI / 2, 29, 6, k === 0 ? '#e0453f' : '#f4e6c6', k === 0 ? '#891e2b' : '#ad7954');
    context.fillStyle = '#cba36f';
    context.strokeStyle = '#2a1a10';
    context.beginPath(); context.arc(0, 0, 3.5, 0, Math.PI * 2); context.fill(); context.stroke();
    context.font = '10px "Press Start 2P", monospace';
    context.textAlign = 'center';
    context.lineWidth = 4;
    context.strokeStyle = 'rgba(240, 226, 190, 0.95)';
    context.strokeText('N', 0, -36);
    context.fillStyle = '#891e2b';
    context.fillText('N', 0, -36);
    context.restore();
  }

  /** Escala gráfica a tinta (legível no desktop e no celular em pé). */
  drawScaleBar(context, x, y, scale, compact = false) {
    const steps = scale < 0.04 ? 200 : scale < 0.08 ? 100 : 50;
    const length = Math.max(44, Math.min(compact ? 72 : 120, Math.round(steps * 10 * scale)));
    const label = `${steps} passos`;
    const fontSize = compact ? 7 : 8;
    context.save();
    context.font = `${fontSize}px "Press Start 2P", monospace`;
    const textW = Math.ceil(context.measureText(label).width);
    const boxW = length + textW + 24;
    const boxH = compact ? 22 : 26;
    context.fillStyle = 'rgba(20, 15, 12, 0.86)';
    context.fillRect(x - 8, y - Math.round(boxH / 2), boxW, boxH);
    context.strokeStyle = '#c9a76b';
    context.lineWidth = 1.5;
    context.strokeRect(x - 7.5, y - Math.round(boxH / 2) + 0.5, boxW - 1, boxH - 1);
    context.fillStyle = '#e6c074';
    context.fillRect(x, y - 3, length, 6);
    context.fillStyle = '#2a1a10';
    for (let k = 1; k < 4; k += 2) context.fillRect(x + (length / 4) * k, y - 2, length / 4, 4);
    context.fillStyle = '#fff1ce';
    context.textAlign = 'left';
    context.textBaseline = 'middle';
    context.fillText(label, x + length + 8, y + 0.5);
    context.restore();
  }

  destroy() {
    this.index.removeEventListener('click', this.onIndex);
    this.closeButton.removeEventListener('click', this.handleClose);
    this.zoomBar?.removeEventListener('click', this.handleZoomClick);
    this.filtersBar?.removeEventListener('click', this.handleFilterClick);
    window.removeEventListener('resize', this.handleResize);
    this.canvas.removeEventListener('wheel', this.handleWheel);
    this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerUp);
    this.canvas.removeEventListener('touchstart', this.handleTouchStart);
    this.canvas.removeEventListener('touchmove', this.handleTouchMove);
    this.canvas.removeEventListener('touchend', this.handleTouchEnd);
    this.canvas.removeEventListener('touchcancel', this.handleTouchEnd);
    this.canvas.removeEventListener('click', this.handleCanvasClick);
    this.card?.remove();
  }
}
