import { CAMP_POINT } from '../data/worldRegions.js';
import { sunShadow } from '../data/sunlight.js';
import { OVERLAY_DEPTH } from './depths.js';
import { fitScreenRect } from './cameraZoom.js';
import { VillageAtmosphere } from '../art/villageAtmosphere.js';

// Sombras direcionais que acompanham o sol, sombras de contato nítidas, iluminação atmosférica quente
// (luz dourada da manhã/tarde + calor sutil do dia na vila) e composição da praça da vila.
// Compatível com rotação de câmera 2.5D (`skipBillboard = true` em sombras de chão) e limpeza limpa no shutdown.

// Roxo-azulado da paleta-mestre (#1a1932): a sombra longa nunca fica cinza lavada.
const SHADOW_COLOR = 0x1a1932;
// Sombra projetada 2.5D mais firme e ancorada no chão (realça relevo de prédios, árvores e monumentos).
const LONG_LENGTH = 0.88;
const LONG_ALPHA = 0.88;
const CLOUD_SHADOW_KEY = 'diorama-cloud-shadow';
// Sombra de contato: elipse quantizada em 2 tons (núcleo #1a1932 a ~58 %, borda #2a2f4e a ~34 %).
const CONTACT_CORE = [26, 25, 50, 0.58];
const CONTACT_EDGE = [42, 47, 78, 0.34];
// Herói: 3 tons para destacar os pés sobre qualquer terreno.
const CONTACT_STRONG_CORE = [14, 7, 27, 0.72];
const CONTACT_STRONG_MID = [26, 25, 50, 0.58];
// Texturas que já trazem sombra de contato desenhada no sprite.
const BAKED_CONTACT = new Set(['buildings']);

/** Gera (uma vez) a textura da elipse de contato em pixel art com w × h pixels. */
export function contactTexture(scene, width, height, strong = false) {
  const w = Math.max(4, Math.round(width));
  const h = Math.max(3, Math.round(height));
  const key = `contact-shadow-${w}x${h}${strong ? '-s' : ''}`;
  if (scene.textures.exists(key)) return key;
  const texture = scene.textures.createCanvas(key, w, h);
  const context = texture.getContext();
  const image = context.createImageData(w, h);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const nx = (x + 0.5 - w / 2) / (w / 2);
      const ny = (y + 0.5 - h / 2) / (h / 2);
      const d = nx * nx + ny * ny;
      if (d > 1) continue;
      const [r, g, b, a] = strong ? (d > 0.62 ? CONTACT_EDGE : d > 0.25 ? CONTACT_STRONG_MID : CONTACT_STRONG_CORE) : d > 0.5 ? CONTACT_EDGE : CONTACT_CORE;
      image.data.set([r, g, b, Math.round(a * 255)], (y * w + x) * 4);
    }
  }
  context.putImageData(image, 0, 0);
  texture.refresh();
  return key;
}

export class ShadowSystem {
  constructor(scene) {
    this.scene = scene;
    this.entries = new Map();
    this.contacts = new Map();
    this.footprints = new Map();
    this.timer = 0;
    this.atmosphereTimer = 0;
    this.cameraAngle = 0;
    this.current = sunShadow(8);
    this.grade = scene.add.rectangle(0, 0, scene.scale.width, scene.scale.height, 0xffd28a, 0)
      .setOrigin(0).setScrollFactor(0).setDepth(OVERLAY_DEPTH + 3996);
    this.grade.skipBillboard = true;
    this.onResize = () => {
      if (!this.grade?.active || !scene.cameras?.main) return;
      fitScreenRect(this.grade, scene.cameras.main, scene.scale.width, scene.scale.height);
    };
    scene.scale.on('resize', this.onResize);
    fitScreenRect(this.grade, scene.cameras.main, scene.scale.width, scene.scale.height);

    // Praça de calçamento, adereços da vila, piscinas de lampião e partículas por bioma.
    this.villageAtmosphere = new VillageAtmosphere(scene, this);

    // Sombras de nuvens 2.5D deslizando suavemente sobre o terreno (apenas 4 sprites, 0 custo no modo Leve).
    this.cloudShadows = this.createCloudShadows(scene);

    // Registra as 16 estruturas monumentais para projetarem sombra direcional 2.5D.
    if (scene.regionWorld?.structureSprites?.length) {
      this.register(scene.regionWorld.structureSprites);
    }

    scene.events?.once?.('shutdown', () => this.destroy());
  }

