import { OVERLAY_DEPTH } from './depths.js';
import { CAMERA_KEYBINDS } from './Keybinds.js';

const TWO_PI = Math.PI * 2;
const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
const SNAP_EPSILON = 0.0008;
const GROUND_DEPTH_CUTOFF = -900;
const DIORAMA_SCALE_STRENGTH = 0.055;
const DIORAMA_MAX_LEAN_RAD = 0.032; // ~1.83° nas bordas da tela, 0° no centro
const DIORAMA_MIN_HEIGHT = 48;

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/**
 * Escala suave de profundidade 2.5D (foreshortening): objetos perto do topo da tela
 * ficam levemente menores (~0.945x) e no primeiro plano levemente maiores (~1.055x).
 */
export function dioramaScale(normY, strength = DIORAMA_SCALE_STRENGTH) {
  if (!Number.isFinite(normY)) return 1;
  return 1 + clamp(normY, -1.1, 1.1) * strength;
}

/**
 * Inclinação sutil de paralaxe 2.5D ancorada nos pés (em radianos): estruturas altas
 * (casas, castelos, torres, pinheiros) inclinam suavemente para fora do centro da tela
 * proporcionalmente à sua altura, mantendo os pés 100% travados na sombra do chão.
 */
export function dioramaLeanRad(normX, heightPx, maxLeanRad = DIORAMA_MAX_LEAN_RAD) {
  if (!Number.isFinite(normX) || !Number.isFinite(heightPx) || heightPx < DIORAMA_MIN_HEIGHT) return 0;
  const hFactor = clamp((heightPx - 44) / 110, 0, 1);
  return clamp(normX, -1, 1) * hFactor * maxLeanRad;
}

/** Normaliza ângulo em graus para [0, 360), evitando -0. */
export function normalizeDeg(deg) {
  if (!Number.isFinite(deg)) return 0;
  const wrapped = ((deg % 360) + 360) % 360;
  return wrapped < 1e-6 || Math.abs(wrapped - 360) < 1e-6 ? 0 : wrapped;
}

/** Normaliza ângulo em radianos para [0, 2π). */
export function normalizeRad(rad) {
  if (!Number.isFinite(rad)) return 0;
  const wrapped = ((rad % TWO_PI) + TWO_PI) % TWO_PI;
  return wrapped < 1e-7 || Math.abs(wrapped - TWO_PI) < 1e-7 ? 0 : wrapped;
}

/** Menor diferença angular em radianos no intervalo (-π, π]. */
export function shortestAngleDelta(fromRad, toRad) {
  let diff = (toRad - fromRad) % TWO_PI;
  if (diff > Math.PI) diff -= TWO_PI;
  else if (diff <= -Math.PI) diff += TWO_PI;
  return diff;
}

/**
 * Profundidade projetada no eixo vertical da tela para câmera rotacionada por `rad`:
 * em rad = 0 devolve `y + offset` (comportamento clássico).
 */
export function projectDepth(x, y, rad, offset = 0) {
  if (!rad) return y + offset;
  return x * Math.sin(rad) + y * Math.cos(rad) + offset;
}

/**
 * Converte um vetor de entrada em espaço de tela (WASD / joystick) para o mundo,
 * rotacionando por `-rad` para que "cima" na tela sempre ande para o topo da tela.
 */
export function screenToWorldVec(sx, sy, rad, out = { x: 0, y: 0 }) {
  if (!rad) {
    out.x = sx;
    out.y = sy;
    return out;
  }
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  out.x = sx * c + sy * s;
  out.y = -sx * s + sy * c;
  return out;
}

/** Converte um vetor do mundo para a orientação atual da tela (rotação por `+rad`). */
export function worldToScreenVec(wx, wy, rad, out = { x: 0, y: 0 }) {
  if (!rad) {
    out.x = wx;
    out.y = wy;
    return out;
  }
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  out.x = wx * c - wy * s;
  out.y = wx * s + wy * c;
  return out;
}

/**
 * Rotaciona um deslocamento local (ox, oy) para acompanhar sprites em billboard (-rad):
 * mantém rótulos, marcadores "!" e partes da montaria sempre acima do objeto em tela.
 */
export function rotateOffset(ox, oy, rad, out = { x: 0, y: 0 }) {
  return screenToWorldVec(ox, oy, rad, out);
}

/**
 * Projeta uma coordenada do mundo (wx, wy) para pixels da viewport da câmera do Phaser 3,
 * levando em conta `midPoint`, `zoom` e `rotation`.
 */
export function worldToScreenPoint(wx, wy, midX, midY, width, height, zoom, rad, out = { x: 0, y: 0 }) {
  const dx = wx - midX;
  const dy = wy - midY;
  const c = rad ? Math.cos(rad) : 1;
  const s = rad ? Math.sin(rad) : 0;
  out.x = width * 0.5 + (dx * c - dy * s) * zoom;
  out.y = height * 0.5 + (dx * s + dy * c) * zoom;
  return out;
}

function isEditableElement(target) {
  if (!target || typeof target !== 'object') return false;
  const tag = String(target.tagName ?? '').toUpperCase();
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || Boolean(target.isContentEditable);
}

