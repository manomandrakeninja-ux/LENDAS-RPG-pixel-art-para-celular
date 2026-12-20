// Controles de toque para celular: joystick virtual à esquerda e botões à direita.
// O teclado continua funcionando sempre; estes controles só aparecem em telas de toque.
// No computador, abra o jogo com ?toque=1 para ver e testar os controles com o mouse
// (?toque=0 esconde mesmo num celular).

import { ControlLayout } from './ControlLayout.js';
import { STICK_SIZES, loadSettings } from './Settings.js';
import { COMBAT_CONFIG } from '../data/combat.js';

const STICK_RADIUS = 44;
const DEAD_ZONE = 0.15;
const SPECIAL_COOLDOWN_MAX_MS = 4800;

/** Calcula estado visual de recarga/vigor de um botão de ação mobile (lógica pura). */
export function touchButtonReadiness({ cooldownMs = 0, maxCooldownMs = 1000, stamina = 100, staminaCost = 0 } = {}) {
  const cooling = cooldownMs > 30;
  const lowStamina = !cooling && staminaCost > 0 && stamina < staminaCost;
  const progress = cooling && maxCooldownMs > 0 ? Math.min(1, Math.max(0, cooldownMs / maxCooldownMs)) : 0;
  const labelSuffix = cooling ? `${(cooldownMs / 1000).toFixed(1)}s` : '';
  return {
    ready: !cooling && !lowStamina,
    cooling,
    lowStamina,
    progress,
    labelSuffix
  };
}

export function detectTouchMode(win = typeof window === 'undefined' ? null : window) {
  if (!win) return { enabled: false, forced: false };
  const params = new URLSearchParams(win.location?.search ?? '');
  const flag = params.get('toque') ?? params.get('touch');
  if (flag === '1') return { enabled: true, forced: true };
  if (flag === '0') return { enabled: false, forced: true };
  // Escolha feita na engrenagem (Configurações → Interface).
  const choice = win.localStorage ? loadSettings().interface : 'auto';
  if (choice === 'mobile') return { enabled: true, forced: true };
  if (choice === 'pc') return { enabled: false, forced: true };
  const coarse = win.matchMedia?.('(pointer: coarse)')?.matches ?? false;
  return { enabled: coarse, forced: false };
}

// Converte o deslocamento do dedo em um vetor de -1 a 1, com zona morta no centro.
export function stickVector(dx, dy, radius = STICK_RADIUS, deadZone = DEAD_ZONE) {
  const length = Math.hypot(dx, dy);
  if (length === 0) return { x: 0, y: 0, knobX: 0, knobY: 0 };
  const clamped = Math.min(length, radius);
  const knobX = (dx / length) * clamped;
  const knobY = (dy / length) * clamped;
  const strength = clamped / radius;
  if (strength < deadZone) return { x: 0, y: 0, knobX, knobY };
  const scaled = (strength - deadZone) / (1 - deadZone);
  return { x: (dx / length) * scaled, y: (dy / length) * scaled, knobX, knobY };
}

export class TouchControls {
  constructor(scene) {
    this.scene = scene;
    this.root = document.getElementById('touch-controls');
    this.zone = document.getElementById('touch-stick-zone');
    this.base = document.getElementById('touch-stick-base');
    this.knob = document.getElementById('touch-stick-knob');
    this.campButton = document.getElementById('touch-camp');
    this.worldAction = document.getElementById('world-action');
    this.dodgeButton = this.root?.querySelector('[data-touch="dodge"]') ?? null;
    this.specialButton = this.root?.querySelector('[data-touch="special"]') ?? null;
    this.shoutButton = this.root?.querySelector('[data-touch="shout"]') ?? document.getElementById('touch-shout') ?? null;
    this.mobileSkills = document.getElementById('mobile-skills');
    this.vector = { x: 0, y: 0 };
    this.stickPointer = null;
    this.pressedPointers = new Map();
    this.dodgeQueued = false;
    this.suppressActionClickUntil = 0;
    this.visible = true;
    this.stickRadius = STICK_RADIUS;
    this._lastCampVisible = null;
    this._lastCampText = null;
    this._lastDodgeState = null;
    this._lastSpecialState = null;
    this._lastShoutReady = null;

    const mode = detectTouchMode();
    this.enabled = false;
    this.listeners = [];
    if (mode.enabled) this.enable();
    else if (!mode.forced) {
      // Liga sozinho no primeiro toque, por exemplo num notebook com tela de toque.
      this.listen(window, 'touchstart', () => this.enable(), { once: true, passive: true });
    }
  }

  listen(target, type, handler, options) {
    target.addEventListener(type, handler, options);
    this.listeners.push(() => target.removeEventListener(type, handler, options));
  }

