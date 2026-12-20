import { advanceEcho } from './Chronicle.js';
import { Enemy } from './Enemies.js';
import { Arena } from '../data/rebirth.js';
import { ENEMY_TYPES } from '../data/enemies.js';

// Arena de chefes perto da Fogueira: ondas de chefes cada vez mais fortes, com recorde salvo.

const WAVE_DELAY_MS = 3000;

export class ArenaSystem {
  constructor(scene, saved) {
    this.scene = scene;
    this.state = new Arena(saved);
    this.bosses = [];
    this.timer = 0;
  }

  get active() { return this.state.active; }
  get wave() { return this.state.wave; }
  get record() { return this.state.record; }

  // Mesmo limite dos desafios de memória. Verifique também no instante da
  // morte, que pode acontecer antes de update após uma viagem rápida.
  checkBoundary() {
    if (!this.active) return false;
    const {player, camp} = this.scene;
    if (Math.hypot(player.x - camp.x, player.y - camp.y) <= 540) return true;
    this.end('Você saiu da arena. A proteção de treino terminou.');
    return false;
  }

  start() {
    if (this.state.active) return false;
    this.state.start();
    this.state.wave = 0;
    this.scene.ui?.showMessage('Arena de chefes: aguente o máximo de ondas!');
    this.spawnWave();
    return true;
  }

  spawnWave() {
    const scene = this.scene;
    const specs = this.state.nextWave(scene.progression?.level ?? 1);
    const camp = scene.camp;
    specs.forEach((spec, i) => {
      const angle = (Math.PI * 2 * (i + 0.5)) / specs.length - Math.PI / 2;
      const enemy = new Enemy(scene, camp.x + Math.cos(angle) * 190, camp.y + 60 + Math.sin(angle) * 130, spec.kind, { elite: true, level: spec.level, name: `Chefe da Arena (${spec.kind})` });
      enemy.isArenaBoss = true;
      enemy.ignoresSafeZone = true;
      enemy.noFlee = true;
      enemy.perception = 900;
      enemy.maxHealth = Math.round(enemy.maxHealth * spec.health);
      enemy.health = enemy.maxHealth;
      enemy.damage = Math.round(enemy.damage * spec.damage);
      scene.enemies.push(enemy);
      scene.hudCamera?.ignore(enemy);
      this.bosses.push(enemy);
    });
    scene.ui?.showMessage(`Arena: onda ${this.state.wave} (${specs.length} ${specs.length > 1 ? 'chefes' : 'chefe'})`);
  }

  /**
   * Invoca um chefe único à escolha (estilo "monster trials" do Monster Culler):
   * começa a arena na onda 0 com um único elite da espécie escolhida, 2.2x de vida.
   */
  summonBoss(kind) {
    const scene = this.scene;
    const def = ENEMY_TYPES[kind];
    if (!def) return { ok: false, message: 'Espécie desconhecida.' };
    if (this.state.active) return { ok: false, message: 'Termine a onda atual primeiro (ou saia da arena).' };
    this.state.start();
    this.state.wave = 0;
    const level = Math.max(1, (scene.progression?.level ?? 1) + 2);
    const camp = scene.camp;
    const enemy = new Enemy(scene, camp.x + 190, camp.y + 40, kind, { elite: true, level, name: `Chefe invocado (${ENEMY_TYPES[kind]?.name ?? kind})` });
    enemy.isArenaBoss = true;
    enemy.ignoresSafeZone = true;
    enemy.noFlee = true;
    enemy.perception = 900;
    enemy.maxHealth = Math.round(enemy.maxHealth * 2.2);
    enemy.health = enemy.maxHealth;
    enemy.damage = Math.round(enemy.damage * 1.4);
    scene.enemies.push(enemy);
    scene.hudCamera?.ignore(enemy);
    this.bosses.push(enemy);
    scene.ui?.showMessage(`🏟️ Arena: chefe invocado — ${enemy.name} (Nv${level})!`);
    scene.audio?.playRoar?.();
    scene.save?.();
    return { ok: true };
  }

  update(delta) {
    if (!this.checkBoundary()) return;
    if (this.echo) return advanceEcho(this,delta);
    if (this.timer > 0) {
      this.timer -= delta;
      if (this.timer <= 0) this.spawnWave();
      return;
    }
    if (this.bosses.length && this.bosses.every((b) => b.dead || !b.active)) this.waveCleared();
  }

  waveCleared() {
    const scene = this.scene;
    this.bosses = [];
    const reward = this.state.clear();
    scene.ui?.showMessage(`Onda ${this.state.wave} vencida! Recorde: ${this.state.record}`);
    scene.achievements?.checkAchievements(); // conquistas de arena (recorde)
    if (reward) {
      scene.economy?.addCoins(reward.coins);
      scene.grantExperience?.(reward.xp, false);
      scene.ui?.showMessage(`Arena: recompensa da onda ${this.state.wave}! +${reward.coins} moedas, +${reward.xp} XP`);
    }
    scene.save?.();
    this.timer = WAVE_DELAY_MS;
  }

  /** Sai da arena (derrota ou desistência): remove os chefes que sobraram. */
  end(message) {
    if (!this.state.active) return;
    for (const boss of this.bosses) if (!boss.dead && boss.active) this.scene.enemyDirector?.remove(boss);
    this.bosses = [];
    this.timer = 0;
    this.echo=null;
    this.state.end();
    if (message) this.scene.ui?.showMessage(message);
    this.scene.save?.();
  }

  serialize() { return this.state.serialize(); }
}
