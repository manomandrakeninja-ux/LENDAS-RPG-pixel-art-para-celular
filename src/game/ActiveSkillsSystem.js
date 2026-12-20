import Phaser from 'phaser';
import { ActiveSkills, powerTargets } from '../data/activeSkills.js';
import { ClassPowers } from './ClassPowers.js';

export class ActiveSkillsSystem {
  constructor(scene, saved) {
    this.scene = scene;
    this.state = new ActiveSkills(saved);
    this.classPowers = new ClassPowers(scene);
    this.projectiles = [];
  }

  castSlot(slotIndex) {
    const scene = this.scene;
    if (scene.overlayBlocked() || scene.isUiPaused() || scene.gameOver || scene.photoMode) return false;
    if (slotIndex === 5 || (slotIndex === 4 && !this.classPowers.skill)) {
      const journal = scene.campaign.ui;
      journal.tab = slotIndex === 4 ? 'classes' : 'powers';
      journal.toggleJournal(true);
      return true;
    }
    if (slotIndex === 4) return this.classPowers.cast();
    const skill = this.state.skillAt(slotIndex, scene.progression?.level ?? 1);
    if (!skill) return false;
    const level = scene.progression?.level ?? 1;
    const stamina = scene.player?.stamina ?? 0;
    const now = scene.time.now;
    const check = this.state.canCast(skill.id, { level, stamina, now });
    if (!check.ok) {
      scene.ui?.showMessage(`${skill.icon} ${skill.name}: ${check.reason}`);
      return false;
    }
    if (scene.vale?.cast(skill.id)) {
      this.state.cast(skill.id, now);
      scene.player.stamina = Math.max(0, stamina - skill.stamina);
      return true;
    }
    let targets;
    if (skill.id === 'chain' || skill.id === 'nova') {
      const enemies = [...scene.enemies, scene.boss].filter(e => e?.active && !e.dead && !scene.bossIsProtected(e));
      targets = powerTargets(skill, scene.player, enemies);
      if (!targets.length) {
        scene.ui.showMessage('Aproxime-se de um inimigo para usar ' + skill.name + '.');
        return false;
      }
    }
    this.state.cast(skill.id, now);
    scene.player.stamina = Math.max(0, stamina - skill.stamina);
    scene.audio?.playSpecial?.() ?? scene.audio?.playSwing?.();

    if (targets) this.castElements(skill, targets);
    else if (skill.id === 'fireball') this.castFireball(skill);
    else if (skill.id === 'ward') this.castWard(skill);
    else if (skill.id === 'heal') this.castHeal(skill);
    else if (skill.id === 'burst') this.castBurst(skill);
    return true;
  }

  castElements(skill, targets) {
    const s = this.scene;
    const frost = skill.id === 'nova';
    if (frost) s.effects.spawnSpecial(s.player.x, s.player.y);
    targets.forEach((e,i) => {
      const damage = s.player.attack * skill.damageMultiplier * (frost ? 1 : Math.pow(0.8,i));
      s.effects.spawnElementalBurst(e.x, e.y - 10, frost ? 'frost' : 'lightning', {strong:i===0});
      if (frost && !e.isBoss && !e.isRegionBoss && !e.titanId) e.stun?.(1000);
      s.damageEnemy(e, damage, {color:frost ? '#9edfff' : '#ffed83', slow:frost ? {ratio:0.55,ms:3000} : null});
    });
    s.ui.showMessage(skill.name + ' • ' + targets.length + (targets.length === 1 ? ' alvo' : ' alvos'));
  }

