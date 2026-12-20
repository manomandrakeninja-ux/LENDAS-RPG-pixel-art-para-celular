// Os perigos têm a mesma posição e duração nas duas câmeras.
export function arenaKind(enemy) {
  if (!enemy?.active || enemy.dead) return null;
  if (enemy.questTag === 'loboCinzento') return 'wolf';
  if (enemy.questTag === 'grifo') return 'griffin';
  if (enemy.isRegionBoss || enemy.isArenaBoss || enemy.isQuestBoss) {
    return ['banditBoss','griffin','abyssLord'].includes(enemy.kind) ? enemy.kind : null;
  }
  return null;
}

export function lordSafe(radius, phase) {
  return phase === 0 ? radius < 96 : phase === 1 ? radius >= 96 : radius >= 55 && radius <= 167;
}

export class ValeBoss {
  constructor(world) { this.world = world; }

  heat(delta) {
    const v=this.world, s=v.s, b=s.boss, p=s.player;
    if(!b?.enraged || b.dead || b.locked || b.brittleUntil>s.time.now || v.dist(b)>325) {
      this.vent=null;
      this.heatDelay=2400;
      return;
    }
    this.heatDelay=(this.heatDelay??2400)-Math.min(delta,100);
    if(this.heatDelay>0) return;
    if(!this.vent) {
      this.vent={x:p.x,y:p.y,ms:1800};
      s.audio.playTone(130,.5,'triangle',.08);
      s.ui.showMessage('Erupção! Saia das marcas ou resfrie o Golem.');
    }
    const spot=this.vent;
    spot.ms-=Math.min(delta,100);
    for(let i=0;i<8;i++) {
      const a=i*Math.PI/4;
      v.draw('vent'+i,'warning',spot.x+62*Math.cos(a),spot.y+62*Math.sin(a),18);
    }
    v.draw('heat','embers',spot.x,spot.y+Math.sin(v.t*12)*4,24);
    if(spot.ms>0) return;
    s.effects.spawnElementalBurst(spot.x,spot.y,'fire',{strong:true});
    if(v.dist(spot)<62) p.damage(b.damage,b);
    else s.effects.spawnDamage(p.x,p.y-30,'A SALVO','#aaffe9');
    this.vent=null;
    this.heatDelay=6200;
  }

