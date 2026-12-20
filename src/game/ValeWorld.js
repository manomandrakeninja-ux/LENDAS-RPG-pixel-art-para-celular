import { swapLegend,slotNote } from './Mastery.js';
import { ACTIVE_SKILLS_BY_ID } from '../data/activeSkills.js';
import { MISSIONS_BY_ID } from '../data/campaign.js';
import { ELEMENTS, ROUTES } from '../data/valeRoutes.js';
import { ENEMY_TYPES } from '../data/enemies.js';
import { makeValeSprite } from './ValeArt.js';
import { ValeTrials } from './ValeTrials.js';
import { ValeBoss } from './ValeBoss.js';
import { ValeSecrets, LEGENDS } from './ValeSecrets.js';
import { WildTrails } from './WildTrails.js';
import { ValeVillage } from './ValeVillage.js';

const actionFor = Object.fromEntries(Object.entries(ELEMENTS).map(([name, [,id]])=>[id,name]));
export class ValeWorld {
  constructor(scene) {
    this.s=scene;
    this.flags=scene.campaign.state.flags;
    if (scene.campaign.state.stateOf?.('m097')==='done') this.flags.trophy_golem=true;
    this.sprites=new Map();
    this.t=0;
    this.frame=0;
    this.trials=new ValeTrials(this);
    this.boss=new ValeBoss(this);
    this.secrets=new ValeSecrets(this);
    this.village=new ValeVillage(this);
    this.trails=new WildTrails(this);
    this.sync();
  }

  dist(o) { return Math.hypot(o.x-this.s.player.x,o.y-this.s.player.y); }

  land(x,y) {
    const s=this.s;
    const free=(a,b)=>s.regionWorld.walkable(a,b) &&
      !s.obstacles.group.getChildren().some(z=>z.active && Math.abs(z.x-a)<z.width/2+14 && Math.abs(z.y-b)<z.height/2+14);
    if (free(x,y)) return {x,y};
    for (let r=1;r<=12;r++) for (let i=0;i<12;i++) {
      const a=x+Math.cos(i*Math.PI/6)*r*38, b=y+Math.sin(i*Math.PI/6)*r*38;
      if (free(a,b)) return {x:a,y:b};
    }
    return {x,y};
  }

  draw(key,id,x,y,size) {
    const p=this.s.player;
    if (Math.abs(x-p.x)>870 || Math.abs(y-p.y)>740) return;
    let sprite=this.sprites.get(key);
    if (sprite && sprite.valeId!==id) { sprite.destroy(); sprite=null; }
    if (!sprite) {
      sprite=makeValeSprite(this.s,id,x,y,size);
      sprite.valeId=id;
      this.sprites.set(key,sprite);
    }
    sprite.valeFrame=this.frame;
    if (!sprite.visible) sprite.setVisible(true);
    if (sprite.y!==y || sprite.x!==x) {
      sprite.setPosition(x,y);
      if (sprite.depth!==Math.round(y)+2) sprite.setDepth(Math.round(y)+2);
    }
    if (id==='falls') sprite.setScale(size/sprite.height);
    return sprite;
  }

  offer(pos,radius,label,action,priority=10) {
    const distance=this.dist(pos);
    if (distance>radius || this.action && (priority<this.action.priority ||
        priority===this.action.priority && distance>=this.action.distance)) return;
    this.action={pos,radius,label,action,priority,distance};
  }

  interact() {
    const a=this.action;
    if (!a || this.dist(a.pos)>a.radius || this.s.regionWorld.teleporting) return false;
    this.action=null;
    a.action();
    return true;
  }

  enemy(kind,x,y,level) {
    const s=this.s, pos=this.land(x,y);
    const enemy=new s.enemyDirector.EnemyClass(s,pos.x,pos.y,ENEMY_TYPES[kind]?kind:'wolf',{level});
    enemy.isQuestEnemy=true;
    enemy.ignoresSafeZone=true;
    enemy.perception=460;
    s.enemies.push(enemy);
    s.hudCamera.ignore(enemy);
    return enemy;
  }

