import { scaledAmount, scaledChance } from '../data/dropScale.js';
import { scaleEnemy } from '../data/enemyScaling.js';
import Phaser from 'phaser';
import { COMBAT_CONFIG } from '../data/combat.js';
import { ELITE_CONFIG, ENEMY_TYPES } from '../data/enemies.js';
import { SPAWNING_CONFIG } from '../data/spawning.js';
import { enemyCanvasSize, ensureEmissiveTexture, ensureProxyEnemyTexture, resolveEnemyVisual } from './EnemyVisual.js';
import { OVERLAY_DEPTH } from './depths.js';
import {
  COMBAT_FEEL_CONFIG,
  cameraPunch,
  computeActorMotion,
  computeFlankOffset,
  computeObstacleAvoidance,
  computeSeparation,
  dampVelocity,
  expDamp,
  impactRecoil,
  inferElementForCombat,
  microHitstop,
  monsterArchetypeFor,
  resolveFlipXWithHysteresis,
  shouldLeash,
  telegraphDurationFor,
  walkTimeScale
} from './CombatFeel.js';

const randomBetween = (min, max) => min + Math.floor(Math.random() * (max - min + 1));

export class Enemy extends Phaser.GameObjects.Container {
  constructor(scene, x, y, type = 'slime', options = {}) {
    super(scene, x, y);
    scene.add.existing(this);
    scene.physics.add.existing(this);

    this.kind = type;
    this.definition = ENEMY_TYPES[type];
    this.isElite = options.elite ?? false;
    this.isNight = options.isNight ?? false;
    this.isMineGuard = Boolean(options.mineGuard);
    this.name = this.isMineGuard
      ? `Guarda-mina (${this.definition.name})`
      : `${this.definition.name}${this.isElite ? ` ${ELITE_CONFIG.label}` : ''}`;

    // Nível: espécie (ou o da região/caverna); abaixo do 15 os números são os de enemies.json.
    const scaled = scaleEnemy(this.definition, options.level ?? this.definition.level ?? 1);
    this.level = scaled.level;
    this.scaledXp = scaled.xp;
    this.coinScale = scaled.coinMultiplier;
    const night = this.isNight ? SPAWNING_CONFIG.nightScaling : null;
    this.maxHealth = Math.round(
      scaled.health *
      (this.isElite ? ELITE_CONFIG.healthMultiplier : 1) *
      (night?.healthMultiplier ?? 1)
    );
    this.health = this.maxHealth;
    this.damage = Math.round(
      scaled.damage *
      (this.isElite ? ELITE_CONFIG.damageMultiplier : 1) *
      (night?.damageMultiplier ?? 1)
    );
    this.baseSpeed = Math.round(
      this.definition.speed *
      (this.isElite ? ELITE_CONFIG.speedMultiplier : 1) *
      (night?.speedMultiplier ?? 1)
    );

    this.body.setSize(this.definition.hitbox.width, this.definition.hitbox.height);
    this.body.setOffset(-this.definition.hitbox.width / 2, -this.definition.hitbox.height / 2);
    this.body.setCollideWorldBounds(true);
    if (this.definition.ignoresObstacles) this.body.checkCollision.none = true;

    // A campanha cria inimigos com desenho e nome próprios sobre uma espécie base.
    if (options.name) this.name = options.name;
    this.visualKind = options.visual ?? type;
    this._has2DVisual = false;
    this.glowSprite = null;
    this.walkAnimation = null;
    this.attackFrameName = null;
    this.usingPlaceholder = true;
    this.placeholderShape = ENEMY_TYPES[type]?.placeholder?.shape ?? type;

    this.eliteAura = null;
    // Aura: dourada nos elites; invasores usam a cor própria (laranja; o líder, dourada).
    this.auraColor = options.auraColor ?? (this.isElite ? ELITE_CONFIG.auraColor : null);
    if (this.auraColor !== null) {
      this.eliteAura = scene.add.image(0, -2, 'vfx', 'ring-0')
        .setBlendMode(Phaser.BlendModes.ADD)
        .setAlpha(0.42)
        .setTint(this.auraColor);
      this.add(this.eliteAura);
    }

    let visualSize = enemyCanvasSize(this.visualKind, this.isElite);
    if (scene.is3DActive?.()) {
      // Em modo 3D o World3DRenderer desenha o rig 3D: evita decodificar sprites 2D e mapas emissivos no boot (dieta iOS).
      this.sprite = scene.add.sprite(0, -2, ensureProxyEnemyTexture(scene)).setOrigin(0.5, 0.82);
      this.sprite.__fluidManaged = true;
      this.sprite.__baseScaleX = this.sprite.scaleX || 1;
      this.sprite.__baseScaleY = this.sprite.scaleY || 1;
      this.sprite.__recoilScaleX = 1;
      this.sprite.__recoilScaleY = 1;
      this.add(this.sprite);
    } else {
      visualSize = this.ensure2DVisual() ?? visualSize;
    }
    this.once('destroy', () => {
      this.cancelTelegraph();
    });
    this.attackPoseMs = 0;

    const barY = -Math.max(22, Math.round((visualSize ?? 32) * 0.72));
    this.healthBarBack = scene.add.rectangle(0, barY, 28, 4, 0x2d2624).setVisible(false);
    this.healthBar = scene.add.rectangle(0, barY, 24, 2, 0xd96858).setVisible(false);
    this.add(this.healthBarBack);
    this.add(this.healthBar);

    this.cooldown = 0;
    // À distância: recua 2 passos e depois fica parado lutando por alguns segundos.
    this.retreatMs = 0;
    this.retreatSteps = 0;
    this.holdMs = 0;
    // Efeitos de status: queimadura (dano por segundo), lentidão e atordoamento (muralha, armadilha).
    this.burn = null;
    this.slow = null;
    this.stunMs = 0;
    this.phase = Phaser.Math.FloatBetween(0, Math.PI * 2);
    this.state = 'patrol';
    this.homeX = x;
    this.homeY = y;
    this.patrolX = x;
    this.patrolY = y;
    this.knockbackTimer = 0;
    this.knockbackX = 0;
    this.knockbackY = 0;
    // Telegrafo de ataque, flanco, desvio de obstáculos e limite de perseguição (leash).
    this.windupMs = 0;
    this.windupTotalMs = 0;
    this.windupKind = null;
    this.windupAngle = 0;
    this.telegraphGfx = null;
    this.flankSlot = 0;
    this.flankTotal = 1;
    this.leashing = false;
    this.lastStuckX = x;
    this.lastStuckY = y;
    this.stuckMs = 0;
    this.avoidMs = 0;
    this.avoidSide = this.phase > Math.PI ? 1 : -1;
    // Cinemática fluida: arquétipo de movimento, velocidade amortecida e histerese de flip.
    this.archetype = monsterArchetypeFor(type, this.definition);
    this.animPhase = this.phase;
    this.smoothTiltX = 0;
    this.flipLockMs = 0;
    this.attackPoseTotalMs = 280;
    this._velTmp = { x: 0, y: 0 };
    this.setDepth(y + 20);
  }

