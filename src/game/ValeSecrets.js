import { SECRET_FALLS, CAMP_POINT as C } from '../data/worldRegions.js';
import { ELEMENTS } from '../data/valeRoutes.js';

const gates = ['spark','fire','ice','wind','nature','shadow'];
const skins = ['sigil','briar','shard','bars','briar','veil'];
const map = [
  {x:C.x+632,y:C.y+162,name:'Pena na estrada'},
  {x:C.x-123,y:C.y+643,name:'A pedra que canta'},
  {...SECRET_FALLS.entrance,name:'Véu da Lua'}
];
export const LEGENDS = [
  ['Sol da Mata','A carga incendeia o alvo por dois segundos.'],
  ['Lua Partida','Contra-ataques restauram 8 PV e recebem 25% de dano extra.']
];

export class ValeSecrets {
  constructor(v) {
    this.v=v;
    this.walls=new Map();
    this.points=map.map(p=>({...p,...v.land(p.x,p.y)}));
  }

  get next() { return this.points[Math.min(2,this.v.flags.chart || 0)]; }

  track() {
    const v=this.v, cave=v.s.regionWorld.underground;
    if (cave?.cave===SECRET_FALLS.id) {
      if (cave.floor===0) {
        const i=gates.findIndex(k=>!v.flags['gate'+k]);
        if (i>=0) return {...this.gate(cave.room,i),name:ELEMENTS[gates[i]][0]};
      }
      return {...v.s.regionWorld.roomPoint(cave.room,cave.room.plan.exit),name:cave.floor?'Névoa':'Descer'};
    }
    return !cave && v.flags.huntMoon ? this.next : null;
  }

  gate(room,i) { return {x:room.x+(5.5+i*4)*48,y:room.y+10.5*48}; }

  unlock(kind) {
    const v=this.v;
    v.flags['gate'+kind]=true;
    v.s.obstacles.remove([this.walls.get(kind)]);
    this.walls.delete(kind);
    this.near=null;
    v.s.ui.showMessage(['A corrente moveu as grades.','Os espinhos viraram cinza.','A água congelou.','O vento levou as pedras.','As raízes formaram uma ponte.','O véu se abriu.'][gates.indexOf(kind)]);
    v.s.save();
  }

  tick() {
    const v=this.v, s=v.s, f=v.flags, cave=s.regionWorld.underground;
    this.near=null;
    if (cave?.cave===SECRET_FALLS.id && cave.floor===0) {
      for (let i=0;i<gates.length;i++) {
        const kind=gates[i], point=this.gate(cave.room,i);
        const open=f['gate'+kind];
        if (i===2 || i===4) for (let j=-1;j<=1;j++) {
          const bridge = v.draw('water'+i+j, open ? (i===2?'ice':'plank') : 'river',point.x,point.y+24+j*48,48);
          if (bridge) {
            bridge.setDisplaySize(49,49).setDepth(-55);
            bridge.setAlpha(open ? 1 : 0.67+0.25*Math.sin(v.t*5+j));
          }
        }
        if (open) continue;
        if (!this.walls.has(kind)) this.walls.set(kind,s.obstacles.add(point.x,point.y,46,155));
        for(let j=-1;j<=1;j++) v.draw('barrier'+i+j,skins[i],point.x,point.y+j*48+17,46);
        if (v.dist(point)<100 && (!this.near || v.dist(point)<v.dist(this.near))) this.near={...point,kind};
      }
      if (this.near) {
        const {kind}=this.near;
        v.offer(this.near,100,ELEMENTS[kind][0],()=>v.invoke(kind),85);
      }
      return;
    }
    if (cave) return;
    const target=this.next;
    if ((f.chart||0)<2 && v.dist(target)<790) {
      const d=Math.max(0,1-v.dist(target)/170);
      v.draw('guide','magpie',target.x+33+d*115,target.y-35-d*80+Math.sin(v.t*5)*4,28);
      v.draw('treasure','chest',target.x,target.y,37);
      v.offer(target,66,'Investigar',()=>{
        if (target!==this.next) return;
        f.chart=(f.chart||0)+1;
        f.huntMoon=true;
        if (f.chart===2) f.blade=1;
        s.campaign.ui.dialogue(null,f.chart===1?'Há meia carta sob a pena. O outro pedaço está ao sul da praça.':'As metades formam uma cachoeira. Sol da Mata agora incendeia inimigos quando você carrega o ataque. Vá ao sudoeste ao anoitecer.',[{label:'Seguir o mapa',primary:true}],{title:'Mapa da Lua'});
        s.save();
      },65);
    }
    const place=this.points[2];
    if (v.dist(place)<850) {
      v.draw('falls','falls',place.x,place.y,115+Math.sin(v.t*4)*3);
      for (let i=0;i<5;i++) v.draw('foam'+i,'shard',place.x+i*14-28,place.y-((v.t*72+17*i)%84),9);
      if (s.timeState.isNight && !f.moonOpen) v.draw('night','phoenix',place.x+42,place.y-60+Math.sin(v.t*3)*7,38);
      v.offer(place,75,'Entrar',()=>{
        if ((f.chart||0)<2) { f.huntMoon=true; s.ui.showMessage('Uma pena está presa na rocha. Procure a gralha a leste da vila.'); return; }
        if (!s.timeState.isNight && !f.moonOpen) return s.ui.showMessage('A cachoeira só revela a passagem à noite.');
        f.moonOpen=true;
        f.huntMoon=false;
        s.regionWorld.enterCave(SECRET_FALLS.id,0);
      },70);
    }
  }

  prize() {
    const v=this.v, s=v.s, f=v.flags;
    if (f.moon) return;
    f.moon=true;
    f.blade=2;
    const pets=s.companions.state;
    if (!pets.has('phoenix')) pets.owned.push('phoenix');
    else s.economy.addCoins(250);
    s.campaign.ui.toast('Lua Partida • Fênix disponível nos mascotes!','gold');
    s.save();
  }
}
