import Phaser from 'phaser';
import { OVERLAY_DEPTH } from './depths.js';

// Dragao ambiental Nano Banana: spritesheet 6x1 (160x144) carregada em assets.js.
// Quadros 0..3 = batida de asas completa (upstroke, mid-down, downstroke, mid-up);
// Quadros 4..5 = rugido de boca aberta soltando fogo!
const TEXTURE_KEY = 'env-dragon';
const FLY_ANIM_KEY = 'env-dragon-fly';
const ROAR_ANIM_KEY = 'env-dragon-roar';

// Deslocamento exato da boca aberta (medido no quadro 4, 160x144, olhando para a direita).
const MOUTH_DX = 53;
const MOUTH_DY = 5;
const SHADOW_DROP_Y = 175;

function ensureDragonAnimations(scene) {
  const tex = scene.textures?.get?.(TEXTURE_KEY);
  tex?.setFilter?.(Phaser.Textures.FilterMode.NEAREST);
  if (!scene.anims.exists(FLY_ANIM_KEY)) {
    scene.anims.create({
      key: FLY_ANIM_KEY,
      frames: scene.anims.generateFrameNumbers(TEXTURE_KEY, { frames: [0, 1, 2, 3] }),
      frameRate: 7.5,
      repeat: -1
    });
  }
  if (!scene.anims.exists(ROAR_ANIM_KEY)) {
    scene.anims.create({
      key: ROAR_ANIM_KEY,
      frames: scene.anims.generateFrameNumbers(TEXTURE_KEY, { frames: [4, 5] }),
      frameRate: 10,
      repeat: -1
    });
  }
}

function hasVfxFrame(scene, frame) {
  return Boolean(scene?.textures?.exists?.('vfx') && scene.textures.get('vfx')?.has?.(frame));
}

export class EnvDragon {
  constructor(scene) {
    this.scene = scene;
    this.timer = 45_000 + Math.random() * 55_000;
    this.active = null;
    scene.events?.once?.('shutdown', () => this.destroy());
  }

  /**
   * Dispara um sobrevoo imediato (usado tambem em testes e capturas QA).
   * @param {{ fromLeft?: boolean, breatheImmediately?: boolean, yOffset?: number, speed?: number }} options
   */
  triggerFlyover(options = {}) {
    if (this.active) this.clearActive();
    return this.spawn({
      fromLeft: options.fromLeft ?? true,
      breatheImmediately: options.breatheImmediately ?? false,
      yOffset: options.yOffset ?? -36,
      speed: options.speed ?? 128
    });
  }

  clearActive() {
    const a = this.active;
    if (!a) return;
    a.sprite?.destroy();
    a.shadow?.destroy();
    a.groundGlow?.destroy();
    a.mouthFlare?.destroy();
    for (const puff of a.flames) puff.obj?.destroy();
    a.flames.length = 0;
    this.active = null;
  }

  destroy() {
    this.clearActive();
  }

  /** Calcula a posicao exata da boca aberta no mundo (respeitando flipX, escala e inclinacao). */
  mouthPosition(state) {
    const { sprite, fromLeft } = state;
    const dir = fromLeft ? 1 : -1;
    const lx = MOUTH_DX * dir * sprite.scaleX;
    const ly = MOUTH_DY * sprite.scaleY;
    const cos = Math.cos(sprite.rotation);
    const sin = Math.sin(sprite.rotation);
    return {
      x: sprite.x + lx * cos - ly * sin,
      y: sprite.y + lx * sin + ly * cos
    };
  }

