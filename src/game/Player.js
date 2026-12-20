import { realmBonuses } from './realm.js';
import Phaser from 'phaser';
import { COMBAT_CONFIG } from '../data/combat.js';
import { SHIELD_BLOCK, ShieldBlocker, blockedDamage } from './ShieldBlock.js';
import {
  COMBAT_FEEL_CONFIG,
  InputBuffer,
  cameraPunch,
  chooseDirectionWithHysteresis,
  computeActorMotion,
  dampVelocity,
  expDamp,
  footstepSurfaceFor,
  impactRecoil,
  inferWeaponAuraElement,
  microHitstop,
  rotateScreenVector
} from './CombatFeel.js';
import { ATTACK_MS } from './heroStance.js';
import { heroTexture, normalizeGender } from './HeroStyle.js';
import { heroFrameSize } from '../art/skins.js';
import { PERK_EFFECTS } from '../data/progression.js';
import { shieldLookFor, weaponElementFor, weaponLookFor } from '../art/weaponSprites.js';
import { HeroAnimator } from './HeroAnimator.js';
import { roadAt } from '../data/worldRegions.js';

const BASE_ATTACK = 12;
const BASE_DEFENSE = 0;

export class Player extends Phaser.GameObjects.Container {
  constructor(scene, x, y, saved = {}, progression = null) {
    super(scene, x, y);
    scene.add.existing(this);
    scene.physics.add.existing(this);
    this.body.setSize(16, 18);
    this.body.setOffset(-8, -7);
    this.body.setCollideWorldBounds(true);
    this.setDepth(y + 30);

    this.gender = 'male';
    this.animPrefix = 'player';
    this.sprite = scene.add.sprite(0, -2, 'player', 1).setOrigin(0.5, 0.77);
    this.add(this.sprite);

    this.progression = progression;
    this.maxHealth = progression?.maxHealth ?? saved.maxHealth ?? 100;
    this.health = Math.min(saved.health ?? this.maxHealth, this.maxHealth);
    this.stamina = 100;
    // Nada no jogo reduz os atributos base: um valor abaixo do inicial vem de um save
    // corrompido (o bônus antigo da Ferraria foi descontado várias vezes) e é corrigido aqui.
    const loadedAttack = Number.isFinite(Number(saved.baseAttack)) && saved.baseAttack !== null
      ? Number(saved.baseAttack)
      : (Number(saved.attack) || BASE_ATTACK) - (scene.camp?.legacyForgeBonus?.attack ?? 0);
    const loadedDefense = Number.isFinite(Number(saved.baseDefense)) && saved.baseDefense !== null
      ? Number(saved.baseDefense)
      : (Number(saved.defense) || BASE_DEFENSE) - (scene.camp?.legacyForgeBonus?.defense ?? 0);
    this.baseAttack = Math.max(BASE_ATTACK, loadedAttack);
    this.baseDefense = Math.max(BASE_DEFENSE, loadedDefense);
    this.attack = this.baseAttack;
    this.defense = this.baseDefense;
    this.speedMultiplier = 1;
    this.fireResistance = 0;
    this.dragonShield = 0;
    this.facing = new Phaser.Math.Vector2(1, 0);
    this.attackCooldown = 0;
    this.dodgeCooldown = 0;
    this.dodgeTimer = 0;
    this.dodgeX = 0;
    this.dodgeY = 0;
    this.specialCooldown = 0;
    // Fúria do Grito (Z): 0..100, carrega causando/recebendo dano; 100 = grito pronto.
    this.shoutCharge = 0;
    this.shoutCooldown = 0;
    this.invulnerable = 0;
    this.torchTimer = 0;
    this.direction = 'down';
    this.stepTimer = 0;
    // Locomoção com inércia curta: evita a troca brusca de velocidade e deixa
    // a passada acompanhar o deslocamento real do corpo.
    this.moveVelocity = new Phaser.Math.Vector2();
    this.moveSpeedRatio = 0;
    this.movePhase = 0;
    this.knockbackTimer = 0;
    this.knockbackX = 0;
    this.knockbackY = 0;
    this.lungeTimer = 0;
    this.lungeX = 0;
    this.lungeY = 0;
    this.dodgeLandTimer = 0;
    this.smoothMoveDirX = 0;
    this.staminaRegenDelayMs = 0;
    this.dodgeInvulnUntil = -Infinity;
    this.perfectDodgeTriggered = false;
    this.lastPerfectDodgeAt = -Infinity;
    this.counterUntil = -Infinity;
    this.inputBuffer = new InputBuffer(COMBAT_FEEL_CONFIG.inputBufferMs);
    this.sprite.__fluidManaged = true;
    this.sprite.__recoilScaleX = 1;
    this.sprite.__recoilScaleY = 1;
    this.__animTiltRad = 0;
    this.__animScaleX = 1;
    this.__animScaleY = 1;
    this.sprite.play('player-idle-down');

    // Fase 22: a arma equipada fica nas costas; o HeroAnimator saca, golpeia, segura 5 s e guarda.
    this.animator = new HeroAnimator(scene, this, this.sprite, {
      onStep: () => {
        const region = this.scene.regionWorld?.currentRegion?.() ?? 'vale';
        const slowMud = (this.scene.regionWorld?.speedFactorAt?.(this.x, this.y) ?? 1) < 0.85;
        const { surface, dustTint } = footstepSurfaceFor({
          region,
          underground: Boolean(this.scene.regionWorld?.underground),
          onRoad: roadAt(this.x, this.y),
          slowMud
        });
        this.scene.effects?.spawnDust(this.x - this.facing.x * 4 + (Math.random() - 0.5) * 4, this.y + 6, 2, dustTint);
        this.scene.audio?.playStep?.(surface);
      }
    });
    this.miningTarget = null;
    this.refreshGear();
  }

