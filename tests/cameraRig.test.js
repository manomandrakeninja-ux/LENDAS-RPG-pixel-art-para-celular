import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CameraRig,
  dioramaLeanRad,
  dioramaScale,
  normalizeDeg,
  normalizeRad,
  projectDepth,
  rotateOffset,
  screenToWorldVec,
  shortestAngleDelta,
  worldToScreenPoint,
  worldToScreenVec
} from '../src/game/CameraRig.js';
import { CAMERA_KEYBINDS, DEFAULT_KEYBINDS, isReservedCode } from '../src/game/Keybinds.js';
import { OVERLAY_DEPTH } from '../src/game/depths.js';
import * as THREE from 'three';
import {
  classifyBiomeProp,
  detectMobileDevice,
  heroAttachmentDepthBias,
  orbitCameraPosition,
  resolveGraphicsQuality,
  resolveInitialRenderMode,
  resolveNpcRigId
} from '../src/game/World3DRenderer.js';
import {
  TEXTURE_3D_NAMES,
  buildBuildSite3D,
  buildCampBuilding3D,
  buildWallPerimeter3D,
  load3DTextures
} from '../src/game/World3DMeshes.js';
import { loadActor3DTextures } from '../src/game/Actor3DTextures.js';
import {
  animateHero3D,
  animateNpc3D,
  buildHero3DRig,
  buildNpc3DRig,
  updateHeroEquipment3D
} from '../src/game/Hero3DRigs.js';
import {
  animateAnimal3D,
  animateHorse3D,
  animateMonster3D,
  animateSkyDragon3D,
  buildAnimal3DRig,
  buildHorse3DRig,
  buildMonster3DRig,
  buildSkyDragon3DRig
} from '../src/game/Monster3DRigs.js';

const approx = (a, b, eps = 1e-4) => assert.ok(Math.abs(a - b) <= eps, `esperado ${a} ≈ ${b}`);

test('cameraRig math: normalização e caminho angular mais curto', () => {
  assert.equal(normalizeDeg(0), 0);
  assert.equal(normalizeDeg(360), 0);
  assert.equal(normalizeDeg(-45), 315);
  assert.equal(normalizeDeg(405), 45);
  approx(normalizeRad(-Math.PI / 2), Math.PI * 1.5);

  // De 315° para 0° deve girar +45° (não -315°).
  approx(shortestAngleDelta((315 * Math.PI) / 180, 0), (45 * Math.PI) / 180);
  // De 0° para 315° deve girar -45°.
  approx(shortestAngleDelta(0, (315 * Math.PI) / 180), (-45 * Math.PI) / 180);
});

test('cameraRig math: screenToWorldVec e worldToScreenVec mantêm "cima" alinhado à tela', () => {
  for (const deg of [0, 45, 90, 135, 180, 225, 270, 315]) {
    const rad = (deg * Math.PI) / 180;
    // "Cima" na tela = (0, -1).
    const world = screenToWorldVec(0, -1, rad);
    const back = worldToScreenVec(world.x, world.y, rad);
    approx(back.x, 0);
    approx(back.y, -1);

    // "Direita" na tela = (1, 0).
    const worldR = screenToWorldVec(1, 0, rad);
    const backR = worldToScreenVec(worldR.x, worldR.y, rad);
    approx(backR.x, 1);
    approx(backR.y, 0);
  }
  // A 90°, "cima" na tela (0, -1) deve mover para (-1, 0) no mundo.
  const up90 = screenToWorldVec(0, -1, Math.PI / 2);
  approx(up90.x, -1);
  approx(up90.y, 0);
});

