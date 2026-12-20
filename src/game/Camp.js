import Phaser from 'phaser';
import { ensureNpcAnims, hasNpcSheet, npcOriginY, npcSheetKey } from './npcArt.js';
import { PixelCanvas } from '../art/pixel.js';
import { buildingFootprint } from './Obstacles.js';
import { buildingVisual, visualStage } from '../data/buildingVisuals.js';
import {
  BUILDING_DEFS,
  BUILDING_HIT_DURABILITY_LOSS,
  BUILDING_ORDER,
  BUILDING_REPAIR_COST,
  MAX_BUILDING_LEVEL,
  MAX_DURABILITY,
  buildingStat,
  canAfford,
  clampLevel,
  hasUnlock,
  isCampComplete,
  payCost,
  upgradeCost
} from '../data/buildings.js';
import { INVENTORY_CONFIG, INVENTORY_MAX_LEVEL, RESOURCE_TYPES, WORLD, inventorySlotsForLevel, inventoryUpgradeCost } from './config.js';
import { EquipmentSystem } from './EquipmentSystem.js';
import { CampDefense } from './CampDefense.js';
import { computeTowerLayout, computeWallLayout } from './CampLayout.js';
import { freeUnitsFor, slotsUsed, storeBundle, canStoreBundle } from './storageSlots.js';
import { quantizePixels } from '../art/palette.js';
import { OVERLAY_DEPTH } from './depths.js';
import {
  AUXILIARY_BUILDINGS,
  AUXILIARY_ORDER,
  auxiliaryProduction,
  auxiliaryStockTypes,
  auxiliaryUpgradeCost
} from '../data/auxiliaryBuildings.js';

export const AUXILIARY_COLLECTION_COOLDOWN_MS = 5 * 60 * 1000;

export const BUILDINGS = BUILDING_DEFS;

// Prédios com sprite do atlas; Fogueira, Muralha e Torre têm visual próprio.
const ATLAS_FRAMES = { forge: 'forge', farm: 'farm', house: 'house', market: 'store' };
const DAMAGED_TINT = 0xff9c8a;
// Postes de luz (relativos ao centro do acampamento), dos dois lados da trilha.
export const LAMP_POSTS = Object.freeze([[-78, 120], [78, 120]]);
const DESTROYED_TINT = 0x6b5751;

function migrateLegacyLevel(value) {
  const legacy = Math.max(0, Math.min(2, Number(value) || 0));
  return Math.min(3, legacy + 1);
}

export class Camp {
  constructor(scene, saved = {}) {
    this.scene = scene;
    const savedLevels = saved.levels ?? {};
    const version = Number(saved.buildingLevelsVersion) || 0;
    this.legacyForgeLevel = version >= 2 ? 0 : Math.max(0, Math.min(2, Number(savedLevels.forge) || 0));
    this.legacyForgeBonus = { attack: this.legacyForgeLevel * 4, defense: this.legacyForgeLevel };
    // v0/v1: níveis 0–2; v2: 1–3; v3: 7 prédios de 0/1–10.
    const legacy = (value) => (version >= 2 ? Number(value) || 1 : migrateLegacyLevel(value));
    this.levels = {};
    for (const key of BUILDING_ORDER) {
      let raw = savedLevels[key];
      if (version < 3 && ['forge', 'farm', 'house', 'market'].includes(key)) {
        raw = key === 'market' && version < 2 ? 1 : legacy(key === 'house' ? savedLevels.house ?? savedLevels.store : raw);
      }
      this.levels[key] = clampLevel(key, raw ?? BUILDING_DEFS[key].startLevel);
    }
    this.auxiliaryLevels = Object.fromEntries(AUXILIARY_ORDER.map((key) => [key, Math.max(1, Math.min(10, Number(saved.auxiliaryLevels?.[key]) || 1))]));
    this.auxiliaryStock = Object.fromEntries(Object.entries(saved.auxiliaryStock ?? {}).map(([type, amount]) => [type, Math.max(0, Math.floor(Number(amount) || 0))]));
    this.auxiliaryNextCollectionAt = Object.fromEntries(AUXILIARY_ORDER.map((key) => [
      key,
      Math.max(0, Number(saved.auxiliaryNextCollectionAt?.[key]) || 0)
    ]));
    this.durability = {};
    for (const key of BUILDING_ORDER) {
      const value = Number(saved.durability?.[key]);
      this.durability[key] = Number.isFinite(value) ? Math.max(0, Math.min(MAX_DURABILITY, value)) : MAX_DURABILITY;
    }
    this.x = WORLD.camp.x;
    this.y = WORLD.camp.y;
    // Item 19: acampamento maior (prédios na escala do herói) → alcance para abrir o menu maior.
    this.interactionRadius = 230;
    this.questKills = saved.questKills ?? 0;
    this.questClaimed = saved.questClaimed ?? false;
    this.dungeonRevealed = Boolean(saved.dungeonRevealed);
    this.lastAutoReviveDay = Number(saved.lastAutoReviveDay) || 0;
    this.lastLocalReviveNight = Number(saved.lastLocalReviveNight) || 0;
    this.dailyBuffDay = Number(saved.dailyBuffDay) || 0;
    // O nível comprado permanece igual nas migrações de capacidade.
    this.inventoryLevel = Math.min(INVENTORY_MAX_LEVEL, Math.max(1, Number(saved.inventoryLevel) || 1));
    this.equipment = new EquipmentSystem({
      saved: saved.crafted ?? {},
      unlockedRecipes: saved.unlockedRecipes ?? [],
      forgeLevel: this.levels.forge
    });
    this.storage = Object.fromEntries(Object.keys(RESOURCE_TYPES).map((type) => [type, 0]));
    this.secretChest = Object.fromEntries(Object.keys(RESOURCE_TYPES).map((type) => [type, 0]));
    for (const [target, source] of [[this.storage, saved.storage], [this.secretChest, saved.secretChest]]) {
      for (const [type, amount] of Object.entries(source ?? {})) {
        if (type in target && Number.isFinite(Number(amount))) target[type] = Math.max(0, Math.floor(Number(amount)));
      }
    }
    this.savedWallHp = (saved.wallHp === undefined || saved.wallHp === null) ? NaN : Number(saved.wallHp);
    this.visualVersion = 1;
    this.buildings = {};
    this.lightGlows = [];
    // Estágio visual atual de cada prédio (1, 4 ou 8), para trocar a arte só quando muda.
    this.visualStages = {};
    this.lampVisuals = [];
    if (scene) this.create();
  }

