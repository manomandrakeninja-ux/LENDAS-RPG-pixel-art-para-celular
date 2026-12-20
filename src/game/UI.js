import {isFurious} from './BossVisual.js';
import Phaser from 'phaser';
import { BUILDING_DEFS, DUNGEON_CONFIG } from '../data/buildings.js';
import { HARVEST_STRUCTURE_TYPES } from '../data/harvestStructures.js';
import { BOSS_CONFIG } from '../data/boss.js';
import { INVENTORY_CONFIG, RESOURCE_TYPES, WORLD } from './config.js';
import { drawIcon } from '../art/icons.js';
import { MAP_SCALE, MapRenderer } from './MapRenderer.js';
import { HOTKEY_ITEMS } from '../data/consumables.js';
import { quantizePixels } from '../art/palette.js';
import { OVERLAY_DEPTH } from './depths.js';
import { REGION_INFO, ROAD_SIGNS, VILLAGES, WORLD_STRUCTURES, roadAt, compass8 } from '../data/worldRegions.js';
import { WEATHER_ICONS } from '../data/weather.js';

const SKILL_LABELS = { chain:'Raio', nova:'Gelo', fireball:'Fogo', ward:'Muralha', heal:'Cura', burst:'Onda' };
const PICK_CLASS = { icon:'＋', name:'Classe' };
const POWER_BOOK = { icon:'📖', name:'Poderes' };

const TEXT_STYLE = {
  fontFamily: 'Press Start 2P',
  color: '#fff1ce',
  fontSize: '8px',
  stroke: '#0b0a10',
  strokeThickness: 2
};

export class GameUI {
  constructor(scene) {
    this.scene = scene;
    this.fixed = [];
    this.buildingMenuOpen = false;
    this.storeAllAvailable = false;
    this.messageTimer = null;
    this.worldAction = document.getElementById('world-action');
    this.gatherAction = document.getElementById('gather-action');
    const gather = () => { if (!this.scene.overlayBlocked()) this.scene.performContextAction(); };
    const gatherDown = (event) => {
      event.preventDefault();
      this.scene.audio?.unlock();
      this.gatherPointer = event.pointerId;
      this.scene.actionHeld = true;
      gather();
    };
    this.releaseGather = () => {
      this.scene.actionHeld = false;
      this.gatherPointer = null;
    };
    const cancelGather = () => { if (document.hidden) this.releaseGather(); };
    window.addEventListener('blur',this.releaseGather);
    document.addEventListener('visibilitychange',cancelGather);
    const gatherRelease = event => {
      if (event.pointerId === this.gatherPointer) {
        this.scene.actionHeld = false;
        this.gatherPointer = null;
      }
    };
    for (const type of ['pointerup','pointercancel','lostpointercapture']) window.addEventListener(type,gatherRelease);
    const gatherClick = (event) => { if (event.detail === 0) gather(); };
    this.gatherAction.addEventListener('pointerdown', gatherDown);
    this.gatherAction.addEventListener('click', gatherClick);
    this.gatherAction.addEventListener('pointerleave', gatherRelease);
    this.scene.events.once('shutdown', () => {
      window.removeEventListener('blur',this.releaseGather);
      document.removeEventListener('visibilitychange',cancelGather);
      this.gatherAction.removeEventListener('pointerdown', gatherDown);
      this.gatherAction.removeEventListener('click', gatherClick);
      this.gatherAction.removeEventListener('pointerleave', gatherRelease);
      for (const type of ['pointerup','pointercancel','lostpointercapture']) window.removeEventListener(type,gatherRelease);
    });
    this.storeAllAction = document.getElementById('store-all-action');
    this.bossHealth = document.getElementById('boss-health');
    this.bossHealthName = document.getElementById('boss-health-name');
    this.bossHealthValues = document.getElementById('boss-health-values');
    this.bossHealthFill = document.getElementById('boss-health-fill');
    this.bossBar = document.getElementById('boss-bar');
    this.bossBarName = document.getElementById('boss-bar-name');
    this.bossBarTitle = document.getElementById('boss-bar-title');
    this.bossBarPhase = document.getElementById('boss-bar-phase');
    this.bossBarValues = document.getElementById('boss-bar-values');
    this.bossBarTrail = document.getElementById('boss-bar-trail');
    this.bossBarFill = document.getElementById('boss-bar-fill');
    this.bossBarTrailPct = 100;
    this.lastBossRef = null;
    this.lastBossKey = '';
    this.lastBackpackFull = scene.inventory.isFull;
    this.metrics = this.getMetrics();
    this.domCache = {};
    this.lastShoutKey = '';
    this.lastCompassKey = '';
    this.rainDirty = false;
    this.worldAction.title = 'Segure para encadear golpes e carregar um ataque por 12 de vigor';
    const worldDown = (event) => {
      if (event.button !== 0 || this.scene.isUiPaused() || this.scene.overlayBlocked()) return;
      event.preventDefault();
      this.scene.attackPointer = event.pointerId;
      this.scene.heldSince = this.scene.time.now;
      if (event.isTrusted) {
        try { this.worldAction.setPointerCapture?.(event.pointerId); } catch { /* Soltura na janela continua ativa. */ }
      }
      // Com controles de toque ligados, o TouchControls já faz a ação no pointerdown.
      if (!this.scene.touch?.enabled && !this.scene.overlayBlocked()) this.scene.attackNearby();
    };
    const release = event => {
      if (event.pointerId === this.scene.attackPointer) this.scene.attackPointer = null;
    };
    const cancel = () => { this.scene.attackPointer = null; this.scene.attackKey = null; };
    cancel();
    window.addEventListener('blur', cancel);
    const worldClick = (event) => {
      // O toque/clique já agiu no pointerdown; aqui só vale teclado (Enter/Espaço no botão).
      if (event.detail === 0 && !this.scene.overlayBlocked()) this.scene.attackNearby();
    };
    const storeAllClick = () => this.scene.storeAllAtCamp();
    this.worldAction.addEventListener('pointerdown', worldDown);
    for (const type of ['pointerup', 'pointercancel']) window.addEventListener(type, release);
    this.worldAction.addEventListener('lostpointercapture', release);
    this.worldAction.addEventListener('click', worldClick);
    this.storeAllAction.addEventListener('click', storeAllClick);
    this.scene.events.once('shutdown', () => {
      this.worldAction?.removeEventListener('pointerdown', worldDown);
      window.removeEventListener('blur', cancel);
      this.worldAction?.removeEventListener('lostpointercapture', release);
      this.worldAction?.removeEventListener('click', worldClick);
      this.storeAllAction?.removeEventListener('click', storeAllClick);
      for (const type of ['pointerup', 'pointercancel']) window.removeEventListener(type, release);
      this.mapRenderer?.releaseWorldMapCanvases?.();
    });
    this.setupCameraCompass();
    this.setupMobileExtras();
    this.setupMobileSkills();
    this.ensureResourceIconTextures();
    this.ensureCoinIconTexture();
    this.makeHud();
  }

  /** Conecta o widget de bússola/ângulo de câmera (#camera-compass) aos eventos do CameraRig. */
  setupCameraCompass() {
    this.cameraCompass = document.getElementById('camera-compass');
    this.cameraLeftBtn = document.getElementById('camera-rotate-left');
    this.cameraRightBtn = document.getElementById('camera-rotate-right');
    this.cameraResetBtn = document.getElementById('camera-reset');
    this.cameraNeedle = document.getElementById('camera-compass-needle');
    this.cameraDegLabel = document.getElementById('camera-compass-deg');
    this.cameraAngleDeg = 0;
    if (!this.cameraCompass) return;

    const stop = (event) => event.stopPropagation();
    const rotate = (deg) => {
      this.scene.audio?.unlock?.();
      window.dispatchEvent(new CustomEvent('lendas:camera-rotate', { detail: { deg } }));
    };
    const reset = () => {
      this.scene.audio?.unlock?.();
      window.dispatchEvent(new CustomEvent('lendas:camera-reset'));
    };

    const bindTap = (el, fn) => {
      if (!el) return () => {};
      const onPointerDown = (event) => {
        event.preventDefault();
        event.stopPropagation();
        fn();
      };
      const onClick = (event) => {
        event.stopPropagation();
        if (event.detail === 0) fn();
      };
      el.addEventListener('pointerdown', onPointerDown);
      el.addEventListener('click', onClick);
      return () => {
        el.removeEventListener('pointerdown', onPointerDown);
        el.removeEventListener('click', onClick);
      };
    };

    const unbindLeft = bindTap(this.cameraLeftBtn, () => rotate(-45));
    const unbindRight = bindTap(this.cameraRightBtn, () => rotate(45));
    const unbindReset = bindTap(this.cameraResetBtn, reset);
    for (const type of ['pointerdown', 'mousedown', 'touchstart']) {
      this.cameraCompass.addEventListener(type, stop);
    }

    const formatAngle = (deg) => {
      const norm = ((Math.round(deg) % 360) + 360) % 360;
      return `${norm}°`;
    };

    this.cameraNeedleDeg = 0;
    const updateAngleUi = (deg) => {
      const norm = ((Number(deg) || 0) % 360 + 360) % 360;
      const prevNorm = ((this.cameraNeedleDeg % 360) + 360) % 360;
      const delta = ((norm - prevNorm + 540) % 360) - 180;
      this.cameraNeedleDeg += delta;
      this.cameraAngleDeg = norm;
      const rotated = norm > 1 && norm < 359;
      if (this.cameraNeedle) this.cameraNeedle.style.transform = `rotate(${this.cameraNeedleDeg.toFixed(1)}deg)`;
      if (this.cameraDegLabel) this.cameraDegLabel.textContent = formatAngle(norm);
      if (this.cameraResetBtn) {
        this.cameraResetBtn.classList.toggle('is-rotated', rotated);
        this.cameraResetBtn.setAttribute('aria-label', rotated
          ? `Ângulo da câmera ${formatAngle(norm)} — tocar para voltar ao Norte`
          : 'Câmera no Norte (0°)');
      }
    };

    this.handleCameraAngle = (event) => {
      const deg = event?.detail?.targetDeg ?? event?.detail?.deg ?? 0;
      updateAngleUi(deg);
    };
    window.addEventListener('lendas:camera-angle', this.handleCameraAngle);
    updateAngleUi(this.scene.getCameraAngleDeg?.() ?? 0);

    this.scene.events.once('shutdown', () => {
      unbindLeft();
      unbindRight();
      unbindReset();
      for (const type of ['pointerdown', 'mousedown', 'touchstart']) {
        this.cameraCompass?.removeEventListener(type, stop);
      }
      window.removeEventListener('lendas:camera-angle', this.handleCameraAngle);
    });
  }

