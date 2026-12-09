// Fase 22: animação do herói, reutilizável por qualquer skin que siga o padrão de src/art/heroRig.js.
// Basta a folha (12 x 4 quadros de 56 x 64; uma folha só com o andar 4 x 4 também roda, com poses simuladas).
// Cuida de: andar com balanço e poeira nos passos, respiração e piscada parado, viradas suaves,
// arma equipada nas costas, sacar / golpear / segurar 5 s / guardar (HeroStance), ferramenta na coleta,
// e reação ao dano (quadro de recuo, clarão e piscar).
import { HERO_DIRS, HERO_FRAME, rigFor, weaponAngle } from '../art/heroRig.js';
import {
  SHIELD_OFFHAND_ANCHORS,
  SHIELD_SPRITE_SIZE,
  WEAPON_SPRITE_SIZE,
  WEAPON_STYLE,
  drawShieldSprite,
  drawWeaponSprite,
  toolLookFor,
  weaponPose
} from '../art/weaponSprites.js';
import { quantizePixels } from '../art/palette.js';
import { HeroStance } from './heroStance.js';
import { walkTimeScale } from './CombatFeel.js';

const OPPOSITE = { left: 'right', right: 'left', up: 'down', down: 'up' };
const TURN_VIA = { left: 'down', right: 'down', up: 'right', down: 'right' };
const TURN_MS = 90;

/** Colunas da folha de uma textura (12 no padrão novo, 4 nas folhas antigas). */
export function sheetColumns(scene, textureKey) {
  const source = scene.textures.get(textureKey)?.getSourceImage?.();
  return source?.width ? Math.max(4, Math.round(source.width / HERO_FRAME.width)) : 4;
}

/** Cria as animações de andar e de parado (respira e pisca) de uma folha do herói. */
export function createHeroAnimations(scene, prefix) {
  const cols = sheetColumns(scene, prefix);
  HERO_DIRS.forEach((direction, row) => {
    const first = row * cols;
    const walkKey = `${prefix}-walk-${direction}`;
    const idleKey = `${prefix}-idle-${direction}`;
    if (scene.anims.exists(walkKey)) scene.anims.remove(walkKey);
    if (scene.anims.exists(idleKey)) scene.anims.remove(idleKey);
    scene.anims.create({
      key: walkKey,
      // Ciclo simétrico de 4 tempos: passo esquerdo (0) → neutro (1) → passo direito (2) → neutro (3).
      frames: scene.anims.generateFrameNumbers(prefix, {
        frames: [first, first + 1, first + 2, first + 3]
      }),
      frameRate: 9,
      repeat: -1
    });
    const idle = cols >= 12
      ? [[1, 1700], [4, 700], [1, 1500], [11, 110], [1, 900], [4, 700]]
      : [[1, 1000]];
    scene.anims.create({
      key: idleKey,
      frames: idle.map(([col, duration]) => ({ key: prefix, frame: first + col, duration })),
      frameRate: 60,
      repeat: -1
    });
  });
}

export class HeroAnimator {
  constructor(scene, container, sprite, { onStep = null } = {}) {
    this.scene = scene;
    this.container = container;
    this.sprite = sprite;
    this.onStep = onStep;
    this.stance = new HeroStance();
    this.baseY = sprite.y;
    this.dir = 'down';
    this.turnMs = 0;
    this.turnDir = null;
    this.flashMs = 0;
    this.lastStepCol = null;
    this.lastMotion = { speedRatio: 0, phase: 0, dodging: false, knockback: false };
    this.weaponLook = null;
    this.weaponElement = null;
    this.shieldLook = null;
    this.blockMs = 0;
    this.blockParried = false;
    this.auraTimer = 0;
    this.lastHandAngle = -45;
    this.toolLooks = {};
    this.back = scene.add.image(0, 0, '__DEFAULT').setVisible(false);
    this.shield = scene.add.image(0, 0, '__DEFAULT').setVisible(false);
    this.hand = scene.add.image(0, 0, '__DEFAULT').setVisible(false);
    container.addAt(this.back, 0);
    container.add(this.shield);
    container.add(this.hand);
    this.setSkin(sprite.texture.key);
    sprite.on('animationupdate', (anim, frame) => this.onAnimFrame(anim, frame));
  }

  setSkin(textureKey) {
    this.textureKey = textureKey;
    this.cols = sheetColumns(this.scene, textureKey);
    this.rig = rigFor(textureKey);
  }

