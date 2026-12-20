import { CONSUMABLES, isConsumable } from '../data/consumables.js';
import { RESOURCE_TYPES, INVENTORY_MAX_LEVEL, inventorySlotsForLevel, inventoryUpgradeCost } from './config.js';
import { formatCount } from './formatCount.js';
import { resourceIconHtml, textureUrl } from './iconUrls.js';

const USE_LABEL = {
  potion: 'BEBER',
  staminaPotion: 'BEBER',
  elixir: 'BEBER',
  food: 'COMER',
  milk: 'BEBER',
  egg: 'COMER',
  torch: 'ACENDER',
  trap: 'ARMAR'
};

function describe(type) {
  const consumable = CONSUMABLES[type];
  if (!consumable) return 'Material';
  if (consumable.heal) return `+${consumable.heal} vida • tecla ${consumable.hotkey}`;
  if (consumable.stamina) return `Vigor cheio • tecla ${consumable.hotkey}`;
  if (consumable.trap) return `Armadilha • tecla ${consumable.hotkey}`;
  if (consumable.buff) return `+20% ATQ/DEF • tecla ${consumable.hotkey}`;
  return `Luz maior • tecla ${consumable.hotkey}`;
}

/**
 * Painel lateral da mochila (tecla B ou botão no HUD). Mostra os espaços disponíveis,
 * deixa usar comida e poções com um clique e guardar tudo no acampamento.
 * O jogo continua rodando com o painel aberto.
 */
export class BackpackPanel {
  constructor(scene) {
    this.scene = scene;
    this.root = document.getElementById('backpack-panel');
    this.grid = document.getElementById('backpack-grid');
    this.summary = document.getElementById('backpack-summary');
    this.footer = document.getElementById('backpack-footer');
    this.icon = document.getElementById('backpack-icon');
    this.closeButton = document.getElementById('backpack-close');
    this.lastKey = '';
    this.icon.src = textureUrl(scene, 'hud-backpack');

    this.filter = 'all';
    // Itens fixados (★) ficam sempre no topo da lista — persistem neste aparelho (seguro no modo privado iOS).
    let initialPinned = [];
    try {
      const parsed = JSON.parse(localStorage.getItem('lendas-pinned') ?? '[]');
      if (Array.isArray(parsed)) initialPinned = parsed;
    } catch { /* modo privado / JSON inválido */ }
    this.pinned = new Set(initialPinned);
    this.handleClick = (event) => {
      const pinButton = event.target.closest('button[data-bag="pin"]');
      if (pinButton) {
        this.scene.audio?.playClick?.();
        const type = pinButton.dataset.type;
        if (this.pinned.has(type)) this.pinned.delete(type);
        else this.pinned.add(type);
        try { localStorage.setItem('lendas-pinned', JSON.stringify([...this.pinned])); } catch { /* ignora */ }
        this.lastKey = '';
        this.refresh();
        return;
      }
      const filterButton = event.target.closest('button[data-filter]');
      if (filterButton) {
        this.scene.audio?.playClick?.();
        this.filter = filterButton.dataset.filter;
        for (const el of this.root.querySelectorAll('button[data-filter]')) el.classList.toggle('is-active', el === filterButton);
        this.lastKey = '';
        this.refresh();
        return;
      }
      const button = event.target.closest('button[data-bag]');
      if (!button) return;
      if (button.disabled) {
        this.scene.audio?.playDeny?.();
        return;
      }
      this.scene.audio?.playClick?.();
      if (button.dataset.bag === 'equipment') {
        // Equipamento: fecha a mochila e abre o painel das peças vestidas.
        this.close();
        this.scene.equipmentPanel?.open();
        return;
      }
      if (button.dataset.bag === 'info') {
        this.scene.itemInfo?.open(button.dataset.type);
        return;
      }
      if (button.dataset.bag === 'use') this.scene.useItem(button.dataset.type);
      if (button.dataset.bag === 'store-all') this.scene.storeAllAtCamp();
      if (button.dataset.bag === 'upgrade') {
        const result = this.scene.camp?.upgradeInventory();
        if (result?.ok) this.scene.save();
        this.scene.ui?.showMessage(result?.message ?? '');
      }
      this.lastKey = '';
      this.refresh();
    };
    this.handleClose = () => this.close();
    this.root.addEventListener('click', this.handleClick);
    // Toques na mochila não chegam ao mundo do jogo embaixo dela.
    this.stopDown = (event) => event.stopPropagation();
    for (const type of ['pointerdown', 'mousedown', 'touchstart']) this.root.addEventListener(type, this.stopDown);
    this.closeButton.addEventListener('click', this.handleClose);
    scene.events.once('shutdown', () => {
      this.root.removeEventListener('click', this.handleClick);
      this.closeButton.removeEventListener('click', this.handleClose);
      for (const type of ['pointerdown', 'mousedown', 'touchstart']) this.root.removeEventListener(type, this.stopDown);
      this.root.hidden = true;
    });
  }

  get isOpen() {
    return !this.root.hidden;
  }

  open() {
    this.root.hidden = false;
    this.scene.audio?.playMenuOpen?.();
    this.lastKey = '';
    this.refresh();
  }

  close() {
    if (this.isOpen) this.scene.audio?.playMenuClose?.();
    this.root.hidden = true;
  }

  toggle() {
    if (this.isOpen) this.close();
    else this.open();
  }

