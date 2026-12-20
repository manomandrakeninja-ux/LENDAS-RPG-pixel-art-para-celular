import { nextErrand } from './TownRoutines.js';
import { BUILDING_DEFS } from '../data/buildings.js';
import Phaser from 'phaser';
import { drawVillager } from '../art/person.js';
import { COMBAT_CONFIG } from '../data/combat.js';
import { VILLAGERS, VILLAGER_STATS } from '../data/villagers.js';
import { directionOf, ensureNpcAnims, hasNpcSheet, npcOriginY, npcSheetKey, npcTop } from './npcArt.js';

const SIZE_SCALE = { dwarf: { x: 1.1, y: 0.82 }, child: { x: 0.72, y: 0.72 } };
const DOWN_MS = 60000;

/**
 * Moradores dos prédios: chegam quando o prédio muda de visual (níveis 4 e 8), andam
 * só dentro do acampamento, falam em balões e ajudam a derrotar monstros.
 * Não ficam na lista de inimigos, então o jogador não consegue atacá-los.
 */
export class VillagerManager {
  constructor(scene) {
    this.scene = scene;
    this.villagers = new Map();
    this.syncTimer = 0;
    this.sync(true);
  }

  get center() {
    return { x: this.scene.camp.x, y: this.scene.camp.y };
  }

  /** Área por onde andam: dentro da muralha. */
  get wanderRadius() {
    return Math.max(140, (this.scene.camp.defense?.radius ?? 320) * 0.68);
  }

  ensureTextures(def) {
    const scene = this.scene;
    // Arte pintada (G-npcs): folha com 4 direções x 4 quadros + parado respirando.
    if (hasNpcSheet(scene, def.id) && ensureNpcAnims(scene, def.id)) return true;
    for (const frame of [0, 1]) {
      const key = `villager-${def.id}-${frame}`;
      if (scene.textures.exists(key)) continue;
      const pixels = drawVillager(def.palette, def.prop, frame);
      const texture = scene.textures.createCanvas(key, pixels.width, pixels.height);
      texture.getContext().putImageData(new ImageData(pixels.data, pixels.width, pixels.height), 0, 0);
      texture.setFilter(Phaser.Textures.FilterMode.NEAREST);
      texture.refresh();
    }
    const animation = `villager-${def.id}-idle`;
    if (!scene.anims.exists(animation)) {
      scene.anims.create({ key: animation, frames: [{ key: `villager-${def.id}-0` }, { key: `villager-${def.id}-1` }], frameRate: 2, repeat: -1 });
    }
    return false;
  }

  /** Cria ou remove moradores conforme o nível atual dos prédios. */
  sync(silent = false) {
    const levels = this.scene.camp?.levels ?? {};
    for (const def of VILLAGERS) {
      const unlocked = (levels[def.building] ?? 0) >= def.level;
      if (unlocked && !this.villagers.has(def.id)) {
        this.spawn(def);
        if (!silent) {
          this.scene.campaign?.ui?.toast?.(`Novo morador: ${def.name}`, 'gold');
          this.say(this.villagers.get(def.id), 'Cheguei! Vou morar aqui no acampamento.');
        }
      } else if (!unlocked && this.villagers.has(def.id)) {
        this.remove(def.id);
      }
    }
  }

  randomPoint(radius = this.wanderRadius) {
    const angle = Math.random() * Math.PI * 2;
    const distance = Math.sqrt(Math.random()) * radius;
    return { x: this.center.x + Math.cos(angle) * distance, y: this.center.y + Math.sin(angle) * distance * 0.85 };
  }

