import { ROUTES, ELEMENTS } from '../data/valeRoutes.js';
import { CAVES_BY_ID, caveRoom } from '../data/worldRegions.js';

const quarry={
  25:['saqueador','ladrão'],112:['wolfpup','batedor'],124:['beetle','escaravelho'],133:['wolfpup','cão']
};

const skins = { spring:'river', trade:'contrabandista', refuge:'curandeira', oasis:'sigil', bread:'nina', pup:'wolfpup', protect:'pennant', chase:'magpie', escort:'curandeira',
  rescue:'nina', sneak:'veil', riddle:'chest', fire:'briar', ice:'shard', wind:'bars',
  shadow:'veil', nature:'briar', ending:'crown', betray:'warDesk', spark:'sigil' };

export class ValeTrials {
  constructor(world) { this.v = world; }

  sync(m) {
    const v = this.v, s = v.s, state = s.campaign.state;
    const r = m && state.stateOf(m.id)==='active' && (!state.isComplete(m,s.campaign.ctx) || (m.number===160 && !v.flags.valeRoute160))
      && !v.flags['classic'+m.number] && ROUTES[m.number];
    if (r === this.route) return;
    this.cancel();
    this.route = r;
    this.goal = null;
    if (!r) return;
    const room = r.floor != null && caveRoom('abismo-brasa',r.floor);
    const plan = room && s.regionWorld.rooms.get('abismo-brasa:'+r.floor);
    const pos = plan ? s.regionWorld.roomPoint(plan,plan.plan.chambers[m.number%4]) : r;
    this.start = v.land(pos.x,pos.y);
    this.m = m;
    this.goal = {...this.start,name:r.title};
    this.first = r.number===1;
    this.warned=false;
  }

  target(m) {
    this.sync(m);
    if (!this.goal) return null;
    const floor = this.route.floor;
    if (floor != null && this.v.s.regionWorld.underground?.cave !== 'abismo-brasa') {
      return {...CAVES_BY_ID['abismo-brasa'].entrance,name:'Abismo de Brasa'};
    }
    if (floor!=null) {
      const cave=this.v.s.regionWorld.underground;
      if (cave && cave.floor!==floor) {
        const down=cave.floor<floor;
        const point=this.v.s.regionWorld.roomPoint(cave.room,down?cave.room.plan.exit:cave.room.plan.entry);
        return {...point,name:down?'Descer':'Subir'};
      }
    }
    return this.running && this.warned && this.ally ? {...this.ally,name:'Morador'} : this.goal;
  }

  cancel() {
    for (const e of this.guards ?? []) if (e?.active && !e.dead) this.v.s.enemyDirector.remove(e);
    this.guards = [];
    this.running = false;
    if (this.start && this.goal) Object.assign(this.goal,this.start);
  }

  end(choice) {
    const v = this.v, s = v.s, r = this.route;
    if (!r || s.campaign.state.stateOf(this.m.id)!=='active') return;
    if (choice) v.flags[r.kind] = choice;
    v.flags['valeRoute'+r.number] = true;
    if (r.number===4 || r.number===13) v.discovery={...this.goal,number:r.number,until:v.t+9};
    if (r.number===7) s.campaign.state.recruit('curandeira');
    if (r.number===44) {
      const saved=s.campaign.state.entry(this.m.id).progress[0]||0;
      s.campaign.state.residents+=Math.max(0,3-saved);
    }
    if (r.number===17) s.campaign.state.residents++;
    this.cancel();
    s.audio.playCollect();
    s.campaign.turnIn(this.m.id);
    v.sync();
  }

  get cart() { return [3,27,155].includes(this.route?.number); }