  /** Incrementa a versão visual do acampamento e notifica o renderizador 3D (Muralha, Torre, prédios). */
  bumpVisualVersion(key = null) {
    this.visualVersion = (this.visualVersion ?? 0) + 1;
    (this.scene?.world3d ?? this.scene?.world3D)?.onCampChanged?.(key);
    return this.visualVersion;
  }

  /** Layout determinístico da Muralha (funciona tanto com Phaser/3D quanto em testes headless). */
  getWallLayout() {
    if (this.defense) return this.defense.getWallLayout();
    return computeWallLayout({
      centerX: this.x,
      centerY: this.y,
      level: this.levels.wall,
      hp: this.savedWallHp,
      apothem: BUILDING_DEFS.wall.radius,
      doorOpenRatio: 0
    });
  }

  /** Layout determinístico das Torres de Vigia (funciona tanto com Phaser/3D quanto em testes headless). */
  getTowerLayout() {
    if (this.defense) return this.defense.getTowerLayout();
    return computeTowerLayout({
      centerX: this.x,
      centerY: this.y,
      level: this.levels.tower
    });
  }

  // ---------- Visual ----------

  create() {
    const scene = this.scene;
    this.fireGlow = scene.add.image(this.x, this.y + 10, 'buildings', 'warm-glow')
      .setScale(5)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(0.12)
      .setDepth(OVERLAY_DEPTH + 4500);
    this.lightGlows.push(this.fireGlow);
    this.fire = scene.add.sprite(this.x, this.y + 16, 'buildings', 'campfire-0')
      .setOrigin(0.5, 0.84)
      .setDepth(this.y + 18)
      .setInteractive({ useHandCursor: true })
      .play('campfire-loop');
    this.embers = scene.add.particles(this.x, this.y + 4, 'vfx', {
      frame: 'ember-0',
      lifespan: { min: 700, max: 1300 },
      speedX: { min: -8, max: 8 },
      speedY: { min: -34, max: -18 },
      scale: 1,
      alpha: { start: 1, end: 0 },
      blendMode: Phaser.BlendModes.ADD,
      frequency: 220,
      quantity: 1
    }).setDepth(this.y + 24);
    this.buildings.campfire = { sprite: this.fire, label: this.makeLabel('campfire', this.fire.x, this.fire.y - 46), sprites: [this.fire] };
    this.fire.on('pointerdown', (pointer, localX, localY, event) => {
      event?.stopPropagation?.();
      this.scene.openBuilding?.('campfire');
    });

    for (const key of Object.keys(ATLAS_FRAMES)) this.buildings[key] = this.drawBuilding(key);
    this.createAuxiliaryBuildings();

    const forge = this.buildings.forge.sprite;
    this.smoke = scene.add.sprite(forge.x + 36, forge.y - 144, 'buildings', 'smoke-0')
      .setOrigin(0.5, 1)
      .setDepth(forge.y - 36)
      .setAlpha(0.82)
      .play('forge-smoke');

    // Postes dos dois lados da trilha, entre a fogueira e o portão (lampião ~70 px acima do chão).
    for (const [x, y] of LAMP_POSTS.map(([dx, dy]) => [this.x + dx, this.y + dy])) {
      const glow = scene.add.image(x, y - 70, 'buildings', 'warm-glow')
        .setScale(1.4)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setAlpha(0.08)
        .setDepth(OVERLAY_DEPTH + 4501 + y / 1000);
      this.lightGlows.push(glow);
      const lamp = scene.add.image(x, y, 'buildings', 'lamp').setOrigin(0.5, 0.95).setDepth(y + 12);
      scene.obstacles?.add(x, y - 3, 14, 8);
      lamp.lightX = x;
      lamp.lightY = y - 70;
      this.lampVisuals.push(lamp);
    }

    this.createAnimalPen();
    this.defense = new CampDefense(scene, this, { wallHp: this.savedWallHp });
    this.buildings.wall = this.defense.wallBuilding;
    this.buildings.tower = this.defense.towerBuilding;

    this.flickerIndex = 0;
    scene.time.addEvent({
      delay: 170,
      loop: true,
      callback: () => {
        if ((this.lightLevel ?? 0) < 0.3) return;
        this.flickerIndex = (this.flickerIndex + 1) % 3;
        const offsets = [0.04, 0, -0.02];
        this.fireGlow.setAlpha(0.42 + offsets[this.flickerIndex]);
      }
    });
    // Posiciona a placa "ACAMPAMENTO • C" mais ao sul na avenida do portão, separada do Vigia (-80, +241) no celular.
    this.campBanner = scene.add.text(this.x + 14, this.y + 286, scene.sys.game.device.input.touch ? 'VILA CENTRAL' : 'VILA CENTRAL  •  C', {
      fontFamily: 'Press Start 2P', fontSize: '8px', color: '#f8e7ba',
      backgroundColor: '#1d2b24d9', padding: { x: 8, y: 5 }
    }).setOrigin(0.5).setDepth(1000).setScale(0.5);
    this.createPlazaNpcs();
    this.refreshVisuals();
  }

