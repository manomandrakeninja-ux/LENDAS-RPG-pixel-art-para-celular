import { PixelCanvas } from '../art/pixel.js';
import { detectTouchMode } from './TouchControls.js';
import { loadSettings, saveSettings } from './Settings.js';
import { encodeBackup, exportSaveCode, importSaveCode } from './saveBackup.js';
import { ACTION_LABELS, KEY_ACTIONS, DEFAULT_KEYBINDS, keyLabel, loadKeybinds, rebind, saveKeybinds } from './Keybinds.js';
import { GRAPHICS_LABELS, GRAPHICS_NOTES } from './graphics.js';
import { HERO_LABELS, HERO_SKINS, heroTexture } from './HeroStyle.js';
import { heroFrameSize } from '../art/skins.js';
import { HERO_COLS } from '../art/heroRig.js';

/** Ícone de engrenagem em pixel art (16 x 16) como data URL. */
function gearIconUrl() {
  const size = 16;
  const pixels = new PixelCanvas(size, size);
  const metal = ['#6b5038', '#c9a76b', '#f2c45c', '#fff1ce'];
  // Dentes.
  for (const [x, y, w, h] of [[6, 0, 4, 3], [6, 13, 4, 3], [0, 6, 3, 4], [13, 6, 3, 4], [2, 2, 3, 3], [11, 2, 3, 3], [2, 11, 3, 3], [11, 11, 3, 3]]) {
    pixels.rect(x, y, w, h, metal[1]);
  }
  pixels.shadedEllipse(8, 8, 6, 6, metal);
  pixels.ellipse(8, 8, 2.3, 2.3, '#24190f');
  pixels.outline({ strength: 0.8 });
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  canvas.getContext('2d').putImageData(new ImageData(pixels.data, size, size), 0, 0);
  return canvas.toDataURL();
}

const RENDER_MODE_KEY = 'lendas-render-mode';
const GFX_QUALITY_KEY = 'lendas-gfx-quality';

function detectMobileDevice() {
  if (typeof navigator === 'undefined') return false;
  return /iPhone|iPad|iPod|Android/i.test(navigator.userAgent ?? '') || (navigator.maxTouchPoints ?? 0) > 1;
}

function parseGfxQualityUrl(search = window.location?.search ?? '') {
  const params = new URLSearchParams(search);
  const q = (params.get('gfx') ?? params.get('quality'))?.toLowerCase();
  if (q === 'auto' || q === 'aaa' || q === 'low') return q;
  return null;
}

function loadGfxQuality() {
  const fromUrl = parseGfxQualityUrl();
  if (fromUrl) return fromUrl;
  try {
    const saved = window.localStorage?.getItem(GFX_QUALITY_KEY);
    if (saved === 'auto' || saved === 'aaa' || saved === 'low') return saved;
  } catch { /* modo privado / sem storage */ }
  return 'auto';
}

function saveGfxQuality(quality) {
  const normalized = quality === 'aaa' || quality === 'low' ? quality : 'auto';
  try {
    window.localStorage?.setItem(GFX_QUALITY_KEY, normalized);
  } catch { /* modo privado / sem storage */ }
  return normalized;
}

function effectiveGfxQuality(quality) {
  if (quality === 'aaa' || quality === 'low') return quality;
  return detectMobileDevice() ? 'low' : 'aaa';
}