test('cameraRig math: projectDepth ordena corretamente frente/trás em todos os ângulos', () => {
  // Em 0° equivale exatamente a y + offset.
  assert.equal(projectDepth(500, 300, 0, 10), 310);

  // Em 90°, maior X fica mais abaixo na tela (na frente).
  assert.ok(projectDepth(200, 100, Math.PI / 2) > projectDepth(100, 100, Math.PI / 2));

  // Em 180°, menor Y fica mais abaixo na tela (na frente).
  assert.ok(projectDepth(100, 50, Math.PI) > projectDepth(100, 200, Math.PI));

  // Em 270°, menor X fica mais abaixo na tela (na frente).
  assert.ok(projectDepth(50, 100, Math.PI * 1.5) > projectDepth(200, 100, Math.PI * 1.5));

  // Coerência com worldToScreenPoint: maior projectDepth => maior screenY.
  for (const deg of [0, 45, 90, 135, 180, 270]) {
    const rad = (deg * Math.PI) / 180;
    const p1 = worldToScreenPoint(120, 80, 100, 100, 800, 600, 2, rad);
    const p2 = worldToScreenPoint(80, 140, 100, 100, 800, 600, 2, rad);
    const d1 = projectDepth(120, 80, rad);
    const d2 = projectDepth(80, 140, rad);
    assert.equal(Math.sign(p1.y - p2.y), Math.sign(d1 - d2));
  }
});