  /** Botão de Fúria (Z) no celular quando pronta + gaveta rápida (Equip, Bestiário, Conquistas, Montar, Recall). */
  setupMobileExtras() {
    this.touchFury = document.getElementById('touch-fury');
    this.mobileDrawer = document.getElementById('mobile-drawer');
    this.mobileDrawerToggle = document.getElementById('mobile-drawer-toggle');
    this.mobileDrawerItems = document.getElementById('mobile-drawer-items');
    this.drawerOpen = false;
    const stop = (event) => event.stopPropagation();

    const onFury = (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.scene.audio?.unlock?.();
      if (!this.scene.overlayBlocked()) this.scene.shout?.();
    };
    const onToggle = (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.scene.audio?.playClick?.();
      this.drawerOpen = !this.drawerOpen;
      if (this.mobileDrawerItems) this.mobileDrawerItems.hidden = !this.drawerOpen;
      this.mobileDrawerToggle?.setAttribute('aria-expanded', String(this.drawerOpen));
    };
    const onDrawerClick = (event) => {
      const btn = event.target.closest('button[data-drawer-action]');
      if (!btn) return;
      event.preventDefault();
      event.stopPropagation();
      this.scene.audio?.playClick?.();
      const action = btn.dataset.drawerAction;
      this.drawerOpen = false;
      if (this.mobileDrawerItems) this.mobileDrawerItems.hidden = true;
      this.mobileDrawerToggle?.setAttribute('aria-expanded', 'false');
      if (action === 'route') {
        this.scene.huntUI.setArrow(!this.scene.huntUI.arrowOn);
        this.scene.ui.showMessage(this.scene.huntUI.toggle.textContent);
      } else if (action === 'equipment') this.scene.equipmentPanel?.toggle?.();
      else if (action === 'bestiary') this.scene.bestiaryPanel?.toggle?.();
      else if (action === 'achievements') this.scene.achievements?.toggle?.();
      else if (action === 'mount') this.scene.companions?.summonMount?.();
      else if (action === 'recall') this.scene.recallCamp?.();
    };

    if (this.touchFury) {
      this.touchFury.addEventListener('pointerdown', onFury);
      for (const type of ['mousedown', 'touchstart']) this.touchFury.addEventListener(type, stop);
    }
    if (this.mobileDrawer) {
      this.mobileDrawerToggle?.addEventListener('pointerdown', onToggle);
      this.mobileDrawerItems?.addEventListener('click', onDrawerClick);
      for (const type of ['pointerdown', 'mousedown', 'touchstart']) this.mobileDrawer.addEventListener(type, stop);
    }
    this.scene.events.once('shutdown', () => {
      if (this.touchFury) {
        this.touchFury.removeEventListener('pointerdown', onFury);
        for (const type of ['mousedown', 'touchstart']) this.touchFury.removeEventListener(type, stop);
        this.touchFury.hidden = true;
      }
      if (this.mobileDrawer) {
        this.mobileDrawerToggle?.removeEventListener('pointerdown', onToggle);
        this.mobileDrawerItems?.removeEventListener('click', onDrawerClick);
        for (const type of ['pointerdown', 'mousedown', 'touchstart']) this.mobileDrawer.removeEventListener(type, stop);
        this.mobileDrawer.hidden = true;
      }
      if (this.bossBar) this.bossBar.hidden = true;
      document.body.classList.remove('has-boss-bar');
    });
  }

  // Uma só barra para o mouse, teclado e multitoque.
  setupMobileSkills() {
    this.mobileSkills = document.getElementById('mobile-skills');
    if (!this.mobileSkills) return;
    this.mobileSkills.innerHTML = ['6','7','8','9','−',''].map((key, index) => `
      <button type="button" class="mobile-skills__btn" data-skill-slot="${index}">
        <kbd aria-hidden="true">${key}</kbd>
        <span class="mobile-skills__icon" aria-hidden="true"></span>
        <span class="mobile-skills__name"></span>
        <span class="mobile-skills__cd" aria-hidden="true"></span>
        <span class="mobile-skills__cdtext" aria-hidden="true"></span>
      </button>`).join('');
    this.mobileSkillEls = [...this.mobileSkills.children].map((btn, index) => ({
      index, btn,
      icon: btn.querySelector('.mobile-skills__icon'),
      name: btn.querySelector('.mobile-skills__name'),
      cd: btn.querySelector('.mobile-skills__cd'),
      cdText: btn.querySelector('.mobile-skills__cdtext')
    }));
    const stop = (event) => event.stopPropagation();
    const cast = (event) => {
      const btn = event.target.closest('button[data-skill-slot]');
      if (!btn) return;
      event.preventDefault();
      event.stopPropagation();
      this.scene.audio?.unlock?.();
      const slot = Number(btn.dataset.skillSlot);
      if (this.scene.activeSkills?.castSlot) this.scene.activeSkills.castSlot(slot);
      else window.dispatchEvent(new CustomEvent('lendas:cast-skill', { detail: { slot } }));
    };
    // Com TouchControls ativo, o multi-touch pointerdown já é tratado lá sem duplicar o clique;
    // aqui escutamos click (teclado / acessibilidade / fallback sem TouchControls).
    this.mobileSkills.addEventListener('click', cast);
    for (const type of ['mousedown', 'touchstart']) this.mobileSkills.addEventListener(type, stop);
    this.scene.events.once('shutdown', () => {
      this.mobileSkills?.removeEventListener('click', cast);
      for (const type of ['mousedown', 'touchstart']) this.mobileSkills?.removeEventListener(type, stop);
      if (this.mobileSkills) this.mobileSkills.hidden = true;
    });
  }

  updateCharge(time) {
    const s=this.scene;
    const holding=!s.gear?.weapon?.thrown && (s.attackKey || s.attackPointer!=null) && s.settingsPanel?.settings.combatHold!=='combo';
    const step=holding ? Math.min(100,Math.floor((time-s.heldSince)/39)*5) : 0;
    if(!step || step<0) {
      if(this.meter && !this.meter.hidden)this.meter.hidden=true;
      return;
    }
    if(!this.meter) {
      const el=document.createElement('div');
      el.className='charge-meter';
      document.body.append(el);
      s.events.once('shutdown',()=>el.remove());
      this.meter=el;
    }
    this.meter.hidden=false;
    const vigor=s.player.stamina;
    const line=vigor<12?'Sem vigor para carga':vigor<34?'−12 vigor • sem reserva para esquiva':'Carga • −12 vigor';
    if(this.meter.textContent!==line)this.meter.textContent=line;
    if(this.chargeStep===step)return;
    this.chargeStep=step;
    this.meter.style.setProperty('--ready',step+'%');
  }

  updateMobileSkills(player, progression, modalOpen) {
    const system = this.scene.activeSkills;
    if (!this.mobileSkills || !system) return;
    const hide = modalOpen || this.scene.photoMode || this.scene.gameOver;
    if (this.mobileSkills.hidden !== !!hide) this.mobileSkills.hidden = !!hide;
    if (hide) return;
    const level = progression?.level ?? 1;
    const now = this.scene.time.now;
    const lesson = this.scene.vale?.trials.route?.number===1 && this.scene.settingsPanel?.settings.firstBar!=='full';
    if (this.lesson!==lesson) {
      this.lesson=lesson;
      document.body.classList.toggle('first-spark',lesson);
      this.mobileSkills.classList.toggle('teach-lightning',lesson);
    }
    if (this.powerLevel && level>this.powerLevel && (level===3 || level===5)) {
      const chosen=system.state.skillAt(level===3?0:1,level);
      this.scene.campaign.ui.toast(chosen.name+' • Troque no Diário → Poderes','gold');
    }
    this.powerLevel=level;
    for (const entry of this.mobileSkillEls) {
      const {index,btn} = entry;
      const skill = index === 5 ? POWER_BOOK : index === 4 ? system.classPowers.skill ?? PICK_CLASS : system.state.skillAt(index,level);
      const locked = level < (skill.unlockLevel ?? 1);
      const rem = index < 4 ? system.state.remainingMs(skill.id,now)
        : index === 4 ? Math.max(0,system.classPowers.readyAt-now) : 0;
      const sec = Math.ceil(rem/1000);
      const pct = rem ? Math.min(100,Math.ceil(rem/skill.cooldownMs*20)*5) : 0;
      const low = !locked && !rem && player.stamina < (skill.stamina ?? 0);
      if (entry.skill === skill && entry.locked === locked && entry.sec === sec && entry.pct === pct && entry.low === low) continue;
      Object.assign(entry,{skill,locked,sec,pct,low});
      const status = locked ? 'Nível ' + skill.unlockLevel : sec ? sec + ' s' : low ? 'Vigor insuficiente' : '';
      const hint = [skill.name,status,skill.stamina ? skill.stamina + ' vigor' : '',skill.desc].filter(Boolean).join(' • ');
      btn.setAttribute('aria-label',hint);
      btn.title = hint;
      entry.name.textContent = SKILL_LABELS[skill.id] ?? skill.name;
      entry.icon.textContent = locked ? 'Nv ' + skill.unlockLevel : skill.icon;
      btn.classList.toggle('is-locked',locked);
      btn.classList.toggle('is-cooldown',rem > 0);
      btn.classList.toggle('is-low-stamina',low);
      entry.cd.style.height = pct + '%';
      entry.cdText.textContent = sec ? sec + 's' : '';
    }
  }

  // O menu do acampamento (tecla C) é a visão geral dentro do painel de prédios.
  get campOpen() {
    return this.scene.buildingMenu?.isOpen === true && this.scene.buildingMenu.building === 'camp';
  }