  /** Arma e escudo reais equipados agora (peça vestida ou Forja): atualiza costas, mão esquerda e aura elemental. */
  refreshGear() {
    const camp = this.scene.camp;
    const look = weaponLookFor({
      lootId: this.scene.gear?.weapon?.id ?? null,
      forgeWeapon: camp?.equipment?.equipped?.weapon ?? null
    });
    this.animator.setWeapon(look);
    const shieldLook = shieldLookFor({
      lootId: this.scene.gear?.equippedItem?.('shield')?.id ?? null,
      forgeShield: camp?.equipment?.equipped?.shield ?? null
    });
    this.animator.setShield(shieldLook);
    const enchant = camp?.equipment?.activeEnchant ?? null;
    const element = inferWeaponAuraElement({ weaponId: look?.id, weaponKey: look?.key, enchant })
      ?? weaponElementFor(look);
    this.animator.setWeaponElement(element);
    return look;
  }

  /** Enfileira um comando (ataque, esquiva, especial) por ~170 ms para disparar assim que o cooldown zerar. */
  bufferAction(action) {
    if (!action || (this.paralyzedMs ?? 0) > 0) return;
    this.inputBuffer.queue(action, this.scene?.time?.now ?? 0);
  }

  /** Golpe: vira para o alvo, saca se preciso e golpeia com a arma equipada. */
  swingWeapon(angle = Math.atan2(this.facing.y, this.facing.x), options = {}) {
    if (Math.abs(Math.cos(angle)) > 0.01 || Math.abs(Math.sin(angle)) > 0.01) {
      // Converte o ângulo de mundo para o referencial da câmera antes de escolher a direção da animação.
      const camRot = this.scene?.cameras?.main?.rotation ?? 0;
      const screenAngle = angle + camRot;
      const cx = Math.cos(screenAngle);
      const sy = Math.sin(screenAngle);
      this.direction = Math.abs(cx) >= Math.abs(sy)
        ? (cx < 0 ? 'left' : 'right')
        : (sy < 0 ? 'up' : 'down');
      // Avanço curto (lunge) no golpe corpo a corpo para dar peso ao ataque.
      if (!options.handLook && this.dodgeTimer <= 0 && this.knockbackTimer <= 0) {
        this.lungeTimer = COMBAT_FEEL_CONFIG.attackLunge.durationMs;
        this.lungeX = Math.cos(angle) * COMBAT_FEEL_CONFIG.attackLunge.speed;
        this.lungeY = Math.sin(angle) * COMBAT_FEEL_CONFIG.attackLunge.speed;
        this.scene.effects?.spawnDustPuff?.(this.x - Math.cos(angle) * 6, this.y + 8, { scale: 0.45 });
      }
    }
    this.refreshGear();
    this.animator.attack(options);
  }

  startMining(x, y) {
    this.miningTarget = { x, y };
    const camRot = this.scene?.cameras?.main?.rotation ?? 0;
    const angle = Math.atan2(y - this.y, x - this.x) + camRot;
    this.direction = Math.abs(Math.cos(angle)) >= Math.abs(Math.sin(angle))
      ? (Math.cos(angle) < 0 ? 'left' : 'right')
      : (Math.sin(angle) < 0 ? 'up' : 'down');
    this.animator.startTool('pickaxe', this.scene.camp?.pickaxeTier === 'iron' ? 'iron' : 'stone');
  }