  spawn(def) {
    const scene = this.scene;
    const painted = this.ensureTextures(def);
    const start = this.randomPoint(this.wanderRadius * 0.6);
    const container = scene.add.container(start.x, start.y);
    // Pintados já vêm no tamanho certo (anão e criança desenhados menores), na escala 1 das skins.
    const scale = painted ? { x: 1, y: 1 } : SIZE_SCALE[def.size] ?? { x: 1, y: 1 };
    const sprite = painted
      ? scene.add.sprite(0, -1, npcSheetKey(def.id)).setOrigin(0.5, npcOriginY(def.id))
      : scene.add.sprite(0, -2, `villager-${def.id}-0`).setOrigin(0.5, 0.86).setScale(scale.x, scale.y);
    if (painted) sprite.play({ key: `${npcSheetKey(def.id)}-idle`, startFrame: Math.floor(Math.random() * 4) });
    else sprite.play({ key: `villager-${def.id}-idle`, startFrame: Math.random() < 0.5 ? 0 : 1 });
    const top = painted ? npcTop(def.id) + 1 : 32 * scale.y;
    const hpBack = scene.add.rectangle(0, -top - 2, 22, 4, 0x2d2624).setVisible(false);
    const hpFill = scene.add.rectangle(-10, -top - 2, 20, 2, 0x7ad06a).setOrigin(0, 0.5).setVisible(false);
    const bubble = scene.add.text(0, -top - 6, '', {
      fontFamily: 'Press Start 2P', fontSize: '8px', color: '#3b2717', align: 'center',
      backgroundColor: '#f4e6c6', padding: { x: 6, y: 5 }, wordWrap: { width: 260 }
    }).setOrigin(0.5, 1).setScale(0.5).setVisible(false);
    bubble.keepOnScreen = true;
    container.add([sprite, hpBack, hpFill, bubble]);
    scene.physics.add.existing(container);
    container.body.setSize(10, 8);
    container.body.setOffset(-5, -4);
    scene.obstacles?.collide(container);
    scene.hudCamera?.ignore(container);
    const villager = {
      def,
      container,
      sprite,
      bubble,
      hpBack,
      hpFill,
      health: VILLAGER_STATS.health,
      target: null,
      turn: 0,
      idleMs: 500 + Math.random() * 2000,
      attackMs: 0,
      hurtMs: 0,
      talkMs: 4000 + Math.random() * 14000,
      bubbleMs: 0,
      stuckMs: 0,
      downedUntil: 0,
      baseScale: scale,
      painted,
      facing: 'down',
      moving: false
    };
    this.villagers.set(def.id, villager);
    return villager;
  }

  remove(id) {
    const villager = this.villagers.get(id);
    if (!villager) return;
    villager.container.destroy();
    this.villagers.delete(id);
  }

  /**
   * Balão de fala em fila: um morador fala por vez (os outros esperam), para os balões não se
   * empilharem sobre as casas e o portão quando vários chegam juntos.
   */
  say(villager, text, ms = 4500) {
    if (!villager) return;
    this.bubbleQueue ??= [];
    const talking = [...this.villagers.values()].some((other) => other !== villager && other.bubbleMs > 0);
    if (talking) {
      const queued = this.bubbleQueue.find((entry) => entry.villager === villager);
      if (queued) Object.assign(queued, { text, ms });
      else if (this.bubbleQueue.length < 6) this.bubbleQueue.push({ villager, text, ms });
      return;
    }
    villager.bubble.setText(text).setVisible(true);
    villager.bubbleMs = ms;
  }

  /** Próximo balão da fila quando ninguém está falando. */
  nextBubble() {
    if (!this.bubbleQueue?.length) return;
    if ([...this.villagers.values()].some((villager) => villager.bubbleMs > 0)) return;
    const next = this.bubbleQueue.shift();
    if (next && this.villagers.get(next.villager.def?.id) === next.villager) {
      next.villager.bubble.setText(next.text).setVisible(true);
      next.villager.bubbleMs = Math.min(next.ms, 3200);
    }
  }

  /** Inimigo mais próximo que está ameaçando o acampamento. */
  nearestThreat(villager) {
    const center = this.center;
    const limit = this.wanderRadius + 140;
    let best = null;
    let bestDistance = VILLAGER_STATS.sight;
    for (const enemy of this.scene.enemies ?? []) {
      if (!enemy?.active || enemy.dead) continue;
      if (Phaser.Math.Distance.Between(enemy.x, enemy.y, center.x, center.y) > limit) continue;
      const distance = Phaser.Math.Distance.Between(enemy.x, enemy.y, villager.container.x, villager.container.y);
      if (distance < bestDistance) {
        best = enemy;
        bestDistance = distance;
      }
    }
    return best ? { enemy: best, distance: bestDistance } : null;
  }