  sync() {
    const state=this.s.campaign.state;
    if (this.lastMission===state.tracked && this.frame%15!==0) return;
    this.lastMission=state.tracked;
    this.trials.sync(MISSIONS_BY_ID[state.tracked]);
    this.dark=this.trials.route?.number===1;
    const camp=this.s.camp;
    if (this.dark!==this.wasDark) {
      this.wasDark=this.dark;
      if (this.dark) {
        camp.fire.setVisible(false);
        camp.embers.setVisible(false);
        for (const glow of camp.lightGlows.slice(0,3)) glow.setVisible(false);
        camp.fire.anims.pause();
        for(const lamp of camp.lampVisuals) lamp.setTint(0x55505c);
      } else {
        camp.fire.setVisible(true);
        camp.embers.setVisible(true);
        for (const glow of camp.lightGlows.slice(0,3)) glow.setVisible(true);
        camp.fire.anims.resume();
        for(const lamp of camp.lampVisuals) lamp.clearTint();
      }
    }
  }

  tick(delta) {
    this.t+=delta/1000;
    this.frame++;
    this.action=null;
    this.sync();
    if (this.dark) this.draw('logs','embers',this.s.camp.x,this.s.camp.y+21,20);
    this.trials.tick(delta);
    const found=this.discovery;
    if (found && found.until>this.t) {
      this.draw('evidence',found.number===4?'flask':'briar',found.x+22,found.y,24);
      this.draw('witness',found.number===4?'vigia':'pipo',found.x+45,found.y+19,48);
    }
    this.secrets.tick();
    this.boss.tick(delta);
    this.boss.heat(delta);
    this.village.tick(delta);
    this.trails.tick(delta);
    const s=this.s;
    if (s.boss && !s.boss.dead && !s.boss.locked && this.dist(s.boss)<220) {
      if (s.boss.brittleUntil>s.time.now) this.draw('broken','shard',s.boss.x,s.boss.y-82,28);
      else this.offer(s.boss,190,'Resfriar',()=>this.invoke('ice'),65);
    }
    for (const [key,sprite] of this.sprites) {
      if (sprite.valeFrame===this.frame) continue;
      if (sprite.visible) sprite.setVisible(false);
      if (this.frame-sprite.valeFrame>100) { sprite.destroy(); this.sprites.delete(key); }
    }
  }

  // O botão contextual e o poder equipado têm exatamente o mesmo custo e recarga.
  invoke(kind) {
    const s=this.s, id=ELEMENTS[kind][1], skill=ACTIVE_SKILLS_BY_ID[id];
    const state=s.activeSkills.state;
    const check=state.canCast(id,{stamina:s.player.stamina,level:s.progression.level,now:s.time.now});
    if (!check.ok) return s.ui.showMessage(ELEMENTS[kind][0]+' • '+check.reason);
    if (!this.cast(id)) return;
    state.cast(id,s.time.now);
    s.player.stamina=Math.max(0,s.player.stamina-skill.stamina);
  }

  cast(id) {
    const kind=actionFor[id], s=this.s, r=this.trials.route;
    let pos, perform;
    if (kind==='ice' && s.boss && !s.boss.dead && !s.boss.locked && this.dist(s.boss)<220) {
      pos=s.boss;
      perform=()=>{
        s.boss.brittleUntil=s.time.now+6000;
        s.ui.showMessage('Armadura quebrada! +55% de dano por 6 s.');
      };
    } else if (this.secrets.near?.kind===kind && this.dist(this.secrets.near)<100) {
      pos=this.secrets.near;
      perform=()=>this.secrets.unlock(kind);
    } else if (kind && r && r.kind===kind && this.dist(this.trials.goal)<(r.number===1?178:120)) {
      pos=this.trials.goal;
      perform=()=>this.trials.end();
    } else return false;
    s.effects.spawnElementalBurst(pos.x,pos.y-24,kind==='ice'?'frost':kind==='fire'?'fire':'lightning',{strong:true});
    s.audio.playSpecial?.();
    if (r?.number===1) for (const light of s.camp.lampVisuals) s.effects.spawnElementalBurst(light.x,light.y-70,'lightning',{strong:true});
    perform();
    return true;
  }

