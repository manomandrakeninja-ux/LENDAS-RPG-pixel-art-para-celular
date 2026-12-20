import Phaser from 'phaser';
import { PixelCanvas } from '../art/pixel.js';
import { MONSTER_SIZES, drawMonsterFrame } from '../art/monsters.js';
import { BOSS_CONFIG } from '../data/boss.js';
import { quantizePixels } from '../art/palette.js';
import {
  COMBAT_FEEL_CONFIG,
  cameraPunch,
  computeActorMotion,
  dampVelocity,
  expDamp,
  impactRecoil,
  resolveFlipXWithHysteresis
} from './CombatFeel.js';
import * as VfxBurst from './VfxBurst.js';

const BOSS_TEXTURE = 'boss-biome-titan';

export class BiomeBoss extends Phaser.GameObjects.Container {
  constructor(scene, x, y, saved = {}) {
    super(scene, x, y);
    scene.add.existing(this);
    scene.physics.add.existing(this);
    this.body.setSize(54, 50);
    this.body.setOffset(-27, -25);
    this.body.setCollideWorldBounds(true);
    this.setDepth(y + 30);

    this.kind = 'boss';
    this.isBoss = true;
    this.isElite = false;
    this.name = BOSS_CONFIG.name;
    this.maxHealth = BOSS_CONFIG.maxHealth;
    // Saves antigos guardavam a vida sobre 500: mantém a mesma proporção na vida nova.
    const savedMax = Number(saved.maxHealth) || 500;
    const savedHealth = Number(saved.health);
    this.health = Number.isFinite(savedHealth) && savedHealth > 0
      ? Math.min(this.maxHealth, Math.max(1, Math.round((savedHealth / savedMax) * this.maxHealth)))
      : this.maxHealth;
    // Travado (área restrita) até a missão anterior à do Golem ser concluída.
    this.locked = false;
    this.enraged = this.health <= this.maxHealth * 0.5;
    this.damage = BOSS_CONFIG.damage;
    this.speed = this.enraged ? Math.round(BOSS_CONFIG.speed * 1.18) : BOSS_CONFIG.speed;
    this.dead = Boolean(saved.defeated);
    this.patternIndex = 0;
    this.patternCooldown = BOSS_CONFIG.patternCooldownMs;
    this.patternHistory = [];
    this.effectsCreated = [];
    this.projectiles = [];
    this.telegraph = null;
    this.state = 'idle';
    this.pattern = null;
    this.stage = null;
    this.timer = 0;
    this.telegraphTotal = 0;
    this.chargeAngle = 0;
    this.volleyAngle = 0;
    this.chargeTrailMs = 0;
    this.patternHit = false;
    this.introduced = false;

    this.ensureTexture();
    this.ensureProjectileTexture();
    this.sprite = scene.add.sprite(0, -3, BOSS_TEXTURE).setOrigin(0.5, 0.9);
    this.sprite.__fluidManaged = true;
    this.sprite.__baseScaleX = this.sprite.scaleX || 1;
    this.sprite.__baseScaleY = this.sprite.scaleY || 1;
    this.sprite.__recoilScaleX = 1;
    this.sprite.__recoilScaleY = 1;
    this.animPhase = 0;
    this.smoothTiltX = 0;
    this.activeDuration = 0;
    this._velTmp = { x: 0, y: 0 };
    this.add(this.sprite);
    this.cracks = scene.add.graphics();
    this.add(this.cracks);
    this.drawCracks();
    this.aura = scene.add.image(0, 0, 'vfx', 'ring-0')
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(0.28)
      .setTint(0xe36b55)
      .setScale(1.8);
    this.add(this.aura);
    scene.tweens.add({
      targets: this.aura,
      scale: 2.25,
      alpha: 0.12,
      duration: 900,
      yoyo: true,
      repeat: -1
    });
    // Ponto fraco pulsante (BOSS_CONFIG.weakPoint): círculo no peito do golem.
    this.weakMarker = scene.add.graphics();
    this.weakMarker.skipBillboard = true;
    this.add(this.weakMarker);
    if (this.dead) this.setVisible(false);
  }