  stopMining() {
    this.miningTarget = null;
    this.animator.stopTool();
  }

  /** Coleta rápida (madeira com machadinha): um golpe da ferramenta e guarda. */
  gestureTool(tool = 'hatchet') {
    if (this.miningTarget) return;
    this.animator.startTool(tool, 'iron', 1);
  }

  /** Pose da arma e da ferramenta a cada quadro. */
  poseGear(delta, moving = false, extraMotion = {}) {
    this.refreshGear();
    this.animator.update(delta, this.direction, moving, {
      speedRatio: this.moveSpeedRatio,
      phase: this.movePhase,
      dodging: this.dodgeTimer > 0,
      knockback: this.knockbackTimer > 0,
      offsetX: extraMotion.offsetX ?? 0,
      offsetY: extraMotion.offsetY ?? 0
    });
  }

  // analog: vetor do joystick de toque (-1 a 1); usado quando nenhuma tecla de movimento está pressionada.
  /** Escudo da Forja ou peça de escudo vestida. */
  get hasShield() {
    return Boolean(this.scene.gear?.equippedItem?.('shield') || this.scene.camp?.equipment?.equipped?.shield);
  }

  /** Paralisia: o herói não anda nem ataca pelo tempo dado. */
  paralyze(ms) {
    this.paralyzedMs = Math.max(this.paralyzedMs ?? 0, ms);
    this.dodgeTimer = 0;
    this.lungeTimer = 0;
    this.inputBuffer.clear();
    this.sprite.setTint(0xfff27a);
    this.scene.ui?.showMessage?.('Paralisado!');
  }