  kill(e) {
    if (e.valeGuardian) this.secrets.prize();
    if (e.isQuestBoss || e.isRegionBoss || e.isBoss) {
      const key=e.isBoss?'golem':e.questTag||e.kind;
      this.flags['trophy_'+key]=true;
    }
  }

  legendHit(target,charged,counter) {
    if (charged && this.flags.blade===1 && this.flags.chart>=2) target.applyBurn?.(Math.max(2,Math.round(this.s.player.attack*0.14)),2000);
    if (counter && this.flags.blade===2 && this.flags.moon) {
      this.s.player.heal(8);
      return true;
    }
    return false;
  }

  target(m) {
    const dst=this.secrets.track() || this.trials.target(m);
    if (!dst) return null;
    const player=this.s.player;
    const distance=this.dist(dst), angle=Math.atan2(dst.y-player.y,dst.x-player.x);
    return {...dst,steps:Math.round(distance/10), distance, direction:['L','SE','S','SO','O','NO','N','NE'][(Math.round(angle*4/Math.PI)+8)%8]};
  }

  nextTitle(m) {
    return !this.flags['classic'+m.number] && ROUTES[m.number]?.title || m.title;
  }

  offerText(m) {
    if (m.number===30 && this.flags.bread) return this.flags.bread==='patrol'?'A patrulha tomou posição. Os arqueiros vão ferir os seis saqueadores. Cubra o portão!':'Mel traz a fornada dos irmãos para socorrer os feridos. Derrote os seis saqueadores!';
    if (m.number===74 && this.flags.betray) return this.flags.betray==='truth' ? 'Lia testemunhará por você diante do Norte. Leve a carta e peça uma aliança.' : 'Bram cruzou as montanhas em segredo. Encontre os chefes do Norte e peça uma aliança.';
    if (m.number===11) return 'Mel prometeu pão às famílias. Melhore a Fazenda para o nível 2 e prepare a terra antes que os saqueadores cheguem.';
    if (m.number===12) return 'Plante cinco sementes de trigo. Se ouvir asas no celeiro, fique de olho nos sacos de grãos.';
    if (m.number===10 && this.flags.pup==='free') return 'O filhote correu para o covil. Enfrente o Lobo Cinzento. Quando ele uivar, aproxime-se e use LIBERTAR para soltar o ferro que o fere.';
    const r=ROUTES[m.number];
    return r && !this.flags['classic'+m.number] ? r.title+' — '+r.hint+' Você também pode seguir o pedido original no Diário.' : m.title+' — '+m.description+(m.intro ? ' '+m.intro : '');
  }

  reward(m) {
    const f=this.flags, r=ROUTES[m.number];
    if (m.number===155 && !f.valeRoute155) return {...m,outro:'Zeno reservou o melhor frasco da caravana. Se a sua vida cair abaixo de 45% diante do Senhor do Abismo, ele recuperará 35%.'};
    if (m.number===100) return {...m,outro:'Tobias prega a última tábua. Na madeira, um mapa de sal desenha o caminho para o brejo. Abra o mapa e siga para o brejo. O Eco de Malcor já espera na praça pelo Diário.'};
    if (m.number===10 && f.spared) return {...m,title:'A trégua da matilha',outro:'Bram baixou a lança. “Você viu a ferida antes de ver a fera.” Uma trilha ao sul do portão leva direto ao covil.'};
    if (m.number===157 && f.heroName) return {...m,outro:'“'+f.heroName+'.” Por trás do véu, o Senhor do Abismo pronuncia seu nome com a voz de Bram.'};
    if (m.number===159) return {...m,outro:f.betray==='truth'?'Bram tira o avental de Lia, limpa as mãos e abraça você. “Faltava só você.”':f.betray==='silence'?'Bram deixa o portão pela primeira vez em semanas. “Hoje ninguém vai jantar sozinho.”':'Bram separou um lugar para você junto à fogueira.'};
    if (m.number===158) return {...m,outro:'O trono desaba. Onde antes se ouviam gritos, ouve-se a voz de Bram chamando você para jantar.'};
    if (!f['valeRoute'+m.number] || !r) return m;
    let outro=r.text;
    if([36,48,57].includes(m.number))outro='A vila recebeu sua decisão. Recolha a ajuda diária na bandeira junto à fogueira.';
    if(m.number===66)outro=f.oasis==='clock'?'Cada combo adianta as recargas em meio segundo.':'Cada combo devolve quatro pontos de vigor.';
    if (r.kind==='bread') outro=f.bread==='family'?'Os irmãos agora assam pão com Mel. Encontre-a na praça para dividir a fornada.':'O vigia divide o pão com a patrulha. O portão terá reforços e uma reserva de fúria.';
    if (r.kind==='riddle') outro='A fechadura gira. A resposta era '+r.answers[r.correct].toLowerCase()+'.';
    if (r.kind==='pup') outro=f.pup==='free'?'O filhote corre para a mata. Quando o lobo uivar, aproxime-se para soltar a armadilha.':'A guarda tomou posição. A muralha recebe 25% menos dano e o vigia protege a praça.';
    if (r.kind==='betray') outro=f.betray==='truth'?'Bram perdeu o posto. Lia abriu a enfermaria para todos.':'Bram guardará seu segredo e fará a vigília no portão.';
    if (r.kind==='ending') outro=f.ending==='watch'?'A primeira vigília começa. A luz do fragmento agora guarda o portão.':'Cada janela recebe uma centelha. A festa da praça nunca mais precisará esperar o terceiro dia.';
    return {...m,title:r.title,outro};
  }