  getMetrics() {
    const { width, height } = this.scene.scale;
    const compact = width < 700 || height < 520;
    const portraitPhone = height > width && width <= 480;
    // Celular: painel enxuto (só vida, XP, vigor e moedas), minimapa menor e sem dicas de teclado.
    const phone = Boolean(this.scene.touch?.enabled) && (height < 560 || width < 560);
    if (phone && portraitPhone) {
      return { compact: true, phone, portraitPhone, hudWidth: 192, hudHeight: 70, hudTop: 4, hudX: 102, mapSize: 104, barWidth: 138 };
    }
    if (phone) {
      return { compact: true, phone, portraitPhone: false, hudWidth: 206, hudHeight: 70, hudTop: 4, hudX: 109, mapSize: 116, barWidth: 152 };
    }
    return {
      compact,
      phone: false,
      portraitPhone,
      barWidth: compact ? 200 : 232,
      hudWidth: compact ? 270 : 304,
      hudHeight: 156,
      hudTop: 8,
      // Centro do fundo do HUD: sempre colado à esquerda, junto dos textos (x = 22).
      // Antes, em telas baixas (celular deitado), o fundo ia para o meio e cobria o personagem.
      hudX: compact ? 141 : 158,
      mapSize: compact ? 156 : 168
    };
  }

  /** Cria uma textura a partir de um ícone de src/art/icons.js. */
  iconTexture(key, name) {
    if (this.scene.textures.exists(key)) return;
    const pixels = drawIcon(name);
    const texture = this.scene.textures.createCanvas(key, pixels.width, pixels.height);
    texture.getContext().putImageData(new ImageData(quantizePixels(pixels).data, pixels.width, pixels.height), 0, 0);
    texture.setFilter(Phaser.Textures.FilterMode.NEAREST);
    texture.refresh();
  }

  ensureResourceIconTextures() {
    for (const definition of Object.values(RESOURCE_TYPES)) {
      if (definition.codeIcon) this.iconTexture(`resource-code-${definition.codeIcon}`, definition.codeIcon);
    }
    this.iconTexture('hud-backpack', 'backpack');
    this.iconTexture('hud-journal', 'journal');
    for (const seal of ['sealEarth', 'sealWater', 'sealWind', 'sealLight', 'sealFire']) this.iconTexture(`resource-code-${seal}`, seal);
  }

  /** Enchimentos das barras do HUD: 1 px de largura, esticados na horizontal (degradê + brilho no topo). */
  ensureBarTextures() {
    const fills = {
      'hud-fill-health': ['#ffb4a8', '#f5555d', '#e0333c', '#c42430', '#a41d2a', '#891e2b', '#6e1824', '#571c27'],
      'hud-fill-trail': ['#ffe6b0', '#f6ca9f', '#edab50', '#e69c69', '#d0885a', '#bf6f4a', '#a8603e', '#8a4836'],
      'hud-fill-xp': ['#fdd2ed', '#ca52c9', '#93388f', '#622461'],
      'hud-fill-stamina': ['#ffeb57', '#ffc825', '#edab50', '#8a4836']
    };
    for (const [key, colors] of Object.entries(fills)) {
      if (this.scene.textures.exists(key)) continue;
      const texture = this.scene.textures.createCanvas(key, 1, colors.length);
      const context = texture.getContext();
      colors.forEach((color, y) => { context.fillStyle = color; context.fillRect(0, y, 1, 1); });
      texture.setFilter(Phaser.Textures.FilterMode.NEAREST);
      texture.refresh();
    }
  }

  ensureCoinIconTexture() {
    this.iconTexture('coin-hud-icon', 'coin');
  }

  text(x, y, content, style = {}) {
    const item = this.scene.add.text(x, y, content, { ...TEXT_STYLE, ...style })
      .setScrollFactor(0).setDepth(OVERLAY_DEPTH + 5000);
    this.fixed.push(item);
    return item;
  }

  makeHud() {
    const { width } = this.scene.scale;
    // Chuva em dias chuvosos (afeta a irrigação da Fazenda nível 6+): riscos em pixel por cima do mundo.
    this.rain = this.scene.add.graphics().setScrollFactor(0).setDepth(OVERLAY_DEPTH + 4990);
    this.rainDrops = Array.from({ length: 90 }, () => ({
      x: Math.random() * 1600,
      y: Math.random() * 1000,
      speed: 7 + Math.random() * 5,
      length: 6 + Math.floor(Math.random() * 6)
    }));
    this.fixed.push(this.rain);
    this.hudBg = this.scene.add.nineslice(
      this.metrics.hudX,
      this.metrics.hudTop + this.metrics.hudHeight / 2,
      'ui-panel',
      undefined,
      this.metrics.hudWidth,
      this.metrics.hudHeight,
      16,
      16,
      16,
      16
    ).setScrollFactor(0).setDepth(OVERLAY_DEPTH + 4999);
    this.fixed.push(this.hudBg);
    this.ensureBarTextures();
    const at = OVERLAY_DEPTH + 5000;
    const image = (key, depth = at) => this.scene.add.image(0, 0, key).setOrigin(0).setScrollFactor(0).setDepth(depth);
    const icon = (key) => this.scene.add.image(0, 0, key).setScrollFactor(0).setDepth(at + 2);
    this.healthIcon = icon('ui-icon-heart');
    this.healthLabel = this.text(22, 18, '', { fontSize: '8px' });
    this.defenseIcon = icon('ui-icon-shield');
    this.defenseLabel = this.text(0, 0, '', { fontSize: '8px', color: '#c7d6e6' });
    // Barras: calha afundada com fio de bronze; enchimento em degradê com brilho em cima.
    this.healthBar = this.scene.add.nineslice(0, 0, 'ui-slot', undefined, 100, 14, 4, 4, 4, 4)
      .setOrigin(0).setScrollFactor(0).setDepth(at);
    this.healthTrail = image('hud-fill-trail', at + 0.5);
    this.healthFill = image('hud-fill-health', at + 1);
    this.healthShine = this.scene.add.rectangle(0, 0, 4, 1, 0xfff0d0)
      .setOrigin(0).setScrollFactor(0).setDepth(at + 2).setAlpha(0.55);
    this.staminaBar = this.scene.add.nineslice(0, 0, 'ui-slot', undefined, 100, 8, 3, 3, 3, 3)
      .setOrigin(0).setScrollFactor(0).setDepth(at);
    this.staminaFill = image('hud-fill-stamina', at + 1);
    this.staminaIcon = icon('ui-icon-stamina');
    this.xpLabel = this.text(22, 78, '', { fontSize: '8px', color: '#e0cdf6' });
    this.xpBar = this.scene.add.nineslice(0, 0, 'ui-slot', undefined, 100, 8, 3, 3, 3, 3)
      .setOrigin(0).setScrollFactor(0).setDepth(at);
    this.xpFill = image('hud-fill-xp', at + 1);
    this.xpIcon = icon('ui-icon-star');
    this.fixed.push(
      this.healthIcon,
      this.defenseIcon,
      this.healthBar,
      this.healthTrail,
      this.healthFill,
      this.healthShine,
      this.staminaBar,
      this.staminaFill,
      this.staminaIcon,
      this.xpBar,
      this.xpFill,
      this.xpIcon
    );
    this.makeQuickBar();
    this.dayLabel = this.text(22, 98, '', { fontSize: '8px' });
    this.coinIcon = this.scene.add.image(28, 124, 'ui-icon-coin')
      .setDisplaySize(16, 16)
      .setScrollFactor(0)
      .setDepth(OVERLAY_DEPTH + 5001);
    this.coinLabel = this.text(42, 120, '', { fontSize: '8px', color: '#ffe987' });
    this.statusLabel = this.text(22, 140, '', { fontSize: '8px', color: '#9fe0ff' });
    // Ferro e carvão ficam sempre visíveis (mochila + armazém), com ícones próprios.
    this.oreCounters = ['iron', 'coal'].map((type, index) => {
      const x = 160 + index * 56;
      const icon = this.scene.add.image(x, 124, `resource-code-${type}`)
        .setDisplaySize(16, 16)
        .setScrollFactor(0)
        .setDepth(OVERLAY_DEPTH + 5001);
      this.fixed.push(icon);
      const label = this.text(x + 12, 120, '', { fontSize: '8px', color: type === 'iron' ? '#d7e0e4' : '#a9adb1' });
      return { type, icon, label };
    });
    this.fixed.push(this.coinIcon);
    this.layoutQuickBar();
    this.hint = this.text(22, this.scene.scale.height - 34, '', {
      fontSize: '8px', backgroundColor: '#14161ee0', color: '#efe2c2', padding: { x: 8, y: 5 }
    }).setScrollFactor(0);
    this.hint.setDepth(OVERLAY_DEPTH + 5000);
    this.layoutHint();

    // Bússola do objetivo rastreado: seta no topo da tela apontando para a missão ativa.
    this.compass = this.scene.add.graphics().setScrollFactor(0).setDepth(OVERLAY_DEPTH + 5002);
    this.compassText = this.text(0, 0, '', {
      fontSize: '7px', color: '#ffd76b', stroke: '#0b0a10', strokeThickness: 3
    }).setOrigin(0.5).setScrollFactor(0);
    this.compassText.setDepth(OVERLAY_DEPTH + 5003);
    this.fixed.push(this.compass, this.compassText);

    // Barra de Fúria do Grito (Z): fica fina logo abaixo do HUD.
    this.shoutBar = this.scene.add.graphics().setScrollFactor(0).setDepth(OVERLAY_DEPTH + 5002);
    this.shoutLabel = this.text(0, 0, '', {
      fontSize: '7px', color: '#c99ad8', stroke: '#0b0a10', strokeThickness: 3
    }).setOrigin(0.5).setScrollFactor(0);
    this.shoutLabel.setDepth(OVERLAY_DEPTH + 5003);
    this.fixed.push(this.shoutBar, this.shoutLabel);

    this.mapX = width - this.metrics.mapSize / 2 - 12;
    this.mapY = 91;
    this.mapBg = this.scene.add.nineslice(
      this.mapX,
      this.mapY,
      'ui-panel',
      undefined,
      this.metrics.mapSize,
      this.metrics.mapSize,
      16,
      16,
      16,
      16
    ).setScrollFactor(0).setDepth(OVERLAY_DEPTH + 4999);
    this.mapLabel = this.text(this.mapX, 10, 'MAPA • M', {
      fontSize: '8px', color: '#f6ca9f', stroke: '#0b0a10', strokeThickness: 3
    }).setOrigin(0.5);
    this.mapRenderer = new MapRenderer(this.scene);
    this.minimapSize = this.metrics.mapSize - 24;
    if (this.scene.textures.exists('minimap-view')) this.scene.textures.remove('minimap-view');
    this.minimapTexture = this.scene.textures.createCanvas('minimap-view', 176, 176);
    this.minimapImage = this.scene.add.image(this.mapX, this.mapY, 'minimap-view')
      .setScrollFactor(0)
      .setDepth(OVERLAY_DEPTH + 5000);
    this.minimapTimer = 0;
    this.minimapStats = { rendered: false, kinds: [] };
    this.drawMapBase();
    this.fixed.push(this.mapBg, this.mapLabel, this.minimapImage);

    this.message = this.text(width / 2, this.messageY(), '', {
      fontSize: '8px', fontStyle: 'bold', align: 'center', backgroundColor: '#14161ee8',
      padding: { x: 12, y: 7 }, wordWrap: { width: Math.min(520, width - 32) }
    }).setOrigin(0.5).setAlpha(0);
    this.message.setDepth(OVERLAY_DEPTH + 5100);

    this.warning = this.text(width / 2, this.messageY() + 56, '', {
      fontSize: '8px', fontStyle: 'bold', align: 'center', color: '#ffe0a0',
      backgroundColor: '#4b2c27ee', padding: { x: 12, y: 8 }
    }).setOrigin(0.5).setVisible(false);
    this.warning.setDepth(OVERLAY_DEPTH + 5150);
  }

