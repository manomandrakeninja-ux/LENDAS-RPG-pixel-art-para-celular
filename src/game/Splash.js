import { REGION_INFO } from '../data/worldRegions.js';

// Tela de início: a arte do LENDAS com barra de carregamento. Quando o jogo
// termina de carregar, pede um toque/tecla e some num degradê suave.
// Nos testes automáticos (Chrome headless) ou com ?splash=0 ela não aparece;
// ?splash=1 força a tela mesmo nos testes.

const MIN_VISIBLE_MS = 1400;


export function setupSplash() {
  const root = document.getElementById('splash');
  if (!root) return;
  const fill = document.getElementById('splash-fill');
  const status = document.getElementById('splash-status');
  const params = new URLSearchParams(window.location.search);
  const skip = params.get('splash') === '0' || (/HeadlessChrome/.test(navigator.userAgent) && params.get('splash') !== '1');
  const state = { active: !skip };
  window.__lendasSplash = state;
  if (skip) {
    root.remove();
    return;
  }

  const shownAt = performance.now();
  let scene = null;
  let ready = false;

  const setProgress = (value) => {
    fill.style.width = `${Math.round(10 + Math.min(1, Math.max(0, value)) * 90)}%`;
  };
  setProgress(0);

  const tip = document.getElementById('splash-tip');
  const other = root.querySelector('[data-other]');
  const sound = root.querySelector('[data-sound]');
  const slot = params.get('partida') === '2' ? 2 : 1;
  const destination = slot === 1 ? 2 : 1;
  other.addEventListener('click', () => {
    if (!ready || !state.active) return;
    const url = new URL(location.href);
    url.searchParams.set('partida', destination);
    scene.skipSave = true;
    location.assign(url.href);
  });
  sound.addEventListener('click', () => {
    if (!ready) return;
    scene.audio.unlock();
    scene.audio.setMuted(!scene.audio.muted);
    sound.textContent = scene.audio.muted ? 'Ativar som' : 'Silenciar';
    if (!scene.audio.muted) scene.audio.playTone(392,.32,'triangle',.06);
  });
  root.querySelector('[data-options]').addEventListener('click',()=>{
    if (!ready || !state.active) return;
    const panel=scene.settingsPanel;
    panel.open();
    panel.root.style.setProperty('z-index','120','important');
    const watch=new MutationObserver(()=>{
      if(panel.isOpen) return;
      watch.disconnect();
      panel.root.style.removeProperty('z-index');
      sound.textContent=scene.audio.muted?'Ativar som':'Silenciar';
      status.focus({preventScroll:true});
    });
    watch.observe(panel.root,{attributes:true,attributeFilter:['hidden']});
  });
  const start = (event) => {
    if (!ready || !state.active || scene.settingsPanel?.isOpen || document.querySelector('.safe-save[open]')) return;
    if (event.type==='keydown' && (!['Enter',' '].includes(event.key) || event.target?.tagName==='BUTTON')) return;
    if (event.target.closest?.('[data-sound],[data-other],[data-options]')) return;
    state.active = false;
    window.removeEventListener('keydown', start);
    root.removeEventListener('click', start);
    root.classList.add('splash--leaving');
    scene.scene.resume();
    scene.cameras.main.fadeIn(800, 8, 10, 14);
    scene.audio.unlock();
    scene.audio.playMotif([294,440,523,494,440],.19,.045);
    window.setTimeout(() => root.remove(), 1300);
  };

  window.addEventListener('lendas:progress', (event) => setProgress(event.detail));
  window.addEventListener('lendas:ready', (event) => {
    if (ready) return;
    scene = event.detail;
    setProgress(1);
    const wait = Math.max(0, MIN_VISIBLE_MS - (performance.now() - shownAt));
    window.setTimeout(() => {
      ready = true;
      root.classList.add('splash--ready');
      const name = scene.campaign.state.flags.heroName || 'Viajante';
      const m=scene.campaign.state.currentMission;
      const locationName=REGION_INFO[scene.regionWorld.currentRegion()]?.name||'Eldoria';
      const objective=m?scene.vale.nextTitle(m):'Legado dos chefes';
      status.textContent = scene.hasAdventure ? 'CONTINUAR' : 'NOVA AVENTURA';
      tip.textContent = scene.hasAdventure
        ? name+' · Nv. '+scene.progression.level+' · Partida '+slot+'\n'+locationName+' · '+objective
        : 'Um uivo apagou a última fogueira do vale. Quem vai reacendê-la?';
      let exists = false;
      try { exists=Boolean(localStorage.getItem('lendas-save-v2'+(destination===2?'-partida2':''))); } catch {}
      other.textContent = (exists ? 'Abrir partida ' : 'Nova partida ') + destination;
      sound.textContent = scene.audio.muted ? 'Ativar som' : 'Silenciar';
      root.setAttribute('aria-label','Lendas de Eldoria');
      window.addEventListener('keydown', start);
      root.addEventListener('click', start);
    }, wait);
  });
}