test('cameraRig: rotação, eventos, billboard, âncoras e restauração em 0°', () => {
  const listeners = new Map();
  const emitted = [];
  const prevWindow = globalThis.window;
  const prevCustomEvent = globalThis.CustomEvent;
  const prevPerf = globalThis.performance;

  globalThis.CustomEvent = class MockCustomEvent {
    constructor(type, init = {}) {
      this.type = type;
      this.detail = init.detail;
    }
  };
  globalThis.window = {
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      listeners.get(type)?.delete(fn);
    },
    dispatchEvent(event) {
      emitted.push(event);
      for (const fn of listeners.get(event.type) ?? []) fn(event);
    }
  };
  if (!globalThis.performance) globalThis.performance = { now: () => 0 };

  const makeObj = (props) => ({
    active: true,
    visible: true,
    cameraFilter: 0,
    scrollFactorX: 1,
    scrollFactorY: 1,
    rotation: 0,
    x: 0,
    y: 0,
    depth: 0,
    type: 'Sprite',
    setRotation(r) { this.rotation = r; return this; },
    setDepth(d) { this.depth = d; return this; },
    setPosition(x, y) { this.x = x; this.y = y; return this; },
    setSize(w, h) { this.width = w; this.height = h; return this; },
    ...props
  });

  try {
    const tree = makeObj({ x: 100, y: 200, depth: 210, type: 'Sprite' });
    const player = makeObj({ x: 250, y: 200, depth: 230, type: 'Container' });
    const groundLayer = makeObj({
      x: 0, y: 0, depth: -1000, type: 'TilemapLayer',
      cullX: 2, cullY: 2,
      setCullPadding(px, py) { this.cullX = px; this.cullY = py; return this; }
    });
    const shadow = makeObj({ x: 100, y: 200, depth: -998, type: 'Image' });
    const arrow = makeObj({ x: 180, y: 180, depth: 260, rotation: 0.9, type: 'Rectangle' });
    const damageText = makeObj({ x: 250, y: 170, depth: OVERLAY_DEPTH + 4300, type: 'Text' });
    const building = makeObj({ x: 300, y: 300, depth: 310, type: 'Image' });
    const buildingLabel = makeObj({ x: 300, y: 245, depth: 380, type: 'Text' });

    const camera = {
      id: 1,
      rotation: 0,
      zoom: 2,
      width: 800,
      height: 600,
      midPoint: { x: 250, y: 200 },
      followOffset: { x: 0, y: 0 },
      setRotation(r) { this.rotation = r; },
      setFollowOffset(x, y) { this.followOffset = { x, y }; }
    };

    let swooshes = 0;
    const duskTint = makeObj({ x: 0, y: 0, width: 800, height: 600, scrollFactorX: 0, scrollFactorY: 0, type: 'Rectangle' });
    const scene = {
      cameras: { main: camera },
      scale: { width: 800, height: 600 },
      game: { canvas: { addEventListener() {}, removeEventListener() {} } },
      children: { list: [groundLayer, shadow, tree, player, arrow, damageText, building, buildingLabel] },
      camp: { buildings: { house: { sprite: building, label: buildingLabel } } },
      duskTint,
      player,
      audio: { playCameraSwoosh: () => { swooshes += 1; } },
      time: { now: 0 },
      isUiPaused: () => false
    };

    const rig = new CameraRig(scene);
    rig.fitOverlayRects();
    assert.equal(rig.angleDeg, 0);
    // Em 0°, duskTint tem exatamente width/zoom × height/zoom (400×300).
    assert.equal(duskTint.width, 400);
    assert.equal(duskTint.height, 300);

    // Rotacionar +90° via CustomEvent com immediate.
    window.dispatchEvent(new CustomEvent('lendas:camera-rotate', { detail: { deg: 90, immediate: true } }));
    rig.update(16);

    approx(camera.rotation, Math.PI / 2);
    assert.equal(rig.angleDeg, 90);
    assert.equal(swooshes, 1);

    // Sprites/Container/Text foram contra-rotacionados (-90°), chão/sombra/flecha não.
    approx(tree.rotation, -Math.PI / 2);
    approx(player.rotation, -Math.PI / 2);
    approx(damageText.rotation, -Math.PI / 2);
    assert.equal(groundLayer.rotation, 0);
    assert.ok(groundLayer.cullX >= 10 && groundLayer.cullY >= 10, `cullPadding expandido ao girar: ${groundLayer.cullX}x${groundLayer.cullY}`);
    assert.ok(duskTint.width >= 500 && duskTint.height >= 500, `duskTint expandido para diagonal ao girar: ${duskTint.width}x${duskTint.height}`);
    assert.equal(shadow.rotation, 0);
    approx(arrow.rotation, 0.9);

    // A 90°, player (x=250) fica na frente da tree (x=100) apesar de ambos terem y=200!
    assert.ok(player.depth > tree.depth, `player ${player.depth} deveria ficar na frente de tree ${tree.depth} a 90°`);
    // Texto de dano preserva profundidade acima de OVERLAY_DEPTH.
    assert.equal(damageText.depth, OVERLAY_DEPTH + 4300);

    // Rótulo do prédio (offset original (0, -55)) a 90° desloca-se para (-55, 0) no mundo (acima do prédio na tela!).
    const expectedOff = rotateOffset(0, -55, Math.PI / 2);
    approx(buildingLabel.x, building.x + expectedOff.x);
    approx(buildingLabel.y, building.y + expectedOff.y);
    approx(buildingLabel.rotation, -Math.PI / 2);

    // Reset para 0° via CustomEvent restaura rotações e profundidades originais.
    window.dispatchEvent(new CustomEvent('lendas:camera-reset', { detail: { immediate: true } }));
    rig.update(16);
    assert.equal(camera.rotation, 0);
    assert.equal(groundLayer.cullX, 2);
    assert.equal(groundLayer.cullY, 2);
    assert.equal(duskTint.width, 400);
    assert.equal(duskTint.height, 300);
    assert.equal(tree.rotation, 0);
    assert.equal(tree.depth, 210);
    assert.equal(player.rotation, 0);
    assert.equal(player.depth, 230);
    approx(buildingLabel.x, 300);
    approx(buildingLabel.y, 245);

    // Evento lendas:camera-angle foi emitido com { deg, targetDeg, rad, targetRad }.
    const angleEvents = emitted.filter((e) => e.type === 'lendas:camera-angle');
    assert.ok(angleEvents.length >= 2);
    assert.equal(angleEvents.at(-1).detail.deg, 0);

    rig.destroy();
  } finally {
    globalThis.window = prevWindow;
    globalThis.CustomEvent = prevCustomEvent;
    globalThis.performance = prevPerf;
  }
});

