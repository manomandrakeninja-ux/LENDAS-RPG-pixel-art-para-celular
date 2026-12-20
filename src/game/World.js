import { BOSS_CONFIG } from '../data/boss.js';
import Phaser from 'phaser';
import { MINE_CONFIG } from '../data/buildingSystems.js';
import { hash } from '../art/pixel.js';
import { RESOURCE_TYPES, WORLD } from './config.js';
import { FULL_WORLD, VALLEY, TILE, roadAt } from '../data/worldRegions.js';
import { NIGHT_RESOURCES } from '../data/nightResources.js';
import { RESOURCE_NODES } from '../data/resources.js';

// A mesma mata e os mesmos pontos de coleta em todas as partidas e clientes LAN.
function valleySpot(index, seed, padding) {
  return {
    x: VALLEY.x + padding + hash(index, 0, seed) * (VALLEY.width - padding * 2),
    y: VALLEY.y + padding + hash(index, 1, seed) * (VALLEY.height - padding * 2)
  };
}

/** Mantém livres os 4 corredores cardinais de entrada da vila (N/S/L/O). */
function inVillageAvenue(x, y, camp) {
  const dx = Math.abs(x - camp.x);
  const dy = Math.abs(y - camp.y);
  if (Math.hypot(x - MINE_CONFIG.x, y - MINE_CONFIG.y) < 160) return true;
  return roadAt(x, y) || roadAt((Math.floor(x/TILE)+.5)*TILE, (Math.floor(y/TILE)+.5)*TILE) || (dx < 110 && dy < 680) || (dy < 98 && dx < 680);
}

// Moldura simétrica de árvores e arbustos em volta da vila (fora dos 4 portões/avenidas).
const VILLAGE_BORDER_TREES = Object.freeze([
  // Pares que emolduram as 4 entradas cardinais
  [-130, 466, 'oak-tree'], [130, 466, 'oak-tree'],
  [-130, -458, 'oak-tree'], [130, -458, 'oak-tree'],
  [478, -114, 'fruit-tree'], [478, 114, 'fruit-tree'],
  [-478, -114, 'oak-tree'], [-478, 114, 'autumn-tree'],
  // Bosques equilibrados nos 4 cantos externos da vila
  [-375, -335, 'pine'], [-438, -242, 'oak-tree'], [-275, -412, 'pine-b'],
  [375, -335, 'fruit-tree'], [438, -242, 'oak-tree'], [275, -412, 'autumn-tree'],
  [-375, 335, 'fruit-tree'], [-438, 242, 'pine'], [-275, 414, 'oak-tree'],
  [375, 335, 'oak-tree'], [438, 242, 'fruit-tree'], [275, 414, 'pine-b']
]);

const VILLAGE_BORDER_BUSHES = Object.freeze([
  [-108, 438], [108, 438],
  [-108, -432], [108, -432],
  [448, -92], [448, 92],
  [-448, -92], [-448, 92],
  [-335, -365], [335, -365],
  [-335, 365], [335, 365]
]);

export class World {
  constructor(scene) {
    this.scene = scene;
    this.resources = [];
    this.nightResources = [];
    // Posições de árvores e arbustos, usadas para desenhar o terreno do mapa e do minimapa.
    this.trees = [];
    this.treeSprites = [];
    this.bushes = [];
    this.bushSprites = [];
    this.isNight = false;
    this.cullTimer = 0;
    this.lastCullX = NaN;
    this.lastCullY = NaN;
    this.lastCullZoom = 0;
    this.discovered = new Set();
    this.sharedHint = null;
    this.revealedCells = new Set();
    this.revealedPoints = [];
    this.fogTexture = null;
    this.fogOverlay = null;
    this.lastRevealKey = '';
  }

  create() {
    // O chão (Vale e regiões novas) é desenhado pelo tilemap do RegionWorld.
    // Tufos, flores e seixos do chão ficam na camada "overlay" do RegionWorld (determinística).
    this.drawForest();
    this.createResources(WORLD.camp);
    this.createNightResources(WORLD.camp);
    this.scene.physics.world.setBounds(0, 0, FULL_WORLD.width, FULL_WORLD.height);
  }

  groundVariant() {
    const roll = Math.random();
    if (roll < 0.57) return 0;
    if (roll < 0.69) return 1;
    if (roll < 0.80) return 2;
    if (roll < 0.89) return 3;
    return Phaser.Math.Between(6, 7);
  }

