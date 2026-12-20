import Phaser from 'phaser';
import { isPortraitPhone } from './cameraZoom.js';

// Textos do mundo (balões, rótulos de prédios/NPCs, placas, dicas "E", título do jogador...) ficam com
// tamanho constante na tela: a escala deles é dividida pelo zoom da câmera. A escala original de cada
// texto foi pensada para zoom 2, então o tamanho na tela é `escala original x 2` (com boost no celular).
const REFERENCE_ZOOM = 2;
const PHONE_PORTRAIT_BOOST = 1.25;
const PHONE_LANDSCAPE_BOOST = 1.12;
const MARGIN = 10;
const MAX_BUBBLE_WIDTH = 260;

const QUEST_MARKERS = new Set(['!', '?', '...']);

/** Multiplicador de escala para o zoom atual (use no lugar do zoom 2 fixo). */
export function worldTextFactor(scene, boost = 1) {
  const camera = scene.cameras.main;
  return REFERENCE_ZOOM * boost / (camera.zoom || 1);
}

function screenBoost(scene) {
  const { width, height } = scene.scale;
  if (isPortraitPhone(width, height)) return PHONE_PORTRAIT_BOOST;
  if (scene.touch?.enabled && height <= 560) return PHONE_LANDSCAPE_BOOST;
  return 1;
}

/**
 * Refina plaquinhas do mundo (NPCs, prédios, elites) e insígnias de missão (! / ?)
 * no estilo dark-pill de alto contraste para leitura nítida sobre grama clara e sombras.
 * Nunca altera fontFamily nem o conteúdo textual.
 */
function enhanceWorldText(text) {
  const full = typeof text.text === 'string' ? text.text : '';
  if (text.__styledOnce && text.__lastStyledText === full) return;
  const raw = full.trim();

  // Balões de fala de moradores: preserva o pergaminho e reforça a sombra externa.
  if (text.keepOnScreen) {
    if (!text.__styledOnce) {
      text.setShadow(0, 2, 'rgba(10, 8, 6, 0.65)', 0, false, true);
      text.__styledOnce = true;
    }
    text.__lastStyledText = full;
    return;
  }

  // Insígnias de missão (! / ? / ...): destaque dourado com placa escura e contorno grosso.
  if (QUEST_MARKERS.has(raw)) {
    text.__isQuestBadge = true;
    const badgeColor = raw === '!' ? '#ffe169' : raw === '?' ? '#ffd24c' : '#fff2c4';
    text.setStyle({
      color: badgeColor,
      backgroundColor: 'rgba(18, 13, 10, 0.88)',
      stroke: '#120b07',
      strokeThickness: 5,
      padding: { x: 4, y: 2 }
    });
    text.setShadow(0, 2, '#080504', 0, true, true);
    text.__styledOnce = true;
    text.__lastStyledText = full;
    return;
  }

  // Marcador de missão que ficou vazio: remove o fundo escuro para não deixar um quadradinho sobrando.
  if (raw === '' && text.__isQuestBadge) {
    text.setStyle({ backgroundColor: null, padding: { x: 0, y: 0 } });
    text.__lastStyledText = full;
    return;
  }

  if (raw === '') {
    text.__lastStyledText = full;
    return;
  }

  // Plaquinha de Elite ("Nome • NvX"): pílula escura com ouro nítido (inspirado em RPGs 2.5D).
  if (raw.includes('• Nv') || raw.includes('• NV')) {
    text.setStyle({
      color: '#ffe07a',
      backgroundColor: 'rgba(16, 13, 24, 0.88)',
      stroke: '#0b080f',
      strokeThickness: 3,
      padding: { x: 5, y: 3 }
    });
    text.setShadow(0, 2, 'rgba(6, 5, 10, 0.85)', 0, false, true);
    text.__styledOnce = true;
    text.__lastStyledText = full;
    return;
  }

  if (!text.__styledOnce) {
    const hasBg = Boolean(text.style?.backgroundColor);
    if (hasBg) {
      // Plaquinhas de NPCs, prédios e pontos de interesse: fundo escuro unificado de alto contraste.
      text.setStyle({
        backgroundColor: 'rgba(14, 15, 22, 0.86)',
        stroke: '#090a10',
        strokeThickness: Math.max(3, text.style.strokeThickness || 0)
      });
      text.setShadow(0, 2, 'rgba(6, 7, 11, 0.82)', 0, false, true);
    } else if (text.style?.strokeThickness > 0) {
      // Dicas flutuantes ("E"), títulos de jogador e etiquetas soltas: reforço de contorno.
      text.setStyle({
        stroke: '#0b0a10',
        strokeThickness: Math.max(4, text.style.strokeThickness)
      });
      text.setShadow(0, 2, 'rgba(6, 7, 11, 0.78)', 0, true, false);
    }
    text.__styledOnce = true;
  }
  text.__lastStyledText = full;
}