  /**
   * Pontos interativos vivos na praça da vila (Boticária Lívia, Lina Mercadora e Marco Rúnico / Portal):
   * usam as folhas pintadas Nano Banana já carregadas, exibem emblema dourado "!" / "?" quando há
   * missão das Crônicas da Vila pronta e abrem sua construção auxiliar / missão ao clicar ou apertar E.
   */
  createPlazaNpcs() {
    const scene = this.scene;
    const spots = [
      {
        id: 'boticaLivia',
        name: 'BOTICÁRIA LÍVIA',
        sheet: 'curandeira',
        dx: 116,
        dy: -92,
        buildingKey: 'apothecary',
        questNpcIds: ['boticaLivia']
      },
      {
        id: 'mercadoraLina',
        name: 'LINA MERCADORA',
        sheet: 'selma',
        fallbackSheet: 'mercador',
        dx: 148,
        dy: 84,
        buildingKey: 'merchantStall',
        questNpcIds: ['mercadoraLina']
      },
      {
        id: 'marcoRunico',
        name: 'MARCO RÚNICO',
        sheet: null,
        dx: -268,
        dy: 56,
        buildingKey: 'runeArch',
        questNpcIds: ['guardiaoDurn', 'vigiaOrdem']
      }
    ];
    this.plazaNpcs = [];
    for (const spot of spots) {
      const x = this.x + spot.dx;
      const y = this.y + spot.dy;
      let sprite = null;
      let headOffset = 46;
      if (spot.sheet) {
        const sheetId = hasNpcSheet(scene, spot.sheet)
          ? spot.sheet
          : (spot.fallbackSheet && hasNpcSheet(scene, spot.fallbackSheet) ? spot.fallbackSheet : null);
        if (sheetId && ensureNpcAnims(scene, sheetId)) {
          const key = npcSheetKey(sheetId);
          sprite = scene.add.sprite(x, y, key)
            .setOrigin(0.5, npcOriginY(sheetId))
            .setDepth(y + 24)
            .setInteractive({ useHandCursor: true });
          const idleKey = `${key}-idle`;
          if (scene.anims.exists(idleKey)) sprite.play({ key: idleKey, startFrame: Math.floor(Math.random() * 4) });
          headOffset = 54;
        }
      } else {
        // Zona clicável transparente sobre o Portal Dourado / Marco Rúnico da praça.
        sprite = scene.add.zone(x, y - 22, 62, 68)
          .setOrigin(0.5)
          .setDepth(y + 20)
          .setInteractive({ useHandCursor: true });
        sprite.skipBillboard = true;
        headOffset = 68;
      }
      if (!sprite) continue;
      const label = scene.add.text(x, y - headOffset, spot.name, {
        fontFamily: 'Press Start 2P', fontSize: '8px', color: '#f8edcc',
        backgroundColor: '#1d2b24d9', padding: { x: 5, y: 3 }
      }).setOrigin(0.5).setScale(0.5).setDepth(y + 900);
      const marker = scene.add.text(x, y - headOffset - 13, '!', {
        fontFamily: 'Press Start 2P', fontSize: '10px', color: '#ffd76b',
        stroke: '#2a1d14', strokeThickness: 4
      }).setOrigin(0.5).setDepth(y + 901).setVisible(false);
      const entry = { ...spot, x, y, sprite, label, marker };
      sprite.on('pointerdown', (_pointer, _lx, _ly, event) => {
        event?.stopPropagation?.();
        scene.interactPlazaNpc?.(entry);
      });
      scene.hudCamera?.ignore([sprite, label, marker]);
      this.plazaNpcs.push(entry);
    }
    this.refreshPlazaMarkers();
  }

  /** Atualiza os emblemas dourados "!" / "?" sobre Lívia, Lina e o Marco Rúnico conforme as Crônicas da Vila. */
  refreshPlazaMarkers() {
    const sq = this.scene?.sideQuests;
    if (!this.plazaNpcs?.length) return;
    const ctx = this.scene?.sideQuestContext?.() ?? {};
    for (const npc of this.plazaNpcs) {
      let badge = null;
      let color = '#ffd76b';
      if (sq?.npcQuestState) {
        for (const qNpcId of npc.questNpcIds) {
          const info = sq.npcQuestState(qNpcId, ctx);
          if (info?.status === 'ready') { badge = '?'; color = '#7ff0a0'; break; }
          if (info?.status === 'available' && !badge) { badge = '!'; color = '#ffd76b'; }
        }
      }
      if (badge) {
        npc.marker.setText(badge).setColor(color).setVisible(true);
      } else {
        npc.marker.setVisible(false);
      }
    }
  }

  /** Ponto interativo da praça mais próximo do jogador (para interação com E). */
  nearestPlazaNpc(x, y, range = 62) {
    let best = null;
    let bestDist = range;
    for (const npc of this.plazaNpcs ?? []) {
      const dist = Phaser.Math.Distance.Between(x, y, npc.x, npc.y);
      if (dist < bestDist) {
        best = npc;
        bestDist = dist;
      }
    }
    return best;
  }

  makeLabel(key, x, y) {
    return this.scene.add.text(x, y, '', {
      fontFamily: 'Press Start 2P', fontSize: '8px', color: '#f8edcc',
      backgroundColor: '#1d2b24d9', padding: { x: 5, y: 4 }
    }).setOrigin(0.5).setDepth(y + 80).setScale(0.5);
  }

  drawBuilding(key) {
    const definition = BUILDING_DEFS[key];
    const x = this.x + definition.position.x;
    const y = this.y + definition.position.y;
    const visual = buildingVisual(key, this.levels[key]);
    const sprite = this.scene.add.image(x, y, 'buildings', visual?.frame ?? ATLAS_FRAMES[key])
      .setOrigin(0.5, 0.84)
      .setDepth(y + 10)
      .setInteractive({ useHandCursor: true });
    sprite.on('pointerdown', (pointer, localX, localY, event) => {
      event?.stopPropagation?.();
      this.scene.openBuilding?.(key);
    });
    // Luz da noite na porta/janela acesa do prédio (ver BUILDING_VISUALS[...].light).
    const glow = this.scene.add.image(x + (visual?.light?.x ?? 0), y + (visual?.light?.y ?? -40), 'buildings', 'warm-glow')
      .setScale(key === 'forge' ? 3.2 : 2.8)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(0.05)
      .setDepth(OVERLAY_DEPTH + 4501 + y / 1000);
    if (key === 'forge') glow.setTint(0xff9a4a);
    this.animateStructure(sprite, glow, key.length * 97);
    this.lightGlows.push(glow);
    const building = { sprite, glow, label: this.makeLabel(key, x, y - 55), sprites: [sprite], obstacles: [] };
    this.placeFootprint(key, building, visual?.stage ?? 1);
    return building;
  }

  // Serraria e mina ficam dentro do anel da muralha, entre os prédios laterais
  // e a fogueira. Suas artes são independentes do atlas legado e evoluem com
  // os estágios visuais já usados pelo acampamento.
  /** Escala proporcional ao tamanho real da textura (mantém largura ~200/204/210 px independente da resolução do PNG). */
  auxiliaryDisplayScale(sprite, stage) {
    const targetWidth = stage === 1 ? 200 : stage === 4 ? 204 : 210;
    const texWidth = sprite?.width || (stage === 1 ? 1536 : stage === 4 ? 1402 : 1312);
    return targetWidth / Math.max(1, texWidth);
  }

