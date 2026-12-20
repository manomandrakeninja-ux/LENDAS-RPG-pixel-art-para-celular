import { bossKind, isFurious } from './BossVisual.js';
import { honors } from './Frontier.js';
import { sampleFrameTime, treeInSight, cameraDistance, groundSpan } from './groundView.js';
// Não carregue o pacote do WebGL em uma partida que só usa o mapa clássico.
let THREE;
let loadingThree;
export function loadThree() {
  loadingThree ??= import('three').then(module => { THREE = module; }).catch(error => {
    loadingThree = null;
    throw error;
  });
  return loadingThree;
}
import { MobileInstances } from './MobileInstances.js';
import * as Meshes from './World3DMeshes.js';
import { loadActor3DTextures } from './Actor3DTextures.js';
import {
  animateHero3D,
  animateNpc3D,
  buildHero3DRig,
  buildNpc3DRig,
  updateHeroEquipment3D
} from './Hero3DRigs.js';
import {
  animateAnimal3D,
  animateHorse3D,
  animateMonster3D,
  animateSkyDragon3D,
  buildAnimal3DRig,
  buildHorse3DRig,
  buildMonster3DRig,
  buildSkyDragon3DRig
} from './Monster3DRigs.js';
import { ATTACK_MS, HURT_MS, TOOL_SWING_MS } from './heroStance.js';
import { OVERLAY_DEPTH } from './depths.js';
import { CAMP_POINT, TILE, VILLAGES, WORLD_STRUCTURES, T } from '../data/worldRegions.js';

const RENDER_MODE_STORAGE_KEY = 'lendas-render-mode';
const GFX_QUALITY_STORAGE_KEY = 'lendas-gfx-quality';
const BASE_PITCH_RAD = (46 * Math.PI) / 180; // ~46° de inclinação top-down HD-2D
const BASE_CAM_DIST = 520;
const BILLBOARD_TILT_X = -0.22; // ~12.5° voltado para a câmera (estilo Octopath HD-2D)
const BILLBOARD_TILT_SIN = Math.sin(-BILLBOARD_TILT_X);

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** Detecta iPhone, iPad, iPod, Android ou tela compacta para aplicar perfil WebGL seguro contra Jetsam OOM. */
export function detectMobileDevice(ua = null, maxTouchPoints = null, width = null, height = null) {
  const nav = typeof navigator !== 'undefined' ? navigator : null;
  const userAgent = String(ua ?? nav?.userAgent ?? '');
  const touchPts = Number(maxTouchPoints ?? nav?.maxTouchPoints ?? 0);
  const isIOS = /iPhone|iPad|iPod/i.test(userAgent) || (/MacIntel/i.test(String(nav?.platform ?? '')) && touchPts > 1);
  if (isIOS || /Android|Mobile|Silk/i.test(userAgent)) return true;
  const winW = width ?? (typeof window !== 'undefined' ? window.innerWidth : 960);
  const winH = height ?? (typeof window !== 'undefined' ? window.innerHeight : 640);
  return Math.min(winW || 960, winH || 640) <= 640;
}

/** Resolve o perfil de qualidade gráfica ('auto' | 'aaa' | 'low') respeitando URL (?gfx=), localStorage e mobile/iOS. */
export function resolveGraphicsQuality(store = null, isMobile = detectMobileDevice(), search = null) {
  let preset = 'auto';
  let fromUrl = false;
  try {
    const query = search ?? (typeof window !== 'undefined' ? window.location?.search ?? '' : '');
    if (query) {
      const q = (new URLSearchParams(query).get('gfx') ?? '').toLowerCase();
      if (q === 'aaa' || q === 'low' || q === 'auto') {
        preset = q;
        fromUrl = true;
      }
    }
  } catch { /* ignora query inválida */ }
  if (!fromUrl) {
    try {
      const ls = store ?? (typeof localStorage !== 'undefined' ? localStorage : null);
      const saved = String(ls?.getItem?.(GFX_QUALITY_STORAGE_KEY) ?? '').toLowerCase();
      if (saved === 'aaa' || saved === 'low' || saved === 'auto') preset = saved;
    } catch { /* sem storage */ }
  }
  const effective = preset === 'auto' ? (isMobile ? 'low' : 'aaa') : preset;
  return { preset, effective };
}

/** Paleta atmosférica AAA por bioma (FogExp2 + cor de partículas ambientes). */
const BIOME_ATMOSPHERE = Object.freeze({
  vale:      { fogDay: 0x9cd8b0, fogDusk: 0xd98658, fogNight: 0x161936, particleDay: 0xfff3a8, particleNight: 0xffdf6b, particleMode: 'float' },
  outono:    { fogDay: 0xe6b47a, fogDusk: 0xd46a44, fogNight: 0x1e162e, particleDay: 0xffb357, particleNight: 0xffd26a, particleMode: 'float' },
  antiga:    { fogDay: 0x7cb88c, fogDusk: 0x9e6358, fogNight: 0x131b2c, particleDay: 0xb8f09c, particleNight: 0x8ef7b0, particleMode: 'float' },
  brejo:     { fogDay: 0x6ea394, fogDusk: 0x6b5c6e, fogNight: 0x101f26, particleDay: 0x94fdff, particleNight: 0x5ac54f, particleMode: 'float' },
  gelo:      { fogDay: 0xcbe8f7, fogDusk: 0xa692bd, fogNight: 0x162442, particleDay: 0xffffff, particleNight: 0xd5e8ef, particleMode: 'snow' },
  canion:    { fogDay: 0xe8b07b, fogDusk: 0xc95e42, fogNight: 0x221626, particleDay: 0xf6ca9f, particleNight: 0xffa214, particleMode: 'float' },
  areia:     { fogDay: 0xf2cf94, fogDusk: 0xd97d4c, fogNight: 0x1c1830, particleDay: 0xf9e6cf, particleNight: 0xffd76b, particleMode: 'float' },
  cristal:   { fogDay: 0x8ad6f5, fogDusk: 0x8d6ec4, fogNight: 0x16143b, particleDay: 0x94fdff, particleNight: 0x00cdf9, particleMode: 'float' },
  esmeralda: { fogDay: 0x7ad6a5, fogDusk: 0xc77d64, fogNight: 0x10212b, particleDay: 0xd3fc7e, particleNight: 0x94fdff, particleMode: 'float' },
  brasa:     { fogDay: 0x5c3632, fogDusk: 0x7a2d24, fogNight: 0x1c0d14, particleDay: 0xff7a22, particleNight: 0xffa214, particleMode: 'ember' },
  brumas:    { fogDay: 0x8aa2b8, fogDusk: 0x6b5b7a, fogNight: 0x14172b, particleDay: 0xd5e8ef, particleNight: 0x9cc8e6, particleMode: 'float' }
});

