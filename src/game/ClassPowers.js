export const CLASS_POWERS = Object.freeze({
  warden: { name:'Escudo', icon:'🛡️', stamina:20, cooldownMs:14000, desc:'Bloqueie todo dano por 2 s.' },
  blade: { name:'Corte', icon:'⚔️', stamina:18, cooldownMs:6500, range:98, desc:'Golpeie todos ao redor com 210% do ataque.' },
  scout: { name:'Laço', icon:'🪤', stamina:15, cooldownMs:8500, range:180, desc:'Imobilize inimigos comuns por 2 s e cause dano ao redor.' },
  mage: { name:'Meteoro', icon:'☄️', stamina:28, cooldownMs:10500, range:310, desc:'Incendeie o alvo mais próximo e os inimigos em volta dele.' },
  archer: { name:'Salva', icon:'🏹', stamina:22, cooldownMs:8000, range:390, desc:'Dispare três flechas entre os alvos próximos, mesmo sem arco.' },
  druid: { name:'Raízes', icon:'🌿', stamina:24, cooldownMs:15000, range:130, desc:'Recupere 20% da vida máxima e desacelere inimigos próximos por 4 s.' },
  chrono: { name:'Tempo', icon:'⏳', stamina:12, cooldownMs:18000, desc:'Adiante em 6 s as recargas dos quatro poderes comuns.' },
  reaper: { name:'Dreno', icon:'🌘', stamina:24, cooldownMs:10000, range:150, desc:'Drene até 3 inimigos. Recupere 40% do dano causado, até 25% da vida máxima.' },
  smith: { name:'Forja', icon:'⚒️', stamina:25, cooldownMs:10500, range:125, desc:'Golpeie o chão. Some o triplo da defesa ao ataque e empurre os inimigos comuns.' },
  bard: { name:'Hino', icon:'🎵', stamina:0, cooldownMs:18000, desc:'Toque o hino do vale para recuperar 40 de vigor e ganhar 25 de fúria.' }
});

const distance = (a,b) => Math.hypot(a.x-b.x,a.y-b.y);

export class ClassPowers {
  constructor(scene) {
    this.scene = scene;
    // A recarga pertence ao botão, mesmo ao trocar de classe.
    this.readyAt = 0;
  }

  get skill() { return CLASS_POWERS[this.scene.realm?.path] ?? null; }