test('cameraRig 2.5D diorama: foreshortening vertical e inclinação ancorada nos pés sem drift', () => {
  // Topo (horizonte) levemente menor, centro neutro (1.0), base (primeiro plano) levemente maior.
  assert.ok(dioramaScale(-1) < 1 && dioramaScale(-1) > 0.9);
  assert.equal(dioramaScale(0), 1);
  assert.ok(dioramaScale(1) > 1 && dioramaScale(1) < 1.1);

  // Objetos baixos ou no centro não inclinam; estruturas altas inclinam suavemente para fora.
  assert.equal(dioramaLeanRad(1, 32), 0);
  assert.equal(dioramaLeanRad(0, 140), 0);
  assert.ok(dioramaLeanRad(-1, 150) < 0);
  assert.ok(dioramaLeanRad(1, 150) > 0);
  assert.ok(Math.abs(dioramaLeanRad(1, 150)) <= 0.04);

  const prevWindow = globalThis.window;
  const prevCustomEvent = globalThis.CustomEvent;
  globalThis.CustomEvent = class MockCustomEvent { constructor(type, init = {}) { this.type = type; this.detail = init.detail; } };
  globalThis.window = { addEventListener() {}, removeEventListener() {}, dispatchEvent() {} };

  try {
    const makeTall = (x, y) => ({
      active: true, visible: true, cameraFilter: 0, scrollFactorX: 1, scrollFactorY: 1,
      x, y, depth: y + 10, type: 'Image', originY: 0.9, displayHeight: 140,
      scaleX: 1, scaleY: 1, rotation: 0,
      setScale(sx, sy = sx) { this.scaleX = sx; this.scaleY = sy; return this; },
      setRotation(r) { this.rotation = r; return this; },
      setDepth(d) { this.depth = d; return this; }
    });
    const topLeft = makeTall(120, 120);
    const center = makeTall(250, 200);
    const bottomRight = makeTall(380, 280);
    const camera = {
      id: 1, visible: true, rotation: 0, zoom: 2, width: 800, height: 600,
      midPoint: { x: 250, y: 200 }, setRotation(r) { this.rotation = r; }, setFollowOffset() {}
    };
    const scene = {
      cameras: { main: camera },
      scale: { width: 800, height: 600 },
      game: { canvas: { addEventListener() {}, removeEventListener() {} } },
      children: { list: [topLeft, center, bottomRight] },
      isUiPaused: () => false
    };
    const rig = new CameraRig(scene);
    // Executa vários quadros seguidos para garantir estabilidade (zero scale drift).
    for (let i = 0; i < 5; i += 1) rig.update(16);
    assert.ok(topLeft.scaleX < 1 && topLeft.rotation < 0);
    approx(center.scaleX, 1);
    approx(center.rotation, 0);
    assert.ok(bottomRight.scaleX > 1 && bottomRight.rotation > 0);
    const stableScale = bottomRight.scaleX;
    rig.update(16);
    approx(bottomRight.scaleX, stableScale, 1e-6);
    rig.destroy();
  } finally {
    globalThis.window = prevWindow;
    globalThis.CustomEvent = prevCustomEvent;
  }
});