  /** Emite uma rajada de fogo pixel-art (nucleo branco-dourado -> labaredas laranja -> fumaca) saindo da boca. */
  emitFireBreath(state) {
    const scene = this.scene;
    const { fromLeft, flames } = state;
    const dir = fromLeft ? 1 : -1;
    const mouth = this.mouthPosition(state);
    const useAtlas = hasVfxFrame(scene, 'explosion-0');
    const fireAngle = fromLeft ? 0.34 : Math.PI - 0.34;

    // 1. Labareda principal (bola de fogo em camadas)
    const puffSpeed = 205 + Math.random() * 85;
    const spread = (Math.random() - 0.5) * 0.24;
    const ang = fireAngle + spread;
    const vx = Math.cos(ang) * puffSpeed;
    const vy = Math.sin(ang) * puffSpeed;

    let obj;
    if (useAtlas) {
      const startFrame = Math.random() < 0.45 ? 'explosion-0' : 'explosion-1';
      obj = scene.add.image(mouth.x, mouth.y, 'vfx', startFrame)
        .setOrigin(0.5)
        .setDepth(OVERLAY_DEPTH + 4308)
        .setScale(0.32 + Math.random() * 0.16)
        .setRotation(Math.random() * Math.PI * 2)
        .setBlendMode(Phaser.BlendModes.ADD);
    } else {
      obj = scene.add.circle(mouth.x, mouth.y, 8, 0xffa214, 0.95)
        .setDepth(OVERLAY_DEPTH + 4308)
        .setBlendMode(Phaser.BlendModes.ADD);
    }
    obj.skipBillboard = true;
    scene.hudCamera?.ignore(obj);
    flames.push({
      obj,
      kind: 'fire',
      useAtlas,
      age: 0,
      life: 440 + Math.random() * 190,
      vx,
      vy,
      startScale: obj.scaleX,
      endScale: 0.95 + Math.random() * 0.45,
      spin: (Math.random() - 0.5) * 3.5
    });

    // 2. Lingua de fogo direcional (slash-fire-1) a cada 2 pulsos
    if (state.emitTick % 2 === 0 && hasVfxFrame(scene, 'slash-fire-1')) {
      const tongue = scene.add.image(mouth.x + dir * 10, mouth.y + 4, 'vfx', 'slash-fire-1')
        .setOrigin(0.5)
        .setDepth(OVERLAY_DEPTH + 4309)
        .setScale(0.42)
        .setFlipX(!fromLeft)
        .setRotation(fromLeft ? 0.3 : -0.3)
        .setBlendMode(Phaser.BlendModes.ADD);
      tongue.skipBillboard = true;
      scene.hudCamera?.ignore(tongue);
      flames.push({
        obj: tongue,
        kind: 'tongue',
        useAtlas: true,
        age: 0,
        life: 240,
        vx: vx * 1.18,
        vy: vy * 1.18,
        startScale: 0.42,
        endScale: 0.92,
        spin: 0
      });
    }

    // 3. Brasas e fagulhas quentes voando ao redor do jato
    if (hasVfxFrame(scene, 'ember-0')) {
      const ember = scene.add.image(
        mouth.x + (Math.random() - 0.5) * 8,
        mouth.y + (Math.random() - 0.5) * 8,
        'vfx',
        Math.random() < 0.5 ? 'ember-0' : 'ember-1'
      )
        .setOrigin(0.5)
        .setDepth(OVERLAY_DEPTH + 4312)
        .setScale(1.1 + Math.random() * 0.7)
        .setBlendMode(Phaser.BlendModes.ADD);
      ember.skipBillboard = true;
      scene.hudCamera?.ignore(ember);
      flames.push({
        obj: ember,
        kind: 'ember',
        useAtlas: true,
        age: 0,
        life: 520 + Math.random() * 260,
        vx: vx * (0.75 + Math.random() * 0.55),
        vy: vy * (0.75 + Math.random() * 0.55) - 25,
        startScale: 1.4,
        endScale: 0.35,
        spin: 0
      });
    }
    state.emitTick += 1;
  }

  updateFlames(state, delta) {
    const dt = delta / 1000;
    const flames = state.flames;
    for (let i = flames.length - 1; i >= 0; i -= 1) {
      const f = flames[i];
      f.age += delta;
      const t = f.age / f.life;
      if (t >= 1) {
        f.obj?.destroy();
        flames.splice(i, 1);
        continue;
      }
      f.obj.x += f.vx * dt;
      f.obj.y += f.vy * dt;
      // Arrasto suave para o fogo se abrir em pluma
      f.vx *= 1 - 1.3 * dt;
      f.vy *= 1 - 0.9 * dt;
      if (f.kind === 'ember') f.vy -= 38 * dt;
      const s = f.startScale + (f.endScale - f.startScale) * t;
      f.obj.setScale(s);
      if (f.spin) f.obj.rotation += f.spin * dt;

      if (f.kind === 'fire' && f.useAtlas) {
        if (t > 0.72) {
          f.obj.setBlendMode(Phaser.BlendModes.NORMAL);
          f.obj.setFrame('explosion-3');
          f.obj.setAlpha((1 - t) / 0.28 * 0.65);
        } else if (t > 0.36) {
          f.obj.setFrame('explosion-2');
          f.obj.setAlpha(0.95);
        } else if (t > 0.14) {
          f.obj.setFrame('explosion-1');
          f.obj.setAlpha(1);
        }
      } else {
        f.obj.setAlpha(Math.max(0, 1 - t * t));
      }
    }
  }