  enable() {
    if (this.enabled || !this.root) return;
    this.enabled = true;
    document.body.classList.add('is-touch');
    this.root.hidden = false;
    this.layout ??= new ControlLayout(this);
    this.applyLayout();

    this.listen(this.zone, 'pointerdown', (event) => this.onStickDown(event));
    this.listen(this.zone, 'pointermove', (event) => this.onStickMove(event));
    this.listen(this.zone, 'pointerup', (event) => this.onStickUp(event));
    this.listen(this.zone, 'pointercancel', (event) => this.onStickUp(event));
    this.listen(this.zone, 'lostpointercapture', (event) => this.onStickUp(event));

    for (const button of this.root.querySelectorAll('[data-touch]')) {
      this.listen(button, 'pointerdown', (event) => {
        if (event.pointerType === 'mouse' && event.button !== 0) return;
        event.preventDefault();
        this.scene.audio?.unlock();
        this.markButtonPressed(button, event.pointerId);
        this.press(button.dataset.touch);
      });
      this.listen(button, 'pointerup', (event) => this.releaseButtonPointer(event.pointerId));
      this.listen(button, 'pointercancel', (event) => this.releaseButtonPointer(event.pointerId));
      this.listen(button, 'lostpointercapture', (event) => this.releaseButtonPointer(event.pointerId));
    }

    // O botão de ação responde no toque (pointerdown), sem esperar o "click" do navegador,
    // para funcionar junto com o dedo que está no joystick.
    this.listen(this.worldAction, 'pointerdown', (event) => {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      this.suppressActionClickUntil = performance.now() + 700;
      this.scene.audio?.unlock();
      this.markButtonPressed(this.worldAction, event.pointerId);
      if (!this.scene.overlayBlocked()) {
        if ((this.scene.player?.attackCooldown ?? 0) > 0) {
          this.scene.player?.bufferAction?.('attack');
        } else {
          this.scene.attackNearby();
        }
      }
    });
    this.listen(this.worldAction, 'pointerup', (event) => this.releaseButtonPointer(event.pointerId));
    this.listen(this.worldAction, 'pointercancel', (event) => this.releaseButtonPointer(event.pointerId));
    // Faixa mobile de skills ativas (6–9): responde no toque (multi-touch) sem duplicar o click seguinte.
    this.mobileSkills ??= document.getElementById('mobile-skills');
    if (this.mobileSkills) {
      this.listen(this.mobileSkills, 'pointerdown', (event) => {
        if (event.pointerType === 'mouse' && event.button !== 0) return;
        const btn = event.target?.closest?.('[data-skill-slot], [data-touch^="skill-"]');
        if (!btn) return;
        event.preventDefault();
        this.suppressSkillClickUntil = performance.now() + 650;
        this.scene.audio?.unlock();
        this.markButtonPressed(btn, event.pointerId);
        const raw = btn.dataset.skillSlot ?? btn.dataset.touch?.replace('skill-', '');
        const slot = Number(raw);
        if (Number.isInteger(slot)) {
          if (typeof this.scene.activeSkills?.cast === 'function') this.scene.activeSkills.cast(slot);
          else if (typeof this.scene.activeSkills?.castSlot === 'function') this.scene.activeSkills.castSlot(slot);
        }
      });
    }
    this.listen(window, 'click', (event) => {
      if (performance.now() < (this.suppressSkillClickUntil ?? 0) && event.target.closest?.('#mobile-skills')) {
        event.stopPropagation();
        event.preventDefault();
      }
    }, true);
    this.listen(window, 'pointerup', (event) => {
      if (event.pointerId === this.stickPointer) this.resetStick();
      this.releaseButtonPointer(event.pointerId);
    });
    this.listen(window, 'pointercancel', (event) => {
      if (event.pointerId === this.stickPointer) this.resetStick();
      this.releaseButtonPointer(event.pointerId);
    });
    // Evita joystick ou botão "preso" se o usuário trocar de aba/app ou puxar a barra de notificações.
    this.listen(window, 'blur', () => this.resetAllInputs());
    this.listen(document, 'visibilitychange', () => {
      if (document.hidden) this.resetAllInputs();
    });
    this.listen(window, 'click', (event) => {
      if (performance.now() < this.suppressActionClickUntil && event.target.closest?.('#world-action')) {
        event.stopPropagation();
        event.preventDefault();
      }
    }, true);

    this.listen(this.root, 'contextmenu', (event) => event.preventDefault());
    this.scene.ui?.resize?.();
  }