  createAuxiliaryBuildings() {
    const definitions = {
      // Cantos superiores internos: ficam a mais de um prédio de distância
      // da fogueira, do portão, do curral e dos prédios centrais.
      sawmill: { x: -260, y: -155, sourceLevel: 'farm', label: 'SERRARIA' },
      mine: { x: 260, y: -155, sourceLevel: 'forge', label: 'MINA' }
    };
    this.auxiliaryBuildings = {};
    for (const [key, definition] of Object.entries(definitions)) {
      const level = this.auxiliaryLevels[key] ?? 1;
      const stage = visualStage(level);
      const sprite = this.scene.add.image(this.x + definition.x, this.y + definition.y, `camp-${key}-${stage}`)
        .setOrigin(0.5, 0.86)
        .setDepth(this.y + definition.y + 10)
        .setInteractive({ useHandCursor: true });
      sprite.setScale(this.auxiliaryDisplayScale(sprite, stage));
      sprite.on('pointerdown', (pointer, localX, localY, event) => {
        event?.stopPropagation?.();
        this.scene.openBuilding?.(key);
      });
      this.scene.obstacles?.add(sprite.x, sprite.y + 8, 86, 28);
      const label = this.makeLabel(key, sprite.x, sprite.y - 78);
      label.setText(`${definition.label} • NV ${level}`);
      this.animateStructure(sprite, null, key.length * 113);
      this.auxiliaryBuildings[key] = { sprite, label, definition, stage };
    }
  }

  animateStructure(sprite, glow, seed = 0) {
    const baseY = sprite.y;
    this.scene.tweens.add({
      targets: sprite,
      y: baseY - 1,
      duration: 2200 + (seed % 700),
      ease: 'Sine.easeInOut',
      yoyo: true,
      repeat: -1,
      delay: seed % 500
    });
    if (glow) {
      this.scene.tweens.add({
        targets: glow,
        alpha: { from: 0.04, to: 0.1 },
        duration: 1500 + (seed % 600),
        ease: 'Sine.easeInOut',
        yoyo: true,
        repeat: -1,
        delay: seed % 300
      });
    }
  }

  /** Colisão da base conforme o estágio (cada estágio tem um tamanho de prédio). */
  placeFootprint(key, building, stage) {
    const obstacles = this.scene.obstacles;
    if (!obstacles) return;
    obstacles.remove(building.obstacles);
    const base = buildingFootprint(key, stage);
    building.obstacles = base ? [obstacles.add(building.sprite.x + base.x, building.sprite.y + base.y, base.width, base.height)] : [];
  }

  labelText(key) {
    const level = this.levels[key];
    const definition = BUILDING_DEFS[key];
    if (level === 0) return `${definition.name.toUpperCase()}  •  CONSTRUIR`;
    const state = this.durability[key] === 0 ? ' X' : this.durability[key] < MAX_DURABILITY ? ' !' : '';
    return `${definition.name.toUpperCase()}  •  NV ${level}${state}`;
  }

  refreshVisuals() {
    if (!this.scene) return;
    for (const key of BUILDING_ORDER) {
      const building = this.buildings[key];
      if (!building) continue;
      building.label?.setText(this.labelText(key));
      this.applyVisual(key);
      const durability = this.durability[key];
      building.glow?.setVisible(durability > 0 && this.isBuilt(key));
      // O nível agora aparece na própria arte (evolução visual); o tom só indica dano.
      const tint = durability === 0 ? DESTROYED_TINT : durability < MAX_DURABILITY ? DAMAGED_TINT : null;
      for (const sprite of building.sprites ?? [building.sprite]) {
        if (!sprite?.setTint) continue;
        if (tint === null) sprite.clearTint();
        else sprite.setTint(tint);
      }
    }
    this.refreshAnimalPen();
    this.refreshAuxiliaryBuildings();
  }

  refreshAuxiliaryBuildings() {
    for (const [key, building] of Object.entries(this.auxiliaryBuildings ?? {})) {
      const level = this.auxiliaryLevels[key] ?? 1;
      const stage = visualStage(level);
      building.label.setText(`${building.definition.label} • NV ${level}`);
      if (stage === building.stage) continue;
      building.stage = stage;
      building.sprite.setTexture(`camp-${key}-${stage}`);
      building.sprite.setScale(this.auxiliaryDisplayScale(building.sprite, stage));
    }
  }

  /**
   * Troca a arte do prédio conforme o nível (1–3, 4–7, 8+). Mantém posição,
   * clique, colisão e luz; na evolução durante o jogo, mostra um brilho rápido.
   */
  applyVisual(key) {
    if (key === 'wall' || key === 'tower') return;
    const building = this.buildings[key];
    const sprite = building?.sprite;
    const visual = buildingVisual(key, this.levels[key]);
    if (!sprite || !visual) return;
    const previous = this.visualStages[key];
    if (previous === visual.stage) return;
    this.visualStages[key] = visual.stage;
    if (visual.animation) sprite.play(visual.animation);
    else sprite.setFrame(visual.frame);
    const height = sprite.frame.height;
    if (sprite.input?.hitArea) sprite.input.hitArea.setTo(0, 0, sprite.frame.width, height);
    // Nome "CASA • NV 1" logo acima do telhado (topo real da arte, não do quadro).
    building.label?.setY(sprite.y - height * 0.84 + (visual.labelTop ?? 0) - (key === 'campfire' ? 6 : 4));
    if (key !== 'campfire') {
      this.placeFootprint(key, building, visual.stage);
      if (building.glow) building.glow.setPosition(sprite.x + (visual.light?.x ?? 0), sprite.y + (visual.light?.y ?? -40));
    }
    if (key === 'forge' && this.smoke) {
      this.smoke.setVisible(Boolean(visual.smoke));
      if (visual.smoke) this.smoke.setPosition(sprite.x + visual.smoke.x, sprite.y + visual.smoke.y).setDepth(sprite.y + visual.smoke.y + 7);
    }
    if (previous !== undefined) this.celebrateEvolution(key, sprite, visual.stage);
  }

  celebrateEvolution(key, sprite, stage) {
    const scene = this.scene;
    if (!scene?.add) return;
    const burst = scene.add.particles(sprite.x, sprite.y - sprite.frame.height * 0.45, 'vfx', {
      frame: ['spark-0', 'spark-1'],
      speed: { min: 30, max: 90 },
      lifespan: 650,
      scale: { start: 1, end: 0 },
      alpha: { start: 1, end: 0 },
      blendMode: Phaser.BlendModes.ADD,
      emitting: false
    }).setDepth(sprite.y + 60);
    scene.hudCamera?.ignore(burst);
    burst.explode(18);
    scene.time.delayedCall(900, () => burst.destroy());
    sprite.setScale(1, 0.9);
    scene.tweens.add({ targets: sprite, scaleY: 1, duration: 260, ease: 'Back.out' });
    const name = BUILDING_DEFS[key]?.name ?? key;
    scene.ui?.showMessage?.(`${name} evoluiu! Nova aparência (estágio ${stage === 8 ? 'avançado' : 'melhorado'}).`);
  }