  ensureTexture() {
    if (this.scene.textures.exists(BOSS_TEXTURE)) return;
    const size = MONSTER_SIZES.titan.size;
    const texture = this.scene.textures.createCanvas(BOSS_TEXTURE, size, size);
    // Titã de lava: blocos de rocha escura com rachaduras incandescentes (src/art/monsters.js).
    const golem = drawMonsterFrame('titan', size, 0);
    texture.getContext().putImageData(new ImageData(quantizePixels(golem).data, size, size), 0, 0);
    texture.setFilter(Phaser.Textures.FilterMode.NEAREST);
    texture.refresh();
  }

  ensureProjectileTexture() {
    if (this.scene.textures.exists('boss-projectile')) return;
    const texture = this.scene.textures.createCanvas('boss-projectile', 10, 10);
    // Bola de magma.
    const ball = new PixelCanvas(10, 10);
    ball.shadedEllipse(5, 5, 4, 4, ['#8e2a14', '#e0602a', '#ffb04a', '#fff0b0']);
    ball.outline({ strength: 0.5 });
    texture.getContext().putImageData(new ImageData(quantizePixels(ball).data, 10, 10), 0, 0);
    texture.setFilter(Phaser.Textures.FilterMode.NEAREST);
    texture.refresh();
  }

  update(delta, player) {
    if (this.dead) return;
    if (this.locked) {
      // Área restrita: o golem fica parado guardando o núcleo e não ataca.
      if (this.state !== 'idle') this.endPattern();
      this.body.setVelocity(0, 0);
      this.updateProjectiles(delta, player);
      this.setDepth(this.y + 30);
      return;
    }
    const distance = Phaser.Math.Distance.Between(this.x, this.y, player.x, player.y);
    // Rugido dramático de entrada com onda de choque quando o herói se aproxima pela primeira vez.
    if (!this.introduced && distance <= BOSS_CONFIG.detectionRange * 0.85) {
      this.introduced = true;
      VfxBurst.spawnFuryRing?.(this.scene, this.x, this.y, { scale: 1.8 });
      VfxBurst.spawnPunchImpact?.(this.scene, this.x, this.y - 8, { strong: true, scale: 1.5, tint: 0xff8a3d });
      this.scene.cameras?.main?.shake?.(260, 0.008, true);
      this.scene.audio?.playRoar?.();
    }
    if (this.state === 'idle') {
      this.patternCooldown = Math.max(0, this.patternCooldown - delta);
      if (distance <= BOSS_CONFIG.detectionRange) {
        const angle = Phaser.Math.Angle.Between(this.x, this.y, player.x, player.y);
        const velocity = distance < 90 ? 0 : this.speed;
        const out = dampVelocity(this.body.velocity.x, this.body.velocity.y, Math.cos(angle) * velocity, Math.sin(angle) * velocity, delta, 95, 110, this._velTmp);
        this.body.setVelocity(out.x, out.y);
        this.sprite.setFlipX(resolveFlipXWithHysteresis(player.x - this.x, this.sprite.flipX, 24));
      } else {
        const out = dampVelocity(this.body.velocity.x, this.body.velocity.y, 0, 0, delta, 95, 110, this._velTmp);
        this.body.setVelocity(out.x, out.y);
      }
      if (this.patternCooldown <= 0 && distance <= BOSS_CONFIG.attackRange) {
        this.startPattern(BOSS_CONFIG.patterns[this.patternIndex % BOSS_CONFIG.patterns.length]);
        this.patternIndex += 1;
      }
    } else {
      this.updatePattern(delta, player);
    }
    this.updateProjectiles(delta, player);
    this.updateFluidVisual(delta);
    this.drawWeakMarker();
    this.setDepth(this.y + 30);
  }