  /** Hidrata a arte 2D e camada emissiva sob demanda (chamado no boot 2D ou ao alternar de 3D para 2D). */
  ensure2DVisual() {
    if (this._has2DVisual || !this.scene) return null;
    this._has2DVisual = true;
    const scene = this.scene;
    const visual = resolveEnemyVisual(scene, this.visualKind, this.isElite);
    const texture = visual.texture;
    const frame = visual.frame;
    this.usingPlaceholder = visual.isPlaceholder;
    this.placeholderShape = visual.shape;
    this.walkAnimation = visual.animation;
    this.attackFrameName = visual.attackFrame ?? null;

    if (!this.sprite) {
      this.sprite = scene.add.sprite(0, -2, texture, frame).setOrigin(0.5, 0.82);
      this.sprite.__fluidManaged = true;
      this.sprite.__baseScaleX = this.sprite.scaleX || 1;
      this.sprite.__baseScaleY = this.sprite.scaleY || 1;
      this.sprite.__recoilScaleX = 1;
      this.sprite.__recoilScaleY = 1;
      this.add(this.sprite);
    } else {
      this.sprite.setTexture(texture, frame);
    }
    if (visual.animation && scene.anims.exists(visual.animation)) this.sprite.play(visual.animation);

    // Chefes: olhos, gemas e chamas brilham por cima da noite (camada aditiva que segue o quadro).
    // Comuns também (Fase 21 r3): 2-4 pontos com halo curto; a camada só aparece com a noite.
    if (!this.glowSprite && this.sprite.texture.getSourceImage()?.getContext) {
      this.glowSprite = scene.add.sprite(this.x, this.y, ensureEmissiveTexture(scene, texture, { boss: Boolean(this.definition.boss) }), frame)
        .setOrigin(0.5, 0.82)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDepth(OVERLAY_DEPTH + 4001);
      this.glowSprite.skipBillboard = true;
      scene.hudCamera?.ignore(this.glowSprite);
      this.syncGlow = () => {
        if (!this.active || !this.sprite || !this.glowSprite) return;
        // De dia o halo some; à noite (ou na caverna) acende com pulsação lenta.
        const night = Math.max(scene.camp?.lightLevel ?? 0, scene.regionWorld?.underground ? 0.72 : 0);
        const frameName = this.sprite.frame.name;
        if (this.glowSprite.frame.name !== frameName) this.glowSprite.setFrame(frameName);
        const r = this.rotation || 0;
        const c = r ? Math.cos(r) : 1;
        const s = r ? Math.sin(r) : 0;
        const gx = this.x + this.sprite.x * c - this.sprite.y * s;
        const gy = this.y + this.sprite.x * s + this.sprite.y * c;
        this.glowSprite.setPosition(gx, gy)
          .setRotation(r + (this.sprite.rotation || 0))
          .setFlipX(this.sprite.flipX).setScale(this.sprite.scaleX, this.sprite.scaleY)
          .setVisible(this.visible && this.sprite.visible && night > 0.02)
          .setAlpha(this.alpha * night * (0.82 + 0.18 * Math.sin(scene.time.now / 520 + this.x * 0.01)));
      };
      scene.events.on('postupdate', this.syncGlow);
      this.once('destroy', () => {
        scene.events.off('postupdate', this.syncGlow);
        this.glowSprite?.destroy();
        this.glowSprite = null;
      });
    }
    return visual.size;
  }

