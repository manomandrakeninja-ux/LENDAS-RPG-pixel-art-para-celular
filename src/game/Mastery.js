import { LEGENDS } from './ValeSecrets.js';
export const specialties={
  warden:'Bastião · contra-ataque cura 4 PV',
  blade:'Dança · combo adianta magias em 1 s',
  scout:'Emboscada · alvo já lento ou atordoado dá 5 vigor',
  mage:'Braseiro · alvo em chamas dá 5 fúria',
  archer:'Acrobacia · mira após esquiva devolve 8 vigor',
  druid:'Renovo · combo cura 3% da vida máxima',
  chrono:'Retorno · carga adianta magias em 1 s',
  reaper:'Ceifa · carga com almas cura 3 PV por alma',
  smith:'Bigorna · carga devolve 5 vigor',
  bard:'Coro · combo cura 5 PV'
};

export function slotNote(f) {
  const current=[...LEGENDS,...relics][f.blade-1];
  return '<p>Um espaço para lâmina ou relíquia. '+(current?'Ao trocar, você perde o efeito de '+current[0]+'. '+current[1]:'Espaço livre.')+'</p>';
}

export function swapLegend(f,next) {
  f.lastBlade=f.blade||0;
  f.blade=next===f.lastBlade?0:next;
}

import { TRAILS } from './WildTrails.js';
import { JOURNEYS } from './TownRoutines.js';
import { PATHS } from './realm.js';
import { ECHOES, challenge, finale, memories } from './Chronicle.js';

export const traits={
  warden:['Rebote','O contra-ataque soma o quádruplo da defesa ao dano.'],
  blade:['Ritmo','Finalize um combo para causar +35% de dano e recuperar 6 de vigor.'],
  scout:['Arame','Ataques em inimigos lentos ou atordoados causam +40% de dano.'],
  mage:['Combustão','Golpear um inimigo em chamas causa +30% de dano e derruba uma faísca.'],
  archer:['Reposição','Depois de uma esquiva, seu próximo tiro ou golpe em até 2 s causa +60% de dano.'],
  druid:['Seiva','Ao fechar um combo com menos de meia vida, recupere 5% dos PV máximos.'],
  chrono:['Instante','Contra-ataques adiantam as recargas das magias em 2 segundos.'],
  reaper:['Colheita','Abates dão uma alma. O próximo golpe carregado gasta até 3 almas para ganhar 25% de dano por alma.'],
  smith:['Têmpera','Golpes carregados somam o dobro da defesa e queimam por 2 s.'],
  bard:['Refrão','Fechar um combo toca um acorde e dá mais 10 de fúria.']
};

export const relics=[
  ['Coroa de Brasa','Cargas dão 8 de fúria.', 'Vença o Golem.', 'trophy_golem','crown',0xffbc59],
  ['Estrela do Vale','No fim de um combo, adiante as recargas em 1 s.', 'Feche o Abismo.', 'abyssClosed','sigil',0x86ffcc]
];

export function chooseTalent(s,id) {
  if(!traits[s.realm.path] || s.progression.level<5 || !['force','grace','unique'].includes(id)) return false;
  s.campaign.state.flags['branch_'+s.realm.path]=id;
  return true;
}

export function empoweredShot(s,damage) {
  if (s.realm.path!=='archer' || !(s.aimUntil>s.time.now)) return damage;
  if(s.progression?.level>=5 && s.campaign?.state.flags.branch_archer==='unique')s.player.stamina=Math.min(100,s.player.stamina+8);
  s.aimUntil=0;
  s.effects.spawnDamage(s.player.x,s.player.y-46,'MIRA','#88ffdd');
  return damage*1.6;
}

export function strikeBonus(s,e,damage,{counter,charged,finisher,prepared=!!e.slow||e.stunMs>0}) {
  const path=s.realm.path, p=s.player, f=s.campaign.state.flags;
  const branch=s.progression.level>=5 && f['branch_'+path];
  const vigor=n=>{p.stamina=Math.min(100,p.stamina+n);};
  if(finisher && f.oasis==='wind')vigor(4);
  if(finisher && f.oasis==='clock')s.activeSkills.state.hasten(s.time.now,500);
  if(branch==='unique'){
    if(path==='warden' && counter)p.heal(4);
    if(path==='blade' && finisher || path==='chrono' && charged)s.activeSkills.state.hasten(s.time.now,1000);
    if(path==='scout' && prepared || path==='smith' && charged)vigor(5);
    if(path==='mage' && e.burn)p.addShoutCharge(5);
    if(path==='druid' && finisher)p.heal(Math.round(p.maxHealth*.03));
    if(path==='reaper' && charged && s.souls)p.heal(s.souls*3);
    if(path==='bard' && finisher)p.heal(5);
  }
  if (charged && branch==='force') damage*=s.progression.level>=12 ? 1.32 : 1.18;
  if (counter && branch==='grace') {
    p.stamina=Math.min(100,p.stamina+12);
    if(s.progression.level>=12) p.heal(6);
  }
  if (charged && f.blade===3 && f.trophy_golem) p.addShoutCharge(8);
  if (finisher && f.blade===4 && f.abyssClosed) s.activeSkills.state.hasten(s.time.now,1000);
  if (path==='archer') return Math.round(empoweredShot(s,damage));
  let trigger=true;
  if (path==='warden' && counter) damage+=4*p.defense;
  else if (path==='blade' && finisher) {damage*=1.35;p.stamina=Math.min(100,p.stamina+6);}
  else if (path==='scout' && prepared) damage*=1.4;
  else if (path==='mage' && e.burn) {damage*=1.3;s.effects.spawnHit(e.x,e.y-12,0xff904d,5);}
  else if (path==='chrono' && counter) s.activeSkills.state.hasten(s.time.now,2000);
  else if (path==='reaper' && charged && s.souls>0) {damage*=1+s.souls*.25;s.souls=0;}
  else if (path==='smith' && charged) {damage+=2*p.defense;e.applyBurn?.(5,2000);}
  else if (path==='druid' && finisher && p.health<p.maxHealth*.5) p.heal(Math.round(p.maxHealth*.05));
  else if (path==='bard' && finisher) {
    p.addShoutCharge(10);
    [392,494,587].forEach(note=>s.audio.playTone(note,.22,'triangle',.022));
  } else trigger=false;
  if(trigger) s.effects.spawnDamage(p.x,p.y-48,traits[path][0],'#a2fadb');
  return Math.max(1,Math.round(damage));
}