  cast() {
    const s = this.scene, p = s.player, skill = this.skill;
    const fail = message => { s.ui.showMessage(message); return false; };
    if (!skill || p.health <= 0 || p.paralyzedMs > 0) return false;
    if (s.time.now < this.readyAt) return fail(skill.name + ' ainda está recarregando.');
    if (p.stamina < skill.stamina) return fail(skill.name + ' precisa de ' + skill.stamina + ' de vigor.');
    const path = s.realm.path;
    if (path === 'bard' && p.stamina >= 100 && p.shoutCharge >= 100) return fail('Vigor e fúria já estão cheios.');
    if (path === 'chrono' && !s.activeSkills.state.hasten(s.time.now,6000)) return fail('Use um poder antes de adiantar a recarga.');
    const enemies = skill.range ? [...new Set([...s.enemies, s.boss])].filter(e =>
      e?.active && !e.dead && !(e.isBoss && e.locked) && distance(p,e) <= skill.range) : [];
    if (skill.range && !enemies.length) {
      if (path !== 'druid') return fail('Aproxime-se de um inimigo para usar ' + skill.name + '.');
      if (p.health >= p.maxHealth) return fail('Vida cheia e nenhum inimigo por perto.');
    }
    this.readyAt = s.time.now + skill.cooldownMs;
    p.stamina -= skill.stamina;
    if (path === 'bard') {
      const before = p.stamina, fury = p.shoutCharge;
      p.stamina = Math.min(100,p.stamina+40);
      p.addShoutCharge(25);
      [392,494,587,784,587].forEach((note,i) => s.audio.playTone(note,.24,'triangle',.052,i*.105));
      s.effects.spawnElementalBurst(p.x,p.y-10,'holy',{strong:true});
      s.ui.showMessage('Hino • +' + Math.round(p.stamina-before) + ' vigor • +' + Math.round(p.shoutCharge-fury) + ' fúria');
      return true;
    }
    s.audio.playSpecial();
    if (path === 'chrono') {
      s.effects.spawnElementalBurst(p.x,p.y-8,'void',{strong:true});
      s.ui.showMessage('Tempo • 6 s a menos de recarga');
      return true;
    }
    if (path === 'reaper') {
      let drained = 0;
      enemies.sort((a,b) => distance(p,a)-distance(p,b));
      for (const e of enemies.slice(0,3)) {
        const hp = e.health;
        s.effects.spawnElementalBurst(e.x,e.y-8,'void');
        s.damageEnemy(e,p.attack*1.25,{color:'#df9bff'});
        drained += Math.max(0,hp-Math.max(0,e.health));
      }
      const before = p.health;
      p.heal(Math.min(Math.floor(.25*p.maxHealth),Math.round(.4*drained)));
      s.ui.showMessage('Dreno • +' + (p.health-before) + ' de vida');
      return true;
    }
    if (path === 'smith') {
      s.effects.spawnSpecial(p.x,p.y);
      for (const e of enemies) {
        const angle = Math.atan2(e.y-p.y,e.x-p.x);
        if (!e.isBoss && !e.isRegionBoss && !e.titanId) e.applyKnockback?.(angle,210);
        s.effects.spawnDirectionalHit(e.x,e.y-8,angle,{tint:0xff9038});
        s.damageEnemy(e,p.attack+3*p.defense,{color:'#ffd184'});
      }
      s.ui.showMessage('Forja • +' + 3*p.defense + ' de dano pela defesa');
      return true;
    }
    if (path === 'warden') {
      p.invulnerable = Math.max(p.invulnerable,2000);
      s.effects.spawnElementalBurst(p.x,p.y-8,'holy',{strong:true});
      s.ui.showMessage('Escudo • invulnerável por 2 s');
      return true;
    }
    if (path === 'archer' || path === 'mage') {
      enemies.sort((a,b) => distance(p,a)-distance(p,b));
      if (path === 'archer') {
        for (let i=0; i<3; i++) s.launchArrow(enemies[i % enemies.length],p.attack * 0.95,i*90);
        s.ui.showMessage('Salva • 3 flechas');
        return true;
      }
      const target = enemies[0];
      s.effects.spawnElementalBurst(target.x,target.y-8,'fire',{strong:true});
      for (const e of enemies.filter(e => distance(e,target) <= 95)) {
        s.damageEnemy(e,p.attack*1.75,{color:'#ffac70',burn:{dps:6,ms:3000}});
      }
      s.ui.showMessage('Meteoro • queimadura por 3 s');
      return true;
    }
    if (path === 'druid') {
      const before = p.health;
      p.heal(Math.round(p.maxHealth*.2));
      if (p.health > before) s.effects.spawnDamage(p.x,p.y-30,'+'+(p.health-before),'#94ffbf');
    }
    if (path === 'blade') s.effects.spawnSpecial(p.x,p.y-4);
    for (const e of enemies) {
      if (path === 'scout' && !e.isBoss && !e.isRegionBoss && !e.titanId) e.stun?.(2000);
      const angle = Math.atan2(e.y-p.y,e.x-p.x);
      s.effects.spawnDirectionalHit(e.x,e.y-8,angle,{ tint:path === 'blade' ? 0xffcf84 : 0x83ebaf });
      if (path === 'blade') s.damageEnemy(e,p.attack*2.1,{weapon:true});
      else s.damageEnemy(e,p.attack*(path === 'druid' ? .65 : 1.05),{
        color:'#94ffbf', slow:path === 'druid' ? {ratio:.6,ms:4000} : null
      });
    }
    s.ui.showMessage(skill.name + ' • ' + enemies.length + (enemies.length === 1 ? ' alvo' : ' alvos'));
    return true;
  }
}