  /** Direção horizontal suave com histerese para evitar troca esquerda/direita a cada quadro. */
  updateFacingX(delta, vx, force = false) {
    this.flipLockMs = Math.max(0, this.flipLockMs - delta);
    if (force) {
      if (Math.abs(vx) > 2) this.sprite.setFlipX(vx < 0);
      this.flipLockMs = 90;
      return;
    }
    if (this.flipLockMs > 0) return;
    const nextFlip = resolveFlipXWithHysteresis(vx, this.sprite.flipX, 14);
    if (nextFlip !== this.sprite.flipX) {
      this.sprite.setFlipX(nextFlip);
      this.flipLockMs = 120;
    }
  }

  /** Velocidade amortecida exponencialmente (sem trocas secas de 1 quadro). */
  steerVelocity(targetX, targetY, delta, accelMs = 70, decelMs = 85) {
    const curX = this.body?.velocity?.x ?? 0;
    const curY = this.body?.velocity?.y ?? 0;
    const out = dampVelocity(curX, curY, targetX, targetY, delta, accelMs, decelMs, this._velTmp);
    this.body.setVelocity(out.x, out.y);
  }

  get speed() {
    const slowFactor = this.slow ? 1 - this.slow.ratio : 1;
    return this.baseSpeed * slowFactor * (this.speedFactor ?? 1) * (this.enraged ? this.definition.rage.speedMultiplier : 1);
  }

  /** Fúria: abaixo da vida limite (ex.: 30%) a espécie ganha velocidade e dano. */
  get enraged() {
    const rage = this.definition.rage;
    return Boolean(rage) && this.health / this.maxHealth < rage.healthRatio;
  }

  get currentDamage() {
    return Math.round(this.damage * (this.enraged ? this.definition.rage.damageMultiplier : 1));
  }

  /** Movimento de quem ataca de longe (bruxa, pirata...): recua 2 passos e fica parado lutando. */
  rangedMove(delta, dx, dy, distance) {
    const ranged = this.definition.ranged;
    const awayX = distance > 0 ? -dx / distance : 0;
    const awayY = distance > 0 ? -dy / distance : 0;
    this.updateFacingX(delta, dx, Math.abs(dx) > 24);
    if (this.holdMs > 0) {
      this.holdMs = Math.max(0, this.holdMs - delta);
      this.steerVelocity(0, 0, delta, 65, 75);
    } else if (this.retreatMs > 0) {
      this.retreatMs = Math.max(0, this.retreatMs - delta);
      this.steerVelocity(awayX * this.speed * 1.15, awayY * this.speed * 1.15, delta, 65, 80);
      if (this.retreatMs === 0) {
        this.retreatSteps += 1;
        if (this.retreatSteps >= 2) {
          this.retreatSteps = 0;
          this.holdMs = 3000;
        }
      }
    } else if (distance < ranged.keepDistance * 0.75) {
      this.retreatMs = 420;
      this.steerVelocity(awayX * this.speed * 1.15, awayY * this.speed * 1.15, delta, 65, 80);
    } else if (distance > ranged.range * 0.9) {
      this.retreatSteps = 0;
      this.steerVelocity((dx / distance) * this.speed, (dy / distance) * this.speed, delta, 75, 85);
    } else {
      this.steerVelocity(0, 0, delta, 65, 80);
    }
  }

  applyBurn(dps, ms) {
    this.burn = { dps, remainingMs: ms, tickMs: 0 };
  }