  moveTowards(villager, x, y, speed) {
    const body = villager.container.body;
    const angle = Phaser.Math.Angle.Between(villager.container.x, villager.container.y, x, y);
    body.setVelocity(Math.cos(angle) * speed, Math.sin(angle) * speed);
    if (villager.painted) this.face(villager, directionOf(Math.cos(angle), Math.sin(angle)), true);
    else villager.sprite.setFlipX(Math.cos(angle) < 0);
  }

  /** Pintados: anda na direção do movimento; parado = respirando de frente (ou virado para o alvo). */
  face(villager, direction, moving) {
    if (!villager.painted) return;
    if (villager.facing === direction && villager.moving === moving) return;
    villager.facing = direction;
    villager.moving = moving;
    const key = npcSheetKey(villager.def.id);
    if (moving) villager.sprite.play(`${key}-walk-${direction}`, true);
    else if (direction === 'down') villager.sprite.play(`${key}-idle`, true);
    else villager.sprite.stop().setFrame(['down', 'left', 'right', 'up'].indexOf(direction) * 4 + 1);
  }

  update(delta) {
    this.syncTimer -= delta;
    if (this.syncTimer <= 0) {
      this.syncTimer = 1000;
      this.sync();
    }
    const now = this.scene.time.now;
    const player = this.scene.player;
    this.nextBubble();
    for (const villager of this.villagers.values()) {
      const { container } = villager;
      const body = container.body;
      container.setDepth(container.y + 30);
      if (villager.bubbleMs > 0) {
        villager.bubbleMs -= delta;
        if (villager.bubbleMs <= 0) villager.bubble.setVisible(false);
      }
      // Ferido: fica caído e se recupera sozinho depois de um tempo.
      if (villager.downedUntil) {
        body.setVelocity(0, 0);
        if (now >= villager.downedUntil) this.recover(villager);
        continue;
      }
      const threat = this.nearestThreat(villager);
      if (threat) {
        this.fight(villager, threat, delta);
      } else {
        this.wander(villager, delta);
        villager.talkMs -= delta;
        const near = player && Phaser.Math.Distance.Between(player.x, player.y, container.x, container.y) < 300;
        if (villager.talkMs <= 0) {
          villager.talkMs = 12000 + Math.random() * 16000;
          if (near) {
            const news = {home:'Os mercadores do poente voltaram à feira!',watch:'Com os vigias aqui, os muros vão durar mais.',choice:'A família aguarda sua decisão na estrada oeste.'};
            const friend = this.scene.life?.people[villager.def.id];
            if (friend?.job) {
              this.say(villager, friend.job < this.scene.timeState.dayCount ? 'Tudo pronto! Pode buscar em Ofícios.' : 'Seu pedido fica pronto amanhã.');
              continue;
            }
            const line = friend?.bond >= 3 ? 'É bom rever um amigo por aqui!' : news[this.scene.frontier?.phase];
            this.say(villager, line && Math.random()<0.4 ? line : Phaser.Utils.Array.GetRandom(villager.def.lines));
          }
        }
      }
    }
  }

  wander(villager, delta) {
    const { container } = villager;
    const body = container.body;
    if (!villager.target) {
      body.setVelocity(0, 0);
      const player=this.scene.player;
      const dx=player.x-container.x, dy=player.y-container.y;
      this.face(villager, Math.hypot(dx,dy)<90 ? directionOf(dx,dy) : 'down', false);
      villager.idleMs -= delta;
      if (villager.idleMs <= 0) {
        const job = this.scene.life?.people[villager.def.id]?.job;
        const errand = nextErrand(villager.def,villager.turn++,this.scene.timeState,job);
        const offset = BUILDING_DEFS[errand.post].position;
        villager.target = {
          ...errand,
          x: this.center.x + offset.x + Phaser.Math.Between(-45,45),
          y: this.center.y + Math.min(offset.y + Phaser.Math.Between(35,62), this.scene.camp.defense.radius - 30)
        };
        villager.stuckMs = 0;
        villager.bestDistance = Infinity;
      }
      return;
    }
    const target=villager.target;
    const distance = Math.hypot(container.x-target.x,container.y-target.y);
    // Um trajeto longo não significa que o morador ficou preso.
    if (distance < villager.bestDistance-2) {
      villager.bestDistance=distance;
      villager.stuckMs=0;
    } else villager.stuckMs+=delta;
    if (distance<6 || villager.stuckMs>1400) {
      villager.target = null;
      villager.idleMs = distance<6 ? target.duration : 1100;
      body.setVelocity(0,0);
      this.face(villager,'down',false);
      const p=this.scene.player;
      if (distance<6 && Math.hypot(p.x-container.x,p.y-container.y)<200 && !villager.bubbleMs) {
        this.say(villager,target.line,2300);
        if (target.post==='forge' || target.post==='farm') {
          this.scene.effects.spawnDust(container.x,container.y,4,target.post==='forge'?0xffa04a:0x9fcb66);
        }
      }
      return;
    }
    this.moveTowards(villager,target.x,target.y,VILLAGER_STATS.speed);
  }

