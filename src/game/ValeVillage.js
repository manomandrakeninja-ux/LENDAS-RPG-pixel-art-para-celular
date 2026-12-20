import {MEETING_SPOTS} from './TownRoutines.js';
import { relics } from './Mastery.js';
import { CAMP_POINT as C } from '../data/worldRegions.js';

const spot=(dx,dy)=>({x:C.x+dx,y:C.y+dy});
const meadow=spot(441,276);
const den=spot(650,505);
const burrow=spot(-268,402);
const gate=spot(0,449);
const guest=spot(-196,82);

export class ValeVillage {
  constructor(world) {
    this.v=world;
    this.doe={...meadow};
    this.hare={...burrow};
    this.nextThink=0;
    this.pack=[];
  }

  news() {
    const f=this.v.flags;
    if(f['friend_viajante-11']>=3 && this.v.s.timeState.isNight)return 'Tomé toca a sudeste da fogueira ao anoitecer. Venha acompanhar o refrão.';
    if(f['friend_viajante-10']>=3 && !this.v.s.timeState.isNight)return 'Mel abriu o forno a sudoeste da praça. Passe lá para buscar seu pão diário.';
    if (f.ending==='village') return 'Toda noite agora é noite de festa. Há um prato a mais na mesa para você.';
    if (f.ending==='watch') return 'Na troca da guarda, as crianças já sabem acender a primeira centelha.';
    if (f.betray==='truth') return 'Lia guarda a carta na enfermaria. Bram deixou a lança no portão.';
    if (f.betray==='silence') return 'Bram dorme de botas desde que a carta sumiu.';
    if (f.spared) return 'A alcateia conduziu dois viajantes até o portão. O atalho para o covil está aberto.';
    if (f.pup==='free') return 'Lia ouviu dois uivos. Um grave, outro bem pequeno. A armadilha tem a marca da guarda.';
    if (f.pup==='gate') return 'Bram reforçou a muralha. Ainda há pegadas pequenas junto da carroça.';
    return 'Há uma gralha pousada a leste da vila. Dizem que só desce onde há tesouro.';
  }

  move(actor,dst,amount) {
    const n=Math.hypot(dst.x-actor.x,dst.y-actor.y);
    if (!n) return;
    const k=Math.min(1,amount/n);
    const x=actor.x+(dst.x-actor.x)*k, y=actor.y+(dst.y-actor.y)*k;
    if (this.v.s.regionWorld.walkable(x,y)) {actor.x=x;actor.y=y;}
  }