  applySlow(ratio, ms) {
    if (!this.slow || ratio >= this.slow.ratio) this.slow = { ratio, remainingMs: ms };
    else this.slow.remainingMs = Math.max(this.slow.remainingMs, ms);
  }

  stun(ms) {
    this.stunMs = Math.max(this.stunMs, ms);
    if (this.windupKind) this.cancelTelegraph();
  }

  /** Inicia o aviso visual (telegrafo) antes do golpe para permitir esquiva/aparar com leitura clara. */
  startTelegraph(kind, angle) {
    this.cancelTelegraph();
    const duration = telegraphDurationFor(this.definition, this.isElite);
    this.windupKind = kind;
    this.windupTotalMs = duration;
    this.windupMs = duration;
    this.windupAngle = angle;
    if (this.scene?.add?.graphics) {
      this.telegraphGfx = this.scene.add.graphics().setDepth(this.y + 12);
      this.telegraphGfx.skipBillboard = true;
      this.scene.hudCamera?.ignore(this.telegraphGfx);
      this.drawTelegraph(0);
    }
    if (this.isElite || this.definition.paralyze || duration >= COMBAT_FEEL_CONFIG.telegraph.eliteMs) {
      this.scene?.audio?.playTelegraph?.();
    }
  }

  drawTelegraph(progress) {
    const g = this.telegraphGfx;
    if (!g || !this.active) return;
    const p = Phaser.Math.Clamp(progress, 0, 1);
    const urgent = p >= 0.68;
    const isRanged = this.windupKind === 'ranged';
    const radius = isRanged
      ? 22
      : Math.max(24, Math.min(62, (this.definition.attackRange ?? 36) * 0.92));
    const fillCol = isRanged ? 0xffc65c : (urgent ? 0xff4c3b : 0xff8a54);
    const lineCol = urgent ? 0xfff0a6 : (isRanged ? 0xffe48c : 0xffc278);
    g.clear();
    g.setDepth(this.y + 12);
    // Anel externo fixo mostrando o alcance do golpe.
    g.lineStyle(urgent ? 2.5 : 1.5, lineCol, 0.55 + p * 0.4);
    g.strokeCircle(this.x, this.y + 4, radius);
    // Preenchimento crescente de 0% até 100% indicando o instante exato do impacto.
    g.fillStyle(fillCol, 0.14 + p * 0.24);
    g.fillCircle(this.x, this.y + 4, Math.max(4, radius * p));
    if (!isRanged) {
      const tipX = this.x + Math.cos(this.windupAngle) * (radius * 0.85);
      const tipY = this.y + 4 + Math.sin(this.windupAngle) * (radius * 0.85);
      g.lineStyle(2, lineCol, 0.75);
      g.lineBetween(this.x, this.y + 4, tipX, tipY);
    }
    if (this.sprite?.active && !this.flashingHit) {
      this.sprite.setTint(urgent ? 0xffb38a : 0xffd2a6);
    }
  }

  cancelTelegraph() {
    this.windupMs = 0;
    this.windupTotalMs = 0;
    this.windupKind = null;
    if (this.telegraphGfx) {
      this.telegraphGfx.destroy();
      this.telegraphGfx = null;
    }
    if (this.sprite?.active && !this.flashingHit) {
      if (this.statusTint) this.sprite.setTint(this.statusTint);
      else if (this.isElite) this.sprite.setTint(ELITE_CONFIG.auraColor);
      else this.sprite.clearTint();
    }
  }

  /** Avança os efeitos de status e devolve o dano de queimadura deste quadro (aplicado pela cena). */
  tickStatus(delta) {
    this.stunMs = Math.max(0, this.stunMs - delta);
    if (this.slow) {
      this.slow.remainingMs -= delta;
      if (this.slow.remainingMs <= 0) this.slow = null;
    }
    let damage = 0;
    if (this.burn) {
      this.burn.remainingMs -= delta;
      this.burn.tickMs += delta;
      while (this.burn.tickMs >= 1000) {
        this.burn.tickMs -= 1000;
        damage += this.burn.dps;
      }
      if (this.burn.remainingMs <= 0) this.burn = null;
    }
    const tint = this.burn ? 0xffa36b : this.slow ? 0xa9e8ff : null;
    if (tint !== this.statusTint) {
      this.statusTint = tint;
      if (tint) this.sprite.setTint(tint);
      else this.sprite.clearTint();
    }
    return damage;
  }