  createAnimalPen() {
    // Item 19: curral à direita da trilha, na frente do mercado; cerca 72x36 (2,25x), mourões a cada 63 px.
    const cx = this.x + 175;
    const cy = this.y + 205;
    const halfWidth = 94;
    const halfHeight = 46;
    this.pen = { cx, cy, halfWidth, halfHeight, fences: [] };
    for (let x = cx - halfWidth + 31; x < cx + halfWidth; x += 63) {
      this.pen.fences.push(this.scene.add.image(x, cy - halfHeight, 'buildings', 'fence').setDepth(cy - halfHeight));
      this.pen.fences.push(this.scene.add.image(x, cy + halfHeight, 'buildings', 'fence').setDepth(cy + halfHeight + 5));
    }
    // Lados: cerca norte-sul própria ('fence-v'); a antiga girada 90° só se o atlas não tiver o quadro.
    const sideFrame = this.scene.textures.get('buildings').has('fence-v');
    if (sideFrame) {
      // Pedaços de 72 px (base = pé dos mourões) cobrindo do topo até a cerca de baixo.
      for (let base = cy - halfHeight + 66; base <= cy + halfHeight + 14; base += 63) {
        for (const x of [cx - halfWidth, cx + halfWidth]) {
          this.pen.fences.push(this.scene.add.image(x, base, 'buildings', 'fence-v').setOrigin(0.5, 1).setDepth(base));
        }
      }
    } else {
      for (let y = cy - halfHeight + 14; y < cy + halfHeight; y += 24) {
        for (const x of [cx - halfWidth, cx + halfWidth]) this.pen.fences.push(this.scene.add.image(x, y, 'buildings', 'fence').setAngle(90).setDepth(y + 2));
      }
    }
    this.createCowTexture();
    this.animals = [];
  }

  /** Cercado e animais acompanham o nível da Fazenda (nível 1: sem cercado). */
  refreshAnimalPen() {
    if (!this.pen) return;
    const level = this.levels.farm;
    const unlocked = BUILDING_DEFS.farm.animals;
    const wanted = [];
    if (level >= unlocked.egg) wanted.push('chicken', 'chicken');
    if (level >= unlocked.wool) wanted.push('sheep');
    if (level >= unlocked.milk) wanted.push('cow');
    if (level >= unlocked.pork) wanted.push('pig');
    for (const fence of this.pen.fences) fence.setVisible(level >= unlocked.egg);
    const current = this.animals.map((animal) => animal.type).join(',');
    if (current === wanted.join(',')) return;
    for (const animal of this.animals) {
      this.scene.tweens.killTweensOf(animal.sprite);
      animal.sprite.destroy();
    }
    this.animals = [];
    const { cx, cy, halfWidth, halfHeight } = this.pen;
    for (const [index, type] of wanted.entries()) {
      let sprite;
      if (hasNpcSheet(this.scene, type) && ensureNpcAnims(this.scene, type)) {
        // Pintados (G-npcs): andam com as patas e param de animar quando param.
        sprite = this.scene.add.sprite(cx, cy, npcSheetKey(type), 0)
          .setOrigin(0.5, npcOriginY(type))
          .setDepth(cy + 20 + index)
          .play(`${npcSheetKey(type)}-move`);
      } else if (type === 'cow') {
        sprite = this.scene.add.sprite(cx, cy, 'camp-cow').setOrigin(0.5, 0.84).setDepth(cy + 20 + index);
      } else {
        const frame = type === 'sheep' ? 1 : type === 'pig' ? 5 : 9;
        sprite = this.scene.add.sprite(cx, cy, 'livestock', frame)
          .setOrigin(0.5, 0.84)
          .setDepth(cy + 20 + index)
          .play(`${type}-walk`);
      }
      this.scene.hudCamera?.ignore(sprite);
      const animal = { sprite, type, cx, cy, halfWidth, halfHeight };
      this.animals.push(animal);
      this.wanderAnimal(animal);
    }
  }

  createCowTexture() {
    if (this.scene.textures.exists('camp-cow')) return;
    const texture = this.scene.textures.createCanvas('camp-cow', 32, 32);
    // Vaca malhada de perfil, virada para a direita.
    const cow = new PixelCanvas(32, 32);
    cow.shadow(15, 28, 12, 2.2, 105);
    for (const [x, back] of [[8, true], [11, false], [19, true], [22, false]]) {
      cow.rect(x, 21, 3, 6, back ? '#b9b1a0' : '#e5dfcf');
      cow.rect(x, 26, 3, 1, '#3b3632');
    }
    cow.shadedEllipse(15, 17, 11, 6.5, ['#b9b1a0', '#e5dfcf', '#f5f1e6', '#ffffff']);
    for (const [x, y, rx, ry] of [[10, 15, 3.5, 2.5], [19, 19, 3, 2], [16, 13, 2, 1.5]]) cow.ellipse(x, y, rx, ry, '#3b3632');
    cow.shadedEllipse(26, 12, 4.5, 4.5, ['#b9b1a0', '#e5dfcf', '#f5f1e6', '#ffffff']);
    cow.rect(27, 14, 4, 3, '#e9a7a0');
    cow.pixel(30, 15, '#7a3b3c');
    cow.pixel(27, 11, '#1a1414');
    cow.rect(22, 8, 2, 2, '#3b3632');
    cow.rect(24, 6, 1, 2, '#efe4c6');
    cow.rect(28, 6, 1, 2, '#efe4c6');
    cow.rect(18, 22, 3, 2, '#e9a7a0');
    cow.line(4, 15, 2, 21, '#b9b1a0');
    cow.pixel(2, 22, '#3b3632');
    cow.outline();
    texture.getContext().putImageData(new ImageData(quantizePixels(cow).data, 32, 32), 0, 0);
    texture.setFilter(Phaser.Textures.FilterMode.NEAREST);
    texture.refresh();
  }