/**
 * Rig de câmera top-down rotacionável em 2D leve (Phaser 3):
 * - rotação suave por passos (±45°), arraste com mouse (botão direito/meio ou Shift+arraste) e reset Norte (0°);
 * - billboard automático de sprites, personagens, prédios, árvores e textos do mundo (`-camera.rotation`);
 * - ordenação de profundidade projetada (`x * sin(θ) + y * cos(θ)`) para sobreposição correta em qualquer ângulo;
 * - eventos DOM (`lendas:camera-rotate`, `lendas:camera-set`, `lendas:camera-reset` -> `lendas:camera-angle`).
 */
export class CameraRig {
  constructor(scene, options = {}) {
    this.scene = scene;
    this.camera = scene.cameras.main;
    this.angle = 0;
    this.targetAngle = 0;
    this.smoothSpeed = options.smoothSpeed ?? 12;
    this.stepDeg = options.stepDeg ?? 45;
    this.dragSensitivity = options.dragSensitivity ?? 0.0065;

    this.wasRotated = false;
    this.lastCullPad = -1;
    this.frameId = 0;
    this.lastEmitDeg = null;
    this.lastEmitTargetDeg = null;

    // Micro-recuo direcional da câmera em impactos fortes + antecipação suave de movimento (lead).
    this.punchX = 0;
    this.punchY = 0;
    this.punchTimer = 0;
    this.punchDuration = 0;
    this.punchActive = false;
    this.leadX = 0;
    this.leadY = 0;
    this.lastPlayerX = null;
    this.lastPlayerY = null;
    this.maxLeadPx = options.maxLeadPx ?? 12;

    // Estado do arraste de rotação no PC.
    this.dragging = false;
    this.dragMoved = false;
    this.dragPointerId = null;
    this.dragLastX = 0;
    this.lastDragEndedAt = 0;

    // Vetores temporários reutilizados (zero alocação por quadro).
    this._tmp = { x: 0, y: 0 };
    this.explicitBillboards = new Set();

    this.bindEvents();
    this.emitAngle(true);
  }

  get angleDeg() {
    return normalizeDeg(this.angle * RAD_TO_DEG);
  }

  get targetAngleDeg() {
    return normalizeDeg(this.targetAngle * RAD_TO_DEG);
  }

  /** Gira a câmera relativamente em graus (ex.: -45 ou +45). */
  rotateBy(deg = this.stepDeg, immediate = false) {
    const deltaDeg = Number(deg);
    if (!Number.isFinite(deltaDeg) || deltaDeg === 0) return this.targetAngleDeg;
    const nextDeg = normalizeDeg(this.targetAngleDeg + deltaDeg);
    // Ao girar em passos múltiplos de 15° a partir de um ângulo quase alinhado, encaixa no grau exato.
    const snapped = Math.abs(deltaDeg % 15) < 1e-4 ? Math.round(nextDeg / 5) * 5 : nextDeg;
    const changed = this.setAngleDeg(snapped, immediate);
    if (changed && !this.dragging) {
      const dir = deltaDeg >= 0 ? 1 : -1;
      this.scene.audio?.playCameraSwoosh?.(dir) ?? this.scene.audio?.playCameraRotate?.(dir);
    }
    return this.targetAngleDeg;
  }

  /** Define o ângulo alvo em graus [0, 360). */
  setAngleDeg(deg, immediate = false) {
    const targetDeg = normalizeDeg(Number(deg));
    const targetRad = normalizeRad(targetDeg * DEG_TO_RAD);
    const prevTarget = this.targetAngle;
    this.targetAngle = targetRad;
    if (immediate) {
      this.angle = targetRad;
      this.camera?.setRotation(this.angle);
    }
    const changed = Math.abs(shortestAngleDelta(prevTarget, targetRad)) > 1e-4;
    this.emitAngle(true);
    return changed;
  }

  /** Volta a câmera suavemente para o Norte (0°). */
  reset(immediate = false) {
    const delta = shortestAngleDelta(this.angle, 0);
    const hadAngle = Math.abs(delta) > 1e-3 || Math.abs(shortestAngleDelta(this.targetAngle, 0)) > 1e-3;
    this.setAngleDeg(0, immediate);
    if (hadAngle) {
      const dir = delta >= 0 ? 1 : -1;
      this.scene.audio?.playCameraSwoosh?.(dir) ?? this.scene.audio?.playCameraRotate?.(dir);
    }
    return 0;
  }

  /** Impulso direcional curto na câmera (sensação de impacto em golpes críticos/finais). */
  punch(angle, px = 5, ms = 110) {
    if (this.scene.settingsPanel?.shake === false) return;
    if (!Number.isFinite(angle) || !Number.isFinite(px) || px <= 0) return;
    const clampedPx = Math.min(18, px);
    this.punchX = Math.cos(angle) * clampedPx;
    this.punchY = Math.sin(angle) * clampedPx;
    this.punchDuration = Math.max(40, ms);
    this.punchTimer = this.punchDuration;
    this.punchActive = true;
  }

  /** Registra explicitamente um objeto que deve acompanhar o billboard. */
  registerBillboard(obj) {
    if (obj) this.explicitBillboards.add(obj);
    return obj;
  }

  unregisterBillboard(obj) {
    this.explicitBillboards.delete(obj);
  }

