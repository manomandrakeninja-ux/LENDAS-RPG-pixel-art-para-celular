import { CAVES_BY_ID, DUNGEONS, REGION_CENTERS, REGION_INFO, OVERWORLD } from '../data/worldRegions.js';
import { ENEMY_TYPES } from '../data/enemies.js';

const areas={yeti:'gelo',ghost:'brejo',djinn:'areia',sandGolem:'areia',phoenix:'brasa',demon:'brasa'};
const craft={farm:'Fazenda',forge:'Forja',market:'Mercado',wall:'Muralha',tower:'Torre'};
export const onSurface=point=>point.y<OVERWORLD.height;
export function surfaceStep(world) {
  const {room,floor}=world.underground;
  return {...world.roomPoint(room,room.plan.entry),name:floor?'Voltar • andar '+floor:'Voltar à superfície'};
}

export function guideObjective(scene,objective) {
  const {type,target}=objective, world=scene.regionWorld, here=world.underground;
  const key=type==='building'?target:type==='plant'||type==='animal'?'farm':type==='owns'?'forge':null;
  if(key && craft[key]) {
    const spot=scene.camp.buildings?.[key]?.sprite??scene.camp;
    return {name:craft[key],x:spot.x,y:spot.y};
  }
  const kind=target==='titanCore'?'frostGiant':target;
  const cave=type==='delve'?CAVES_BY_ID[target]:DUNGEONS.find(d=>d.boss===kind);
  if(!cave && !areas[kind]) return;
  const name=ENEMY_TYPES[kind]?.name||kind;
  if(type!=='delve') {
    let best,range=Infinity;
    for(const e of scene.enemies){
      if(!e.active || e.dead || e.kind!==kind || e.isArenaBoss || (kind==='abyssLord' && here?.cave!=='abismo-brasa')) continue;
      const d=Math.hypot(e.x-scene.player.x,e.y-scene.player.y);
      if(d<range && d<850){best=e;range=d;}
    }
    if(best) return {name,x:best.x,y:best.y};
  }
  if(!cave) return {...REGION_CENTERS[areas[kind]],name:name+' • '+REGION_INFO[areas[kind]].name};
  // Delve events use a zero-based index. The HUD numbers rooms from 1.
  const floor=type==='delve'?(objective.floor??0)+1:cave.floors;
  if(here?.cave!==cave.id) return {...cave.entrance,name:cave.name+' • andar '+floor};
  const down=here.floor+1<floor;
  const point=world.roomPoint(here.room,here.room.plan.exit);
  return {...point,name:down?'Avançar • andar '+(here.floor+2):cave.name+' • '+(type==='delve'?'Explorar':name)};
}