  begin() {
    const v=this.v, s=v.s, r=this.route, q=this.goal;
    if (!r || this.running) return;
    if (r.number===90 && s.campaign.state.seals.length<5) return s.ui.showMessage('Reúna os cinco selos antes da vigília.');
    const option=(label,action,primary=false)=>({label,action,primary});
    const choose=(a,b)=>s.campaign.ui.dialogue(null,r.text,[
      option(a[0],()=>this.end(a[1]),true),option(b[0],()=>this.end(b[1])),
      option('Pensar mais',()=>{})
    ],{title:r.title});
    if(r.kind==='spring')return choose(['Irrigar a horta • +3 ervas por dia','garden'],['Abastecer a patrulha • +15 fúria por dia','guard']);
    if(r.kind==='trade')return choose(['Devolver o penhor • +2 ferros por dia','iron'],['Aceitar prata • +18 moedas por dia','silver']);
    if(r.kind==='refuge')return choose(['Montar enfermaria • cura diária de 30 PV','heal'],['Mandar mantimentos • +2 comidas por dia','food']);
    if(r.kind==='oasis')return choose(['Areia do tempo • combo reduz recargas em 0,5 s','clock'],['Vento do deserto • combo dá 4 vigor','wind']);
    if (r.kind==='bread') return choose(['Alimentar os irmãos','family'],['Abastecer a patrulha','patrol']);
    if (r.kind==='pup') return choose(['Soltar o filhote','free'],['Reforçar o portão','gate']);
    if (r.kind==='betray') return choose(['Contar à vila','truth'],['Proteger Bram','silence']);
    if (r.kind==='ending') return choose(['Partilhar a centelha','village'],['Guardar a fronteira','watch']);
    if (r.kind==='riddle') return s.campaign.ui.dialogue(null,r.text,r.answers.map((label,i)=>
      option(label,()=>i===r.correct ? this.end() : s.ui.showMessage('A trava não cedeu. Leia a pista e tente outra vez.'))),{title:r.title});
    if (ELEMENTS[r.kind]) return v.invoke(r.kind);
    this.running = true;
    this.warned = false;
    this.ally = null;
    this.elapsed = 0;
    this.step = 0;
    this.lessonPhase=null;
    const a = this.start;
    if (r.kind==='protect') {
      const species = r.number===3?'wolf':r.number>=140?'ashWraith':r.number>=130?'imp':r.number>=120?'scorpion':r.number>=110?'frostWolf':'wolf';
      const level = Math.max(1,Math.min(s.progression.level, r.number===3?2:150));
      for (const sign of [-1,1]) this.guards.push(v.enemy(species,a.x+sign*145,a.y-53,level));
      s.ui.showMessage(this.cart ? 'Defenda a carroça! Fique a até 30 passos.' : 'Defenda a bandeira. Fique a até 30 passos.');
    } else if (r.kind==='sneak') {
      const dx = s.player.x >= a.x ? -1 : 1;
      Object.assign(q,v.land(a.x+dx*240,a.y),{name:'Saída da ronda'});
      s.ui.showMessage('Passe pelo vigia sem entrar no círculo de alerta.');
    } else if (r.kind==='chase') {
      this.next();
      s.ui.showMessage('Siga '+(quarry[r.number]?'o '+quarry[r.number][1]:'a gralha')+'! Você tem 25 segundos.');
    } else {
      const dst=r.kind==='escort' && v.dist(s.camp)<580?s.camp:{x:a.x-170,y:a.y+90};
      Object.assign(q,v.land(dst.x,dst.y+70),{name:'Abrigo'});
      this.ally={...a};
      s.ui.showMessage('Guie o morador até a bandeira. Se ele ficar para trás, volte.');
    }
    s.campaign.ui.refreshTracker();
  }

  // Ensaio sem dano. O quarto andar apresenta as três zonas seguras antes do trono.
  practice(a) {
    const v=this.v, s=v.s, phase=Math.floor(this.elapsed/3600)%3;
    const radii=phase===2?[55,167]:[96];
    for (const radius of radii) for(let i=0;i<12;i++) {
      const angle=i*Math.PI/6;
      v.draw('lesson'+radius+'-'+i,'shard',a.x+radius*Math.cos(angle),a.y+radius*Math.sin(angle),14);
    }
    const angle=Math.atan2(s.player.y-a.y,s.player.x-a.x), safe=[33,150,110][phase];
    v.draw('lessonSafe','sigil',a.x+safe*Math.cos(angle),a.y+safe*Math.sin(angle),24);
    if (this.lessonPhase!==phase) {
      this.lessonPhase=phase;
      s.ui.showMessage('Ensaio sem dano • '+['Entre no círculo.','Saia do círculo.','Fique entre os anéis.'][phase]);
    }
  }

  next() {
    this.lastPrint={...this.goal};
    this.printTime=this.elapsed;
    const offsets=this.route.number===13 ? [[-93,82],[-172,-49],[-258,14]] : [[126,50],[178,-104],[308,-27]];
    const [dx,dy]=offsets[this.step++];
    Object.assign(this.goal,this.v.land(this.start.x+dx,this.start.y+dy),{name:quarry[this.route.number]?.[1]||'Gralha'});
  }