  update(delta, keys, cursors, pointerWorld, analog = null) {
    const seconds = delta / 1000;
    const now = this.scene?.time?.now ?? 0;
    if ((this.paralyzedMs ?? 0) > 0) {
      this.paralyzedMs = Math.max(0, this.paralyzedMs - delta);
      this.body.setVelocity(0, 0);
      this.invulnerable = Math.max(0, this.invulnerable - delta);
      if (this.paralyzedMs === 0) this.sprite.clearTint();
      this.poseGear(delta, false);
      return;
    }
    this.attackCooldown = Math.max(0, this.attackCooldown - delta);
    this.dodgeCooldown = Math.max(0, this.dodgeCooldown - delta);
    const wasDodging = this.dodgeTimer > 0;
    this.dodgeTimer = Math.max(0, this.dodgeTimer - delta);
    if (wasDodging && this.dodgeTimer === 0) this.dodgeLandTimer = 130;
    this.dodgeLandTimer = Math.max(0, this.dodgeLandTimer - delta);
    this.specialCooldown = Math.max(0, this.specialCooldown - delta);
    this.shoutCooldown = Math.max(0, this.shoutCooldown - delta);
    this.invulnerable = Math.max(0, this.invulnerable - delta);
    this.torchTimer = Math.max(0, this.torchTimer - delta);
    this.knockbackTimer = Math.max(0, this.knockbackTimer - delta);
    this.lungeTimer = Math.max(0, this.lungeTimer - delta);
    this.staminaRegenDelayMs = Math.max(0, this.staminaRegenDelayMs - delta);
    // Evento "onda de calor" (calor do deserto): regeneração de stamina pela metade por 30 s.
    const regenFactor = this.scene.eventSlowRegenUntil && now < this.scene.eventSlowRegenUntil ? 0.5 : 1;
    if (this.staminaRegenDelayMs <= 0 && this.dodgeTimer <= 0) {
      const outOfCombat = now - (this.scene.lastPlayerDamageAt ?? -Infinity) > 2800 &&
        now - (this.scene.lastHitAt ?? -Infinity) > 2200;
      const baseRegen = outOfCombat ? 16 : 13.5;
      this.stamina = Math.min(100, this.stamina + baseRegen * regenFactor * seconds);
    }

    let x = Number(keys.left.isDown || keys.a.isDown || cursors.left.isDown) * -1 +
      Number(keys.right.isDown || keys.d.isDown || cursors.right.isDown);
    let y = Number(keys.up.isDown || keys.w.isDown || cursors.up.isDown) * -1 +
      Number(keys.down.isDown || keys.s.isDown || cursors.down.isDown);
    const screenMove = new Phaser.Math.Vector2(x, y);
    this.stepTimer = Math.max(0, this.stepTimer - delta);
    if (screenMove.lengthSq() > 0) {
      screenMove.normalize();
    } else if (analog && (analog.x !== 0 || analog.y !== 0)) {
      screenMove.set(analog.x, analog.y);
      if (screenMove.lengthSq() > 1) screenMove.normalize();
    }

    // Mantém `this.direction` no referencial da tela (andar para cima na tela sempre toca andar-cima)
    // e converte o vetor para o mundo conforme a rotação da câmera 2D.
    const camRot = this.scene?.cameras?.main?.rotation ?? 0;
    const worldVec = screenMove.lengthSq() > 0
      ? (typeof this.scene?.cameraRig?.screenToWorldVec === 'function'
          ? this.scene.cameraRig.screenToWorldVec(screenMove.x, screenMove.y)
          : rotateScreenVector(screenMove.x, screenMove.y, camRot))
      : { x: 0, y: 0 };
    const movement = new Phaser.Math.Vector2(worldVec.x, worldVec.y);

    if (screenMove.lengthSq() > 0) {
      const strength = movement.length();
      if (strength > 0) this.facing.copy(movement).scale(1 / strength);
      // Histerese evita tremulação de direção ao andar em diagonais no joystick ou teclado.
      this.direction = chooseDirectionWithHysteresis(screenMove.x, screenMove.y, this.direction);
    } else if (pointerWorld) {
      const aim = new Phaser.Math.Vector2(pointerWorld.x - this.x, pointerWorld.y - this.y);
      if (aim.lengthSq() > 0) this.facing.copy(aim.normalize());
    }
    if (this.knockbackTimer > 0) {
      this.body.setVelocity(this.knockbackX, this.knockbackY);
    } else if (this.dodgeTimer > 0) {
      this.body.setVelocity(this.dodgeX, this.dodgeY);
    } else if (this.lungeTimer > 0) {
      const decay = this.lungeTimer / COMBAT_FEEL_CONFIG.attackLunge.durationMs;
      this.body.setVelocity(this.lungeX * decay, this.lungeY * decay);
    } else {
      // Lodo do brejo e dos oásis deixa o passo mais lento; evento "vento a favor" acelera.
      const terrainFactor = this.scene.regionWorld?.speedFactorAt(this.x, this.y) ?? 1;
      const eventFactor = this.scene.eventSpeedUntil && now < this.scene.eventSpeedUntil ? 1.25 : 1;
      // Evento "nevasca" (gelo à noite): deixa 20% mais lento por 20 s.
      const slowFactor = this.scene.eventSlowUntil && now < this.scene.eventSlowUntil ? 0.8 : 1;
      const speed = 130 * this.speedMultiplier * terrainFactor * eventFactor * slowFactor * (this.scene.companions?.speed ?? 1);
      const targetX = movement.x * speed;
      const targetY = movement.y * speed;
      // Aceleração exponencial ágil (~50 ms) e parada firme (~60 ms) independente de FPS.
      dampVelocity(this.moveVelocity.x, this.moveVelocity.y, targetX, targetY, delta, 50, 60, this.moveVelocity);
      this.body.setVelocity(this.moveVelocity.x, this.moveVelocity.y);
    }
    if (this.knockbackTimer > 0 || this.dodgeTimer > 0) {
      this.moveVelocity.set(this.body.velocity.x, this.body.velocity.y);
    }
    const actualSpeed = this.body.velocity.length();
    const maxSpeed = 130 * this.speedMultiplier * (this.scene.companions?.speed ?? 1);
    this.moveSpeedRatio = Phaser.Math.Clamp(maxSpeed > 0 ? actualSpeed / maxSpeed : 0, 0, 1.6);
    if (this.moveSpeedRatio > 0.04 && this.knockbackTimer === 0) {
      this.movePhase += (delta / 1000) * (6.8 + this.moveSpeedRatio * 7.6);
    }
    // Poeira do passo ao andar/correr (montado levanta mais poeira e respeita a cor do bioma).
    const mounted = Boolean(this.scene.companions?.state?.mounted);
    if (movement.lengthSq() > 0 && this.knockbackTimer === 0) {
      this.stepDustMs = (this.stepDustMs ?? 0) - delta;
      if (this.stepDustMs <= 0) {
        this.stepDustMs = mounted ? 110 : 240;
        const region = this.scene.regionWorld?.currentRegion?.() ?? 'vale';
        const { dustTint } = footstepSurfaceFor({
          region,
          underground: Boolean(this.scene.regionWorld?.underground),
          onRoad: roadAt(this.x, this.y)
        });
        this.scene.effects?.spawnStepDust(this.x, this.y + 10, mounted, dustTint);
      }
    }
    // Movimento secundário fluido (respiração, inclinação suave na corrida, esquiva e golpe)
    // composto via __animTiltRad / __animScaleX / __animScaleY no CameraRig sem drift.
    const desiredScreenX = screenMove.lengthSq() > 0
      ? screenMove.x
      : (this.dodgeTimer > 0 ? (this.direction === 'left' ? -1 : this.direction === 'right' ? 1 : 0) : 0);
    this.smoothMoveDirX = expDamp(this.smoothMoveDirX, desiredScreenX, 75, delta);
    const stanceAttackT = this.animator?.stance?.attackT;
    const attackProgress = stanceAttackT !== null && stanceAttackT !== undefined ? stanceAttackT / ATTACK_MS : -1;
    const faceSign = this.direction === 'left' ? -1 : 1;
    const motion = mounted
      ? { scaleX: 1, scaleY: 1, tiltRad: 0, offsetX: 0, offsetY: 0 }
      : computeActorMotion({
          archetype: 'hero',
          phase: this.movePhase,
          speedRatio: this.moveSpeedRatio,
          moveDirX: this.smoothMoveDirX,
          faceSign,
          timeMs: now,
          attackProgress,
          dodging: this.dodgeTimer > 0,
          dodgeLandRatio: this.dodgeLandTimer / 130
        });
    const rx = this.sprite.__recoilScaleX ?? 1;
    const ry = this.sprite.__recoilScaleY ?? 1;
    this.__animTiltRad = motion.tiltRad;
    this.__animScaleX = motion.scaleX * rx;
    this.__animScaleY = motion.scaleY * ry;
    this.poseGear(delta, this.moveSpeedRatio > 0.08 && this.knockbackTimer === 0, motion);
    this.setDepth(this.y + 30);

    // Drena o buffer de entrada assim que o cooldown correspondente zera (toques rápidos no celular e PC).
    const uiBlocked = Boolean(this.scene.overlayBlocked?.() || this.scene.isUiPaused?.() || this.scene.gameOver);
    if (!uiBlocked && this.dodgeTimer <= 0 && this.knockbackTimer <= 0) {
      if (this.dodgeCooldown <= 0 && this.inputBuffer.has('dodge', now)) {
        if (this.dodge(keys, true)) this.inputBuffer.clear('dodge');
      } else if (this.specialCooldown <= 0 && this.stamina >= COMBAT_CONFIG.specialStaminaCost && this.inputBuffer.consume('special', now)) {
        this.scene.specialAttack?.();
      } else if (this.attackCooldown <= 0 && this.inputBuffer.consume('attack', now)) {
        this.scene.attackNearby?.();
      }
    }
  }

