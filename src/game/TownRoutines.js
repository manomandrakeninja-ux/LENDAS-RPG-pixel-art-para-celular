import { ROADS } from '../data/worldRegions.js';

// Os quatro primeiros índices são os IDs dos saves antigos. A escolta usa 0 e a feira usa 1.
const [cx,cy] = ROADS[0].points[0];
const circuit = points => ({loop:true,points:points.map(([x,y])=>[cx+x,cy+y])});
const west = circuit([[-158,-20],[-78,-12],[-56,46],[-106,83],[-188,56],[-158,-20]]);
const east = circuit([[92,36],[110,-12],[201,-16],[206,46],[153,55],[92,36]]);

export const JOURNEYS = [
  [0,.20,'Bento','Lenhador','wood','separando lenha','As marcas na casca indicam o caminho da ponte.'],
  [2,.50,'Cora','Feirante','coins','pesando especiarias','A feira fica a leste da praça. A canela chegou hoje!'],
  [3,.78,'Nilo','Barqueiro','food','remendando a rede','Guarde moedas para a travessia no porto.'],
  [4,.85,'Helga','Prospectora','stone','examinando pedras','Leve uma picareta quando for às cavernas.'],
  [1,.065,'Ivo','Mensageiro','stamina','selando cartas','Venho do norte. Pela estrada você anda mais rápido.'],
  [5,.38,'Lia','Erveira','herbs','colhendo ervas','Se precisar de ervas, procure entre as árvores.'],
  [6,.56,'Dário','Guia','torch','acendendo a lanterna','No brejo, fique na estrada para evitar o lodo.'],
  [8,.43,'Yara','Caravaneira','food','repartindo tâmaras','O último cais fica depois da curva nas dunas.'],
  [9,.33,'Gil','Lapidário','stone','polindo cristais','Até as pedras sem brilho têm valor na forja.'],
  [12,.54,'Ada','Batedora','fury','lendo pegadas','Vi rastros frescos na trilha dos lenheiros.'],
  [west,.35,'Mel','Padeira','food','arrumando os pães','O pão está quente. Leve um para a viagem!'],
  [east,.30,'Tomé','Músico','fury','tocando alaúde','Uma canção antes de partir? Até os lobos param para ouvir.']
].map(([route,t,name,role,gift,work,line],i)=>({
  road:typeof route === 'number' ? ROADS[route] : route,t,name,role,gift,work,line,
  id:'viajante-'+i,dir:i%2 ? -1 : 1,speed:32+(i%4)*4
}));

// Distâncias reais por trecho, calculadas uma vez. O parâmetro t continua compatível com pointOnRoad.
export function startJourney(plan) {
  const points = plan.road.points, lengths = [0];
  for (let i=1;i<points.length;i++) {
    lengths.push(lengths[i-1]+Math.hypot(points[i][0]-points[i-1][0],points[i][1]-points[i-1][1]));
  }
  const tr = {...plan,lengths,total:lengths.at(-1),stopMs:0,walkMs:4500+plan.t*7500,
    greeted:false,activity:'',turn:0};
  locate(tr);
  return tr;
}

function locate(tr) {
  const d = tr.t*tr.total;
  let i = 1;
  while (i<tr.lengths.length-1 && d>tr.lengths[i]) i++;
  const f = (d-tr.lengths[i-1])/(tr.lengths[i]-tr.lengths[i-1]);
  const a = tr.road.points[i-1], b = tr.road.points[i];
  tr.x = a[0]+(b[0]-a[0])*f;
  tr.y = a[1]+(b[1]-a[1])*f;
}

// Friends leave the road on foot and resume their circuit at the same
// waypoint. The characters at the oven and concert are the actual travelers.
export const MEETING_SPOTS={
  'viajante-10':{x:cx-188,y:cy+125,activity:'assando pão'},
  'viajante-11':{x:cx+146,y:cy+116,activity:'tocando para a vila'}
};