test('cameraRig animação fluida: compõe __animTiltRad, __animScaleX e __animScaleY em 0° e rotacionado sem drift', () => {
  const prevWindow = globalThis.window;
  const prevCustomEvent = globalThis.CustomEvent;
  globalThis.CustomEvent = class MockCustomEvent { constructor(type, init = {}) { this.type = type; this.detail = init.detail; } };
  globalThis.window = { addEventListener() {}, removeEventListener() {}, dispatchEvent() {} };

  try {
    const actor = {
      active: true, visible: true, cameraFilter: 0, scrollFactorX: 1, scrollFactorY: 1,
      x: 250, y: 200, depth: 230, type: 'Container', scaleX: 1, scaleY: 1, rotation: 0,
      __animTiltRad: 0.05, __animScaleX: 1.06, __animScaleY: 0.94,
      body: { velocity: { x: 130, y: 0 } },
      setScale(sx, sy = sx) { this.scaleX = sx; this.scaleY = sy; return this; },
      setRotation(r) { this.rotation = r; return this; },
      setDepth(d) { this.depth = d; return this; }
    };
    const camera = {
      id: 1, visible: true, rotation: 0, zoom: 2, width: 800, height: 600,
      midPoint: { x: 250, y: 200 }, followOffset: { x: 0, y: 0 }, lerpX: 0.08, lerpY: 0.08,
      setRotation(r) { this.rotation = r; },
      setFollowOffset(x, y) { this.followOffset = { x, y }; },
      setLerp(x, y) { this.lerpX = x; this.lerpY = y; }
    };
    const scene = {
      cameras: { main: camera },
      scale: { width: 800, height: 600 },
      game: { canvas: { addEventListener() {}, removeEventListener() {} } },
      children: { list: [actor] },
      player: actor,
      isUiPaused: () => false
    };
    const rig = new CameraRig(scene);

    // Em 0°: aplica tilt e squash/stretch sem drift em múltiplos quadros.
    for (let i = 0; i < 6; i += 1) rig.update(16.67);
    approx(actor.rotation, 0.05);
    approx(actor.scaleX, 1.06);
    approx(actor.scaleY, 0.94);
    // Lead direcional suave em followOffset na direção da velocidade (+X => followOffset.x < 0).
    assert.ok(camera.followOffset.x < -1, `lead ativo para +X: ${camera.followOffset.x}`);
    assert.ok(camera.lerpX > 0.1 && camera.lerpX < 0.25, `lerp independente de fps: ${camera.lerpX}`);

    // Em 45°: compõe -45° + __animTiltRad com zero drift de escala.
    rig.setAngleDeg(45, true);
    rig.update(16.67);
    approx(actor.rotation, -Math.PI / 4 + 0.05);
    approx(actor.scaleX, 1.06);
    approx(actor.scaleY, 0.94);

    // Quando o ator relaxa para neutro e para, volta exatamente a -45° e escala 1.
    actor.__animTiltRad = 0;
    actor.__animScaleX = 1;
    actor.__animScaleY = 1;
    actor.body.velocity.x = 0;
    for (let i = 0; i < 40; i += 1) rig.update(50);
    approx(actor.rotation, -Math.PI / 4);
    approx(actor.scaleX, 1);
    approx(actor.scaleY, 1);
    approx(camera.followOffset.x, 0, 0.1);
    rig.destroy();
  } finally {
    globalThis.window = prevWindow;
    globalThis.CustomEvent = prevCustomEvent;
  }
});

test('keybinds: teclas de câmera registradas sem alterar DEFAULT_KEYBINDS', () => {
  assert.equal(CAMERA_KEYBINDS.rotateLeft, 'Comma');
  assert.equal(CAMERA_KEYBINDS.rotateRight, 'Period');
  assert.equal(CAMERA_KEYBINDS.rotateLeftAlt, 'BracketLeft');
  assert.equal(CAMERA_KEYBINDS.rotateRightAlt, 'BracketRight');
  assert.equal(CAMERA_KEYBINDS.reset, 'Digit0');
  assert.equal(isReservedCode('Digit0'), true);
  assert.deepEqual({ ...DEFAULT_KEYBINDS }, { attack: 'KeyJ', special: 'KeyQ', dodge: 'Space', interact: 'KeyE', potion: 'Digit1' });
});

