import Phaser from 'phaser';
import '@fontsource/press-start-2p/400.css';
import { GameScene } from './game/GameScene.js';
import { setupSplash } from './game/Splash.js';
import './style.css';
import './visual.css';
import './quest.css';
import './map.css';
import './item-info.css';
import './world.css';
import './equipment.css';
import './comfort.css';
import './ui-skin.css';
import './lan.css';

// A fonte Press Start 2P só fica nítida em múltiplos de 8 px e sem suavização.
// Os textos do mundo são ampliados 2x pela câmera: renderizá-los em resolução 2
// evita que fiquem borrados.
const TEXT_RESOLUTION = 2;
// O nome da fonte precisa de aspas: sem elas, o "2P" (começa com número) invalida
// a fonte no canvas e o navegador usa uma fonte padrão borrada.
const quoteFamily = (family) => (/["']/.test(family) || !/\s/.test(family) ? family : `"${family}"`);
const createText = Phaser.GameObjects.GameObjectFactory.prototype.text;
Phaser.GameObjects.GameObjectFactory.prototype.text = function text(x, y, content, style = {}) {
  const fontFamily = quoteFamily(style.fontFamily ?? 'Press Start 2P');
  return createText.call(this, x, y, content, { resolution: TEXT_RESOLUTION, ...style, fontFamily });
};

setupSplash();

document.fonts.load('10px "Press Start 2P"').then(() => {
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: 'game',
    backgroundColor: '#213d31',
    pixelArt: true,
    antialias: false,
    roundPixels: true,
    scale: {
      mode: Phaser.Scale.RESIZE,
      width: 960,
      height: 640,
      min: { width: 320, height: 320 },
      autoCenter: Phaser.Scale.CENTER_BOTH
    },
    // Só cliques no próprio canvas valem para o mundo. Sem isso, a Phaser trata cliques
    // nos menus em HTML como cliques no mapa (abria outro prédio por trás do menu).
    input: { windowEvents: false },
    physics: {
      default: 'arcade',
      arcade: { debug: false }
    },
    scene: [GameScene]
  });
  window.__LENDAS__ = game;
});

// Instalável e offline: o service worker só entra no build de produção (no dev do Vite atrapalharia).
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  const hadController = Boolean(navigator.serviceWorker.controller);
  let reloadedForUpdate = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloadedForUpdate) return;
    reloadedForUpdate = true;
    window.location.reload();
  });
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js', { scope: './', updateViaCache: 'none' })
      .then((reg) => { reg.update().catch(() => {}); })
      .catch(() => {});
  });
}