export class WorldTexts {
  constructor(scene) {
    this.scene = scene;
    this.texts = new Set();
    this.dpr = Math.min(3, window.devicePixelRatio || 1);
    this.lastZoom = 0;
    this.lastBoost = 0;
    this.scaleVersion = 0;
    const add = (object) => {
      if (object instanceof Phaser.GameObjects.Text) this.add(object);
      else if (object instanceof Phaser.GameObjects.Container) object.list.forEach(add);
    };
    scene.children.list.forEach(add);
    scene.events.on('addedtoscene', add);
    scene.events.once('shutdown', () => {
      scene.events.off('addedtoscene', add);
      this.texts.clear();
    });
  }

  add(text) {
    if (this.texts.has(text)) return;
    this.texts.add(text);
    text.once('destroy', () => this.texts.delete(text));
  }

  /** É texto do mundo se a câmera do HUD o ignora e não está fixado na tela (scrollFactor !== 0). */
  isWorld(text) {
    if (text.scrollFactorX === 0 || text.parentContainer?.scrollFactorX === 0) return false;
    const hud = this.scene.hudCamera;
    if (!hud) return false;
    // Texto dentro de um container (balão de morador): vale o filtro do próprio texto ou o do container.
    return ((text.cameraFilter | (text.parentContainer?.cameraFilter ?? 0)) & hud.id) !== 0;
  }

  update() {
    const scene = this.scene;
    const camera = scene.cameras.main;
    const hud = scene.hudCamera;
    if (!camera || !hud) return;
    const hudId = hud.id;
    const zoom = camera.zoom || 1;
    const boost = screenBoost(scene);
    if (Math.abs(zoom - this.lastZoom) > 0.0005 || boost !== this.lastBoost) {
      this.lastZoom = zoom;
      this.lastBoost = boost;
      this.scaleVersion += 1;
    }
    const version = this.scaleVersion;
    const dpr = this.dpr;
    // Spatial viewport culling (diagonal radius covers any camera rotation 0°–360° cleanly).
    const halfDiag = Math.hypot(scene.scale.width, scene.scale.height) * 0.5 / zoom;
    const pad = Math.max(120, 140 / zoom);
    const midX = camera.midPoint?.x ?? (camera.worldView.x + camera.worldView.width * 0.5);
    const midY = camera.midPoint?.y ?? (camera.worldView.y + camera.worldView.height * 0.5);
    const minX = midX - halfDiag - pad;
    const maxX = midX + halfDiag + pad;
    const minY = midY - halfDiag - pad;
    const maxY = midY + halfDiag + pad;

    for (const text of this.texts) {
      if (!text.active || text.skipWorldScale) continue;
      if (text.scrollFactorX === 0 || text.parentContainer?.scrollFactorX === 0) continue;
      if (((text.cameraFilter | (text.parentContainer?.cameraFilter ?? 0)) & hudId) === 0) continue;

      if (!text.keepOnScreen) {
        const parent = text.parentContainer;
        const wx = parent ? parent.x + text.x : text.x;
        const wy = parent ? parent.y + text.y : text.y;
        const inView = wx >= minX && wx <= maxX && wy >= minY && wy <= maxY;
        if (!inView) {
          if (text.visible) {
            text.__culledByWorldTexts = true;
            text.setVisible(false);
          }
          continue;
        }
        if (text.__culledByWorldTexts) {
          text.__culledByWorldTexts = false;
          text.setVisible(true);
        }
      }

      if (!text.visible) continue;

      if (!text.__styledOnce || text.__lastStyledText !== text.text) {
        enhanceWorldText(text);
      }

      const needsScale = text.__scaleVersion !== version;
      if (needsScale) {
        text.baseScale ??= text.scaleX || 1;
        const screen = text.baseScale * REFERENCE_ZOOM * boost;
        const scale = screen / zoom;
        if (Math.abs(text.scaleX - scale) > 0.001) text.setScale(scale);
        // Resolução proporcional ao tamanho final na tela (e ao DPR): sem borrar.
        // No Canvas, o Phaser usa a resolução da fonte do frame para dimensionar o texto.
        // Evita etiquetas enormes em telas Retina e buffers de texto até 6x no celular.
        const resolution = this.scene.mobileTerrain ? 2 : Math.min(6, Math.max(2, Math.ceil(screen * dpr)));
        if (text.style.resolution !== resolution) {
          text.setResolution(resolution);
          text.frame.source.resolution = resolution;
        }
        text.__worldScreenScale = screen;
        text.__scaleVersion = version;
      }

      if (text.keepOnScreen) {
        this.keepOnScreen(text, text.__worldScreenScale ?? (text.baseScale || 1) * REFERENCE_ZOOM * boost, zoom, camera);
      }
    }
  }