  // forced: esquiva pedida pelo botão de toque, além da tecla Espaço.
  dodge(keys, forced = false) {
    const now = this.scene?.time?.now ?? 0;
    const fleetfoot = this.progression?.hasPerk?.('fleetfoot') ?? false;
    // Skill Esquiva: cada esquiva treina a skill (menos vigor, mais invulnerabilidade).
    const dodgeSkill = this.scene.skills;
    const staminaCost = Math.round(COMBAT_CONFIG.dodgeStaminaCost *
      (fleetfoot ? PERK_EFFECTS.fleetfootStaminaMultiplier : 1) *
      (dodgeSkill?.dodgeStaminaMultiplier?.() ?? 1));
    const pressed = Phaser.Input.Keyboard.JustDown(keys.dodge) || forced;
    if (!pressed) return false;
    if (this.dodgeCooldown > 0 || this.dodgeTimer > 0) {
      // Se o jogador apertou pouco antes do fim do cooldown, guarda no buffer curto.
      if (this.dodgeCooldown <= 240 && this.stamina >= staminaCost) this.inputBuffer.queue('dodge', now);
      return false;
    }
    if (this.stamina < staminaCost) return false;
    this.inputBuffer.clear('dodge');
    this.stamina -= staminaCost;
    this.staminaRegenDelayMs = 200;
    this.dodgeCooldown = Math.round(COMBAT_CONFIG.dodgeCooldownMs *
      (fleetfoot ? PERK_EFFECTS.fleetfootCooldownMultiplier : 1));
    const dodgeWindow = COMBAT_CONFIG.dodgeInvulnerabilityMs + (dodgeSkill?.dodgeIframeBonusMs?.() ?? 0);
    this.invulnerable = Math.max(this.invulnerable, dodgeWindow);
    this.dodgeInvulnUntil = now + dodgeWindow;
    this.perfectDodgeTriggered = false;
    this.scene.grantSkillXp?.('dodge', 8);
    // A velocidade é mantida por dodgeDurationMs em update(); antes ela durava um único frame.
    this.dodgeTimer = COMBAT_CONFIG.dodgeDurationMs;
    this.lungeTimer = 0;
    this.dodgeX = this.facing.x * COMBAT_CONFIG.dodgeSpeed;
    this.dodgeY = this.facing.y * COMBAT_CONFIG.dodgeSpeed;
    // Contra-guarda: se tiver escudo, sair da esquiva abre janela curta de Aparar.
    if (this.hasShield) {
      this.shieldBlocker ??= new ShieldBlocker();
      this.shieldBlocker.openParryWindow(now + COMBAT_CONFIG.dodgeDurationMs, SHIELD_BLOCK.parryWindowMs);
    }
    // Rastro visual da esquiva (2 fantasmas defasados + risco de vento) + compressão elástica breve.
    if (this.scene.realm?.path==='archer') this.scene.aimUntil=now+2000;
    const dodgeAngle = Math.atan2(this.dodgeY, this.dodgeX);
    impactRecoil(this.scene, this.sprite, { scaleX: 1.12, scaleY: 0.9, durationMs: 110 });
    this.scene.effects?.spawnDodgeGhost?.(this.x, this.y, dodgeAngle);
    this.scene.time.delayedCall(85, () => this.scene.effects?.spawnDodgeGhost?.(this.x, this.y, dodgeAngle));
    this.knockbackTimer = 0;
    this.body.setVelocity(this.dodgeX, this.dodgeY);
    this.moveVelocity.set(this.dodgeX, this.dodgeY);
    this.scene.effects?.spawnDust(this.x, this.y + 8, 6, 0xb0ad82);
    this.scene.audio?.playDodge();
    return true;
  }