  /** Posição vertical dos avisos (longe da barra rápida, bússola da câmera e menu rápido no celular). */
  messageY() {
    if (this.metrics?.portraitPhone) return Math.min(290,this.scene.scale.height-332);
    if (this.metrics?.phone) return 152;
    return 120;
  }

  /**
   * Barra rápida abaixo do painel: botão da Mochila (abre o painel com todos os
   * itens), Comer (tecla 2) e Poção de vida (tecla 1).
   */
  makeQuickBar() {
    const make = (id, texture, frame, size, iconScale, key, label) => {
      const frameBg = this.scene.add.nineslice(0, 0, 'ui-slot', undefined, size, size, 6, 6, 6, 6)
        .setOrigin(0).setScrollFactor(0).setDepth(OVERLAY_DEPTH + 5000);
      const icon = this.scene.add.image(0, 0, texture, frame)
        .setScale(iconScale).setScrollFactor(0).setDepth(OVERLAY_DEPTH + 5001);
      const count = this.text(0, 0, '', { fontSize: '8px', color: '#fff1ce', stroke: '#140f14', strokeThickness: 3 })
        .setOrigin(1, 1).setDepth(OVERLAY_DEPTH + 5002);
      const keyLabel = this.text(0, 0, key, { fontSize: '8px', color: '#f4d88f', stroke: '#140f14', strokeThickness: 3 })
        .setOrigin(0, 0).setDepth(OVERLAY_DEPTH + 5002);
      const caption = this.text(0, 0, label, { fontSize: '8px', color: '#e9dcb8', stroke: '#140f14', strokeThickness: 3 })
        .setOrigin(0.5, 0).setDepth(OVERLAY_DEPTH + 5002);
      this.fixed.push(frameBg, icon);
      return { id, frameBg, icon, count, keyLabel, caption, size, x: 0, y: 0 };
    };
    this.quickButtons = [
      make('backpack', 'ui-icon-bag', undefined, 60, 2, 'B', 'MOCHILA'),
      make('eat', 'ui-icon-food', undefined, 48, 2, '2', 'COMER'),
      make('potion', 'ui-icon-potion', undefined, 48, 2, '1', 'POÇÃO'),
      make('journal', 'ui-icon-journal', undefined, 56, 2, 'L', 'DIÁRIO')
    ];
  }

  layoutQuickBar() {
    const top = this.metrics.hudTop + this.metrics.hudHeight + (this.metrics.phone ? 4 : 8);
    const compact = this.metrics.compact;
    // Em telas pequenas os botões encolhem para não encostar no minimapa.
    const sizes = compact
      ? { backpack: 52, eat: 40, potion: 40, journal: 40 }
      : { backpack: 60, eat: 48, potion: 48, journal: 56 };
    const iconScales = compact ? { backpack: 2, eat: 2, potion: 2, journal: 2 } : { backpack: 2, eat: 2, potion: 2, journal: 2 };
    const gap = compact ? 8 : 14;
    let x = 14;
    for (const button of this.quickButtons) {
      button.size = sizes[button.id];
      button.frameBg.setSize(button.size, button.size);
      button.icon.setScale(iconScales[button.id]);
      button.caption.setVisible(!compact);
      const y = top + (60 - button.size) / 2;
      button.x = x;
      button.y = y;
      button.frameBg.setPosition(x, y);
      button.icon.setPosition(x + button.size / 2, y + button.size / 2);
      button.count.setPosition(x + button.size - 4, y + button.size - 3);
      button.keyLabel.setPosition(x + 5, y + 5).setVisible(!this.scene.touch?.enabled);
      button.caption.setPosition(x + button.size / 2, top + 64);
      x += button.size + gap;
    }
  }

  /** Posiciona os textos e barras do painel de status (computador ou celular). */
  layoutHud() {
    const phone = this.metrics.phone;
    const top = this.metrics.hudTop;
    const panelLeft = this.metrics.hudX - this.metrics.hudWidth / 2;
    const left = panelLeft + (phone ? 16 : 18);
    const bar = this.metrics.barWidth;
    // Ícone à esquerda de cada barra; a barra começa depois dele.
    const barLeft = left + (phone ? 18 : 22);
    const rows = phone
      ? { label: top + 13, health: top + 26, xp: top + 43, stamina: top + 52 }
      : { label: top + 17, health: top + 32, xp: top + 52, stamina: top + 64 };
    this.healthIcon.setPosition(left + 8, rows.health + 7).setScale(phone ? 1 : 1.25);
    this.healthLabel.setPosition(phone ? left : barLeft, rows.label);
    this.healthBar.setPosition(barLeft, rows.health).setSize(bar + 4, 14);
    for (const item of [this.healthTrail, this.healthFill, this.healthShine]) item.setPosition(barLeft + 2, rows.health + 3);
    this.healthShine.setY(rows.health + 3);
    this.xpIcon.setPosition(left + 8, rows.xp + 4).setScale(phone ? 0.75 : 1);
    this.xpBar.setPosition(barLeft, rows.xp).setSize(bar + 4, 8);
    this.xpFill.setPosition(barLeft + 2, rows.xp + 2);
    this.staminaIcon.setPosition(left + 8, rows.stamina + 4).setScale(phone ? 0.75 : 1);
    this.staminaBar.setPosition(barLeft, rows.stamina).setSize(bar + 4, 8);
    this.staminaFill.setPosition(barLeft + 2, rows.stamina + 2);
    this.defenseIcon.setVisible(!phone).setPosition(barLeft + bar - 38, rows.label + 4);
    this.defenseLabel.setVisible(!phone).setPosition(barLeft + bar - 28, rows.label);
    // No celular as moedas ficam na linha da vida; dia, status, XP em texto e minérios somem.
    if (phone) {
      this.coinIcon.setPosition(barLeft + bar - 48, rows.label + 4);
      this.coinLabel.setPosition(barLeft + bar - 38, rows.label);
    } else {
      this.xpLabel.setPosition(left, top + 80);
      this.dayLabel.setPosition(left, top + 98);
      this.coinIcon.setPosition(left + 8, top + 121);
      this.coinLabel.setPosition(left + 20, top + 117);
      this.statusLabel.setPosition(left, top + 136);
    }
    for (const item of [this.xpLabel, this.dayLabel, this.statusLabel]) item?.setVisible(!phone);
    // O título identifica o minimapa no celular; sem ele o quadro parece um
    // painel vazio quando os botões de toque estão recolhidos.
    this.mapLabel.setVisible(true).setFontSize(phone ? '6px' : '8px');
    (this.oreCounters ?? []).forEach((counter, index) => {
      counter.icon.setVisible(!phone).setPosition(left + 138 + index * 58, top + 121);
      counter.label.setVisible(!phone).setPosition(left + 150 + index * 58, top + 117);
    });
  }

  /** O ponto (x, y) da tela está sobre o minimapa? */
  minimapAt(x, y) {
    const half = this.metrics.mapSize / 2;
    return Math.abs(x - this.mapX) <= half && Math.abs(y - this.mapY) <= half;
  }

  /** Botão da barra rápida na posição de tela (x, y), ou null. */
  quickButtonAt(x, y) {
    return this.quickButtons.find((button) =>
      x >= button.x && x <= button.x + button.size && y >= button.y && y <= button.y + button.size)?.id ?? null;
  }

  layoutHint() {
    const { width, height } = this.scene.scale;
    if (this.scene.touch?.enabled) {
      this.hint.setWordWrapWidth(Math.max(200, width - 32), true);
      this.hint.setOrigin(0.5, 0).setPosition(width / 2, height - 96);
    } else {
      // No PC, centraliza na faixa livre entre #store-all-action (esquerda) e #gather-action/#world-action (direita).
      const leftBound = width >= 900 ? 196 : 176;
      const rightBound = width >= 900 ? width - 392 : width - 344;
      const span = Math.max(220, rightBound - leftBound);
      const cx = rightBound > leftBound + 200 ? Math.round((leftBound + rightBound) / 2) : Math.round(width / 2);
      this.hint.setWordWrapWidth(span - 16, true);
      this.hint.setOrigin(0.5, 1).setPosition(cx, height - 18);
    }
  }