  wildlife(dt) {
    const v=this.v, s=v.s, t=v.t;
    if (v.dist(meadow)<820) {
      if (t>this.nextThink) {
        this.nextThink=t+0.32;
        this.threat=v.dist(this.doe)<148?s.player:null;
        for (const e of s.enemies) if (e.kind==='wolf' && e.active && !e.dead && Math.hypot(e.x-this.doe.x,e.y-this.doe.y)<185) {
          this.threat=e;
          break;
        }
      }
      let goal=spot(445+Math.sin(t*0.72)*68,276+Math.cos(t*0.4)*56);
      if (this.threat?.active && !this.threat.dead && Math.hypot(this.doe.x-meadow.x,this.doe.y-meadow.y)<312) {
        goal={x:2*this.doe.x-this.threat.x,y:2*this.doe.y-this.threat.y};
      }
      this.move(this.doe,goal,dt*(this.threat?0.185:0.031));
      const deer=v.draw('deer','doe',this.doe.x,this.doe.y-Math.abs(Math.sin(t*(this.threat?11:3)))*(this.threat?7:2),47);
      deer?.setFlipX(goal.x<this.doe.x);
      const lift=Math.max(0,1-v.dist(meadow)/260);
      for (let i=0;i<2;i++) v.draw('flock'+i,'magpie',meadow.x+lift*154+i*40,meadow.y-45-lift*95+Math.sin(t*4+i)*9,23);
    }
    if (v.flags.valeRoute4 && !v.flags.spared && s.timeState.isNight && v.dist(meadow)<570 &&
        v.dist(C)>390 && this.packDay!==s.timeState.dayCount) {
      this.packDay=s.timeState.dayCount;
      this.pack=[-1,1].map(side=>{
        const wolf=v.enemy('wolf',meadow.x+240,meadow.y+side*102,2);
        wolf.prey=this.doe;
        wolf.flank=side;
        return wolf;
      });
    }
    if (v.dist(burrow)<800) {
      const scared=v.dist(this.hare)<145;
      this.move(this.hare,scared?burrow:spot(-170+Math.sin(t)*22,379+Math.cos(t)*22),dt*(scared?0.20:0.035));
      v.draw('hole','briar',burrow.x,burrow.y,28);
      if (Math.hypot(this.hare.x-burrow.x,this.hare.y-burrow.y)>13) {
        v.draw('hare','hare',this.hare.x,this.hare.y-Math.max(0,Math.sin(t*9))*6,24)?.setFlipX(scared);
      }
    }
    if (s.timeState.isNight && v.flags.chart>=2 && v.dist(den)<500) {
      v.draw('rare','doe',den.x+60,den.y,53)?.setTint(0xabedff);
      v.draw('rarehalo','crown',den.x+74,den.y-56,15);
      v.offer(den,112,'Observar',()=>{
        if (v.flags.deerDay===s.timeState.dayCount) return s.ui.showMessage('A corça da lua reconheceu você.');
        v.flags.deerDay=s.timeState.dayCount;
        s.player.stamina=100;
        s.economy.addCoins(18);
        s.ui.showMessage('Corça da lua • vigor cheio e 18 moedas.');
        s.save();
      });
    }
  }