test('cameraRig 2D regressão: prédios e NPCs altos inclinados a 0° continuam em pé ao girar para 92° e 180°', () => {
  const prevWindow = globalThis.window;
  const prevCustomEvent = globalThis.CustomEvent;
  globalThis.CustomEvent = class MockCustomEvent { constructor(type, init = {}) { this.type = type; this.detail = init.detail; } };
  globalThis.window = { addEventListener() {}, removeEventListener() {}, dispatchEvent() {} };

  try {
    const building = {
      active: true, visible: true, cameraFilter: 0, scrollFactorX: 1, scrollFactorY: 1,
      x: 380, y: 280, depth: 290, type: 'Image', originY: 0.9, displayHeight: 140,
      scaleX: 1, scaleY: 1, rotation: 0,
      setScale(sx, sy = sx) { this.scaleX = sx; this.scaleY = sy; return this; },
      setRotation(r) { this.rotation = r; return this; },
      setDepth(d) { this.depth = d; return this; }
    };
    const lantern = {
      active: true, visible: true, cameraFilter: 0, scrollFactorX: 1, scrollFactorY: 1,
      x: 120, y: 120, depth: 130, type: 'Image', originY: 0.92, displayHeight: 96,
      scaleX: 1, scaleY: 1, rotation: 0,
      setScale(sx, sy = sx) { this.scaleX = sx; this.scaleY = sy; return this; },
      setRotation(r) { this.rotation = r; return this; },
      setDepth(d) { this.depth = d; return this; }
    };
    const camera = {
      id: 1, visible: true, rotation: 0, zoom: 2, width: 800, height: 600,
      midPoint: { x: 250, y: 200 }, setRotation(r) { this.rotation = r; }, setFollowOffset() {}
    };
    const scene = {
      cameras: { main: camera },
      scale: { width: 800, height: 600 },
      game: { canvas: { addEventListener() {}, removeEventListener() {} } },
      children: { list: [building, lantern] },
      isUiPaused: () => false
    };
    const rig = new CameraRig(scene);
    // Primeiro roda em 0° (diorama aplica lean suave > 0.01 rad nos sprites altos).
    rig.update(16);
    assert.ok(Math.abs(building.rotation) > 0.01 && Math.abs(building.rotation) < 0.05);

    // Ao girar para 92°, ambos devem contra-rotacionar para ~-92° (nunca ficar deitados!).
    rig.setAngleDeg(92, true);
    rig.update(16);
    const rad92 = (92 * Math.PI) / 180;
    approx(building.rotation, -rad92, 0.06);
    approx(lantern.rotation, -rad92, 0.06);
    assert.ok(!building.skipBillboard);
    assert.ok(!lantern.skipBillboard);

    // Em 180°, continuam perfeitamente em pé (-π).
    rig.setAngleDeg(180, true);
    rig.update(16);
    approx(building.rotation, -Math.PI, 0.06);
    approx(lantern.rotation, -Math.PI, 0.06);
    rig.destroy();
  } finally {
    globalThis.window = prevWindow;
    globalThis.CustomEvent = prevCustomEvent;
  }
});

test('world3d helpers: resolveInitialRenderMode respeita padrão 3D, URL e localStorage', () => {
  const mkStore = (val) => ({ getItem: () => val });
  assert.equal(resolveInitialRenderMode('', mkStore(null)), '3d');
  assert.equal(resolveInitialRenderMode('?mode=2d', mkStore('3d')), '2d');
  assert.equal(resolveInitialRenderMode('?3d=0', mkStore('3d')), '2d');
  assert.equal(resolveInitialRenderMode('?3d=false', mkStore('3d')), '2d');
  assert.equal(resolveInitialRenderMode('?mode=3d', mkStore('2d')), '3d');
  assert.equal(resolveInitialRenderMode('?3d=1', mkStore('2d')), '3d');
  assert.equal(resolveInitialRenderMode('?3d=true', mkStore('2d')), '3d');
  assert.equal(resolveInitialRenderMode('', mkStore('2d')), '2d');
  assert.equal(resolveInitialRenderMode('', mkStore('3d')), '3d');
});

test('world3d helpers: orbitCameraPosition mantém paridade 360° com screenToWorldVec', () => {
  const tx = 1440;
  const tz = 1080;
  const dist = 520;
  const pitch = (46 * Math.PI) / 180;
  const horiz = Math.cos(pitch) * dist;
  const height = Math.sin(pitch) * dist;

  // Para qualquer ângulo yaw, a direção "para frente" (câmera -> alvo no plano XZ)
  // deve coincidir exatamente com screenToWorldVec(0, -1, yaw) ("Cima" na tela).
  for (const deg of [0, 45, 90, 135, 180, 225, 270, 315]) {
    const yaw = (deg * Math.PI) / 180;
    const pos = orbitCameraPosition(tx, tz, yaw, dist, pitch);
    approx(pos.y, height, 1e-3);
    const fx = (tx - pos.x) / horiz;
    const fz = (tz - pos.z) / horiz;
    const up = screenToWorldVec(0, -1, yaw);
    approx(fx, up.x, 1e-4);
    approx(fz, up.y, 1e-4);
  }
});