  /** Ajusta o recorte do minimapa ao tamanho atual da moldura. */
  drawMapBase() {
    this.minimapSize = this.metrics.mapSize - 24;
    this.minimapImage.setPosition(this.mapX, this.mapY);
    this.minimapImage.setCrop(0, 0, this.minimapSize, this.minimapSize);
    this.minimapImage.setDisplayOrigin(this.minimapSize / 2, this.minimapSize / 2);
    this.minimapTimer = 0;
  }

  resize() {
    const { width } = this.scene.scale;
    this.metrics = this.getMetrics();
    this.hudBg.setSize(this.metrics.hudWidth, this.metrics.hudHeight)
      .setPosition(this.metrics.hudX, this.metrics.hudTop + this.metrics.hudHeight / 2);
    this.layoutHud();
    this.layoutQuickBar();
    this.mapX = width - this.metrics.mapSize / 2 - 12;
    this.mapY = this.metrics.phone ? 10 + this.metrics.mapSize / 2 : 91;
    this.mapBg.setSize(this.metrics.mapSize, this.metrics.mapSize).setPosition(this.mapX, this.mapY);
    const quick = this.quickButtons.reduce((bottom, button) => Math.max(bottom, button.y + button.size), 0);
    const rootStyle = document.documentElement.style;
    rootStyle.setProperty('--minimap-bottom', `${Math.round(this.mapY + this.metrics.mapSize / 2 + 8)}px`);
    rootStyle.setProperty('--minimap-width', `${Math.round(this.metrics.mapSize + 12)}px`);
    rootStyle.setProperty('--quickbar-bottom', `${Math.round(quick + (this.metrics.compact ? 8 : 26))}px`);
    document.body.classList.toggle('is-phone', this.metrics.phone);
    document.body.classList.toggle('is-portrait-phone', Boolean(this.metrics.portraitPhone));
    this.mapLabel.setPosition(this.mapX, 10).setText(this.scene.touch?.enabled ? 'MAPA' : 'MAPA • M');
    this.drawMapBase();
    this.layoutHint();
    const msgY = this.messageY();
    this.message.setPosition(width / 2, msgY);
    this.message.setWordWrapWidth(Math.min(520, width - 32));
    this.warning.setPosition(width / 2, msgY + 56);
    this.lastShoutKey = '';
    this.lastCompassKey = '';
  }

  update(player, inventory, progression, economy, camp, time, nearestResource, nearestStructure, nearestBackpack, nearestEnemy, isNearCamp, enemies, world, storeAllAvailable = false) {
    const phone = this.metrics.phone;
    const barWidth = this.metrics.barWidth;
    this.healthLabel.setText(phone
      ? `VIDA ${Math.ceil(player.health)}/${player.maxHealth}`
      : `VIDA  ${Math.ceil(player.health)} / ${player.maxHealth}`);
    this.defenseLabel.setText(`${player.defense}`);
    const healthWidth = Math.max(0, Math.round((barWidth * (player.health / player.maxHealth)) / 2) * 2);
    const staminaWidth = Math.max(0, Math.round((barWidth * (player.stamina / 100)) / 2) * 2);
    this.healthFill.setDisplaySize(healthWidth, 8);
    // Rastro claro: desce devagar até a vida atual (mostra o dano levado).
    this.trailWidth = Math.max(healthWidth, (this.trailWidth ?? healthWidth) - 1.5);
    this.healthTrail.setDisplaySize(this.trailWidth, 8);
    // Brilho que corre pela barra de vida a cada poucos segundos.
    const sweep = (this.scene.time.now % 3200) / 3200;
    this.healthShine.setVisible(healthWidth > 8 && sweep < 0.5)
      .setDisplaySize(Math.min(14, healthWidth), 1)
      .setX(this.healthFill.x + sweep * 2 * Math.max(0, healthWidth - 14));
    this.staminaFill.setDisplaySize(staminaWidth, 4);
    const star = progression.rebirths > 0 ? `\u2605${progression.rebirths} ` : '';
    this.xpLabel.setText(progression.xpToNext === 0
      ? `${star}NÍVEL ${progression.level} • XP MÁXIMO`
      : `${star}NÍVEL ${progression.level} • XP ${progression.xp}/${progression.xpToNext}`);
    this.xpFill.setDisplaySize(Math.max(0, Math.round(barWidth * progression.xpRatio)), 4);
    this.coinLabel.setText(phone ? String(economy.coins) : `${economy.coins} MOEDAS`);
    for (const counter of this.oreCounters) {
      counter.label.setText(String((inventory.items[counter.type] ?? 0) + (camp?.storage?.[counter.type] ?? 0)));
    }
    const edible = HOTKEY_ITEMS[2].reduce((sum, type) => sum + (inventory.items[type] ?? 0), 0);
    const potions = inventory.items.potion ?? 0;
    for (const button of this.quickButtons) {
      if (button.id === 'journal') {
        const campaign = this.scene.campaign?.state;
        button.count.setText(campaign ? `${campaign.completedCount}` : '');
      } else if (button.id === 'backpack') {
        button.count.setText(`${inventory.usedSlots}/${inventory.maxSlots}`)
          .setColor(inventory.isFull ? '#ff9f8a' : '#fff1ce');
      } else {
        const amount = button.id === 'eat' ? edible : potions;
        button.count.setText(String(amount));
        button.icon.setAlpha(amount > 0 ? 1 : 0.35);
      }
    }
    this.scene.backpackPanel?.refresh();
    if (inventory.isFull && !this.lastBackpackFull) {
      this.showMessage(INVENTORY_CONFIG.fullMessage);
    }
    this.lastBackpackFull = inventory.isFull;
    this.dayLabel.setText(`DIA ${time.dayCount ?? 1} • ${time.isNight ? 'NOITE' : 'DIA'} • ${time.label} • ATQ ${player.attack}`);

    this.warning.setVisible(Boolean(time.warningActive));
    if (time.warningActive) {
      this.warning.setText(`A NOITE CHEGA EM ${time.secondsUntilNight ?? 0}s  •  ${this.scene.touch?.enabled ? "Casa • Dormir" : "N no acampamento para dormir"}`);
    }

    // Missões primeiro; depois cavernas, escadas, portos e baús do mundo grande.
    const hero = this.scene.player;
    const fighting = Boolean(this.scene.vale?.boss.boss || this.scene.arena?.active || nearestEnemy || this.scene.time.now - (this.scene.lastPlayerDamageAt ?? -Infinity) < 2000);
    if (this.fighting !== fighting) {
      this.fighting = fighting;
      document.body.classList.toggle('in-battle', fighting);
    }
    const free = hero && !nearestStructure && !nearestResource && !nearestBackpack;
    const spot = free && this.scene.fishing?.nearest(hero);
    const contextLabel = !free ? '' : this.scene.incidents?.nearby(hero) ? 'Socorrer'
      : this.scene.waylights?.nearestUnlit(hero.x, hero.y) ? 'Acender farol'
      : spot ? (spot.state === 'bite' ? 'Fisgar!' : spot.state === 'waiting' ? 'Aguarde' : 'Pescar') : '';
    const questTarget = this.scene.vale?.action ?? this.scene.campaign?.nearestInteraction() ??
      (hero && this.scene.camp?.nearestPlazaNpc?.(hero.x, hero.y) ? { label: 'Conversar' } : null) ??
      (contextLabel ? {label:contextLabel} : null) ??
      (hero ? this.scene.regionWorld?.nearestFeature(hero.x, hero.y) : null) ?? null;
    const mines = (resource) => Boolean(resource?.definition?.requiresPickaxe) || resource?.type === 'stone';
    let hint = 'WASD mover   •   M mapa   •   Clique / J atacar   •   Espaço esquivar   •   Q especial';
    if (questTarget) {
      hint = `E  •  ${questTarget.label}`;
    } else if (nearestStructure) {
      const definition = HARVEST_STRUCTURE_TYPES[nearestStructure.type];
      hint = `E  •  ${definition.requiresPickaxe ? 'Minerar' : 'Coletar'} ${definition.label}`;
    } else if (nearestResource) hint = `E  •  ${mines(nearestResource) ? 'Minerar' : 'Coletar'} ${RESOURCE_TYPES[nearestResource.type].label}`;
    else if (nearestBackpack) hint = nearestBackpack.kind === 'chest' ? 'E  •  Abrir baú do monstro' : 'E  •  Recuperar mochila de morte';
    else if (isNearCamp) {
      hint = time.isNight
        ? 'C  •  Abrir acampamento   |   F  •  Dormir / pular a noite   |   M  •  Mapa'
        : 'C  •  Abrir acampamento   |   F  •  Descansar / salvar   |   M  •  Mapa';
    } else if (nearestEnemy) hint = 'J ou clique  •  Atacar   |   Q  •  Golpe especial';
    if (this.scene.touch?.enabled) {
      // No celular o botão de ação já mostra o que fazer; a dica só aparece no acampamento.
      hint = questTarget
        ? questTarget.label
        : isNearCamp && !nearestStructure && !nearestResource && !nearestBackpack
          ? 'Toque num prédio para abrir  •  ACAMP. para a visão geral'
          : '';
    }
    if (phone) hint = '';
    this.hint.setText(hint).setVisible(hint !== '');
    const setDomProp = (key, el, prop, value) => {
      if (!el || this.domCache[key] === value) return;
      this.domCache[key] = value;
      el[prop] = value;
    };
    setDomProp('worldHidden', this.worldAction, 'hidden', this.buildingMenuOpen);
    setDomProp('gatherHidden', this.gatherAction, 'hidden', this.buildingMenuOpen);
    if (this.cameraCompass) {
      const hideCompass = this.buildingMenuOpen || Boolean(this.scene.worldMap?.isOpen);
      setDomProp('compassHidden', this.cameraCompass, 'hidden', hideCompass);
    }
    const touchOn = Boolean(this.scene.touch?.enabled);
    const modalOpen = this.buildingMenuOpen || this.scene.isUiPaused();
    if (this.touchFury) {
      const furyReady = touchOn && !modalOpen && (player.shoutCharge ?? 0) >= 100 && (player.shoutCooldown ?? 0) <= 0;
      setDomProp('touchFuryHidden', this.touchFury, 'hidden', !furyReady);
    }
    if (this.mobileDrawer) {
      setDomProp('mobileDrawerHidden', this.mobileDrawer, 'hidden', !touchOn || modalOpen);
      if (modalOpen && this.drawerOpen) {
        this.drawerOpen = false;
        if (this.mobileDrawerItems) this.mobileDrawerItems.hidden = true;
        this.mobileDrawerToggle?.setAttribute('aria-expanded', 'false');
      }
    }
    this.storeAllAvailable = storeAllAvailable;
    const hideStoreAll = !storeAllAvailable || modalOpen ||
      (Boolean(this.scene.touch?.enabled) && inventory.total === 0);
    setDomProp('storeHidden', this.storeAllAction, 'hidden', hideStoreAll);
    setDomProp('storeDisabled', this.storeAllAction, 'disabled', inventory.total === 0);
    setDomProp('storeText', this.storeAllAction, 'textContent', inventory.total > 0 ? 'GUARDAR TUDO' : 'MOCHILA VAZIA');
    setDomProp('worldText', this.worldAction, 'textContent', player.counterUntil > this.scene.time.now ? 'CONTRA-ATACAR' : 'ATACAR');
    const gatherText = questTarget
      ? questTarget.label.split(' ')[0].toUpperCase()
      : nearestStructure
      ? `${HARVEST_STRUCTURE_TYPES[nearestStructure.type].requiresPickaxe ? 'MINERAR' : 'COLETAR'} ${HARVEST_STRUCTURE_TYPES[nearestStructure.type].label.toUpperCase()}`
      : nearestResource
        ? `${mines(nearestResource) ? 'MINERAR' : 'COLETAR'} ${RESOURCE_TYPES[nearestResource.type].label.toUpperCase()}`
        : nearestBackpack
          ? (nearestBackpack.kind === 'chest' ? 'ABRIR BAÚ' : 'RECUPERAR MOCHILA')
          : 'COLETAR / MINERAR';
    setDomProp('gatherText', this.gatherAction, 'textContent', this.metrics.portraitPhone ? gatherText.split(' ')[0].replace('RECUPERAR','PEGAR') : gatherText);

    this.updateMobileSkills(player, progression, modalOpen);
    this.statusLabel.setText(this.statusText(time));
    this.updateCompass(player);
    this.updateShoutBar();
    this.updateRain(this.scene.weather);
    this.minimapTimer -= this.scene.game.loop.delta;
    if (this.minimapTimer <= 0) {
      this.minimapTimer = 120;
      this.renderMinimap(player, camp, enemies);
    }
  }