  wanderAnimal(animal) {
    const { sprite, cx, cy, halfWidth, halfHeight } = animal;
    if (!sprite.active) return;
    const x = cx + Phaser.Math.Between(-halfWidth + 16, halfWidth - 16);
    const y = cy + Phaser.Math.Between(-halfHeight + 10, halfHeight - 10);
    sprite.setFlipX(x < sprite.x);
    if (sprite.anims?.isPaused) sprite.anims.resume();
    this.scene.tweens.add({
      targets: sprite,
      x,
      y,
      duration: Phaser.Math.Between(1800, 3600),
      ease: 'Linear',
      onUpdate: () => sprite.setDepth(sprite.y + 20),
      onComplete: () => {
        // Parado entre um passeio e outro: os pintados param as patas.
        if (sprite.anims?.currentAnim?.key?.startsWith('npcsheet-')) sprite.anims.pause();
        this.scene.time.delayedCall(Phaser.Math.Between(250, 900), () => this.wanderAnimal(animal));
      }
    });
  }

  /** Luzes que abrem a escuridão à noite: fogueira, postes, prédios, torres e portão. */
  getLightSources() {
    const buildings = Object.keys(ATLAS_FRAMES)
      .filter((key) => this.buildings[key]?.glow && this.isBuilt(key) && this.durability[key] > 0)
      .map((key) => {
        const glow = this.buildings[key].glow;
        return { object: glow, x: glow.x, y: glow.y, radius: key === 'forge' ? 150 : 120, kind: key === 'forge' ? 'forge' : 'lamp' };
      });
    return [
      ...(this.scene.vale?.dark ? [] : [{ object: this.fire, x: this.fire.x, y: this.fire.y - 10, radius: 200, kind: 'fire' },
      ...this.lampVisuals.map((lamp) => ({ object: lamp, x: lamp.lightX ?? lamp.x, y: lamp.lightY ?? lamp.y, radius: 120, kind: 'lamp' }))]),
      ...buildings,
      ...(this.defense?.lightSources?.() ?? [])
    ];
  }

  /** Área do acampamento que fica toda iluminada à noite: dentro da muralha, ou o raio de proteção da fogueira. */
  getLightArea() {
    if (this.scene.vale?.dark) return null;
    const wallUp = this.defense?.wallStanding;
    const radius = wallUp ? this.defense.radius : Math.max(this.protectRadius, 0);
    return radius > 0 ? { x: this.x, y: this.y, radius } : null;
  }

  setLightLevel(level) {
    this.lightLevel = level;
    const glowAlpha = level >= 0.4 ? 0.42 : level >= 0.3 ? 0.34 : level >= 0.15 ? 0.2 : 0.07;
    // O halo de verdade vem do LightingSystem (Fase 20E); estes brilhos ficam só como reforço leve.
    this.lightGlows.forEach((glow, index) => glow.setAlpha((index === 0 ? glowAlpha + 0.04 : glowAlpha) * 0.3));
    this.defense?.setLightLevel?.(glowAlpha);
  }

  setNight(isNight) {
    this.setLightLevel(isNight ? 0.36 : 0);
  }

  isNear(x, y) {
    return Phaser.Math.Distance.Between(x, y, this.x, this.y) < this.interactionRadius;
  }

  // ---------- Estado dos prédios ----------

  isBuilt(key) {
    return this.levels[key] >= 1;
  }

  /** 1 intacto, 0.5 danificado, 0 destruído ou não construído. */
  efficiency(key) {
    if (!this.isBuilt(key)) return 0;
    const durability = this.durability[key];
    if (durability <= 0) return 0;
    return durability < MAX_DURABILITY ? 0.5 : 1;
  }

  stat(key, stat) {
    return buildingStat(key, stat, this.levels[key]);
  }

  unlocked(key, unlock) {
    return hasUnlock(key, unlock, this.levels[key]) && this.efficiency(key) > 0;
  }

  get protectRadius() {
    return this.efficiency('campfire') > 0 ? this.stat('campfire', 'protectRadius') : 0;
  }

  get campfireRegen() {
    return (this.stat('campfire', 'regenPerSecond') ?? 0) * this.efficiency('campfire');
  }

  get fireResistance() {
    return this.efficiency('campfire') > 0 ? this.stat('campfire', 'fireResistance') ?? 0 : 0;
  }

  get dragonShield() {
    return this.efficiency('campfire') > 0 ? this.stat('campfire', 'dragonShield') ?? 0 : 0;
  }

  get isComplete() {
    return isCampComplete(this.levels);
  }

  paymentSources() {
    return { inventory: this.scene?.inventory, storage: this.storage, economy: this.scene?.economy };
  }

  canPay(cost) {
    return canAfford(cost, this.paymentSources());
  }

  pay(cost) {
    return payCost(cost, this.paymentSources());
  }

  upgradeCostFor(key) {
    return upgradeCost(key, this.levels[key] + 1);
  }

  auxiliaryUpgradeCostFor(key) {
    return auxiliaryUpgradeCost(key, (this.auxiliaryLevels[key] ?? 1) + 1);
  }

  upgradeAuxiliary(key) {
    if (!AUXILIARY_BUILDINGS[key]) return { ok: false, message: 'Construção desconhecida.' };
    const next = (this.auxiliaryLevels[key] ?? 1) + 1;
    const cost = auxiliaryUpgradeCost(key, next);
    if (!cost) return { ok: false, message: 'Nível máximo atingido.' };
    if (!this.pay(cost)) return { ok: false, message: 'Recursos insuficientes.' };
    this.auxiliaryLevels[key] = next;
    this.refreshAuxiliaryBuildings();
    this.bumpVisualVersion(key);
    return { ok: true, message: `${AUXILIARY_BUILDINGS[key].name} melhorada para o nível ${next}!` };
  }

