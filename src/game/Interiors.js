import { furnitureArt, roomBackdrop } from './RoomArt.js';
import { TRAILS } from './WildTrails.js';
import { today, brew } from './ValeLife.js';

const ROOMS = {
  house: { title:'Casa', stations:[
    ['Baú','Guardar materiais','store'],
    ['Lareira','Descansar • +30 de vida por dia','rest'],
    ['Escrivaninha','Consultar o Diário','journal']
  ]},
  tavern: { title:'Taverna', stations:[
    ['Cozinha','Sopa • +45 de vida por 6 moedas','meal'],
    ['Mural','Ouvir notícias do Vale','news'],
    ['Despensa','Pegar uma comida por dia','ration']
  ]},
  market: { title:'Loja', stations:[
    ['Balcão','Comprar 3 ervas por 9 moedas','herbs'],
    ['Alambique','Preparar poção • 3 ervas','brew'],
    ['Ferragens','Comprar 2 ferros por 14 moedas','iron']
  ]}
};
const furniture = {
  house:[[1,1],[3,1],[5,1]], tavern:[[1,1],[3,1],[5,1]], market:[[1,1],[3,1],[5,1]]
};
const moves = {ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]};
const aliases = {w:'ArrowUp',a:'ArrowLeft',s:'ArrowDown',d:'ArrowRight'};

export class Interiors {
  constructor(scene) {
    this.scene = scene;
    this.panel = document.createElement('dialog');
    this.panel.className = 'vale-room';
    this.panel.setAttribute('aria-labelledby','vale-name');
    document.body.append(this.panel);
    this.panel.onclick = event => {
      const button = event.target.closest('button');
      if (!button) return;
      if (button.hasAttribute('data-exit')) this.close();
      else if (button.hasAttribute('data-use')) this.use();
      else if (button.dataset.station) this.walk(...furniture[this.room][+button.dataset.station-1]);
      else if (button.dataset.tile) this.walk(...button.dataset.tile.split(',').map(Number));
    };
    this.keys = e => {
      if (!this.isOpen) return;
      e.stopImmediatePropagation();
      const key = e.key.toLowerCase();
      const move = moves[aliases[key] || e.key];
      if (e.key === 'Tab') return;
      // Enter e Espaço pertencem ao botão em foco, inclusive quando o herói
      // continua junto ao balcão. Uma tecla mantida não deve repetir compras.
      if (['Enter',' '].includes(e.key) && this.panel.contains(document.activeElement) &&
          document.activeElement.matches('button')) {
        // O Phaser intercepta o keyup de Espaço antes do clique nativo.
        e.preventDefault();
        if (!e.repeat) document.activeElement.click();
        return;
      }
      e.preventDefault();
      if (move) {
        this.walk(this.x + move[0], this.y + move[1]);
        const use = this.panel.querySelector('[data-use]');
        const focus = use.hidden ? this.panel.querySelector(`[data-tile="${this.x},${this.y}"]`) : use;
        focus.focus({preventScroll:true});
      }
      else if (key === 'escape') this.close();
      else if (!e.repeat && ['e','enter',' '].includes(key)) this.use();
    };
    window.addEventListener('keydown', this.keys, true);
    scene.events.once('shutdown', () => {
      window.removeEventListener('keydown', this.keys, true);
      this.panel.remove();
    });
  }
  get isOpen() { return this.panel.open; }