  /** Movimento secundário pesado do Titã: respiração profunda, marcha compassada, agachamento de preparo e avanço. */
  updateFluidVisual(delta) {
    const vx = this.body?.velocity?.x ?? 0;
    const vy = this.body?.velocity?.y ?? 0;
    const speedRatio = Phaser.Math.Clamp(Math.hypot(vx, vy) / Math.max(30, this.speed), 0, 1.4);
    if (speedRatio > 0.05) this.animPhase += (delta / 1000) * (3.8 + speedRatio * 4.2);
    const normX = Phaser.Math.Clamp(vx / Math.max(40, this.speed), -1, 1);
    this.smoothTiltX = expDamp(this.smoothTiltX, normX, 110, delta);
    const windupProgress = this.stage === 'telegraph' && this.telegraphTotal > 0
      ? 1 - Math.max(0, this.timer) / this.telegraphTotal
      : -1;
    const attackProgress = this.stage === 'active' && this.activeDuration > 0
      ? 1 - Math.max(0, this.timer) / this.activeDuration
      : -1;
    const motion = computeActorMotion({
      archetype: 'heavy',
      phase: this.animPhase,
      speedRatio,
      moveDirX: this.smoothTiltX,
      faceSign: this.sprite.flipX ? -1 : 1,
      timeMs: this.scene?.time?.now ?? 0,
      windupProgress,
      attackProgress
    });
    const bx = this.sprite.__baseScaleX ?? 1;
    const by = this.sprite.__baseScaleY ?? 1;
    const rx = this.sprite.__recoilScaleX ?? 1;
    const ry = this.sprite.__recoilScaleY ?? 1;
    this.sprite.setScale(bx * motion.scaleX * rx, by * motion.scaleY * ry);
    this.sprite.setRotation(motion.tiltRad);
    this.sprite.x = motion.offsetX;
    this.sprite.y = -3 + motion.offsetY;
  }

  /** Círculo pulsante no ponto fraco do golem (dano dobrado ali). */
  drawWeakMarker() {
    const wp = BOSS_CONFIG.weakPoint;
    const g = this.weakMarker;
    if (!wp || this.dead) { g.clear(); return; }
    const pulse = 1 + Math.sin(this.scene.time.now / 240) * 0.15;
    g.clear();
    g.lineStyle(3, 0xffd76b, 0.95);
    g.strokeCircle(wp.dx, wp.dy, wp.radius * 0.45 * pulse);
    g.fillStyle(0xffb04a, 0.5);
    g.fillCircle(wp.dx, wp.dy, 7 * pulse);
    g.lineStyle(2, 0xfff0b0, 0.8);
    g.strokeCircle(wp.dx, wp.dy, 11 * pulse);
  }

  startPattern(pattern) {
    if (this.dead || !BOSS_CONFIG.patterns.includes(pattern)) return false;
    this.clearTelegraph();
    this.pattern = pattern;
    this.state = pattern;
    this.stage = 'telegraph';
    this.patternHit = false;
    this.timer = pattern === 'charge' ? 700 : pattern === 'slam' ? 800 : 500;
    this.telegraphTotal = this.timer;
    this.chargeTrailMs = 0;
    if (this.scene?.player) {
      const toPlayer = Phaser.Math.Angle.Between(this.x, this.y, this.scene.player.x, this.scene.player.y);
      this.chargeAngle = toPlayer;
      this.volleyAngle = toPlayer;
    }
    this.patternHistory.push(pattern);
    this.createTelegraph(pattern);
    this.scene.audio?.playTelegraph?.();
    return true;
  }

  createTelegraph(pattern) {
    const scene = this.scene;
    const gfx = scene.add.graphics().setDepth(this.y + 27);
    gfx.skipBillboard = true;
    scene.hudCamera?.ignore(gfx);
    this.telegraph = gfx;
    this.drawTelegraph(0);
  }