  update(delta, player, context = {}) {
    this.cooldown = Math.max(0, this.cooldown - delta);
    this.knockbackTimer = Math.max(0, this.knockbackTimer - delta);
    if (this.stunMs > 0) {
      this.body.setVelocity(0, 0);
      this.setDepth(this.y + 20);
      this.updateHealthBar();
      return;
    }
    if (this.isRaider && context.raid) {
      context.raid.updateRaider(this, delta, player);
      this.setDepth(this.y + 20);
      this.updateHealthBar();
      return;
    }

    const dx = player.x - this.x;
    const dy = player.y - this.y;
    const distance = Math.hypot(dx, dy);
    // Invasores das missões de defesa atacam dentro do acampamento.
    const camp = this.ignoresSafeZone ? null : context.camp;
    const safeRadius = context.safeZoneRadius ?? SPAWNING_CONFIG.safeZoneRadius;
    const campDistance = camp ? Phaser.Math.Distance.Between(this.x, this.y, camp.x, camp.y) : Infinity;
    const playerInSafeZone = camp
      ? Phaser.Math.Distance.Between(player.x, player.y, camp.x, camp.y) < safeRadius
      : false;

    const enemyInSafeZone = campDistance < safeRadius;
    if (enemyInSafeZone) {
      // Recua para fora da zona segura em vez de ser teletransportado para a borda.
      if (this.windupKind) this.cancelTelegraph();
      this.leashing = false;
      this.state = 'return';
      const angle = campDistance > 0 ? Math.atan2(this.y - camp.y, this.x - camp.x) : this.phase;
      const retreatSpeed = Math.max(this.speed * 1.4, 90);
      this.steerVelocity(Math.cos(angle) * retreatSpeed, Math.sin(angle) * retreatSpeed, delta, 65, 80);
      this.updateFacingX(delta, Math.cos(angle) * retreatSpeed);
    } else if (this.knockbackTimer > 0) {
      this.body.setVelocity(this.knockbackX, this.knockbackY);
    } else if (this.prey && distance>128 && !this.windupKind) {
      const heading=Math.atan2(this.prey.y+this.flank*34-this.y,this.prey.x-this.x);
      this.steerVelocity(Math.cos(heading)*this.speed,Math.sin(heading)*this.speed,delta,100,80);
      this.updateFacingX(delta,this.prey.x-this.x,true);
    } else if (playerInSafeZone) {
      if (this.windupKind) this.cancelTelegraph();
      this.leashing = false;
      this.state = 'return';
      this.patrolAroundHome(delta);
    } else if (this.windupKind) {
      // Durante o telegrafo: trava o movimento (pequeno avanço de preparo), atualiza o anel e dispara no fim.
      this.windupAngle = Math.atan2(dy, dx);
      this.updateFacingX(delta, dx, true);
      this.windupMs = Math.max(0, this.windupMs - delta);
      const progress = this.windupTotalMs > 0 ? 1 - this.windupMs / this.windupTotalMs : 1;
      this.drawTelegraph(progress);
      if (this.windupKind === 'melee') {
        const creep = this.speed * 0.16;
        this.steerVelocity(Math.cos(this.windupAngle) * creep, Math.sin(this.windupAngle) * creep, delta, 80, 80);
      } else {
        this.steerVelocity(0, 0, delta, 60, 60);
      }
      if (this.windupMs <= 0) {
        const kind = this.windupKind;
        const strikeAngle = this.windupAngle;
        this.cancelTelegraph();
        if (kind === 'ranged' && this.scene.enemyProjectiles) {
          this.scene.enemyProjectiles.fire(this, player);
          this.scene.audio?.playMagicCast?.();
          this.cooldown = this.definition.attackCooldown;
          this.showAttackPose();
        } else if (kind === 'melee') {
          // Lunge curto de golpe: se o jogador esquivou para fora do alcance, o golpe passa no vazio!
          const strikeReach = this.definition.attackRange * COMBAT_FEEL_CONFIG.telegraph.whiffRangeMultiplier;
          this.cooldown = this.definition.attackCooldown;
          this.showAttackPose();
          // Pequeno impulso para frente no instante do golpe para dar sensação física.
          this.body.setVelocity(Math.cos(strikeAngle) * this.speed * 0.85, Math.sin(strikeAngle) * this.speed * 0.85);
          if (distance <= strikeReach) {
            if (player.damage(this.currentDamage, this)) {
              if (this.definition.paralyze) player.paralyze?.(this.definition.paralyze.durationMs);
            }
          } else {
            this.scene.effects?.spawnDust?.(this.x + Math.cos(strikeAngle) * 10, this.y + 6, 3, 0xb8ad8a);
          }
        }
      }
    } else {
      const homeDistance = Phaser.Math.Distance.Between(this.x, this.y, this.homeX, this.homeY);
      if (this.leashing) {
        if (homeDistance <= 85) {
          this.leashing = false;
        } else {
          this.state = 'return';
          const backAngle = Math.atan2(this.homeY - this.y, this.homeX - this.x);
          const bx = Math.cos(backAngle) * this.speed * 1.1;
          const by = Math.sin(backAngle) * this.speed * 1.1;
          this.steerVelocity(bx, by, delta, 75, 90);
          this.updateFacingX(delta, bx);
          // Regenera suavemente ao voltar para o território de origem.
          if (this.health < this.maxHealth) {
            this.health = Math.min(this.maxHealth, this.health + this.maxHealth * 0.04 * (delta / 1000));
          }
        }
      } else if (shouldLeash(this, distance, homeDistance)) {
        this.leashing = true;
        this.state = 'return';
      } else {
        const healthRatio = this.health / this.maxHealth;
        if (!this.noFlee && healthRatio <= this.definition.fleeHealthRatio && this.definition.fleeHealthRatio > 0) {
          this.state = 'flee';
          const fleeAngle = Math.atan2(this.y - player.y, this.x - player.x);
          const fx = Math.cos(fleeAngle) * this.speed;
          const fy = Math.sin(fleeAngle) * this.speed;
          this.steerVelocity(fx, fy, delta, 65, 80);
          this.updateFacingX(delta, fx);
        } else if (distance <= (this.perception ?? this.definition.perception)) {
          this.state = 'chase';
          if (this.definition.ranged) {
            this.rangedMove(delta, dx, dy, distance);
          } else {
            // Flanqueamento + separação entre aliados + desvio automático de obstáculos.
            let goalX = player.x;
            let goalY = player.y;
            // Depois de perder metade da vida, o capitão tenta sair da linha do combo.
            if (this.isElite && this.scene.time.now < this.sidestepUntil && distance < 135) {
              const side = Math.sin(this.phase) < 0 ? -1 : 1;
              goalX = this.x - dy * side;
              goalY = this.y + dx * side;
            } else if (distance > this.definition.attackRange * 1.15 && this.flankTotal > 1 && this.flankSlot > 0) {
              const offset = computeFlankOffset(this.flankSlot, this.flankTotal, Math.atan2(dy, dx));
              goalX += offset.x;
              goalY += offset.y;
            }
            const gdx = goalX - this.x;
            const gdy = goalY - this.y;
            const gdist = Math.hypot(gdx, gdy);
            let dirX = gdist > 0.01 ? gdx / gdist : 0;
            let dirY = gdist > 0.01 ? gdy / gdist : 0;

            // Separação suave evita empilhar vários monstros num único bloco.
            const sep = computeSeparation(this, context.peers ?? this.scene.enemies);
            dirX += sep.x;
            dirY += sep.y;

            // Detecta bloqueio em árvore/pedra/muro e aplica desvio tangencial temporário.
            this.stuckMs += delta;
            if (this.stuckMs >= COMBAT_FEEL_CONFIG.ai.stuckCheckMs) {
              const moved = Math.hypot(this.x - this.lastStuckX, this.y - this.lastStuckY);
              this.lastStuckX = this.x;
              this.lastStuckY = this.y;
              this.stuckMs = 0;
              const blocked = this.body?.blocked && !this.body.blocked.none;
              if ((blocked || moved < COMBAT_FEEL_CONFIG.ai.stuckMinDistance) && distance > this.definition.attackRange) {
                if (this.avoidMs > 0) this.avoidSide *= -1;
                this.avoidMs = COMBAT_FEEL_CONFIG.ai.avoidDurationMs;
              }
            }
            if (this.avoidMs > 0) {
              this.avoidMs = Math.max(0, this.avoidMs - delta);
              const avoided = computeObstacleAvoidance(dirX, dirY, this.avoidSide);
              dirX = avoided.x;
              dirY = avoided.y;
            }

            const finalLen = Math.hypot(dirX, dirY);
            if (finalLen > 0.01) {
              dirX /= finalLen;
              dirY /= finalLen;
            }
            const vx = dirX * this.speed;
            const vy = dirY * this.speed;
            this.steerVelocity(vx, vy, delta, 70, 85);
            this.updateFacingX(delta, distance < 48 ? dx : vx);
          }
        } else if (this.definition.behavior === 'patrol' || this.definition.behavior === 'pack') {
          this.state = 'patrol';
          this.patrolAroundHome(delta);
        } else {
          this.state = 'idle';
          this.steerVelocity(0, 0, delta, 70, 90);
        }
      }
    }

    const ranged = this.definition.ranged;
    if (!this.windupKind && !this.leashing && !enemyInSafeZone && !playerInSafeZone && this.cooldown === 0) {
      if (ranged && this.state === 'chase' &&
          distance > this.definition.attackRange && distance <= ranged.range && this.scene.enemyProjectiles) {
        this.startTelegraph('ranged', Math.atan2(dy, dx));
      } else if (distance <= this.definition.attackRange && this.canAttackInPack(player)) {
        this.startTelegraph('melee', Math.atan2(dy, dx));
      }
    }

    this.setDepth(this.y + 20);
    this.updateHealthBar();
    if (this.attackPoseMs > 0) {
      this.attackPoseMs = Math.max(0, this.attackPoseMs - delta);
      if (this.attackPoseMs <= 0 && this.walkAnimation && this.sprite.anims) this.sprite.play(this.walkAnimation);
    }
    if (this.eliteAura) {
      this.eliteAura.rotation += delta * 0.0015;
      this.eliteAura.setAlpha(0.36 + Math.sin(this.scene.time.now / 220 + this.phase) * 0.08);
    }
    this.updateFluidVisual(delta);
  }