  tick(dt) {
    const v=this.v, s=v.s, f=v.flags, t=v.t;
    if (f.zenoFlask && s.regionWorld.underground?.cave==='abismo-brasa') {
      v.draw('flask','flask',s.player.x+17,s.player.y-11+Math.sin(t*4)*3,19);
    }
    if (f.blade) {
      const p=s.player, relic=relics[f.blade-3], look=relic?.[4] ?? (f.blade===1?'blade':'shard');
      const blade=v.draw('legend',look,p.x-14,p.y-8+Math.sin(t*4)*2,29);
      if (relic && blade) {
        blade.setTint(relic[5]);
        blade.setRotation(.18*Math.sin(t*3));
      }
      blade?.setDepth(Math.round(p.y)+20);
    }
    if (this.pack.length && (!s.timeState.isNight || s.regionWorld.underground || f.spared || v.dist(meadow)>820)) {
      for (const wolf of this.pack) if (wolf.active && !wolf.dead) s.enemyDirector.remove(wolf);
      this.pack=[];
    }
    if (s.regionWorld.underground || v.dist(C)>1660) return;
    this.wildlife(dt);
    if(v.dist(C)<650){
      const day=s.timeState.dayCount;
      v.draw('herbalist','botica',C.x+166,C.y-105,49);
      if(f.spring || f.trade || f.refuge){
        const aid=spot(-49,112);
        v.draw('aid','pennant',aid.x,aid.y,42);
        if(f.aidDay!==day)v.offer(aid,50,'Recolher ajuda',()=>{
          if(f.aidDay===day)return;
          const items={};
          if(f.spring==='garden')items.herbs=3;
          if(f.trade==='iron')items.iron=2;
          if(f.refuge==='food')items.food=2;
          if(!s.inventory.canAddBundle(items))return s.ui.showMessage('Abra espaço na mochila.');
          s.inventory.addBundle(items);
          if(f.spring==='guard')s.player.addShoutCharge(15);
          if(f.trade==='silver')s.economy.addCoins(18);
          if(f.refuge==='heal')s.player.heal(30);
          f.aidDay=day;
          s.ui.showMessage('A vila retribuiu sua ajuda. Volte amanhã!');
          s.save();
        },9);
      }
      if(f['friend_viajante-10']>=3){
        const oven=spot(-191,85);
        v.draw('oven','oven',oven.x,oven.y,54);
        if(f.ovenDay!==day)v.offer(oven,55,'Pão da Mel',()=>{
          if(f.ovenDay===day || !s.inventory.canAddBundle({food:1}))return s.ui.showMessage('Sem espaço para o pão.');
          s.inventory.add('food',1);f.ovenDay=day;s.ui.showMessage('Mel • Pão quentinho! +1 comida');s.save();
        },9);
      }
      const stage=MEETING_SPOTS['viajante-11'];
      if(f['friend_viajante-11']>=3 && s.timeState.isNight &&
         s.regionWorld.travelers?.some(tr=>tr.id==='viajante-11' && tr.activity===stage.activity)){
        for(let i=0;i<3;i++)v.draw('audience'+i,['nina','rui','pipo'][i],stage.x+34*(i-1),stage.y+42+Math.sin(t*6+i)*5,40);
        v.offer(stage,50,'Tocar com Tomé',()=>{
          this.song=t;this.note=-1;
          s.ui.showMessage('Tomé • E agora, todos juntos!');
        },8);
        const beat=Math.floor((t-this.song)*4);
        if(beat>=0 && beat<8 && beat!==this.note){
          this.note=beat;s.audio.playTone([330,392,494,587,494,392,440,330][beat],.28);
        }
      }
    }
    if (f.bread && s.campaign.state.tracked==='m030' && t>=(this.aidAt||0)) {
      this.aidAt=t+1;
      const foes=s.enemies.filter(e=>e.active && !e.dead && e.questTag==='saqueador');
      if (f.bread==='patrol') {
        for(const e of foes) if(!e.supportHit) {
          e.supportHit=true;
          e.health=Math.max(1,e.health-Math.round(e.maxHealth*.2));
          s.effects.spawnDamage(e.x,e.y-24,'PATRULHA','#ffd685');
        }
      } else if(foes.length && s.player.health>0 && s.player.health<s.player.maxHealth*.6 && !f.bakersAid) {
        f.bakersAid=true;
        s.player.heal(Math.round(s.player.maxHealth*.35));
        s.ui.showMessage('A fornada dos irmãos recuperou 35% da sua vida.');
        s.save();
      }
    }
    if (f.pup==='free' && !f.spared && !f.trophy_loboCinzento) {
      const at=spot(250,390);
      const k=Math.min(1,(t-(this.freedAt??=t))/4);
      v.draw('loose','wolfpup',at.x+(den.x-at.x)*k,at.y+(den.y-at.y)*k+Math.sin(12*t)*2,32);
    }
    if(f.spared) {
      v.draw('wolfFamily','wolfpup',den.x+52,den.y-21,51);
      v.draw('wolfYoung','wolfpup',den.x+74+Math.sin(t*2)*18,den.y+Math.sin(t*6)*3,26);
    }
    const day=s.timeState.dayCount;
    if (f.spared) {
      const dest=v.dist(gate)<v.dist(den)?den:gate;
      const src=dest===den?gate:den;
      v.draw('shortcut','wolfpup',src.x,src.y,32);
      v.offer(src,68,'Atalho',()=>{
        const pos=v.land(dest.x,dest.y+25);
        s.regionWorld.teleport(pos.x,pos.y);
      },35);
    }
    if (v.dist(C)>950) return;
    if (f.pup==='gate' || f.bread==='patrol' || f.betray==='silence' || f.ending==='watch') {
      v.draw('watcher','capitao',gate.x-37,gate.y,58);
      v.draw('brace','bars',gate.x-80,gate.y,45);
      v.draw('brace2','bars',gate.x+80,gate.y,45);
      v.offer(gate,83,'Vigia',()=>{
        s.player.stamina=100;
        if (f.bread==='patrol' && f.watchDay!==day && s.player.shoutCharge<100) {
          f.watchDay=day;
          s.player.addShoutCharge(25);
          s.save();
          return s.ui.showMessage('Pão da patrulha • vigor restaurado e até +25 de fúria.');
        }
        s.ui.showMessage('Vigia • vigor restaurado para a patrulha.');
      });
    }
    if (f.betray==='truth') {
      v.draw('medic','curandeira',C.x+53,C.y+171,56);
      v.offer(spot(53,171),48,'Curar',()=>{
        if (f.clinic===day) return s.ui.showMessage('Lia está cuidando de outros feridos.');
        f.clinic=day;
        s.player.heal(s.player.maxHealth);
        s.save();
      });
    }
    if (f.bread==='family' && !s.timeState.isNight) {
      v.draw('bakers','pipo',C.x-123+Math.sin(t*.7)*42,C.y+87+Math.sin(t*5)*2,40);
    }
    if (f.ending==='watch') {
      v.draw('patrol','vigia',gate.x+Math.sin(t*.48)*134,gate.y+32,54);
      v.draw('beacon','sigil',gate.x+77,gate.y-36+Math.sin(t*3)*3,27);
    }
    const fest=f.ending==='village' || (day%3===0 && s.timeState.isNight);
    if (fest) {
      for (let i=0;i<7;i++) {
        const a=t*0.65+i*2*Math.PI/7;
        v.draw('dance'+i,['nina','pipo','rosa','tiao','marta','rui','joaquim'][i],C.x+116*Math.cos(a),C.y+74+65*Math.sin(a)+Math.sin(t*8+i)*4,46);
      }
      v.offer(spot(0,83),80,'Festa',()=>{
        if (f.festival===day) return s.ui.showMessage('A música vai durar até o amanhecer.');
        f.festival=day;
        s.player.heal(50);
        s.economy.addCoins(30);
        s.ui.showMessage('Ceia na praça • +50 PV e 30 moedas.');
        s.save();
      });
    } else if (!s.timeState.isNight) {
      for (let i=0;i<2;i++) {
        const home=spot(-158+i*48,-95);
        const kid=this['kid'+i]??={...home};
        const dst=s.isRaining?home:spot(-120+74*Math.cos(t*1.2+i*1.7),130+48*Math.sin(t*1.2+i*1.7));
        this.move(kid,dst,dt*0.1);
        v.draw('kid'+i,i?'nina':'pipo',kid.x,kid.y-(s.isRaining?0:Math.abs(Math.sin(t*6+i))*3),33)?.setFlipX(dst.x<kid.x);
      }
    }
    if (day%2===1 && !s.timeState.isNight) {
      v.draw('peddler','contrabandista',guest.x,guest.y,52);
      v.offer(guest,59,'Negociar',()=>s.campaign.openShop('mercador'));
    }
    const rank=this.nextTrophies>t?this.lastRank:s.campaign.state.currentChapter;
    if (rank>1) {
      v.draw('builder','construtor',C.x+223,C.y+192+Math.sin(t*5)*2,55);
      for(let i=0;i<Math.min(4,rank-1);i++) v.draw('work'+i,rank<5?'bars':'pennant',C.x+165+i*32,C.y+160,rank<5?32:50);
    }
    if (this.lastRank!==rank || this.nextTrophies==null || this.nextTrophies<t) {
      this.lastRank=rank;
      this.nextTrophies=t+1;
      this.trophies=Object.keys(f).filter(k=>k.startsWith('trophy_') && f[k]).slice(-6);
    }
    this.trophies.forEach((key,i)=>v.draw('prize'+i,key==='trophy_loboCinzento'?'wolfpup':key==='trophy_golem'?'sigil':i%2?'crown':'blade',C.x-75+i*30,C.y-78,25));
  }
}