  collectAuxiliary(key) {
    const level = this.auxiliaryLevels[key];
    if (!level) return { ok: false, message: 'Construção desconhecida.' };
    const now = Date.now();
    const nextAt = this.auxiliaryNextCollectionAt[key] ?? 0;
    if (now < nextAt) {
      const seconds = Math.ceil((nextAt - now) / 1000);
      return { ok: false, reason: 'cooldown', nextAt, remainingSeconds: seconds, message: `A próxima coleta estará disponível em ${Math.floor(seconds / 60)}min ${seconds % 60}s.` };
    }
    const produced = auxiliaryProduction(key, level);
    const allowedTypes = new Set([...auxiliaryStockTypes(key), ...Object.keys(produced)]);
    const delivered = {};
    const pending = {};
    for (const type of allowedTypes) {
      const queued = (this.auxiliaryStock[type] ?? 0) + (produced[type] ?? 0);
      if (queued > 0) pending[type] = queued;
    }
    for (const [type, amount] of Object.entries(pending)) {
      const toBag = Math.min(amount, this.scene?.inventory?.freeUnitsFor?.(type) ?? 0);
      if (toBag > 0) this.scene.inventory.add(type, toBag);
      const rest = amount - toBag;
      let stored = 0;
      if (rest > 0) {
        stored = this.storageCanAccept({ [type]: rest }) ? this.store({ [type]: rest }).stored[type] ?? 0 : 0;
        if (stored < rest) this.auxiliaryStock[type] = rest - stored;
        else delete this.auxiliaryStock[type];
      } else delete this.auxiliaryStock[type];
      if (toBag + stored > 0) delivered[type] = toBag + stored;
    }
    const total = Object.values(delivered).reduce((sum, value) => sum + value, 0);
    if (total > 0) {
      this.auxiliaryNextCollectionAt[key] = now + AUXILIARY_COLLECTION_COOLDOWN_MS;
      return { ok: true, delivered, nextAt: this.auxiliaryNextCollectionAt[key], message: `${AUXILIARY_BUILDINGS[key].name}: ${Object.entries(delivered).map(([type, amount]) => `${amount} ${RESOURCE_TYPES[type]?.label?.toLowerCase() ?? type}`).join(', ')}. Próxima coleta em 5 min.` };
    }
    return { ok: false, message: 'Mochila e armazém estão cheios.' };
  }

  upgrade(key) {
    const definition = BUILDING_DEFS[key];
    if (!definition) return { ok: false, message: 'Construção desconhecida.' };
    const nextLevel = this.levels[key] + 1;
    if (nextLevel > MAX_BUILDING_LEVEL) return { ok: false, message: 'Nível máximo atingido.' };
    if (this.isBuilt(key) && this.durability[key] < MAX_DURABILITY) {
      return { ok: false, message: `Repare ${definition.name.toLowerCase()} antes de melhorar.` };
    }
    const cost = upgradeCost(key, nextLevel);
    if (!cost || !this.pay(cost)) return { ok: false, message: 'Recursos insuficientes.' };
    const wasComplete = this.isComplete;
    this.levels[key] = nextLevel;
    this.durability[key] = MAX_DURABILITY;
    if (key === 'forge') this.equipment.forgeLevel = nextLevel;
    if (key === 'wall' || key === 'tower') this.defense?.onLevelChanged(key);
    if (key === 'wall') this.defense?.setupEnemyCollision(this.scene?.enemies);
    this.refreshVisuals();
    this.bumpVisualVersion(key);
    const sprite = this.buildings[key]?.sprite;
    if (sprite) this.scene?.effects?.spawnHit(sprite.x, sprite.y - 12, 0xffd77a, 10);
    const verb = nextLevel === 1 ? 'construída' : 'melhorada para o nível';
    const message = nextLevel === 1 ? `${definition.name} ${verb}!` : `${definition.name} ${verb} ${nextLevel}!`;
    return { ok: true, message, completed: !wasComplete && this.isComplete };
  }

  repairCostFor(key) {
    if (!this.isBuilt(key) || this.durability[key] >= MAX_DURABILITY) return null;
    return { ...BUILDING_REPAIR_COST };
  }

  repair(key) {
    const cost = this.repairCostFor(key);
    if (!cost) return { ok: false, message: 'Este prédio não precisa de reparo.' };
    if (!this.pay(cost)) return { ok: false, message: 'Reparo custa 5 madeiras.' };
    this.durability[key] = MAX_DURABILITY;
    this.refreshVisuals();
    this.bumpVisualVersion(key);
    return { ok: true, message: `${BUILDING_DEFS[key].name} reparado.` };
  }

  // ---------- Evolução da mochila ----------

  get inventorySlots() {
    return inventorySlotsForLevel(this.inventoryLevel);
  }

  /** Custo para evoluir para o próximo nível (null se já estiver no máximo). */
  inventoryUpgradeCostFor() {
    const next = this.inventoryLevel + 1;
    return inventoryUpgradeCost(next);
  }

  /** Evolui a mochila para o próximo nível (24 → 36 → 48), pagando do inventário/armazém/moedas. */
  upgradeInventory() {
    const nextLevel = this.inventoryLevel + 1;
    if (nextLevel > INVENTORY_MAX_LEVEL) {
      return { ok: false, message: 'Mochila já está no tamanho máximo.' };
    }
    const cost = inventoryUpgradeCost(nextLevel);
    if (!cost || !this.pay(cost)) return { ok: false, message: 'Recursos insuficientes para evoluir a mochila.' };
    this.inventoryLevel = nextLevel;
    // Aplica imediatamente ao inventário do jogador.
    if (this.scene?.inventory) {
      this.scene.inventory.maxSlots = Math.max(this.scene.inventory.maxSlots, inventorySlotsForLevel(nextLevel));
    }
    this.refreshVisuals();
    return { ok: true, message: `Mochila evoluída para ${this.inventorySlots} espaços!`, level: this.inventoryLevel, slots: this.inventorySlots };
  }

  /** Golpe de um invasor: tira 10% da durabilidade. Devolve true se o prédio foi destruído agora. */
  damageBuilding(key, amount = BUILDING_HIT_DURABILITY_LOSS) {
    if (!this.isBuilt(key) || this.durability[key] <= 0) return false;
    this.durability[key] = Math.max(0, this.durability[key] - amount);
    this.refreshVisuals();
    this.bumpVisualVersion(key);
    return this.durability[key] === 0;
  }

  /** Alvos atacáveis por invasores (a Muralha tem HP próprio). */
  attackableBuildings() {
    const targets = [];
    for (const key of BUILDING_ORDER) {
      if (key === 'wall' || !this.isBuilt(key) || this.durability[key] <= 0) continue;
      for (const sprite of this.buildings[key]?.sprites ?? []) {
        if (sprite.visible) targets.push({ key, x: sprite.x, y: sprite.y });
      }
    }
    return targets;
  }

  get allBuildingsDestroyed() {
    return BUILDING_ORDER
      .filter((key) => key !== 'wall' && this.isBuilt(key))
      .every((key) => this.durability[key] <= 0);
  }