  /** Bússola: seta no topo da tela apontando para o objetivo da missão rastreada, com distância. */
  updateCompass(player) {
    const target = this.scene.campaign?.trackedTarget?.();
    const g = this.compass;
    if (!target || !player || !player.x || !this.scene.huntUI?.arrowOn || this.metrics.portraitPhone) {
      if (this.lastCompassKey !== '') {
        g.clear();
        this.compassText.setText('');
        this.lastCompassKey = '';
      }
      return;
    }
    const { width } = this.scene.scale;
    const bossOpen = (this.bossBar && !this.bossBar.hidden) || (this.bossHealth && !this.bossHealth.hidden);
    const cx = width / 2;
    const cy = (bossOpen ? 104 : (this.metrics.phone ? 42 : 48));
    const dx = target.x - player.x;
    const dy = target.y - player.y;
    const dist = Math.hypot(dx, dy);
    // Compensa a rotação da câmera para a seta apontar sempre na direção real da tela.
    const angle = Math.atan2(dy, dx) + (this.scene.cameras.main.rotation || 0);
    const meters = Math.max(0, Math.round((dist / WORLD.tileSize) * 10));
    let label = `${(target.name ?? 'OBJETIVO').toUpperCase()} • ${meters} m`;
    // Na estrada, a bússola também aponta para a placa mais próxima (dica de direção).
    const roadHint = this.metrics.phone ? null : this.roadSignHint(player);
    if (roadHint) label += `\n🪧 ${roadHint}`;
    const key = `${cx}|${cy}|${Math.round(angle * 30)}|${label}`;
    if (key === this.lastCompassKey) return;
    this.lastCompassKey = key;

    g.clear();
    g.fillStyle(0x14161e, 0.88);
    g.fillCircle(cx, cy, 13);
    g.lineStyle(2, 0xc9a76b, 1);
    g.strokeCircle(cx, cy, 13);
    g.fillStyle(0xffd76b, 1);
    g.beginPath();
    g.moveTo(cx + Math.cos(angle) * 9, cy + Math.sin(angle) * 9);
    g.lineTo(cx + Math.cos(angle + 2.6) * 6.5, cy + Math.sin(angle + 2.6) * 6.5);
    g.lineTo(cx + Math.cos(angle - 2.6) * 6.5, cy + Math.sin(angle - 2.6) * 6.5);
    g.closePath();
    g.fillPath();
    this.compassText.setText(label);
    this.compassText.setPosition(cx, cy + 22);
  }

  /** Placa de estrada mais próxima do herói: "<nome> • X m p/ o <direção>" ou null. */
  roadSignHint(player) {
    if (!player || !player.x || !roadAt(player.x, player.y)) return null;
    let best = null;
    let bestDist = 460;
    for (const sign of ROAD_SIGNS) {
      const d = Math.hypot(sign.x - player.x, sign.y - player.y);
      if (d < bestDist) { bestDist = d; best = sign; }
    }
    if (!best) return null;
    const meters = Math.max(10, Math.round((bestDist / WORLD.tileSize) * 10));
    const dir = compass8(best.x - player.x, best.y - player.y);
    return `${best.label} • ${meters} m p/ o ${dir}`;
  }

  /** Barra de Fúria (Grito, tecla Z): no topo central (longe da fogueira/centro da tela); dourada quando pronta. */
  updateShoutBar() {
    const g = this.shoutBar;
    const charge = this.scene.player?.shoutCharge ?? 0;
    const cooldown = this.scene.player?.shoutCooldown ?? 0;
    const { width } = this.scene.scale;
    // Em celular em pé / tela estreita com toque, o botão dedicado #touch-fury ("⚡ GRITO!") substitui a barra do topo.
    const bossOpen = (this.bossBar && !this.bossBar.hidden) || (this.bossHealth && !this.bossHealth.hidden);
    const hideOnMobile = this.metrics.portraitPhone || (Boolean(this.scene.touch?.enabled) && width < 560);
    if (hideOnMobile) {
      if (this.lastShoutKey !== 'hidden') {
        g.clear();
        this.shoutLabel.setVisible(false);
        this.lastShoutKey = 'hidden';
      }
      return;
    }
    const pct = Math.floor(Math.max(0, Math.min(100, charge)));
    const ready = charge >= 100 && cooldown <= 0;
    const w = this.metrics.phone ? 112 : Math.min(156, this.metrics.hudWidth);
    const x = Math.round(width / 2 - w / 2);
    const y = bossOpen ? 76 : (this.metrics.phone ? 8 : 12);
    const key = `${x}|${y}|${w}|${pct}|${ready ? 1 : 0}`;
    if (key === this.lastShoutKey) return;
    this.lastShoutKey = key;

    g.clear();
    g.fillStyle(0x14161e, 0.9);
    g.fillRect(x, y, w, 7);
    g.fillStyle(ready ? 0xffd76b : 0xb13f8f, 1);
    g.fillRect(x + 1, y + 1, Math.max(0, (w - 2) * (pct / 100)), 5);
    g.lineStyle(1, ready ? 0xffd76b : 0x7c5a9e, 1);
    g.strokeRect(x + 0.5, y + 0.5, w - 1, 6);
    this.shoutLabel.setVisible(true);
    this.shoutLabel.setText(ready
      ? (this.scene.touch?.enabled ? 'GRITO PRONTO!' : 'Z • GRITO PRONTO!')
      : `FÚRIA ${pct}%`);
    this.shoutLabel.setPosition(width / 2, y + 15);
    this.shoutLabel.setColor(ready ? '#ffd76b' : '#dec0ea');
  }

  /** Modo gráfico: quantidade de gotas de chuva. */
  setGraphics(profile) {
    this.rainLimit = profile.rainDrops ?? this.rainDrops.length;
  }

  /** Clima na tela: chuva, neve (gelo), poeira (deserto) ou cinzas (brasa), conforme a região. */
  updateRain(kind = this.scene.weather ?? 'rain') {
    const active = kind !== 'clear' && (this.scene.isRaining || kind === 'dust' || kind === 'ash');
    if (!active || this.buildingMenuOpen) {
      if (this.rainDirty) {
        this.rain.clear();
        this.rainDirty = false;
      }
      return;
    }
    this.rain.clear();
    this.rainDirty = true;
    const styles = {
      rain: { color: 0xa9d4ff, alpha: 0.45, drift: 0.25, speedMul: 1 },
      snow: { color: 0xffffff, alpha: 0.75, drift: 0.1, speedMul: 0.32 },
      dust: { color: 0xe8cf8a, alpha: 0.35, drift: -0.7, speedMul: 0.22 },
      ash: { color: 0x8a8a8a, alpha: 0.4, drift: 0.3, speedMul: 0.28 }
    };
    const style = styles[kind] ?? styles.rain;
    const { width, height } = this.scene.scale;
    this.rain.lineStyle(1, style.color, style.alpha);
    const count = Math.min(this.rainDrops.length, this.rainLimit ?? this.rainDrops.length);
    for (let index = 0; index < count; index += 1) {
      const drop = this.rainDrops[index];
      drop.y += drop.speed * style.speedMul;
      drop.x -= drop.speed * style.drift;
      if (drop.y > height) {
        drop.y = -drop.length;
        drop.x = Math.random() * (width + 80);
      }
      if (drop.x < -10) drop.x = width + Math.random() * 40;
      if (drop.x > width + 10) drop.x = -Math.random() * 40;
      this.rain.lineBetween(drop.x, drop.y, drop.x + drop.length * style.drift, drop.y + drop.length);
    }
  }