  /** Aplica animação secundária fluida por arquétipo (slime, voador, quadrúpede, pesado, bípede) sem drift. */
  updateFluidVisual(delta) {
    const vx = this.body?.velocity?.x ?? 0;
    const vy = this.body?.velocity?.y ?? 0;
    const actualSpeed = Math.hypot(vx, vy);
    const refSpeed = Math.max(30, this.baseSpeed || 60);
    const speedRatio = Phaser.Math.Clamp(actualSpeed / refSpeed, 0, 1.4);
    const rate = this.archetype === 'slime' ? 5.6 : this.archetype === 'heavy' ? 4.4 : 5.8;
    if (speedRatio > 0.05) {
      this.animPhase += (delta / 1000) * (rate + speedRatio * 5.2);
    }
    // Sincroniza a cadência dos quadros de caminhada com a velocidade real do corpo.
    if (this.sprite?.anims?.isPlaying && this.attackPoseMs <= 0) {
      this.sprite.anims.timeScale = speedRatio > 0.06 ? walkTimeScale(speedRatio, 0.5, 1.32) : 0.45;
    }
    const camRot = this.scene?.cameras?.main?.rotation ?? 0;
    const screenVx = camRot ? (vx * Math.cos(camRot) - vy * Math.sin(camRot)) : vx;
    const normMoveX = Phaser.Math.Clamp(screenVx / refSpeed, -1, 1);
    this.smoothTiltX = expDamp(this.smoothTiltX, normMoveX, 85, delta);

    const windupProgress = this.windupKind && this.windupTotalMs > 0
      ? 1 - this.windupMs / this.windupTotalMs
      : -1;
    const attackProgress = this.attackPoseMs > 0 && this.attackPoseTotalMs > 0
      ? 1 - this.attackPoseMs / this.attackPoseTotalMs
      : -1;
    const motion = computeActorMotion({
      archetype: this.archetype,
      phase: this.animPhase,
      speedRatio: this.knockbackTimer > 0 ? 0 : speedRatio,
      moveDirX: this.knockbackTimer > 0 ? 0 : this.smoothTiltX,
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
    this.sprite.y = -2 + motion.offsetY;
  }

  /** Quadro de ataque (monstros pintados): segura a pose por um instante e volta a andar. */
  showAttackPose() {
    this.attackPoseTotalMs = 280;
    this.attackPoseMs = 280;
    if (!this.attackFrameName || !this.sprite?.anims) return;
    this.sprite.anims.stop();
    this.sprite.setFrame(this.attackFrameName);
  }

  patrolAroundHome(delta) {
    if (Phaser.Math.Distance.Between(this.x, this.y, this.patrolX, this.patrolY) < 18) {
      const angle = Phaser.Math.FloatBetween(0, Math.PI * 2);
      const radius = Phaser.Math.Between(45, 120);
      this.patrolX = Phaser.Math.Clamp(this.homeX + Math.cos(angle) * radius, 24, this.scene.worldBounds.width - 24);
      this.patrolY = Phaser.Math.Clamp(this.homeY + Math.sin(angle) * radius, 24, this.scene.worldBounds.height - 24);
    }
    const angle = Math.atan2(this.patrolY - this.y, this.patrolX - this.x);
    const vx = Math.cos(angle) * this.speed * 0.35;
    const vy = Math.sin(angle) * this.speed * 0.35;
    this.steerVelocity(vx, vy, delta, 110, 110);
    this.updateFacingX(delta, vx);
  }

  canAttackInPack(player) {
    if (!this.definition.packAttack.enabled) return true;
    const allies = (this.scene.enemies ?? []).filter((enemy) =>
      enemy !== this &&
      enemy.kind === this.kind &&
      enemy.state === 'chase' &&
      Phaser.Math.Distance.Between(enemy.x, enemy.y, player.x, player.y) <= this.definition.packAttack.radius
    );
    return allies.length < this.definition.packAttack.maxAttackers;
  }

  hit(amount, angle = null) {
    if (this.isElite && this.health > this.maxHealth / 2 && this.health - amount <= this.maxHealth / 2) {
      this.sidestepUntil = this.scene.time.now + 920;
    }
    this.health = Math.max(0, this.health - amount);
    const heavy = amount >= this.maxHealth * 0.25 || this.health <= 0;
    // Golpes fortes durante o preparo interrompem o telegrafo do inimigo comum.
    if (this.windupKind && heavy && !this.definition.boss) {
      this.cancelTelegraph();
      this.cooldown = Math.max(this.cooldown, 360);
    }
    // Acerto: 1 quadro branco puro (80 ms) + recuo elástico de pixel art e depois a cor volta.
    this.flashingHit = true;
    this.sprite.setTintFill(0xffffff);
    impactRecoil(this.scene, this.sprite, heavy
      ? { scaleX: COMBAT_FEEL_CONFIG.recoil.heavyScaleX, scaleY: COMBAT_FEEL_CONFIG.recoil.heavyScaleY }
      : undefined);
    this.scene.time.delayedCall(80, () => {
      this.flashingHit = false;
      if (!this.sprite || !this.active) return;
      this.statusTint = undefined;
      if (this.isElite) {
        this.sprite.setTint(ELITE_CONFIG.auraColor);
      } else {
        this.sprite.clearTint();
      }
    });
    const element = inferElementForCombat({
      enchant: this.scene?.camp?.equipment?.activeEnchant ?? null,
      enemyKind: this.kind,
      enemyDef: this.definition,
      jewelPoison: this.scene?.player?.jewelPoison ?? 0,
      region: this.scene?.regionWorld?.currentRegion?.() ?? null
    });
    if (angle !== null) {
      this.applyKnockback(angle);
      if (heavy && element !== 'steel') {
        this.scene.effects?.spawnElementalBurst?.(this.x, this.y - 10, element, { strong: this.health <= 0, angle });
      } else {
        this.scene.effects?.spawnDirectionalHit?.(this.x, this.y - 10, angle, {
          tint: heavy ? 0xffd76b : 0xffe0a0,
          count: heavy ? 9 : 5,
          crit: heavy
        });
      }
      cameraPunch(
        this.scene,
        angle,
        heavy ? COMBAT_FEEL_CONFIG.cameraPunch.finisherPx : COMBAT_FEEL_CONFIG.cameraPunch.normalPx
      );
      if (heavy) this.scene.audio?.playCrit?.();
      else microHitstop(this.scene, COMBAT_FEEL_CONFIG.hitstop.normalMs);
    }
    if (this.health <= 0) {
      this.cancelTelegraph();
      if (element !== 'steel') {
        this.scene.effects?.spawnElementalBurst?.(this.x, this.y - 8, element, { strong: true });
      }
      if (this.isElite || this.definition.boss) {
        this.scene.effects?.spawnLootFountain?.(this.x, this.y - 4, { scale: 1.05 });
        this.scene.audio?.playLootSparkle?.();
      }
      this.scene.audio?.playEnemyDefeat?.();
    }
    return this.health <= 0;
  }

  applyKnockback(angle, force = null) {
    force ??= this.isElite ? COMBAT_CONFIG.knockback.elite : COMBAT_CONFIG.knockback.normal;
    if (this.windupKind && force >= COMBAT_CONFIG.knockback.elite && !this.definition.boss) {
      this.cancelTelegraph();
    }
    this.knockbackTimer = 150;
    this.knockbackX = Math.cos(angle) * force;
    this.knockbackY = Math.sin(angle) * force;
    this.body.setVelocity(this.knockbackX, this.knockbackY);
  }

  updateHealthBar() {
    const damaged = this.health < this.maxHealth;
    this.healthBarBack.setVisible(damaged);
    this.healthBar.setVisible(damaged);
    const barWidth = Math.max(4, Math.round((24 * (this.health / this.maxHealth)) / 2) * 2);
    this.healthBar.setDisplaySize(barWidth, 2);
  }

  rollDrops() {
    const drops = {};
    const multiplier = (this.isElite ? ELITE_CONFIG.dropMultiplier : 1) *
      (this.isNight ? SPAWNING_CONFIG.nightScaling.dropMultiplier : 1);
    for (const drop of this.definition.drops) {
      if (Math.random() > scaledChance(drop, this.definition)) continue;
      const base = scaledAmount(randomBetween(drop.min, drop.max), drop, this.definition);
      const amount = Math.max(1, Math.round(base * multiplier));
      drops[drop.type] = (drops[drop.type] ?? 0) + amount;
    }
    return drops;
  }

  remove() {
    this.destroy();
  }
}