  command(id) {
    const f=this.flags, m=this.s.campaign.state.currentMission;
    if (id==='story' && m && ROUTES[m.number]) {
      f['classic'+m.number]=!f['classic'+m.number];
      f.huntMoon=false;
    } else if (id==='map') f.huntMoon=!f.huntMoon;
    else if (id==='sun' && f.chart>=2) swapLegend(f,1);
    else if (id==='moon' && f.moon) swapLegend(f,2);
    else if(id==='undo' && f.lastBlade!=null){f.blade=f.lastBlade;delete f.lastBlade;}
    this.lastMission=undefined;
    this.sync();
    this.s.campaign.ui.refreshTracker();
    this.s.save();
  }

  panel() {
    const f=this.flags, m=this.s.campaign.state.currentMission, r=m && ROUTES[m.number];
    const button=(id,text,active=false)=>'<button type="button" data-vale="'+id+'" aria-pressed="'+active+'">'+text+'</button>';
    const section=(title,html)=>'<section><h3>'+title+'</h3>'+html+'</section>';
    const level=m?.objectives.find(o=>o.type==='level')?.count;
    const note=level?'<p>Nível '+level+(r?' recomendado na aventura e obrigatório no pedido original.':' obrigatório.')+'</p>':'';
    const path=r?'<p>'+r.hint+'</p><p>Ou siga o pedido original. '+m.description+'</p>'+button('story',f['classic'+m.number]?'Seguir aventura':'Seguir pedido original'):'<p>Continue a campanha pelo Diário.</p>';
    const blades=LEGENDS.map(([name,description],i)=>(i?f.moon:f.chart>=2)?button(i?'moon':'sun',(f.blade===i+1?'✓ ':'')+name+' • '+description,f.blade===i+1):'<p>'+name+' • escondida</p>').join('');
    return '<div class="realm">'+section(r?.title||'A jornada',note+path)+
      section('Mapa da Lua • '+(f.chart||0)+'/2','<p>Procure as gralhas. Junte dois pedaços e procure a cascata à noite. Seis selos protegem o andar inferior. O último poder necessário abre no nível 10.</p>'+button('map',f.huntMoon?'Voltar à campanha':'Rastrear • '+this.secrets.next.name,f.huntMoon))+
      section('Lâminas lendárias',slotNote(f)+(f.lastBlade!=null?button('undo','Desfazer troca'):'')+blades+'<small>Segure ATACAR por 0,78 s com carga ativada (12 vigor). Esquive na hora do impacto e contra-ataque em até 1,4 s.</small>')+
      section('Vozes da vila','<p>'+this.village.news()+'</p><p>'+Object.keys(f).filter(k=>k.startsWith('valeRoute')&&f[k]).length+' aventuras alternativas concluídas.</p><p>'+Object.keys(f).filter(k=>k.startsWith('trophy_')&&f[k]).length+' troféus conquistados.</p>')+'</div>';
  }
}