  drawVillageBorder(camp, width, height) {
    for (const [dx, dy, kind] of VILLAGE_BORDER_TREES) {
      const x = camp.x + dx;
      const y = camp.y + dy;
      if (x < 40 || x > width - 40 || y < 40 || y > height - 40) continue;
      const isPine = kind === 'pine' || kind === 'pine-b';
      const frame = kind === 'pine-b' ? 'pine-b-0' : kind === 'pine' ? 'pine-0' : kind;
      const tree = this.scene.add.sprite(x, y, 'nature', frame)
        .setOrigin(0.5, 0.88)
        .setDepth(y + 10);
      if (isPine) tree.play(kind === 'pine-b' ? 'pine-sway-b' : 'pine-sway');
      this.scene.obstacles?.add(x, y - 2, 10, 7);
      this.trees.push({ x, y, kind: isPine ? 'pine' : kind });
      this.treeSprites.push(tree);
    }
    for (const [dx, dy] of VILLAGE_BORDER_BUSHES) {
      const x = camp.x + dx;
      const y = camp.y + dy;
      if (x < 32 || x > width - 32 || y < 32 || y > height - 32) continue;
      this.bushes.push({ x, y });
      const bush = this.scene.add.image(x, y, 'nature', 'bush')
        .setOrigin(0.5, 0.9)
        .setDepth(y + 2);
      this.bushSprites.push(bush);
    }
  }

  drawForest() {
    const { camp } = WORLD;
    this.drawVillageBorder(camp, WORLD.width, WORLD.height);
    for (let i = 0; i < 155; i += 1) {
      const { x, y } = valleySpot(i, 431, 40);
      // The portal stands just behind the Golem. Keep its entrance and approach clear.
      if(Math.hypot(x-BOSS_CONFIG.x,y-BOSS_CONFIG.y-60)<130)continue;
      if (Phaser.Math.Distance.Between(x, y, camp.x, camp.y) < 515 || inVillageAvenue(x, y, camp)) continue;
      if (this.trees.some(p => Math.hypot(p.x - x, p.y - y) < 64)) continue;
      // Duas variantes de pinheiro (assimetrias diferentes), alternadas.
      const variantB = i % 2 === 1;
      const tree = this.scene.add.sprite(x, y, 'nature', variantB ? 'pine-b-0' : 'pine-0')
        .setOrigin(0.5, 0.88)
        .setDepth(y + 10)
        .play(variantB ? 'pine-sway-b' : 'pine-sway');
      // Tronco sólido.
      this.scene.obstacles?.add(x, y - 2, 10, 7);
      if (i % 7 === 0) {
        tree.setTexture('nature', 'autumn-tree').stop();
      } else if (i % 4 === 0) {
        tree.setTexture('nature', 'oak-tree').stop();
      } else if (i % 11 === 0) {
        tree.setTexture('nature', 'fruit-tree').stop();
      } else if (i % 5 === 0) {
        tree.setTexture('nature', variantB ? 'pine-b-1' : 'pine-1').stop();
      }
      this.trees.push({ x, y, kind: tree.frame.name.startsWith('pine') ? 'pine' : tree.frame.name });
      this.treeSprites.push(tree);
    }
    for (let i = 0; i < 48; i += 1) {
      const { x, y } = valleySpot(i, 432, 32);
      if (Phaser.Math.Distance.Between(x, y, camp.x, camp.y) < 490 || inVillageAvenue(x, y, camp)) continue;
      this.bushes.push({ x, y });
      const bush = this.scene.add.image(x, y, 'nature', 'bush')
        .setOrigin(0.5, 0.9)
        .setDepth(y + 2);
      this.bushSprites.push(bush);
    }
  }

  createResources(camp) {
    this.seedResources(camp, RESOURCE_NODES, false);
  }

  createNightResources(camp) {
    this.seedResources(camp, NIGHT_RESOURCES, true);
  }

  seedResources(camp, definitions, night) {
    const list = night ? this.nightResources : this.resources;
    let seed = night ? 720 : 610;
    for (const [type, definition] of Object.entries(definitions)) {
      seed++;
      for (let i = 0; i < definition.count; i++) {
        // Dois tocos juntos à saída sudeste. Dão a madeira da primeira missão.
        if (!night && type === 'wood' && i < 2) {
          const stump = this.makeResource(type, camp.x + 184 + i * 80, camp.y + 462);
          stump.amount = 3;
          list.push(stump);
          continue;
        }
        for (let j = 0; j < 60; j++) {
          const { x, y } = valleySpot(i * 60 + j, seed, 90);
          if (Math.hypot(x - camp.x, y - camp.y) < 550 || inVillageAvenue(x, y, camp)) continue;
          const close = p => Math.hypot(x - p.x, y - p.y) < 55;
          if (this.trees.some(close) || this.resources.some(close) || this.nightResources.some(close)) continue;
          list.push(this.makeResource(type, x, y, night));
          break;
        }
      }
    }
  }