test('world3d helpers: heroAttachmentDepthBias e classifyBiomeProp para os 11 biomas', () => {
  // No plano inclinado HD-2D (-0.22 rad), a superfície do herói em y=30 recua ~6.55 px.
  const backBias = heroAttachmentDepthBias(30, false, 2.2);
  const frontBias = heroAttachmentDepthBias(30, true, 2.2);
  const heroSurfaceAt30 = -30 * Math.sin(0.22);
  assert.ok(backBias < heroSurfaceAt30 - 1.5, `bainha nas costas (${backBias}) deve ficar atrás do tronco (${heroSurfaceAt30})`);
  assert.ok(frontBias > heroSurfaceAt30 + 1.5, `escudo/mão (${frontBias}) deve ficar na frente do tronco (${heroSurfaceAt30})`);

  // Classificação 3D dos props de bioma de RegionWorld
  assert.deepEqual(classifyBiomeProp('autumn-tree'), { builder: 'tree', kind: 'autumn' });
  assert.deepEqual(classifyBiomeProp('snow-pine-0'), { builder: 'tree', kind: 'snow-pine' });
  assert.deepEqual(classifyBiomeProp('palm-1'), { builder: 'tree', kind: 'palm' });
  assert.deepEqual(classifyBiomeProp('willow'), { builder: 'tree', kind: 'willow' });
  assert.deepEqual(classifyBiomeProp('charred-tree'), { builder: 'tree', kind: 'charred' });
  assert.deepEqual(classifyBiomeProp('ancient-oak-0'), { builder: 'tree', kind: 'oak' });
  assert.deepEqual(classifyBiomeProp('ice-crystal'), { builder: 'rock', kind: 'crystal' });
  assert.deepEqual(classifyBiomeProp('obsidian'), { builder: 'rock', kind: 'coal' });
  assert.deepEqual(classifyBiomeProp('desert-rock'), { builder: 'rock', kind: 'stone' });
  assert.equal(classifyBiomeProp('yellow-flower-0'), null);
  assert.equal(classifyBiomeProp('pebbles-0'), null);
});

test('world3d Wave 6: resolveNpcRigId e ciclo completo dos rigs 3D articulados (Herói, NPCs, Monstros, Cavalo, Dragão)', () => {
  assert.equal(resolveNpcRigId('boticaLivia'), 'livia');
  assert.equal(resolveNpcRigId('linaMercadora'), 'lina');
  assert.equal(resolveNpcRigId('npcsheet-vigia'), 'vigia');
  assert.equal(resolveNpcRigId('', 'villager-tiao-0'), 'tiao');

  const tex = loadActor3DTextures(THREE, 'test');
  try {
    // Herói + Equipamento 3D + Animação de caminhada/combo
    const hero = buildHero3DRig(THREE, 'player', tex);
    updateHeroEquipment3D(hero, { weaponLook: 'fire-blade', shieldLook: 'iron-shield', element: 'fire', inHand: true, onBack: false }, tex, THREE);
    animateHero3D(hero, { time: 1.2, vx: 110, vz: 20, speed: 112, speedRatio: 0.9, facingX: 1, facingZ: 0.2, moving: true, attacking: true, attackT: 0.45, comboStep: 1, armed: true }, 0.016);
    assert.ok(Number.isFinite(hero.rotation.y));

    // NPCs da praça
    const livia = buildNpc3DRig(THREE, 'livia', tex);
    animateNpc3D(livia, { time: 0.5, facingX: 0, facingZ: 1, talking: true, nearPlayer: true }, 0.016);
    assert.ok(Number.isFinite(livia.rotation.y));

    // Monstros & Chefes variados (incl. Hydra de 3 cabeças e Titã)
    for (const [kind, isElite, isBoss] of [['slime', false, false], ['wolf', true, false], ['spider', false, false], ['titan', false, true], ['hydra', false, true]]) {
      const m = buildMonster3DRig(THREE, kind, isElite, isBoss, tex);
      animateMonster3D(m, { time: 2.0, vx: 60, vz: 40, speed: 72, speedRatio: 0.85, facingX: 0.8, facingZ: 0.6, moving: true, telegraphing: true, telegraphT: 0.5, attacking: false, enraged: isBoss, isBoss, isElite }, 0.016);
      assert.ok(Number.isFinite(m.rotation.y), `rotação válida para ${kind}`);
    }

    // Animal da fazenda + Cavalo de Guerra + Dragão Carmesim 3D com mandíbula articulada
    const sheep = buildAnimal3DRig(THREE, 'sheep', tex);
    animateAnimal3D(sheep, { time: 1.0, moving: true, speedRatio: 0.7, facingX: 1, facingZ: 0 }, 0.016);
    const horse = buildHorse3DRig(THREE, tex);
    assert.equal(horse.userData.saddleY, 34);
    animateHorse3D(horse, { time: 1.5, moving: true, galloping: true, speedRatio: 1.2, facingX: 0, facingZ: -1 }, 0.016);

    const dragon = buildSkyDragon3DRig(THREE, tex);
    dragon.position.set(1400, 118, 1050);
    animateSkyDragon3D(dragon, { time: 2.5, facingX: 1, facingZ: 0, roaring: true, roarIntensity: 1, bankRoll: 0.05, altitude: 118 }, 0.016);
    dragon.updateMatrixWorld(true);
    const mouthPos = new THREE.Vector3();
    dragon.userData.mouthNode.getWorldPosition(mouthPos);
    assert.ok(mouthPos.x > 1400 && Number.isFinite(mouthPos.y), `mouthNode posicionado à frente do dragão: ${mouthPos.x}, ${mouthPos.y}`);
  } finally {
    tex.dispose();
  }
});