  /** Garante as 4 variantes nítidas (original e espelhos) da arma/ferramenta como texturas. */
  ensureLook(look) {
    const textures = this.scene.textures;
    if (textures.exists(`${look.key}-00`)) return;
    const pixels = quantizePixels(drawWeaponSprite(look.look, look.main, look.accent, look.id));
    const size = pixels.width;
    for (const fx of [0, 1]) {
      for (const fy of [0, 1]) {
        const key = `${look.key}-${fx}${fy}`;
        const texture = textures.createCanvas(key, size, size);
        const data = new ImageData(size, size);
        for (let y = 0; y < size; y += 1) {
          for (let x = 0; x < size; x += 1) {
            const sx = fx ? size - 1 - x : x;
            const sy = fy ? size - 1 - y : y;
            const from = (sy * size + sx) * 4;
            data.data.set(pixels.data.subarray(from, from + 4), (y * size + x) * 4);
          }
        }
        texture.getContext().putImageData(data, 0, 0);
        texture.setFilter(1); // Phaser.Textures.FilterMode.NEAREST (sem importar o Phaser: assets.js roda em Node)
        texture.refresh();
      }
    }
  }

  /** Arma equipada (weaponLookFor). Trocar de arma muda as costas e a mão na hora. */
  setWeapon(look) {
    if (this.weaponLook?.key === look?.key) return;
    this.weaponLook = look;
    if (look) this.ensureLook(look);
  }

  /** Elemento da aura visual da arma ('fire' | 'frost' | 'arcane' | 'void' | 'poison' | null). */
  setWeaponElement(element = null) {
    this.weaponElement = element;
  }

  /** Garante a textura nítida 18x18 (BOX/NEAREST) do escudo equipado na mão esquerda. */
  ensureShieldLook(look) {
    const textures = this.scene.textures;
    const texKey = look.key;
    if (textures.exists(texKey)) return texKey;
    const pixels = drawShieldSprite(look.id ?? look.iconId ?? 'woodBuckler', SHIELD_SPRITE_SIZE);
    if (!pixels) return null;
    const size = pixels.width;
    const texture = textures.createCanvas(texKey, size, size);
    const data = new ImageData(new Uint8ClampedArray(pixels.data), size, size);
    texture.getContext().putImageData(data, 0, 0);
    texture.setFilter(1); // Phaser.Textures.FilterMode.NEAREST
    texture.refresh();
    return texKey;
  }

  /** Escudo equipado na mão esquerda (shieldLookFor). */
  setShield(look = null) {
    if ((this.shieldLook?.key ?? null) === (look?.key ?? null)) return;
    this.shieldLook = look;
    if (look) this.ensureShieldLook(look);
  }

  /** Ergue o escudo e pisca brilho metálico/dourado ao bloquear ou Aparar (Parry). */
  block(parried = false) {
    this.blockMs = parried ? 420 : 300;
    this.blockParried = Boolean(parried);
  }

  get weaponStyle() {
    return WEAPON_STYLE[this.weaponLook?.look] ?? 'slash';
  }

  attack({ handLook = null } = {}) {
    if (handLook) this.ensureLook(handLook);
    const style = handLook ? (WEAPON_STYLE[handLook.look] ?? 'slash') : this.weaponStyle;
    this.stance.attack({ style, handLook });
  }

  startTool(tool = 'pickaxe', tier = 'stone', swings = Infinity) {
    const look = toolLookFor(tool, tier);
    this.ensureLook(look);
    this.toolLooks[tool] = look;
    this.stance.startTool(tool, swings);
  }

  stopTool() { this.stance.stopTool(); }

  hurt() {
    this.stance.hurt();
    this.flashMs = 70;
  }

  onAnimFrame(anim, frame) {
    if (!anim?.key?.includes('-walk-')) return;
    const col = Number(frame.textureFrame) % this.cols;
    // Cada pé dispara uma vez por passada completa (0 = passo esquerdo, 2 = passo direito).
    if ((col === 0 || col === 2) && col !== this.lastStepCol && this.onStep) this.onStep(col);
    this.lastStepCol = col;
  }