  setNight(isNight) {
    this.isNight = Boolean(isNight);
    for (const resource of this.nightResources) {
      resource.node.setVisible(this.isNight);
      resource.glow.setVisible(this.isNight);
      resource.hint.setVisible(false);
    }
    const cam = this.scene.cameras?.main;
    if (cam) this.updateCulling(cam, true);
  }

  /**
   * Culling espacial leve de árvores, arbustos e nós de recurso fora da viewport expandida
   * (respeitando a diagonal da câmera rotacionada): reduz centenas de objetos ativos no celular.
   */
  updateCulling(camera, force = false, delta = 16) {
    if (!camera) return;
    const midX = camera.midPoint?.x ?? 0;
    const midY = camera.midPoint?.y ?? 0;
    const zoom = camera.zoom || 1;
    this.cullTimer -= delta;
    const moved = Number.isNaN(this.lastCullX) ||
      Math.abs(midX - this.lastCullX) > 48 ||
      Math.abs(midY - this.lastCullY) > 48 ||
      zoom !== this.lastCullZoom;
    if (!force && !moved && this.cullTimer > 0) return;
    this.cullTimer = 120;
    this.lastCullX = midX;
    this.lastCullY = midY;
    this.lastCullZoom = zoom;

    const cullR = Math.hypot(camera.width || 960, camera.height || 640) / (2 * zoom) + 220;

    for (let i = 0; i < this.treeSprites.length; i += 1) {
      const sprite = this.treeSprites[i];
      if (!sprite?.active) continue;
      const vis = Math.abs(sprite.x - midX) <= cullR && Math.abs(sprite.y - midY) <= cullR;
      if (sprite.visible !== vis) sprite.setVisible(vis);
    }
    for (let i = 0; i < this.bushSprites.length; i += 1) {
      const sprite = this.bushSprites[i];
      if (!sprite?.active) continue;
      const vis = Math.abs(sprite.x - midX) <= cullR && Math.abs(sprite.y - midY) <= cullR;
      if (sprite.visible !== vis) sprite.setVisible(vis);
    }
    for (let i = 0; i < this.resources.length; i += 1) {
      const r = this.resources[i];
      if (!r?.node?.active) continue;
      const vis = Math.abs(r.x - midX) <= cullR && Math.abs(r.y - midY) <= cullR;
      if (r.node.visible !== vis) {
        r.node.setVisible(vis);
        r.glow?.setVisible(vis);
      }
    }
    for (let i = 0; i < this.nightResources.length; i += 1) {
      const r = this.nightResources[i];
      if (!r?.node?.active) continue;
      const vis = this.isNight && Math.abs(r.x - midX) <= cullR && Math.abs(r.y - midY) <= cullR;
      if (r.node.visible !== vis) {
        r.node.setVisible(vis);
        r.glow?.setVisible(vis);
      }
    }
  }

  makeResource(type, x, y, nightOnly = false, options = {}) {
    const glow = this.scene.add.image(x, y - 9, 'vfx', 'spark-0')
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(0.16)
      .setDepth(y - 1)
      .setVisible(!nightOnly);
    const node = this.scene.add.image(x, y, options.atlas ?? 'nature', options.frame ?? `resource-${type}`)
      .setOrigin(0.5, 0.85)
      .setDepth(y)
      .setVisible(!nightOnly);
    const bob = this.scene.tweens.add({
      targets: node,
      y: y - 2,
      duration: Phaser.Math.Between(900, 1350),
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut'
    });
    if (this.scene.gfx?.backgroundAnimations === false) bob.pause();
    // Dica "E" compartilhada em World.sharedHint (evita ~500+ Text invisíveis na cena).
    const hint = { cameraFilter: 0, visible: false, active: false, setVisible() { return this; }, destroy() {} };
    const amountConfig = options.definition ?? (nightOnly ? NIGHT_RESOURCES[type] : RESOURCE_NODES[type]);
    const amount = amountConfig
      ? Phaser.Math.Between(amountConfig.amount[0], amountConfig.amount[1])
      : 1;
    return { type, x, y, nightOnly: Boolean(nightOnly), amount, definition: amountConfig, node, glow, bob, hint };
  }