  castFireball(skill) {
    const scene = this.scene;
    const player = scene.player;
    const target = scene.lockTarget && !scene.lockTarget.dead && scene.lockTarget.active
      ? scene.lockTarget
      : scene.nearestEnemy(skill.range);
    const facing = player.facing ?? { x: 0, y: 1 };
    const angle = target
      ? Phaser.Math.Angle.Between(player.x, player.y - 8, target.x, target.y - 8)
      : Math.atan2(facing.y, facing.x);
    const sprite = scene.add.circle(player.x + Math.cos(angle) * 20, player.y - 8 + Math.sin(angle) * 20, 7, 0xff8a3c, 1)
      .setDepth(player.y + 20);
    scene.effects?.spawnDust(sprite.x, sprite.y, 3, 0xffa53d);
    this.projectiles.push({
      sprite,
      vx: Math.cos(angle) * skill.speed,
      vy: Math.sin(angle) * skill.speed,
      ttl: (skill.range / skill.speed) * 1000,
      damage: Math.round(player.attack * skill.damageMultiplier)
    });
    scene.ui?.showMessage(`🔥 ${skill.name}!`);
  }

  castWard(skill) {
    const scene = this.scene;
    scene.buffs?.apply('ward', { durationMs: skill.durationMs });
    scene.player?.recalculateEquipment?.(scene.camp.equipment);
    scene.effects?.spawnHeal(scene.player.x, scene.player.y - 24);
    scene.ui?.showMessage(`🛡️ ${skill.name}: +${Math.round(skill.defensePercent * 100)}% defesa por ${skill.durationMs / 1000}s!`);
  }

  castHeal(skill) {
    const scene = this.scene;
    const amount = Math.round(scene.player.maxHealth * skill.healPercent);
    scene.player.heal(amount);
    scene.effects?.spawnHeal(scene.player.x, scene.player.y - 8);
    scene.effects?.spawnDamage(scene.player.x, scene.player.y - 30, `+${amount}`, '#8affc0');
    scene.ui?.showMessage(`✨ ${skill.name}: +${amount} de vida!`);
  }

  castBurst(skill) {
    const scene = this.scene;
    const player = scene.player;
    scene.effects?.spawnSpecial(player.x, player.y - 4);
    scene.cameras.main.shake(220, 0.008, true);
    scene.hitstop?.(50);
    const targets = scene.enemies.filter((enemy) => enemy.active &&
      Phaser.Math.Distance.Between(enemy.x, enemy.y, player.x, player.y) < skill.radius);
    if (scene.boss && !scene.boss.dead &&
        Phaser.Math.Distance.Between(scene.boss.x, scene.boss.y, player.x, player.y) < skill.radius) {
      targets.push(scene.boss);
    }
    for (const enemy of targets) {
      const angle = Phaser.Math.Angle.Between(player.x, player.y, enemy.x, enemy.y);
      enemy.applyKnockback?.(angle, 260);
      scene.damageEnemy(enemy, player.attack * skill.damageMultiplier, { color: '#ffb066' });
    }
    scene.ui?.showMessage(`💥 ${skill.name}: ${targets.length} ${targets.length === 1 ? 'alvo' : 'alvos'}!`);
  }

  update(delta) {
    const scene = this.scene;
    // Projéteis da Bola de Fogo.
    for (let i = this.projectiles.length - 1; i >= 0; i -= 1) {
      const p = this.projectiles[i];
      p.ttl -= delta;
      p.sprite.x += (p.vx * delta) / 1000;
      p.sprite.y += (p.vy * delta) / 1000;
      let hit = false;
      const targets = [...scene.enemies, ...(scene.boss && !scene.boss.dead ? [scene.boss] : [])];
      for (const enemy of targets) {
        if (!enemy.active || enemy.dead) continue;
        if (Phaser.Math.Distance.Between(p.sprite.x, p.sprite.y, enemy.x, enemy.y - 8) < 26) {
          scene.damageEnemy(enemy, p.damage, { color: '#ff8a3c', burn: { dps: 6, ms: 2000 } });
          scene.effects?.spawnHit(enemy.x, enemy.y - 8, 0xffa53d, 5);
          hit = true;
          break;
        }
      }
      if (hit || p.ttl <= 0) {
        scene.effects?.spawnDust(p.sprite.x, p.sprite.y, 4, 0xff8a3c);
        p.sprite.destroy();
        this.projectiles.splice(i, 1);
      }
    }
  }

  serialize() { return this.state.serialize(); }
}
