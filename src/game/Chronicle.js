import { PATHS } from './realm.js';

export function memories(state) {
  const f=state.flags;
  return [
    f.spared ? 'Na mata, dois lobos respondem ao sino. Nenhum deles carrega ferro.' :
      f.pup==='free' ? 'As patas pequenas voltaram a marcar a estrada.' : f.pup==='gate' ? 'A última tábua ainda sustenta o portão.' : '',
    f.bread==='family' ? 'Os irmãos de Mel alimentam a vila.' : f.bread==='patrol' ? 'A patrulha volta para casa com pão para dividir.' : '',
    f.betray==='truth' ? 'Na enfermaria de Lia, Bram ajuda sem uniforme.' : f.betray==='silence' ? 'Bram nunca faltou a uma vigília desde a noite da carta.' : '',
    ({restore:'O núcleo restaurado pulsa sob a praça.',destroy:'As pedras do antigo núcleo agora formam uma estrada.',free:'Livre do núcleo, Aurelian vê o dia amanhecer.'})[state.choice] || ''
  ].filter(Boolean);
}

export function finale(scene) {
  const c=scene.campaign, state=c.state, f=state.flags;
  const title=f.ending==='watch'?'O primeiro clarão da fronteira':f.ending==='village'?'Uma luz em cada janela':'Uma lenda sem fim';
  const last=f.ending==='watch'?'O fogo corre pelas torres. Pela primeira vez, as crianças veem até onde vai a estrada.':
    f.ending==='village'?'O vento apaga a fogueira. Antes que você erga a mão, cem janelas a reacendem.':
    'O vale se aquieta. De cada canto de Eldoria chegam viajantes para ouvir a sua história.';
  const cards=[
    [1,'O último uivo','Bram espera na praça. “Lembra do primeiro uivo? Naquela noite, eu achei que tinha perdido tudo.” '+memories(state).slice(0,2).join(' ')],
    [16,title,memories(state).slice(2).join(' ')+' '+last],
    [10,'A crônica de '+(f.heroName||'Eldoria'),state.completedCount+'/160 missões · '+Object.keys(f).filter(k=>k.startsWith('trophy_')&&f[k]).length+' troféus · '+(PATHS.find(([id])=>scene.realm.path===id)?.[1]||'Viajante')+'. As Cinzas do Primeiro Mundo • Uma aventura de Lucas Eduardo. Obrigado por guardar o vale. Volte ao Diário → Legado para enfrentar as memórias dos chefes.']
  ];
  const show=i=>{
    const [number,heading,text]=cards[i];
    scene.audio.playMotif?.([294,440,523,494,440,587].map(note=>note*(i===1 ? .75 : 1)),.23,.045);
    c.ui.showChapter(number,{title:heading,text,kicker:['De volta à fogueira','Fim da jornada','LENDAS • Créditos'][i],
      image:i===1?(state.choice==='free'?'libertar':'final'):null,onClose:i<2?()=>show(i+1):null});
  };
  show(0);
}

export const ECHOES={
  banditBoss:['Malcor','Sem descanso. Vença em 60 segundos.'],
  griffin:['Grifo','O vento seca suas reservas. Perca 5 de vigor a cada 3 s.'],
  abyssLord:['Senhor do Abismo','A escuridão cresce. Vença em 90 segundos.']
};

export function challenge(scene,kind) {
  if(!Object.hasOwn(ECHOES,kind) || !(scene.campaign.state.flags.abyssClosed || (kind==='banditBoss' && scene.campaign.state.flags.postGame))) return false;
  if(scene.regionWorld.underground || Math.hypot(scene.player.x-scene.camp.x,scene.player.y-scene.camp.y)>300 ||
    scene.invasion?.active || scene.raid?.active || scene.arena.active) return false;
  const a=scene.arena;
  if(!a.summonBoss(kind).ok) return false;
  a.echo={kind,ms:kind==='griffin'?Infinity:kind==='banditBoss'?60000:90000,wind:3000};
  scene.ui.showMessage(ECHOES[kind][1]);
  return true;
}

export function advanceEcho(arena,delta) {
  const e=arena.echo, s=arena.scene;
  if(!e) return;
  if(arena.bosses[0]?.dead || arena.bosses[0]?.health<=0) {
    const f=s.campaign.state.flags, key='echo_'+e.kind;
    const first=!f[key];
    f[key]=true;
    if(first) s.economy.addCoins(150);
    arena.end('Memória vencida • '+ECHOES[e.kind][0]+(first?' • +150 moedas':''));
    return;
  }
  if(!arena.bosses[0]?.active || Math.hypot(s.player.x-s.camp.x,s.player.y-s.camp.y)>540) {
    arena.end('Você saiu da arena.');
    return;
  }
  e.ms-=delta;
  if(e.kind==='griffin' && (e.wind-=delta)<=0) {
    e.wind=3000;
    s.player.stamina=Math.max(0,s.player.stamina-5);
    s.effects.spawnDamage(s.player.x,s.player.y-25,'−5 vigor','#b1eaff');
  }
  if(e.ms<=0) arena.end('Tempo esgotado. Tente novamente no Diário.');
  else if(Number.isFinite(e.ms) && e.ms<11000 && e.last!==Math.ceil(e.ms/1000)) {
    e.last=Math.ceil(e.ms/1000);
    s.ui.showMessage('Memória • '+e.last+' s');
  }
}