  createCloudShadows(scene) {
    if (!scene.textures.exists(CLOUD_SHADOW_KEY)) {
      const w = 144;
      const h = 84;
      const tex = scene.textures.createCanvas(CLOUD_SHADOW_KEY, w, h);
      const ctx = tex.getContext();
      const img = ctx.createImageData(w, h);
      for (let y = 0; y < h; y += 1) {
        for (let x = 0; x < w; x += 1) {
          const d1 = Math.hypot((x - w * 0.42) / (w * 0.36), (y - h * 0.52) / (h * 0.36));
          const d2 = Math.hypot((x - w * 0.64) / (w * 0.28), (y - h * 0.46) / (h * 0.32));
          const d = Math.min(d1, d2);
          if (d >= 1) continue;
          const a = d < 0.55 ? 200 : ((x + y) & 1) ? 120 : 60;
          img.data.set([26, 25, 50, a], (y * w + x) * 4);
        }
      }
      ctx.putImageData(img, 0, 0);
      tex.refresh();
    }
    const clouds = [];
    for (let i = 0; i < 4; i += 1) {
      const img = scene.add.image(0, 0, CLOUD_SHADOW_KEY)
        .setOrigin(0.5, 0.5)
        .setScale(2.1 + (i % 2) * 0.6, 1.8 + (i % 2) * 0.4)
        .setDepth(-996)
        .setAlpha(0.075);
      img.skipBillboard = true;
      clouds.push({ img, ox: (i - 1.5) * 340, oy: ((i * 197) % 420) - 210, speed: 12 + i * 3 });
      scene.hudCamera?.ignore(img);
    }
    return clouds;
  }

  /** Permite ao CameraRig informar o ângulo atual da câmera (radianos). */
  setCameraAngle(rad = 0) {
    this.cameraAngle = Number.isFinite(rad) ? rad : 0;
  }

  /** Modo Leve: sem sombra comprida do sol nem partículas extras (ficam só as sombras de contato). */
  setProfile(profile) {
    this.simple = Boolean(profile.simpleShadows);
    this.villageAtmosphere?.setSimple?.(this.simple);
    for (const c of this.cloudShadows ?? []) c.img.setVisible(!this.simple);
    this.timer = 0;
  }

  register(images = []) {
    for (const image of images) {
      if (!image?.active || this.entries.has(image)) continue;
      const shadow = this.scene.add.image(image.x, image.y, image.texture.key, image.frame.name)
        .setOrigin(image.originX, image.originY)
        .setTintFill(SHADOW_COLOR)
        .setDepth(-998);
      shadow.skipBillboard = true;
      this.scene.hudCamera?.ignore(shadow);
      this.apply(shadow);
      this.entries.set(image, shadow);
      if (!BAKED_CONTACT.has(image.texture.key)) this.addContact(image);
    }
  }

  /** Base do objeto no quadro: linha mais baixa opaca e largura da faixa de baixo (em cache). */
  footprint(image) {
    const frame = image.frame;
    const key = `${image.texture.key}|${frame.name}`;
    if (this.footprints.has(key)) return this.footprints.get(key);
    let result = null;
    try {
      const w = frame.cutWidth;
      const h = frame.cutHeight;
      this.probe ??= document.createElement('canvas');
      this.probe.width = w;
      this.probe.height = h;
      const context = this.probe.getContext('2d', { willReadFrequently: true });
      context.clearRect(0, 0, w, h);
      context.drawImage(frame.source.image, frame.cutX, frame.cutY, w, h, 0, 0, w, h);
      const data = context.getImageData(0, 0, w, h).data;
      let top = h;
      let bottom = -1;
      for (let y = 0; y < h; y += 1) {
        for (let x = 0; x < w; x += 1) if (data[(y * w + x) * 4 + 3] >= 200) { top = Math.min(top, y); bottom = y; break; }
      }
      if (bottom >= 0) {
        const band = bottom - Math.max(3, (bottom - top) * 0.15);
        let left = w;
        let right = -1;
        for (let y = Math.ceil(band); y <= bottom; y += 1) {
          for (let x = 0; x < w; x += 1) if (data[(y * w + x) * 4 + 3] >= 200) { left = Math.min(left, x); right = Math.max(right, x); }
        }
        result = { cx: (left + right + 1) / 2, width: right - left + 1, bottom: bottom + 1, w, h };
      }
    } catch {
      result = null;
    }
    this.footprints.set(key, result);
    return result;
  }

  addContact(image) {
    const foot = this.footprint(image);
    if (!foot) return;
    const width = Math.min(foot.w, foot.width * 1.25 + 4) * Math.abs(image.scaleX);
    const height = Math.min(12, Math.max(4, width * 0.26));
    const contact = this.scene.add.image(0, 0, contactTexture(this.scene, width, height)).setDepth(-997.5);
    contact.skipBillboard = true;
    this.scene.hudCamera?.ignore(contact);
    this.contacts.set(image, contact);
    this.placeContact(image, contact, foot);
  }

  placeContact(image, contact, foot = this.footprint(image)) {
    if (!foot) return;
    const dx = (foot.cx - image.originX * foot.w) * image.scaleX * (image.flipX ? -1 : 1);
    const dy = (foot.bottom - image.originY * foot.h) * image.scaleY;
    contact.setPosition(image.x + dx, image.y + dy - contact.height * 0.3).setVisible(image.visible);
  }