export function legacyPanel(s) {
  const state=s.campaign.state, f=state.flags, path=s.realm.path;
  const level=s.progression.level, branch=f['branch_'+path];
  const button=(id,text,active=false,locked=false)=>`<button data-legacy="${id}" aria-pressed="${!!active}" ${locked?'disabled':''}>${active?'✓ ':''}${text}</button>`;
  const passive=traits[path];
  const talent=passive?`<h3>${PATHS.find(x=>x[0]===path)[1]} · ${passive[0]}</h3><p>${passive[1]}</p>
    <small>Nv. 5 · Escolha um talento por classe. Troque livremente. Ímpeto e Fôlego evoluem no nível 12.</small>
    ${button('unique',specialties[path],branch==='unique',level<5)}
    ${button('force','Ímpeto · carga +18% de dano. Nv. 12 → +32%.',branch==='force',level<5)}
    ${button('grace','Fôlego · contra-ataque dá 12 de vigor. Nv. 12 → também cura 6 PV.',branch==='grace',level<5)}`:
    '<h3>Talentos</h3><p>Escolha uma classe para descobrir seu talento.</p>';
  const past=memories(state);
  const friends=JOURNEYS.filter(tr=>f['friend_'+tr.id]).map(tr=>tr.name+' '+f['friend_'+tr.id]+'/3');
  const region=s.regionWorld.currentRegion(), trail=TRAILS[region];
  const done=Object.keys(TRAILS).filter(id=>f['trail_'+id]!=null).length;
  return `<div class="realm">
    <section>${talent}${button('classes','Ver classes')}</section>
    <section><h3>Relíquias visíveis</h3>${slotNote(f)}${f.lastBlade!=null?button('undo','Desfazer troca'):''}${relics.map(([name,effect,hint,key],i)=>button('equip'+i,name+' · '+(f[key]?effect:hint),f.blade===3+i,!f[key])).join('')}
    <small>Equipe uma por vez. As lâminas do Mapa da Lua ficam em Vale Vivo.</small></section>
    <section><h3>Trilhas · ${done}/11 descobertas</h3><p>Procure bandeiras fora da vila. Uma recompensa por região a cada dia.</p>
    <p>${trail?trail[0]+' · '+(f['trail_'+region]===s.timeState.dayCount?'Volte amanhã.':trail[4]):'Volte à superfície para explorar.'}</p>
    <h3>Amizades · ${friends.length}/12</h3><p>Receba presentes em três dias diferentes para melhorar a recompensa de cada viajante.</p><small>${friends.join(' · ')}</small></section>
    <section><h3>Suas escolhas</h3><p>${past.join(' ')||'A primeira noite começa junto à fogueira.'}</p>
    ${f.abyssClosed ? button('replay','Rever o encerramento') : '<small>Complete a missão 160 para rever sua história aqui.</small>'}</section>
    <section><h3>Ecos da arena</h3><p>Treino sem perda de itens. Malcor após a missão 100, os demais após a 160. Cada primeira vitória rende 150 moedas.</p>
    ${Object.entries(ECHOES).map(([id,[name,rule]])=>button(id,name+' · '+rule,f['echo_'+id],!f.abyssClosed && !(id==='banditBoss' && f.postGame))).join('')}
    <p role="status"></p></section></div>`;
}

export function useLegacy(ui,id) {
  const s=ui.scene, f=s.campaign.state.flags;
  if(id==='replay' && f.abyssClosed) {ui.toggleJournal(false);finale(s);return;}
  if(Object.hasOwn(ECHOES,id)) {
    if(challenge(s,id)) ui.toggleJournal(false);
    else ui.journal.querySelector('.realm [role=status]').textContent='Volte à praça e encerre o combate atual.';
    return;
  }
  if(id==='undo' && f.lastBlade!=null){f.blade=f.lastBlade;delete f.lastBlade;}
  else if(id==='classes') ui.tab='classes';
  else if(id==='equip0'||id==='equip1') {
    const i=Number(id.slice(-1));
    if(!f[relics[i][3]]) return;
    swapLegend(f,i+3);
  } else if(!chooseTalent(s,id)) return;
  if(id!=='classes') s.save();
  const top=ui.journal.querySelector('.quest-journal__body').scrollTop;
  ui.renderJournal();
  if(id!=='classes') ui.journal.querySelector('.quest-journal__body').scrollTop=top;
}