  /** Converte vetor de movimento em tela para o mundo (rotação por -θ). */
  screenToWorldVec(sx, sy, out = { x: 0, y: 0 }) {
    return screenToWorldVec(sx, sy, this.angle, out);
  }

  /** Converte vetor do mundo para a tela (rotação por +θ). */
  worldToScreenVec(wx, wy, out = { x: 0, y: 0 }) {
    return worldToScreenVec(wx, wy, this.angle, out);
  }

  /** Profundidade projetada em tela para (x, y) no ângulo atual. */
  projectDepth(x, y, offset = 0) {
    return projectDepth(x, y, this.angle, offset);
  }

  /** Converte ponto do mundo (wx, wy) para coordenadas da tela considerando zoom e rotação. */
  worldToScreen(wx, wy, out = { x: 0, y: 0 }) {
    const cam = this.camera;
    return worldToScreenPoint(
      wx, wy,
      cam.midPoint.x, cam.midPoint.y,
      cam.width, cam.height,
      cam.zoom || 1, this.angle, out
    );
  }

  /** Verdadeiro se um arraste de câmera acabou de terminar (evita disparar ataque/clique acidental). */
  wasDragGesture() {
    return this.dragging || (performance.now() - this.lastDragEndedAt) < 120;
  }

  /**
   * Ajusta retângulos de tela cheia (véu do crepúsculo, flash de dano, grade do sol):
   * em 0° mantém o tamanho exato da viewport (`width/zoom × height/zoom`, compatível com fitScreenRect);
   * quando girada, expande para a diagonal para cobrir todos os cantos sem recorte.
   */
  fitOverlayRect(rect, rotated = Math.abs(this.angle) > 1e-4) {
    if (!rect || !this.camera) return;
    const zoom = this.camera.zoom || 1;
    const width = this.scene.scale.width;
    const height = this.scene.scale.height;
    if (!rotated) {
      rect.setPosition(width * 0.5 * (1 - 1 / zoom), height * 0.5 * (1 - 1 / zoom))
        .setSize(width / zoom, height / zoom);
      return;
    }
    const diag = Math.ceil(Math.hypot(width, height) / zoom) + 8;
    rect.setPosition(width * 0.5 - diag * 0.5, height * 0.5 - diag * 0.5).setSize(diag, diag);
  }

  fitOverlayRects(rotated = Math.abs(this.angle) > 1e-4) {
    this.fitOverlayRect(this.scene.duskTint, rotated);
    this.fitOverlayRect(this.scene.damageFlash, rotated);
    this.fitOverlayRect(this.scene.shadows?.grade, rotated);
    this.syncTilemapCullPadding(rotated, true);
  }

  /**
   * Expande a margem de culling dos TilemapLayers quando a câmera gira, evitando que
   * os cantos da tela rotacionada fiquem cortados pelo culling axial padrão do Phaser 3.
   */
  syncTilemapCullPadding(rotated, force = false) {
    const cam = this.camera;
    if (!cam) return;
    const zoom = cam.zoom || 1;
    const pad = rotated
      ? Math.max(10, Math.ceil((Math.hypot(cam.width, cam.height) - Math.min(cam.width, cam.height)) / (2 * zoom * 48)) + 4)
      : 2;
    if (!force && pad === this.lastCullPad) return;
    this.lastCullPad = pad;
    const list = this.scene.children?.list;
    if (!list) return;
    for (let i = 0; i < list.length; i += 1) {
      const obj = list[i];
      if (obj?.type === 'TilemapLayer' && typeof obj.setCullPadding === 'function') {
        obj.setCullPadding(pad, pad);
      }
    }
  }

  emitAngle(force = false) {
    if (typeof window === 'undefined') return;
    const deg = Math.round(this.angleDeg * 10) / 10;
    const targetDeg = Math.round(this.targetAngleDeg * 10) / 10;
    if (!force && deg === this.lastEmitDeg && targetDeg === this.lastEmitTargetDeg) return;
    this.lastEmitDeg = deg;
    this.lastEmitTargetDeg = targetDeg;
    window.dispatchEvent(new CustomEvent('lendas:camera-angle', {
      detail: {
        deg,
        targetDeg,
        rad: this.angle,
        targetRad: this.targetAngle
      }
    }));
  }