  /** dir: direção do herói; moving: está andando. */
  update(delta, dir, moving, motion = {}) {
    this.stance.update(delta);
    this.lastMotion = { ...this.lastMotion, ...motion };
    if (dir !== this.dir) {
      if (OPPOSITE[this.dir] === dir) { this.turnMs = TURN_MS; this.turnDir = TURN_VIA[dir]; }
      this.dir = dir;
    }
    this.turnMs = Math.max(0, this.turnMs - delta);
    this.blockMs = Math.max(0, this.blockMs - delta);
    if (this.blockMs === 0) this.blockParried = false;
    const pose = this.stance.pose();
    const locomotion = this.lastMotion;
    const sprite = this.sprite;
    // A direção visual acompanha a direção lógica imediatamente. A antiga
    // interpolação passava por outra linha da spritesheet (ex.: baixo ao virar
    // para a esquerda), fazendo o corpo parecer trocar de skin por um instante.
    const showDir = dir;
    const row = HERO_DIRS.indexOf(showDir);
    let col;
    let offsetX = 0;
    if (pose.col !== null) {
      // Pose do golpe/ferramenta/dano: quadro fixo da folha (ou o parado, deslocado, nas folhas antigas).
      if (sprite.anims.isPlaying) sprite.anims.stop();
      const usable = this.cols >= 12 ? pose.col : 1;
      if (this.cols < 12) {
        const lean = { 7: -1, 8: 2, 10: -2 }[pose.col] ?? 0;
        offsetX = showDir === 'left' ? -lean : showDir === 'right' ? lean : 0;
      }
      sprite.setFrame(row * this.cols + usable);
      col = pose.col;
    } else if (locomotion.dodging) {
      // A esquiva usa poses já desenhadas da folha e um pequeno deslocamento,
      // sem rotacionar o sprite (rotação borraria a pixel art).
      if (sprite.anims.isPlaying) sprite.anims.stop();
      const dodgeCol = locomotion.speedRatio > 0.7 ? 8 : 7;
      const usable = this.cols >= 12 ? dodgeCol : 1;
      sprite.setFrame(row * this.cols + usable);
      offsetX = showDir === 'left' ? -1 : showDir === 'right' ? 1 : 0;
      col = dodgeCol;
    } else {
      const key = `${this.textureKey}-${moving ? 'walk' : 'idle'}-${showDir}`;
      if (!sprite.anims.isPlaying || sprite.anims.currentAnim?.key !== key) sprite.play(key, true);
      sprite.anims.timeScale = moving ? walkTimeScale(locomotion.speedRatio ?? 0) : 1;
      col = Number(sprite.frame.name) % this.cols;
      if (!Number.isFinite(col)) col = 1;
    }
    const motionOffsetY = locomotion.offsetY ?? 0;
    const motionOffsetX = locomotion.offsetX ?? 0;
    // Pés sempre plantados no chão (sem pulo vertical de walkBob/idleBreath no sprite inteiro).
    sprite.y = this.baseY + motionOffsetY;
    sprite.x = offsetX + motionOffsetX;

    // Dano: clarão avermelhado curto, depois pisca enquanto dura a reação.
    const flashing = this.flashMs > 0;
    this.flashMs = Math.max(0, this.flashMs - delta);
    if (this.flashMs > 0) sprite.setTint(0xff8f80);
    else if (flashing) sprite.clearTint();
    sprite.setAlpha(pose.hurt && Math.floor(this.stance.hurtT / 55) % 2 ? 0.45 : 1);

    this.placeItems(pose, showDir, col);

    // Aura elemental leve na lâmina empunhada (brasas, flocos de gelo, faíscas arcanas/vazio/veneno).
    if (this.weaponElement && pose.where === 'hand' && pose.item === 'weapon' && this.hand.visible) {
      this.auraTimer -= delta;
      if (this.auraTimer <= 0) {
        this.auraTimer = 175 + Math.random() * 85;
        const rad = (this.lastHandAngle * Math.PI) / 180;
        const localX = this.hand.x + Math.cos(rad) * 14;
        const localY = this.hand.y + Math.sin(rad) * 14;
        const cr = this.container.rotation || 0;
        const cos = cr ? Math.cos(cr) : 1;
        const sin = cr ? Math.sin(cr) : 0;
        const wx = this.container.x + localX * cos - localY * sin;
        const wy = this.container.y + localX * sin + localY * cos;
        this.scene.effects?.spawnWeaponAuraParticle?.(wx, wy, this.weaponElement);
      }
    }
  }

  /** Ponto do quadro (pixel da folha) em coordenadas do contêiner, respeitando escala do sprite. */
  framePoint([x, y]) {
    const s = this.sprite;
    const sx = s.scaleX ?? 1;
    const sy = s.scaleY ?? 1;
    return [
      s.x + (x + 0.5 - s.displayOriginX) * sx,
      s.y + (y + 0.5 - s.displayOriginY) * sy
    ];
  }

  placeItem(image, look, point, angle, front) {
    if (!look) { image.setVisible(false); return; }
    const pose = weaponPose(look.look, angle);
    const texKey = `${look.key}-${pose.flipX ? 1 : 0}${pose.flipY ? 1 : 0}`;
    image.setTexture(texKey);
    // Usa o tamanho real da textura (40 px, WEAPON_SPRITE_SIZE) para o cabo cair exatamente na palma da mão.
    const size = image.width || WEAPON_SPRITE_SIZE;
    const baseScaleX = this.sprite.__baseScaleX ?? this.sprite.scaleX ?? 1;
    const baseScaleY = this.sprite.__baseScaleY ?? this.sprite.scaleY ?? 1;
    image
      .setOrigin((pose.grip[0] + 0.5) / size, (pose.grip[1] + 0.5) / size)
      .setScale(baseScaleX, baseScaleY)
      .setRotation((pose.rotation * Math.PI) / 180)
      .setPosition(...this.framePoint(point))
      .setAlpha(this.sprite.alpha)
      .setVisible(true);
    const list = this.container.list;
    const si = list.indexOf(this.sprite);
    const ii = list.indexOf(image);
    if (front && ii < si) this.container.moveTo(image, list.length - 1);
    else if (!front && ii > si) this.container.moveTo(image, si);
  }