  fight(villager, { enemy, distance }, delta) {
    const { container } = villager;
    const body = container.body;
    villager.target = null;
    if (distance > VILLAGER_STATS.range) {
      this.moveTowards(villager, enemy.x, enemy.y, VILLAGER_STATS.speed * 1.6);
    } else {
      body.setVelocity(0, 0);
      if (villager.painted) this.face(villager, enemy.x < container.x ? 'left' : 'right', false);
      else villager.sprite.setFlipX(enemy.x < container.x);
      villager.attackMs -= delta;
      if (villager.attackMs <= 0) {
        villager.attackMs = VILLAGER_STATS.attackCooldownMs;
        const leftward = villager.painted ? villager.facing === 'left' : villager.sprite.flipX;
        this.scene.tweens.add({ targets: villager.sprite, angle: leftward ? -18 : 18, duration: 90, yoyo: true });
        this.scene.effects?.spawnSlash(enemy.x, enemy.y - 10, Phaser.Math.Angle.Between(container.x, container.y, enemy.x, enemy.y), 0.7);
        this.scene.damageEnemy(enemy, VILLAGER_STATS.attack, { color: '#a8f0a0' });
      }
    }
    // O monstro revida quando está colado no morador.
    villager.hurtMs -= delta;
    if (distance <= VILLAGER_STATS.range + 6 && villager.hurtMs <= 0 && !enemy.stunned) {
      villager.hurtMs = 1200;
      const damage = Math.max(1, Math.round((enemy.damage ?? 5) * (COMBAT_CONFIG.enemyDamageToPlayer ?? 1)));
      this.hurt(villager, damage);
    }
  }

  hurt(villager, damage) {
    villager.health = Math.max(0, villager.health - damage);
    villager.sprite.setTint(0xffa0a0);
    this.scene.time.delayedCall(120, () => villager.sprite.active && villager.sprite.clearTint());
    this.scene.effects?.spawnDamage(villager.container.x, villager.container.y - 30, damage, '#ffb59a');
    const ratio = villager.health / VILLAGER_STATS.health;
    villager.hpBack.setVisible(true);
    villager.hpFill.setVisible(true).setDisplaySize(Math.max(1, Math.round(20 * ratio)), 2);
    if (villager.health <= 0) {
      villager.downedUntil = this.scene.time.now + DOWN_MS;
      villager.container.body.setVelocity(0, 0);
      if (villager.painted) { villager.sprite.stop(); villager.moving = false; }
      villager.sprite.setAngle(90).setAlpha(0.7);
      this.say(villager, 'Estou ferido! Preciso descansar...', 5000);
    }
  }

  recover(villager) {
    villager.downedUntil = 0;
    villager.health = VILLAGER_STATS.health;
    villager.sprite.setAngle(0).setAlpha(1);
    if (villager.painted) { villager.facing = null; this.face(villager, 'down', false); }
    villager.hpBack.setVisible(false);
    villager.hpFill.setVisible(false);
    this.say(villager, 'Pronto, de pé de novo!');
  }

  /** Para os testes e o depurador: resumo do estado. */
  snapshot() {
    return [...this.villagers.values()].map((villager) => ({
      id: villager.def.id,
      x: Math.round(villager.container.x),
      y: Math.round(villager.container.y),
      health: villager.health,
      downed: Boolean(villager.downedUntil),
      talking: villager.bubble.visible
    }));
  }
}