  /** Tamanho e lado do joystick (Configurações → Joystick). */
  applyLayout(settings = loadSettings()) {
    const size = STICK_SIZES[settings.stickSize] ?? STICK_SIZES.medium;
    const right = settings.stickSide === 'right';
    this.stickRadius = size.radius;
    this.base.style.width = `${size.base}px`;
    this.base.style.height = `${size.base}px`;
    this.root.classList.toggle('stick-right', right);
    document.body.classList.toggle('stick-right', right);
    this.layout?.refresh();
  }

  markButtonPressed(button, pointerId) {
    if (!button) return;
    button.classList.add('is-pressed');
    button.style.transform = 'scale(0.93)';
    this.pressedPointers.set(pointerId, button);
  }

  releaseButtonPointer(pointerId) {
    const button = this.pressedPointers.get(pointerId);
    if (!button) return;
    this.pressedPointers.delete(pointerId);
    button.classList.remove('is-pressed');
    button.style.transform = '';
  }

  resetAllInputs() {
    this.resetStick();
    this.dodgeQueued = false;
    for (const button of this.pressedPointers.values()) {
      button.classList.remove('is-pressed');
      button.style.transform = '';
    }
    this.scene.attackPointer = null;
    this.scene.ui?.releaseGather?.();
    this.pressedPointers.clear();
    this.scene.player?.inputBuffer?.clear?.();
  }

  /** Volta para o modo computador (Configurações → Interface → Computador). */
  disable() {
    if (!this.enabled) return;
    for (const remove of this.listeners) remove();
    this.listeners = [];
    this.enabled = false;
    this.layout?.destroy();
    this.layout = null;
    this.resetAllInputs();
    document.body.classList.remove('is-touch', 'stick-right');
    this.root.hidden = true;
    this.root.classList.remove('is-hidden');
    this.visible = true;
    this.scene.ui?.resize?.();
  }

  press(action) {
    const player = this.scene.player;
    if (action === 'dodge') {
      if (player && (player.dodgeCooldown > 0 || player.dodgeTimer > 0)) {
        player.bufferAction?.('dodge');
      } else {
        this.dodgeQueued = true;
      }
    } else if (action === 'special') {
      if (player && player.specialCooldown > 0 && player.specialCooldown <= 240) {
        player.bufferAction?.('special');
      } else {
        this.scene.specialAttack();
      }
    }
    else if (action === 'shout') this.scene.shout?.();
    else if (action === 'equip') this.scene.toggleEquipment?.();
    else if (action === 'bestiary') this.scene.toggleBestiary?.();
    else if (action === 'achievements') this.scene.toggleAchievements?.();
    else if (action === 'mount') {
      if (this.scene.companions?.state?.mounted) this.scene.companions.action('mount');
      else this.scene.companions?.summonMount?.();
    } else if (action === 'recall') this.scene.recallToCamp?.();
    else if (action?.startsWith('skill-')) {
      const slot = Number(action.slice(6));
      if (Number.isInteger(slot)) {
        if (typeof this.scene.activeSkills?.cast === 'function') this.scene.activeSkills.cast(slot);
        else this.scene.activeSkills?.castSlot?.(slot);
      }
    }
    else if (action === 'map') this.scene.worldMap.toggle();
    else if (action === 'bag') this.scene.toggleBackpack();
    else if (action === 'journal') this.scene.toggleJournal();
    else if (action === 'camp') this.scene.toggleCampMenu();
    else if (action === 'fullscreen') this.toggleFullscreen();
  }

  consumeDodge() {
    const queued = this.dodgeQueued;
    this.dodgeQueued = false;
    return queued;
  }

  toggleFullscreen() {
    const doc = document;
    if (doc.fullscreenElement) {
      doc.exitFullscreen?.();
      return;
    }
    const request = doc.documentElement.requestFullscreen?.({ navigationUI: 'hide' });
    request?.then?.(() => screen.orientation?.lock?.('landscape').catch(() => {})).catch?.(() => {
      this.scene.ui?.showMessage('Tela cheia não disponível neste navegador.');
    });
    if (!request) this.scene.ui?.showMessage('No iPhone: Compartilhar → Adicionar à Tela de Início.');
  }

  onStickDown(event) {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (this.stickPointer !== null) return;
    event.preventDefault();
    this.scene.audio?.unlock();
    this.stickPointer = event.pointerId;
    try { this.zone.setPointerCapture?.(event.pointerId); } catch {}
    const rect = this.zone.getBoundingClientRect();
    const half = this.base.offsetWidth / 2 || 56;
    const x = Math.min(Math.max(event.clientX - rect.left, half), rect.width - half);
    const y = Math.min(Math.max(event.clientY - rect.top, half), rect.height - half);
    this.origin = { x: rect.left + x, y: rect.top + y };
    this.base.style.left = `${x - half}px`;
    this.base.style.top = `${y - half}px`;
    this.base.style.bottom = 'auto';
    this.base.classList.add('is-active');
    this.onStickMove(event);
  }