  tick(dt) {
    const v=this.v, s=v.s, r=this.route, q=this.goal, a=this.start;
    if (!r || !q) return;
    const p=s.player;
    if (this.running && (v.dist(a)>720 || p.health<=0)) { this.cancel(); return; }
    if (v.dist(q)>900) return;
    if (this.running && this.ally && this.warned) v.draw('call','shard',this.ally.x,this.ally.y-63,18);
    if (!this.running) {
      if (r.kind==='pup') {
        v.draw('trap','bars',q.x-14,q.y+8,19);
        v.draw('cartwheel','plank',q.x+22,q.y-12,12);
        for(let i=1;i<9;i++) v.draw('trail'+i,'print',s.camp.x+(a.x-s.camp.x)*i/9+Math.sin(i*4)*8,s.camp.y+80+(a.y-s.camp.y-80)*i/9,10);
      }
      if (!this.first) v.draw('route',this.cart?'cart':skins[r.kind],q.x,q.y,this.cart?64:r.kind==='pup'?36:46);
      if (r.number===7) {
        const beat=Math.floor(v.t/2);
        if (this.bell!==beat) {
          this.bell=beat;
          s.audio.playTone?.(660,.4,'sine',Math.max(.01,.09-v.dist(q)/8000));
        }
        v.draw('echo','sigil',q.x,q.y-67,18+Math.sin(v.t*Math.PI)*6);
      }
      v.draw('signal','shard',q.x,q.y-56-Math.sin(v.t*4)*4,19);
      const element = ELEMENTS[r.kind];
      v.offer(q,this.first?168:78,this.first?'Acender':this.cart?'Defender':element?.[0] ?? (r.kind==='pup'?'Ajudar':'Investigar'),()=>this.begin(),55);
      return;
    }
    this.elapsed+=dt;
    const fail = msg => {this.cancel(); s.ui.showMessage(msg+' Volte à marca para tentar de novo.');};
    if (r.kind==='protect') {
      v.draw('defend',this.cart?'cart':'pennant',a.x,a.y,64);
      if (r.number===156) this.practice(a);
      if (v.dist(a)>300) return fail('Você deixou o posto.');
      if (this.guards.every(e=>e.dead || !e.active)) this.end();
      return;
    }
    if (r.kind==='chase') {
      if (this.elapsed>25000) return fail('O rastro sumiu.');
      const icon=quarry[r.number]?.[0]||'magpie';
      if(r.number===112) {
        const from=this.lastPrint||a;
        for(let i=0;i<5;i++) {
          const k=(i+1)/6;
          if(this.elapsed-this.printTime<6500+i*400) v.draw('snow'+i,'print',from.x+(q.x-from.x)*k,from.y+(q.y-from.y)*k,11);
        }
      }
      v.draw('quarry',icon,q.x,q.y-(icon==='magpie'?24:0)-Math.sin(v.t*7)*4,icon==='saqueador'?52:30);
      if (v.dist(q)<52) this.step>=3?this.end():this.next();
      return;
    }
    v.draw('exit','pennant',q.x,q.y,52);
    if (r.kind==='sneak') {
      const guard = {x:(q.x+a.x)/2,y:(q.y+a.y)/2+Math.sin(this.elapsed/740)*94};
      v.draw('guard','saqueador',guard.x,guard.y,61);
      for (let i=0;i<8;i++) v.draw('watch'+i,'warning',guard.x+66*Math.cos(i*Math.PI/4),guard.y+66*Math.sin(i*Math.PI/4),11);
      if (v.dist(guard)<66) return fail('O vigia viu você.');
      if (v.dist(q)<52) this.end();
    } else {
      const d=v.dist(this.ally);
      q.name = d>=225 ? 'Volte ao morador' : 'Abrigo';
      if (d<225 && d>29) {
        const speed=Math.min(1,dt*0.14/d);
        this.ally.x+=(p.x-this.ally.x)*speed;
        this.ally.y+=(p.y-this.ally.y)*speed;
      }
      if (r.number===102) {
        const mud={x:(a.x+q.x)/2,y:(a.y+q.y)/2};
        v.draw('bog','briar',mud.x,mud.y,45);
        if (v.dist(mud)<46) {
          if (!this.inMud) s.ui.showMessage('O lodo prende os pés. Contorne a moita com a barqueira.');
          this.inMud=true;
          p.stamina=Math.max(0,p.stamina-dt*.022);
        } else this.inMud=false;
      }
      v.draw('survivor',r.number===7?'curandeira':skins[r.kind],this.ally.x,this.ally.y,53);
      if (d>=225 && !this.warned) s.ui.showMessage('Volte até o morador para continuar.');
      this.warned=d>=225;
      if (v.dist(q)<53 && d<85) this.end();
    }
  }
}
