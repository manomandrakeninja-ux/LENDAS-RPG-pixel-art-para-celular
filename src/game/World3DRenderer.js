import * as THREE from 'three';
import * as Meshes from './World3DMeshes.js';
import { OVERLAY_DEPTH } from './depths.js';
import { TILE, VILLAGES, WORLD_STRUCTURES } from '../data/worldRegions.js';

const RENDER_MODE_STORAGE_KEY = 'lendas-render-mode';
const GROUND_SIZE = 1536; // 32 × 32 tiles de 48 px cobrindo toda a visão 3D
const GROUND_HALF = GROUND_SIZE * 0.5;
const GROUND_RECENTER_DIST = 220;
const BASE_PITCH_RAD = (46 * Math.PI) / 180; // ~46° de inclinação top-down HD-2D
const BASE_CAM_DIST = 520;
const BILLBOARD_TILT_X = -0.22; // ~12.5° voltado para a câmera (estilo Octopath HD-2D)
const BILLBOARD_TILT_SIN = Math.sin(-BILLBOARD_TILT_X);
const PROP_CULL_RADIUS = 860;
const MONUMENT_CULL_RADIUS = 1080;

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** Resolve o modo inicial de renderização ('3d' padrão | '2d' clássico) respeitando URL e localStorage. */
export function resolveInitialRenderMode(search = null, store = null) {
  try {
    const query = search ?? (typeof window !== 'undefined' ? window.location?.search ?? '' : '');
    if (query) {
      const params = new URLSearchParams(query);
      const mode = (params.get('mode') ?? '').toLowerCase();
      const flag3d = (params.get('3d') ?? '').toLowerCase();
      if (mode === '2d' || flag3d === '0' || flag3d === 'false') return '2d';
      if (mode === '3d' || flag3d === '1' || flag3d === 'true') return '3d';
    }
  } catch { /* ignora query inválida */ }
  try {
    const ls = store ?? (typeof localStorage !== 'undefined' ? localStorage : null);
    const saved = ls?.getItem?.(RENDER_MODE_STORAGE_KEY);
    if (saved === '2d' || saved === '3d') return saved;
  } catch { /* sem storage */ }
  return '3d';
}

/**
 * Calcula a posição orbital 3D da câmera olhando para `(targetX, targetY, targetZ)`:
 * em yaw = 0° a câmera fica ao Sul (+Z) olhando para o Norte (-Z), mantendo 100% de
 * paridade com CameraRig.screenToWorldVec, WASD, joystick, bússola e minimapa em 360°.
 */
export function orbitCameraPosition(targetX, targetZ, yawRad = 0, distance = BASE_CAM_DIST, pitchRad = BASE_PITCH_RAD, out = { x: 0, y: 0, z: 0 }) {
  const horiz = Math.cos(pitchRad) * distance;
  const height = Math.sin(pitchRad) * distance;
  out.x = targetX + Math.sin(yawRad) * horiz;
  out.y = height;
  out.z = targetZ + Math.cos(yawRad) * horiz;
  return out;
}

function classifyTreeKind(frameName = '') {
  const name = String(frameName).toLowerCase();
  if (name.includes('snow')) return 'snow-pine';
  if (name.includes('autumn')) return 'autumn';
  if (name.includes('fruit')) return 'fruit';
  if (name.includes('oak')) return 'oak';
  if (name.includes('palm')) return 'palm';
  if (name.includes('willow')) return 'willow';
  if (name.includes('dead')) return 'dead';
  if (name.includes('charred')) return 'charred';
  if (name.includes('bush')) return 'bush';
  return 'pine';
}

/** Classifica props de bioma dos chunks de RegionWorld para malhas 3D volumétricas. */
export function classifyBiomeProp(frameName = '') {
  const name = String(frameName).toLowerCase();
  if (!name) return null;
  // Árvores dos 11 biomas
  if (name.includes('autumn-tree')) return { builder: 'tree', kind: 'autumn' };
  if (name.includes('snow-pine')) return { builder: 'tree', kind: 'snow-pine' };
  if (name.includes('palm')) return { builder: 'tree', kind: 'palm' };
  if (name.includes('willow')) return { builder: 'tree', kind: 'willow' };
  if (name.includes('dead-tree')) return { builder: 'tree', kind: 'dead' };
  if (name.includes('charred')) return { builder: 'tree', kind: 'charred' };
  if (name.includes('oak')) return { builder: 'tree', kind: 'oak' };
  if (name.includes('pine')) return { builder: 'tree', kind: 'pine' };
  if (name.includes('fruit')) return { builder: 'tree', kind: 'fruit' };
  // Arbustos e cactos
  if (name.includes('cactus')) return { builder: 'tree', kind: 'bush', scale: [0.46, 1.5, 0.46] };
  if (name.includes('bush')) return { builder: 'tree', kind: 'bush' };
  // Cristais, rochas, troncos e cogumelos gigantes
  if (name.includes('crystal') || name.includes('ice-shard') || name.includes('ice-spike') || name.includes('obsidian-shard') || name.includes('ash-spike')) {
    return { builder: 'rock', kind: 'crystal' };
  }
  if (name.includes('obsidian') || name.includes('lava-rock')) return { builder: 'rock', kind: 'coal' };
  if (name.includes('giant-mushroom') || name.includes('swamp-shroom')) return { builder: 'rock', kind: 'mushroom' };
  if (name.includes('log') || name.includes('stump')) return { builder: 'rock', kind: 'stump' };
  if (name.includes('rock') || name.includes('boulder') || name.includes('pillar')) return { builder: 'rock', kind: 'stone' };
  return null;
}

/** Calcula depthBias exato para anexos do herói (espada nas costas, escudo, mão) no plano inclinado HD-2D. */
export function heroAttachmentDepthBias(yPos, isFront, offset = 2.2) {
  return -yPos * BILLBOARD_TILT_SIN + (isFront ? offset : -offset);
}

function classifyRockKind(type = '') {
  const t = String(type).toLowerCase();
  if (t.includes('gold')) return 'gold';
  if (t.includes('coal')) return 'coal';
  if (t.includes('iron') || t.includes('ore')) return 'ore';
  if (t.includes('crystal')) return 'crystal';
  if (t.includes('chest')) return 'chest';
  if (t.includes('herb') || t.includes('moonherb')) return 'herbs';
  if (t.includes('mushroom')) return 'mushroom';
  if (t.includes('wood') || t.includes('tree')) return 'stump';
  return 'stone';
}

const VILLAGE_THEME_HOUSE = Object.freeze({
  vale: 'bakery-herbalist',
  antiga: 'tavern',
  outono: 'town-hall',
  brejo: 'harbor-house',
  gelo: 'nordic-lodge',
  canion: 'oasis-bazaar',
  areia: 'oasis-bazaar',
  cristal: 'arcane-spire',
  esmeralda: 'harbor-house',
  brasa: 'volcanic-bastion',
  brumas: 'harbor-house'
});

/** Fallback geométrico leve caso algum builder 3D opcional não exista. */
function makeFallbackBox(w, h, d, color = 0x8a6a4a) {
  const group = new THREE.Group();
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(w, h, d),
    new THREE.MeshLambertMaterial({ color })
  );
  mesh.position.y = h * 0.5;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
  return group;
}

/**
 * Renderizador 3D HD-2D em Three.js acoplado em tempo real à GameScene do Phaser 3:
 * - Câmera em perspectiva orbital 360° inclinada (~46°), mantendo todos os personagens,
 *   NPCs, monstros, chefes, espadas, escudos e placas sempre em pé em 3D.
 * - Prédios do acampamento, praça medieval, árvores volumétricas, rochas, 12 vilas e
 *   16 estruturas monumentais em malhas 3D reais com texturas pixel-art NearestFilter.
 * - Chão 3D dinâmico (1536×1536 NearestFilter) preservando todos os 11 biomas e a praça
 *   de paralelepípedos recebendo sombras direcionais 3D e luzes quentes noturnas.
 */