  drawTelegraph(progress) {
    const g = this.telegraph;
    if (!g || !this.active) return;
    const p = Phaser.Math.Clamp(progress, 0, 1);
    const urgent = p >= 0.72;
    const lineCol = urgent ? 0xfff0a0 : 0xffb06f;
    const fillCol = urgent ? 0xff4c3b : 0xe45d4f;
    g.clear();
    g.setDepth(this.y + 27);
    if (this.pattern === 'charge') {
      const len = 210;
      const halfW = 11;
      const angle = this.chargeAngle;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const px = -sin * halfW;
      const py = cos * halfW;
      const endX = this.x + cos * len;
      const endY = this.y + sin * len;
      // Faixa externa do trajeto da investida.
      g.fillStyle(fillCol, 0.22);
      g.beginPath();
      g.moveTo(this.x + px, this.y + py);
      g.lineTo(endX + px, endY + py);
      g.lineTo(endX - px, endY - py);
      g.lineTo(this.x - px, this.y - py);
      g.closePath();
      g.fillPath();
      g.lineStyle(urgent ? 3 : 2, lineCol, 0.7 + p * 0.3);
      g.strokePath();
      // Barra interna de progresso avançando até o instante do avanço.
      const fillLen = Math.max(12, len * p);
      const fx = this.x + cos * fillLen;
      const fy = this.y + sin * fillLen;
      g.fillStyle(urgent ? 0xffc864 : fillCol, 0.38);
      g.beginPath();
      g.moveTo(this.x + px * 0.75, this.y + py * 0.75);
      g.lineTo(fx + px * 0.75, fy + py * 0.75);
      g.lineTo(fx - px * 0.75, fy - py * 0.75);
      g.lineTo(this.x - px * 0.75, this.y - py * 0.75);
      g.closePath();
      g.fillPath();
    } else if (this.pattern === 'slam') {
      const maxR = 145;
      g.lineStyle(urgent ? 4 : 3, lineCol, 0.7 + p * 0.3);
      g.strokeCircle(this.x, this.y, maxR);
      g.fillStyle(fillCol, 0.14 + p * 0.22);
      g.fillCircle(this.x, this.y, Math.max(14, maxR * p));
      if (urgent) {
        g.lineStyle(2, 0xffffff, 0.8);
        g.strokeCircle(this.x, this.y, maxR * p);
      }
    } else {
      const span = this.enraged ? 2 : 1;
      const baseAngle = this.volleyAngle;
      for (let index = -span; index <= span; index += 1) {
        const angle = baseAngle + index * 0.22;
        const len = 155;
        const endX = this.x + Math.cos(angle) * len;
        const endY = this.y + Math.sin(angle) * len;
        g.lineStyle(urgent ? 4 : 2.5, lineCol, 0.45 + p * 0.5);
        g.lineBetween(this.x, this.y - 4, endX, endY - 4);
      }
    }
  }

  clearTelegraph() {
    this.telegraph?.destroy();
    this.telegraph = null;
  }

  updatePattern(delta, player) {
    this.timer -= delta;
    if (this.stage === 'telegraph') {
      const progress = this.telegraphTotal > 0 ? 1 - Math.max(0, this.timer) / this.telegraphTotal : 1;
      // Trava a mira nos últimos 160 ms do aviso para o jogador conseguir esquivar lateralmente.
      if (this.pattern === 'charge' && this.timer > 160) {
        this.chargeAngle = Phaser.Math.Angle.Between(this.x, this.y, player.x, player.y);
      } else if (this.pattern === 'volley' && this.timer > 120) {
        this.volleyAngle = Phaser.Math.Angle.Between(this.x, this.y, player.x, player.y);
      }
      this.drawTelegraph(progress);
      if (this.timer <= 0) {
        this.stage = 'active';
        this.activeDuration = this.pattern === 'charge' ? 450 : 220;
        this.timer = this.activeDuration;
        this.executePattern(player);
      }
      return;
    }

    if (this.pattern === 'charge') {
      const chargeSpeed = this.enraged ? 515 : 470;
      this.body.setVelocity(Math.cos(this.chargeAngle) * chargeSpeed, Math.sin(this.chargeAngle) * chargeSpeed);
      this.chargeTrailMs += delta;
      if (this.chargeTrailMs >= 70) {
        this.chargeTrailMs = 0;
        this.scene.effects?.spawnDust?.(this.x, this.y + 8, 3, 0xff8b42);
      }
      if (!this.patternHit && Phaser.Math.Distance.Between(this.x, this.y, player.x, player.y) < 62) {
        this.patternHit = true;
        player.damage(this.damage, this, { fullDamage: true });
      }
    } else {
      this.body.setVelocity(0, 0);
    }
    if (this.timer <= 0) this.endPattern();
  }