  statusText(time) {
    const parts = [];
    const raid = this.scene.raid;
    if (raid?.statusText) parts.push(raid.statusText);
    // Fase do dia com ícone (dia / crepúsculo / noite / amanhecer).
    const phase = this.scene.timeState?.phase;
    if (phase) parts.push({ day: '☀️ DIA', dusk: '🌆 CREPÚSCULO', night: '🌙 NOITE', dawn: '🌅 AMANHECER' }[phase] ?? phase.toUpperCase());
    const weather = this.scene.weather;
    if (weather && weather !== 'clear') {
      const icon = WEATHER_ICONS[weather] ?? '';
      parts.push(`${icon} ${({ rain: 'CHUVA', snow: 'NEVE', dust: 'POEIRA', ash: 'CINZAS' }[weather] ?? weather.toUpperCase())}`);
    }
    // Os buffs agora aparecem como ícones no painel de efeitos (EffectsPanel).
    return parts.join(' • ');
  }

  /**
   * Minimapa local: mostra o terreno ao redor do jogador (norte para cima), com
   * névoa de exploração, acampamento, moradores, locais de missão, mina,
   * masmorra, radar da torre e setas na borda para o acampamento e a missão rastreada.
   */
  renderMinimap(player = this.scene.player, camp = this.scene.camp, enemies = this.scene.enemies ?? []) {
    if (!player) return;
    const size = this.minimapSize;
    const context = this.minimapTexture.getContext();
    const renderer = this.mapRenderer;
    const span = 1100;
    const scale = size / span;
    const left = player.x - span / 2;
    const top = player.y - span / 2;
    const toX = (x) => (x - left) * scale;
    const toY = (y) => (y - top) * scale;
    const kinds = [];
    context.save();
    context.imageSmoothingEnabled = false;
    context.clearRect(0, 0, 176, 176);
    context.beginPath();
    context.rect(0, 0, size, size);
    context.clip();
    context.fillStyle = '#0b0f0d';
    context.fillRect(0, 0, size, size);
    renderer.drawMinimapTerrain(context, left, top, span, size);
    renderer.drawCamp(context, toX, toY, scale);
    renderer.drawNpcs(context, toX, toY, 2);
    // A névoa é informativa, não deve transformar o minimapa inteiro em um
    // retângulo preto em uma partida recém-carregada. Mantemos o terreno
    // visível por baixo e usamos a transparência para indicar o que ainda não
    // foi explorado.
    context.save();
    context.globalAlpha = 0.48;
    renderer.drawMinimapFog(context, left, top, span, size);
    context.restore();

    const inside = (x, y, margin = 0) => x >= -margin && y >= -margin && x <= size + margin && y <= size + margin;
    const mine = this.scene.harvestStructures?.state?.byType('mineMarker')?.[0];
    if (mine && inside(toX(mine.x), toY(mine.y), 4)) {
      kinds.push('mine');
      context.fillStyle = '#1b1b1f';
      context.fillRect(toX(mine.x) - 4, toY(mine.y) - 4, 8, 8);
      context.fillStyle = '#c1cbd0';
      context.fillRect(toX(mine.x) - 2, toY(mine.y) - 2, 4, 4);
    }
    if (camp?.dungeonRevealed || camp?.defense?.dragonRadar) {
      const x = toX(DUNGEON_CONFIG.x);
      const y = toY(DUNGEON_CONFIG.y);
      if (inside(x, y, 6)) {
        kinds.push('dungeon');
        context.fillStyle = '#e2463f';
        context.beginPath();
        context.moveTo(x, y - 5);
        context.lineTo(x + 5, y + 4);
        context.lineTo(x - 5, y + 4);
        context.closePath();
        context.fill();
      }
    }
    if (camp?.defense?.radarActive) {
      context.fillStyle = '#ff5d4f';
      for (const enemy of enemies) {
        if (!enemy.active) continue;
        if (Phaser.Math.Distance.Between(enemy.x, enemy.y, camp.x, camp.y) > BUILDING_DEFS.tower.radarRange) continue;
        context.fillRect(Math.round(toX(enemy.x)) - 1, Math.round(toY(enemy.y)) - 1, 3, 3);
      }
      kinds.push('radar');
    }
    for (const enemy of enemies) {
      if (!enemy.active || !(enemy.isQuestBoss || enemy.isElite)) continue;
      const x = toX(enemy.x);
      const y = toY(enemy.y);
      if (!inside(x, y)) continue;
      context.fillStyle = enemy.isQuestBoss ? '#ff8a5a' : '#e15950';
      context.fillRect(Math.round(x) - 2, Math.round(y) - 2, 4, 4);
    }
    // Invasão: invasores (pontos laranja; o líder, dourado) e a região invadida.
    const invasion = this.scene.invasion;
    if (invasion?.active) {
      for (const enemy of invasion.invaders) {
        const x = toX(enemy.x);
        const y = toY(enemy.y);
        if (!inside(x, y)) continue;
        context.fillStyle = enemy.isInvasionLeader ? '#ffd56b' : '#ff8a2a';
        context.fillRect(Math.round(x) - 2, Math.round(y) - 2, 5, 5);
        context.strokeStyle = '#1a120d';
        context.lineWidth = 1;
        context.strokeRect(Math.round(x) - 2.5, Math.round(y) - 2.5, 6, 6);
        if (!kinds.includes('invader')) kinds.push('invader');
      }
      const center = invasion.center;
      if (center) {
        const cx = toX(center.x);
        const cy = toY(center.y);
        if (inside(cx, cy, -4)) {
          context.fillStyle = 'rgba(255, 138, 42, 0.28)';
          context.beginPath();
          context.arc(cx, cy, 22, 0, Math.PI * 2);
          context.fill();
          context.fillStyle = '#ff8a2a';
          context.font = '10px "Press Start 2P", monospace';
          context.textAlign = 'center';
          context.fillText('!', cx, cy + 4);
        } else {
          const angle = Math.atan2(cy - size / 2, cx - size / 2);
          const radius = size / 2 - 7;
          context.save();
          context.translate(size / 2 + Math.cos(angle) * radius, size / 2 + Math.sin(angle) * radius);
          context.rotate(angle);
          context.fillStyle = '#ff8a2a';
          context.strokeStyle = '#1a120d';
          context.lineWidth = 2;
          context.beginPath();
          context.moveTo(6, 0);
          context.lineTo(-4, -5);
          context.lineTo(-4, 5);
          context.closePath();
          context.fill();
          context.stroke();
          context.restore();
        }
        kinds.push('invasion');
      }
    }
    const quest = renderer.drawQuestSites(context, toX, toY, { size: 4 });
    if (quest.length > 0) kinds.push('quest');

    // POIs do mundo grande já explorados: caverna (▲ roxo), torre (▲ bege), porto (retângulo azul),
    // baú fechado (quadrado dourado) e vilarejo (quadrado verde).
    const regionWorld = this.scene.regionWorld;
    if (regionWorld) {
      for (const feature of regionWorld.features) {
        if (feature.type === 'sign' || feature.type === 'up' || feature.type === 'down') continue;
        if (!renderer.isExplored(feature.x, feature.y)) continue;
        const fx = toX(feature.x);
        const fy = toY(feature.y);
        if (!inside(fx, fy, 2)) continue;
        let color = null;
        if (feature.type === 'cave') color = feature.cave?.tower ? '#d8c8a0' : '#c86bff';
        else if (feature.type === 'dock') color = '#7ec8ff';
        else if (feature.type === 'chest') color = feature.opened ? null : '#e0b040';
        else if (feature.type === 'villager') color = '#8affc0';
        if (!color) continue;
        context.fillStyle = color;
        if (feature.type === 'cave') {
          context.beginPath();
          context.moveTo(fx, fy - 4);
          context.lineTo(fx + 4, fy + 3);
          context.lineTo(fx - 4, fy + 3);
          context.closePath();
          context.fill();
        } else if (feature.type === 'dock') {
          context.fillRect(fx - 3, fy - 1, 6, 3);
        } else {
          context.fillRect(Math.round(fx) - 2, Math.round(fy) - 2, 4, 4);
        }
        kinds.push(feature.type);
      }
    }

    // Setas na borda: acampamento (laranja) e alvo da missão rastreada (dourado).
    const edgeArrow = (x, y, color) => {
      const cx = size / 2;
      const angle = Math.atan2(y - cx, x - cx);
      const radius = size / 2 - 7;
      const ax = cx + Math.cos(angle) * radius;
      const ay = cx + Math.sin(angle) * radius;
      context.save();
      context.translate(ax, ay);
      context.rotate(angle);
      context.fillStyle = color;
      context.strokeStyle = '#1a120d';
      context.lineWidth = 2;
      context.beginPath();
      context.moveTo(6, 0);
      context.lineTo(-4, -5);
      context.lineTo(-4, 5);
      context.closePath();
      context.fill();
      context.stroke();
      context.restore();
    };
    if (camp && !inside(toX(camp.x), toY(camp.y), -4)) {
      edgeArrow(toX(camp.x), toY(camp.y), '#e1a65f');
      kinds.push('camp-arrow');
    } else if (camp) {
      kinds.push('camp');
    }
    const target = this.scene.campaign?.trackedTarget?.();
    if (target && !inside(toX(target.x), toY(target.y), -4)) {
      edgeArrow(toX(target.x), toY(target.y), '#ffd76b');
      kinds.push('quest-arrow');
    }
    // Waypoint personalizado (Shift+clique no mapa): X verde dentro da área, seta verde na borda.
    const waypoint = this.scene.waypoint;
    if (waypoint) {
      const wx = toX(waypoint.x);
      const wy = toY(waypoint.y);
      if (inside(wx, wy)) {
        context.strokeStyle = '#5aff8a';
        context.lineWidth = 2;
        context.beginPath();
        context.moveTo(wx - 4, wy - 4); context.lineTo(wx + 4, wy + 4);
        context.moveTo(wx + 4, wy - 4); context.lineTo(wx - 4, wy + 4);
        context.stroke();
        kinds.push('waypoint');
      } else {
        edgeArrow(wx, wy, '#5aff8a');
        kinds.push('waypoint-arrow');
      }
    }

    // Caveira vermelha onde o jogador caiu (marker de morte até chegar perto).
    const death = this.scene.deathMarker;
    if (death && inside(toX(death.x), toY(death.y), -4)) {
      context.fillStyle = '#ff5a4a';
      context.font = '10px "Press Start 2P", monospace';
      context.textAlign = 'center';
      context.fillText('💀', toX(death.x), toY(death.y) + 3);
    }

    // Vilas e Estruturas Monumentais próximas no minimapa (ícones nítidos coloridos).
    for (const village of VILLAGES ?? []) {
      const vx = toX(village.x);
      const vy = toY(village.y);
      if (!inside(vx, vy, 4)) continue;
      context.fillStyle = '#14100d';
      context.fillRect(Math.round(vx) - 4, Math.round(vy) - 4, 8, 8);
      context.fillStyle = '#7ef7a0';
      context.fillRect(Math.round(vx) - 3, Math.round(vy) - 3, 6, 6);
      context.fillStyle = '#d98a3c';
      context.fillRect(Math.round(vx) - 3, Math.round(vy) - 4, 6, 2);
      kinds.push('village');
    }
    for (const s of WORLD_STRUCTURES ?? []) {
      const sx = toX(s.x);
      const sy = toY(s.y);
      if (!inside(sx, sy, 4)) continue;
      context.save();
      context.translate(Math.round(sx), Math.round(sy));
      context.rotate(Math.PI / 4);
      context.fillStyle = s.kind === 'spire' || s.kind === 'ruin' ? '#7ce8ff' : '#ffd76b';
      context.strokeStyle = '#14100d';
      context.lineWidth = 1.5;
      context.fillRect(-3.5, -3.5, 7, 7);
      context.strokeRect(-3.5, -3.5, 7, 7);
      context.restore();
      kinds.push('structure');
    }

    // Indicador sutil da direção "para cima" da câmera quando girada (minimapa permanece Norte para cima).
    const camRot = this.scene.cameras.main.rotation || 0;
    if (Math.abs(camRot) > 0.02) {
      const heading = -Math.PI / 2 - camRot;
      context.save();
      context.translate(size / 2, size / 2);
      context.fillStyle = 'rgba(255, 224, 138, 0.28)';
      context.beginPath();
      context.moveTo(0, 0);
      context.arc(0, 0, 22, heading - 0.38, heading + 0.38);
      context.closePath();
      context.fill();
      context.strokeStyle = 'rgba(255, 224, 138, 0.65)';
      context.lineWidth = 1;
      context.beginPath();
      context.moveTo(0, 0);
      context.lineTo(Math.cos(heading) * 22, Math.sin(heading) * 22);
      context.stroke();
      context.restore();
    }
    renderer.drawPlayer(context, size / 2, size / 2, 5);
    // Vinheta, moldura interna ornamentada e cantoneiras de latão.
    const vignette = context.createRadialGradient(size / 2, size / 2, size * 0.34, size / 2, size / 2, size * 0.72);
    vignette.addColorStop(0, 'rgba(0,0,0,0)');
    vignette.addColorStop(1, 'rgba(10,6,4,0.48)');
    context.fillStyle = vignette;
    context.fillRect(0, 0, size, size);
    context.strokeStyle = '#6b5236';
    context.lineWidth = 2;
    context.strokeRect(1, 1, size - 2, size - 2);
    context.fillStyle = '#e6c074';
    for (const [cx, cy] of [[1, 1], [size - 5, 1], [1, size - 5], [size - 5, size - 5]]) {
      context.fillRect(cx, cy, 4, 4);
    }
    // Selo Norte no topo do minimapa.
    context.fillStyle = 'rgba(16, 15, 22, 0.85)';
    context.fillRect(Math.round(size / 2) - 8, 2, 16, 11);
    context.strokeStyle = '#c9a76b';
    context.lineWidth = 1;
    context.strokeRect(Math.round(size / 2) - 7.5, 2.5, 15, 10);
    context.fillStyle = '#ffe08a';
    context.font = '7px "Press Start 2P", monospace';
    context.textAlign = 'center';
    context.fillText('N', size / 2, 10);
    // Placa escura da região atual + nível embaixo do minimapa.
    const regionKey = this.scene.regionWorld?.currentRegion?.();
    const regionInfo = regionKey ? REGION_INFO[regionKey] : null;
    const regionName = regionInfo?.name?.toUpperCase() ?? '';
    if (regionName) {
      const compact = size < 110;
      const label = !compact && regionInfo?.levels && regionInfo.levels !== '-'
        ? `${regionName} • ${regionInfo.levels}`
        : regionName;
      const fontSize = compact ? 6 : 6.5;
      context.font = `${fontSize}px "Press Start 2P", monospace`;
      const bannerH = compact ? 13 : 15;
      context.fillStyle = 'rgba(14, 15, 22, 0.86)';
      context.fillRect(2, size - bannerH - 2, size - 4, bannerH);
      context.strokeStyle = 'rgba(201, 167, 107, 0.65)';
      context.lineWidth = 1;
      context.strokeRect(2.5, size - bannerH - 1.5, size - 5, bannerH - 1);
      context.fillStyle = '#ffe8a8';
      context.fillText(label, size / 2, size - 6, size - 10);
    }
    context.restore();
    this.minimapTexture.refresh();
    this.minimapStats = { rendered: true, kinds, size, span, playerAtCenter: true };
  }