export class World3DRenderer {
  constructor(scene, options = {}) {
    this.scene = scene;
    this.mode = resolveInitialRenderMode();
    this.active = false;
    this.ready = false;
    this.disposed = false;

    this.renderer = null;
    this.canvas = null;
    this.threeScene = null;
    this.camera = null;
    this.textures3d = null;

    this.camTargetX = scene.player?.x ?? 1440;
    this.camTargetZ = scene.player?.y ?? 1080;
    this.lastPlayerX = this.camTargetX;
    this.lastPlayerZ = this.camTargetZ;
    this.camPosTmp = { x: 0, y: 0, z: 0 };

    // Chão 3D dinâmico em canvas offscreen NearestFilter.
    this.groundCanvas = null;
    this.groundCtx = null;
    this.groundTex = null;
    this.groundMesh = null;
    this.groundCx = NaN;
    this.groundCz = NaN;
    this.groundWasUnderground = null;
    this.groundUnderFrame = -1;

    // Luzes 3D.
    this.hemiLight = null;
    this.sunLight = null;
    this.pointLights = [];
    this.playerTorchLight = null;

    // Grupos 3D persistentes / cacheados.
    this.campMeshes = new Map();       // key -> { group, stage }
    this.plazaPropMeshes = [];         // props animados da praça
    this.treeMeshMap = new Map();      // sprite -> THREE.Group
    this.bushMeshMap = new Map();      // sprite -> THREE.Group
    this.biomePropMeshMap = new Map(); // RegionWorld chunk image -> THREE.Group
    this.resourceMeshMap = new Map();  // resource -> THREE.Group
    this.monumentMeshMap = new Map();  // id -> THREE.Group
    this.interactiveRoots = [];        // raízes para THREE.Raycaster

    // Pools de billboards HD-2D (personagens, NPCs, monstros, VFX) e placas de texto.
    this.phaserTexCache = new Map();   // phaserTexKey -> THREE.Texture
    this.billboardPool = [];
    this.billboardUsed = 0;
    this.shadowDiscPool = [];
    this.shadowDiscUsed = 0;
    this.shadowDiscGeom = null;
    this.shadowDiscMat = null;

    this.labelCache = new Map();       // Phaser.Text -> { sprite, tex, lastText, lastColor, lastUsedFrame }
    this.frameCount = 0;
    this.staticSyncTimer = 0;
    this.lastSyncX = NaN;
    this.lastSyncZ = NaN;

    this.raycaster = new THREE.Raycaster();
    this.ndc = new THREE.Vector2();
    this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this.rayHit = new THREE.Vector3();
    this.billboardLightTint = new THREE.Color(0xffffff);
    this.hasInitializedMode = false;

    this.bindEvents();
    this.initThree();
    this.setMode(options.mode ?? this.mode, { persist: false, announce: false, emit: false });
    this.hasInitializedMode = true;
  }