  onStickMove(event) {
    if (event.pointerId !== this.stickPointer || !this.origin) return;
    const result = stickVector(event.clientX - this.origin.x, event.clientY - this.origin.y, this.stickRadius);
    this.vector = { x: result.x, y: result.y };
    this.knob.style.transform = `translate(${Math.round(result.knobX)}px, ${Math.round(result.knobY)}px)`;
    this.base.classList.toggle('is-engaged', result.x !== 0 || result.y !== 0);
  }

  onStickUp(event) {
    if (event.pointerId !== this.stickPointer) return;
    this.resetStick();
  }

  resetStick() {
    this.stickPointer = null;
    this.origin = null;
    this.vector = { x: 0, y: 0 };
    if (this.knob) this.knob.style.transform = '';
    if (this.base) {
      this.base.style.left = '';
      this.base.style.top = '';
      this.base.style.bottom = '';
      this.base.classList.remove('is-active', 'is-engaged');
    }
  }

  /** Aplica feedback visual de recarga/vigor no botão mobile apenas quando o estado muda (zero churn de DOM). */
  syncActionButton(button, defaultLabel, state, cacheKey) {
    if (!button) return;
    const key = `${state.cooling ? 1 : 0}|${state.lowStamina ? 1 : 0}|${state.labelSuffix}`;
    if (this[cacheKey] === key) return;
    this[cacheKey] = key;
    button.classList.toggle('is-cooling', state.cooling);
    button.classList.toggle('is-low-stamina', state.lowStamina);
    button.classList.toggle('is-ready', state.ready);
    button.style.setProperty('--cd-pct', `${Math.round(state.progress * 100)}%`);
    button.style.opacity = state.cooling ? '0.58' : state.lowStamina ? '0.68' : '';
    button.textContent = state.cooling ? state.labelSuffix : defaultLabel;
  }

  // Chamado a cada quadro pela cena: esconde os controles quando um painel fullscreen está aberto.
  update({ hidden, nearCamp, campOpen }) {
    if (!this.enabled) return;
    const visible = !hidden;
    if (visible !== this.visible) {
      this.visible = visible;
      this.root.classList.toggle('is-hidden', !visible);
      this.mobileSkills?.classList.toggle('is-hidden', !visible);
      if (!visible) this.resetAllInputs();
    }
    const campVisible = Boolean(nearCamp || campOpen);
    if (campVisible !== this._lastCampVisible) {
      this._lastCampVisible = campVisible;
      this.campButton.hidden = !campVisible;
    }
    const campText = campOpen ? 'FECHAR' : 'ACAMP.';
    if (campText !== this._lastCampText) {
      this._lastCampText = campText;
      this.campButton.textContent = campText;
    }
    const player = this.scene.player;
    if (visible && player) {
      const dodgeCost = Math.round(COMBAT_CONFIG.dodgeStaminaCost * (this.scene.skills?.dodgeStaminaMultiplier?.() ?? 1));
      this.syncActionButton(this.dodgeButton, 'ESQUIVA', touchButtonReadiness({
        cooldownMs: player.dodgeCooldown ?? 0,
        maxCooldownMs: COMBAT_CONFIG.dodgeCooldownMs,
        stamina: player.stamina ?? 0,
        staminaCost: dodgeCost
      }), '_lastDodgeState');
      this.syncActionButton(this.specialButton, 'ESPECIAL', touchButtonReadiness({
        cooldownMs: player.specialCooldown ?? 0,
        maxCooldownMs: SPECIAL_COOLDOWN_MAX_MS,
        stamina: player.stamina ?? 0,
        staminaCost: COMBAT_CONFIG.specialStaminaCost
      }), '_lastSpecialState');
      // Botão de Fúria (Z) no celular: aparece brilhando quando a barra chega a 100%.
      if (this.shoutButton) {
        const shoutReady = (player.shoutCharge ?? 0) >= 100 && (player.shoutCooldown ?? 0) <= 0;
        if (shoutReady !== this._lastShoutReady) {
          this._lastShoutReady = shoutReady;
          this.shoutButton.hidden = !shoutReady;
          this.shoutButton.classList.toggle('is-ready', shoutReady);
        }
      }
    }
  }

  destroy() {
    this.layout?.destroy();
    this.resetAllInputs();
    for (const remove of this.listeners) remove();
    this.listeners = [];
    document.body.classList.remove('is-touch', 'stick-right');
  }
}