  /** Desenha um recorte do canvas de mapa (escala MAP_SCALE) cobrindo a área [left, top, span]. */
  drawCrop(context, source, left, top, span, size) {
    const sx = left / MAP_SCALE;
    const sy = top / MAP_SCALE;
    const sw = span / MAP_SCALE;
    const cx = Math.max(0, sx);
    const cy = Math.max(0, sy);
    const cw = Math.min(source.width, sx + sw) - cx;
    const ch = Math.min(source.height, sy + sw) - cy;
    if (cw <= 0 || ch <= 0) return;
    const ratio = size / sw;
    context.drawImage(source, cx, cy, cw, ch, (cx - sx) * ratio, (cy - sy) * ratio, cw * ratio, ch * ratio);
  }

  updateBossHealth(boss, player) {
    const visible = Boolean(boss && !boss.dead && player &&
      Phaser.Math.Distance.Between(boss.x, boss.y, player.x, player.y) <= BOSS_CONFIG.healthBarRange);
    this.bossHealth.hidden = !visible;
    if (!visible) return;
    this.bossHealthName.textContent = boss.name.toUpperCase();
    this.bossHealthValues.textContent = `${boss.health} / ${boss.maxHealth}`;
    this.bossHealthFill.style.width = `${Math.max(0, Math.min(100, (boss.health / boss.maxHealth) * 100))}%`;
  }

  /** Barra cinematográfica medieval de chefe no topo (#boss-bar): nome, título, HP, rastro de dano e FASE 2 • FÚRIA! */
  updateBossBar(boss, player = this.scene.player) {
    if (!this.bossBar) return;
    const hpRaw = boss?.health ?? boss?.hp ?? 0;
    const maxRaw = boss?.maxHealth ?? boss?.maxHp ?? 1;
    const inRange = !player || !boss || boss !== this.scene.boss ||
      Phaser.Math.Distance.Between(boss.x, boss.y, player.x, player.y) <= BOSS_CONFIG.healthBarRange;
    const visible = Boolean(boss && !boss.dead && boss.active !== false && hpRaw > 0 && inRange && !this.buildingMenuOpen && !this.scene.worldMap?.isOpen);
    if (!visible) {
      if (this.lastBossKey !== 'hidden') {
        this.bossBar.hidden = true;
        document.body.classList.remove('has-boss-bar');
        this.lastBossRef = null;
        this.lastBossKey = 'hidden';
      }
      return;
    }
    const hp = Math.max(0, Math.ceil(hpRaw));
    const maxHp = Math.max(1, Math.ceil(maxRaw));
    const pct = Math.max(0, Math.min(100, (hp / maxHp) * 100));
    if (this.lastBossRef !== boss) {
      this.lastBossRef = boss;
      this.bossBarTrailPct = pct;
    } else {
      this.bossBarTrailPct = Math.max(pct, this.bossBarTrailPct - 0.8);
    }
    const enraged = isFurious(boss);
    const name = String(boss.name ?? 'CHEFE').toUpperCase();
    const title = String(boss.title ?? boss.subtitle ?? (boss.level ? `CHEFE • NÍVEL ${boss.level}` : 'GUARDIÃO DO BIOMA')).toUpperCase();
    const trailRound = Math.round(this.bossBarTrailPct * 10) / 10;
    const key = `${name}|${title}|${hp}|${maxHp}|${enraged ? 1 : 0}|${trailRound}`;
    if (key === this.lastBossKey) return;
    this.lastBossKey = key;

    this.bossBar.hidden = false;
    document.body.classList.add('has-boss-bar');
    this.bossBar.classList.toggle('is-enraged', enraged);
    if (this.bossBarName) this.bossBarName.textContent = name;
    if (this.bossBarTitle) this.bossBarTitle.textContent = title;
    if (this.bossBarPhase) this.bossBarPhase.hidden = !enraged;
    if (this.bossBarValues) this.bossBarValues.textContent = `${hp.toLocaleString('pt-BR')} / ${maxHp.toLocaleString('pt-BR')}`;
    if (this.bossBarFill) this.bossBarFill.style.width = `${pct.toFixed(1)}%`;
    if (this.bossBarTrail) this.bossBarTrail.style.width = `${trailRound.toFixed(1)}%`;
  }

  showMessage(text) {
    if (this.messageTimer) this.messageTimer.remove(false);
    this.message.setText(text).setAlpha(1);
    this.message.setPosition(this.scene.scale.width / 2, this.messageY());
    this.message.setDepth(OVERLAY_DEPTH + 5100);
    this.messageTimer = this.scene.time.delayedCall(1900, () => {
      this.scene.tweens.add({ targets: this.message, alpha: 0, duration: 300 });
    });
  }
}