  /** Atualiza a única dica "E" compartilhada acima do recurso selecionado (alinhada à câmera). */
  updateHint(selected, cameraRot = 0) {
    if (!selected || !selected.node?.visible) {
      if (this.sharedHint?.visible) this.sharedHint.setVisible(false);
      return;
    }
    if (!this.sharedHint || !this.sharedHint.active) {
      this.sharedHint = this.scene.add.text(selected.x, selected.y - 25, 'E', {
        fontFamily: 'Press Start 2P', fontSize: '8px', color: '#fff3cf',
        backgroundColor: '#26392dcc', padding: { x: 4, y: 3 }
      }).setOrigin(0.5).setDepth(selected.y + 30);
      this.scene.hudCamera?.ignore(this.sharedHint);
    }
    const upX = cameraRot ? Math.sin(cameraRot) * 25 : 0;
    const upY = cameraRot ? -Math.cos(cameraRot) * 25 : -25;
    const depth = this.scene.cameraRig
      ? this.scene.cameraRig.projectDepth(selected.x, selected.y, 30)
      : selected.y + 30;
    this.sharedHint
      .setPosition(selected.x + upX, selected.y + upY)
      .setRotation(-cameraRot)
      .setDepth(depth)
      .setVisible(true);
  }

  /** Percorre todos os recursos (dia e noite) sem alocar array temporário por quadro. */
  forEachResource(callback) {
    for (let i = 0; i < this.resources.length; i += 1) callback(this.resources[i]);
    for (let i = 0; i < this.nightResources.length; i += 1) callback(this.nightResources[i]);
  }

  /** Modo Leve: o balanço dos recursos fica parado. */
  setBackgroundAnimations(on) {
    this.forEachResource((resource) => {
      const bob = resource.bob;
      if (!bob || !resource.node?.active) return;
      if (on) bob.resume?.();
      else bob.pause?.();
    });
  }

  revealAround(x, y) {
    const size = WORLD.tileSize * 2;
    const centerX = Math.floor(x / size);
    const centerY = Math.floor(y / size);
    const revealKey = `${centerX},${centerY}`;
    if (revealKey === this.lastRevealKey) return;
    this.lastRevealKey = revealKey;
    this.revealedPoints.push({ x, y });
    for (let row = centerY - 3; row <= centerY + 3; row += 1) {
      for (let col = centerX - 3; col <= centerX + 3; col += 1) {
        this.revealedCells.add(`${col},${row}`);
      }
    }
  }

  getRevealedCells() {
    const cells = [];
    for (const key of this.revealedCells) {
      const [column, row] = key.split(',').map(Number);
      cells.push({ column, row });
    }
    return cells;
  }

  /** Neblina de exploração salva como pares [col,row] — compacto e sem strings. */
  serializeFog() {
    return this.getRevealedCells().map((cell) => [cell.column, cell.row]);
  }

  restoreFog(saved) {
    if (!Array.isArray(saved)) return;
    for (const entry of saved) {
      if (Array.isArray(entry) && Number.isFinite(entry[0]) && Number.isFinite(entry[1])) {
        this.revealedCells.add(`${entry[0]},${entry[1]}`);
      }
    }
    this.lastRevealKey = '';
  }

  nearbyResource(x, y, range = 58) {
    let closest = null;
    let distance = range;
    const check = (list) => {
      for (let i = 0; i < list.length; i += 1) {
        const resource = list[i];
        if (resource.nightOnly && !this.isNight) continue;
        if (!resource.node?.active) continue;
        const current = Phaser.Math.Distance.Between(x, y, resource.x, resource.y);
        if (current < distance) {
          closest = resource;
          distance = current;
        }
      }
    };
    check(this.resources);
    check(this.nightResources);
    return closest;
  }

  /** Todos os recursos visíveis num raio, do mais perto ao mais longe (loot rápido com R). */
  nearbyResources(x, y, range = 100) {
    const found = [];
    this.forEachResource((resource) => {
      if (resource.nightOnly && !this.isNight) return;
      if (resource.node?.active && Phaser.Math.Distance.Between(x, y, resource.x, resource.y) <= range) {
        found.push(resource);
      }
    });
    return found.sort((a, b) => Phaser.Math.Distance.Between(x, y, a.x, a.y) - Phaser.Math.Distance.Between(x, y, b.x, b.y));
  }

  harvest(resource) {
    this.scene.regionWorld?.onHarvest(resource);
    resource.bob.stop();
    resource.node.destroy();
    resource.glow.destroy();
    resource.hint?.destroy?.();
    if (this.sharedHint?.visible) this.sharedHint.setVisible(false);
    this.resources = this.resources.filter((entry) => entry !== resource);
    this.nightResources = this.nightResources.filter((entry) => entry !== resource);
  }
}