  refresh() {
    if (!this.isOpen) return;
    const scene = this.scene;
    const inventory = scene.inventory;
    const storeAll = Boolean(scene.ui?.storeAllAvailable);
    // Cada espaço guarda até unitsPerSlot do mesmo item; quantidades maiores ocupam mais espaços.
    const occupied = Object.entries(inventory.items).filter(([, amount]) => amount > 0).flatMap(([type, amount]) =>
      Array.from({ length: inventory.slotsFor(amount) }, (_, index) =>
        [type, Math.min(inventory.unitsPerSlot, amount - index * inventory.unitsPerSlot)])).slice(0, inventory.maxSlots)
      // Filtro da mochila: usáveis (poções/comida) ou só materiais.
      .filter(([type]) => this.filter === 'all' || (this.filter === 'usable') === isConsumable(type))
      // Fixados (★) primeiro, depois na ordem original.
      .sort((a, b) => (this.pinned.has(b[0]) ? 1 : 0) - (this.pinned.has(a[0]) ? 1 : 0));
    // Só redesenha quando algo muda (o HUD chama refresh a cada quadro).
    const key = JSON.stringify([occupied, storeAll, inventory.maxSlots, this.filter, [...this.pinned]]);
    if (key === this.lastKey) return;
    this.lastKey = key;

    const slots = Array.from({ length: inventory.maxSlots }, (_, index) => {
      const entry = occupied[index];
      if (!entry) return '<div class="bag-slot bag-slot--empty" aria-label="Espaço vazio"></div>';
      const [type, amount] = entry;
      const label = RESOURCE_TYPES[type]?.label ?? type;
      const usable = isConsumable(type);
      const pinned = this.pinned.has(type);
      return `
        <div class="bag-slot ${usable ? 'bag-slot--usable' : ''} ${pinned ? 'bag-slot--pinned' : ''}" title="${label}">
          <button type="button" class="bag-slot__pin ${pinned ? 'is-pinned' : ''}" data-bag="pin" data-type="${type}" aria-label="${pinned ? 'Desafixar' : 'Fixar'} ${label}">${pinned ? '★' : '☆'}</button>
          <button type="button" class="bag-slot__look" data-bag="info" data-type="${type}" aria-label="Informações: ${label}">
            <span class="bag-slot__icon">${resourceIconHtml(scene, type, 32)}<span class="bag-slot__count">${formatCount(amount)}</span></span>
            <span class="bag-slot__name">${label}</span>
          </button>
          <div class="bag-slot__info">${describe(type)}</div>
          ${usable ? `<button type="button" data-bag="use" data-type="${type}">${USE_LABEL[type] ?? 'USAR'}</button>` : ''}
        </div>`;
    }).join('');
    this.grid.innerHTML = slots;
    const camp = this.scene.camp;
    const currentLevel = camp?.inventoryLevel ?? 1;
    const capacityLabel = inventory.totalCapacity.toLocaleString('pt-BR');
    this.summary.textContent = `Nível ${currentLevel} • ${inventory.usedSlots}/${inventory.maxSlots} espaços • ${formatCount(inventory.total)}/${capacityLabel} itens`;
    // Botão de evolução da mochila (apenas perto do acampamento e enquanto houver próximo nível).
    let upgradeButton = '';
    if (camp && camp.inventoryLevel < INVENTORY_MAX_LEVEL) {
      const nextLevel = camp.inventoryLevel + 1;
      const nextSlots = inventorySlotsForLevel(nextLevel);
      const cost = camp.inventoryUpgradeCostFor();
      const canPay = cost ? camp.canPay(cost) : false;
      const parts = Object.entries(cost ?? {}).map(([type, amount]) =>
        type === 'coins' ? `${amount} moedas` : `${amount} ${RESOURCE_TYPES[type]?.label ?? type}`
      );
      upgradeButton = `<div class="backpack-upgrade">
        <div class="backpack-upgrade__heading">EVOLUÇÃO DA MOCHILA</div>
        <div class="backpack-upgrade__details">Nível ${camp.inventoryLevel} → ${nextLevel} | ${inventory.maxSlots} → ${nextSlots} espaços</div>
        <div class="backpack-upgrade__cost">Custo: ${parts.join(' + ')}</div>
        <button type="button" class="button--primary" data-bag="upgrade" ${!canPay ? 'disabled' : ''}>
          ${canPay ? `EVOLUIR PARA ${nextSlots} ESPAÇOS` : 'RECURSOS INSUFICIENTES'}
        </button>
      </div>`;
    } else if (camp) {
      upgradeButton = '<div class="backpack-upgrade backpack-upgrade--max"><div class="backpack-upgrade__heading">MOCHILA NO MÁXIMO</div><div class="backpack-upgrade__details">' + inventory.maxSlots + ' espaços disponíveis</div></div>';
    }
    const gearButton = '<div class="backpack-panel__gear"><button type="button" data-bag="equipment">EQUIPAMENTO</button><small>Tecla V</small></div>';
    this.footer.innerHTML = (storeAll
      ? `<button type="button" class="button--primary" data-bag="store-all" ${inventory.total === 0 ? 'disabled' : ''}>GUARDAR TUDO NA CASA</button>`
      : '<p>Teclas rápidas: 1 poção • 2 comer • 3 tocha • 4 vigor/armadilha • 5 elixir</p>')
      + upgradeButton
      + gearButton;
  }
}