test('world3d Wave 7: iOS/mobile quality diet + Muralha 3D octogonal (Lv 1/4/8) + Torre 3D + 32 texturas', () => {
  assert.equal(detectMobileDevice('Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X)', 5, 390, 844), true);
  assert.equal(detectMobileDevice('Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 0, 1280, 800), false);

  const mkStore = (val) => ({ getItem: () => val });
  assert.deepEqual(resolveGraphicsQuality(mkStore(null), true, ''), { preset: 'auto', effective: 'low' });
  assert.deepEqual(resolveGraphicsQuality(mkStore(null), false, ''), { preset: 'auto', effective: 'aaa' });
  assert.deepEqual(resolveGraphicsQuality(mkStore('low'), false, ''), { preset: 'low', effective: 'low' });
  assert.deepEqual(resolveGraphicsQuality(mkStore('low'), true, '?gfx=aaa'), { preset: 'aaa', effective: 'aaa' });

  assert.equal(TEXTURE_3D_NAMES.length, 32);
  for (const name of ['wall-palisade', 'wall-rampart', 'wall-castle', 'wall-gate', 'banner-royal', 'water-aaa', 'cobble-aaa', 'rune-ember']) {
    assert.ok(TEXTURE_3D_NAMES.includes(name), `textura AAA registrada: ${name}`);
  }

  const tex = load3DTextures(THREE, 'test', { quality: 'aaa' });
  try {
    const site = buildBuildSite3D(THREE, tex);
    assert.ok(site.children.length >= 4);

    for (const stage of [1, 4, 8]) {
      const wall = buildWallPerimeter3D(THREE, {
        level: stage,
        stage,
        centerX: 1440,
        centerY: 1080,
        apothem: 360,
        gate: { x: 1440, y: 1440, halfWidth: 88, hasDoors: stage >= 4, doorOpenRatio: 0 },
        hasMoat: stage === 8,
        hasSpikes: stage >= 4,
        hasElectric: stage === 8
      }, tex);
      assert.equal(wall.userData.campBuildingKey, 'wall');
      assert.ok(wall.children.length >= 16, `perímetro octogonal 3D completo estágio ${stage}`);
      if (stage === 8) {
        assert.ok(wall.userData.banners.length >= 10, 'bastiões + portão com bandeiras reais');
        assert.ok(wall.userData.flames.length >= 10, 'tochas + braseiros acesos');
        assert.ok(wall.userData.moatMats.length >= 1, 'fosso 3D com water-aaa');
        assert.ok(wall.userData.doorLeft && wall.userData.doorRight, 'portas animadas do portão');
      }
      const tower = buildCampBuilding3D(THREE, 'tower', stage, tex);
      assert.ok(tower.userData.cannonMesh, `torre estágio ${stage} suporta canhão 3D`);
    }
  } finally {
    tex.dispose();
  }
});