/** Resolve o modo inicial de renderização ('3d' padrão | '2d' clássico) respeitando URL e localStorage. */
export function resolveInitialRenderMode(search = null, store = null, mobile = typeof window !== 'undefined' && detectMobileDevice()) {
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
  return mobile ? '2d' : '3d';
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

/** Normaliza IDs de NPCs da praça, campanha, moradores e vilas para Hero3DRigs.buildNpc3DRig. */
export function resolveNpcRigId(rawId = '', textureKey = '') {
  const s = String(rawId || textureKey || 'vigia').toLowerCase();
  if (s.includes('livia') || s.includes('curandeira') || s.includes('botic')) return 'livia';
  if (s.includes('lina') || s.includes('mercadora')) return 'lina';
  return s.replace(/^npcsheet-|^npc-|^villager-/i, '').replace(/-\d+$/, '') || 'vigia';
}

const ELEMENT_SLASH_COLORS = Object.freeze({
  fire: 0xff7a22,
  frost: 0x52e5ff,
  poison: 0x5ac54f,
  void: 0xb455ff,
  holy: 0xffe46b
});

const FLYING_ANIMALS = new Set(['fairy', 'magpie', 'dragonling', 'phoenix']);
const HOPPING_ANIMALS = new Set(['chicken']);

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
    // Alias em camelCase para compatibilidade com Camp.js (scene.world3D?.onCampChanged).
    if (scene) scene.world3D = this;
    this.mode = resolveInitialRenderMode();
    this.isMobile = detectMobileDevice(null, null, scene?.scale?.width, scene?.scale?.height) || Boolean(scene?.touch?.enabled);
    const gfxQ = resolveGraphicsQuality(null, this.isMobile);
    this.qualityPreset = gfxQ.preset;
    this.performanceSample = {elapsed:0, frames:0, fast:0, step:2};
    this.quality = gfxQ.effective; // 'aaa' no PC, 'low' no celular/iPhone
    this.groundSize = this.quality === 'low' ? 768 : 1536;
    this.groundHalf = this.groundSize * 0.5;
    this.groundRecenterDist = this.quality === 'low' ? 128 : 220;
    this.propCullRadius = this.quality === 'low' ? 640 : 880;
    this.monumentCullRadius = this.quality === 'low' ? 860 : 1100;

    this.active = false;
    this.ready = false;
    this.contextLost = false;
    this.disposed = false;
    this.campDirty = true;
    this.lastCampVisualVersion = -1;
    this.wallSig = '';
    this.wallGroup = null;
    this.towerSig = '';
    this.towerGroups = [];
    this.rimLight = null;
    this.glowTex = null;
    this.glowPool = [];
    this.glowUsed = 0;
    this.ambientPoints = null;
    this.ambientPositions = null;
    this.ambientMeta = null;
    this.ambientMat = null;
    this.ambientCount = 0;
    this.waterTileCoords = [];
    this.waterShimmerPool = [];
    this.waterShimmerGeom = null;
    this.waterShimmerMat = null;

    this.renderer = null;
    this.canvas = null;
    this.threeScene = null;
    this.camera = null;
    this.textures3d = null;
    this.actorTex = null;

    // Rigs 3D articulados (Wave 6 — Tudo 3D com movimentos realistas).
    this.heroRig = null;
    this.heroSkinId = '';
    this.lastEquipSig = '';
    this.heroComboStep = 0;
    this.lastHeroAttackT = null;
    this.horseRig = null;
    this.petRig = null;
    this.petRigId = '';
    this.petLastX = NaN;
    this.petLastZ = NaN;
    this.skyDragonRig = null;
    this.npcRigMap = new Map();     // keyObj -> { rig, npcId, lastX, lastZ, fx, fz }
    this.animalRigMap = new Map();  // animal -> { rig, type, lastX, lastZ, fx, fz }
    this.monsterRigMap = new Map(); // enemy/boss -> { rig, kind, isElite, isBoss, lastX, lastZ, fx, fz }

    // Pools de VFX volumétricos 3D (bolas de fogo do dragão, cortes elementais, anéis de telegráfo).
    this.vfxOrbPool = [];
    this.vfxOrbUsed = 0;
    this.vfxRingPool = [];
    this.vfxRingUsed = 0;
    this.vfxSlashMesh = null;
    this.vfxSlashGeom = null;
    this.vfxSlashMat = null;
    this.vfxRingGeom = null;


    this.camTargetX = scene.player?.x ?? CAMP_POINT.x;
    this.camTargetZ = scene.player?.y ?? CAMP_POINT.y;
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
    this.foliageMaterials = new Map();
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


    this.hasInitializedMode = false;

    this.bindEvents();
    this.setMode(options.mode ?? this.mode, { persist: false, announce: false, emit: false });
    this.hasInitializedMode = true;
  }

  initThree() {
    if (typeof document === 'undefined' || typeof window === 'undefined') return;
    const host = document.getElementById('game') ?? document.body;
    if (!host) return;

    this.tmpVec3 = new THREE.Vector3();
    this.raycaster = new THREE.Raycaster();
    this.ndc = new THREE.Vector2();
    this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this.rayHit = new THREE.Vector3();
    this.billboardLightTint = new THREE.Color(0xffffff);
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
      const isLow = this.quality === 'low';
      const attrs = { antialias:false, alpha:false, stencil:false, depth:true };
      const context = canvas.getContext('webgl2', { ...attrs, powerPreference:isLow ? 'default' : 'high-performance' })
        || canvas.getContext('webgl2', { ...attrs, powerPreference:'low-power' });
      if (!context) throw new Error('Não foi possível iniciar WebGL 2.');
      this.renderer = new THREE.WebGLRenderer({canvas,context,...attrs});
      this.renderer.outputColorSpace = THREE.SRGBColorSpace;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.06;
      this.renderer.setPixelRatio(isLow ? 1 : Math.min(window.devicePixelRatio || 1, 1.5));
      this.renderer.shadowMap.enabled = !isLow && !this.scene.gfx?.simpleShadows;
      this.renderer.shadowMap.type = THREE.PCFShadowMap;
      this.renderer.setSize(this.scene.scale.width, this.scene.scale.height, false);
    } catch (error) {
      console.warn('[LENDAS 3D] WebGL indisponível, mantendo modo 2D clássico:', error);
      this.canvas.style.display = 'none';
      this.ready = false;
      return;
    }

    // Recuperação segura contra reset de GPU / Jetsam no iOS Safari & Chrome WKWebView.
    this.onContextLost = (event) => {
      event.preventDefault();
      this.resume3D = this.active;
      this.contextLost = true;
      this.ready = false;
      this.setMode('2d', { persist: false, announce: true, emit: false });
    };
    this.onContextRestored = () => {
      if (this.disposed) return;
      this.contextLost = false;
      this.ready = true;
      this.groundCx = NaN;
      this.lastSyncX = NaN;
      this.campDirty = true;
      if (this.resume3D || this.mode === '3d') this.setMode('3d', { persist: false, announce: false, emit: false });
      this.resume3D = false;
    };
    canvas.addEventListener('webglcontextlost', this.onContextLost, false);
    canvas.addEventListener('webglcontextrestored', this.onContextRestored, false);

    this.threeScene = new THREE.Scene();
    this.threeScene.background = new THREE.Color(0x66b8e8);
    this.threeScene.fog = new THREE.FogExp2(0x9cd8b0, this.quality === 'low' ? 0.00048 : 0.00052);

    const aspect = (this.scene.scale.width || 960) / Math.max(1, this.scene.scale.height || 640);
    this.camera = new THREE.PerspectiveCamera(38, aspect, 24, 3400);

    // Carrega texturas pixel-art 3D (Nano Banana) de cenário e de atores/monstros/dragão (zero warnings WebGL!).
    const buildTag = typeof __LENDAS_BUILD__ !== 'undefined' ? __LENDAS_BUILD__ : '';
    const texOpts = { quality: this.quality };
    try {
      this.textures3d = Meshes.load3DTextures?.(THREE, buildTag, texOpts) ?? {};
    } catch (error) {
      console.warn('[LENDAS 3D] Fallback de texturas 3D:', error);
      this.textures3d = {};
    }
    try {
      this.actorTex = loadActor3DTextures(THREE, buildTag, texOpts);
    } catch (error) {
      console.warn('[LENDAS 3D] Fallback de texturas 3D de atores:', error);
      this.actorTex = null;
    }

    this.setupLights();
    this.setupGround();
    this.setupShadowDiscResources();
    this.setupVolumetricVfxResources();
    this.setupAaaAtmosphere();
    this.buildCampAndPlaza();
    this.ready = true;
  }

  setupLights() {
    this.hemiLight = new THREE.HemisphereLight(0xebf8ff, 0x4b7440, 0.96);
    this.threeScene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff4d6, 1.52);
    this.sunLight.castShadow = true;
    const isLow = this.quality === 'low' || Boolean(this.scene.gfx?.simpleShadows);
    const mapSize = isLow ? 512 : 2048;
    this.sunLight.shadow.mapSize.width = mapSize;
    this.sunLight.shadow.mapSize.height = mapSize;
    this.sunLight.shadow.camera.near = 60;
    this.sunLight.shadow.camera.far = 1900;
    const d = isLow ? 480 : 680;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 1.4;
    this.threeScene.add(this.sunLight);
    this.threeScene.add(this.sunLight.target);

    // Luz de recorte (rim light) sutil no perfil AAA PC para silhuetas heroicas 3D.
    this.rimLight = new THREE.DirectionalLight(0x94d8ff, this.quality === 'low' ? 0 : 0.34);
    this.rimLight.position.set(280, 260, -340);
    this.threeScene.add(this.rimLight);

    // Luzes pontuais quentes da vila (fogueira, lampiões, forja, portal) + tocha do herói.
    const camp = this.scene.camp;
    if (camp) {
      const specs = [
        { dx: 0, y: 26, dz: 16, color: 0xff9a3c, dist: 310, baseDay: 0.42, baseNight: 2.5, seed: 1.1 },
        { dx: -78, y: 66, dz: 120, color: 0xffbe5c, dist: 220, baseDay: 0.14, baseNight: 1.55, seed: 2.3 },
        { dx: 78, y: 66, dz: 120, color: 0xffbe5c, dist: 220, baseDay: 0.14, baseNight: 1.55, seed: 3.7 },
        { dx: -78, y: 66, dz: -82, color: 0xffbe5c, dist: 220, baseDay: 0.14, baseNight: 1.5, seed: 4.9 },
        { dx: 78, y: 66, dz: -82, color: 0xffbe5c, dist: 220, baseDay: 0.14, baseNight: 1.5, seed: 6.1 },
        { dx: -268, y: 44, dz: 56, color: 0xffdb6e, dist: 250, baseDay: 0.5, baseNight: 1.95, seed: 8.8 }
      ];
      for (const s of specs) {
        const light = new THREE.PointLight(s.color, s.baseDay, s.dist, 1.55);
        light.position.set(camp.x + s.dx, s.y, camp.y + s.dz);
        this.threeScene.add(light);
        this.pointLights.push({ light, ...s });
      }
    }

    this.playerTorchLight = new THREE.PointLight(0xffcb78, 0, 270, 1.45);
    this.threeScene.add(this.playerTorchLight);
  }

  setupGround() {
    this.groundCanvas = document.createElement('canvas');
    this.groundCanvas.width = this.groundSize;
    this.groundCanvas.height = this.groundSize;
    this.groundCtx = this.groundCanvas.getContext('2d');
    this.groundCtx.imageSmoothingEnabled = false;

    this.groundTex = new THREE.CanvasTexture(this.groundCanvas);
    this.groundTex.magFilter = THREE.NearestFilter;
    this.groundTex.minFilter = THREE.NearestFilter;
    this.groundTex.generateMipmaps = false;
    this.groundTex.colorSpace = THREE.SRGBColorSpace;

    const geom = new THREE.PlaneGeometry(1, 1);
    geom.rotateX(-Math.PI / 2);
    const mat = this.quality === 'low'
      ? new THREE.MeshLambertMaterial({ map: this.groundTex })
      : new THREE.MeshStandardMaterial({ map: this.groundTex, roughness: 0.94, metalness: 0.02 });
    this.groundMesh = new THREE.Mesh(geom, mat);
    this.groundMesh.receiveShadow = true;
    // Desenha o chão depois dos objetos opacos, antes das transparências.
    if (this.isMobile) this.groundMesh.renderOrder = 1;
    this.groundMesh.position.set(this.camTargetX, 0, this.camTargetZ);
    this.threeScene.add(this.groundMesh);
  }

  /** Cria textura radial leve de halo aditivo + partículas 3D ambientes (vaga-lumes, pólen, neve, brasas). */
  setupAaaAtmosphere() {
    // 1. Textura radial 64x64 única (16 KB) compartilhada por todos os halos volumétricos aditivos.
    if (typeof document !== 'undefined') {
      const c = document.createElement('canvas');
      c.width = 64;
      c.height = 64;
      const g = c.getContext('2d');
      const grad = g.createRadialGradient(32, 32, 2, 32, 32, 31);
      grad.addColorStop(0, 'rgba(255,255,240,1)');
      grad.addColorStop(0.35, 'rgba(255,215,130,0.58)');
      grad.addColorStop(0.7, 'rgba(255,155,60,0.16)');
      grad.addColorStop(1, 'rgba(255,120,20,0)');
      g.fillStyle = grad;
      g.fillRect(0, 0, 64, 64);
      this.glowTex = new THREE.CanvasTexture(c);
      this.glowTex.colorSpace = THREE.SRGBColorSpace;
      this.glowTex.needsUpdate = true;
    }

    // 2. Partículas 3D ambientes (zero alocações por frame).
    const count = this.quality === 'low' ? 24 : 72;
    this.ambientCount = count;
    const positions = new Float32Array(count * 3);
    const meta = [];
    for (let i = 0; i < count; i += 1) {
      const ox = (Math.random() - 0.5) * 760;
      const oy = 10 + Math.random() * 145;
      const oz = (Math.random() - 0.5) * 760;
      positions[i * 3] = this.camTargetX + ox;
      positions[i * 3 + 1] = oy;
      positions[i * 3 + 2] = this.camTargetZ + oz;
      meta.push({ ox, oy, oz, phase: Math.random() * Math.PI * 2, speed: 0.6 + Math.random() * 1.1 });
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.ambientMat = new THREE.PointsMaterial({
      color: 0xfff3a8,
      size: this.quality === 'low' ? 6 : 8,
      map: this.glowTex,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true
    });
    this.ambientPoints = new THREE.Points(pGeo, this.ambientMat);
    this.ambientPoints.frustumCulled = false;
    this.ambientPositions = positions;
    this.ambientMeta = meta;
    this.threeScene.add(this.ambientPoints);

    // 3. Planos leves de brilho cáustico de água 3D para lagoas/costas próximas.
    this.waterShimmerGeom = new THREE.PlaneGeometry(TILE, TILE);
    this.waterShimmerGeom.rotateX(-Math.PI / 2);
    this.waterShimmerMat = new THREE.MeshBasicMaterial({
      color: 0x94fdff,
      transparent: true,
      opacity: 0.16,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
  }

  /** Aloca/reutiliza um halo volumétrico aditivo (fogueira, lampiões, tochas da muralha, portal). */
  placeGlowHalo(wx, wy, wz, size = 34, color = 0xffb84d, opacity = 0.55) {
    if (!this.glowTex || opacity <= 0.02) return null;
    let entry = this.glowPool[this.glowUsed];
    if (!entry) {
      const mat = new THREE.SpriteMaterial({
        map: this.glowTex,
        color,
        transparent: true,
        opacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      const sprite = new THREE.Sprite(mat);
      sprite.renderOrder = 14;
      this.threeScene.add(sprite);
      entry = { sprite, mat };
      this.glowPool.push(entry);
    }
    this.glowUsed += 1;
    entry.mat.color.setHex(color);
    entry.mat.opacity = opacity;
    entry.sprite.position.set(wx, wy, wz);
    entry.sprite.scale.set(size, size, 1);
    entry.sprite.visible = true;
    return entry.sprite;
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

  /** Cria recursos compartilhados de VFX volumétricos 3D (esferas de fogo, anéis, arcos de espada). */
  setupVolumetricVfxResources() {
    this.vfxRingGeom = new THREE.RingGeometry(0.76, 1.0, 20);
    this.vfxRingGeom.rotateX(-Math.PI / 2);

    this.vfxSlashGeom = new THREE.RingGeometry(18, 38, 16, 1, -Math.PI * 0.42, Math.PI * 0.84);
    this.vfxSlashGeom.rotateX(-Math.PI / 2);
    this.vfxSlashMat = new THREE.MeshBasicMaterial({
      color: 0xe6f2ff,
      transparent: true,
      opacity: 0.82,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    this.vfxSlashMesh = new THREE.Mesh(this.vfxSlashGeom, this.vfxSlashMat);
    this.vfxSlashMesh.visible = false;
    this.vfxSlashMesh.renderOrder = 12;
    this.threeScene.add(this.vfxSlashMesh);
  }

  /** Aloca/reutiliza uma esfera/icosaedro 3D volumétrico (fogo do dragão, brasas, explosões). */
  placeVolumetricOrb(wx, wy, wz, radius = 8, { color = 0xffa214, opacity = 0.9, additive = true, textured = false, spin = 0 } = {}) {
    let entry = this.vfxOrbPool[this.vfxOrbUsed];
    if (!entry) {
      const geom = this.actorTex?.unit?.octa ?? new THREE.IcosahedronGeometry(0.5, 0);
      const mat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity,
        blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
        depthWrite: false
      });
      const mesh = new THREE.Mesh(geom, mat);
      mesh.renderOrder = 10;
      this.threeScene.add(mesh);
      entry = { mesh, mat, lastTextured: false };
      this.vfxOrbPool.push(entry);
    }
    this.vfxOrbUsed += 1;
    const { mesh, mat } = entry;
    const fireTex = textured ? (this.actorTex?.textures?.['fireball-ember'] ?? null) : null;
    const wantMap = fireTex && fireTex.image ? fireTex : null;
    if (mat.map !== wantMap) {
      mat.map = wantMap;
      mat.needsUpdate = true;
    }
    mat.color.setHex(color);
    mat.opacity = opacity;
    const blend = additive ? THREE.AdditiveBlending : THREE.NormalBlending;
    if (mat.blending !== blend) {
      mat.blending = blend;
      mat.needsUpdate = true;
    }
    mesh.position.set(wx, wy, wz);
    mesh.scale.setScalar(Math.max(1.5, radius * 2));
    mesh.rotation.set(spin * 0.7, spin, spin * 0.5);
    mesh.visible = true;
    return mesh;
  }

  /** Aloca/reutiliza um anel 3D no chão (telegráfo de ataque, aura de elite, onda de choque). */
  placeVolumetricRing(wx, wz, radius = 24, { color = 0xff4c3b, opacity = 0.65, y = 1.1 } = {}) {
    let entry = this.vfxRingPool[this.vfxRingUsed];
    if (!entry) {
      const mat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false
      });
      const mesh = new THREE.Mesh(this.vfxRingGeom, mat);
      mesh.renderOrder = 8;
      this.threeScene.add(mesh);
      entry = { mesh, mat };
      this.vfxRingPool.push(entry);
    }
    this.vfxRingUsed += 1;
    entry.mat.color.setHex(color);
    entry.mat.opacity = opacity;
    entry.mesh.position.set(wx, y, wz);
    entry.mesh.scale.set(radius, 1, radius);
    entry.mesh.visible = true;
    return entry.mesh;
  }

  /** Obtém ou cria rig 3D articulado de um NPC, morador ou viajante. */
  ensureNpcRig(keyObj, npcId, x, z, interactiveMeta = null) {
    let rec = this.npcRigMap.get(keyObj);
    if (!rec) {
      const rig = buildNpc3DRig(THREE, npcId, this.actorTex);
      rig.position.set(x, 0, z);
      if (interactiveMeta) {
        rig.userData = { ...(rig.userData ?? {}), ...interactiveMeta };
        this.interactiveRoots.push(rig);
      }
      this.threeScene.add(rig);
      rec = { rig, npcId, lastX: x, lastZ: z, fx: 0, fz: 1, lastFrame: this.frameCount, interactive: Boolean(interactiveMeta) };
      this.npcRigMap.set(keyObj, rec);
    }
    rec.lastFrame = this.frameCount;
    rec.rig.visible = true;
    return rec;
  }

  /** Obtém ou cria rig 3D articulado de um animal da fazenda. */
  ensureAnimalRig(animalKey, type, x, z) {
    let rec = this.animalRigMap.get(animalKey);
    if (!rec || rec.type !== type) {
      if (rec) this.threeScene.remove(rec.rig);
      const rig = buildAnimal3DRig(THREE, type, this.actorTex);
      rig.position.set(x, 0, z);
      this.threeScene.add(rig);
      rec = { rig, type, lastX: x, lastZ: z, fx: 0, fz: 1, lastFrame: this.frameCount };
      this.animalRigMap.set(animalKey, rec);
    }
    rec.lastFrame = this.frameCount;
    rec.rig.visible = true;
    return rec;
  }

  /** Obtém ou cria rig 3D articulado de um monstro ou chefe. */
  ensureMonsterRig(enemy, kind, isElite, isBoss) {
    let rec = this.monsterRigMap.get(enemy);
    if (!rec || rec.kind !== kind || rec.isElite !== isElite || rec.isBoss !== isBoss) {
      if (rec) this.threeScene.remove(rec.rig);
      const rig = buildMonster3DRig(THREE, kind, isElite, isBoss, this.actorTex);
      rig.position.set(enemy.x ?? 0, 0, enemy.y ?? 0);
      this.threeScene.add(rig);
      rec = { rig, kind, isElite, isBoss, lastX: enemy.x ?? 0, lastZ: enemy.y ?? 0, fx: 0, fz: 1, lastFrame: this.frameCount };
      this.monsterRigMap.set(enemy, rec);
    }
    rec.lastFrame = this.frameCount;
    rec.rig.visible = true;
    return rec;
  }

  /** Desenha um TilemapLayer do Phaser no canvas 3D do chão sem suavização. */
  blitTilemapLayer(ctx, layer, originX, originY) {
    if (!layer || !layer.visible || !layer.layer?.data) return;
    const data = layer.layer.data;
    const tilesets = layer.tileset ?? [];
    const offsetX = layer.x ?? 0;
    const offsetY = layer.y ?? 0;
    const size = this.groundSize;
    const col0 = Math.max(0, Math.floor((originX - offsetX) / TILE) - 1);
    const row0 = Math.max(0, Math.floor((originY - offsetY) / TILE) - 1);
    const col1 = Math.min((layer.layer.width || 0) - 1, Math.ceil((originX + size - offsetX) / TILE) + 1);
    const row1 = Math.min((layer.layer.height || 0) - 1, Math.ceil((originY + size - offsetY) / TILE) + 1);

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

  /** Desenha uma grade compacta Int16Array de RegionWorld no canvas 3D (economia de ~550 MB no iPhone!). */
  blitCompactGrid(ctx, grid, width, height, tilesets, originX, originY) {
    if (!grid || !width || !height || !tilesets?.length) return;
    const size = this.groundSize;
    const col0 = Math.max(0, Math.floor(originX / TILE) - 1);
    const row0 = Math.max(0, Math.floor(originY / TILE) - 1);
    const col1 = Math.min(width - 1, Math.ceil((originX + size) / TILE) + 1);
    const row1 = Math.min(height - 1, Math.ceil((originY + size) / TILE) + 1);
    for (let row = row0; row <= row1; row += 1) {
      const rowOff = row * width;
      const dy = Math.round(row * TILE - originY);
      for (let col = col0; col <= col1; col += 1) {
        const idx = grid[rowOff + col];
        if (idx <= 0) continue;
        let ts = null;
        for (let k = tilesets.length - 1; k >= 0; k -= 1) {
          if (idx >= tilesets[k].firstgid) { ts = tilesets[k]; break; }
        }
        if (!ts) continue;
        const img = ts.image?.getSourceImage?.() ?? ts.sourceImage;
        if (!img) continue;
        const localIdx = idx - ts.firstgid;
        const margin = ts.tileMargin ?? 0;
        const spacing = ts.tileSpacing ?? 0;
        const tw = ts.tileWidth ?? TILE;
        const th = ts.tileHeight ?? TILE;
        const cols = ts.columns || Math.max(1, Math.floor((img.width - margin * 2 + spacing) / (tw + spacing)));
        const sx = margin + (localIdx % cols) * (tw + spacing);
        const sy = margin + Math.floor(localIdx / cols) * (th + spacing);
        const dx = Math.round(col * TILE - originX);
        ctx.drawImage(img, sx, sy, tw, th, dx, dy, TILE, TILE);
      }
    }
  }

  /** Recompõe o chão 3D ao redor de (cx, cz) com os 11 biomas, caminhos e praça da vila. */
  redrawGround(cx, cz) {
    const rw = this.scene.regionWorld;
    const ctx = this.groundCtx;
    if (!ctx) return;
    const size = this.groundSize;
    const half = this.groundHalf;
    const snapX = Math.round(cx / TILE) * TILE;
    const snapZ = Math.round(cz / TILE) * TILE;
    this.groundCx = snapX;
    this.groundCz = snapZ;
    this.groundWasUnderground = Boolean(rw?.underground);
    this.groundUnderFrame = rw?.animFrame ?? 0;

    const originX = snapX - half;
    const originY = snapZ - half;
    const ratio = this.groundCanvas.width / size;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    this.groundMesh.scale.set(size, 1, size);
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = rw?.underground ? '#1b1822' : '#3a7d44';
    ctx.fillRect(0, 0, size, size);

    if (rw) {
      if (typeof rw.drawGroundToCanvas === 'function') {
        rw.drawGroundToCanvas(ctx, originX, originY, size);
      } else if (rw.tileGrids && (rw.tileGrids.cols || rw.gridWidth)) {
        const tilesets = rw.groundTilesets ?? rw.groundLayer?.tileset ?? [];
        const gw = rw.tileGrids.cols ?? rw.gridWidth;
        const gh = rw.tileGrids.rows ?? rw.gridHeight;
        for (const key of ['under', 'ground', 'overlay2', 'overlay', 'paths', 'path']) {
          if (rw.tileGrids[key]) {
            this.blitCompactGrid(ctx, rw.tileGrids[key], gw, gh, tilesets, originX, originY);
          }
        }
      } else {
        this.blitTilemapLayer(ctx, rw.underLayer, originX, originY);
        this.blitTilemapLayer(ctx, rw.groundLayer, originX, originY);
        this.blitTilemapLayer(ctx, rw.overlayLayer2, originX, originY);
        this.blitTilemapLayer(ctx, rw.overlayLayer, originX, originY);
        this.blitTilemapLayer(ctx, rw.pathLayer, originX, originY);
      }
    }

    // Praça de paralelepípedos e avenidas da vila (village-plaza-ground-v3).
    const plaza = this.scene.shadows?.village?.plaza;
    if (plaza?.active && plaza.visible && !rw?.underground) {
      const img = plaza.texture?.getSourceImage?.();
      if (img) {
        const px = Math.round(plaza.x - img.width * plaza.originX - originX);
        const py = Math.round(plaza.y - img.height * plaza.originY - originY);
        if (px + img.width > 0 && px < size && py + img.height > 0 && py < size) {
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
      if (px + w > 0 && px < size && py + h > 0 && py < size) {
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
    for (const [rank,kind,dx,dz] of honors) {
      const prop = Meshes.buildVillageProp3D?.(THREE, kind, tex);
      if (!prop) continue;
      placeInteractive(prop,camp.x+dx,camp.y+dz,{});
      prop.userData.unlockRank = rank;
      this.plazaPropMeshes.push(prop);
    }
    for (const [kind, dx, dz, meta] of plazaProps) {
      const prop = Meshes.buildVillageProp3D?.(THREE, kind, tex);
      if (!prop) continue;
      placeInteractive(prop, camp.x + dx, camp.y + dz, meta);
      this.plazaPropMeshes.push(prop);
    }

    // Sincroniza imediatamente Muralha 3D + 4× Torre de Vigia + estágios de prédios!
    this.syncCampBuildings3D(false);
  }

  /** Hook chamado por Camp.js sempre que qualquer prédio, muralha, torre ou auxiliar muda. */
  onCampChanged() {
    this.campDirty = true;
    this.staticSyncTimer = 0;
  }

  /** Fallback de layout da Muralha caso CampDefense ainda não exponha getWallLayout(). */
  fallbackWallLayout(camp) {
    const def = camp?.defense;
    const level = def?.wallLevel ?? camp?.levels?.wall ?? 0;
    const stage = level >= 8 ? 8 : level >= 4 ? 4 : level >= 1 ? 1 : 0;
    const apothem = def?.radius ?? 360;
    const cx = camp?.x ?? CAMP_POINT.x;
    const cy = camp?.y ?? CAMP_POINT.y;
    const verts = def?.octagonVertices ? def.octagonVertices(apothem).map((v) => ({ x: v.x, y: v.y })) : null;
    const broken = level >= 1 && (def?.wallHp ?? 1) <= 0;
    return {
      level,
      stage,
      standing: level >= 1 && !broken,
      broken,
      centerX: cx,
      centerY: cy,
      apothem,
      vertices: verts,
      gate: { x: cx, y: cy + apothem, halfWidth: 88, hasDoors: Boolean(def?.wallStat?.('gates')), doorOpenRatio: 0 },
      hasMoat: (def?.wallStat?.('moatDamageRatio') ?? 0) > 0,
      moatApothem: apothem + 62,
      hasSpikes: (def?.wallStat?.('spikeDamage') ?? 0) > 0,
      hasElectric: Boolean(def?.electric || (def?.wallStat?.('electricDamage') ?? 0) > 0),
      signPos: { x: cx + 104, y: cy + apothem - 10 }
    };
  }

  /** Fallback de layout das Torres caso CampDefense ainda não exponha getTowerLayout(). */
  fallbackTowerLayout(camp) {
    const def = camp?.defense;
    const level = def?.towerLevel ?? camp?.levels?.tower ?? 0;
    const stage = level >= 8 ? 8 : level >= 4 ? 4 : level >= 1 ? 1 : 0;
    const cx = camp?.x ?? CAMP_POINT.x;
    const cy = camp?.y ?? CAMP_POINT.y;
    const tb = def?.towerBuilding;
    const sprites = tb?.sprites ?? (tb?.sprite ? [tb.sprite] : []);
    const signPos = level === 0 && sprites[0] ? { x: sprites[0].x, y: sprites[0].y } : { x: cx + 195, y: cy + 165 };
    const towers = level >= 1
      ? sprites.map((s, index) => ({ index, x: s.x, y: s.y, hasCannon: level >= 7, archers: 1 }))
      : [];
    return { level, stage, count: towers.length, hasCannon: level >= 7, signPos, towers };
  }

  /** Sincroniza estágios de todos os prédios do acampamento, Muralha 3D (Lv 0..10), Torres 3D (Lv 0..10) e Auxiliares. */
  syncCampBuildings3D(underground) {
    const camp = this.scene.camp;
    if (!camp) return;
    const tex = this.textures3d;

    const removeInteractive = (group) => {
      if (!group) return;
      this.threeScene.remove(group);
      const idx = this.interactiveRoots.indexOf(group);
      if (idx >= 0) this.interactiveRoots.splice(idx, 1);
    };

    // 1. Prédios principais (house, forge, market, farm) e auxiliares físicos (sawmill, mine)
    for (const [key, entry] of this.campMeshes) {
      entry.group.visible = !underground;
      if (underground) continue;
      if (['house', 'forge', 'market', 'farm'].includes(key)) {
        const lvl = camp.levels?.[key] ?? 1;
        const stage = lvl >= 8 ? 8 : lvl >= 4 ? 4 : 1;
        if (stage !== entry.stage) {
          const b = camp.buildings?.[key];
          if (b?.sprite) {
            removeInteractive(entry.group);
            const rebuilt = Meshes.buildCampBuilding3D?.(THREE, key, stage, tex) ?? makeFallbackBox(96, 84, 84);
            rebuilt.position.set(b.sprite.x, 0, b.sprite.y);
            rebuilt.userData = { ...(rebuilt.userData ?? {}), campBuildingKey: key };
            this.threeScene.add(rebuilt);
            this.interactiveRoots.push(rebuilt);
            this.campMeshes.set(key, { group: rebuilt, stage });
          }
        }
      } else if (key === 'sawmill' || key === 'mine') {
        const aux = camp.auxiliaryBuildings?.[key];
        const lvl = camp.auxiliaryLevels?.[key] ?? (aux?.stage ?? 1);
        const stage = lvl >= 8 ? 8 : lvl >= 4 ? 4 : 1;
        if (stage !== entry.stage && aux?.sprite) {
          removeInteractive(entry.group);
          const rebuilt = Meshes.buildCampBuilding3D?.(THREE, key, stage, tex) ?? makeFallbackBox(96, 78, 80);
          rebuilt.position.set(aux.sprite.x, 0, aux.sprite.y);
          rebuilt.userData = { ...(rebuilt.userData ?? {}), campBuildingKey: key };
          this.threeScene.add(rebuilt);
          this.interactiveRoots.push(rebuilt);
          this.campMeshes.set(key, { group: rebuilt, stage });
        }
      }
    }

    // 2. Muralha 3D (Lv 0: placa de obra clicável; Lv 1–10: perímetro octogonal completo com bastiões, portão, tochas e fosso!)
    const wallLayout = camp.getWallLayout?.() ?? camp.defense?.getWallLayout?.() ?? this.fallbackWallLayout(camp);
    const nextWallSig = `${wallLayout.level}|${wallLayout.stage}|${wallLayout.hasMoat ? 1 : 0}|${wallLayout.hasSpikes ? 1 : 0}|${wallLayout.hasElectric ? 1 : 0}|${wallLayout.gate?.hasDoors ? 1 : 0}|${wallLayout.broken ? 1 : 0}`;
    if (nextWallSig !== this.wallSig) {
      this.wallSig = nextWallSig;
      removeInteractive(this.wallGroup);
      this.wallGroup = null;
      if (wallLayout.level >= 1) {
        const wg = Meshes.buildWallPerimeter3D?.(THREE, wallLayout, tex) ?? makeFallbackBox(64, 48, 24, 0x858585);
        wg.userData = { ...(wg.userData ?? {}), campBuildingKey: 'wall' };
        if (wallLayout.broken) wg.scale.y = 0.42;
        this.threeScene.add(wg);
        this.interactiveRoots.push(wg);
        this.wallGroup = wg;
      } else if (wallLayout.signPos) {
        const sign = Meshes.buildBuildSite3D?.(THREE, tex) ?? makeFallbackBox(24, 24, 12, 0x8a4836);
        sign.position.set(wallLayout.signPos.x, 0, wallLayout.signPos.y);
        sign.userData = { ...(sign.userData ?? {}), campBuildingKey: 'wall' };
        this.threeScene.add(sign);
        this.interactiveRoots.push(sign);
        this.wallGroup = sign;
      }
    }
    if (this.wallGroup) this.wallGroup.visible = !underground;

    // 3. Torres de Vigia 3D (Lv 0: placa de obra clicável; Lv 1–10: até 4 torres 3D com canhões e bandeiras!)
    const towerLayout = camp.getTowerLayout?.() ?? camp.defense?.getTowerLayout?.() ?? this.fallbackTowerLayout(camp);
    const nextTowerSig = `${towerLayout.level}|${towerLayout.stage}|${towerLayout.count}|${towerLayout.hasCannon ? 1 : 0}`;
    if (nextTowerSig !== this.towerSig) {
      this.towerSig = nextTowerSig;
      for (const tg of this.towerGroups) removeInteractive(tg);
      this.towerGroups.length = 0;
      if (towerLayout.level >= 1 && towerLayout.towers?.length) {
        for (const t of towerLayout.towers) {
          const tg = Meshes.buildCampBuilding3D?.(THREE, 'tower', towerLayout.stage, tex) ?? makeFallbackBox(48, 92, 48, 0x858585);
          tg.position.set(t.x, 0, t.y);
          tg.userData = { ...(tg.userData ?? {}), campBuildingKey: 'tower' };
          if (tg.userData.cannonMesh) tg.userData.cannonMesh.visible = Boolean(t.hasCannon || towerLayout.hasCannon);
          this.threeScene.add(tg);
          this.interactiveRoots.push(tg);
          this.towerGroups.push(tg);
        }
      } else if (towerLayout.signPos) {
        const sign = Meshes.buildBuildSite3D?.(THREE, tex) ?? makeFallbackBox(24, 24, 12, 0x8a4836);
        sign.position.set(towerLayout.signPos.x, 0, towerLayout.signPos.y);
        sign.userData = { ...(sign.userData ?? {}), campBuildingKey: 'tower' };
        this.threeScene.add(sign);
        this.interactiveRoots.push(sign);
        this.towerGroups.push(sign);
      }
    }
    for (const tg of this.towerGroups) tg.visible = !underground;

    this.lastCampVisualVersion = camp.visualVersion ?? this.lastCampVisualVersion;
    this.campDirty = false;
  }

  /** Atualiza estágios de prédios, muralhas/torres, árvores, rochas e monumentos próximos. */
  syncNearbyStaticMeshes(px, pz) {
    const camp = this.scene.camp;
    const rw = this.scene.regionWorld;
    const underground = Boolean(rw?.underground);
    const tex = this.textures3d;
    const propCull = this.propCullRadius;
    const monumentCull = this.monumentCullRadius;

    // 1. Prédios, Muralha 3D e Torres 3D do acampamento (reconstroi instantaneamente ao evoluir!).
    this.syncCampBuildings3D(underground);
    for (const p of this.plazaPropMeshes) {
      if (p) p.visible = !underground && (!p.userData.unlockRank || p.userData.unlockRank <= this.scene.realmStage);
    }

    // 2. Árvores da floresta do Vale próximas (instanciadas sob demanda e culled fora do raio).
    const trees = this.scene.world?.treeSprites ?? [];
    for (let i = 0; i < trees.length; i += 1) {
      const sprite = trees[i];
      const existing = this.treeMeshMap.get(sprite);
      const near = !underground && sprite?.active && Math.hypot(sprite.x - px, sprite.y - pz) <= propCull;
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
      const near = !underground && sprite?.active && Math.hypot(sprite.x - px, sprite.y - pz) <= propCull * 0.85;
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
          if (Math.hypot(img.x - px, img.y - pz) > propCull) continue;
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
      if (Math.hypot(res.x - px, res.y - pz) > propCull * 0.85) return;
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
        const near = Math.hypot(s.x - px, s.y - pz) <= monumentCull;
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
        const nearVillage = Math.hypot(v.x - px, v.y - pz) <= monumentCull;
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
    // O Phaser redimensiona o canvas ao trocar de texto. Uma textura já
    // enviada à GPU não pode receber uma imagem maior por atualização parcial.
    if (rec && (rec.width !== phaserText.canvas.width || rec.height !== phaserText.canvas.height ||
        rec.tex.image !== phaserText.canvas)) {
      this.threeScene.remove(rec.sprite);
      rec.tex.dispose();
      rec.mat.dispose();
      rec = null;
    }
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
      rec = { sprite, tex, mat, width: phaserText.canvas.width, height: phaserText.canvas.height,
        lastText: '', lastColor: '', lastFrame: 0 };
      this.labelCache.set(phaserText, rec);
    }
    const curColor = String(phaserText.style?.color ?? '');
    if (rec.lastText !== phaserText.text || rec.lastColor !== curColor) {
      rec.tex.needsUpdate = true;
      rec.lastText = phaserText.text;
      rec.lastColor = curColor;
    }
    const res = phaserText.style?.resolution || 2;
    let w = (phaserText.canvas.width / res) * (phaserText.baseScale ?? 0.55) * scaleFactor * 2.2;
    let h = (phaserText.canvas.height / res) * (phaserText.baseScale ?? 0.55) * scaleFactor * 2.2;
    const maxW = 148;
    if (w > maxW) {
      const k = maxW / w;
      w = maxW;
      h *= k;
    }
    rec.sprite.position.set(wx, wy, wz);
    rec.sprite.scale.set(w, h, 1);
    rec.mat.opacity = phaserText.alpha ?? 1;
    rec.sprite.visible = true;
    rec.lastFrame = this.frameCount;
  }

  /** Sincroniza todos os personagens, NPCs, monstros, chefes, dragão 3D articulados, VFX 3D e placas. */
  syncDynamicEntities(yaw, px, pz, timeSec = 0, dt = 0.0167) {
    const scene = this.scene;
    const stepDt = clamp(dt, 0.001, 0.06);
    this.billboardUsed = 0;
    this.shadowDiscUsed = 0;
    this.vfxOrbUsed = 0;
    this.vfxRingUsed = 0;
    if (this.vfxSlashMesh) this.vfxSlashMesh.visible = false;

    // 1. Herói 3D articulado + Equipamentos 3D + Cavalo de Guerra 3D + Mascote 3D
    const player = scene.player;
    const comp = scene.companions;
    if (player?.active && player.visible) {
      const skinId = player.animPrefix || player.sprite?.texture?.key || 'player';
      if (!this.heroRig || this.heroSkinId !== skinId) {
        if (this.heroRig) this.threeScene.remove(this.heroRig);
        this.heroRig = buildHero3DRig(THREE, skinId, this.actorTex);
        this.heroSkinId = skinId;
        this.lastEquipSig = '';
        this.threeScene.add(this.heroRig);
      }
      this.heroRig.visible = true;

      const anim = player.animator;
      const stance = anim?.stance;
      const vx = player.body?.velocity?.x ?? 0;
      const vz = player.body?.velocity?.y ?? 0;
      const speed = Math.hypot(vx, vz);
      const speedRatio = clamp(speed / 130, 0, 1.5);
      const moving = speed > 6;
      const facingX = Number.isFinite(player.facing?.x) ? player.facing.x : (moving ? vx / speed : 0);
      const facingZ = Number.isFinite(player.facing?.y) ? player.facing.y : (moving ? vz / speed : 1);
      const mounted = Boolean(comp?.state?.mounted && comp?.mountSprite?.active);

      const attackTRaw = stance?.attackT;
      const attacking = attackTRaw !== null && attackTRaw !== undefined;
      if (attacking && (this.lastHeroAttackT === null || attackTRaw < this.lastHeroAttackT)) {
        this.heroComboStep = (scene.comboStep || 1)-1;
      }
      this.lastHeroAttackT = attacking ? attackTRaw : null;
      const attackT = attacking ? clamp(attackTRaw / Math.max(1, ATTACK_MS), 0, 1) : 0;

      const tool = stance?.tool ?? null;
      const toolT = tool ? clamp((stance?.toolT ?? 0) / Math.max(1, TOOL_SWING_MS), 0, 1) : 0;
      const armed = Boolean(attacking || stance?.mode === 'armed' || stance?.mode === 'drawing');
      const relic = scene.vale?.flags.blade;
      const weaponLook = relic && !tool ? 'sword' : stance?.handLook ?? anim?.weaponLook ?? null;
      const shieldLook = anim?.shieldLook ?? null;
      const element = relic && !tool ? (relic===1 || relic===3?'fire':relic===4?'lightning':'frost') : anim?.weaponElement ?? null;
      const inHand = Boolean(weaponLook && armed && !tool);
      const onBack = Boolean((anim?.weaponLook || relic) && !inHand);

      const equipSig = `${weaponLook ?? ''}|${shieldLook ?? ''}|${element ?? ''}|${inHand ? 1 : 0}|${onBack ? 1 : 0}`;
      if (equipSig !== this.lastEquipSig) {
        this.lastEquipSig = equipSig;
        updateHeroEquipment3D(this.heroRig, {
          weaponLook: inHand || relic ? weaponLook : anim?.weaponLook ?? weaponLook,
          shieldLook,
          element,
          inHand,
          onBack
        }, this.actorTex, THREE);
      }

      const dodging = (player.dodgeTimer ?? 0) > 0;
      const dodgeT = dodging ? clamp(1 - (player.dodgeTimer / 220), 0, 1) : 0;
      const hurtRaw = stance?.hurtT;
      const hurt = Boolean((hurtRaw !== null && hurtRaw !== undefined) || (anim?.flashMs ?? 0) > 0);
      const hurtT = hurtRaw !== null && hurtRaw !== undefined ? clamp(hurtRaw / Math.max(1, HURT_MS), 0, 1) : (hurt ? 0.45 : 0);

      const heroState = {
        time: timeSec,
        vx,
        vz,
        speed,
        speedRatio,
        facingX,
        facingZ,
        moving,
        dodging,
        dodgeT,
        mounted,
        attacking,
        attackT,
        attackStyle: stance?.style ?? 'slash',
        comboStep: (scene.comboStep || 1)-1,
        charged: scene.time.now < scene.chargedUntil,
        armed,
        tool,
        toolT,
        blocking: (anim?.blockMs ?? 0) > 0,
        parried: Boolean(anim?.blockParried),
        hurt,
        hurtT
      };

      let heroBaseY = 0;
      if (mounted) {
        if (!this.horseRig) {
          this.horseRig = buildHorse3DRig(THREE, this.actorTex);
          this.threeScene.add(this.horseRig);
        }
        this.horseRig.visible = true;
        this.horseRig.position.set(player.x, 0, player.y);
        animateHorse3D(this.horseRig, {
          time: timeSec,
          vx,
          vz,
          speed,
          speedRatio,
          facingX,
          facingZ,
          moving,
          galloping: speed > 92
        }, stepDt);
        heroBaseY = this.horseRig.userData?.saddleY ?? 34;
        this.placeShadowDisc(player.x, player.y, 26);
      } else {
        if (this.horseRig) this.horseRig.visible = false;
        this.placeShadowDisc(player.x, player.y, 16);
      }

      this.heroRig.position.set(player.x, heroBaseY, player.y);
      animateHero3D(this.heroRig, heroState, stepDt);

      // Arco de corte 3D volumétrico durante o combo de espada do herói!
      if (this.vfxSlashMesh && attacking && attackT > 0.14 && attackT < 0.86) {
        const swingProg = (attackT - 0.14) / 0.72;
        const baseYaw = Math.atan2(facingX, facingZ);
        const dirSign = this.heroComboStep === 1 ? -1 : 1;
        const slashColor = ELEMENT_SLASH_COLORS[element] ?? 0xe6f2ff;
        this.vfxSlashMat.color.setHex(slashColor);
        this.vfxSlashMat.opacity = Math.sin(swingProg * Math.PI) * 0.85;
        this.vfxSlashMesh.position.set(
          player.x + facingX * 14,
          heroBaseY + 26,
          player.y + facingZ * 14
        );
        this.vfxSlashMesh.rotation.set(
          this.heroComboStep === 2 ? 0.55 : 0.16,
          baseYaw - Math.PI * 0.5 + (swingProg - 0.5) * 1.15 * dirSign,
          this.heroComboStep === 2 ? 0.25 : -0.18 * dirSign
        );
        const s = 0.85 + Math.sin(swingProg * Math.PI) * 0.35;
        this.vfxSlashMesh.scale.set(s, 1, s);
        this.vfxSlashMesh.visible = true;
      }

      if (scene.achievements?.titleText?.visible) {
        this.placeLabel(scene.achievements.titleText, player.x, heroBaseY + 66, player.y, 0.5);
      }
    } else {
      if (this.heroRig) this.heroRig.visible = false;
      if (this.horseRig) this.horseRig.visible = false;
    }

    // Mascote companheiro 3D articulado
    if (comp?.petSprite?.active && comp.petSprite.visible) {
      const petId = comp.petId || 'wolfpup';
      if (!this.petRig || this.petRigId !== petId) {
        if (this.petRig) this.threeScene.remove(this.petRig);
        this.petRig = buildAnimal3DRig(THREE, petId, this.actorTex);
        this.petRigId = petId;
        this.petLastX = comp.petSprite.x;
        this.petLastZ = comp.petSprite.y;
        this.threeScene.add(this.petRig);
      }
      const ptx = comp.petSprite.x;
      const ptz = comp.petSprite.y;
      const pvx = Number.isFinite(this.petLastX) ? (ptx - this.petLastX) / stepDt : 0;
      const pvz = Number.isFinite(this.petLastZ) ? (ptz - this.petLastZ) / stepDt : 0;
      this.petLastX = ptx;
      this.petLastZ = ptz;
      const pspeed = Math.hypot(pvx, pvz);
      const pmoving = pspeed > 5;
      const isFly = FLYING_ANIMALS.has(petId);
      this.petRig.visible = true;
      this.petRig.position.set(ptx, isFly ? 12 : 0, ptz);
      animateAnimal3D(this.petRig, {
        time: timeSec,
        vx: pvx,
        vz: pvz,
        speed: pspeed,
        speedRatio: clamp(pspeed / 110, 0, 1.4),
        facingX: pmoving ? pvx / pspeed : (px - ptx),
        facingZ: pmoving ? pvz / pspeed : (pz - ptz),
        moving: pmoving,
        hopping: HOPPING_ANIMALS.has(petId),
        flying: isFly
      }, stepDt);
      this.placeShadowDisc(ptx, ptz, 10);
    } else if (this.petRig) {
      this.petRig.visible = false;
    }

    // 2. NPCs vivos da Praça 3D articulados (Boticária Lívia, Lina Mercadora; Marco Rúnico já é o portal 3D)
    const propCull = this.propCullRadius;
    const monumentCull = this.monumentCullRadius;
    for (const npc of scene.camp?.plazaNpcs ?? []) {
      const isHumanNpc = npc.sprite?.type === 'Sprite' && npc.sprite.visible;
      if (isHumanNpc && !scene.regionWorld?.underground && Math.hypot(npc.x - px, npc.y - pz) <= propCull) {
        const npcId = resolveNpcRigId(npc.id, npc.sprite?.texture?.key);
        const rec = this.ensureNpcRig(npc, npcId, npc.x, npc.y, { plazaNpcId: npc.id });
        const distP = Math.hypot(px - npc.x, pz - npc.y);
        const nearPlayer = distP < 170;
        rec.rig.position.set(npc.x, 0, npc.y);
        animateNpc3D(rec.rig, {
          time: timeSec,
          vx: 0,
          vz: 0,
          speed: 0,
          speedRatio: 0,
          facingX: nearPlayer ? (px - npc.x) : 0,
          facingZ: nearPlayer ? (pz - npc.y) : 1,
          moving: false,
          talking: distP < 86,
          nearPlayer,
          hurt: false
        }, stepDt);
        this.placeShadowDisc(npc.x, npc.y, 14);
      }
      if (npc.label?.visible && scene.ui?.bossBar?.hidden!==false) this.placeLabel(npc.label, npc.x, npc.sprite?.type === 'Sprite' ? 62 : 76, npc.y, 0.58);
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

    // 4. NPCs 3D articulados e Locais de Missão da Campanha (Vigia, Curandeira, Ferreiro, Aurelian, etc.)
    for (const [idKey, npc] of scene.campaign?.npcs?.entries?.() ?? []) {
      const s = npc.sprite;
      if (!s?.active || !s.visible) continue;
      if (Math.hypot(s.x - px, s.y - pz) > propCull) continue;
      const npcId = resolveNpcRigId(npc.def?.id ?? idKey, s.texture?.key);
      const rec = this.ensureNpcRig(npc, npcId, s.x, s.y);
      const vx = (s.x - rec.lastX) / stepDt;
      const vz = (s.y - rec.lastZ) / stepDt;
      rec.lastX = s.x;
      rec.lastZ = s.y;
      const speed = Math.hypot(vx, vz);
      const moving = speed > 5;
      const distP = Math.hypot(px - s.x, pz - s.y);
      const nearPlayer = distP < 180;
      rec.rig.position.set(s.x, 0, s.y);
      animateNpc3D(rec.rig, {
        time: timeSec,
        vx,
        vz,
        speed,
        speedRatio: clamp(speed / 90, 0, 1.3),
        facingX: moving ? vx : (nearPlayer ? px - s.x : 0),
        facingZ: moving ? vz : (nearPlayer ? pz - s.y : 1),
        moving,
        talking: distP < 90,
        nearPlayer,
        hurt: false
      }, stepDt);
      this.placeShadowDisc(s.x, s.y, 14);
      if (npc.label?.visible && scene.ui?.bossBar?.hidden!==false) this.placeLabel(npc.label, s.x, 64, s.y, 0.58);
      if (npc.marker?.visible) {
        const bob = Math.abs(Math.sin(this.frameCount * 0.08)) * 5;
        this.placeLabel(npc.marker, s.x, 78 + bob, s.y, 0.72);
      }
    }
    for (const site of scene.campaign?.sites?.values?.() ?? []) {
      const ax = site.sprite?.x ?? site.def?.x;
      const ay = site.sprite?.y ?? site.def?.y;
      if (!Number.isFinite(ax) || Math.hypot(ax - px, ay - pz) > propCull) continue;
      if (site.sprite?.active && site.sprite.visible) {
        this.placeShadowDisc(ax, ay, 14);
        this.placeBillboard(site.sprite, ax, 0, ay, yaw);
      }
      if (site.label?.visible && scene.ui?.bossBar?.hidden!==false) this.placeLabel(site.label, ax, 52, ay, 0.56);
      if (site.marker?.visible && scene.ui?.bossBar?.hidden!==false) this.placeLabel(site.marker, ax, 66, ay, 0.7);
    }

    // 5. Moradores andantes 3D (Villagers) + animais da fazenda 3D (Camp.animals)
    for (const v of scene.villagers?.villagers?.values?.() ?? []) {
      const c = v.container;
      if (!c?.active || !c.visible || !v.sprite) continue;
      if (Math.hypot(c.x - px, c.y - pz) > propCull) continue;
      const npcId = resolveNpcRigId(v.def?.id, v.sprite?.texture?.key);
      const rec = this.ensureNpcRig(v, npcId, c.x, c.y);
      const vx = c.body?.velocity?.x ?? ((c.x - rec.lastX) / stepDt);
      const vz = c.body?.velocity?.y ?? ((c.y - rec.lastZ) / stepDt);
      rec.lastX = c.x;
      rec.lastZ = c.y;
      const speed = Math.hypot(vx, vz);
      const moving = speed > 4;
      const distP = Math.hypot(px - c.x, pz - c.y);
      const nearPlayer = distP < 150;
      if (moving) { rec.fx = vx; rec.fz = vz; }
      rec.rig.position.set(c.x, 0, c.y);
      animateNpc3D(rec.rig, {
        time: timeSec,
        vx,
        vz,
        speed,
        speedRatio: clamp(speed / 72, 0, 1.25),
        facingX: moving ? vx : (nearPlayer ? px - c.x : rec.fx),
        facingZ: moving ? vz : (nearPlayer ? pz - c.y : rec.fz),
        moving,
        talking: (v.bubbleMs ?? 0) > 0,
        nearPlayer,
        hurt: false
      }, stepDt);
      this.placeShadowDisc(c.x, c.y, 13);
      if (v.bubble?.visible) this.placeLabel(v.bubble, c.x, 66, c.y, 0.58);
    }
    const farmAnimals = scene.camp?.animals ?? scene.camp?.pen?.animals ?? [];
    for (const animal of farmAnimals) {
      const s = animal?.sprite ?? animal;
      if (!s?.active || !s.visible) continue;
      if (scene.regionWorld?.underground || Math.hypot(s.x - px, s.y - pz) > propCull) continue;
      const aType = animal?.type || 'sheep';
      const rec = this.ensureAnimalRig(animal, aType, s.x, s.y);
      const vx = (s.x - rec.lastX) / stepDt;
      const vz = (s.y - rec.lastZ) / stepDt;
      rec.lastX = s.x;
      rec.lastZ = s.y;
      const speed = Math.hypot(vx, vz);
      const moving = speed > 3;
      if (moving) { rec.fx = vx; rec.fz = vz; }
      rec.rig.position.set(s.x, 0, s.y);
      animateAnimal3D(rec.rig, {
        time: timeSec,
        vx,
        vz,
        speed,
        speedRatio: clamp(speed / 55, 0, 1.3),
        facingX: rec.fx,
        facingZ: rec.fz,
        moving,
        hopping: HOPPING_ANIMALS.has(aType),
        flying: FLYING_ANIMALS.has(aType)
      }, stepDt);
      this.placeShadowDisc(s.x, s.y, aType === 'cow' ? 16 : 11);
    }

    // 6. NPCs de vilas de bioma e viajantes de estrada 3D (RegionWorld)
    for (const f of scene.regionWorld?.features ?? []) {
      if (!f?.sprite?.active || !f.sprite.visible) continue;
      if (Math.hypot(f.x - px, f.y - pz) > propCull) continue;
      if (f.type === 'villager' || f.type === 'npc') {
        const npcId = resolveNpcRigId(f.npcId ?? f.id, f.sprite?.texture?.key);
        const rec = this.ensureNpcRig(f, npcId, f.x, f.y);
        const distP = Math.hypot(px - f.x, pz - f.y);
        rec.rig.position.set(f.x, 0, f.y);
        animateNpc3D(rec.rig, {
          time: timeSec,
          vx: 0,
          vz: 0,
          speed: 0,
          speedRatio: 0,
          facingX: distP < 190 ? px - f.x : 0,
          facingZ: distP < 190 ? pz - f.y : 1,
          moving: false,
          talking: distP < 86,
          nearPlayer: distP < 190,
          hurt: false
        }, stepDt);
        this.placeShadowDisc(f.x, f.y, 13);
      } else if (f.type === 'chest' || f.type === 'bed' || f.type === 'rune' || f.type === 'runestone' || f.type === 'dock') {
        this.placeShadowDisc(f.x, f.y, 13);
        this.placeBillboard(f.sprite, f.x, 0, f.y, yaw);
      }
      if (f.label?.visible) this.placeLabel(f.label, f.x, 60, f.y, 0.55);
    }
    for (const tr of scene.regionWorld?.travelers ?? []) {
      const s = tr?.sprite;
      if (!s?.active || !s.visible) continue;
      if (Math.hypot(s.x - px, s.y - pz) > propCull) continue;
      const npcId = resolveNpcRigId(tr.rigId ?? tr.id ?? 'mercador', s.texture?.key);
      const rec = this.ensureNpcRig(tr, npcId, s.x, s.y);
      const vx = (s.x - rec.lastX) / stepDt;
      const vz = (s.y - rec.lastZ) / stepDt;
      rec.lastX = s.x;
      rec.lastZ = s.y;
      const speed = Math.hypot(vx, vz);
      const moving = speed > 3;
      if (moving) { rec.fx = vx; rec.fz = vz; }
      rec.rig.position.set(s.x, 0, s.y);
      animateNpc3D(rec.rig, {
        time: timeSec,
        vx,
        vz,
        speed,
        speedRatio: clamp(speed / 70, 0, 1.25),
        facingX: !moving && tr.greeted ? px-s.x : rec.fx,
        facingZ: !moving && tr.greeted ? pz-s.y : rec.fz,
        moving,
        talking: !moving && Boolean(tr.activity) && tr.activity!=='descansando',
        nearPlayer: Math.hypot(px - s.x, pz - s.y) < 160,
        hurt: false
      }, stepDt);
      this.placeShadowDisc(s.x, s.y, 13);
      if (s.hintLabel?.visible) this.placeLabel(s.hintLabel,s.x,67,s.y,.62);
    }

    // 7. Todos os 65 Monstros e Chefes em 3D Articulado (Enemies + BiomeBoss)
    const syncMonsterActor = (actor, isBossActor = false) => {
      if (!actor?.active || actor.dead || !actor.visible) return;
      const isBoss=Boolean(isBossActor || actor.isBoss || actor.isQuestBoss || actor.isRegionBoss || actor.isArenaBoss && actor.definition?.boss);
      const maxRange = isBoss ? monumentCull : propCull;
      if (Math.hypot(actor.x - px, actor.y - pz) > maxRange) return;

      const rawKind=bossKind(actor);
      const isElite = Boolean(actor.isElite);
      const rec = this.ensureMonsterRig(actor, rawKind, isElite, isBoss);
      if (actor.titanId && !rec.enlarged) {
        rec.rig.scale.multiplyScalar(1.55);
        rec.enlarged = true;
      }

      const vx = actor.body?.velocity?.x ?? ((actor.x - rec.lastX) / stepDt);
      const vz = actor.body?.velocity?.y ?? ((actor.y - rec.lastZ) / stepDt);
      rec.lastX = actor.x;
      rec.lastZ = actor.y;
      const speed = Math.hypot(vx, vz);
      const baseSpd = Math.max(40, actor.baseSpeed || actor.speed || 80);
      const speedRatio = clamp(speed / baseSpd, 0, 1.5);
      const moving = speed > 6;

      const telegraphing = isBossActor
        ? actor.stage === 'telegraph'
        : Boolean(actor.windupKind && (actor.windupMs ?? 0) > 0);
      const telegraphT = isBossActor
        ? (telegraphing && actor.telegraphTotal > 0 ? clamp(1 - (actor.timer / actor.telegraphTotal), 0, 1) : 0)
        : (telegraphing && actor.windupTotalMs > 0 ? clamp(1 - (actor.windupMs / actor.windupTotalMs), 0, 1) : 0);

      const attacking = isBossActor
        ? actor.stage === 'active'
        : (actor.attackPoseMs ?? 0) > 0;
      const attackT = isBossActor
        ? (attacking ? clamp(1 - ((actor.timer ?? 0) / Math.max(1, actor.activeDuration || 450)), 0, 1) : 0)
        : (attacking ? clamp(1 - ((actor.attackPoseMs ?? 0) / Math.max(1, actor.attackPoseTotalMs || 280)), 0, 1) : 0);

      let fx = rec.fx;
      let fz = rec.fz;
      if (telegraphing && Number.isFinite(actor.windupAngle)) {
        fx = Math.cos(actor.windupAngle);
        fz = Math.sin(actor.windupAngle);
      } else if (isBossActor && telegraphing && Number.isFinite(actor.chargeAngle)) {
        fx = Math.cos(actor.chargeAngle);
        fz = Math.sin(actor.chargeAngle);
      } else if (moving) {
        fx = vx / speed;
        fz = vz / speed;
      } else if (Math.hypot(px - actor.x, pz - actor.y) < 380) {
        fx = px - actor.x;
        fz = pz - actor.y;
      }
      rec.fx = fx;
      rec.fz = fz;

      const hurt = Boolean(actor.flashingHit || (actor.hurtMs ?? 0) > 0);
      rec.rig.position.set(actor.x, 0, actor.y);
      animateMonster3D(rec.rig, {
        time: timeSec,
        vx,
        vz,
        speed,
        speedRatio,
        facingX: fx,
        facingZ: fz,
        moving,
        telegraphing,
        telegraphT,
        attacking,
        attackT,
        hurt,
        hurtT: hurt ? 0.5 : 0,
        enraged: isBoss ? isFurious(actor) : Boolean(actor.enraged),
        dead: Boolean(actor.dead),
        isBoss,
        isElite
      }, stepDt);

      const radius = isBoss ? 44 : isElite ? 22 : 16;
      if (isBoss && !actor.dead) {
        for (let j = 0; j < 3 && actor.health <= actor.maxHealth * (0.75 - j * 0.25); j++) {
          const angle = timeSec * 1.8 + j * 2.094;
          this.placeVolumetricOrb(actor.x + Math.cos(angle)*47, 30 + 14*Math.sin(angle*2),
            actor.y + Math.sin(angle)*47, 5, {color:0xff913e, opacity:0.85, spin:angle});
        }
      }
      this.placeShadowDisc(actor.x, actor.y, radius, isBoss ? 0.54 : 0.42);
      if (telegraphing) {
        const ringR = (isBoss ? 58 : isElite ? 34 : 26) * (0.7 + telegraphT * 0.45);
        this.placeVolumetricRing(actor.x, actor.y, ringR, {
          color: (isBoss ? isFurious(actor) : actor.enraged) ? 0xff3b2f : 0xff9224,
          opacity: 0.42 + telegraphT * 0.4
        });
      } else if (isElite && actor.auraColor != null) {
        this.placeVolumetricRing(actor.x, actor.y, 24, {
          color: actor.auraColor,
          opacity: 0.36
        });
      }

      const eliteLabel = scene.eliteLabels?.get?.(actor);
      if (eliteLabel?.visible) {
        const topH = (rec.rig.userData?.baseH ?? (isBoss ? 108 : isElite ? 64 : 52)) + 16;
        this.placeLabel(eliteLabel, actor.x, topH, actor.y, 0.28);
      }
    };

    for (const mark of scene.regionWorld?.bossFight?.telegraphs ?? []) {
      this.placeVolumetricRing(mark.x, mark.y, mark.radius, {
        color:mark.color, opacity:0.45 + 0.5 * (1 - mark.ms / mark.total)
      });
    }
    for (const enemy of scene.enemies ?? []) syncMonsterActor(enemy, false);
    if (scene.boss) syncMonsterActor(scene.boss, true);

    // 8. Baús / Mochilas de morte / Pickups 3D (XP & moedas) / Projéteis 3D
    for (const bag of scene.deathBackpacks?.backpacks ?? []) {
      if (!bag?.sprite?.active || !bag.sprite.visible) continue;
      if (Math.hypot(bag.x - px, bag.y - pz) > propCull) continue;
      this.placeShadowDisc(bag.x, bag.y, 12);
      this.placeBillboard(bag.sprite, bag.x, 0, bag.y, yaw);
      if (bag.hint?.visible) this.placeLabel(bag.hint, bag.x, 34, bag.y, 0.55);
    }
    for (const xp of scene.experiencePickups?.pickups ?? []) {
      const s = xp?.sprite;
      if (!s?.active || !s.visible || Math.hypot(s.x - px, s.y - pz) > propCull) continue;
      this.placeVolumetricOrb(s.x, 10 + Math.sin(timeSec * 6 + s.x) * 3, s.y, 4.4, {
        color: 0x62f295, opacity: 0.92, additive: true, spin: timeSec * 4
      });
    }
    for (const coin of scene.coinPickups?.pickups ?? []) {
      const s = coin?.sprite;
      if (!s?.active || !s.visible || Math.hypot(s.x - px, s.y - pz) > propCull) continue;
      this.placeVolumetricOrb(s.x, 9 + Math.sin(timeSec * 7 + s.y) * 2.5, s.y, 4.2, {
        color: 0xffd54a, opacity: 0.96, additive: false, spin: timeSec * 5.5
      });
    }
    for (const proj of scene.enemyProjectiles?.list ?? []) {
      const s = proj?.image;
      if (!s?.active || !s.visible || Math.hypot(s.x - px, s.y - pz) > propCull) continue;
      this.placeVolumetricOrb(s.x, 22, s.y, Math.max(4.5, (proj.data?.size ?? 8) * 0.72), {
        color: proj.color ?? 0xff7a22, opacity: 0.95, additive: true, spin: timeSec * 9
      });
    }
    for (const bproj of scene.boss?.projectiles ?? []) {
      const s = bproj?.sprite ?? bproj?.image ?? bproj;
      if (!s?.active || !s.visible || Math.hypot(s.x - px, s.y - pz) > monumentCull) continue;
      this.placeVolumetricOrb(s.x, 24, s.y, 9, {
        color: 0xff6a1a, opacity: 0.95, additive: true, textured: true, spin: timeSec * 7
      });
    }
    if (scene.world?.sharedHint?.visible) {
      const h = scene.world.sharedHint;
      this.placeLabel(h, h.x, 34, h.y + 20, 0.55);
    }

    // 9. Dragão Carmesim 3D Articulado nos céus (Y ≈ 118) + Baforada de Fogo 3D Volumétrica!
    const dragonActive = scene.envDragon?.active;
    const dragonVfxHandled = new Set();
    if (dragonActive?.sprite?.active && dragonActive.sprite.visible) {
      const ds = dragonActive.sprite;
      const dir = dragonActive.fromLeft ? 1 : -1;
      const altitude = 118 + Math.sin(timeSec * 3.8) * 10;
      const sx = dragonActive.shadow?.x ?? ds.x;
      const sz = dragonActive.shadow?.y ?? (ds.y + 135);
      this.placeShadowDisc(sx, sz, 58, 0.36);

      if (!this.skyDragonRig) {
        this.skyDragonRig = buildSkyDragon3DRig(THREE, this.actorTex);
        this.threeScene.add(this.skyDragonRig);
      }
      this.skyDragonRig.visible = true;
      this.skyDragonRig.position.set(ds.x, altitude, ds.y);
      animateSkyDragon3D(this.skyDragonRig, {
        time: timeSec,
        facingX: dir,
        facingZ: 0,
        roaring: Boolean(dragonActive.breathing),
        roarIntensity: dragonActive.breathing ? 1 : 0,
        bankRoll: ds.rotation ?? 0,
        altitude
      }, stepDt);
      this.skyDragonRig.updateMatrixWorld(true);

      // Posição exata da mandíbula 3D aberta para jorrar o fogo volumétrico!
      const mouthNode = this.skyDragonRig.userData?.mouthNode;
      if (mouthNode) {
        mouthNode.getWorldPosition(this.tmpVec3);
      } else {
        this.tmpVec3.set(ds.x + dir * 56, altitude + 4, ds.y);
      }
      const mouthX = this.tmpVec3.x;
      const mouthY = this.tmpVec3.y;
      const mouthZ = this.tmpVec3.z;

      const mf = dragonActive.mouthFlare;
      if (mf?.active && mf.visible) {
        dragonVfxHandled.add(mf);
        const pulse = 1 + Math.sin(timeSec * 24) * 0.22;
        this.placeVolumetricOrb(mouthX, mouthY, mouthZ, 10 * pulse, { color: 0xfff3a8, opacity: 0.95, additive: true, spin: timeSec * 5 });
        this.placeVolumetricOrb(mouthX + dir * 6, mouthY - 2, mouthZ, 16 * pulse, { color: 0xff6e1a, opacity: 0.72, additive: true, textured: true, spin: -timeSec * 4 });
      }
      for (const puff of dragonActive.flames ?? []) {
        const fo = puff?.obj;
        if (!fo?.active || !fo.visible) continue;
        dragonVfxHandled.add(fo);
        const prog = clamp((puff.age ?? 0) / Math.max(1, puff.life ?? 420), 0, 1);
        const fx = mouthX + (fo.x - (dragonActive.mouthFlare?.x ?? ds.x)) * 1.05;
        const fz = mouthZ + (fo.y - (dragonActive.mouthFlare?.y ?? ds.y)) * 0.95;
        const fy = Math.max(8, mouthY - prog * 78 + (puff.kind === 'ember' ? prog * 26 : 0));
        if (puff.kind === 'ember') {
          this.placeVolumetricOrb(fx, fy, fz, 3.2 * (1 - prog * 0.5), {
            color: 0xffeb57,
            opacity: 1 - prog,
            additive: true,
            spin: timeSec * 8 + prog * 6
          });
        } else {
          const rad = (7 + prog * 15) * (puff.kind === 'tongue' ? 0.85 : 1);
          const isSmoke = prog > 0.72;
          const color = isSmoke ? 0x3a2b34 : prog > 0.38 ? 0xe04826 : 0xffb833;
          this.placeVolumetricOrb(fx, fy, fz, rad, {
            color,
            opacity: isSmoke ? (1 - prog) / 0.28 * 0.58 : 0.92 - prog * 0.25,
            additive: !isSmoke,
            textured: !isSmoke,
            spin: timeSec * 4 + prog * 5
          });
        }
      }
    } else if (this.skyDragonRig) {
      this.skyDragonRig.visible = false;
    }

    for (const sprite of scene.vale?.sprites.values() ?? []) {
      if (!sprite.visible || Math.abs(sprite.x-px)>propCull || Math.abs(sprite.y-pz)>propCull) continue;
      if (sprite.valeId==='embers' || sprite===scene.vale.sprites.get('legend')) continue;
      const hover = sprite.valeId==='magpie'?38:sprite.valeId==='blade'?20:0;
      if (sprite.valeId==='doe' || sprite.valeId==='hare' || sprite.valeId==='wolfpup') this.placeShadowDisc(sprite.x,sprite.y,11);
      const floor = sprite.valeId==='river' || sprite.valeId==='ice' || sprite.valeId==='plank' ||
        sprite.valeId==='print' || sprite.valeId==='warning';
      const plane=this.placeBillboard(sprite,sprite.x,floor?1.2:hover,sprite.y,yaw);
      if (floor && plane) plane.rotation.set(-Math.PI/2,0,0);
    }

    // 10. VFX ativos de combate (explosões/impactos volumétricos 3D + números de dano nítidos)
    const children = scene.children?.list ?? [];
    for (let i = 0; i < children.length; i += 1) {
      const obj = children[i];
      if (!obj?.active || !obj.visible || dragonVfxHandled.has(obj)) continue;
      if (obj.depth < OVERLAY_DEPTH + 4050 || obj.depth > OVERLAY_DEPTH + 4400) continue;
      if (Math.hypot(obj.x - px, obj.y - pz) > propCull) continue;
      if (obj.type === 'Text') {
        this.placeLabel(obj, obj.x, 46, obj.y, 0.72);
      } else if ((obj.type === 'Sprite' || obj.type === 'Image') && obj.texture?.key === 'vfx') {
        const fname = String(obj.frame?.name ?? '');
        const tint = (obj.tintTopLeft !== undefined && obj.tintTopLeft !== 0xffffff) ? obj.tintTopLeft : 0xffb84d;
        if (fname.startsWith('ring')) {
          this.placeVolumetricRing(obj.x, obj.y, Math.max(12, 24 * Math.abs(obj.scaleX || 1)), {
            color: tint,
            opacity: (obj.alpha ?? 0.8) * 0.85,
            y: 2.2
          });
        } else if (fname.startsWith('explosion') || fname.startsWith('ember') || fname.startsWith('spark')) {
          this.placeVolumetricOrb(obj.x, 22, obj.y, Math.max(5, 14 * Math.abs(obj.scaleX || 1)), {
            color: tint,
            opacity: obj.alpha ?? 0.9,
            additive: obj.blendMode === 1,
            textured: fname.startsWith('explosion'),
            spin: timeSec * 6 + i
          });
        } else {
          this.placeBillboard(obj, obj.x, 24, obj.y, yaw, {
            additive: obj.blendMode === 1,
            centerOrigin: true,
            depthBias: 2.0
          });
        }
      }
    }

    // Oculta sobras dos pools e limpa rigs 3D de atores removidos/mortos.
    for (let i = this.billboardUsed; i < this.billboardPool.length; i += 1) {
      this.billboardPool[i].mesh.visible = false;
    }
    for (let i = this.shadowDiscUsed; i < this.shadowDiscPool.length; i += 1) {
      this.shadowDiscPool[i].visible = false;
    }
    const forge = this.campMeshes.get('forge')?.group;
    if (forge?.visible && Math.hypot(px-forge.position.x, pz-forge.position.z) < 760) {
      for (let i = 0; i < 5; i++) {
        const age = (timeSec * 0.42 + i / 5) % 1;
        this.placeVolumetricOrb(forge.position.x + 26*forge.scale.x + 20*age,
          86*forge.scale.y + 58*age, forge.position.z - 14*forge.scale.z + 3*Math.sin(age*7),
          5 + 12*age, { color:0xafa6a0, opacity:0.32*(1-age), additive:false, spin:age*3 });
      }
    }
    for (let i = this.vfxOrbUsed; i < this.vfxOrbPool.length; i += 1) {
      this.vfxOrbPool[i].mesh.visible = false;
    }
    for (let i = this.vfxRingUsed; i < this.vfxRingPool.length; i += 1) {
      this.vfxRingPool[i].mesh.visible = false;
    }

    for (const [keyObj, rec] of this.npcRigMap) {
      if (rec.lastFrame !== this.frameCount) {
        const alive = Boolean(keyObj?.sprite?.active || keyObj?.container?.active);
        if (!alive) {
          this.threeScene.remove(rec.rig);
          if (rec.interactive) {
            const idx = this.interactiveRoots.indexOf(rec.rig);
            if (idx >= 0) this.interactiveRoots.splice(idx, 1);
          }
          this.npcRigMap.delete(keyObj);
        } else {
          rec.rig.visible = false;
        }
      }
    }
    for (const [animalKey, rec] of this.animalRigMap) {
      if (rec.lastFrame !== this.frameCount) {
        const alive = Boolean(animalKey?.sprite?.active || animalKey?.active);
        if (!alive) {
          this.threeScene.remove(rec.rig);
          this.animalRigMap.delete(animalKey);
        } else {
          rec.rig.visible = false;
        }
      }
    }
    for (const [enemy, rec] of this.monsterRigMap) {
      if (rec.lastFrame !== this.frameCount) {
        if (!enemy?.active || enemy.dead) {
          this.threeScene.remove(rec.rig);
          this.monsterRigMap.delete(enemy);
        } else {
          rec.rig.visible = false;
        }
      }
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

  /** Atualiza iluminação AAA (ACESFilmic, Golden Hour, Rim Light, FogExp2 por bioma e luzes da vila). */
  updateLighting(timeMs, px, pz) {
    const state = this.scene.timeState ?? { lightLevel: 0, phase: 'day', hour: 10 };
    const underground = Boolean(this.scene.regionWorld?.underground);
    const region = this.scene.regionWorld?.currentRegion?.() ?? 'vale';
    const bio = BIOME_ATMOSPHERE[region] ?? BIOME_ATMOSPHERE.vale;
    const level = clamp(state.lightLevel ?? 0, 0, 1); // 0 = dia, 1 = noite
    const phase = state.phase ?? 'day';
    const isLow = this.quality === 'low';

    if (underground) {
      this.threeScene.background.setHex(0x0d0b16);
      this.threeScene.fog.color.setHex(0x0d0b16);
      this.threeScene.fog.density = 0.00105;
      this.hemiLight.color.setHex(0xb0bcee);
      this.hemiLight.groundColor.setHex(0x655579);
      this.hemiLight.intensity = 1.05;
      this.sunLight.color.setHex(0xa4cbff);
      this.sunLight.intensity = 0.72;
      if (this.rimLight) this.rimLight.intensity = 0;
      this.renderer.toneMappingExposure = 1.18;
      this.billboardLightTint.setHex(0xb8b2cc);
    } else if (level < 0.05) {
      // Dia ensolarado vibrante AAA com neblina atmosférica do bioma!
      this.threeScene.background.setHex(region === 'brasa' ? 0x4a2926 : region === 'gelo' ? 0x9fd8f5 : 0x64b8ec);
      this.threeScene.fog.color.setHex(bio.fogDay);
      this.threeScene.fog.density = region === 'brumas' ? 0.00078 : 0.00046;
      this.hemiLight.color.setHex(0xebf8ff);
      this.hemiLight.groundColor.setHex(0x4d773f);
      this.hemiLight.intensity = 1.02;
      this.sunLight.color.setHex(0xfff4d4);
      this.sunLight.intensity = 1.56;
      if (this.rimLight) {
        this.rimLight.color.setHex(0x94e0ff);
        this.rimLight.intensity = isLow ? 0 : 0.34;
      }
      this.renderer.toneMappingExposure = 1.06;
      this.billboardLightTint.setHex(0xffffff);
    } else if (phase === 'dusk' || phase === 'dawn') {
      // Hora Dourada (Golden Hour / Alvorada rosa-âmbar cinematográfica com sombras longas!)
      const isDawn = phase === 'dawn';
      this.threeScene.background.setHex(isDawn ? 0x8f5b72 : 0x703b4c);
      this.threeScene.fog.color.setHex(bio.fogDusk);
      this.threeScene.fog.density = 0.0006;
      this.hemiLight.color.setHex(isDawn ? 0xffd0b0 : 0xffb885);
      this.hemiLight.groundColor.setHex(0x3f2d38);
      this.hemiLight.intensity = 0.78 - level * 0.22;
      this.sunLight.color.setHex(isDawn ? 0xffba78 : 0xff8c42);
      const horizon = Math.sin(level * Math.PI);
      this.sunLight.intensity = 1.32 - level * 0.48 + horizon*0.12;
      this.threeScene.fog.color.lerp(this.sunLight.color,0.18*horizon);
      if (this.rimLight) {
        this.rimLight.color.setHex(isDawn ? 0xffd5a8 : 0xc28cff);
        this.rimLight.intensity = isLow ? 0 : 0.28;
      }
      this.renderer.toneMappingExposure = 1.12;
      this.billboardLightTint.setHex(0xffe7d2);
    } else {
      // Noite enluarada AAA: céu índigo profundo + luzes quentes douradas na vila!
      this.threeScene.background.setHex(0x0f1229);
      this.threeScene.fog.color.setHex(bio.fogNight);
      this.threeScene.fog.density = 0.00066;
      this.hemiLight.color.setHex(0x6e8ae0);
      this.hemiLight.groundColor.setHex(0x181930);
      this.hemiLight.intensity = 0.78;
      this.sunLight.color.setHex(0x88a8f5);
      this.sunLight.intensity = 0.69;
      if (this.rimLight) {
        this.rimLight.color.setHex(0x6ea6ff);
        this.rimLight.intensity = isLow ? 0 : 0.36;
      }
      this.renderer.toneMappingExposure = 1.09;
      this.billboardLightTint.setHex(0xd4dcff);
    }

    // Posiciona o sol seguindo o jogador em passos de 4 px (sombras mais longas na Golden Hour!).
    const snapX = Math.round(px / 4) * 4;
    const snapZ = Math.round(pz / 4) * 4;
    const hour = state.hour ?? 10;
    const sunAngle = ((hour - 6) / 12) * Math.PI;
    const sunOffX = -Math.cos(clamp(sunAngle, 0.22, Math.PI - 0.22)) * 460;
    const sunElev = (phase === 'dusk' || phase === 'dawn') ? 340 : 520;
    this.sunLight.position.set(snapX + sunOffX - 180, sunElev, snapZ + 260);
    this.sunLight.target.position.set(snapX, 0, snapZ);
    this.sunLight.target.updateMatrixWorld();

    // Tremulação quente de fogueira, lampiões e portal.
    const t = timeMs / 1000;
    for (const p of this.pointLights) {
      p.light.visible = !underground && !this.scene.vale?.dark;
      if (underground) continue;
      const flick = 1 + 0.1 * Math.sin(t * 7.8 + p.seed) + 0.05 * Math.sin(t * 19.3 + p.seed * 2);
      p.light.intensity = (p.baseDay + (p.baseNight - p.baseDay) * level) * flick;
    }

    // Tocha / aura do jogador à noite ou em caverna.
    const torchOn = (this.scene.player?.torchTimer ?? 0) > 0;
    this.playerTorchLight.position.set(px, 34, pz);
    this.playerTorchLight.intensity = underground ? 365 : torchOn ? 330 : level * 180;
    this.playerTorchLight.distance = torchOn ? 350 : 240;
  }

  /** Animação AAA de mundo vivo: vento em árvores/bandeiras, portas da muralha, fosso, halos volumétricos e partículas 3D! */
  animateTree(mesh, px, pz, wind) {
    const { x, z } = this.camera.position;
    const dx = mesh.position.x - px, dz = mesh.position.z - pz;
    const near = dx * dx + dz * dz < 240 * 240;
    const fade = near && treeInSight(dx, dz, x - px, z - pz, this.camera.position.y - 16);
    const push = near ? Math.max(0, 1 - Math.hypot(dx, dz) / 62) : 0;
    mesh.rotation.z = wind - dx * push * .005;
    mesh.rotation.x = dz * push * .005;
    if (Boolean(mesh.userData.occluded) === fade) return;
    mesh.userData.occluded = fade;
    mesh.traverse(child => {
      if (!child.isMesh) return;
      if (!fade) {
        if (child.userData.opaque) child.material = child.userData.opaque;
        return;
      }
      child.userData.opaque = child.material;
      const translucent = original => {
        if (!this.foliageMaterials.has(original)) {
          const mat = original.clone();
          mat.transparent = true;
          mat.depthWrite = false;
          mat.opacity = original.opacity * .22;
          this.foliageMaterials.set(original, mat);
        }
        return this.foliageMaterials.get(original);
      };
      child.material = Array.isArray(child.material) ? child.material.map(translucent) : translucent(child.material);
    });
  }

  animateProps(timeMs, dt, px, pz) {
    const t = timeMs / 1000;
    const state = this.scene.timeState ?? { lightLevel: 0, phase: 'day' };
    const level = clamp(state.lightLevel ?? 0, 0, 1);
    const underground = Boolean(this.scene.regionWorld?.underground);
    const region = this.scene.regionWorld?.currentRegion?.() ?? 'vale';
    const bio = BIOME_ATMOSPHERE[region] ?? BIOME_ATMOSPHERE.vale;
    const haloBoost = 0.22 + level * 0.65;
    this.glowUsed = 0;

    // 1. Praça da vila: fogueira, portal rúnico, lampiões + halos volumétricos quentes!
    for (const group of this.plazaPropMeshes) {
      if (!group?.visible) continue;
      const anim = group.userData?.anim;
      const flames = group.userData?.flameGroup ?? group.userData?.flames;
      if (anim === 'campfire' && flames) {
        flames.visible = !this.scene.vale?.dark;
        if (!flames.visible) continue;
        flames.scale.set(1 + Math.sin(t * 11) * 0.07, 1 + Math.sin(t * 15.5) * 0.14, 1 + Math.cos(t * 12) * 0.07);
        flames.rotation.y = t * 1.4;
        this.placeGlowHalo(group.position.x, 22, group.position.z, 54 + Math.sin(t * 9) * 4, 0xff9a3c, haloBoost * 0.82);
      } else if (anim === 'lantern' && !this.scene.vale?.dark) {
        this.placeGlowHalo(group.position.x, 52, group.position.z, 34 + Math.sin(t * 6 + group.position.x) * 3, 0xffcb68, haloBoost * 0.72);
      }
      const core = group.userData?.portalCore;
      if (core?.material) {
        core.material.opacity = 0.72 + Math.sin(t * 3.8) * 0.16;
        this.placeGlowHalo(group.position.x, 46, group.position.z, 64 + Math.sin(t * 3.8) * 6, 0xffdf6b, 0.35 + level * 0.45);
      }
      const glow = group.userData?.glowMesh;
      if (glow) {
        const s = 1 + Math.sin(t * 5.2 + (group.position.x * 0.03)) * 0.05;
        glow.scale.setScalar(s);
      }
      if (group.name === 'prop-bunting') {
        group.rotation.z = Math.sin(t * 2.4 + group.position.x * 0.02) * 0.03;
      }
    }

    // 2. Prédios do acampamento (serra girando, moinho, brasa da forja)
    for (const [key, entry] of this.campMeshes) {
      const g = entry?.group;
      if (!g?.visible) continue;
      if (g.userData?.sawBlade) g.userData.sawBlade.rotation.z = -t * 6.5;
      if (g.userData?.windmillSails) g.userData.windmillSails.rotation.z = -t * 1.1;
      if (level > 0.08 && (key === 'house' || key === 'farm')) {
        this.placeGlowHalo(g.position.x, 21, g.position.z + 31, 45, 0xffc579, level*0.48);
      }
      if (key === 'forge') {
        this.placeGlowHalo(g.position.x, 26, g.position.z + 32, 42 + Math.sin(t * 10) * 4, 0xff7a22, 0.25 + level * 0.55);
      }
    }

    // 3. Muralha 3D: bandeiras tremulando ao vento, chamas de tochas/braseiros, fosso brilhante e portas automáticas!
    if (this.wallGroup?.visible) {
      const wd = this.wallGroup.userData;
      if (wd?.banners?.length) {
        for (let i = 0; i < wd.banners.length; i += 1) {
          wd.banners[i].rotation.y = Math.sin(t * 3.6 + i * 1.1) * 0.22;
        }
      }
      if (wd?.flames?.length) {
        for (let i = 0; i < wd.flames.length; i += 1) {
          const f = wd.flames[i];
          f.scale.set(1 + Math.sin(t * 12 + i) * 0.08, 1 + Math.sin(t * 16 + i * 2) * 0.16, 1 + Math.cos(t * 11 + i) * 0.08);
          f.rotation.y = t * 1.6 + i;
        }
      }
      if (wd?.moatMats?.length) {
        for (const m of wd.moatMats) {
          if (m?.map) m.map.offset.x = (t * 0.14) % 1;
        }
      }
      if (wd?.glowPoints?.length && Math.hypot((this.scene.camp?.x ?? px) - px, (this.scene.camp?.y ?? pz) - pz) < 760) {
        for (const gp of wd.glowPoints) {
          this.placeGlowHalo(gp.x, gp.y, gp.z, gp.size + Math.sin(t * 7 + gp.x) * 3, gp.color, haloBoost * 0.72);
        }
      }
      // Portas do portão abrem suavemente quando o herói chega perto (espelhando CampDefense!)
      if (wd?.doorLeft && wd?.doorRight) {
        const layout = this.scene.camp?.getWallLayout?.() ?? this.scene.camp?.defense?.getWallLayout?.();
        let openRatio = layout?.gate?.doorOpenRatio;
        if (!Number.isFinite(openRatio)) {
          const gx = this.scene.camp?.x ?? CAMP_POINT.x;
          const gz = (this.scene.camp?.y ?? CAMP_POINT.y) + (this.scene.camp?.defense?.radius ?? 360);
          openRatio = Math.hypot(px - gx, pz - gz) < 120 ? 1 : 0;
        }
        const slide = openRatio * Math.max(24, (wd.doorBaseX ?? 26) * 1.35);
        wd.doorLeft.position.x = -(wd.doorBaseX ?? 26) - slide;
        wd.doorRight.position.x = (wd.doorBaseX ?? 26) + slide;
      }
    }

    // 4. Torres de Vigia 3D: flâmulas ao vento + halos de lanterna no topo
    for (let i = 0; i < this.towerGroups.length; i += 1) {
      const tg = this.towerGroups[i];
      if (!tg?.visible) continue;
      for (const b of tg.userData?.banners ?? []) {
        b.rotation.y = Math.sin(t * 3.9 + i * 1.4) * 0.24;
      }
      for (const gp of tg.userData?.glowPoints ?? []) {
        this.placeGlowHalo(tg.position.x + gp.x, gp.y, tg.position.z + gp.z, gp.size, gp.color, haloBoost * 0.7);
      }
    }

    // 5. Brisa suave nas árvores 3D próximas (PC AAA + leve no celular)
    const windAmp = this.quality === 'low' ? 0.012 : 0.022;
    for (const mesh of this.treeMeshMap.values()) {
      if (!mesh.visible) continue;
      this.animateTree(mesh, px, pz, Math.sin(t * 1.55 + mesh.position.x * 0.018 + mesh.position.z * 0.014) * windAmp);
    }
    for (const mesh of this.biomePropMeshMap.values()) {
      if (!mesh.visible || !mesh.name?.startsWith('tree-')) continue;
      this.animateTree(mesh, px, pz, Math.sin(t * 1.45 + mesh.position.x * 0.017 + mesh.position.z * 0.015) * windAmp);
    }

    // 6. Partículas 3D ambientes (vaga-lumes à noite, pólen dourado de dia, neve no gelo, brasas no vulcão!)
    if (this.ambientPoints && this.ambientPositions && this.ambientMeta) {
      const mode = underground ? 'ember' : bio.particleMode;
      const color = underground ? 0x8ad6ff : (level > 0.35 ? bio.particleNight : bio.particleDay);
      this.ambientMat.color.setHex(color);
      this.ambientMat.opacity = underground ? 0.36 : mode === 'snow' ? 0.85 : level > 0.35 ? 0.82 : 0.45;
      const pos = this.ambientPositions;
      for (let i = 0; i < this.ambientCount; i += 1) {
        const m = this.ambientMeta[i];
        if (mode === 'snow') {
          m.oy -= 36 * dt * m.speed;
          m.ox += Math.sin(t * 1.6 + m.phase) * 14 * dt;
          if (m.oy < 4) m.oy = 155;
        } else if (mode === 'ember') {
          m.oy += 26 * dt * m.speed;
          m.ox += Math.sin(t * 2.2 + m.phase) * 12 * dt;
          if (m.oy > 155) m.oy = 8;
        } else {
          m.ox += Math.sin(t * 0.7 * m.speed + m.phase) * 9 * dt;
          m.oz += Math.cos(t * 0.65 * m.speed + m.phase) * 9 * dt;
          m.oy += Math.sin(t * 1.4 + m.phase) * 6 * dt;
          if (m.oy < 10) m.oy = 12;
          if (m.oy > 135) m.oy = 130;
        }
        if (m.ox > 390) m.ox -= 780;
        if (m.ox < -390) m.ox += 780;
        if (m.oz > 390) m.oz -= 780;
        if (m.oz < -390) m.oz += 780;
        pos[i * 3] = px + m.ox;
        pos[i * 3 + 1] = m.oy;
        pos[i * 3 + 2] = pz + m.oz;
      }
      this.ambientPoints.geometry.attributes.position.needsUpdate = true;
    }

    // Oculta sobras do pool de halos aditivos
    for (let i = this.glowUsed; i < this.glowPool.length; i += 1) {
      this.glowPool[i].sprite.visible = false;
    }
  }

  /** Atualiza e renderiza um quadro 3D completo sincronizado com GameScene e CameraRig. */
  update(timeMs = 0, delta = 16.67) {
    if (!this.ready || !this.active || this.disposed) return;
    if (this.scene.worldMap?.isOpen) return;

    const paused = this.scene.isUiPaused();
    if (paused && timeMs > 0 && timeMs - this.lastMenuRender < 125) return;
    this.lastMenuRender = paused ? timeMs : -Infinity;
    this.frameCount += 1;
    if (this.qualityPreset === 'auto' && !document.hidden && !paused &&
        sampleFrameTime(this.performanceSample, delta)) this.resize();
    this.billboardLightTint ??= new THREE.Color(0xffffff);
    const player = this.scene.player;
    const px = player?.x ?? CAMP_POINT.x;
    const pz = player?.y ?? CAMP_POINT.y;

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

    const wide=this.scene.ui?.bossBar?.hidden===false;
    this.bossZoom=(this.bossZoom??0)+((wide?1:0)-(this.bossZoom??0))*(1-Math.exp(-5*dt));
    const dist = cameraDistance(this.scene.scale.height, this.scene.cameras.main.zoom, this.scene.zoomLevel);
    const framedDist=dist*(1+.16*this.bossZoom);
    if (this.viewDist !== dist || this.viewAspect !== this.camera.aspect) {
      this.viewDist = dist;
      this.viewAspect = this.camera.aspect;
      this.groundSize = groundSpan(dist*1.16, this.viewAspect, BASE_PITCH_RAD, this.camera.fov, this.groundRecenterDist, TILE);
      this.groundHalf = this.groundSize / 2;
      this.groundCx = NaN;
    }

    // Recalcula o chão 3D apenas quando o herói anda > recenterDist ou entra/sai de caverna.
    const rw = this.scene.regionWorld;
    const needGround = Number.isNaN(this.groundCx) ||
      Math.hypot(this.camTargetX - this.groundCx, this.camTargetZ - this.groundCz) > this.groundRecenterDist ||
      Boolean(rw?.underground) !== this.groundWasUnderground;
    if (needGround) this.redrawGround(this.camTargetX, this.camTargetZ);

    // Sincroniza imediatamente se algum prédio/muralha/torre mudou (ou ~5 Hz ao andar).
    const campVer = this.scene.camp?.visualVersion ?? -1;
    if (this.campDirty || campVer !== this.lastCampVisualVersion) {
      this.staticSyncTimer = 0;
    }
    this.staticSyncTimer -= delta;
    if (this.staticSyncTimer <= 0 || Number.isNaN(this.lastSyncX) || Math.hypot(px - this.lastSyncX, pz - this.lastSyncZ) > 96) {
      this.staticSyncTimer = 220;
      this.lastSyncX = px;
      this.lastSyncZ = pz;
      this.syncNearbyStaticMeshes(px, pz);
      this.waterTileCoords.length=0;
      // Procura só na grade local e reutiliza a geometria dos reflexos.
      const rw=this.scene.regionWorld;
      if (rw && !rw.underground) {
        const ox=Math.floor(px/TILE)*TILE+TILE/2;
        const oz=Math.floor(pz/TILE)*TILE+TILE/2;
        for (let j=-6;j<=6;j++) for (let i=-7;i<=7;i++) {
          const x=ox+i*TILE,z=oz+j*TILE;
          if (rw.terrainAtPoint(x,z)===T.SEA) this.waterTileCoords.push({x,z});
        }
      }
    }
    const glints=Math.min(this.waterTileCoords.length, this.isMobile?10:24);
    for (let i=0;i<Math.max(glints,this.waterShimmerPool.length);i++) {
      let wave=this.waterShimmerPool[i];
      if (i>=glints) { wave.visible=false; continue; }
      if (!wave) {
        wave=new THREE.Mesh(this.waterShimmerGeom,this.waterShimmerMat);
        this.threeScene.add(wave);
        this.waterShimmerPool.push(wave);
      }
      const {x,z}=this.waterTileCoords[Math.floor(i*this.waterTileCoords.length/glints)];
      const phase=timeMs*0.002+x*0.1+z*0.3;
      wave.visible=true;
      wave.position.set(x+Math.cos(phase)*8,0.8,z+Math.sin(phase)*10);
      wave.scale.set(0.34+0.25*Math.sin(phase*1.4),1,0.045);
    }

    // Posiciona a câmera 3D orbital respeitando CameraRig.angle + zoom dos Ajustes + punch de combate.
    const rig = this.scene.cameraRig;
    const yaw = rig?.angle ?? 0;
    const punchX = rig?.punchActive ? rig.punchX * (rig.punchTimer / Math.max(1, rig.punchDuration)) : 0;
    const punchZ = rig?.punchActive ? rig.punchY * (rig.punchTimer / Math.max(1, rig.punchDuration)) : 0;

    orbitCameraPosition(this.camTargetX + punchX, this.camTargetZ + punchZ, yaw, framedDist, BASE_PITCH_RAD, this.camPosTmp);
    this.camera.position.set(this.camPosTmp.x, this.camPosTmp.y, this.camPosTmp.z);
    this.camera.lookAt(this.camTargetX + punchX, 16, this.camTargetZ + punchZ);

    this.updateLighting(timeMs, px, pz);
    this.animateProps(timeMs, dt, px, pz);
    this.syncDynamicEntities(yaw, px, pz, timeMs / 1000, dt);

    if (this.isMobile) {
      this.instances ??= new MobileInstances(THREE, this.threeScene);
      this.instances.draw(this.renderer, this.camera);
    } else this.renderer.render(this.threeScene, this.camera);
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
    this.requestedMode = next;
    if (next === '3d' && !THREE) {
      if (!this.pending3D) {
        this.scene.ui?.showMessage?.('Carregando o modo 3D…');
        this.pending3D = loadThree().then(() => {
          if (!this.disposed && this.requestedMode === '3d') this.setMode('3d', {persist,announce,emit});
        }).catch(() => {
          if (this.disposed || this.requestedMode !== '3d') return;
          this.setMode('2d', {persist,announce:false,emit:false});
          this.scene.ui?.showMessage?.('3D indisponível. Continuando em 2D.');
        }).finally(() => { this.pending3D = null; });
      }
      return '2d';
    }
    // O modo clássico não precisa reservar outro contexto de GPU no carregamento.
    if (next === '3d' && !this.renderer && !this.contextLost) this.initThree();
    const enable3D = next === '3d' && this.ready;
    const changed = !this.hasInitializedMode || next !== this.mode || enable3D !== this.active;
    this.mode = next;
    if (persist) {
      if (this.contextLost) this.resume3D = next === '3d';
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
      this.scene.regionWorld?.clearTerrainCache?.();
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

  /** Alterna ao vivo a qualidade gráfica 3D ('auto' | 'aaa' | 'low') via Ajustes. */
  setQuality(preset = 'auto') {
    const clean = preset === 'aaa' || preset === 'low' ? preset : 'auto';
    this.qualityPreset = clean;
    this.performanceSample = {elapsed:0, frames:0, fast:0, step:2};
    const effective = clean === 'auto' ? (this.isMobile ? 'low' : 'aaa') : clean;
    this.quality = effective;
    const isLow = effective === 'low';
    if(this.renderer)this.renderer.shadowMap.enabled=!isLow && !this.scene.gfx?.simpleShadows;
    this.propCullRadius = isLow ? 640 : 880;
    this.monumentCullRadius = isLow ? 860 : 1100;
    if (this.sunLight) {
      const mapSize = isLow ? 512 : 2048;
      if (this.sunLight.shadow.mapSize.width !== mapSize) {
        this.sunLight.shadow.mapSize.width = mapSize;
        this.sunLight.shadow.mapSize.height = mapSize;
        this.sunLight.shadow.map?.dispose?.();
        this.sunLight.shadow.map = null;
      }
      const d = isLow ? 480 : 680;
      this.sunLight.shadow.camera.left = -d;
      this.sunLight.shadow.camera.right = d;
      this.sunLight.shadow.camera.top = d;
      this.sunLight.shadow.camera.bottom = -d;
      this.sunLight.shadow.camera.updateProjectionMatrix();
    }
    if (this.rimLight) this.rimLight.intensity = isLow ? 0 : 0.34;
    this.resize();
    this.staticSyncTimer = 0;
    return effective;
  }

  resize() {
    if (!this.ready || !this.renderer || !this.camera) return;
    const w = Math.max(1, this.scene.scale.width || window.innerWidth || 960);
    const h = Math.max(1, this.scene.scale.height || window.innerHeight || 640);
    const isLow = this.quality === 'low';
    const ratio = (isLow ? 1 : Math.min(window.devicePixelRatio || 1, 1.5)) *
      (this.qualityPreset === 'auto' ? [0.8, 0.9, 1][this.performanceSample.step] : 1);
    if (ratio !== this.renderer.getPixelRatio()) this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  bindEvents() {
    this.onRenderModeEvent = (event) => {
      const mode = event?.detail?.mode;
      if (mode === '3d' || mode === '2d') this.setMode(mode, { persist: true, announce: true, emit: false });
    };
    this.onGfxQualityEvent = (event) => {
      const q = event?.detail?.quality;
      if (q === 'auto' || q === 'aaa' || q === 'low') this.setQuality(q);
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('lendas:render-mode', this.onRenderModeEvent);
      window.addEventListener('lendas:gfx-quality', this.onGfxQualityEvent);
    }
  }

  destroy() {
    this.disposed = true;
    this.active = false;
    if (typeof window !== 'undefined') {
      window.removeEventListener('lendas:render-mode', this.onRenderModeEvent);
      window.removeEventListener('lendas:gfx-quality', this.onGfxQualityEvent);
    }
    if (this.canvas) {
      if (this.onContextLost) this.canvas.removeEventListener('webglcontextlost', this.onContextLost);
      if (this.onContextRestored) this.canvas.removeEventListener('webglcontextrestored', this.onContextRestored);
    }
    this.instances?.dispose();
    for (const material of this.foliageMaterials.values()) material.dispose();
    this.foliageMaterials.clear();
    this.biomePropMeshMap.clear();
    this.npcRigMap.clear();
    this.animalRigMap.clear();
    this.monsterRigMap.clear();
    this.towerGroups.length = 0;
    this.wallGroup = null;
    for (const entry of this.vfxOrbPool) entry.mat.dispose();
    this.vfxOrbPool.length = 0;
    for (const entry of this.vfxRingPool) entry.mat.dispose();
    this.vfxRingPool.length = 0;
    for (const entry of this.glowPool) entry.mat.dispose();
    this.glowPool.length = 0;
    this.glowTex?.dispose();
    this.ambientPoints?.geometry?.dispose();
    this.ambientMat?.dispose();
    this.waterShimmerGeom?.dispose();
    this.waterShimmerMat?.dispose();
    this.vfxSlashGeom?.dispose();
    this.vfxSlashMat?.dispose();
    this.vfxRingGeom?.dispose();
    for (const tex of this.phaserTexCache.values()) tex.dispose();
    this.phaserTexCache.clear();
    for (const rec of this.labelCache.values()) {
      rec.tex.dispose();
      rec.mat.dispose();
    }
    this.labelCache.clear();
    this.textures3d?.dispose?.();
    this.actorTex?.dispose?.();
    this.groundTex?.dispose();
    this.shadowDiscGeom?.dispose();
    this.shadowDiscMat?.dispose();
    this.renderer?.dispose();
    if (this.canvas) this.canvas.style.display = 'none';
  }
}