  /** Balão de fala: quebra de linha pela largura da tela e posição presa dentro da tela (mesmo com câmera girada). */
  keepOnScreen(text, screen, zoom, camera) {
    if (!text.visible) return;
    const width = this.scene.scale.width;
    const height = this.scene.scale.height;
    const wrap = Math.floor(Math.min(MAX_BUBBLE_WIDTH, (width - MARGIN * 2) / screen - 12));
    if (text.style.wordWrapWidth !== wrap) text.setWordWrapWidth(wrap, true);
    const parent = text.parentContainer;
    const originX = parent ? parent.x : 0;
    const originY = parent ? parent.y : 0;
    text.homeX ??= text.x;
    text.homeY ??= text.y;
    const halfW = text.displayWidth * zoom / 2;
    const tall = text.displayHeight * zoom;
    const rot = camera.rotation || 0;

    if (Math.abs(rot) > 0.0005) {
      // Quando a câmera está girada, projeta o ponto de ancoragem em coordenadas de tela.
      const wx = originX + text.homeX;
      const wy = originY + text.homeY;
      let sx;
      let sy;
      if (this.scene.cameraRig?.worldToScreen) {
        const pt = this.scene.cameraRig.worldToScreen(wx, wy);
        sx = pt.x;
        sy = pt.y;
      } else {
        const cos = Math.cos(rot);
        const sin = Math.sin(rot);
        const dx = wx - camera.midPoint.x;
        const dy = wy - camera.midPoint.y;
        sx = width / 2 + (dx * cos - dy * sin) * zoom;
        sy = height / 2 + (dx * sin + dy * cos) * zoom;
      }
      sx = Math.min(Math.max(sx, MARGIN + halfW), width - MARGIN - halfW);
      sy = Math.min(Math.max(sy, MARGIN + tall), height - MARGIN);
      const worldPt = camera.getWorldPoint(sx, sy);
      // Como o container pai pode estar counter-rotacionado pelo CameraRig, ajusta no espaço local do pai.
      const parentRot = parent?.rotation || 0;
      const lx = worldPt.x - originX;
      const ly = worldPt.y - originY;
      if (Math.abs(parentRot) > 0.0005) {
        const pc = Math.cos(-parentRot);
        const ps = Math.sin(-parentRot);
        text.setPosition(lx * pc - ly * ps, lx * ps + ly * pc);
      } else {
        text.setPosition(lx, ly);
      }
      return;
    }

    const view = camera.worldView;
    // Posição de tela do ponto de ancoragem (centro/base do balão).
    let sx = (originX + text.homeX - view.x) * zoom;
    let sy = (originY + text.homeY - view.y) * zoom;
    sx = Math.min(Math.max(sx, MARGIN + halfW), width - MARGIN - halfW);
    sy = Math.min(Math.max(sy, MARGIN + tall), height - MARGIN);
    text.setPosition(sx / zoom + view.x - originX, sy / zoom + view.y - originY);
  }
}