async function copyTextToClipboard(text, fallbackInput = null) {
  try {
    if (navigator?.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch { /* fallback abaixo */ }
  try {
    if (fallbackInput) {
      fallbackInput.focus({ preventScroll: true });
      fallbackInput.select();
      fallbackInput.setSelectionRange?.(0, text.length);
      return Boolean(document.execCommand?.('copy'));
    }
  } catch { /* sem permissão */ }
  return false;
}

function parseRenderModeUrl(search = window.location?.search ?? '') {
  const params = new URLSearchParams(search);
  const mode = params.get('mode')?.toLowerCase();
  if (mode === '2d' || mode === '3d') return mode;
  const flag3d = params.get('3d');
  if (flag3d === '0' || flag3d === 'false') return '2d';
  if (flag3d === '1' || flag3d === 'true') return '3d';
  return null;
}

function loadRenderMode() {
  const fromUrl = parseRenderModeUrl();
  if (fromUrl) return fromUrl;
  try {
    const saved = window.localStorage?.getItem(RENDER_MODE_KEY);
    if (saved === '2d' || saved === '3d') return saved;
  } catch { /* modo privado / sem storage */ }
  return '3d';
}

function saveRenderMode(mode) {
  const normalized = mode === '2d' ? '2d' : '3d';
  try {
    window.localStorage?.setItem(RENDER_MODE_KEY, normalized);
  } catch { /* modo privado / sem storage */ }
  return normalized;
}

const OPTIONS = {
  combatHold:[['charge','Com carga'],['combo','Só combo']],
  firstBar:[['simple','Essencial'],['full','Completa']],
  interface: [['auto', 'Automática'], ['pc', 'Computador'], ['mobile', 'Celular']],
  renderMode: [['3d', '3D (HD-2D)'], ['2d', '2D Clássico']],
  gfxQuality: [['auto', 'Automática'], ['aaa', 'AAA (Ultra 3D)'], ['low', 'Leve (Celular/iPhone)']],
  sound: [[true, 'Ligado'], [false, 'Desligado']],
  music: [[true, 'Ligada'], [false, 'Desligada']],
  shake: [[true, 'Ligado'], [false, 'Desligado']],
  labels: [['auto', 'Automático'], ['always', 'Sempre'], ['near', 'Só de perto']],
  stickSize: [['small', 'Pequeno'], ['medium', 'Médio'], ['large', 'Grande']],
  stickSide: [['left', 'Esquerda'], ['right', 'Direita']],
  graphics: [['high', GRAPHICS_LABELS.high], ['balanced', GRAPHICS_LABELS.balanced], ['light', GRAPHICS_LABELS.light]],
  fpsCap30: [[false, 'Livre (60)'], [true, 'Limitar a 30']],
  fpsCounter: [[false, 'Escondido'], [true, 'Mostrar']],
  zoom: [['near', 'Perto'], ['normal', 'Normal'], ['far', 'Longe'], ['farthest', 'Muito longe']],
};

/**
 * Engrenagem ao lado do minimapa: interface (computador/celular), som, volume,
 * tremor da tela, nomes dos prédios, tela cheia e salvar agora.
 */
export class SettingsPanel {
  constructor(scene) {
    this.scene = scene;
    this.settings = loadSettings();
    this.renderMode = this.scene.getRenderMode?.() ?? loadRenderMode();
    this.gfxQuality = this.scene.getGfxQuality?.() ?? loadGfxQuality();
    this.keybinds = loadKeybinds();
    this.listening = null;
    this.keyMessage = '';
    const host = document.getElementById('game') ?? document.body;

    this.button = document.createElement('button');
    this.button.type = 'button';
    this.button.id = 'settings-button';
    this.button.className = 'settings-button';
    this.button.setAttribute('aria-label', 'Configurações');
    this.button.innerHTML = `<img class="pixel-icon" src="${gearIconUrl()}" alt="" width="32" height="32">`;

    this.root = document.createElement('div');
    this.root.id = 'settings-panel';
    this.root.className = 'item-info settings-panel';
    this.root.hidden = true;
    this.root.innerHTML = `
      <section class="item-info__card" role="dialog" aria-modal="true" aria-labelledby="settings-title">
        <header class="item-info__header">
          <div class="item-info__icon"><img class="pixel-icon" src="${gearIconUrl()}" alt="" width="40" height="40"></div>
          <div>
            <p class="item-info__kicker">LENDAS</p>
            <h2 class="item-info__name" id="settings-title">Configurações</h2>
          </div>
          <button type="button" class="panel-close" data-settings="close" aria-label="Fechar configurações">✕</button>
        </header>
        <div class="item-info__body settings-panel__body" id="settings-body"></div>
        <footer class="item-info__footer"><button type="button" data-settings="close">VOLTAR AO JOGO</button></footer>
      </section>`;
    host.append(this.button, this.root);
    this.body = this.root.querySelector('#settings-body');

    this.handleOpen = (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.toggle();
    };
    this.handleClick = (event) => {
      if (event.target === this.root) {
        this.close();
        return;
      }
      const button = event.target.closest('button[data-settings]');
      if (!button) return;
      if (button.disabled) {
        this.scene.audio?.playDeny?.();
        return;
      }
      this.scene.audio?.playClick?.();
      const { settings: action, value } = button.dataset;
      if (action === 'close') this.close();
      else if (action === 'layout') {
        this.close();
        this.scene.touch.layout.edit();
      }
      else if (action === 'restart') {
        this.confirmRestart = true;
        this.render();
      } else if (action === 'restart-cancel') {
        this.confirmRestart = false;
        this.render();
      } else if (action === 'restart-confirm') this.scene.restartFromScratch();
      else if (action === 'backup-export') this.backupExport(false);
      else if (action === 'backup-copy') this.backupCopy();
      else if (action === 'backup-paste') this.backupPaste();
      else if (action === 'backup-file') this.backupExport(true);
      else if (action === 'backup-import') this.backupImport(this.root.querySelector('[data-backup-text]')?.value);
      else if (action === 'backup-pick') this.root.querySelector('[data-backup-file]')?.click();
      else if (action === 'key') this.startListening(value);
      else if (action === 'keys-reset') {
        this.keybinds = { ...DEFAULT_KEYBINDS };
        this.commitKeybinds('Teclas padrão restauradas.');
      } else if (action === 'gender') {
        this.scene.setHeroGender?.(value);
        this.render();
      } else if (action === 'fullscreen') this.scene.touch?.toggleFullscreen();
      else if (action === 'renderMode') {
        this.setRenderMode(value);
      } else if (action === 'gfxQuality') {
        this.setGfxQuality(value);
      } else if (action === 'camera-rotate') {
        window.dispatchEvent(new CustomEvent('lendas:camera-rotate', { detail: { deg: Number(value) || 0 } }));
        this.render();
      } else if (action === 'camera-reset') {
        window.dispatchEvent(new CustomEvent('lendas:camera-reset'));
        this.render();
      } else if (action === 'save') {
        const ok=this.scene.save();
        this.scene.ui?.showMessage(ok?'Jogo salvo.':'Não foi possível gravar esta partida.');
        const button=this.root.querySelector('[data-settings=save]');
        if(button) button.textContent=ok?'SALVO ✓':'NÃO SALVO • TENTAR NOVAMENTE';
      } else if (action === 'volume') this.set('volume', this.settings.volume + Number(value));
      else {
        if (action === 'graphics') this.settings = { ...this.settings, graphicsChosen: true };
        this.set(action, value === 'true' ? true : value === 'false' ? false : value);
      }
    };
    this.handleChange = async (event) => {
      const input = event.target.closest?.('[data-backup-file]');
      const file = input?.files?.[0];
      if (file) this.backupImport(await file.text());
    };
    this.handleKey = (event) => {
      if (this.listening && this.isOpen) {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (event.key === 'Escape') {
          this.listening = null;
          this.keyMessage = '';
          this.render();
          return;
        }
        const result = rebind(this.keybinds, this.listening, event.code);
        if (result.ok) {
          this.keybinds = result.binds;
          this.commitKeybinds('');
        } else {
          this.keyMessage = result.message;
          this.render();
        }
        return;
      }
      if (event.key === 'Escape' && this.isOpen) {
        event.stopPropagation();
        this.close();
      }
    };
    this.stopDown = (event) => event.stopPropagation();
    // O clique completa o gesto antes de exibir o fundo que fecha o painel.
    this.button.addEventListener('click', this.handleOpen);
    for (const type of ['pointerdown', 'mousedown', 'touchstart']) {
      this.button.addEventListener(type, this.stopDown);
      this.root.addEventListener(type, this.stopDown);
    }
    this.handleRenderMode = (event) => {
      const mode = event?.detail?.mode;
      if (mode !== '2d' && mode !== '3d') return;
      if (this.renderMode === mode) return;
      this.renderMode = mode;
      if (this.isOpen) this.render();
    };
    this.handleGfxQuality = (event) => {
      const quality = event?.detail?.quality;
      if (quality !== 'auto' && quality !== 'aaa' && quality !== 'low') return;
      if (this.gfxQuality === quality) return;
      this.gfxQuality = quality;
      if (this.isOpen) this.render();
    };
    this.root.addEventListener('click', this.handleClick);
    this.root.addEventListener('change', this.handleChange);
    window.addEventListener('keydown', this.handleKey, true);
    window.addEventListener('lendas:render-mode', this.handleRenderMode);
    window.addEventListener('lendas:render-mode-changed', this.handleRenderMode);
    window.addEventListener('lendas:gfx-quality', this.handleGfxQuality);
    scene.events.once('shutdown', () => {
      window.removeEventListener('keydown', this.handleKey, true);
      window.removeEventListener('lendas:render-mode', this.handleRenderMode);
      window.removeEventListener('lendas:render-mode-changed', this.handleRenderMode);
      window.removeEventListener('lendas:gfx-quality', this.handleGfxQuality);
      this.button.remove();
      this.root.remove();
    });
    this.apply({ initial: true });
  }

  get isOpen() {
    return !this.root.hidden;
  }

  open() {
    this.root.hidden = false;
    this.scene.audio?.playMenuOpen?.();
    this.render();
    this.root.querySelector('.panel-close')?.focus({ preventScroll: true });
  }

  close() {
    if (this.isOpen) this.scene.audio?.playMenuClose?.();
    this.root.hidden = true;
    this.confirmRestart = false;
  }

  toggle() {
    if (this.isOpen) this.close();
    else this.open();
  }

  setRenderMode(mode) {
    const next = saveRenderMode(mode);
    this.renderMode = next;
    this.scene.setRenderMode?.(next);
    window.dispatchEvent(new CustomEvent('lendas:render-mode', { detail: { mode: next } }));
    this.render();
  }

  setGfxQuality(quality) {
    const next = saveGfxQuality(quality);
    const effective = effectiveGfxQuality(next);
    this.gfxQuality = next;
    this.scene.setGfxQuality?.(next);
    this.scene.world3d?.setQuality?.(next);
    window.dispatchEvent(new CustomEvent('lendas:gfx-quality', { detail: { quality: next, effective } }));
    this.render();
  }

  set(key, value) {
    this.settings = { ...this.settings, [key]: value };
    saveSettings(this.settings);
    this.settings = loadSettings();
    this.apply();
    this.render();
  }

  /** Aplica as configurações no jogo (som, interface, tremor, nomes dos prédios). */
  apply({ initial = false } = {}) {
    const scene = this.scene;
    const { sound, volume } = this.settings;
    scene.audio?.setVolume?.(volume / 100);
    scene.audio?.setMuted?.(!sound);
    scene.audio?.setMusicOn?.(this.settings.music);
    if (!initial && scene.touch) {
      const mode = detectTouchMode();
      if (mode.enabled) scene.touch.enable();
      else scene.touch.disable();
    }
    if (scene.touch?.enabled) scene.touch.applyLayout(this.settings);
    scene.applyCameraZoom?.(this.settings.zoom);
    scene.graphics?.apply();
    scene.ui?.resize?.();
  }

  startListening(action) {
    this.listening = action;
    this.keyMessage = 'Aperte a nova tecla (ESC cancela).';
    this.render();
  }

  commitKeybinds(message) {
    this.listening = null;
    this.keyMessage = message;
    saveKeybinds(this.keybinds);
    this.scene.applyKeybinds?.(this.keybinds);
    this.render();
  }

  get shake() {
    return this.settings.shake;
  }

  get labels() {
    return this.settings.labels;
  }

  choiceRow(key, title, description) {
    const current = key === 'renderMode'
      ? this.renderMode
      : key === 'gfxQuality'
        ? this.gfxQuality
        : this.settings[key];
    const buttons = OPTIONS[key].map(([value, label]) => {
      const active = current === value;
      return `<button type="button" data-settings="${key}" data-value="${value}" aria-pressed="${active}" class="${active ? 'is-active' : ''}">${label}</button>`;
    }).join('');
    return `
      <div class="settings-panel__row">
        <h3>${title}</h3>
        ${description ? `<p>${description}</p>` : ''}
        <div class="settings-panel__choices">${buttons}</div>
      </div>`;
  }

  /** Folha de sprites da skin como data URL (as URLs blob do Phaser são revogadas depois do carregamento). */
  skinSheetUrl(skin) {
    this.skinUrls ??= {};
    if (this.skinUrls[skin]) return this.skinUrls[skin];
    const image = this.scene.textures?.get(heroTexture(skin))?.getSourceImage?.();
    if (!image?.width) return '';
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    canvas.getContext('2d').drawImage(image, 0, 0);
    this.skinUrls[skin] = canvas.toDataURL();
    return this.skinUrls[skin];
  }

  /** Prévia de 80 px de altura: as folhas novas (56 x 64) ficam menores que a do cavaleiro (32 x 40). */
  skinPreviewStyle(skin) {
    const frame = heroFrameSize(heroTexture(skin));
    const scale = 80 / frame.height;
    const w = Math.round(frame.width * scale);
    return `width:${w}px;background-size:${w * HERO_COLS}px 320px;--skin-strip:-${w * 4}px;`;
  }

  /** Skins do herói: cartões com prévia animada (andando) de cada uma. */
  skinsRow() {
    const cards = HERO_SKINS.map((skin) => {
      const src = this.skinSheetUrl(skin);
      const active = this.scene.heroGender === skin;
      return `<button type="button" data-settings="gender" data-value="${skin}" aria-pressed="${active}" class="skin-card ${active ? 'is-active' : ''}">
        <span class="skin-card__preview" style="${this.skinPreviewStyle(skin)}background-image:url('${src}')"></span>
        <span class="skin-card__name">${HERO_LABELS[skin]}</span>
      </button>`;
    }).join('');
    return `
      <div class="settings-panel__row" data-skins>
        <h3>Skins</h3>
        <p>Escolha o visual do seu herói. Aplica na hora e fica salvo. As animações são as mesmas.</p>
        <div class="skin-grid">${cards}</div>
      </div>`;
  }

  async backupExport(asFile) {
    try {
      // Garante que o progresso mais recente esteja gravado antes de exportar.
      this.scene?.save?.();
      this.backupText = this.scene?.unsavedSnapshot
        ? await encodeBackup(JSON.stringify({...this.scene.unsavedSnapshot,version:2,savedAt:new Date().toISOString()}))
        : await exportSaveCode();
      if (asFile) {
        const url = URL.createObjectURL(new Blob([this.backupText], { type: 'text/plain' }));
        const a = Object.assign(document.createElement('a'), { href: url, download: 'lendas-backup.txt' });
        a.click();
        URL.revokeObjectURL(url);
        this.backupMsg = 'Arquivo lendas-backup.txt baixado.';
      } else {
        this.render();
        const copied = await copyTextToClipboard(this.backupText, this.root.querySelector('[data-backup-text]'));
        this.backupMsg = copied
          ? 'Código copiado! Cole no outro aparelho (PC ou celular) e toque em IMPORTAR CÓDIGO.'
          : 'Código gerado. Selecione, copie e cole no outro aparelho.';
      }
    } catch (error) {
      this.backupMsg = error.message;
    }
    this.render();
  }

  async backupCopy() {
    const area = this.root.querySelector('[data-backup-text]');
    const text = (area?.value ?? this.backupText ?? '').trim();
    if (!text) {
      await this.backupExport(false);
      return;
    }
    this.backupText = text;
    const copied = await copyTextToClipboard(text, area);
    this.backupMsg = copied
      ? 'Código copiado para a área de transferência!'
      : 'Toque na caixa acima e copie o código manualmente.';
    this.render();
  }

  async backupPaste() {
    try {
      const text = await navigator?.clipboard?.readText?.();
      if (!text) {
        this.backupMsg = 'Área de transferência vazia. Cole o código manualmente na caixa acima.';
      } else {
        this.backupText = text.trim();
        this.backupMsg = 'Código colado! Confira e toque em IMPORTAR CÓDIGO.';
      }
    } catch {
      this.backupMsg = 'Sem permissão para colar automático — segure na caixa acima e escolha Colar.';
    }
    this.render();
  }

  async backupImport(code) {
    const trimmed = String(code ?? '').trim();
    this.backupText = trimmed;
    try {
      await importSaveCode(trimmed);
      if (this.scene) this.scene.skipSave = true;
      this.backupMsg = 'Save importado com sucesso! Recarregando...';
      this.render();
      setTimeout(() => window.location.reload(), 600);
    } catch (error) {
      this.backupMsg = error.message;
      this.render();
    }
  }

  backupSection() {
    const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;');
    return `
      <div class="settings-panel__row" data-save-transfer>
        <h3>Transferir Save (PC ↔ Celular)</h3>
        <p>Exporte um código compactado do seu save (copia automaticamente) para continuar no PC ou celular. Ao importar, o save atual é substituído após validação.</p>
        <textarea data-backup-text rows="3" style="width:100%" placeholder="Cole aqui o código LENDAS1:...">${esc(this.backupText ?? '')}</textarea>
        <p class="settings-panel__keymsg">${esc(this.backupMsg ?? '')}</p>
        <div class="settings-panel__choices">
          <button type="button" data-settings="backup-export">EXPORTAR CÓDIGO</button>
          <button type="button" data-settings="backup-copy">COPIAR CÓDIGO</button>
          <button type="button" data-settings="backup-paste">COLAR</button>
          <button type="button" data-settings="backup-import">IMPORTAR CÓDIGO</button>
          <button type="button" data-settings="backup-file">BAIXAR ARQUIVO</button>
          <button type="button" data-settings="backup-pick">IMPORTAR ARQUIVO</button>
        </div>
        <input type="file" data-backup-file accept=".txt,text/plain" hidden>
      </div>`;
  }

  keysSection() {
    const rows = KEY_ACTIONS.map((action) => `
        <button type="button" data-settings="key" data-value="${action}" class="${this.listening === action ? 'is-listening' : ''}">${ACTION_LABELS[action]}: ${this.listening === action ? '...' : keyLabel(this.keybinds[action])}</button>`).join('');
    return `
      <div class="settings-panel__row settings-panel__keys">
        <h3>Teclas (computador)</h3>
        <p>Toque numa ação e aperte a nova tecla.</p>
        <div class="settings-panel__choices">${rows}</div>
        <p class="settings-panel__keymsg">${this.keyMessage}</p>
        <div class="settings-panel__choices"><button type="button" data-settings="keys-reset">TECLAS PADRÃO</button></div>
      </div>`;
  }

  render() {
    if (!this.isOpen) return;
    const touch = this.scene.touch?.enabled;
    const forcedByUrl = /[?&](toque|touch)=/.test(window.location.search);
    const forcedRenderUrl = parseRenderModeUrl();
    const forcedGfxUrl = parseGfxQualityUrl();
    const sceneMode = this.scene.getRenderMode?.();
    if (sceneMode === '2d' || sceneMode === '3d') this.renderMode = sceneMode;
    const sceneGfx = this.scene.getGfxQuality?.();
    if (sceneGfx === 'auto' || sceneGfx === 'aaa' || sceneGfx === 'low') this.gfxQuality = sceneGfx;
    const effGfx = effectiveGfxQuality(this.gfxQuality);
    this.body.innerHTML = `
      ${this.choiceRow('interface', 'Interface', `Agora: ${touch ? 'celular (controles de toque)' : 'computador (teclado e mouse)'}.${forcedByUrl ? ' O endereço da página está forçando um modo.' : ''}`)}
      ${this.choiceRow('renderMode', 'Modo de Visão', `3D (HD-2D): terreno com relevo, sombras e câmera giratória 360°. 2D Clássico: visão superior leve.${forcedRenderUrl ? ' O endereço da página está forçando um modo inicial.' : ''}`)}
      ${this.choiceRow('gfxQuality', 'Qualidade Gráfica', `Automática usa AAA no PC e Leve no celular/iPhone. Agora: ${effGfx === 'aaa' ? 'AAA (Ultra 3D)' : 'Leve (Celular/iPhone)'}.${forcedGfxUrl ? ' O endereço da página está forçando esta qualidade.' : ''}`)}
      ${this.choiceRow('zoom', 'Zoom da câmera', 'Longe mostra mais mapa e deixa os personagens menores.')}
      <div class="settings-panel__row">
        <h3>Ângulo da câmera</h3>
        <p>Gire a câmera 360° para explorar a vila e o terreno por outros ângulos (teclas , / . e 0 no PC, ou arraste com o botão direito).</p>
        <div class="settings-panel__choices">
          <button type="button" data-settings="camera-rotate" data-value="-45">⟲ −45°</button>
          <button type="button" data-settings="camera-reset">NORTE (0°)</button>
          <button type="button" data-settings="camera-rotate" data-value="45">⟳ +45°</button>
        </div>
      </div>
      ${this.skinsRow()}
      ${this.choiceRow('graphics', 'Gráficos', `${GRAPHICS_NOTES[this.settings.graphics]}${this.scene.graphics?.suggestion ? ` Sugerido para este aparelho: ${GRAPHICS_LABELS[this.scene.graphics.suggestion]}.` : ''}`)}
      ${this.choiceRow('fpsCap30', 'Limite de quadros', 'Limitar a 30 fps gasta menos bateria e esquenta menos.')}
      ${this.choiceRow('fpsCounter', 'Contador de fps', 'Mostra os quadros por segundo no canto da tela.')}
      ${this.choiceRow('sound', 'Som', '')}
      ${this.choiceRow('music', 'Música', 'Melodia simples de cada região.')}
      <div class="settings-panel__row">
        <h3>Volume</h3>
        <div class="settings-panel__choices settings-panel__volume">
          <button type="button" data-settings="volume" data-value="-10" ${this.settings.volume <= 0 ? 'disabled' : ''} aria-label="Diminuir volume">−</button>
          <span data-volume>${this.settings.volume}%</span>
          <button type="button" data-settings="volume" data-value="10" ${this.settings.volume >= 100 ? 'disabled' : ''} aria-label="Aumentar volume">+</button>
        </div>
      </div>
      ${this.choiceRow('shake', 'Tremor da tela', 'Balanço da câmera nos golpes e explosões.')}
      ${this.choiceRow('labels', 'Nomes dos prédios', 'Automático: só aparecem perto do personagem.')}
      ${this.choiceRow('combatHold','Segurar ATACAR','A carga custa 12 de vigor após 0,78 s. Só combo repete os ataques sem carregar.')}
      ${this.choiceRow('firstBar','Barra inicial','A barra essencial destaca o Raio até acender a fogueira.')}
      ${this.choiceRow('stickSize', 'Tamanho do joystick', 'Controles de toque.')}
      ${this.choiceRow('stickSide', 'Lado do joystick', 'Os botões de ação ficam do outro lado.')}
      ${touch ? '<div class="settings-panel__row settings-panel__actions"><button type="button" data-settings="layout">MOVER BOTÕES</button></div>' : this.keysSection()}
      <div class="settings-panel__row settings-panel__actions">
        <button type="button" data-settings="fullscreen">TELA CHEIA</button>
        <button type="button" data-settings="save">SALVAR AGORA</button>
      </div>
      ${this.backupSection()}
      <div class="settings-panel__row settings-panel__danger">
        <h3>Recomeçar do zero</h3>
        ${this.confirmRestart
          ? `<p class="settings-panel__warning">Tem certeza? Todo o progresso (prédios, itens, missões e nível) será apagado e não dá para desfazer.</p>
        <div class="settings-panel__choices">
          <button type="button" data-settings="restart-cancel">CANCELAR</button>
          <button type="button" class="is-danger" data-settings="restart-confirm">SIM, APAGAR TUDO</button>
        </div>`
          : `<p>Começa um jogo novo. As configurações continuam.</p>
        <div class="settings-panel__choices"><button type="button" class="is-danger" data-settings="restart">RECOMEÇAR</button></div>`}
      </div>`;
  }
}