  // ---------- Ferreiro ----------

  hasTool(tool) {
    return this.equipment.hasTool(tool);
  }

  get pickaxeTier() {
    return this.equipment.pickaxeTier;
  }

  forgeAvailable() {
    return this.efficiency('forge') > 0;
  }

  craft(recipeId) {
    if (!this.forgeAvailable()) return { ok: false, message: 'O ferreiro está destruído. Repare-o primeiro.' };
    const result = this.equipment.craft(recipeId, (cost) => this.pay(cost));
    if (!result.ok) return result;
    this.scene?.player?.recalculateEquipment?.(this.equipment);
    const forge = this.buildings.forge?.sprite;
    if (forge) this.scene?.effects?.spawnHit(forge.x, forge.y - 14, 0xffd77a, 12);
    return result;
  }

  // ---------- Armazém da Casa (slots) ----------

  get storageStackSize() {
    return BUILDING_DEFS.house.storageStackSize;
  }

  get storageSlots() {
    return this.stat('house', 'storageSlots');
  }

  /** Total de unidades guardadas (mantido para a interface antiga). */
  get storageUsed() {
    return Object.values(this.storage).reduce((sum, amount) => sum + amount, 0);
  }

  get storageSlotsUsed() {
    return slotsUsed(this.storage, this.storageStackSize);
  }

  get storageCapacity() {
    const slots = this.storageSlots;
    return slots === null ? Infinity : slots * this.storageStackSize;
  }

  get storageLabel() {
    const slots = this.storageSlots;
    return slots === null ? `${this.storageSlotsUsed} slots (ilimitado)` : `${this.storageSlotsUsed}/${slots} slots`;
  }

  storageAccessible() {
    return this.efficiency('house') > 0;
  }

  storageCanAccept(bundle = {}) {
    return canStoreBundle(this.storage, bundle, this.storageSlots, this.storageStackSize);
  }

  store(bundle = {}) {
    return storeBundle(this.storage, bundle, this.storageSlots, this.storageStackSize);
  }

  storeAll(inventory) {
    const bundle = Object.fromEntries(Object.entries(inventory.items).filter(([, amount]) => amount > 0));
    const { stored, remaining } = this.store(bundle);
    inventory.remove(stored);
    const storedTotal = Object.values(stored).reduce((sum, amount) => sum + amount, 0);
    return { stored, remaining, storedTotal, complete: Object.keys(remaining).length === 0 };
  }

  deposit(type, amount, inventory) {
    const quantity = Math.max(1, Math.floor(Number(amount) || 1));
    if (!inventory.has({ [type]: quantity })) return { ok: false, message: 'Item ausente na mochila.' };
    if (freeUnitsFor(this.storage, type, this.storageSlots, this.storageStackSize) < quantity) {
      return { ok: false, message: 'Armazém sem espaço.' };
    }
    inventory.remove({ [type]: quantity });
    this.storage[type] += quantity;
    return { ok: true, message: `Guardado: ${quantity} ${RESOURCE_TYPES[type]?.label.toLowerCase() ?? type}.` };
  }

  withdraw(type, amount, inventory) {
    const quantity = Math.max(1, Math.floor(Number(amount) || 1));
    if ((this.storage[type] ?? 0) < quantity) return { ok: false, message: 'Item ausente no armazém.' };
    if (!inventory.canAdd(type, quantity)) return { ok: false, message: INVENTORY_CONFIG.fullMessage };
    this.storage[type] -= quantity;
    inventory.add(type, quantity);
    return { ok: true, message: `Retirado: ${quantity} ${RESOURCE_TYPES[type]?.label.toLowerCase() ?? type}.` };
  }

  // ---------- Baú secreto (Casa nível 4) ----------

  get secretChestSlots() {
    return this.efficiency('house') > 0 ? this.stat('house', 'secretChestSlots') ?? 0 : 0;
  }

  get secretChestSlotsUsed() {
    return slotsUsed(this.secretChest, this.storageStackSize);
  }

  depositSecret(type, amount, inventory) {
    const quantity = Math.max(1, Math.floor(Number(amount) || 1));
    if (this.secretChestSlots <= 0) return { ok: false, message: 'O baú secreto exige Casa nível 4.' };
    if (!inventory.has({ [type]: quantity })) return { ok: false, message: 'Item ausente na mochila.' };
    if (freeUnitsFor(this.secretChest, type, this.secretChestSlots, this.storageStackSize) < quantity) {
      return { ok: false, message: 'Baú secreto cheio (5 slots).' };
    }
    inventory.remove({ [type]: quantity });
    this.secretChest[type] += quantity;
    return { ok: true, message: `Guardado no baú secreto: ${quantity} ${RESOURCE_TYPES[type]?.label.toLowerCase() ?? type}.` };
  }

  withdrawSecret(type, amount, inventory) {
    const quantity = Math.max(1, Math.floor(Number(amount) || 1));
    if ((this.secretChest[type] ?? 0) < quantity) return { ok: false, message: 'Item ausente no baú secreto.' };
    if (!inventory.canAdd(type, quantity)) return { ok: false, message: INVENTORY_CONFIG.fullMessage };
    this.secretChest[type] -= quantity;
    inventory.add(type, quantity);
    return { ok: true, message: `Retirado do baú secreto: ${quantity} ${RESOURCE_TYPES[type]?.label.toLowerCase() ?? type}.` };
  }

  serialize() {
    return {
      buildingLevelsVersion: 3,
      levels: { ...this.levels },
      auxiliaryLevels: { ...this.auxiliaryLevels },
      auxiliaryStock: { ...this.auxiliaryStock },
      auxiliaryNextCollectionAt: { ...this.auxiliaryNextCollectionAt },
      durability: { ...this.durability },
      wallHp: this.defense ? Math.round(this.defense.wallHp) : this.savedWallHp,
      questKills: this.questKills,
      questClaimed: this.questClaimed,
      dungeonRevealed: this.dungeonRevealed,
      lastAutoReviveDay: this.lastAutoReviveDay,
      lastLocalReviveNight: this.lastLocalReviveNight,
      dailyBuffDay: this.dailyBuffDay,
      crafted: this.equipment.serialize(),
      unlockedRecipes: this.equipment.serializeUnlocks(),
      storage: { ...this.storage },
      secretChest: { ...this.secretChest },
      inventoryLevel: this.inventoryLevel
    };
  }
}