  tick(delta) {
    const v = this.world, s = v.s, p = s.player;
    const b = s.regionWorld.bossFight?.boss ?? s.campaign.nearestBoss() ?? s.arena?.bosses?.find(e=>e.active && !e.dead);
    const kind = arenaKind(b);
    if (!kind && !this.boss) return;
    if (b !== this.boss || !kind || v.dist(b)>560) {
      this.clear();
      if (!kind || v.dist(b)>560) return;
      this.boss = b;
      this.kind = kind;
      this.timer = 1550;
      this.round = 0;
      this.gaps = [];
      this.allies = [];
      this.center = {x:b.x,y:b.y};
    }
    const center = this.center;
    const low = b.health <= b.maxHealth * 0.5;
    if (kind==='abyssLord' && !b.isArenaBoss && v.flags?.zenoFlask && p.health<p.maxHealth*.45 && p.health>0) {
      v.flags.zenoFlask=false;
      p.heal(Math.round(p.maxHealth*.35));
      s.ui.showMessage('O frasco de Zeno recuperou 35% da vida máxima.');
      s.save();
    }
    this.timer -= delta;
    if (kind === 'wolf') {
      if (!this.pack && low) {
        this.pack = true;
        s.audio.playTone(255,0.65,'triangle',0.09);
        s.ui.showMessage(v.flags.pup === 'free' ? 'O filhote respondeu! Aproxime-se e use AÇÃO para soltar o lobo.' : 'Uivo! A matilha vem pelos flancos.');
        for (const side of [-1,1]) this.allies.push(v.enemy('wolf',p.x+side*142,p.y+55,1));
      }
      if (v.flags.pup === 'free' && low) {
        v.draw('snare','sigil',b.x,b.y-35,23);
        v.offer(b,108,'Libertar',()=>this.free(b),100);
      }
    }
    if (kind === 'banditBoss') {
      for (const [i,g] of this.gaps.entries()) {
        v.draw('gap'+i,'warning',g.x,g.y,38);
        if (v.dist(g)<42 && g.cd<=0) {
          p.damage(b.damage,b);
          g.cd = 1200;
        }
        g.cd -= delta;
      }
    }
    if (!this.cast && this.timer <= 0) {
      const phase = b.health > b.maxHealth*0.66 ? 0 : low && b.health < b.maxHealth*0.33 ? 2 : 1;
      const a = Math.atan2(p.y-b.y,p.x-b.x);
      this.cast = {x:p.x, y:p.y, phase, a, fromX:b.x, fromY:b.y};
      if (kind==='griffin') this.pillars=[-1,1].map(side=>v.land(center.x+side*117,center.y));
      this.timer = kind === 'abyssLord' ? 2350 : kind === 'griffin' ? 1750 : 1250;
      b.stun?.(this.timer);
      const warnings = {
        wolf:'O lobo abaixa a cabeça. Saia da linha!',
        banditBoss:'Malcor cortou a corda! Saia da passarela marcada.',
        griffin:'Rajada! Corra até um dos pilares azuis.',
        abyssLord:['Luz no centro! Entre no círculo.','Vazio no centro! Saia do círculo.','Fique entre os dois anéis!'][phase]
      };
      s.ui.showMessage(warnings[kind]);
      s.audio.playTone({wolf:215,griffin:620,banditBoss:120,abyssLord:80}[kind],0.44,'triangle',0.08);
    }
    const c = this.cast;
    if (!c) return;
    const hit = this.timer <= 0;
    let danger = false;
    if (kind === 'griffin') {
      let cover = false;
      for (const side of [-1,1]) {
        const pillar = this.pillars?.[side===1?1:0] ?? {x:center.x+side*117,y:center.y};
        v.draw('pillar'+side,'shard',pillar.x,pillar.y,56);
        if (v.dist(pillar)<74) cover = true;
      }
      danger = !cover;
      if (hit && danger && !p.invulnerable) {
        p.knockbackTimer = 235;
        p.knockbackX = Math.cos(c.a)*550;
        p.knockbackY = Math.sin(c.a)*550;
      }
    } else if (kind === 'abyssLord') {
      const radii = c.phase === 2 ? [55,167] : [96];
      for (const radius of radii) for (let i=0;i<14;i++) {
        const angle = i*Math.PI/7;
        v.draw('ring'+i+'-'+radius,'shard',center.x+radius*Math.cos(angle),center.y+radius*Math.sin(angle),17);
      }
      danger = !lordSafe(v.dist(center),c.phase);
      const a=Math.atan2(p.y-center.y,p.x-center.x), safe=[30,151,110][c.phase];
      v.draw('refuge','sigil',center.x+safe*Math.cos(a),center.y+safe*Math.sin(a),25);
    } else if (kind === 'banditBoss') {
      for (let i=-1;i<=1;i++) {
        const mark = {x:c.x+(this.round%2?0:i*52), y:c.y+(this.round%2?i*52:0)};
        v.draw('rope'+i,'plank',mark.x,mark.y,21);
        if (hit) this.gaps.push({...mark,cd:0});
      }
      if (this.gaps.length>9) this.gaps.splice(0,3);
    } else {
      for (let i=0;i<=7;i++) {
        const pos = {x:c.fromX+Math.cos(c.a)*i*40, y:c.fromY+Math.sin(c.a)*i*40};
        v.draw('lunge'+i,'warning',pos.x,pos.y,16);
        if (v.dist(pos)<38) danger = true;
      }
      if (hit) {
        b.knockbackTimer = 250;
        b.knockbackX = Math.cos(c.a)*820;
        b.knockbackY = Math.sin(c.a)*820;
      }
    }
    if (hit) {
      if (danger) {
        p.damage(b.damage*1.25,b);
        if(kind==='abyssLord') s.ui.showMessage(['Proteja-se no centro do círculo.','Corra para fora do círculo.','A faixa entre os anéis é segura.'][c.phase]);
      }
      else if (kind !== 'banditBoss') s.effects.spawnDamage(p.x,p.y-27,'A SALVO','#aaffe9');
      this.timer = low ? 2250 : 3250;
      this.cast = null;
      this.round++;
    }
  }

  free(b) {
    const v = this.world, s = v.s;
    if (b !== this.boss || b.dead || !b.active) return;
    v.flags.spared = true;
    v.flags.trophy_loboCinzento=true;
    s.enemyDirector.remove(b);
    s.campaign.questEnemies = s.campaign.questEnemies.filter(e=>e!==b);
    this.clear();
    s.campaign.emit({type:'boss',target:'loboCinzento'});
    s.ui.showMessage('A armadilha se abriu. A matilha abriu uma passagem na mata.');
    s.save();
  }

  clear() {
    for (const e of this.allies ?? []) if (e?.active && !e.dead) this.world.s.enemyDirector.remove(e);
    this.allies = null;
    this.cast = null;
    this.pack = false;
    this.boss = null;
  }
}