  placeShield(pose, dir) {
    if (!this.shieldLook || pose.item === 'tool') {
      this.shield.setVisible(false);
      return;
    }
    const texKey = this.shieldLook.key;
    if (!this.scene.textures.exists(texKey)) {
      if (!this.ensureShieldLook(this.shieldLook)) {
        this.shield.setVisible(false);
        return;
      }
    }
    const blocking = this.blockMs > 0;
    const anchor = SHIELD_OFFHAND_ANCHORS[dir] ?? SHIELD_OFFHAND_ANCHORS.down;
    const point = blocking ? anchor.block : anchor.idle;
    const front = blocking ? anchor.blockFront : anchor.front;
    const boost = this.blockParried ? 1.18 : blocking ? 1.1 : 1;
    const baseScaleX = this.sprite.__baseScaleX ?? this.sprite.scaleX ?? 1;
    const baseScaleY = this.sprite.__baseScaleY ?? this.sprite.scaleY ?? 1;
    this.shield
      .setTexture(texKey)
      .setOrigin(0.5, 0.5)
      .setScale((anchor.scaleX ?? 1) * boost * baseScaleX, boost * baseScaleY)
      .setRotation(blocking ? (dir === 'right' ? 0.14 : -0.14) : 0)
      .setPosition(...this.framePoint(point))
      .setAlpha(this.sprite.alpha)
      .setVisible(true);
    if (blocking) {
      this.shield.setTint(this.blockParried ? 0xffe875 : 0xccecff);
    } else {
      this.shield.clearTint();
    }
    const list = this.container.list;
    const si = list.indexOf(this.sprite);
    const ii = list.indexOf(this.shield);
    if (front && ii < si) this.container.moveTo(this.shield, list.length - 1);
    else if (!front && ii > si) this.container.moveTo(this.shield, si);
  }

  placeItems(pose, dir, col) {
    const rig = this.rig[dir];
    const weapon = this.weaponLook;
    const backFront = rig.back.layer === 'front';
    // Arma nas costas: fora de combate, sacando/guardando e enquanto usa a ferramenta.
    const weaponOnBack = pose.where === 'back' || pose.item === 'tool';
    if (weaponOnBack) this.placeItem(this.back, weapon, rig.back.grip, rig.back.angle, backFront);
    else this.back.setVisible(false);
    this.placeShield(pose, dir);
    if (pose.where !== 'hand') { this.hand.setVisible(false); return; }
    const look = pose.item === 'tool' ? this.toolLooks[pose.tool] : (pose.handLook ?? weapon);
    const style = pose.item === 'tool' ? 'tool' : pose.style;
    let angle = weaponAngle(style, dir, col);
    let point = rig.hands[col] ?? rig.hands[1];
    if (pose.swingCol !== null && pose.mix < 1) {
      // Meio do golpe: a arma gira do preparo até o golpe e a mão acompanha suavemente.
      const from = weaponAngle(style, dir, pose.swingCol);
      const delta = ((angle - from + 540) % 360) - 180;
      const arc = style === 'slash' || style === 'heavy' || style === 'tool';
      const sweep = !arc ? delta : dir === 'down' || dir === 'right' ? (delta < 0 ? delta + 360 : delta) : (delta > 0 ? delta - 360 : delta);
      angle = from + sweep * pose.mix;
      const a = rig.hands[pose.swingCol];
      point = [a[0] + (point[0] - a[0]) * pose.mix, a[1] + (point[1] - a[1]) * pose.mix];
    }
    this.lastHandAngle = angle;
    this.placeItem(this.hand, look, point, angle, rig.layer[col] !== 'back');
  }

  /** Estado para testes e depuração. */
  snapshot() {
    const pose = this.stance.pose();
    return {
      mode: this.stance.mode,
      holdLeft: Math.round(this.stance.holdLeft),
      col: pose.col,
      where: pose.where,
      item: pose.item,
      backVisible: this.back.visible,
      backTexture: this.back.visible ? this.back.texture.key : null,
      handVisible: this.hand.visible,
      handTexture: this.hand.visible ? this.hand.texture.key : null,
      weaponKey: this.weaponLook?.key ?? null,
      shieldVisible: this.shield.visible,
      shieldKey: this.shieldLook?.key ?? null,
      weaponElement: this.weaponElement ?? null,
      frame: Number(this.sprite.frame.name)
    };
  }
}