  initThree() {
    if (typeof document === 'undefined' || typeof window === 'undefined') return;
    const host = document.getElementById('game') ?? document.body;
    if (!host) return;

    let canvas = document.getElementById('game-3d');
    if (!canvas) {
      canvas = document.createElement('canvas');
      canvas.id = 'game-3d';
      host.prepend(canvas);
    }
    canvas.style.position = 'absolute';
    canvas.style.inset = '0';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.zIndex = '1';
    canvas.style.pointerEvents = 'none';
    canvas.style.imageRendering = 'pixelated';
    this.canvas = canvas;

    try {
      const isMobile = (this.scene.scale?.width ?? window.innerWidth) <= 640 || Boolean(this.scene.touch?.enabled);
      this.renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: false,
        alpha: false,
        powerPreference: 'high-performance',
        stencil: false
      });
      this.renderer.outputColorSpace = THREE.SRGBColorSpace;
      this.renderer.toneMapping = THREE.NoToneMapping;
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1 : 1.5));
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFShadowMap;
      this.renderer.setSize(this.scene.scale.width, this.scene.scale.height, false);
    } catch (error) {
      console.warn('[LENDAS 3D] WebGL indisponível, mantendo modo 2D clássico:', error);
      this.canvas.style.display = 'none';
      this.ready = false;
      return;
    }

    this.threeScene = new THREE.Scene();
    this.threeScene.background = new THREE.Color(0x5fa4d4);
    this.threeScene.fog = new THREE.Fog(0x98cfa8, 920, 2100);

    const aspect = (this.scene.scale.width || 960) / Math.max(1, this.scene.scale.height || 640);
    this.camera = new THREE.PerspectiveCamera(38, aspect, 24, 3400);

    // Carrega texturas pixel-art 3D (Nano Banana) via World3DMeshes.js.
    const buildTag = typeof __LENDAS_BUILD__ !== 'undefined' ? __LENDAS_BUILD__ : '';
    try {
      this.textures3d = Meshes.load3DTextures?.(THREE, buildTag) ?? {};
    } catch (error) {
      console.warn('[LENDAS 3D] Fallback de texturas 3D:', error);
      this.textures3d = {};
    }

    this.setupLights();
    this.setupGround();
    this.setupShadowDiscResources();
    this.buildCampAndPlaza();
    this.ready = true;
  }

  setupLights() {
    this.hemiLight = new THREE.HemisphereLight(0xe4f6ff, 0x4b703d, 0.92);
    this.threeScene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff4d6, 1.38);
    this.sunLight.castShadow = true;
    const isLightGfx = Boolean(this.scene.gfx?.simpleShadows);
    const mapSize = isLightGfx ? 512 : 1024;
    this.sunLight.shadow.mapSize.width = mapSize;
    this.sunLight.shadow.mapSize.height = mapSize;
    this.sunLight.shadow.camera.near = 60;
    this.sunLight.shadow.camera.far = 1800;
    const d = 620;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0008;
    this.sunLight.shadow.normalBias = 1.6;
    this.threeScene.add(this.sunLight);
    this.threeScene.add(this.sunLight.target);

    // Luzes pontuais quentes da vila (fogueira, lampiões, forja, portal) + tocha do herói.
    const camp = this.scene.camp;
    if (camp) {
      const specs = [
        { dx: 0, y: 26, dz: 16, color: 0xff9a3c, dist: 300, baseDay: 0.35, baseNight: 2.3, seed: 1.1 },
        { dx: -78, y: 66, dz: 120, color: 0xffbe5c, dist: 210, baseDay: 0.12, baseNight: 1.45, seed: 2.3 },
        { dx: 78, y: 66, dz: 120, color: 0xffbe5c, dist: 210, baseDay: 0.12, baseNight: 1.45, seed: 3.7 },
        { dx: -78, y: 66, dz: -82, color: 0xffbe5c, dist: 210, baseDay: 0.12, baseNight: 1.4, seed: 4.9 },
        { dx: 78, y: 66, dz: -82, color: 0xffbe5c, dist: 210, baseDay: 0.12, baseNight: 1.4, seed: 6.1 },
        { dx: -268, y: 44, dz: 56, color: 0xffdb6e, dist: 240, baseDay: 0.45, baseNight: 1.85, seed: 8.8 }
      ];
      for (const s of specs) {
        const light = new THREE.PointLight(s.color, s.baseDay, s.dist, 1.6);
        light.position.set(camp.x + s.dx, s.y, camp.y + s.dz);
        this.threeScene.add(light);
        this.pointLights.push({ light, ...s });
      }
    }

    this.playerTorchLight = new THREE.PointLight(0xffcb78, 0, 260, 1.5);
    this.threeScene.add(this.playerTorchLight);
  }

  setupGround() {
    this.groundCanvas = document.createElement('canvas');
    this.groundCanvas.width = GROUND_SIZE;
    this.groundCanvas.height = GROUND_SIZE;
    this.groundCtx = this.groundCanvas.getContext('2d');
    this.groundCtx.imageSmoothingEnabled = false;

    this.groundTex = new THREE.CanvasTexture(this.groundCanvas);
    this.groundTex.magFilter = THREE.NearestFilter;
    this.groundTex.minFilter = THREE.NearestFilter;
    this.groundTex.generateMipmaps = false;
    this.groundTex.colorSpace = THREE.SRGBColorSpace;

    const geom = new THREE.PlaneGeometry(GROUND_SIZE, GROUND_SIZE);
    geom.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshLambertMaterial({ map: this.groundTex });
    this.groundMesh = new THREE.Mesh(geom, mat);
    this.groundMesh.receiveShadow = true;
    this.groundMesh.position.set(this.camTargetX, 0, this.camTargetZ);
    this.threeScene.add(this.groundMesh);
  }

  setupShadowDiscResources() {
    this.shadowDiscGeom = new THREE.CircleGeometry(1, 14);
    this.shadowDiscGeom.rotateX(-Math.PI / 2);
    this.shadowDiscMat = new THREE.MeshBasicMaterial({
      color: 0x151226,
      transparent: true,
      opacity: 0.42,
      depthWrite: false
    });
  }

  /** Desenha um TilemapLayer do Phaser no canvas 3D do chão sem suavização. */
  blitTilemapLayer(ctx, layer, originX, originY) {
    if (!layer || !layer.visible || !layer.layer?.data) return;
    const data = layer.layer.data;
    const tilesets = layer.tileset ?? [];
    const offsetX = layer.x ?? 0;
    const offsetY = layer.y ?? 0;
    const col0 = Math.max(0, Math.floor((originX - offsetX) / TILE) - 1);
    const row0 = Math.max(0, Math.floor((originY - offsetY) / TILE) - 1);
    const col1 = Math.min((layer.layer.width || 0) - 1, Math.ceil((originX + GROUND_SIZE - offsetX) / TILE) + 1);
    const row1 = Math.min((layer.layer.height || 0) - 1, Math.ceil((originY + GROUND_SIZE - offsetY) / TILE) + 1);

    for (let row = row0; row <= row1; row += 1) {
      const rowData = data[row];
      if (!rowData) continue;
      const dy = Math.round(row * TILE + offsetY - originY);
      for (let col = col0; col <= col1; col += 1) {
        const tile = rowData[col];
        if (!tile || tile.index < 0) continue;
        // Localiza o tileset correspondente ao GID do tile.
        let ts = null;
        for (let k = tilesets.length - 1; k >= 0; k -= 1) {
          if (tile.index >= tilesets[k].firstgid) { ts = tilesets[k]; break; }
        }
        if (!ts) continue;
        const img = ts.image?.getSourceImage?.();
        if (!img) continue;
        const localIdx = tile.index - ts.firstgid;
        const cols = ts.columns || Math.max(1, Math.floor((img.width - ts.tileMargin * 2 + ts.tileSpacing) / (ts.tileWidth + ts.tileSpacing)));
        const sx = ts.tileMargin + (localIdx % cols) * (ts.tileWidth + ts.tileSpacing);
        const sy = ts.tileMargin + Math.floor(localIdx / cols) * (ts.tileHeight + ts.tileSpacing);
        const dx = Math.round(col * TILE + offsetX - originX);
        ctx.drawImage(img, sx, sy, ts.tileWidth, ts.tileHeight, dx, dy, TILE, TILE);
      }
    }
  }

  /** Recompõe o chão 3D ao redor de (cx, cz) com os 11 biomas, caminhos e praça da vila. */
  redrawGround(cx, cz) {
    const rw = this.scene.regionWorld;
    const ctx = this.groundCtx;
    if (!ctx) return;
    const snapX = Math.round(cx / TILE) * TILE;
    const snapZ = Math.round(cz / TILE) * TILE;
    this.groundCx = snapX;
    this.groundCz = snapZ;
    this.groundWasUnderground = Boolean(rw?.underground);
    this.groundUnderFrame = rw?.animFrame ?? 0;

    const originX = snapX - GROUND_HALF;
    const originY = snapZ - GROUND_HALF;
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = rw?.underground ? '#1b1822' : '#3a7d44';
    ctx.fillRect(0, 0, GROUND_SIZE, GROUND_SIZE);

    if (rw) {
      this.blitTilemapLayer(ctx, rw.underLayer, originX, originY);
      this.blitTilemapLayer(ctx, rw.groundLayer, originX, originY);
      this.blitTilemapLayer(ctx, rw.overlayLayer2, originX, originY);
      this.blitTilemapLayer(ctx, rw.overlayLayer, originX, originY);
      this.blitTilemapLayer(ctx, rw.pathLayer, originX, originY);
    }

    // Praça de paralelepípedos e avenidas da vila (village-plaza-ground-v3).
    const plaza = this.scene.shadows?.village?.plaza;
    if (plaza?.active && plaza.visible && !rw?.underground) {
      const img = plaza.texture?.getSourceImage?.();
      if (img) {
        const px = Math.round(plaza.x - img.width * plaza.originX - originX);
        const py = Math.round(plaza.y - img.height * plaza.originY - originY);
        if (px + img.width > 0 && px < GROUND_SIZE && py + img.height > 0 && py < GROUND_SIZE) {
          ctx.drawImage(img, px, py);
        }
      }
    }

    // Bases de pedra de estruturas monumentais e vilas dos biomas.
    for (const child of this.scene.children?.list ?? []) {
      if (!child?.active || !child.visible) continue;
      if (child.depth > -998.0 || child.depth < -998.65 || child === plaza) continue;
      if (child.type !== 'Image') continue;
      const img = child.texture?.getSourceImage?.();
      if (!img) continue;
      const w = child.displayWidth || img.width;
      const h = child.displayHeight || img.height;
      const px = Math.round(child.x - w * child.originX - originX);
      const py = Math.round(child.y - h * child.originY - originY);
      if (px + w > 0 && px < GROUND_SIZE && py + h > 0 && py < GROUND_SIZE) {
        ctx.drawImage(img, px, py, w, h);
      }
    }

    this.groundMesh.position.set(snapX, 0, snapZ);
    this.groundTex.needsUpdate = true;
  }

  /** Instancia os prédios 3D do acampamento e adereços arquitetônicos da praça da vila. */
  buildCampAndPlaza() {
    const camp = this.scene.camp;
    if (!camp) return;
    const tex = this.textures3d;

    const placeInteractive = (group, x, z, meta = {}) => {
      if (!group) return null;
      group.position.set(x, 0, z);
      group.userData = { ...(group.userData ?? {}), ...meta };
      this.threeScene.add(group);
      if (meta.campBuildingKey || meta.plazaNpcId) this.interactiveRoots.push(group);
      return group;
    };

    // Fogueira central
    const fire = Meshes.buildCampfire3D?.(THREE, tex) ?? makeFallbackBox(36, 18, 36, 0xd86b2a);
    placeInteractive(fire, camp.x, camp.y + 16, { campBuildingKey: 'campfire', anim: 'campfire' });
    this.campMeshes.set('campfire', { group: fire, stage: camp.levels.campfire ?? 1 });
    this.plazaPropMeshes.push(fire);

    // Prédios principais (house, forge, market, farm)
    for (const key of ['house', 'forge', 'market', 'farm']) {
      const b = camp.buildings?.[key];
      if (!b?.sprite) continue;
      const stage = camp.levels?.[key] >= 8 ? 8 : camp.levels?.[key] >= 4 ? 4 : 1;
      const mesh = Meshes.buildCampBuilding3D?.(THREE, key, stage, tex) ?? makeFallbackBox(96, 84, 84);
      placeInteractive(mesh, b.sprite.x, b.sprite.y, { campBuildingKey: key });
      this.campMeshes.set(key, { group: mesh, stage });
    }

    // Prédios auxiliares físicos (sawmill, mine)
    for (const key of ['sawmill', 'mine']) {
      const aux = camp.auxiliaryBuildings?.[key];
      if (!aux?.sprite) continue;
      const stage = aux.stage ?? 1;
      const mesh = Meshes.buildCampBuilding3D?.(THREE, key, stage, tex) ?? makeFallbackBox(96, 78, 80);
      placeInteractive(mesh, aux.sprite.x, aux.sprite.y, { campBuildingKey: key });
      this.campMeshes.set(key, { group: mesh, stage });
    }

    // 4 lampiões simétricos da praça (2 sul de Camp.js + 2 norte de villageAtmosphere.js)
    const lanternCoords = [[-78, 120], [78, 120], [-78, -82], [78, -82]];
    for (const [dx, dz] of lanternCoords) {
      const lamp = Meshes.buildLantern3D?.(THREE, tex) ?? makeFallbackBox(10, 68, 10, 0x3b3532);
      placeInteractive(lamp, camp.x + dx, camp.y + dz, { anim: 'lantern' });
      this.plazaPropMeshes.push(lamp);
    }

    // Adereços curados da praça (mesmas coordenadas de villageAtmosphere.js, poço recuado atrás da Boticária Lívia)
    const plazaProps = [
      ['well', 124, -148, {}],
      ['stall-blue', 148, 52, { campBuildingKey: 'merchantStall' }],
      ['portal', -268, 56, { plazaNpcId: 'marcoRunico', anim: 'portal' }],
      ['board', -112, 116, {}],
      ['barrels', -134, -8, {}],
      ['barrels', 214, 48, {}],
      ['pine-festive', 284, 74, {}],
      ['bunting', -106, -98, {}],
      ['bunting', 106, -98, {}],
      ['flowerbed', -78, -42, {}],
      ['flowerbed', 78, -42, {}],
      ['flowerbed', -78, 72, {}],
      ['flowerbed', 78, 72, {}]
    ];
    for (const [kind, dx, dz, meta] of plazaProps) {
      const prop = Meshes.buildVillageProp3D?.(THREE, kind, tex);
      if (!prop) continue;
      placeInteractive(prop, camp.x + dx, camp.y + dz, meta);
      this.plazaPropMeshes.push(prop);
    }
  }

  /** Atualiza estágios de prédios, muralhas/torres, árvores, rochas e monumentos próximos. */
  syncNearbyStaticMeshes(px, pz) {
    const camp = this.scene.camp;
    const rw = this.scene.regionWorld;
    const underground = Boolean(rw?.underground);
    const tex = this.textures3d;

    // 1. Prédios do acampamento (atualiza quando sobem para estágio 4 ou 8 e oculta em cavernas).
    for (const [key, entry] of this.campMeshes) {
      entry.group.visible = !underground;
      if (underground) continue;
      if (['house', 'forge', 'market', 'farm'].includes(key)) {
        const lvl = camp?.levels?.[key] ?? 1;
        const stage = lvl >= 8 ? 8 : lvl >= 4 ? 4 : 1;
        if (stage !== entry.stage) {
          const b = camp.buildings?.[key];
          this.threeScene.remove(entry.group);
          const idx = this.interactiveRoots.indexOf(entry.group);
          if (idx >= 0) this.interactiveRoots.splice(idx, 1);
          const rebuilt = Meshes.buildCampBuilding3D?.(THREE, key, stage, tex) ?? makeFallbackBox(96, 84, 84);
          rebuilt.position.set(b.sprite.x, 0, b.sprite.y);
          rebuilt.userData = { ...(rebuilt.userData ?? {}), campBuildingKey: key };
          this.threeScene.add(rebuilt);
          this.interactiveRoots.push(rebuilt);
          this.campMeshes.set(key, { group: rebuilt, stage });
        }
      }
    }
    for (const p of this.plazaPropMeshes) {
      if (p) p.visible = !underground;
    }

    // 2. Árvores da floresta do Vale próximas (instanciadas sob demanda e culled fora do raio).
    const trees = this.scene.world?.treeSprites ?? [];
    for (let i = 0; i < trees.length; i += 1) {
      const sprite = trees[i];
      const existing = this.treeMeshMap.get(sprite);
      const near = !underground && sprite?.active && Math.hypot(sprite.x - px, sprite.y - pz) <= PROP_CULL_RADIUS;
      if (!near) {
        if (existing) existing.visible = false;
        continue;
      }
      if (existing) {
        existing.visible = true;
      } else {
        const kind = classifyTreeKind(sprite.frame?.name);
        const mesh = Meshes.buildTree3D?.(THREE, kind, tex) ?? makeFallbackBox(28, 72, 28, 0x338a46);
        mesh.position.set(sprite.x, 0, sprite.y);
        mesh.rotation.y = ((sprite.x * 13 + sprite.y * 7) % 360) * (Math.PI / 180);
        this.threeScene.add(mesh);
        this.treeMeshMap.set(sprite, mesh);
      }
    }

    // 3. Arbustos próximos
    const bushes = this.scene.world?.bushSprites ?? [];
    for (let i = 0; i < bushes.length; i += 1) {
      const sprite = bushes[i];
      const existing = this.bushMeshMap.get(sprite);
      const near = !underground && sprite?.active && Math.hypot(sprite.x - px, sprite.y - pz) <= PROP_CULL_RADIUS * 0.85;
      if (!near) {
        if (existing) existing.visible = false;
        continue;
      }
      if (existing) {
        existing.visible = true;
      } else {
        const mesh = Meshes.buildTree3D?.(THREE, 'bush', tex) ?? makeFallbackBox(22, 18, 22, 0x3d9948);
        mesh.position.set(sprite.x, 0, sprite.y);
        this.threeScene.add(mesh);
        this.bushMeshMap.set(sprite, mesh);
      }
    }

    // 3b. Árvores, arbustos, cristais e rochas 3D dos chunks ativos de RegionWorld (todos os 11 biomas!).
    const activeBiomeImgs = new Set();
    if (!underground && rw?.chunks) {
      for (const chunk of rw.chunks.values()) {
        if (!chunk?.active || !chunk.objects?.length) continue;
        for (let i = 0; i < chunk.objects.length; i += 1) {
          const img = chunk.objects[i];
          if (!img?.active || !img.visible || img.skipBillboard || img.depth <= -900) continue;
          if (Math.hypot(img.x - px, img.y - pz) > PROP_CULL_RADIUS) continue;
          const spec = classifyBiomeProp(img.frame?.name);
          if (!spec) continue;
          activeBiomeImgs.add(img);
          let mesh = this.biomePropMeshMap.get(img);
          if (!mesh) {
            mesh = spec.builder === 'tree'
              ? (Meshes.buildTree3D?.(THREE, spec.kind, tex) ?? makeFallbackBox(28, 72, 28, 0x338a46))
              : (Meshes.buildRock3D?.(THREE, spec.kind, tex) ?? makeFallbackBox(20, 18, 20, 0x82888e));
            mesh.position.set(img.x, 0, img.y);
            mesh.rotation.y = ((img.x * 13 + img.y * 7) % 360) * (Math.PI / 180);
            const baseScale = img.scaleX || 1;
            if (spec.scale) {
              mesh.scale.set(spec.scale[0] * baseScale, spec.scale[1] * baseScale, spec.scale[2] * baseScale);
            } else if (baseScale !== 1) {
              mesh.scale.setScalar(baseScale);
            }
            this.threeScene.add(mesh);
            this.biomePropMeshMap.set(img, mesh);
          }
          mesh.visible = true;
        }
      }
    }
    for (const [img, mesh] of this.biomePropMeshMap) {
      if (!activeBiomeImgs.has(img)) {
        if (!img?.active) {
          this.threeScene.remove(mesh);
          this.biomePropMeshMap.delete(img);
        } else {
          mesh.visible = false;
        }
      }
    }

    // 4. Recursos naturais e estruturas coletáveis próximos (pedras, minérios, ervas, baús).
    const activeRes = new Set();
    const syncRes = (res) => {
      if (!res?.node?.active) return;
      if (res.nightOnly && !this.scene.world?.isNight) return;
      if (Math.hypot(res.x - px, res.y - pz) > PROP_CULL_RADIUS * 0.85) return;
      activeRes.add(res);
      let mesh = this.resourceMeshMap.get(res);
      if (!mesh) {
        const kind = classifyRockKind(res.type);
        mesh = Meshes.buildRock3D?.(THREE, kind, tex) ?? makeFallbackBox(20, 18, 20, 0x82888e);
        mesh.position.set(res.x, 0, res.y);
        this.threeScene.add(mesh);
        this.resourceMeshMap.set(res, mesh);
      }
      mesh.visible = true;
    };
    this.scene.world?.forEachResource?.(syncRes);
    for (const st of this.scene.harvestStructures?.entries ?? []) {
      if (st?.available && st.node?.active) syncRes(st);
    }
    for (const [res, mesh] of this.resourceMeshMap) {
      if (!activeRes.has(res)) {
        if (!res?.node?.active) {
          this.threeScene.remove(mesh);
          this.resourceMeshMap.delete(res);
        } else {
          mesh.visible = false;
        }
      }
    }

    // 5. 16 Estruturas Monumentais (WORLD_STRUCTURES) + 12 Vilas de Bioma (VILLAGES) próximas.
    if (!underground) {
      for (const s of WORLD_STRUCTURES ?? []) {
        const id = `struct:${s.id}`;
        const existing = this.monumentMeshMap.get(id);
        const near = Math.hypot(s.x - px, s.y - pz) <= MONUMENT_CULL_RADIUS;
        if (!near) {
          if (existing) existing.visible = false;
          continue;
        }
        if (existing) {
          existing.visible = true;
        } else {
          const mesh = Meshes.buildMonument3D?.(THREE, s.spriteKey, tex) ?? makeFallbackBox(140, 130, 140, 0x8a8a92);
          mesh.position.set(s.x, 0, s.y);
          this.threeScene.add(mesh);
          this.monumentMeshMap.set(id, mesh);
        }
      }
      for (const v of VILLAGES ?? []) {
        const nearVillage = Math.hypot(v.x - px, v.y - pz) <= MONUMENT_CULL_RADIUS;
        const houseKey = VILLAGE_THEME_HOUSE[v.theme ?? v.region] ?? 'bakery-herbalist';
        (v.houses ?? []).forEach(([dx, dy], idx) => {
          const id = `vil:${v.id}:${idx}`;
          const existing = this.monumentMeshMap.get(id);
          if (!nearVillage) {
            if (existing) existing.visible = false;
            return;
          }
          if (existing) {
            existing.visible = true;
          } else {
            const mesh = Meshes.buildMonument3D?.(THREE, houseKey, tex) ?? makeFallbackBox(90, 76, 80, 0x9b7252);
            mesh.position.set(v.x + dx, 0, v.y + dy);
            mesh.scale.setScalar(0.72);
            this.threeScene.add(mesh);
            this.monumentMeshMap.set(id, mesh);
          }
        });
      }
    } else {
      for (const mesh of this.monumentMeshMap.values()) mesh.visible = false;
    }
  }

  /** Obtém ou cria uma THREE.Texture NearestFilter compartilhada para uma textura do Phaser. */
  getPhaserTexture(phaserTex) {
    if (!phaserTex?.key) return null;
    const key = phaserTex.key;
    let tex = this.phaserTexCache.get(key);
    if (tex) return tex;
    const img = phaserTex.getSourceImage?.();
    if (!img) return null;
    if ('complete' in img && !img.complete) return null;
    if ((img.naturalWidth ?? img.width ?? 0) <= 0 || (img.naturalHeight ?? img.height ?? 0) <= 0) return null;
    tex = new THREE.Texture(img);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    this.phaserTexCache.set(key, tex);
    return tex;
  }

  /** Aloca ou reutiliza um billboard 3D em pé (base em Y = 0) para um sprite do Phaser. */
  placeBillboard(phaserSprite, wx, wy, wz, yaw, {
    scaleMul = 1,
    tiltZ = 0,
    depthBias = 0,
    additive = false,
    alpha = null,
    heightScale = 1,
    centerOrigin = false
  } = {}) {
    if (!phaserSprite?.active || !phaserSprite.visible || !phaserSprite.frame) return null;
    const tex = this.getPhaserTexture(phaserSprite.texture);
    if (!tex) return null;

    let entry = this.billboardPool[this.billboardUsed];
    if (!entry) {
      const geom = new THREE.PlaneGeometry(1, 1);
      geom.translate(0, 0.5, 0); // Base exatamente em Y = 0
      const mat = new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        alphaTest: 0.25,
        side: THREE.DoubleSide
      });
      const mesh = new THREE.Mesh(geom, mat);
      mesh.rotation.order = 'YXZ';
      this.threeScene.add(mesh);
      entry = { mesh, geom, mat, lastKey: '', lastFrame: '', lastFlipX: false, lastCentered: false };
      this.billboardPool.push(entry);
    }
    this.billboardUsed += 1;

    const { mesh, geom, mat } = entry;
    const frame = phaserSprite.frame;
    if ((frame.cutWidth ?? 0) <= 0 || (frame.cutHeight ?? 0) <= 0) {
      mesh.visible = false;
      return null;
    }
    const img = phaserSprite.texture.getSourceImage();
    const imgW = img?.width || frame.width || 1;
    const imgH = img?.height || frame.height || 1;
    const flipX = Boolean(phaserSprite.flipX);

    if (entry.lastKey !== phaserSprite.texture.key) {
      mat.map = tex;
      mat.needsUpdate = true;
      entry.lastKey = phaserSprite.texture.key;
    }
    const frameId = `${phaserSprite.texture.key}|${imgW}x${imgH}|${frame.name}|${frame.cutX}|${frame.cutY}|${frame.cutWidth}|${frame.cutHeight}`;
    if (entry.lastFrame !== frameId || entry.lastFlipX !== flipX) {
      const u0 = frame.cutX / imgW;
      const u1 = (frame.cutX + frame.cutWidth) / imgW;
      const vTop = 1 - frame.cutY / imgH;
      const vBot = 1 - (frame.cutY + frame.cutHeight) / imgH;
      const left = flipX ? u1 : u0;
      const right = flipX ? u0 : u1;
      const uv = geom.attributes.uv.array;
      // Ordem dos vértices do PlaneGeometry: TL, TR, BL, BR
      uv[0] = left;  uv[1] = vTop;
      uv[2] = right; uv[3] = vTop;
      uv[4] = left;  uv[5] = vBot;
      uv[6] = right; uv[7] = vBot;
      geom.attributes.uv.needsUpdate = true;
      entry.lastFrame = frameId;
      entry.lastFlipX = flipX;
    }

    if (entry.lastCentered !== centerOrigin) {
      geom.translate(0, centerOrigin ? -0.5 : 0.5, 0);
      entry.lastCentered = centerOrigin;
    }

    const w = Math.max(2, (frame.cutWidth || frame.width || 32) * Math.abs(phaserSprite.scaleX || 1) * scaleMul);
    const h = Math.max(2, (frame.cutHeight || frame.height || 32) * Math.abs(phaserSprite.scaleY || 1) * scaleMul * heightScale);

    // Aplica tint do Phaser (flash de dano / enrage / cor de VFX) + luz ambiente noturna suave.
    const tint = phaserSprite.tintTopLeft;
    if (tint !== undefined && tint !== 0xffffff) {
      mat.color.setHex(tint);
    } else if (additive) {
      mat.color.setHex(0xffffff);
    } else {
      mat.color.copy(this.billboardLightTint);
    }
    mat.opacity = alpha ?? (phaserSprite.alpha ?? 1);
    const blending = additive ? THREE.AdditiveBlending : THREE.NormalBlending;
    if (mat.blending !== blending) {
      mat.blending = blending;
      mat.alphaTest = additive ? 0.02 : 0.25;
      mat.depthWrite = !additive;
      mat.needsUpdate = true;
    }

    // Offset sutil em direção à câmera para camadas (espada, escudo, capa) sem Z-fighting.
    const fx = depthBias ? Math.sin(yaw) * depthBias : 0;
    const fz = depthBias ? Math.cos(yaw) * depthBias : 0;
    mesh.position.set(wx + fx, wy, wz + fz);
    mesh.scale.set(w, h, 1);
    mesh.rotation.set(BILLBOARD_TILT_X, yaw, tiltZ);
    mesh.visible = true;
    return mesh;
  }

  placeShadowDisc(wx, wz, radius = 16, opacity = 0.42) {
    let disc = this.shadowDiscPool[this.shadowDiscUsed];
    if (!disc) {
      disc = new THREE.Mesh(this.shadowDiscGeom, this.shadowDiscMat);
      this.threeScene.add(disc);
      this.shadowDiscPool.push(disc);
    }
    this.shadowDiscUsed += 1;
    disc.position.set(wx, 0.45, wz);
    disc.scale.set(radius, 1, radius * 0.72);
    disc.visible = opacity > 0.05;
  }

  /** Projeta rótulos de texto do Phaser (nameplates, "!", números de dano) como Sprites 3D nítidos. */
  placeLabel(phaserText, wx, wy, wz, scaleFactor = 0.55) {
    if (!phaserText?.active || !phaserText.visible || !phaserText.text || !phaserText.canvas) return;
    if (phaserText.canvas.width <= 0 || phaserText.canvas.height <= 0) return;
    if ((phaserText.alpha ?? 1) < 0.08) return;
    let rec = this.labelCache.get(phaserText);
    if (!rec) {
      const tex = new THREE.CanvasTexture(phaserText.canvas);
      tex.magFilter = THREE.NearestFilter;
      tex.minFilter = THREE.NearestFilter;
      tex.generateMipmaps = false;
      tex.colorSpace = THREE.SRGBColorSpace;
      const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
      const sprite = new THREE.Sprite(mat);
      sprite.renderOrder = 20;
      this.threeScene.add(sprite);
      rec = { sprite, tex, mat, lastText: '', lastColor: '', lastFrame: 0 };
      this.labelCache.set(phaserText, rec);
    }
    const curColor = String(phaserText.style?.color ?? '');
    if (rec.lastText !== phaserText.text || rec.lastColor !== curColor) {
      rec.tex.needsUpdate = true;
      rec.lastText = phaserText.text;
      rec.lastColor = curColor;
    }
    const res = phaserText.style?.resolution || 2;
    const w = (phaserText.canvas.width / res) * (phaserText.baseScale ?? 0.55) * scaleFactor * 2.2;
    const h = (phaserText.canvas.height / res) * (phaserText.baseScale ?? 0.55) * scaleFactor * 2.2;
    rec.sprite.position.set(wx, wy, wz);
    rec.sprite.scale.set(w, h, 1);
    rec.mat.opacity = phaserText.alpha ?? 1;
    rec.sprite.visible = true;
    rec.lastFrame = this.frameCount;
  }

  /** Sincroniza todos os personagens, NPCs, monstros, chefes, dragão, VFX e placas no espaço 3D. */
  syncDynamicEntities(yaw, px, pz) {
    const scene = this.scene;
    this.billboardUsed = 0;
    this.shadowDiscUsed = 0;
    const rightX = Math.cos(yaw);
    const rightZ = -Math.sin(yaw);

    // 1. Herói + Espada + Escudo + Montaria
    const player = scene.player;
    if (player?.active && player.visible && player.sprite) {
      const tilt = -(player.__animTiltRad ?? 0);
      this.placeShadowDisc(player.x, player.y, 17);
      // Montaria (se montado)
      const comp = scene.companions;
      if (comp?.mountSprite?.active && comp.mountSprite.visible) {
        this.placeBillboard(comp.mountSprite, player.x, 0, player.y, yaw, { depthBias: -2.4 });
      }
      // Ordem exata das camadas do Container do herói no plano inclinado HD-2D
      const bodyIdx = player.list?.indexOf?.(player.sprite) ?? -1;
      const partIsFront = (part, fallbackFront) => {
        const idx = player.list?.indexOf?.(part) ?? -1;
        return bodyIdx >= 0 && idx >= 0 ? idx > bodyIdx : fallbackFront;
      };
      // Arma nas costas (bainha)
      const anim = player.animator;
      if (anim?.back?.active && anim.back.visible) {
        const ox = anim.back.x ?? 0;
        const oy = -(anim.back.y ?? 0);
        const yBack = Math.max(4, oy + 20);
        this.placeBillboard(anim.back, player.x + rightX * ox, yBack, player.y + rightZ * ox, yaw, {
          tiltZ: -(anim.back.rotation ?? 0),
          depthBias: heroAttachmentDepthBias(yBack, partIsFront(anim.back, player.direction === 'up'), 2.2),
          centerOrigin: true
        });
      }
      // Corpo do herói
      this.placeBillboard(player.sprite, player.x, 0, player.y, yaw, { tiltZ: tilt });
      // Escudo na mão esquerda
      if (anim?.shield?.active && anim.shield.visible) {
        const ox = anim.shield.x ?? 0;
        const oy = -(anim.shield.y ?? 0);
        const yShield = Math.max(6, oy + 20);
        this.placeBillboard(anim.shield, player.x + rightX * ox, yShield, player.y + rightZ * ox, yaw, {
          tiltZ: -(anim.shield.rotation ?? 0),
          depthBias: heroAttachmentDepthBias(yShield, partIsFront(anim.shield, player.direction !== 'up'), 2.2),
          centerOrigin: true
        });
      }
      // Arma / ferramenta na mão direita
      if (anim?.hand?.active && anim.hand.visible) {
        const ox = anim.hand.x ?? 0;
        const oy = -(anim.hand.y ?? 0);
        const yHand = Math.max(6, oy + 20);
        this.placeBillboard(anim.hand, player.x + rightX * ox, yHand, player.y + rightZ * ox, yaw, {
          tiltZ: -(anim.hand.rotation ?? 0),
          depthBias: heroAttachmentDepthBias(yHand, partIsFront(anim.hand, player.direction !== 'up'), 2.4),
          centerOrigin: true
        });
      }
      // Frente da montaria
      if (comp?.mountFront?.active && comp.mountFront.visible) {
        this.placeBillboard(comp.mountFront, player.x, 0, player.y, yaw, { depthBias: 2.4 });
      }
      // Mascote
      if (comp?.petSprite?.active && comp.petSprite.visible) {
        this.placeShadowDisc(comp.petSprite.x, comp.petSprite.y, 10);
        this.placeBillboard(comp.petSprite, comp.petSprite.x, 2, comp.petSprite.y, yaw);
      }
      if (scene.achievements?.titleText?.visible) {
        this.placeLabel(scene.achievements.titleText, player.x, 66, player.y, 0.5);
      }
    }

    // 2. NPCs vivos da Praça (Boticária Lívia, Lina Mercadora, Marco Rúnico)
    for (const npc of scene.camp?.plazaNpcs ?? []) {
      if (npc.sprite?.type === 'Sprite' && npc.sprite.visible) {
        this.placeShadowDisc(npc.x, npc.y, 14);
        this.placeBillboard(npc.sprite, npc.x, 0, npc.y, yaw);
      }
      if (npc.label?.visible) this.placeLabel(npc.label, npc.x, npc.sprite?.type === 'Sprite' ? 62 : 76, npc.y, 0.58);
      if (npc.marker?.visible) {
        const bob = Math.abs(Math.sin(this.frameCount * 0.08)) * 5;
        this.placeLabel(npc.marker, npc.x, (npc.sprite?.type === 'Sprite' ? 76 : 90) + bob, npc.y, 0.72);
      }
    }

    // 3. Rótulos dos prédios do acampamento (fogueira, casa, forja, mercado, fazenda)
    for (const key of Object.keys(scene.camp?.buildings ?? {})) {
      const b = scene.camp.buildings[key];
      if (!b?.label?.visible || !b.sprite) continue;
      if ((b.label.alpha ?? 1) < 0.08) continue;
      const yTop = key === 'campfire' ? 42 : 96;
      this.placeLabel(b.label, b.sprite.x, yTop, b.sprite.y, 0.6);
    }
    if (scene.camp?.campBanner?.visible && !scene.regionWorld?.underground) {
      const b = scene.camp.campBanner;
      if (Math.hypot(b.x - px, b.y - pz) < 620) this.placeLabel(b, b.x, 12, b.y, 0.55);
    }

    // 4. NPCs e Locais de Missão da Campanha (Vigia, Curandeira, Ferreiro, etc.)
    for (const npc of scene.campaign?.npcs?.values?.() ?? []) {
      const s = npc.sprite;
      if (!s?.active || !s.visible) continue;
      if (Math.hypot(s.x - px, s.y - pz) > PROP_CULL_RADIUS) continue;
      this.placeShadowDisc(s.x, s.y, 14);
      this.placeBillboard(s, s.x, 0, s.y, yaw);
      if (npc.label?.visible) this.placeLabel(npc.label, s.x, 62, s.y, 0.58);
      if (npc.marker?.visible) {
        const bob = Math.abs(Math.sin(this.frameCount * 0.08)) * 5;
        this.placeLabel(npc.marker, s.x, 76 + bob, s.y, 0.72);
      }
    }
    for (const site of scene.campaign?.sites?.values?.() ?? []) {
      const ax = site.sprite?.x ?? site.def?.x;
      const ay = site.sprite?.y ?? site.def?.y;
      if (!Number.isFinite(ax) || Math.hypot(ax - px, ay - pz) > PROP_CULL_RADIUS) continue;
      if (site.sprite?.active && site.sprite.visible) {
        this.placeShadowDisc(ax, ay, 14);
        this.placeBillboard(site.sprite, ax, 0, ay, yaw);
      }
      if (site.label?.visible) this.placeLabel(site.label, ax, 52, ay, 0.56);
      if (site.marker?.visible) this.placeLabel(site.marker, ax, 66, ay, 0.7);
    }

    // 5. Moradores andantes do acampamento (Villagers) + animais da fazenda
    for (const v of scene.villagers?.villagers?.values?.() ?? []) {
      const c = v.container;
      if (!c?.active || !c.visible || !v.sprite) continue;
      if (Math.hypot(c.x - px, c.y - pz) > PROP_CULL_RADIUS) continue;
      this.placeShadowDisc(c.x, c.y, 13);
      this.placeBillboard(v.sprite, c.x, 0, c.y, yaw);
      if (v.bubble?.visible) this.placeLabel(v.bubble, c.x, 66, c.y, 0.58);
    }
    for (const animal of scene.camp?.pen?.animals ?? []) {
      const s = animal?.sprite ?? animal;
      if (!s?.active || !s.visible) continue;
      if (Math.hypot(s.x - px, s.y - pz) > PROP_CULL_RADIUS) continue;
      this.placeShadowDisc(s.x, s.y, 11);
      this.placeBillboard(s, s.x, 0, s.y, yaw);
    }

    // 6. NPCs de vilas de bioma e viajantes de estrada (RegionWorld)
    for (const f of scene.regionWorld?.features ?? []) {
      if (!f?.sprite?.active || !f.sprite.visible) continue;
      if (Math.hypot(f.x - px, f.y - pz) > PROP_CULL_RADIUS) continue;
      if (f.type === 'villager' || f.type === 'npc' || f.type === 'chest' || f.type === 'runestone' || f.type === 'dock') {
        this.placeShadowDisc(f.x, f.y, 13);
        this.placeBillboard(f.sprite, f.x, 0, f.y, yaw);
      }
      if (f.label?.visible) this.placeLabel(f.label, f.x, 58, f.y, 0.55);
    }
    for (const tr of scene.regionWorld?.travelers ?? []) {
      const s = tr?.sprite;
      if (!s?.active || !s.visible) continue;
      if (Math.hypot(s.x - px, s.y - pz) > PROP_CULL_RADIUS) continue;
      this.placeShadowDisc(s.x, s.y, 13);
      this.placeBillboard(s, s.x, 0, s.y, yaw);
    }

    // 7. Inimigos ativos e Chefes (Enemies + BiomeBoss)
    for (const enemy of scene.enemies ?? []) {
      if (!enemy?.active || enemy.dead || !enemy.visible || !enemy.sprite) continue;
      if (Math.hypot(enemy.x - px, enemy.y - pz) > PROP_CULL_RADIUS) continue;
      const liftY = Math.max(0, -(enemy.sprite.y ?? 0) - 2);
      const radius = enemy.isElite ? 22 : 16;
      this.placeShadowDisc(enemy.x, enemy.y, radius);
      this.placeBillboard(enemy.sprite, enemy.x, liftY, enemy.y, yaw, {
        tiltZ: -(enemy.sprite.rotation ?? 0)
      });
      if (enemy.glowSprite?.active && enemy.glowSprite.visible) {
        this.placeBillboard(enemy.glowSprite, enemy.x, liftY, enemy.y, yaw, {
          tiltZ: -(enemy.sprite.rotation ?? 0),
          depthBias: 0.6,
          additive: true
        });
      }
      const eliteLabel = scene.eliteLabels?.get?.(enemy);
      if (eliteLabel?.visible) {
        this.placeLabel(eliteLabel, enemy.x, 62 + liftY, enemy.y, 0.58);
      }
    }

    const boss = scene.boss;
    if (boss?.active && !boss.dead && boss.visible && boss.sprite) {
      if (Math.hypot(boss.x - px, boss.y - pz) <= MONUMENT_CULL_RADIUS) {
        this.placeShadowDisc(boss.x, boss.y, 44, 0.55);
        this.placeBillboard(boss.sprite, boss.x, 0, boss.y, yaw, {
          tiltZ: -(boss.sprite.rotation ?? 0)
        });
      }
    }

    // 8. Baús / Mochilas de morte / Pickups (XP & moedas)
    for (const bag of scene.deathBackpacks?.backpacks ?? []) {
      if (!bag?.sprite?.active || !bag.sprite.visible) continue;
      if (Math.hypot(bag.x - px, bag.y - pz) > PROP_CULL_RADIUS) continue;
      this.placeShadowDisc(bag.x, bag.y, 12);
      this.placeBillboard(bag.sprite, bag.x, 0, bag.y, yaw);
      if (bag.hint?.visible) this.placeLabel(bag.hint, bag.x, 34, bag.y, 0.55);
    }
    if (scene.world?.sharedHint?.visible) {
      const h = scene.world.sharedHint;
      this.placeLabel(h, h.x, 34, h.y + 20, 0.55);
    }

    // 9. Dragão de Fogo nos céus em altitude 3D real (Y ≈ 118) + sombra no chão + baforada de fogo 3D!
    const dragonActive = scene.envDragon?.active;
    const dragonVfxHandled = new Set();
    if (dragonActive?.sprite?.active && dragonActive.sprite.visible) {
      const ds = dragonActive.sprite;
      const altitude = 118 + Math.sin(this.frameCount * 0.08) * 10;
      const sx = dragonActive.shadow?.x ?? ds.x;
      const sz = dragonActive.shadow?.y ?? (ds.y + 120);
      this.placeShadowDisc(sx, sz, 48, 0.34);
      this.placeBillboard(ds, ds.x, altitude, ds.y, yaw, {
        scaleMul: 1.15,
        tiltZ: -(ds.rotation ?? 0),
        centerOrigin: true
      });
      const mf = dragonActive.mouthFlare;
      if (mf?.active && mf.visible && (mf.type === 'Image' || mf.type === 'Sprite')) {
        dragonVfxHandled.add(mf);
        this.placeBillboard(mf, mf.x, altitude - 4, mf.y, yaw, {
          additive: true,
          centerOrigin: true,
          depthBias: 3.0
        });
      }
      for (const puff of dragonActive.flames ?? []) {
        const fo = puff?.obj;
        if (!fo?.active || !fo.visible) continue;
        if (fo.type !== 'Image' && fo.type !== 'Sprite') continue;
        dragonVfxHandled.add(fo);
        const prog = clamp((puff.age ?? 0) / Math.max(1, puff.life ?? 420), 0, 1);
        const fireY = Math.max(10, altitude - 6 - prog * 58);
        this.placeBillboard(fo, fo.x, fireY, fo.y, yaw, {
          additive: fo.blendMode === 1,
          centerOrigin: true,
          depthBias: 3.2,
          tiltZ: -(fo.rotation ?? 0)
        });
      }
    }

    // 10. VFX ativos de combate (explosões, cortes, impactos) + números de dano flutuantes
    const children = scene.children?.list ?? [];
    for (let i = 0; i < children.length; i += 1) {
      const obj = children[i];
      if (!obj?.active || !obj.visible || dragonVfxHandled.has(obj)) continue;
      if (obj.depth < OVERLAY_DEPTH + 4050 || obj.depth > OVERLAY_DEPTH + 4400) continue;
      if (Math.hypot(obj.x - px, obj.y - pz) > PROP_CULL_RADIUS) continue;
      if (obj.type === 'Text') {
        this.placeLabel(obj, obj.x, 42, obj.y, 0.72);
      } else if ((obj.type === 'Sprite' || obj.type === 'Image') && obj.texture?.key === 'vfx') {
        this.placeBillboard(obj, obj.x, 22, obj.y, yaw, {
          additive: obj.blendMode === 1,
          centerOrigin: true,
          depthBias: 2.0
        });
      }
    }

    // Oculta sobras dos pools.
    for (let i = this.billboardUsed; i < this.billboardPool.length; i += 1) {
      this.billboardPool[i].mesh.visible = false;
    }
    for (let i = this.shadowDiscUsed; i < this.shadowDiscPool.length; i += 1) {
      this.shadowDiscPool[i].visible = false;
    }
    for (const [textObj, rec] of this.labelCache) {
      if (!textObj?.active) {
        this.threeScene.remove(rec.sprite);
        rec.tex.dispose();
        rec.mat.dispose();
        this.labelCache.delete(textObj);
      } else if (rec.lastFrame !== this.frameCount) {
        rec.sprite.visible = false;
      }
    }
  }

  /** Atualiza luz solar, céu, neblina e luzes pontuais da vila conforme o ciclo dia/noite. */
  updateLighting(timeMs, px, pz) {
    const state = this.scene.timeState ?? { lightLevel: 0, phase: 'day', hour: 10 };
    const underground = Boolean(this.scene.regionWorld?.underground);
    const level = clamp(state.lightLevel ?? 0, 0, 1); // 0 = dia, 1 = noite
    const phase = state.phase ?? 'day';

    if (underground) {
      this.threeScene.background.setHex(0x100e18);
      this.threeScene.fog.color.setHex(0x100e18);
      this.hemiLight.intensity = 0.25;
      this.sunLight.intensity = 0.15;
      this.billboardLightTint.setHex(0xb8b2cc);
    } else if (level < 0.05) {
      // Dia ensolarado vibrante (inspirado na foto de referência!)
      this.threeScene.background.setHex(0x68b4e4);
      this.threeScene.fog.color.setHex(0x96d4a8);
      this.hemiLight.color.setHex(0xe8f8ff);
      this.hemiLight.groundColor.setHex(0x4f783f);
      this.hemiLight.intensity = 0.96;
      this.sunLight.color.setHex(0xfff5d8);
      this.sunLight.intensity = 1.42;
      this.billboardLightTint.setHex(0xffffff);
    } else if (phase === 'dusk' || phase === 'dawn') {
      this.threeScene.background.setHex(0x52374f);
      this.threeScene.fog.color.setHex(0x825552);
      this.hemiLight.color.setHex(0xffc99e);
      this.hemiLight.groundColor.setHex(0x3a2e38);
      this.hemiLight.intensity = 0.68 - level * 0.22;
      this.sunLight.color.setHex(0xffa65c);
      this.sunLight.intensity = 1.05 - level * 0.45;
      this.billboardLightTint.setHex(0xffe7d2);
    } else {
      // Noite iluminada pela lua + lanternas/fogueira quentes (herói sempre bem legível!).
      this.threeScene.background.setHex(0x121126);
      this.threeScene.fog.color.setHex(0x181632);
      this.hemiLight.color.setHex(0x6e84cc);
      this.hemiLight.groundColor.setHex(0x1b1a30);
      this.hemiLight.intensity = 0.46;
      this.sunLight.color.setHex(0x8aa2e8);
      this.sunLight.intensity = 0.42;
      this.billboardLightTint.setHex(0xd4dcff);
    }

    // Posiciona o sol seguindo o jogador em passos de 4 px (evita trepidação de sombra pixel-art).
    const snapX = Math.round(px / 4) * 4;
    const snapZ = Math.round(pz / 4) * 4;
    const hour = state.hour ?? 10;
    const sunAngle = ((hour - 6) / 12) * Math.PI;
    const sunOffX = -Math.cos(clamp(sunAngle, 0.25, Math.PI - 0.25)) * 420;
    this.sunLight.position.set(snapX + sunOffX - 180, 520, snapZ + 260);
    this.sunLight.target.position.set(snapX, 0, snapZ);
    this.sunLight.target.updateMatrixWorld();

    // Tremulação quente de fogueira, lampiões e portal.
    const t = timeMs / 1000;
    for (const p of this.pointLights) {
      p.light.visible = !underground;
      if (underground) continue;
      const flick = 1 + 0.1 * Math.sin(t * 7.8 + p.seed) + 0.05 * Math.sin(t * 19.3 + p.seed * 2);
      p.light.intensity = (p.baseDay + (p.baseNight - p.baseDay) * level) * flick;
    }

    // Tocha / aura do jogador à noite ou em caverna.
    const torchOn = (this.scene.player?.torchTimer ?? 0) > 0;
    this.playerTorchLight.position.set(px, 34, pz);
    this.playerTorchLight.intensity = underground ? 2.1 : torchOn ? 1.85 : level * 0.9;
    this.playerTorchLight.distance = torchOn ? 340 : 230;
  }

  /** Animação leve de props 3D (fogueira, portal rúnico, brilhos de lampiões/estrela). */
  animateProps(timeMs) {
    const t = timeMs / 1000;
    for (const group of this.plazaPropMeshes) {
      if (!group?.visible) continue;
      const anim = group.userData?.anim;
      const flames = group.userData?.flameGroup ?? group.userData?.flames;
      if (anim === 'campfire' && flames) {
        flames.scale.set(1 + Math.sin(t * 11) * 0.07, 1 + Math.sin(t * 15.5) * 0.14, 1 + Math.cos(t * 12) * 0.07);
        flames.rotation.y = t * 1.4;
      }
      const core = group.userData?.portalCore;
      if (core?.material) {
        core.material.opacity = 0.72 + Math.sin(t * 3.8) * 0.16;
      }
      const glow = group.userData?.glowMesh;
      if (glow) {
        const s = 1 + Math.sin(t * 5.2 + (group.position.x * 0.03)) * 0.05;
        glow.scale.setScalar(s);
      }
    }
  }

  /** Atualiza e renderiza um quadro 3D completo sincronizado com GameScene e CameraRig. */
  update(timeMs = 0, delta = 16.67) {
    if (!this.ready || !this.active || this.disposed) return;
    if (this.scene.worldMap?.isOpen) return;

    this.frameCount += 1;
    this.billboardLightTint ??= new THREE.Color(0xffffff);
    const player = this.scene.player;
    const px = player?.x ?? 1440;
    const pz = player?.y ?? 1080;

    // Acompanhamento suave da câmera 3D (com snap imediato em teleporte/respawn).
    const dt = Math.min(0.1, Math.max(0.001, delta / 1000));
    const jumped = Math.hypot(px - this.lastPlayerX, pz - this.lastPlayerZ) > 140;
    this.lastPlayerX = px;
    this.lastPlayerZ = pz;
    if (jumped) {
      this.camTargetX = px;
      this.camTargetZ = pz;
    } else {
      const alpha = 1 - Math.exp(-10 * dt);
      this.camTargetX += (px - this.camTargetX) * alpha;
      this.camTargetZ += (pz - this.camTargetZ) * alpha;
    }

    // Recalcula o chão 3D apenas quando o herói anda > 220 px ou entra/sai de caverna.
    const rw = this.scene.regionWorld;
    const needGround = Number.isNaN(this.groundCx) ||
      Math.hypot(this.camTargetX - this.groundCx, this.camTargetZ - this.groundCz) > GROUND_RECENTER_DIST ||
      Boolean(rw?.underground) !== this.groundWasUnderground;
    if (needGround) this.redrawGround(this.camTargetX, this.camTargetZ);

    // Sincroniza malhas estáticas próximas (~5 Hz ou ao andar > 96 px).
    this.staticSyncTimer -= delta;
    if (this.staticSyncTimer <= 0 || Number.isNaN(this.lastSyncX) || Math.hypot(px - this.lastSyncX, pz - this.lastSyncZ) > 96) {
      this.staticSyncTimer = 220;
      this.lastSyncX = px;
      this.lastSyncZ = pz;
      this.syncNearbyStaticMeshes(px, pz);
    }

    // Posiciona a câmera 3D orbital respeitando CameraRig.angle + zoom dos Ajustes + punch de combate.
    const rig = this.scene.cameraRig;
    const yaw = rig?.angle ?? 0;
    const phaserZoom = this.scene.cameras?.main?.zoom || 2;
    const dist = clamp(BASE_CAM_DIST * (2 / phaserZoom), 320, 1080);
    const punchX = rig?.punchActive ? rig.punchX * (rig.punchTimer / Math.max(1, rig.punchDuration)) : 0;
    const punchZ = rig?.punchActive ? rig.punchY * (rig.punchTimer / Math.max(1, rig.punchDuration)) : 0;

    orbitCameraPosition(this.camTargetX + punchX, this.camTargetZ + punchZ, yaw, dist, BASE_PITCH_RAD, this.camPosTmp);
    this.camera.position.set(this.camPosTmp.x, this.camPosTmp.y, this.camPosTmp.z);
    this.camera.lookAt(this.camTargetX + punchX, 16, this.camTargetZ + punchZ);

    this.updateLighting(timeMs, px, pz);
    this.animateProps(timeMs);
    this.syncDynamicEntities(yaw, px, pz);

    this.renderer.render(this.threeScene, this.camera);
  }

  /** Raycast de clique/toque na tela (em coords Phaser) para o plano do chão Y = 0. */
  screenToWorld(screenX, screenY) {
    if (!this.ready || !this.active || !this.camera) return null;
    const w = this.scene.scale.width || 1;
    const h = this.scene.scale.height || 1;
    this.ndc.set((screenX / w) * 2 - 1, -(screenY / h) * 2 + 1);
    this.raycaster.setFromCamera(this.ndc, this.camera);
    const hit = this.raycaster.ray.intersectPlane(this.groundPlane, this.rayHit);
    return hit ? { x: hit.x, y: hit.z } : null;
  }

  /** Raycast direto contra prédios 3D e pontos interativos da praça (telhados, paredes, portal). */
  pickInteractive(screenX, screenY) {
    if (!this.ready || !this.active || !this.camera || !this.interactiveRoots.length) return null;
    const w = this.scene.scale.width || 1;
    const h = this.scene.scale.height || 1;
    this.ndc.set((screenX / w) * 2 - 1, -(screenY / h) * 2 + 1);
    this.raycaster.setFromCamera(this.ndc, this.camera);
    const hits = this.raycaster.intersectObjects(this.interactiveRoots, true);
    for (const hit of hits) {
      let cur = hit.object;
      while (cur) {
        if (cur.userData?.campBuildingKey) return { type: 'building', key: cur.userData.campBuildingKey };
        if (cur.userData?.plazaNpcId) return { type: 'plazaNpc', id: cur.userData.plazaNpcId };
        cur = cur.parent;
      }
    }
    return null;
  }

  setMode(mode, { persist = true, announce = true, emit = true } = {}) {
    const next = mode === '2d' ? '2d' : '3d';
    const enable3D = next === '3d' && this.ready;
    const changed = !this.hasInitializedMode || next !== this.mode || enable3D !== this.active;
    this.mode = next;
    if (persist) {
      try { localStorage.setItem(RENDER_MODE_STORAGE_KEY, next); } catch { /* sem storage */ }
    }
    if (!changed) return this.active ? '3d' : '2d';
    this.active = enable3D;
    if (this.canvas) this.canvas.style.display = enable3D ? 'block' : 'none';
    const cam = this.scene.cameras?.main;
    if (cam) {
      const mapOpen = Boolean(this.scene.worldMap?.isOpen);
      cam.setVisible(!enable3D && !mapOpen);
    }
    if (enable3D) {
      this.groundCx = NaN;
      this.lastSyncX = NaN;
      this.resize();
    }
    if (typeof window !== 'undefined') {
      const effectiveMode = enable3D ? '3d' : '2d';
      window.dispatchEvent(new CustomEvent('lendas:render-mode-changed', { detail: { mode: effectiveMode } }));
      if (emit) {
        window.dispatchEvent(new CustomEvent('lendas:render-mode', { detail: { mode: effectiveMode } }));
      }
    }
    if (announce) {
      this.scene.ui?.showMessage?.(enable3D ? '🏔️ Modo 3D (HD-2D) ativado!' : '🗺️ Modo 2D Clássico ativado.');
    }
    return this.active ? '3d' : '2d';
  }

  resize() {
    if (!this.ready || !this.renderer || !this.camera) return;
    const w = Math.max(1, this.scene.scale.width || window.innerWidth || 960);
    const h = Math.max(1, this.scene.scale.height || window.innerHeight || 640);
    const isMobile = w <= 640 || Boolean(this.scene.touch?.enabled);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1 : 1.5));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  bindEvents() {
    this.onRenderModeEvent = (event) => {
      const mode = event?.detail?.mode;
      if (mode === '3d' || mode === '2d') this.setMode(mode, { persist: true, announce: true, emit: false });
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('lendas:render-mode', this.onRenderModeEvent);
    }
  }

  destroy() {
    this.disposed = true;
    this.active = false;
    if (typeof window !== 'undefined') {
      window.removeEventListener('lendas:render-mode', this.onRenderModeEvent);
    }
    this.biomePropMeshMap.clear();
    for (const tex of this.phaserTexCache.values()) tex.dispose();
    this.phaserTexCache.clear();
    for (const rec of this.labelCache.values()) {
      rec.tex.dispose();
      rec.mat.dispose();
    }
    this.labelCache.clear();
    this.groundTex?.dispose();
    this.shadowDiscGeom?.dispose();
    this.shadowDiscMat?.dispose();
    this.renderer?.dispose();
    if (this.canvas) this.canvas.style.display = 'none';
  }
}