  /** Sombra de contato presa a um personagem (contêiner): segue o dono sem custo por quadro. */
  attachContact(container, { width = 30, y = 6, strong = true } = {}) {
    if (!container?.addAt) return null;
    const contact = this.scene.add.image(0, y, contactTexture(this.scene, width, Math.max(4, Math.round(width * 0.32)), strong));
    contact.skipBillboard = true;
    container.addAt(contact, 0);
    return contact;
  }

  unregister(images = []) {
    for (const image of images) {
      this.entries.get(image)?.destroy();
      this.entries.delete(image);
      this.contacts.get(image)?.destroy();
      this.contacts.delete(image);
    }
  }

  apply(shadow) {
    const { angle, length, alpha } = this.current;
    const hidden = this.scene.regionWorld?.underground;
    const camRot = this.scene.cameras?.main?.rotation ?? this.cameraAngle ?? 0;
    shadow.setScale(1, -length * LONG_LENGTH).setRotation(angle - camRot * 0.15).setAlpha(hidden ? 0 : alpha * LONG_ALPHA);
  }

  update(delta, timeState) {
    // Atualiza piscinas de lampião, partículas por bioma e nuvens 2.5D a ~15 Hz (barato no celular).
    this.atmosphereTimer -= delta;
    if (this.atmosphereTimer <= 0) {
      this.atmosphereTimer = this.simple ? 250 : 66;
      const now = this.scene.time?.now ?? 0;
      this.villageAtmosphere?.update?.(now, timeState);
      const showClouds = !this.simple && !this.scene.regionWorld?.underground && (timeState?.lightLevel ?? 0) < 0.45;
      const px = this.scene.player?.x ?? CAMP_POINT.x;
      const py = this.scene.player?.y ?? CAMP_POINT.y;
      const t = now / 1000;
      for (const c of this.cloudShadows ?? []) {
        if (!c.img.active) continue;
        c.img.setVisible(showClouds);
        if (!showClouds) continue;
        const dx = (((c.ox + t * c.speed) % 1200) + 1800) % 1200 - 600;
        const dy = (((c.oy + t * c.speed * 0.25) % 800) + 1200) % 800 - 400;
        c.img.setPosition(px + dx, py + dy).setAlpha(0.075 * (1 - (timeState?.lightLevel ?? 0) * 1.5));
      }
    }

    this.timer -= delta;
    if (this.timer > 0 || !timeState) return;
    this.timer = this.simple ? 1000 : 500;
    const hour = timeState.hour + (timeState.minute ?? 0) / 60;
    this.current = sunShadow(hour);
    // Prédios e postes do acampamento também projetam sombra (e trocam de desenho ao evoluir).
    const buildings = Object.values(this.scene.camp?.buildings ?? {}).flatMap((building) => building.sprites ?? [building.sprite]);
    const lamps = this.scene.camp?.lampVisuals ?? [];
    this.register([...buildings.filter((sprite) => sprite?.texture?.key === 'buildings'), ...lamps]);
    for (const [image, shadow] of this.entries) {
      if (!image.active) {
        shadow.destroy();
        this.entries.delete(image);
        this.contacts.get(image)?.destroy();
        this.contacts.delete(image);
        continue;
      }
      if (shadow.frame.name !== image.frame.name) shadow.setFrame(image.frame.name);
      shadow.setPosition(image.x, image.y).setVisible(image.visible && !this.simple);
      this.apply(shadow);
      const contact = this.contacts.get(image);
      if (contact) this.placeContact(image, contact);
    }
    // Luz atmosférica quente: manhã dourada, sol acolhedor no prado durante o dia e pôr do sol âmbar.
    let tint = 0xffe29a;
    let strength = 0;
    if (hour >= 6 && hour < 9) {
      tint = 0xffc088;
      strength = 0.035 + 0.065 * (1 - (hour - 6) / 3);
    } else if (hour >= 9 && hour < 15.5) {
      tint = 0xffe49c;
      strength = 0.035;
    } else if (hour >= 15.5 && hour < 18.5) {
      tint = 0xff9a50;
      strength = 0.035 + 0.095 * ((hour - 15.5) / 3);
    }
    if (this.scene.regionWorld?.underground) strength = 0;
    this.grade.setFillStyle(tint, strength);
  }

  destroy() {
    if (this.onResize) {
      this.scene.scale?.off?.('resize', this.onResize);
      this.onResize = null;
    }
    this.villageAtmosphere?.destroy?.();
    this.villageAtmosphere = null;
    for (const c of this.cloudShadows ?? []) c.img?.destroy?.();
    this.cloudShadows = [];
    for (const shadow of this.entries.values()) shadow?.destroy?.();
    for (const contact of this.contacts.values()) contact?.destroy?.();
    this.entries.clear();
    this.contacts.clear();
  }
}
