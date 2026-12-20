import { PATHS } from './realm.js';
import { CLASS_POWERS } from './ClassPowers.js';
import { HERO_SKINS, HERO_LABELS, heroTexture } from './HeroStyle.js';
import { textureUrl } from './iconUrls.js';

/**
 * Escolha do personagem (masculino/feminino) no início de um jogo novo.
 * Nos testes automáticos (Chrome headless) ela não aparece, como a tela de início;
 * ?escolha=1 força a tela. A escolha também pode ser mudada depois em Ajustes.
 */
export function shouldAskHero() {
  const params = new URLSearchParams(window.location.search);
  if (params.get('escolha') === '1') return true;
  if (params.get('escolha') === '0') return false;
  return !/HeadlessChrome/.test(navigator.userAgent);
}

export class HeroChoice {
  constructor(scene) {
    this.scene = scene;
    const host = document.getElementById('game') ?? document.body;
    this.root = document.createElement('div');
    this.root.id = 'hero-choice';
    this.root.className = 'item-info hero-choice';
    const cards = HERO_SKINS.filter(id=>scene.textures.exists(heroTexture(id))).map((gender) => {
      const url = textureUrl(scene, heroTexture(gender), 1);
      return `
        <button type="button" class="hero-choice__card" data-gender="${gender}">
          <img class="pixel-icon" src="${url}" alt="" width="64" height="80">
          <span>${HERO_LABELS[gender].toUpperCase()}</span>
        </button>`;
    }).join('');
    this.root.innerHTML = `
      <section class="item-info__card" role="dialog" aria-modal="true" aria-labelledby="hero-choice-title">
        <header class="item-info__header">
          <div>
            <p class="item-info__kicker">NOVO JOGO</p>
            <h2 class="item-info__name" id="hero-choice-title">Escolha seu herói</h2>
          </div>
        </header>
        <div class="identity">
          <label>Nome<input maxlength="18" autocomplete="off" placeholder="Viajante"></label>
          <label>Classe<select><option value="">Depois</option>${PATHS.map(([id,name])=>`<option value="${id}">${name}</option>`).join('')}</select></label>
          <p role="status"></p>
          <strong>Toque na aparência para começar</strong>
          <div class="hero-choice__body">${cards}</div>
          <small>Mude a aparência nos Ajustes e a classe no Diário.</small>
        </div>
      </section>`;
    host.append(this.root);
    const field = this.root.querySelector('input');
    const select = this.root.querySelector('select');
    const refresh = () => {
      const power=CLASS_POWERS[select.value];
      this.root.querySelector('[role=status]').textContent = power
        ? power.icon+' '+power.name+' · '+power.desc : 'Cada classe tem um poder. Experimente as dez durante a aventura.';
    };
    refresh();
    select.onchange=refresh;
    const stopTyping=e=>{ if (e.target===field || e.target===select) e.stopPropagation(); };
    for (const type of ['keydown','keyup']) this.root.addEventListener(type,stopTyping);
    this.handleClick = (event) => {
      const button = event.target.closest('button[data-gender]');
      if (!button) return;
      scene.campaign.state.flags.heroName=field.value.replace(/[^\p{L}\p{N} .'-]/gu,'').trim() || 'Viajante';
      if (CLASS_POWERS[select.value]) scene.realm.path=select.value;
      scene.player.recalculateEquipment(scene.camp.equipment);
      this.close();
      scene.setHeroGender(button.dataset.gender);
    };
    this.stopDown = (event) => event.stopPropagation();
    this.root.addEventListener('click', this.handleClick);
    for (const type of ['pointerdown', 'mousedown', 'touchstart']) this.root.addEventListener(type, this.stopDown);
    scene.events.once('shutdown', () => this.root.remove());
  }

  get isOpen() {
    return Boolean(this.root) && !this.root.hidden && this.root.isConnected;
  }

  close() {
    this.root.hidden = true;
    this.root.remove();
  }
}