  entry(building) {
    const rooms = building === 'camp' ? Object.keys(ROOMS) : [building === 'campfire' ? 'tavern' : building];
    if (!ROOMS[rooms[0]]) return '';
    return `<div class="vale-entry">${rooms.map(key => `<button data-action="enter-room" data-arg="${key}">Entrar • ${ROOMS[key].title}</button>`).join('')}</div>`;
  }
  open(key) {
    if (this.isOpen || !ROOMS[key]) return;
    const scene = this.scene;
    this.room = key;
    scene.touch?.resetAllInputs?.();
    scene.input.keyboard?.resetKeys();
    scene.player.body?.setVelocity(0,0);
    const flags=scene.vale?.flags??{};
    const regions=Object.keys(TRAILS);
    const prizes=regions.filter(k=>flags['trail_'+k]!=null);
    const texture=([,,id])=>id==='store'?scene.textures.getBase64('biome','boss-chest'):furnitureArt(id).toDataURL();
    const hero = scene.textures.getBase64(scene.player.sprite.texture.key, 1);
    const {title, stations} = ROOMS[key];
    this.panel.innerHTML = `<header><b id="vale-name">${title}</b><small></small><button data-exit>Sair ×</button></header>
      <div class="vale-walls">${stations.map(([label],i)=>`<button data-station="${i+1}">${label}</button>`).join('')}</div>
      <div class="vale-floor ${key}">
        ${Array.from({length:35},(_,i)=>`<button tabindex="-1" data-tile="${i%7},${Math.floor(i/7)}" aria-label="Andar">${i===31?'Saída':furniture[key].map(([x,y],n)=>i===y*7+x?'<img alt="'+stations[n][0]+'" src="'+texture(stations[n])+'">':'').join('')}</button>`).join('')}
        <img class="vale-hero" alt="" src="${hero}">
      </div>
      <footer><span role="status"></span><button data-use></button></footer>`;
    const floor=this.panel.querySelector('.vale-floor');
    floor.style.backgroundImage='url('+roomBackdrop(key,flags,regions)+')';
    if(key==='house'){
      this.collection='Estante • '+prizes.length+'/'+regions.length+' lembranças';
      floor.querySelector('[data-tile="5,3"]').setAttribute('aria-label',this.collection);
    }
    this.panel.showModal();
    this.walk(3,3);
    if(key==='house')this.report(this.collection+' • Toque nos móveis.');
  }
  close() { this.panel.close(); }
  walk(x,y) {
    if (x<0 || y<0 || x>6 || y>4) return;
    this.x=x;
    this.y=y;
    const hero=this.panel.querySelector('.vale-hero');
    hero.style.left=(x+0.5)*100/7+'%';
    const index = furniture[this.room].findIndex(([cx,cy])=>x===cx && y===cy);
    hero.style.top=(y+(index>=0?1.85:.68))*20+'%';
    this.station = ROOMS[this.room].stations[index];
    for (const el of this.panel.querySelectorAll('[data-station]')) el.classList.toggle('near',+el.dataset.station===index+1);
    const use=this.panel.querySelector('[data-use]');
    const exit = x===3 && y===4;
    use.hidden = !exit && !this.station;
    use.textContent = exit ? 'Sair' : this.station?.[1] || '';
    this.report(this.room==='house' && x===5 && y===3? this.collection : use.hidden ? 'Toque nos móveis ou use as setas para explorar.' : exit ? 'Porta da rua' : this.station[0]);
  }
  report(line) {
    const s=this.scene;
    this.panel.querySelector('small').textContent=`${Math.ceil(s.player.health)}/${s.player.maxHealth} PV • ${s.economy.coins} moedas`;
    this.panel.querySelector('[role=status]').textContent=line;
  }
  use() {
    const s=this.scene;
    if (!this.station) {
      if (this.y===4 && this.x===3) this.close();
      return;
    }
    const action=this.station[2];
    const daily=s.life.rooms;
    const day=today(s);
    if (action==='journal' || action==='news') {
      this.close();
      s.campaign.ui.tab=action==='news'?'vale':'campaign';
      s.campaign.ui.toggleJournal(true);
      return;
    }
    if (action==='store') {
      this.close();
      s.buildingMenu.open('house');
      return;
    }
    if (action==='brew') return this.report(brew(s));
    const once=action==='rest' || action==='ration';
    if (once && daily[this.room]===day) return this.report('Volte amanhã.');
    if (action==='meal' || action==='rest') {
      if (s.player.health>=s.player.maxHealth) return this.report('Sua vida já está cheia.');
      if (action==='meal' && !s.economy.spendCoins(6)) return this.report('Faltam moedas.');
      s.player.heal(action==='meal'?45:30);
      this.report('Vida recuperada.');
    } else {
      const [item,count,price,label]={ration:['food',1,0,'comida'],herbs:['herbs',3,9,'ervas'],iron:['iron',2,14,'ferros']}[action];
      if (!s.inventory.canAddBundle({[item]:count})) return this.report('Mochila cheia.');
      if (price && !s.economy.spendCoins(price)) return this.report('Faltam moedas.');
      s.inventory.add(item,count);
      this.report('Na mochila • +'+count+' '+label);
    }
    if (once) daily[this.room]=day;
    s.save();
  }
}