  update(delta) {
    const scene = this.scene;
    if (this.active) {
      const a = this.active;
      const { sprite, shadow, groundGlow, mouthFlare, fromLeft, speed } = a;
      const dt = delta / 1000;
      a.elapsed += delta;

      // Voo majestoso com leve ondulacao de altitude sincronizada com as asas
      const dir = fromLeft ? 1 : -1;
      a.baseX += dir * speed * dt;
      const waveY = Math.sin(a.elapsed * 0.0042) * 12;
      const swoopY = a.breathing ? 8 : 0;
      sprite.setPosition(a.baseX, a.baseY + waveY + swoopY);

      // Inclinacao leve e natural ao mergulhar para cuspir fogo
      const targetRot = a.breathing ? dir * 0.075 : Math.cos(a.elapsed * 0.0042) * 0.045 * dir;
      sprite.rotation += (targetRot - sprite.rotation) * Math.min(1, dt * 7);

      // Sombra no chao bem abaixo, pulsando com a batida das asas
      const wingPulse = 1 + Math.sin(a.elapsed * 0.0075) * 0.09;
      shadow?.setPosition(sprite.x - dir * 14, a.baseY + SHADOW_DROP_Y);
      shadow?.setScale(wingPulse, wingPulse * 0.92);

      // Progresso do sobrevoo (0..1)
      const progress = Math.max(0, Math.min(1, (a.baseX - a.startX) / (a.endX - a.startX || 1)));

      // Inicia o sopro de fogo no meio da passagem sobre a vila (ou imediato se solicitado)
      if (!a.hasBreathed && (a.breatheImmediately || progress >= a.breatheStart)) {
        a.hasBreathed = true;
        a.breathing = true;
        a.breathTimer = a.breathDuration;
        if (scene.anims.exists(ROAR_ANIM_KEY)) sprite.play(ROAR_ANIM_KEY, true);
        scene.audio?.playRoar?.();
        scene.audio?.playExplosion?.({ heavy: false });
      }

      if (a.breathing) {
        a.breathTimer -= delta;
        a.emitAccum += delta;
        while (a.emitAccum >= 46) {
          a.emitAccum -= 46;
          this.emitFireBreath(a);
        }
        const mouth = this.mouthPosition(a);
        if (mouthFlare) {
          mouthFlare.setVisible(true)
            .setPosition(mouth.x + dir * 4, mouth.y + 1)
            .setScale(0.45 + Math.sin(a.elapsed * 0.03) * 0.12)
            .setAlpha(0.92);
        }
        if (groundGlow) {
          const glowX = mouth.x + dir * 74;
          const glowY = a.baseY + SHADOW_DROP_Y - 12;
          groundGlow.setVisible(true)
            .setPosition(glowX, glowY)
            .setAlpha(0.18 + Math.sin(a.elapsed * 0.025) * 0.04)
            .setScale(1.0 + Math.sin(a.elapsed * 0.02) * 0.12);
        }
        if (a.breathTimer <= 0) {
          a.breathing = false;
          if (scene.anims.exists(FLY_ANIM_KEY)) sprite.play(FLY_ANIM_KEY, true);
          mouthFlare?.setVisible(false);
          groundGlow?.setVisible(false);
        }
      }

      this.updateFlames(a, delta);

      const out = fromLeft ? a.baseX > a.endX : a.baseX < a.endX;
      if (out && a.flames.length === 0) {
        this.clearActive();
        this.timer = 140_000 + Math.random() * 180_000;
      } else if (out) {
        // Esconde o dragao enquanto as ultimas chamas se dissipam
        sprite.setVisible(false);
        shadow?.setVisible(false);
        mouthFlare?.setVisible(false);
        groundGlow?.setVisible(false);
      }
      return;
    }

    this.timer -= delta;
    if (this.timer > 0) return;
    if (scene.regionWorld?.currentRegion?.() === 'caverna' || scene.campaign?.ui?.isBlocking || scene.isUiPaused?.()) return;
    this.spawn();
  }

