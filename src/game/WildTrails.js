// Eventos opcionais independentes do rastreador e das missões de história.
export const TRAILS={
  vale:['Filhote perdido','guide','doe','doe','Leve a cria até a mãe. Caminhe perto dela.'],
  antiga:['A toca escondida','guide','hare','briar','Guie a lebre até a moita sem deixá-la para trás.'],
  outono:['Sementes ao vento','race','briar','hare','Recolha os brotos antes que a lebre fuja.',15],
  brejo:['Passos no lodo','order','plank','river','Atravesse pelas tábuas na ordem dos clarões.'],
  esmeralda:['Maré baixa','race','shard','plank','Salve as pedras da maré.',12],
  gelo:['O rastro que derrete','race','print','wolfpup','Siga as pegadas até o filhote antes do degelo.',10],
  canion:['A caravana perdida','guide','cart','pennant','Leve a carroça até a bandeira. Não se afaste.'],
  areia:['Água sob as dunas','hold','river','briar','Fique junto à nascente por 4 s para fazê-la brotar.',4],
  cristal:['O canto das pedras','order','shard','sigil','Repita a sequência dos cristais pelo som ou pelo brilho.'],
  brasa:['Fonte de vapor','hold','embers','ice','Mantenha-se no gelo por 5 s para esfriar as brasas.',5],
  brumas:['O espelho da névoa','reverse','veil','sigil','Toque os véus na ordem INVERSA dos clarões.']
};

export function trailOrder(day,reverse) {
  const start=day%3, step=day%2?1:2;
  const pattern=[0,1,2].map(i=>(start+step*i)%3);
  return reverse?pattern.reverse():pattern;
}

export class WildTrails {
  constructor(world) { this.v=world; this.check=0; }

  locate() {
    const v=this.v, s=v.s, p=s.player, region=s.regionWorld.currentRegion();
    const data=TRAILS[region], day=s.timeState.dayCount;
    if (!data || v.flags['trail_'+region]===day || v.dist(s.camp)<560 || v.trials.running ||
        s.campaign.nearestBoss() || s.nearestEnemy(210)) return;
    // Uma clareira próxima, sem procurar caminhos pelo mapa a cada quadro.
    const a=Math.atan2(p.y-s.camp.y,p.x-s.camp.x);
    const point=(forward,side)=>v.land(p.x+forward*Math.cos(a)-side*Math.sin(a),p.y+forward*Math.sin(a)+side*Math.cos(a));
    const start=point(98,0);
    if (v.dist(start)>165 || v.dist(start)<56) return;
    const nodes=[point(135,-96),point(235,0),point(135,96)];
    const points=[start,...nodes];
    if (points.some((z,i)=>!s.regionWorld.walkable(z.x,z.y) || s.regionWorld.regionOf(z.x,z.y)!==region ||
        v.dist(z)>300 || points.slice(0,i).some(o=>Math.hypot(o.x-z.x,o.y-z.y)<80))) return;
    this.event={region,day,data,start,nodes};
  }

  start(e) {
    if(this.event!==e || e.active) return;
    const [,kind,,,hint,time]=e.data;
    Object.assign(e,{active:true,progress:0,elapsed:0,remaining:time,actor:{...e.start},
      order:trailOrder(e.day,kind==='reverse'),notes:trailOrder(e.day,false),tone:-1});
    this.v.s.ui.showMessage(hint);
  }

  finish(e) {
    const v=this.v, s=v.s, key='trail_'+e.region;
    if (e!==this.event || v.flags[key]===e.day) return;
    this.event=null;
    const first=v.flags[key]==null;
    v.flags[key]=e.day;
    const coins=18+Math.max(0,Object.keys(TRAILS).indexOf(e.region))*7;
    s.economy.addCoins(coins);
    s.player.addShoutCharge(12);
    s.effects.spawnElementalBurst(s.player.x,s.player.y-18,'holy');
    s.ui.showMessage(e.data[0]+' • +'+coins+' moedas e até +12 de fúria'+(first?' • Nova lembrança na Casa!':''));
    s.audio.playCollect();
    s.save();
  }

  tick(delta) {
    const v=this.v,s=v.s,p=s.player;
    if(s.regionWorld.underground || s.arena?.active || s.regionWorld.teleporting) {
      this.event=null;
      return;
    }
    if(!this.event && v.t>=this.check) {this.check=v.t+3;this.locate();}
    const e=this.event;
    if(!e) return;
    if(v.dist(e.start)>510 || s.timeState.dayCount!==e.day || s.regionWorld.currentRegion()!==e.region) {
      this.event=null;
      return;
    }
    const [,kind,icon,goal,,time]=e.data;
    const {nodes,start}=e, end=nodes[1], dt=Math.min(.1,delta/1000);
    if(!e.active) {
      v.draw('wild',icon,start.x,start.y,31);
      v.draw('wildBeacon','pennant',start.x,start.y-36+Math.sin(v.t*3)*3,20);
      v.offer(start,69,'Explorar',()=>this.start(e),8);
      return;
    }
    e.elapsed+=dt;
    if(kind==='guide') {
      const o=e.actor, distance=v.dist(o);
      if(distance>19 && distance<138) {
        const step=Math.min(distance-19,122*dt)/distance;
        o.x+=(p.x-o.x)*step;
        o.y+=(p.y-o.y)*step;
      }
      v.draw('wild',icon,o.x,o.y-Math.abs(Math.sin(e.elapsed*7))*4,31);
      v.draw('wildEnd',goal,end.x,end.y,49);
      if(distance>=138) v.draw('wildCall','warning',o.x,o.y-36,19);
      if(Math.hypot(o.x-end.x,o.y-end.y)<54) this.finish(e);
    } else if(kind==='hold') {
      v.draw('wild',icon,start.x,start.y,31);
      v.draw('wildEnd',goal,end.x,end.y,40);
      e.remaining=v.dist(end)<48?e.remaining-dt:time;
      if(e.remaining<=0) return this.finish(e);
    } else if(kind==='race') {
      const point=nodes[e.progress];
      v.draw('trailStep',e.progress===2?goal:icon,point.x,point.y,32);
      e.remaining-=dt;
      if(e.remaining<=0) {
        e.active=false;
        return s.ui.showMessage('O tempo acabou. Volte à bandeira para tentar de novo.');
      }
      if(v.dist(point)<49 && ++e.progress===3) return this.finish(e);
    } else {
      const beat=Math.floor(e.elapsed/.8);
      nodes.forEach((point,i)=>{
        const lit=beat<3 && e.notes[beat]===i;
        v.draw('hollow'+i,icon,point.x,point.y,32);
        if(lit) {
          v.draw('shine'+i,'sigil',point.x,point.y-38,27);
          if(e.tone!==beat) {s.audio.playTone([330,440,554][i],.47);e.tone=beat;}
        }
        if(beat>=3) v.offer(point,54,'Tocar',()=>{
          if(i!==e.order[e.progress]) {
            e.active=false;
            s.ui.showMessage('Sequência perdida. Recomece na bandeira.');
          } else if(++e.progress===3) this.finish(e);
          else s.audio.playTone([330,440,554][i],.32);
        },11);
      });
    }
    if(time && this.event===e && Math.ceil(e.remaining)!==e.last) {
      e.last=Math.ceil(e.remaining);
      s.effects.spawnDamage(p.x,p.y-44,e.last+' s','#a8ffea');
    }
  }
}