export function advanceJourney(tr,delta,scene) {
  const meeting=MEETING_SPOTS[tr.id];
  if(meeting && scene.campaign?.state.flags['friend_'+tr.id]>=3){
    const performing=tr.id==='viajante-11' ? scene.timeState.isNight : !scene.timeState.isNight;
    if(performing || tr.returnTo){
      tr.returnTo??={x:tr.x,y:tr.y};
      const dest=performing?meeting:tr.returnTo;
      const left=Math.hypot(dest.x-tr.x,dest.y-tr.y);
      const k=left>0?Math.min(1,delta*tr.speed/1000/left):1;
      tr.x+=(dest.x-tr.x)*k;
      tr.y+=(dest.y-tr.y)*k;
      tr.activity=k===1&&performing?meeting.activity:'a caminho';
      tr.greeted=false;
      if(k===1 && !performing)tr.returnTo=null;
      return;
    }
  }
  const quest = scene.frontier;
  const escort = tr.id==='viajante-0' && ['fight','choice','captain','escort'].includes(quest?.phase);
  const fair = tr.id==='viajante-1' && scene.life?.event==='caravan' && !scene.life.done;
  if (escort || fair) {
    tr.t = escort ? quest.t : .062;
    tr.dir = -1;
    tr.activity = fair ? 'na feira' : quest.phase==='escort' ? 'em escolta' : 'aguardando ajuda';
    tr.stopMs = 0;
    locate(tr);
    return;
  }
  const dist = Math.hypot(scene.player.x-tr.x,scene.player.y-tr.y);
  if (dist>150) tr.greeted=false;
  if (!tr.greeted && dist<65) {
    tr.greeted=true;
    tr.activity='cumprimentando';
    tr.stopMs=3800;
  }
  if (tr.stopMs>0) {
    tr.stopMs=Math.max(0,tr.stopMs-delta);
    return;
  }
  tr.activity='';
  tr.t += tr.dir * tr.speed * delta / (1000*tr.total);
  tr.walkMs-=delta;
  const end = tr.t>=1 || tr.t<=0;
  if (end) {
    tr.t=Math.max(0,Math.min(1,tr.t));
    if (tr.road.loop) tr.t=tr.dir>0 ? 0 : 1;
    else tr.dir*=-1;
  }
  locate(tr);
  if ((end && !tr.road.loop) || tr.walkMs<=0) {
    const night=scene.timeState?.isNight;
    tr.activity=end && !tr.road.loop ? 'descarregando' : night && tr.turn%2 ? 'descansando' :
      [tr.work,'consultando o mapa',tr.work,'fazendo um lanche'][tr.turn%4];
    tr.stopMs=end && !tr.road.loop ? 9500 : night ? 7200 : 4600;
    tr.walkMs=tr.road.loop ? 3100+(tr.turn%3)*800 : 6800+((tr.turn+tr.speed)%5)*1100;
    tr.turn++;
  }
}

const errands = {
  campfire:['campfire','market','farm','campfire','house'],
  forge:['forge','market','forge','wall','campfire'],
  farm:['farm','market','farm','house','campfire'],
  market:['market','forge','market','farm','house'],
  house:['house','market','farm','campfire'],
  wall:['wall','forge','wall','market']
};
const tasks = {
  campfire:'Vou cuidar do fogo.', market:'Vim conferir as entregas.', farm:'Hora de cuidar da horta.',
  forge:'Vou conferir as ferramentas.', house:'Uma pausa em casa.', wall:'Tudo limpo no portão.'
};
export function nextErrand(def,turn,time,job) {
  const route=errands[def.building];
  const meal=time.hour===12 || time.hour===18;
  const rest=time.isNight && def.building!=='wall';
  const working=job===time.dayCount && turn%3!==2;
  const post=meal ? 'campfire' : rest ? 'house' : working ?
    (def.building==='house'?'farm':def.building) : route[turn%route.length];
  return {post,line:meal?'A sopa está pronta!':rest?'Boa noite!':tasks[post],
    duration:rest ? 18000 : meal ? 9500 : 4500+turn%4*1100};
}