  spawn(options = {}) {
    const scene = this.scene;
    if (!scene.textures?.exists?.(TEXTURE_KEY)) return null;
    ensureDragonAnimations(scene);

    const cam = scene.cameras.main;
    const view = cam.worldView;
    const viewW = view?.width || (cam.width / (cam.zoom || 1));
    const viewH = view?.height || (cam.height / (cam.zoom || 1));
    const leftEdge = view?.x ?? cam.scrollX;
    const topEdge = view?.y ?? cam.scrollY;
    const centerY = topEdge + viewH * 0.36;

    const fromLeft = options.fromLeft ?? (Math.random() < 0.5);
    const padX = Math.max(150, viewW * 0.22);
    const startX = options.breatheImmediately
      ? leftEdge + (fromLeft ? viewW * 0.22 : viewW * 0.78)
      : (fromLeft ? leftEdge - padX : leftEdge + viewW + padX);
    const endX = fromLeft ? leftEdge + viewW + padX : leftEdge - padX;
    const baseY = options.yOffset !== undefined
      ? centerY + options.yOffset
      : topEdge + viewH * (0.22 + Math.random() * 0.22);

    const sprite = scene.add.sprite(startX, baseY, TEXTURE_KEY, 0)
      .setOrigin(0.5)
      .setDepth(OVERLAY_DEPTH + 4305)
      .setScale(1.02)
      .setFlipX(!fromLeft);
    sprite.skipBillboard = true;
    sprite.play(FLY_ANIM_KEY);
    scene.hudCamera?.ignore(sprite);

    const shadow = scene.add.graphics().setDepth(5);
    shadow.skipBillboard = true;
    scene.hudCamera?.ignore(shadow);
    shadow.fillStyle(0x0e071b, 0.26);
    shadow.fillEllipse(0, 0, 124, 30);
    shadow.fillStyle(0x0e071b, 0.14);
    shadow.fillEllipse(0, 0, 168, 44);
    shadow.setPosition(startX, baseY + SHADOW_DROP_Y);

    // Reflexo suave de fogo no chao durante o sopro (estritamente abaixo da profundidade dos personagens!)
    const groundGlow = scene.add.graphics().setDepth(6).setBlendMode(Phaser.BlendModes.ADD).setVisible(false);
    groundGlow.skipBillboard = true;
    scene.hudCamera?.ignore(groundGlow);
    groundGlow.fillStyle(0xff7a14, 0.55);
    groundGlow.fillEllipse(0, 0, 130, 52);
    groundGlow.fillStyle(0xffeb57, 0.45);
    groundGlow.fillEllipse(0, 0, 68, 28);

    // Clarao incandescente na boca aberta enquanto cospe fogo
    let mouthFlare = null;
    if (hasVfxFrame(scene, 'explosion-0')) {
      mouthFlare = scene.add.image(startX, baseY, 'vfx', 'explosion-0')
        .setOrigin(0.5)
        .setDepth(OVERLAY_DEPTH + 4310)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setVisible(false);
      mouthFlare.skipBillboard = true;
      scene.hudCamera?.ignore(mouthFlare);
    }

    this.active = {
      sprite,
      shadow,
      groundGlow,
      mouthFlare,
      flames: [],
      fromLeft,
      speed: options.speed ?? (125 + Math.random() * 45),
      startX,
      endX,
      baseX: startX,
      baseY,
      elapsed: 0,
      hasBreathed: false,
      breathing: false,
      breatheImmediately: Boolean(options.breatheImmediately),
      breatheStart: 0.28 + Math.random() * 0.12,
      breathDuration: options.breatheImmediately ? 2800 : 2100,
      breathTimer: 0,
      emitAccum: 0,
      emitTick: 0
    };

    scene.audio?.playRoar?.();
    scene.ui?.showMessage?.('Um dragao de fogo cruza os ceus da vila!');
    return this.active;
  }
}