  bindEvents() {
    this.onRotateEvent = (event) => {
      const deg = event?.detail?.deg ?? this.stepDeg;
      const immediate = Boolean(event?.detail?.immediate);
      this.rotateBy(deg, immediate);
    };
    this.onSetEvent = (event) => {
      const deg = event?.detail?.deg ?? 0;
      const immediate = Boolean(event?.detail?.immediate);
      this.setAngleDeg(deg, immediate);
    };
    this.onResetEvent = (event) => {
      this.reset(Boolean(event?.detail?.immediate));
    };
    this.onKeyDown = (event) => {
      if (event.ctrlKey || event.altKey || event.metaKey) return;
      if (isEditableElement(event.target)) return;
      if (this.scene.isUiPaused?.() || this.scene.gameOver) return;
      if (event.code === CAMERA_KEYBINDS.rotateLeft || event.code === CAMERA_KEYBINDS.rotateLeftAlt) {
        event.preventDefault();
        this.rotateBy(-this.stepDeg);
      } else if (event.code === CAMERA_KEYBINDS.rotateRight || event.code === CAMERA_KEYBINDS.rotateRightAlt) {
        event.preventDefault();
        this.rotateBy(this.stepDeg);
      } else if (event.code === CAMERA_KEYBINDS.reset) {
        event.preventDefault();
        this.reset();
      }
    };

    const canvas = this.scene.game?.canvas;
    this.onContextMenu = (event) => {
      event.preventDefault();
    };
    this.onPointerDown = (event) => {
      if (this.scene.isUiPaused?.() || this.scene.gameOver) return;
      // Arraste de câmera no PC: botão direito (2), meio (1) ou Shift + esquerdo (0).
      const isCameraDrag = event.button === 2 || event.button === 1 || (event.button === 0 && event.shiftKey);
      if (!isCameraDrag) return;
      this.dragging = true;
      this.dragMoved = false;
      this.dragPointerId = event.pointerId;
      this.dragLastX = event.clientX;
      event.preventDefault();
    };
    this.onPointerMove = (event) => {
      if (!this.dragging || (this.dragPointerId !== null && event.pointerId !== this.dragPointerId)) return;
      const dx = event.clientX - this.dragLastX;
      this.dragLastX = event.clientX;
      if (Math.abs(dx) > 1) this.dragMoved = true;
      this.targetAngle = normalizeRad(this.targetAngle + dx * this.dragSensitivity);
      this.angle = this.targetAngle;
      this.camera?.setRotation(this.angle);
      this.emitAngle();
    };
    this.onPointerUp = (event) => {
      if (!this.dragging) return;
      if (this.dragPointerId !== null && event.pointerId !== undefined && event.pointerId !== this.dragPointerId) return;
      this.dragging = false;
      this.dragPointerId = null;
      if (this.dragMoved) this.lastDragEndedAt = performance.now();
      this.dragMoved = false;
      this.emitAngle(true);
    };

    window.addEventListener('lendas:camera-rotate', this.onRotateEvent);
    window.addEventListener('lendas:camera-set', this.onSetEvent);
    window.addEventListener('lendas:camera-reset', this.onResetEvent);
    window.addEventListener('keydown', this.onKeyDown);
    if (canvas) {
      canvas.addEventListener('contextmenu', this.onContextMenu);
      canvas.addEventListener('pointerdown', this.onPointerDown);
    }
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);
  }

  update(delta = 16.67) {
    const cam = this.camera;
    if (!cam) return;
    const dt = Math.min(0.1, Math.max(0, delta / 1000));

    // 1. Interpolação suave da rotação pelo caminho angular mais curto.
    const diff = shortestAngleDelta(this.angle, this.targetAngle);
    if (Math.abs(diff) <= SNAP_EPSILON) {
      this.angle = normalizeRad(this.targetAngle);
      this.targetAngle = this.angle;
    } else if (!this.dragging) {
      const alpha = 1 - Math.exp(-this.smoothSpeed * dt);
      this.angle = normalizeRad(this.angle + diff * alpha);
    }
    if (cam.rotation !== this.angle) {
      cam.setRotation(this.angle);
      this.scene.shadows?.setCameraAngle?.(this.angle);
      this.emitAngle();
    }

    // 2. Acompanhamento da câmera independente de taxa de quadros + antecipação suave (lead) + micro-recuo (punch).
    if (typeof cam.setLerp === 'function' && dt > 0) {
      const followLerp = clamp(1 - Math.exp(-9.5 * dt), 0.04, 0.45);
      cam.setLerp(followLerp, followLerp);
    }
    const player = this.scene.player;
    let targetLeadX = 0;
    let targetLeadY = 0;
    if (player?.active && this.maxLeadPx > 0 && !this.scene.isUiPaused?.()) {
      // Se o jogador teleportou (viagem rápida/respawn), zera o lead na hora.
      const jumped = this.lastPlayerX !== null &&
        Math.hypot(player.x - this.lastPlayerX, player.y - this.lastPlayerY) > 120;
      this.lastPlayerX = player.x;
      this.lastPlayerY = player.y;
      if (jumped) {
        this.leadX = 0;
        this.leadY = 0;
      } else {
        const vx = player.body?.velocity?.x ?? 0;
        const vy = player.body?.velocity?.y ?? 0;
        const spd = Math.hypot(vx, vy);
        if (spd > 18) {
          const ratio = Math.min(1, spd / 150);
          targetLeadX = (vx / spd) * this.maxLeadPx * ratio;
          targetLeadY = (vy / spd) * this.maxLeadPx * ratio;
        }
      }
    }
    const leadAlpha = 1 - Math.exp(-5.5 * dt);
    this.leadX += (targetLeadX - this.leadX) * leadAlpha;
    this.leadY += (targetLeadY - this.leadY) * leadAlpha;
    if (Math.abs(this.leadX) < 0.08) this.leadX = 0;
    if (Math.abs(this.leadY) < 0.08) this.leadY = 0;

    let offX = -this.leadX;
    let offY = -this.leadY;
    if (this.punchActive) {
      this.punchTimer = Math.max(0, this.punchTimer - delta);
      if (this.punchTimer <= 0) {
        this.punchActive = false;
      } else {
        const ratio = this.punchTimer / this.punchDuration;
        const ease = ratio * ratio;
        offX += this.punchX * ease;
        offY += this.punchY * ease;
      }
    }
    if (offX !== 0 || offY !== 0 || this.lastOffsetActive) {
      cam.setFollowOffset?.(offX, offY);
      this.lastOffsetActive = offX !== 0 || offY !== 0;
    }

    // Quando o renderizador 3D HD-2D está ativo, ele próprio orbita a câmera 3D com `this.angle`
    // (não é necessário rodar billboards/diorama 2D na câmera principal oculta).
    if (this.scene.world3d?.active) {
      this.wasRotated = false;
      return;
    }

    // 3. Billboard + ordenação de profundidade projetada + padding de culling dos tilemaps.
    // Quando em 0° estável, evita percorrer os objetos estáticos da cena para rotação/profundidade.
    const rotated = Math.abs(this.angle) > 1e-4;
    if (rotated || this.wasRotated) {
      if (rotated !== this.wasRotated) this.fitOverlayRects(rotated);
      this.syncTilemapCullPadding(rotated);
      this.frameId += 1;
      this.syncWorldBillboards(this.angle);
      this.wasRotated = rotated;
    }

    // 4. Camada de profundidade 2.5D + composição aditiva de animação fluida (__animTiltRad, __animScaleX, __animScaleY).
    this.syncDioramaDepth(this.angle);
  }

  /**
   * Aplica profundidade 2.5D leve (estilo diorama HD-2D) aos objetos altos visíveis na tela
   * e compõe aditivamente `__animTiltRad` / `__animScaleX` / `__animScaleY` de atores animados
   * (Player, Enemy, BiomeBoss) em qualquer ângulo da câmera sem drift de escala.
   */
  syncDioramaDepth(angle) {
    const cam = this.camera;
    const list = this.scene.children?.list;
    if (!cam || !list || cam.visible === false) return;
    const width = cam.width || 960;
    const height = cam.height || 640;
    const halfW = width * 0.5 || 1;
    const halfH = height * 0.5 || 1;
    const zoom = cam.zoom || 1;
    const midX = cam.midPoint?.x ?? 0;
    const midY = cam.midPoint?.y ?? 0;
    const cullR = Math.hypot(width, height) / (2 * zoom) + 180;
    const camId = cam.id;
    const sinA = angle ? Math.sin(angle) : 0;
    const cosA = angle ? Math.cos(angle) : 1;
    const baseRot = angle ? -angle : 0;

    for (let i = 0; i < list.length; i += 1) {
      const obj = list[i];
      if (!obj || !obj.active) continue;
      if ((obj.cameraFilter & camId) !== 0) continue;
      if (obj.scrollFactorX === 0 && obj.scrollFactorY === 0) continue;

      if (!obj.__camDioramaActive && (!obj.visible ||
          Math.abs(obj.x - midX) > cullR || Math.abs(obj.y - midY) > cullR)) continue;
      const hasAnimProps = obj.__animTiltRad !== undefined ||
        obj.__animScaleX !== undefined ||
        obj.__animScaleY !== undefined;

      const type = obj.type;
      const depth = obj.depth;

      // Atores dinâmicos (Containers ou sprites com animação secundária fluida).
      if (hasAnimProps) {
        if (!obj.visible) continue;
        const animTilt = Number.isFinite(obj.__animTiltRad) ? obj.__animTiltRad : 0;
        const animSX = Number.isFinite(obj.__animScaleX) ? obj.__animScaleX : 1;
        const animSY = Number.isFinite(obj.__animScaleY) ? obj.__animScaleY : 1;
        const prevMultX = obj.__camLastAnimMultX || 1;
        const prevMultY = obj.__camLastAnimMultY || 1;
        if (obj.__camBaseScaleX === undefined ||
            (obj.__camLastDioramaScaleX !== undefined && Math.abs((obj.scaleX ?? 1) - obj.__camLastDioramaScaleX) > 1e-4)) {
          obj.__camBaseScaleX = (obj.scaleX ?? 1) / prevMultX;
        }
        if (obj.__camBaseScaleY === undefined ||
            (obj.__camLastDioramaScaleY !== undefined && Math.abs((obj.scaleY ?? 1) - obj.__camLastDioramaScaleY) > 1e-4)) {
          obj.__camBaseScaleY = (obj.scaleY ?? 1) / prevMultY;
        }
        const targetSX = obj.__camBaseScaleX * animSX;
        const targetSY = obj.__camBaseScaleY * animSY;
        const targetRot = (obj.skipBillboard ? 0 : baseRot) + animTilt;
        if (Math.abs((obj.scaleX ?? 1) - targetSX) > 0.0005 || Math.abs((obj.scaleY ?? 1) - targetSY) > 0.0005) {
          obj.setScale?.(targetSX, targetSY);
        }
        if (Math.abs((obj.rotation ?? 0) - targetRot) > 0.0004) {
          obj.setRotation?.(targetRot);
        }
        obj.__camAnimActive = true;
        obj.__camLastAnimMultX = animSX;
        obj.__camLastAnimMultY = animSY;
        obj.__camLastDioramaScaleX = obj.scaleX;
        obj.__camLastDioramaScaleY = obj.scaleY;
        obj.__camLastDioramaRot = targetRot;
        continue;
      }

      // Estruturas estáticas altas (prédios, castelos, torres, árvores, lampiões, portal).
      if (obj.body) continue;
      if (type !== 'Image' && type !== 'Sprite') continue;
      if (obj.skipBillboard || obj.skipDiorama) continue;
      if (depth <= GROUND_DEPTH_CUTOFF || depth >= OVERLAY_DEPTH) continue;
      if ((obj.originY ?? 0.5) < 0.65) continue;

      const rawH = obj.displayHeight ?? obj.height ?? 0;
      if (rawH < DIORAMA_MIN_HEIGHT) continue;

      const dx = obj.x - midX;
      const dy = obj.y - midY;
      const inView = obj.visible && Math.abs(dx) <= cullR && Math.abs(dy) <= cullR;

      if (!inView) {
        if (obj.__camDioramaActive) {
          obj.__camDioramaActive = false;
          if (obj.__camBaseScaleX !== undefined && obj.scaleX === obj.__camLastDioramaScaleX) {
            obj.setScale?.(obj.__camBaseScaleX, obj.__camBaseScaleY);
          }
          if (obj.rotation !== baseRot) obj.setRotation(baseRot);
          obj.__camLastDioramaScaleX = undefined;
          obj.__camLastDioramaScaleY = undefined;
          obj.__camLastDioramaRot = baseRot;
        }
        continue;
      }

      // Preserva a escala base real mesmo se o prédio evoluir de estágio ou mudar de escala externamente.
      const prevMult = obj.__camLastDioramaMult || 1;
      if (obj.__camBaseScaleX === undefined ||
          (obj.__camLastDioramaScaleX !== undefined && Math.abs(obj.scaleX - obj.__camLastDioramaScaleX) > 1e-4)) {
        obj.__camBaseScaleX = (obj.scaleX ?? 1) / prevMult;
      }
      if (obj.__camBaseScaleY === undefined ||
          (obj.__camLastDioramaScaleY !== undefined && Math.abs(obj.scaleY - obj.__camLastDioramaScaleY) > 1e-4)) {
        obj.__camBaseScaleY = (obj.scaleY ?? 1) / prevMult;
      }

      const sx = (dx * cosA - dy * sinA) * zoom;
      const sy = (dx * sinA + dy * cosA) * zoom;
      const normX = sx / halfW;
      const normY = sy / halfH;

      const mult = dioramaScale(normY);
      const targetSX = obj.__camBaseScaleX * mult;
      const targetSY = obj.__camBaseScaleY * mult;
      const targetRot = baseRot + dioramaLeanRad(normX, rawH);

      if (Math.abs((obj.scaleX ?? 1) - targetSX) > 0.0008 || Math.abs((obj.scaleY ?? 1) - targetSY) > 0.0008) {
        obj.setScale?.(targetSX, targetSY);
      }
      if (Math.abs((obj.rotation ?? 0) - targetRot) > 0.0005) {
        obj.setRotation(targetRot);
      }
      obj.__camDioramaActive = true;
      obj.__camLastDioramaMult = mult;
      obj.__camLastDioramaScaleX = obj.scaleX;
      obj.__camLastDioramaScaleY = obj.scaleY;
      obj.__camLastDioramaRot = targetRot;
    }
  }

  /**
   * Reposiciona objetos presos por deslocamento a um pai (ex.: montaria, rótulos de prédios,
   * dicas "E", marcadores "!" de missão) para continuarem alinhados acima do pai na tela.
   */
  anchorAttached(obj, ax, ay, angle, sinA, cosA, { dynamicOffset = false, bob = 0, depthOverride = null } = {}) {
    if (!obj || !obj.active) return;
    obj.__camHandledFrame = this.frameId;
    if (!obj.visible && angle !== 0) return;

    let ox;
    let oy;
    if (dynamicOffset) {
      // O sistema dono já reescreveu (x, y) sem rotação neste quadro (ex.: montaria, título do jogador).
      ox = obj.x - ax;
      oy = obj.y - ay;
      if (depthOverride === null) {
        obj.__camDepthOffset = obj.depth - ay;
      }
    } else {
      if (obj.__camAnchorOx === undefined) {
        obj.__camAnchorOx = obj.x - ax;
        obj.__camAnchorOy = obj.y - ay;
        obj.__camDepthOffset = obj.depth - ay;
      }
      ox = obj.__camAnchorOx;
      oy = obj.__camAnchorOy + bob;
    }

    obj.__camAnchorX = ax;
    obj.__camAnchorY = ay;

    if (angle === 0) {
      if (!dynamicOffset) {
        obj.x = ax + ox;
        obj.y = ay + oy;
      }
      if (obj.rotation !== 0) obj.setRotation(0);
      const targetDepth = depthOverride ?? (ay + (obj.__camDepthOffset ?? 0));
      if (obj.depth !== targetDepth && obj.depth < OVERLAY_DEPTH) obj.setDepth(targetDepth);
      obj.__camLastAngle = 0;
      obj.__camLastX = obj.x;
      obj.__camLastY = obj.y;
      obj.__camLastDepth = obj.depth;
      return;
    }

    const rx = ox * cosA + oy * sinA;
    const ry = -ox * sinA + oy * cosA;
    obj.x = ax + rx;
    obj.y = ay + ry;
    const targetRot = -angle;
    if (obj.rotation !== targetRot) obj.setRotation(targetRot);
    if (obj.depth < OVERLAY_DEPTH) {
      const targetDepth = depthOverride ?? (ax * sinA + ay * cosA + (obj.__camDepthOffset ?? 0));
      if (obj.depth !== targetDepth) obj.setDepth(targetDepth);
    }
    obj.__camLastAngle = angle;
    obj.__camLastX = obj.x;
    obj.__camLastY = obj.y;
    obj.__camLastDepth = obj.depth;
  }

  syncAnchoredGroups(angle, sinA, cosA) {
    const scene = this.scene;
    const player = scene.player;

    // 1. Montaria do jogador (cavalo em camadas com origem 0,0 relativo ao player).
    const comp = scene.companions;
    if (comp && player?.active) {
      const mountParts = [comp.mountSprite, comp.mountFront, comp.mountHead, comp.riderLegs];
      for (let i = 0; i < mountParts.length; i += 1) {
        const part = mountParts[i];
        if (part?.active && part.visible) {
          this.anchorAttached(part, player.x, player.y, angle, sinA, cosA, { dynamicOffset: true });
        }
      }
    }

    // 2. Título de conquista do jogador (flutua acima da cabeça).
    if (scene.achievements?.titleText?.active && player?.active) {
      this.anchorAttached(scene.achievements.titleText, player.x, player.y, angle, sinA, cosA, { dynamicOffset: true });
    }

    // 3. Rótulos e fumaça dos prédios do acampamento + marcação das cercas do curral.
    const camp = scene.camp;
    if (camp) {
      if (camp.pen?.fences) {
        for (let i = 0; i < camp.pen.fences.length; i += 1) {
          const fence = camp.pen.fences[i];
          if (fence) fence.skipBillboard = true;
        }
      }
      if (camp.buildings) {
        for (const key in camp.buildings) {
          const b = camp.buildings[key];
          if (!b?.label || !b.sprite) continue;
          this.anchorAttached(b.label, b.sprite.x, b.sprite.y, angle, sinA, cosA);
        }
      }
      if (camp.auxiliaryBuildings) {
        for (const key in camp.auxiliaryBuildings) {
          const b = camp.auxiliaryBuildings[key];
          if (!b?.label || !b.sprite) continue;
          this.anchorAttached(b.label, b.sprite.x, b.sprite.y, angle, sinA, cosA);
        }
      }
      if (camp.smoke?.active && camp.buildings?.forge?.sprite) {
        const forge = camp.buildings.forge.sprite;
        this.anchorAttached(camp.smoke, forge.x, forge.y, angle, sinA, cosA);
      }
      if (camp.plazaNpcs?.length) {
        const bob = angle !== 0 ? -Math.abs(Math.sin((scene.time?.now ?? 0) * 0.005)) * 4 : 0;
        for (let i = 0; i < camp.plazaNpcs.length; i += 1) {
          const npc = camp.plazaNpcs[i];
          if (npc.label?.active) this.anchorAttached(npc.label, npc.x, npc.y, angle, sinA, cosA);
          if (npc.marker?.active) this.anchorAttached(npc.marker, npc.x, npc.y, angle, sinA, cosA, { bob });
        }
      }
    }

    // 4. Dica "E" compartilhada dos recursos naturais + dicas de estruturas coletáveis e mochilas/baús.
    if (scene.harvestStructures?.entries) {
      const list = scene.harvestStructures.entries;
      for (let i = 0; i < list.length; i += 1) {
        const entry = list[i];
        if (entry.hint?.active && (entry.hint.visible || angle === 0)) {
          this.anchorAttached(entry.hint, entry.x, entry.y, angle, sinA, cosA);
        }
      }
    }
    if (scene.deathBackpacks?.backpacks) {
      const list = scene.deathBackpacks.backpacks;
      for (let i = 0; i < list.length; i += 1) {
        const entry = list[i];
        if (entry.hint?.active && (entry.hint.visible || angle === 0)) {
          this.anchorAttached(entry.hint, entry.x, entry.y, angle, sinA, cosA);
        }
      }
    }

    // 5. NPCs e locais de missão da campanha (rótulo + marcador "!" sempre acima).
    const campaign = scene.campaign;
    if (campaign) {
      const bob = angle !== 0 ? -Math.abs(Math.sin((scene.time?.now ?? 0) * 0.005)) * 4 : 0;
      if (campaign.npcs) {
        for (const npc of campaign.npcs.values()) {
          const ax = npc.sprite?.x ?? npc.def?.x;
          const ay = npc.sprite?.y ?? npc.def?.y;
          if (!Number.isFinite(ax) || !Number.isFinite(ay)) continue;
          if (npc.label?.active) this.anchorAttached(npc.label, ax, ay, angle, sinA, cosA);
          if (npc.marker?.active) this.anchorAttached(npc.marker, ax, ay, angle, sinA, cosA, { bob });
        }
      }
      if (campaign.sites) {
        for (const site of campaign.sites.values()) {
          const ax = site.sprite?.x ?? site.def?.x;
          const ay = site.sprite?.y ?? site.def?.y;
          if (!Number.isFinite(ax) || !Number.isFinite(ay)) continue;
          if (site.label?.active) this.anchorAttached(site.label, ax, ay, angle, sinA, cosA);
          if (site.marker?.active) this.anchorAttached(site.marker, ax, ay, angle, sinA, cosA, { bob });
        }
      }
    }

    // 6. Rótulo do portal da masmorra.
    if (scene.dungeonMarker?.label?.active && scene.dungeonMarker.sprite) {
      const s = scene.dungeonMarker.sprite;
      this.anchorAttached(scene.dungeonMarker.label, s.x, s.y, angle, sinA, cosA);
    }
  }

  syncWorldBillboards(angle) {
    const scene = this.scene;
    const camId = this.camera.id;
    const sinA = angle ? Math.sin(angle) : 0;
    const cosA = angle ? Math.cos(angle) : 1;
    const targetRot = angle ? -angle : 0;
    const frameId = this.frameId;

    this.syncAnchoredGroups(angle, sinA, cosA);

    const list = scene.children?.list;
    if (!list) return;

    for (let i = 0; i < list.length; i += 1) {
      const obj = list[i];
      if (!obj || !obj.active || obj.__camHandledFrame === frameId) continue;

      // Ignora objetos exclusivos do HUD, fixos em tela ou camadas de chão/partículas/gráficos.
      if ((obj.cameraFilter & camId) !== 0) continue;
      if (obj.scrollFactorX === 0 && obj.scrollFactorY === 0) continue;
      const type = obj.type;
      if (type === 'TilemapLayer' || type === 'ParticleEmitter' || type === 'Graphics') continue;

      // Objetos ocultos só precisam ser restaurados ao voltar para 0°.
      if (!obj.visible && angle !== 0) continue;

      const depth = obj.depth;
      if (depth <= GROUND_DEPTH_CUTOFF) continue;

      // Detecta na 1ª visita objetos com rotação intencional no mundo (flechas, cortes, telégrafos, cercas 90°).
      // Nunca marca sprites verticais (prédios, NPCs, árvores, barracas, lampiões com originY >= 0.65)
      // nem a pequena inclinação do diorama (<= 0.032 rad) como skipBillboard.
      if (obj.__camSeen === undefined) {
        obj.__camSeen = true;
        const rotNow = obj.rotation || 0;
        const isManagedRot = (obj.__camDioramaActive || obj.__camAnimActive) && Math.abs(rotNow - (obj.__camLastDioramaRot ?? 0)) < 0.005;
        const isUprightProp = (obj.originY ?? 0.5) >= 0.65;
        if (!obj.skipBillboard && !isManagedRot && !isUprightProp && obj.__animTiltRad === undefined &&
            type !== 'Text' && type !== 'Container' && Math.abs(rotNow) > 0.12) {
          obj.skipBillboard = true;
        }
      }

      // Camada acima do mundo (OVERLAY_DEPTH+): textos e VFX verticais (sem skipBillboard) fazem billboard; profundidade intacta.
      if (depth >= OVERLAY_DEPTH) {
        if ((type === 'Text' || type === 'Sprite' || type === 'Image') && !obj.skipBillboard && obj.rotation !== targetRot) {
          obj.setRotation(targetRot);
        }
        continue;
      }

      const animTilt = Number.isFinite(obj.__animTiltRad) ? obj.__animTiltRad : 0;
      // Fast-path para objetos estáticos quando o ângulo e a posição não mudaram.
      if (obj.__camLastAngle === angle &&
          obj.x === obj.__camLastX &&
          obj.y === obj.__camLastY &&
          depth === obj.__camLastDepth &&
          animTilt === (obj.__camLastAnimTilt ?? 0)) {
        continue;
      }

      // Se o código do jogo reescreveu `depth = y + offset` neste quadro, atualiza o offset base.
      if (obj.__camLastDepth === undefined || depth !== obj.__camLastDepth) {
        obj.__camDepthOffset = depth - obj.y;
      }

      const desiredRot = targetRot + animTilt;
      if (!obj.skipBillboard && obj.rotation !== desiredRot) {
        obj.setRotation(desiredRot);
      }
      obj.__camLastAnimTilt = animTilt;

      const newDepth = angle === 0
        ? obj.y + obj.__camDepthOffset
        : obj.x * sinA + obj.y * cosA + obj.__camDepthOffset;

      if (depth !== newDepth) {
        obj.setDepth(newDepth);
      }

      obj.__camLastAngle = angle;
      obj.__camLastX = obj.x;
      obj.__camLastY = obj.y;
      obj.__camLastDepth = newDepth;
    }
  }

  destroy() {
    if (typeof window !== 'undefined') {
      window.removeEventListener('lendas:camera-rotate', this.onRotateEvent);
      window.removeEventListener('lendas:camera-set', this.onSetEvent);
      window.removeEventListener('lendas:camera-reset', this.onResetEvent);
      window.removeEventListener('keydown', this.onKeyDown);
      window.removeEventListener('pointermove', this.onPointerMove);
      window.removeEventListener('pointerup', this.onPointerUp);
      window.removeEventListener('pointercancel', this.onPointerUp);
    }
    const canvas = this.scene?.game?.canvas;
    if (canvas) {
      canvas.removeEventListener('contextmenu', this.onContextMenu);
      canvas.removeEventListener('pointerdown', this.onPointerDown);
    }
    this.explicitBillboards.clear();
  }
}