  executePattern(player) {
    this.clearTelegraph();
    this.effectsCreated.push(this.pattern);
    if (this.pattern === 'charge') {
      VfxBurst.spawnDashStreak?.(this.scene, this.x, this.y - 6, this.chargeAngle, { scale: 1.45 });
      VfxBurst.spawnDustPuff?.(this.scene, this.x, this.y + 12, { scale: 1.35 });
    } else if (this.pattern === 'slam') {
      const ring = this.scene.add.circle(this.x, this.y, 28, 0xffb060, 0.36)
        .setStrokeStyle(4, 0xffe1a0)
        .setDepth(this.y + 29);
      ring.skipBillboard = true;
      this.scene.hudCamera?.ignore(ring);
      this.scene.tweens.add({
        targets: ring,
        radius: 155,
        alpha: 0,
        duration: 420,
        onComplete: () => ring.destroy()
      });
      VfxBurst.spawnMagmaEruption?.(this.scene, this.x, this.y, { scale: 1.55 });
      VfxBurst.spawnExplosion?.(this.scene, this.x, this.y, { scale: 1.6 });
      VfxBurst.spawnPunchImpact?.(this.scene, this.x, this.y, { strong: true, scale: 1.55, tint: 0xff9a4a });
      this.scene.effects?.spawnImpact?.(this.x, this.y, { tint: 0xff9a4a, strong: true });
      this.scene.audio?.playExplosion?.({ heavy: true });
      if (Phaser.Math.Distance.Between(this.x, this.y, player.x, player.y) < 155) {
        player.damage(this.damage, this, { fullDamage: true });
      }
      this.scene.cameras.main.shake(240, 0.008, true);
    } else if (this.pattern === 'volley') {
      this.scene.audio?.playMagicCast?.();
      const baseAngle = this.volleyAngle || Phaser.Math.Angle.Between(this.x, this.y, player.x, player.y);
      const span = this.enraged ? 2 : 1;
      for (let index = -span; index <= span; index += 1) {
        const angle = baseAngle + index * 0.22;
        const projectile = this.scene.add.image(this.x, this.y - 6, 'boss-projectile')
          .setDepth(this.y + 31)
          .setScale(1.5);
        projectile.skipBillboard = true;
        this.scene.hudCamera?.ignore(projectile);
        const speed = this.enraged ? 305 : 280;
        this.projectiles.push({
          image: projectile,
          velocityX: Math.cos(angle) * speed,
          velocityY: Math.sin(angle) * speed,
          age: 0
        });
      }
    }
  }

  updateProjectiles(delta, player) {
    const seconds = delta / 1000;
    for (const projectile of [...this.projectiles]) {
      projectile.age += delta;
      projectile.image.x += projectile.velocityX * seconds;
      projectile.image.y += projectile.velocityY * seconds;
      if (Phaser.Math.Distance.Between(projectile.image.x, projectile.image.y, player.x, player.y) < 27) {
        player.damage(this.damage, this, { fullDamage: true });
        VfxBurst.spawnExplosion?.(this.scene, projectile.image.x, projectile.image.y, { scale: 0.72 });
        projectile.image.destroy();
        this.projectiles = this.projectiles.filter((entry) => entry !== projectile);
      } else if (projectile.age > 1400) {
        projectile.image.destroy();
        this.projectiles = this.projectiles.filter((entry) => entry !== projectile);
      }
    }
  }

  endPattern() {
    this.clearTelegraph();
    this.state = 'idle';
    this.pattern = null;
    this.stage = null;
    this.timer = 0;
    this.patternCooldown = this.enraged
      ? Math.round(BOSS_CONFIG.patternCooldownMs * 0.78)
      : BOSS_CONFIG.patternCooldownMs;
    this.body.setVelocity(0, 0);
  }