  // options.fire: dano de fogo, reduzido pela resistência ao fogo (Fogueira 8/10, Forja do Dragão).
  /** Carrega a barra de Fúria do Grito (Z) até 100. */
  addShoutCharge(amount) {
    this.shoutCharge = Math.min(100, this.shoutCharge + amount);
  }

  damage(amount, source = null, options = {}) {
    const now = this.scene?.time?.now ?? 0;
    // Marca o último dano sofrido (usado pela regeneração fora de combate na cena).
    if (this.scene?.time) this.scene.lastPlayerDamageAt = now;
    if (this.invulnerable > 0) {
      // Esquiva Perfeita: desviou de um golpe real durante os quadros de invulnerabilidade da esquiva.
      if (source && now <= this.dodgeInvulnUntil && !this.perfectDodgeTriggered &&
          now - this.lastPerfectDodgeAt >= COMBAT_FEEL_CONFIG.perfectDodge.cooldownMs) {
        this.perfectDodgeTriggered = true;
        this.lastPerfectDodgeAt = now;
        this.counterUntil = now + 1400;
        this.stamina = Math.min(100, this.stamina + COMBAT_FEEL_CONFIG.perfectDodge.staminaRefund);
        this.addShoutCharge(COMBAT_FEEL_CONFIG.perfectDodge.shoutCharge);
        this.scene.grantSkillXp?.('dodge', 6);
        this.scene.effects?.spawnPerfectDodge?.(this.x, this.y);
        this.scene.effects?.spawnDamage?.(this.x, this.y - 30, 'ESQUIVA!', '#8af3ff');
        this.scene.audio?.playDodgePerfect?.() ?? this.scene.audio?.playDodge?.();
      }
      return false;
    }
    this.addShoutCharge(COMBAT_CONFIG.shout.chargePerDamageTaken);
    const fireFactor = options.fire ? 1 - this.fireResistance : 1;
    // fullDamage: o Golem de Fogo bate com o dano cheio (só a defesa reduz).
    const scaling = options.fullDamage ? 1 : COMBAT_CONFIG.enemyDamageToPlayer ?? 1;
    let scaled = amount * fireFactor * scaling;
    // Escudo: bloqueio direcional + janela de Aparar (Parry) com recompensa de vigor, fúria e contra-recuo.
    this.lastBlockRatio = 0;
    let parried = false;
    if (source && this.hasShield) {
      this.shieldBlocker ??= new ShieldBlocker();
      let facingDot = null;
      if (Number.isFinite(source.x) && Number.isFinite(source.y)) {
        const dx = source.x - this.x;
        const dy = source.y - this.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 0.01) facingDot = (dx / dist) * this.facing.x + (dy / dist) * this.facing.y;
      }
      const block = this.shieldBlocker.evaluateBlock(source, now, { facingDot, allowPassiveParry: true });
      this.lastBlockRatio = block.ratio;
      parried = block.parried;
      if (this.lastBlockRatio > 0) scaled = blockedDamage(scaled, this.lastBlockRatio);
    }
    // Defesa reduz em porcentagem (100 de defesa = metade do dano); assim os monstros
    // continuam perigosos no fim de jogo em vez de baterem sempre 1.
    // Skill Bloqueio: +1 de defesa por nível treinado com o escudo.
    const effectiveDefense = Math.max(0, this.defense + (this.scene.skills?.blockDefenseBonus?.() ?? 0));
    const dealt = Math.max(1, Math.round(scaled * 100 / (100 + effectiveDefense)));
    this.health = Math.max(0, this.health - dealt);
    this.invulnerable = parried ? 520 : 450;
    this.scene.companions?.onPlayerDamaged();
    this.animator.hurt();
    if (parried) {
      this.animator.block(true);
      this.stamina = Math.min(100, this.stamina + SHIELD_BLOCK.parryStaminaReward);
      this.addShoutCharge(SHIELD_BLOCK.parryShoutReward);
      this.scene.audio?.playParry?.() ?? this.scene.audio?.playBlock?.();
      this.scene.effects?.spawnParry?.(this.x, this.y - 10, true);
      this.scene.effects?.spawnDamage(this.x, this.y - 20, dealt, '#cfe8ff');
      this.scene.effects?.spawnDamage(this.x, this.y - 34, 'APAROU!', '#ffe875');
      this.scene.grantSkillXp?.('block', 18);
      microHitstop(this.scene, COMBAT_FEEL_CONFIG.hitstop.parryMs);
      if (source && !source.isBoss && Number.isFinite(source.x) && Number.isFinite(source.y)) {
        const dist = Phaser.Math.Distance.Between(this.x, this.y, source.x, source.y);
        if (dist <= 115) {
          const pushAngle = Phaser.Math.Angle.Between(this.x, this.y, source.x, source.y);
          source.stun?.(SHIELD_BLOCK.parryStaggerMs);
          source.applyKnockback?.(pushAngle, 185);
          source.cancelTelegraph?.();
        }
      }
    } else {
      this.scene.effects?.spawnHit(this.x, this.y - 9, 0xff9b78, 6);
      this.scene.effects?.spawnDamage(this.x, this.y - 20, dealt, '#ffb59a');
      this.scene.audio?.playHit();
      if (this.lastBlockRatio > 0) {
        this.animator.block(false);
        this.scene.audio?.playBlock();
        this.scene.effects?.spawnParry?.(this.x, this.y - 10, false);
        this.scene.effects?.spawnDamage(this.x, this.y - 32, 'BLOQ', '#a9d8ff');
        this.scene.grantSkillXp?.('block', 10);
      }
    }
    if (source && Number.isFinite(source.x) && Number.isFinite(source.y)) {
      const angle = Phaser.Math.Angle.Between(source.x, source.y, this.x, this.y);
      const kbFactor = parried ? 0.35 : this.lastBlockRatio > 0 ? 0.65 : 1;
      this.knockbackTimer = Math.round(COMBAT_CONFIG.knockback.durationMs * (parried ? 0.6 : 1));
      this.knockbackX = Math.cos(angle) * COMBAT_CONFIG.knockback.normal * kbFactor;
      this.knockbackY = Math.sin(angle) * COMBAT_CONFIG.knockback.normal * kbFactor;
      cameraPunch(
        this.scene,
        angle,
        parried ? COMBAT_FEEL_CONFIG.cameraPunch.parryPx : COMBAT_FEEL_CONFIG.cameraPunch.playerHitPx
      );
    }
    if (this.scene.damageFlash) {
      this.scene.damageFlash.setAlpha(parried ? 0.08 : 0.2);
      this.scene.tweens.add({ targets: this.scene.damageFlash, alpha: 0, duration: 140 });
    }
    this.scene.cameras.main.shake(
      COMBAT_CONFIG.screenShake.playerHit.duration * (parried ? 0.6 : 1),
      COMBAT_CONFIG.screenShake.playerHit.intensity * (parried ? 0.5 : 1),
      true
    );
    this.scene.onPlayerDamaged?.(dealt);
    return true;
  }

  showAttack(angle, options = {}) {
    this.swingWeapon(angle, options);
  }

  heal(amount) {
    const before = this.health;
    this.health = Math.min(this.maxHealth, this.health + amount);
    const gained = this.health - before;
    const now = this.scene?.time?.now ?? 0;
    if (gained >= 8 && now - (this._lastHealFxAt ?? -Infinity) > 260) {
      this._lastHealFxAt = now;
      this.scene.effects?.spawnHeal?.(this.x, this.y - 6);
    }
  }

  /** Nível do herói (poções fortes e equipamentos pedem nível mínimo). */
  get level() {
    return this.progression?.level ?? 1;
  }

  /** Altura do topo da cabeça no mundo (as folhas 56x64 têm ~4 px vazios em cima). Barras e textos vão acima. */
  headTopY() {
    const s = this.sprite;
    return this.y + (this.animator?.baseY ?? s.y) - s.displayOriginY * s.scaleY + 4 * s.scaleY;
  }

  /** Linha dos pés no mundo (base do quadro, onde o contorno das botas termina). */
  feetY() {
    return this.y + (this.animator?.baseY ?? this.sprite.y) + 8.2;
  }

  /** Troca o desenho do herói (cavaleiro ou heroína); as animações são as mesmas. */
  setGender(gender) {
    this.gender = normalizeGender(gender);
    this.animPrefix = heroTexture(this.gender);
    this.sprite.setTexture(this.animPrefix, 1);
    // Pés sempre no mesmo ponto: folhas maiores (skins novas) mudam a origem vertical.
    const frame = heroFrameSize(this.animPrefix);
    this.sprite.setOrigin(0.5, (frame.feet + 1 - 8.2 / frame.scale) / frame.height);
    this.sprite.setScale(frame.scale);
    this.sprite.__baseScaleX = frame.scale;
    this.sprite.__baseScaleY = frame.scale;
    this.animator?.setSkin(this.animPrefix);
    this.sprite.play(`${this.animPrefix}-idle-${this.direction}`);
  }

  /** Recalcula atributos: base + níveis + Forja + equipamento vestido + buffs + efeitos do acampamento. */
  recalculateEquipment(equipment) {
    const bonuses = { attack: 0, defense: 0, fireResistance: 0, maxHealth: 0, speedPercent: 0, ...(equipment?.getBonuses?.() ?? {}) };
    for (const [stat, value] of Object.entries(this.scene.gear?.bonuses?.() ?? {})) bonuses[stat] = (bonuses[stat] ?? 0) + value;
    const path = realmBonuses(this.scene.realm, this.progression?.level);
    for (const [stat, value] of Object.entries(path)) bonuses[stat] = (bonuses[stat] ?? 0) + value;
    const buffs = this.scene.buffs?.effects ?? {};
    const camp = this.scene.camp;
    const flatAttack = this.baseAttack + (this.progression?.attackBonus ?? 0) + bonuses.attack + (buffs.attack ?? 0);
    const flatDefense = this.baseDefense + (this.progression?.defenseBonus ?? 0) + bonuses.defense + (buffs.defense ?? 0);
    this.attack = Math.round(flatAttack * (1 + (buffs.attackPercent ?? 0)) * (this.progression?.rebirthBonus ?? 1));
    this.defense = Math.round(flatDefense * (1 + (buffs.defensePercent ?? 0)));
    const baseMax = this.progression?.maxHealth ?? this.maxHealth;
    this.maxHealth = baseMax + bonuses.maxHealth + (buffs.maxHealth ?? 0);
    this.health = Math.min(this.health, this.maxHealth);
    this.speedMultiplier = 1 + bonuses.speedPercent + (buffs.speedPercent ?? 0);
    this.fireResistance = Math.min(0.9, bonuses.fireResistance + (camp?.fireResistance ?? 0));
    this.dragonShield = camp?.dragonShield ?? 0;
    this.jewelCrit = Math.min(0.5, bonuses.critChance ?? 0);
    this.jewelPoison = Math.max(0, Math.round(bonuses.poison ?? 0));
  }
}