  drawCracks() {
    if (!this.cracks) return;
    this.cracks.clear().lineStyle(2, 0xffb340, 0.95);
    for (let i = 0; i < 3 && this.health <= this.maxHealth * (0.75 - i * 0.25); i++) {
      const x = [0,-15,15][i];
      this.cracks.beginPath().moveTo(x,-39).lineTo(x-4,-31).lineTo(x+2,-29).lineTo(x-3,-20).strokePath();
    }
  }

  hit(amount, angle = null, assisted = false) {
    if (this.dead || this.locked) return false;
    const before = this.health;
    if (!assisted && this.brittleUntil > this.scene.time.now) amount = Math.round(amount * 1.55);
    this.health = Math.max(0, this.health - Math.max(0, Number(amount) || 0));
    this.drawCracks();
    if (!assisted && before > this.health) this.scene.lan?.shareGolemHit?.(before - this.health);
    this.scene.onBossDamaged?.(this);
    this.sprite.setTintFill(0xffffff);
    impactRecoil(this.scene, this.sprite, { scaleX: 1.08, scaleY: 0.93, durationMs: 75 });
    if (angle !== null) {
      const heavy = amount >= 60;
      this.scene.effects?.spawnDirectionalHit?.(this.x, this.y - 16, angle, { tint: 0xffd76b, count: 8, crit: heavy });
      cameraPunch(this.scene, angle, COMBAT_FEEL_CONFIG.cameraPunch.normalPx);
      if (heavy) this.scene.audio?.playCrit?.();
    }
    this.scene.time.delayedCall(80, () => {
      if (this.active) this.sprite.clearTint();
    });
    // Fase 2 (<= 50% de vida): ativa Fúria com onda visual, velocidade maior e ataques mais intensos.
    if (!this.enraged && this.health > 0 && this.health <= this.maxHealth * 0.5) {
      this.enraged = true;
      this.speed = Math.round(BOSS_CONFIG.speed * 1.18);
      this.aura?.setTint(0xff9636);
      VfxBurst.spawnFuryRing?.(this.scene, this.x, this.y, { scale: 1.65 });
      VfxBurst.spawnMagmaEruption?.(this.scene, this.x, this.y - 6, { scale: 1.35 });
      VfxBurst.spawnExplosion?.(this.scene, this.x, this.y - 10, { scale: 1.25 });
      this.scene.effects?.spawnImpact?.(this.x, this.y - 10, { tint: 0xff9636, strong: true });
      this.scene.cameras?.main?.shake?.(260, 0.009, true);
      this.scene.audio?.playRoar?.();
      this.scene.audio?.playExplosion?.({ heavy: true });
      this.scene.ui?.showMessage?.('🔥 Golem de Fogo entrou em FÚRIA!');
    }
    if (this.health <= 0) {
      this.clearTelegraph();
      VfxBurst.spawnExplosion?.(this.scene, this.x, this.y - 12, { scale: 1.85 });
      VfxBurst.spawnLootFountain?.(this.scene, this.x, this.y - 6, { scale: 1.4 });
      this.scene.audio?.playExplosion?.({ heavy: true });
      this.scene.audio?.playLootSparkle?.();
      this.scene.audio?.playEnemyDefeat?.();
      this.dead = true;
      this.body.setVelocity(0, 0);
      this.body.enable = false;
      return true;
    }
    return false;
  }

  serialize() {
    return { defeated: this.dead, health: this.health, maxHealth: this.maxHealth };
  }

  /** Volta à vida (save antigo em que o golem já tinha sido derrotado antes da missão). */
  revive(ratio = 1) {
    this.dead = false;
    this.health = Math.max(1, Math.round(this.maxHealth * ratio));
    this.drawCracks();
    this.enraged = ratio <= 0.5;
    this.speed = this.enraged ? Math.round(BOSS_CONFIG.speed * 1.18) : BOSS_CONFIG.speed;
    this.body.enable = true;
    this.setVisible(true);
    this.setActive(true);
  }

  destroy(fromScene) {
    this.clearTelegraph();
    for (const projectile of this.projectiles) projectile.image?.destroy();
    this.projectiles = [];
    super.destroy(fromScene);
  }
}
