import { isFurious, updateCrest } from './BossVisual.js';
import { recoverAdventure, showSaveStatus } from './Recovery.js';
import { strikeBonus, empoweredShot } from './Mastery.js';
import { ValeWorld } from './ValeWorld.js';
import { lifeState, updateLife, lifeKill, practice, STYLES } from './ValeLife.js';
import { installWorldFilter } from './viewportFilter.js';
import { Interiors } from './Interiors.js';
import { frontierState, updateFrontier, frontierKill, equipEffect } from './Frontier.js';
import { realmState, collectTribute, progressInvestigation } from './realm.js';
import { resolveStrike } from './strike.js';
import { migrateWorld, MAP_REVISION } from './worldMigration.js';
import Phaser from 'phaser';
import { Obstacles } from './Obstacles.js';
import { BackpackPanel } from './BackpackPanel.js';
import { CampaignSystem } from './CampaignSystem.js';
import { PixelCanvas } from '../art/pixel.js';
import { bakedBuilding } from '../art/bakedBuildings.js';
import { COMBAT_CONFIG } from '../data/combat.js';
import { DAY_NIGHT_CONFIG } from '../data/dayNight.js';
import { HARVEST_STRUCTURE_TYPES } from '../data/harvestStructures.js';
import { LEVEL_CHOICES, PERK_EFFECTS, PERKS, PlayerProgression } from '../data/progression.js';
import { PlayerSkills, SKILLS } from '../data/skills.js';
import { enemyXp } from '../data/enemies.js';
import { chestCoins, rollCoinDrop } from '../data/economy.js';
import { BOSS_CONFIG } from '../data/boss.js';
import { CONSUMABLES, HOTKEY_ITEMS, POTION_COOLDOWN_MS, itemForHotkey, useConsumable } from '../data/consumables.js';
import { ENCHANTMENTS, FARM_CROPS } from '../data/buildingSystems.js';
import { BUILDING_DEFS, CAMP_COMPLETION_MESSAGE, DUNGEON_CONFIG } from '../data/buildings.js';
import { isRaining, WEATHER_ICONS, weatherAt } from '../data/weather.js';
import { CampfireTravelers, TRAVELER_GOODS } from '../data/travelers.js';
import { INVENTORY_CONFIG, WORLD, RESOURCE_TYPES } from './config.js';
import { AudioManager } from './Audio.js';
import { Camp } from './Camp.js';
import { freeUnitsFor } from './storageSlots.js';
import { DayNightCycle } from './DayNightCycle.js';
import { DeathBackpackManager } from './DeathBackpack.js';
import { EnemyDirector } from './EnemyDirector.js';
import { PixelEffects } from './Effects.js';
import * as VfxBurst from './VfxBurst.js';
import { Inventory } from './Inventory.js';
import { LightingSystem } from './LightingSystem.js';
import { Player } from './Player.js';
import { loadSaveDetailed, saveGame, clearAllSaves } from './save.js';
import { HarvestStructures } from './HarvestStructures.js';
import { FarmSystem } from './FarmSystem.js';
import { MarketSystem } from './MarketSystem.js';
import { BuildingMenu } from './BuildingMenu.js';
import { GameUI } from './UI.js';
import { World } from './World.js';
import { GraphicsManager } from './GraphicsManager.js';
import { WorldMapOverlay } from './WorldMapOverlay.js';
import { RegionWorld } from './RegionWorld.js';
import { EnvDragon } from './EnvDragon.js';
import { Bestiary } from './Bestiary.js';
import { LanSync } from './LanSync.js';
import { HuntSystem } from './HuntSystem.js';
import { HuntUI } from './HuntUI.js';
import { InvasionDirector } from './InvasionDirector.js';
import { INVASION_CONFIG, invasionCoins } from './RegionInvasion.js';
import { XpBoost } from './XpEvents.js';
import { AchievementSystem } from './AchievementSystem.js';
import { ArenaSystem } from './ArenaSystem.js';
import { CompanionSystem } from './CompanionSystem.js';
import { HeroChoice, shouldAskHero } from './HeroChoice.js';
import { HERO_LABELS, normalizeGender } from './HeroStyle.js';
import { EffectsPanel } from './EffectsPanel.js';
import { actionForCode, keyCodeFor, keyLabel, loadKeybinds } from './Keybinds.js';
import { WARD_TIP_TEXT, WARD_TIP_TITLE, isNewbieProtected, shouldShowWardTip } from './NewbieProtection.js';
import { EnemyProjectiles } from './EnemyProjectiles.js';
import { BestiaryPanel } from './BestiaryPanel.js';
import { ShadowSystem } from './ShadowSystem.js';
import { GearSystem } from './GearSystem.js';
import { EquipmentPanel } from './EquipmentPanel.js';
import { GEAR_ITEMS, RARITIES, blessingPrice, rollGearDrop } from '../data/gear.js';
import { JEWELS, rollJewelDrop } from '../data/enhance.js';
import { FULL_WORLD, OVERWORLD, OVERWORLD_ROWS, REGION_INFO, TILE, WORLD_COLS, roadAt, T, terrainAt } from '../data/worldRegions.js';
import { ExperiencePickups } from './ExperiencePickups.js';
import { LevelUpOverlay } from './LevelUpOverlay.js';
import { EconomySystem } from './EconomySystem.js';
import { CoinPickups } from './CoinPickups.js';
import { BiomeBoss } from './BiomeBoss.js';
import { TouchControls } from './TouchControls.js';
import { BuffSystem, DAILY_BUFF_IDS } from './BuffSystem.js';
import { RaidDirector } from './RaidDirector.js';
import { createGameAnimations, preloadGameAssets } from './assets.js';
import { TORCH_RECIPE } from '../data/itemCatalog.js';
import { ItemInfoPanel } from './ItemInfoPanel.js';
import { ActiveSkillsSystem } from './ActiveSkillsSystem.js';
import { RoadEncounterSystem } from './RoadEncounterSystem.js';
import { CuriositySystem } from './CuriositySystem.js';
import { WaylightSystem } from './WaylightSystem.js';
import { CampIncidentSystem } from './CampIncidentSystem.js';
import { FishingSystem } from './FishingSystem.js';
import { nextLockTarget } from '../data/lockOn.js';
import { CURIOSITIES } from '../data/curiosities.js';
import { WAYLIGHT_BONUS_XP } from '../data/waylights.js';
import { VillagerManager } from './Villagers.js';
import { SettingsPanel } from './SettingsPanel.js';
import { loadSettings } from './Settings.js';
import { fitScreenRect, viewReach, zoomFor } from './cameraZoom.js';
import { CameraRig } from './CameraRig.js';
import { World3DRenderer, resolveInitialRenderMode, detectMobileDevice } from './World3DRenderer.js';
import { WorldTexts } from './worldText.js';
import { rollMonsterChest } from '../data/monsterChests.js';
import { MISSIONS } from '../data/campaign.js';
import { SIDE_QUEST_NPCS, SIDE_QUESTS_BY_ID, SideQuestState } from '../data/sideQuests.js';

// Primeira missão que pede para enfrentar o Golem de Fogo; a anterior libera a área.
const GOLEM_MISSION = MISSIONS.find((mission) => mission.objectives.some((objective) =>
  ['boss', 'bossPhase'].includes(objective.type) && objective.target === BOSS_CONFIG.campaignTag));
const GOLEM_UNLOCK_MISSION = GOLEM_MISSION ? MISSIONS.find((mission) => mission.number === GOLEM_MISSION.number - 1) : null;
import { CRAFT_RECIPES_BY_ID, CRAFT_STATIONS, recipeItems } from '../data/craftRecipes.js';
import { quantizePixels } from '../art/palette.js';
import { BOW_LOOK } from '../art/weaponSprites.js';
import { OVERLAY_DEPTH } from './depths.js';

export const PICKAXE_MESSAGE = 'Você precisa de uma picareta para minerar isso.';
// Mineração: segure o botão por 4 s (picareta de ferro: 2 s).
const MINING_DURATION_MS = 4000;
const MINING_STRIKE_MS = 480;
const MINING_MAX_DISTANCE = 76;

export class GameScene extends Phaser.Scene {
  constructor() {
    super('GameScene');
  }

  preload() {
    // Cache-busting automático de build nos assets (personagens, NPCs, monstros, terrenos, VFX, sons):
    // impede que cache HTTP ou SW antigo sirvam sprites pré-atualização.
    const buildTag = typeof __LENDAS_BUILD__ !== 'undefined' ? __LENDAS_BUILD__ : '';
    if (buildTag) {
      this.load.on('addfile', (_key, _type, _loader, file) => {
        if (typeof file?.url === 'string' && file.url.startsWith('assets/') && !file.url.includes('?')) {
          file.url = `${file.url}?v=${buildTag}`;
        }
      });
    }
    // A tela de início (Splash.js) acompanha o carregamento por este evento.
    this.load.on('progress', (value) => window.dispatchEvent(new CustomEvent('lendas:progress', { detail: value })));
    preloadGameAssets(this);
    // Mundo grande: chão das regiões, objetos dos biomas.
    this.mobileTerrain = detectMobileDevice();
    this.load.image('terrain-tiles', this.mobileTerrain ? 'assets/tiles/terrain-mobile.png' : 'assets/tiles/terrain-sheet.png');
    // Caminhos do Vale: atlas dual-grid v02 (48 quadros de 48 px, máscara dos quadrantes).
    this.load.image('vale-paths', 'assets/paths/vale-paths.png');
    this.load.json('vale-paths-index', 'assets/paths/vale-paths.json');
    // Franja de acabamento dos caminhos (vale-finish v04): quadros de 64 px, ver art-pro/incoming/vale-finish.
    this.load.image('vale-finish', 'assets/finish/vale-finish.png');
    this.load.json('vale-finish-index', 'assets/finish/vale-finish.json');
    this.load.json('terrain-index', 'assets/tiles/terrain-sheet.json');
    this.load.atlas('biome', 'assets/nature/biome-atlas.png', 'assets/nature/biome-atlas.json');
    this.load.atlas('structures', 'assets/buildings/structures-atlas.png', 'assets/buildings/structures-atlas.json');
  }

  create() {
    // Define antecipadamente se o boot sobe em 3D para pular texturas 2D pesadas de monstros no iOS/mobile.
    this._bootIn3D = resolveInitialRenderMode() === '3d';
    // Modo gráfico (Ajustes > Gráficos): perfil em this.gfx, resolução interna e limite de fps.
    this.graphics = new GraphicsManager(this);
    this.graphics.apply();
    // scene.restart() reaproveita esta instância: o estado de fim de jogo precisa ser zerado.
    this.gameOver = false;
    this.skipSave = false;
    this.wasUiPaused = false;
    this.wasMapOpaque = false;
    this.hitstopActive = false;
    this.mining = null;
    this.dungeonMarker = null;
    document.getElementById('game-over').hidden = true;
    document.getElementById('epic-banner').hidden = true;
    createGameAnimations(this);
    VfxBurst.ensureVfxBurstAnims?.(this);
    const retrying = !!this.raidRetry;
    const saveResult = retrying ? { data: this.raidRetry, storageBlocked: this.storageBlocked } : loadSaveDetailed();
    this.storageBlocked = !!saveResult.storageBlocked;
    this.skipSave = !!(saveResult.incompatible || (!saveResult.data && saveResult.error));
    this.raidRetry = null;
    this.storageWarning = null;
    this.unsavedSnapshot = null;
    const saved = migrateWorld(saveResult.data);
    this.hasAdventure = Boolean(saved);
    // Avisa quando o save foi gravado pela última vez (só se havia save).
    if (saved?.savedAt) {
      const when = new Date(saved.savedAt);
      const label = Number.isNaN(when.getTime()) ? saved.savedAt : when.toLocaleString('pt-BR');
      this.time.delayedCall(2500, () => this.ui?.showMessage(`💾 Save carregado (gravado em ${label}).`));
    }
    this.worldBounds = { ...WORLD, camp: WORLD.camp };
    this.inventory = new Inventory(saved?.inventory);
    this.buffs = new BuffSystem(saved?.buffs);
    this.travelers = new CampfireTravelers(saved?.travelers);
    this.traps = [];
    this.obstacles = new Obstacles(this);
    this.regionWorld = new RegionWorld(this, saved?.regions);
    this.envDragon = new EnvDragon(this);
    this.bestiary = new Bestiary(saved?.bestiary);
    // Caçadas do Mestre de Caça (saves antigos não têm o campo: começam sem caçada).
    this.hunts = new HuntSystem(saved?.hunts);
    // XP em dobro (evento e bônus de novato) e personagem; saves antigos não têm os campos.
    this.xpBoost = new XpBoost(saved?.xpBoost);
    this.heroGender = normalizeGender(saved?.hero?.gender);
    this.world = new World(this);
    this.world.restoreFog(saved?.fog);
    this.world.create();
    // Crônicas da Praça da Vila (missões secundárias da Boticária Lívia, Lina Mercadora, Vigia e Guardião).
    this.sideQuests = new SideQuestState(saved?.sideQuests);
    this.lastUndergroundKey = null;
    this.training = { ...saved?.training };
    this.realm = realmState(saved?.realm);
    this.frontier = frontierState(saved?.frontier);
    this.life = lifeState(saved?.life);
    this.aftercut = null;
    this.lifeTimer = 0;
    this.camp = new Camp(this, saved?.camp);
    this.inventory.maxSlots = Math.max(this.inventory.maxSlots, this.camp.inventorySlots);
    // Equipamento vestido (elmo, peitoral, anel...): cobre a peça da Forja do mesmo espaço.
    this.gear = new GearSystem(saved?.gear);
    this.camp.equipment.overrides = () => this.gear.forgeOverrides();
    this.raid = new RaidDirector(this, saved?.raid);
    const inventoryOverflow = this.inventory.takeMigrationOverflow();
    this.progression = new PlayerProgression(saved?.progression);
    this.skills = new PlayerSkills(saved?.skills);
    this.economy = new EconomySystem(saved?.economy);
    // Texto flutuante dourado "+N" perto do jogador sempre que ganhar moedas.
    this.economy.onGain = (coins) => {
      const player = this.player;
      if (player) this.effects?.spawnDamage(player.x, player.y - 34, `+${coins}`, '#ffd76b');
    };
    this.player = new Player(this, WORLD.camp.x, WORLD.camp.y + 85, saved?.player, this.progression);
    this.player.setGender(this.heroGender);
    this.player.recalculateEquipment(this.camp.equipment);
    // O construtor conhece só a vida base. O limite definitivo inclui classe, itens e efeitos.
    if (Number.isFinite(saved?.player?.health)) {
      this.player.health = Phaser.Math.Clamp(saved.player.health, 0, this.player.maxHealth);
    }
    this.obstacles.collide(this.player);
    this.regionWorld.collide(this.player);
    this.audio = new AudioManager();
    this.dayNight = new DayNightCycle(saved?.time ?? {cycleTime:249,dayCount:1});
    this.timeState = this.dayNight.getState();
    this.farm = new FarmSystem({
      saved: saved?.farm ?? {},
      level: this.camp.levels.farm
    });
    this.market = new MarketSystem({
      saved: saved?.market ?? {},
      day: this.timeState.dayCount,
      level: this.camp.levels.market,
      ownedAccessories: () => this.camp.equipment.accessories
    });
    this.travelers.refresh(this.timeState.dayCount, this.camp.levels.campfire);
    this.weather = weatherAt(this.regionWorld.currentRegion(), this.timeState);
    this.isRaining = this.weather === 'rain' || this.weather === 'snow';
    // Waypoint personalizado: marcado com Shift+clique no mapa (M) e salvo.
    this.waypoint = saved?.waypoint && Number.isFinite(saved.waypoint.x) && Number.isFinite(saved.waypoint.y)
      ? { x: saved.waypoint.x, y: saved.waypoint.y }
      : null;
    // Dia em que a pedra rúnica de um vilarejo foi tocada (buff +50% XP até amanhecer).
    this.runeDay = Number.isFinite(saved?.runeDay) ? saved.runeDay : 0;
    // Eventos aleatórios do overworld (a cada ~1-2 min: moedas, XP, cura, vento a favor...).
    this.eventSpeedUntil = 0;
    this.eventSlowUntil = 0;
    this.eventSlowRegenUntil = 0;
    this.randomEventMs = Phaser.Math.Between(45000, 90000);
    // Eventos ambientais visuais (eclipse, cardume, meteoro) — só no overworld.
    this.ambientBirdMs = 60_000 + Math.random() * 90_000;
    this.ambientMeteorMs = 120_000 + Math.random() * 180_000;
    this.ambientEclipseMs = 300_000 + Math.random() * 300_000;
    this.activeBirdFlock = null;
    this.activeMeteorSprite = null;
    this.eclipseOverlay = null;
    this.eclipseT = 0;
    // Modo foto expandido: filtro e moldura.
    this.photoFilter = 'none'; // none | bw | sepia | vignette | frame
    // Medidor de desempenho leve (ring buffer dos últimos 120 frames) — legível no console via window.__lendasPerf.
    this.frameTimes = [];
    window.__lendasPerf = () => {
      const arr = this.frameTimes;
      if (!arr.length) return null;
      const avg = arr.reduce((a, b) => a + b, 0) / arr.length;
      const sorted = [...arr].sort((a, b) => a - b);
      return { slowFrames:arr.filter(ms=>ms>17).length, errors:this.updateErrorCount??0, frames: arr.length, avgMs: +avg.toFixed(2), fps: +(1000 / avg).toFixed(1), p95Ms: +sorted[Math.floor(sorted.length * 0.95)].toFixed(2) };
    };
    // Auto-save periódico (a cada 3 min) com aviso discreto no canto.
    this.autoSaveMs = 180000;
    // Y: voltar ao acampamento de graça (cooldown de 60 s, fora de combate/caverna).
    this.lastRecallAt = 0;
    this.harvestStructures = new HarvestStructures(this, {
      saved: saved?.harvestStructures ?? [],
      dayCount: this.timeState.dayCount
    });
    this.enemies = [];
    this.enemyDirector = new EnemyDirector(this, this.enemies);
    this.enemyProjectiles = new EnemyProjectiles(this);
    this.huntUI = new HuntUI(this);
    this.invasion = new InvasionDirector(this, saved?.invasion);
    // Mascotes e montaria (saves antigos não têm o campo).
    this.companions = new CompanionSystem(this, saved?.companions);
    this.companions.sync();
    this.achievements = new AchievementSystem(this, saved?.achievements);
    this.achievements.refreshDaily();
    this.achievements.syncTitle();
    this.arena = new ArenaSystem(this, saved?.arena);
    // Sistemas inspirados nos jogos de referência (lock-on, skills 6-9, encontros de estrada,
    // curiosidades, faróis, incidentes no acampamento e pesca).
    this.activeSkills = new ActiveSkillsSystem(this, saved?.activeSkills);
    this.roadEncounters = new RoadEncounterSystem(this);
    this.curiosities = new CuriositySystem(this, saved?.curiosities);
    this.waylights = new WaylightSystem(this, saved?.waylights);
    this.incidents = new CampIncidentSystem(this, saved?.incidents);
    this.fishing = new FishingSystem(this);
    this.lockTarget = null;
    this.lockRing = null;
    this.eliteLabels = new Map();
    this.xHoldAt = 0;
    this.enemyDirector.populate(this.timeState);
    this.camp.defense.setupEnemyCollision(this.enemies);
    this.effects = new PixelEffects(this);
    this.boss = saved?.boss?.defeated
      ? null
      : new BiomeBoss(this, BOSS_CONFIG.x, BOSS_CONFIG.y, saved?.boss ?? {});
    if (saved?.boss?.defeated) this.camp.equipment.unlockRecipe(BOSS_CONFIG.recipeId);
    this.experiencePickups = new ExperiencePickups(this);
    this.coinPickups = new CoinPickups(this);
    this.deathBackpacks = new DeathBackpackManager(this, saved?.deathBackpacks ?? []);
    if (Object.keys(inventoryOverflow).length > 0) {
      const overflowStorage = this.camp.store(inventoryOverflow);
      if (Object.keys(overflowStorage.remaining).length > 0) {
        this.deathBackpacks.create(this.player.x, this.player.y, overflowStorage.remaining);
      }
    }
    this.world.setNight(this.timeState.isNight);
    this.harvestStructures.setNight(this.timeState.isNight);
    this.createDungeonMarker();

    this.cameras.main.setBounds(0, 0, WORLD.width, WORLD.height);
    this.shadows = new ShadowSystem(this);
    this.shadows.register(this.world.treeSprites);
    this.playerContact = this.shadows.attachContact(this.player);
    this.cameras.main.startFollow(this.player, true, 0.08, 0.08);
    this.cameras.main.setRoundPixels(true);
    this.zoomLevel = loadSettings().zoom;

    this.duskTint = this.add.rectangle(0, 0, this.scale.width, this.scale.height, 0xd88952, 0)
      .setOrigin(0).setScrollFactor(0).setDepth(OVERLAY_DEPTH + 3997);
    this.damageFlash = this.add.rectangle(0, 0, this.scale.width, this.scale.height, 0xff6b57, 0)
      .setOrigin(0).setScrollFactor(0).setDepth(OVERLAY_DEPTH + 5000);
    this.lighting = new LightingSystem(this, this.camp);
    this.graphics.apply();
    this.applyCameraZoom();

    this.ui = new GameUI(this);
    this.levelUpOverlay = new LevelUpOverlay(this);
    this.worldMap = new WorldMapOverlay(this);
    this.buildingMenu = new BuildingMenu(this);
    this.backpackPanel = new BackpackPanel(this);
    this.itemInfo = new ItemInfoPanel(this);
    this.touch = new TouchControls(this);
    this.settingsPanel = new SettingsPanel(this);
    this.effectsPanel = new EffectsPanel(this);
    this.bestiaryPanel = new BestiaryPanel(this);
    this.equipmentPanel = new EquipmentPanel(this);
    // Tremor da tela pode ser desligado nas Configurações.
    const camera = this.cameras.main;
    const shake = camera.shake.bind(camera);
    camera.shake = (...args) => (this.settingsPanel?.shake === false ? camera : shake(...args));
    this.restState = null;
    this.storeAllAvailable = false;
    this.wasNearCamp = false;
    this.lastBuildingMessage = '';
    this.hudCamera = this.cameras.add(0, 0, this.scale.width, this.scale.height)
      .setName('HUD')
      .setRoundPixels(true);
    const uiObjects = new Set(this.ui.fixed);
    this.cameras.main.ignore([...uiObjects]);
    this.hudCamera.ignore(this.children.list.filter((child) => !uiObjects.has(child)));
    // Seta verde na borda da tela apontando para o waypoint (Shift+clique no mapa) quando ele está fora da tela.
    // Fica na câmera do HUD (sem zoom/rotação) para apontar sempre na borda real da tela.
    this.waypointArrow = this.add.graphics().setDepth(9999).setScrollFactor(0).setVisible(false);
    this.cameras.main.ignore(this.waypointArrow);
    // Rig de câmera 2D top-down rotacionável (rotação suave, billboard de sprites e profundidade projetada).
    this.cameraRig = new CameraRig(this);
    if (this.game.renderer.type === Phaser.CANVAS) installWorldFilter(this);
    this.cameraRig.fitOverlayRects();
    this.bindCameraApi();
    this.world.updateCulling(this.cameras.main, true);
    this.camp.refreshPlazaMarkers?.();
    // Textos do mundo com tamanho constante na tela (inverso do zoom).
    this.worldTexts = new WorldTexts(this);
    // Campanha "As Cinzas do Primeiro Mundo": 100 missões, moradores, regiões e diárias.
    this.campaign = new CampaignSystem(this, saved?.campaign);
    this.vale = new ValeWorld(this);
    this.campaign.ui.refreshTracker();
    this.campaign.state.refreshDaily(this.timeState.dayCount);
    // Moradores dos prédios (níveis 4 e 8): andam no acampamento, falam e ajudam nas invasões.
    this.villagers = new VillagerManager(this);
    // Renderizador 3D HD-2D real em Three.js (sincronizado ao vivo com CameraRig, sprites e iluminação).
    this.interiors = new Interiors(this);
    this.world3d = new World3DRenderer(this);

    this.keys = this.input.keyboard.addKeys({
      up: 'W', down: 'S', left: 'A', right: 'D',
      a: 'A', d: 'D', w: 'W', s: 'S',
      interact: 'E', attack: 'J', dodge: 'SPACE', special: 'Q',
      camp: 'C', map: 'M', rest: 'F', sleep: 'R', escape: 'ESC'
    });
    this.cursors = this.input.keyboard.createCursorKeys();
    // Fallback global para navegadores que não entregam o estado de movimento
    // ao teclado do Phaser quando o foco está no BODY ou em um botão da HUD.
    this.movementKeyCodes = Object.freeze({
      KeyW: this.keys.up, KeyA: this.keys.left, KeyS: this.keys.down, KeyD: this.keys.right,
      ArrowUp: this.cursors?.up, ArrowLeft: this.cursors?.left,
      ArrowDown: this.cursors?.down, ArrowRight: this.cursors?.right
    });
    this.handleMovementKey = (event) => {
      const target = event.target;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) return;
      const key = this.movementKeyCodes[event.code];
      if (!key) return;
      key.isDown = event.type === 'keydown';
      event.preventDefault();
    };
    window.addEventListener('keydown', this.handleMovementKey, true);
    window.addEventListener('keyup', this.handleMovementKey, true);
    this.input.keyboard.on('keydown', () => { this.audio.unlock(); this.audio.startAmbience(); });
    this.input.keyboard.on('keydown-L', () => {
      if (this.campaign?.ui?.isOpen || !this.overlayBlocked()) this.toggleJournal();
    });
    this.input.keyboard.on('keydown-ESC', () => {
      if (this.lan?.isOpen) return this.lan.closePanel();
      if (this.touch?.layout?.panel) return this.touch.layout.close();
      if (this.worldMap.isOpen) this.worldMap.close();
      else if (this.achievements?.isOpen) this.achievements.close();
      else if (this.bestiaryPanel?.isOpen) this.bestiaryPanel.close();
      else if (this.equipmentPanel?.isOpen) this.equipmentPanel.close();
      else if (this.buildingMenu.isOpen) this.buildingMenu.close();
      else if (this.campaign?.ui.isOpen) this.campaign.ui.toggleJournal(false);
      else if (this.campaign?.ui.dialog && !this.campaign.ui.dialog.hidden) this.campaign.ui.closeDialogue();
      else if (this.campaign?.ui.reward && !this.campaign.ui.reward.hidden) this.campaign.ui.closeReward();
      else if (this.campaign?.ui.chapterCard && !this.campaign.ui.chapterCard.hidden) this.campaign.ui.closeChapter();
      else if (this.backpackPanel.isOpen) this.backpackPanel.close();
    });
    this.input.keyboard.on('keydown-M', () => {
      if (this.worldMap.isOpen) this.worldMap.close();
      else if (!this.overlayBlocked()) this.worldMap.open();
    });
    this.input.keyboard.on('keydown-B', () => this.toggleBackpack());
    this.input.keyboard.on('keydown-V', () => {
      if (this.equipmentPanel.isOpen || !this.overlayBlocked()) this.equipmentPanel.toggle();
    });
    this.input.keyboard.on('keydown-K', () => {
      if (this.bestiaryPanel.isOpen || !this.overlayBlocked()) this.bestiaryPanel.toggle();
    });
    this.input.keyboard.on('keydown-I', () => this.toggleBackpack());
    this.input.keyboard.on('keydown-C', () => {
      if (this.ui.campOpen || !this.overlayBlocked()) this.toggleCampMenu();
    });
    this.input.keyboard.on('keydown-F', () => this.restAtCamp());
    this.input.keyboard.on('keydown-T', () => { if (this.achievements.isOpen || !this.overlayBlocked()) this.achievements.toggle(); });
    this.input.keyboard.on('keydown-G', () => { if (!this.overlayBlocked()) this.companions.action('mount'); });
    // H convoca o cavalo de onde ele ficou e monta (atalho para quem desmontou longe).
    this.input.keyboard.on('keydown-H', () => { if (!this.overlayBlocked()) this.companions.summonMount(); });
    // P: modo foto (esconde toda a HUD para tirar print; P de novo volta).
    this.photoMode = false;
    this.photoFilter = 'none';
    // Restaura HUD DOM e canvas caso a cena tenha reiniciado com photoMode ligado (evita soft-lock).
    this.applyPhotoFilterOff();
    for (const el of document.querySelectorAll('#game > *')) {
      if (el.tagName === 'CANVAS') continue;
      if (el.dataset.prevDisplay !== undefined) {
        el.style.display = el.dataset.prevDisplay;
        delete el.dataset.prevDisplay;
      } else {
        el.style.display = '';
      }
    }
    this.input.keyboard.on('keydown-P', () => { if (this.photoMode || !this.overlayBlocked()) this.togglePhotoMode(); });
    // F dentro do modo foto: troca o filtro visual (normal → P&B → sépia → vinheta → moldura).
    this.input.keyboard.on('keydown-F', () => { if (this.photoMode) this.cyclePhotoFilter(); });
    // R: loot rápido — coleta de uma vez todos os recursos simples perto.
    this.input.keyboard.on('keydown-R', () => { if (!this.overlayBlocked()) this.collectAllNearby(); });
    // N: dormir até de manhã (só perto da fogueira do acampamento).
    this.input.keyboard.on('keydown-N', () => this.sleepAtCamp());
    // Y: recall gratuito para o acampamento (cooldown 60 s; não em caverna nem em combate).
    this.input.keyboard.on('keydown-Y', () => this.recallCamp());
    // Grito (Fus Ro Dah): ultimate na tecla Z, carregado pela barra de Fúria (dano causado/recebido).
    this.input.keyboard.on('keydown-Z', () => this.shout());
    // O: no modo foto, troca o filtro visual (normal → P&B → sépia → vinheta → moldura).
    this.input.keyboard.on('keydown-O', () => { if (this.photoMode) this.cyclePhotoFilter(); });
    // U: envia marcação no mapa para outros jogadores no modo LAN.
    this.input.keyboard.on('keydown-U', () => { if (!this.overlayBlocked()) this.lan?.sendMapPing?.(); });
    // Tab: lock-on — trava o próximo inimigo no alcance e cicla entre eles.
    this.input.keyboard.on('keydown-TAB', (event) => {
      event?.preventDefault?.();
      if (!this.overlayBlocked()) this.cycleLock();
    });
    // 6–9: poderes equipados. Menos: poder da classe (0 já controla a câmera).
    const SKILL_KEYS = { SIX: 0, SEVEN: 1, EIGHT: 2, NINE: 3, MINUS: 4, NUMPAD_SUBTRACT: 4 };
    for (const [keyName, slot] of Object.entries(SKILL_KEYS)) {
      this.input.keyboard.on(`keydown-${keyName}`, () => {
        if (!this.overlayBlocked()) this.activeSkills?.castSlot(slot);
      });
    }
    // X: comando do mascote — toque rápido = agrupar; segurar >= 500 ms = esperar aqui.
    this.input.keyboard.on('keydown-X', (event) => {
      if (event?.repeat) return;
      this.xHoldAt = this.time.now;
    });
    this.input.keyboard.on('keyup-X', () => {
      if (!this.xHoldAt) return;
      const held = this.time.now - this.xHoldAt;
      this.xHoldAt = 0;
      if (this.overlayBlocked()) return;
      if (held >= 500) this.companions?.action('waitHere');
      else this.companions?.action('rally');
    });
    // Ataque, especial, esquiva, interagir e poção: teclas configuráveis (Ajustes → Teclas).
    this.applyKeybinds(loadKeybinds());
    this.input.keyboard.on('keyup', event => {
      if (event.code === this.attackKey) this.attackKey = null;
    });
    this.input.keyboard.on('keydown', (event) => {
      if (event.ctrlKey || event.altKey || event.metaKey) return;
      // Shift+/ = "?" abre/fecha a ajuda de teclas.
      if (event.code === 'Slash' && event.shiftKey) {
        event.preventDefault();
        this.toggleHelp();
        return;
      }
      const action = actionForCode(this.keybinds, event.code);
      if (action === 'interact') this.interact();
      else if (action === 'attack' && !event.repeat && !this.isUiPaused() && !this.overlayBlocked()) {
        this.attackKey = event.code;
        this.heldSince = this.time.now;
        this.attackNearby();
      }
      else if (action === 'special') this.specialAttack();
      else if (action === 'potion') this.useHotkey('1');
    });
    // Monta o painel de ajuda (?).
    this.helpRoot = document.getElementById('help-overlay');
    this.helpKeys = document.getElementById('help-keys');
    this.helpCloseEl = document.getElementById('help-close');
    this.handleHelpClose = () => this.toggleHelp(false);
    this.helpCloseEl?.addEventListener('click', this.handleHelpClose);
    this.input.keyboard.on('keydown-ESC', () => { if (this.helpOpen) this.toggleHelp(false); });
    this.input.keyboard.on('keydown-TWO', () => this.useHotkey('2'));
    this.input.keyboard.on('keydown-THREE', () => this.useHotkey('3'));
    this.input.keyboard.on('keydown-FOUR', () => this.useHotkey('4'));
    this.input.keyboard.on('keydown-FIVE', () => this.useHotkey('5'));
    this.gameOverRoot = document.getElementById('game-over');
    this.gameOverText = document.getElementById('game-over-text');
    this.gameOverButton = document.getElementById('game-over-restart');
    this.epicBanner = document.getElementById('epic-banner');
    this.epicTitle = document.getElementById('epic-banner-title');
    this.epicText = document.getElementById('epic-banner-text');
    this.handleGameOverRestart = () => this.restartFromLastSave();
    this.gameOverButton.addEventListener('click', this.handleGameOverRestart);

    this.handleCanvasPointerDown = (event) => {
      if (event.button !== 0 || event.shiftKey || this.cameraRig?.wasDragGesture?.()) return;
      this.audio.unlock();
      this.audio.startAmbience();
      const rect = this.game.canvas.getBoundingClientRect();
      const x = (event.clientX - rect.left) * (this.scale.width / rect.width);
      const y = (event.clientY - rect.top) * (this.scale.height / rect.height);
      if (this.isUiPaused()) return;
      // Barra rápida do HUD: Mochila, Comer (tecla 2) e Poção (tecla 1).
      if (this.ui.minimapAt(x, y)) {
        this.worldMap.open();
        return;
      }
      const quick = this.ui.quickButtonAt(x, y);
      if (quick) {
        if (quick === 'backpack') this.toggleBackpack();
        else if (quick === 'journal') this.toggleJournal();
        else this.useHotkey(quick === 'eat' ? '2' : '1');
        return;
      }
      if (this.gameOver) return;
      if (this.world3d?.active) {
        const picked = this.world3d.pickInteractive(x, y);
        if (picked?.type === 'building') {
          this.openBuilding(picked.key);
          return;
        }
        if (picked?.type === 'plazaNpc') {
          const npc = this.camp?.plazaNpcs?.find((n) => n.id === picked.id);
          if (npc) {
            this.interactPlazaNpc(npc);
            return;
          }
        }
      }
      const worldPoint = (this.world3d?.active ? this.world3d.screenToWorld(x, y) : null)
        ?? this.cameras.main.getWorldPoint(x, y);
      const clickedPlazaNpc = (this.camp?.plazaNpcs ?? []).find((npc) =>
        npc?.sprite?.visible && Phaser.Math.Distance.Between(worldPoint.x, worldPoint.y, npc.x, npc.y) <= 30
      );
      if (clickedPlazaNpc) {
        this.interactPlazaNpc(clickedPlazaNpc);
        return;
      }
      const localHit = { x: 0, y: 0 };
      const buildingEntries = [
        ...Object.entries(this.camp.buildings ?? {}),
        ...Object.entries(this.camp.auxiliaryBuildings ?? {})
      ];
      const clickedBuilding = buildingEntries.find(([, building]) =>
        (building.sprites ?? [building.sprite]).some((sprite) => {
          if (!sprite?.visible) return false;
          const dx = worldPoint.x - sprite.x;
          const dy = worldPoint.y - sprite.y;
          const pt = this.cameraRig
            ? this.cameraRig.worldToScreenVec(dx, dy, localHit)
            : (localHit.x = dx, localHit.y = dy, localHit);
          return Math.abs(pt.x) <= 34 && pt.y <= 10 && pt.y >= -58;
        })
      );
      if (clickedBuilding) {
        this.openBuilding(clickedBuilding[0]);
        return;
      }
      if (this.world.nearbyResource(this.player.x, this.player.y) ||
          this.regionWorld?.nearestFeature(this.player.x, this.player.y) ||
          this.harvestStructures.nearest(this.player.x, this.player.y) ||
          this.deathBackpacks.nearest(this.player.x, this.player.y)) this.interact();
      else this.attackNearby();
    };
    this.game.canvas.addEventListener('pointerdown', this.handleCanvasPointerDown);

    this.handleScaleResize = () => {
      this.hudCamera.setViewport(0, 0, this.scale.width, this.scale.height);
      this.cameras.main.setZoom(this.worldZoom());
      this.applyCameraZoom();
      this.lighting.resize();
      this.ui.resize();
      this.world3d?.resize();
    };
    this.scale.on('resize', this.handleScaleResize);

    this.detachHiddenResume = () => {
      if (!this.hiddenResumeHandler) return;
      this.input?.keyboard?.off('keydown', this.hiddenResumeHandler);
      window.removeEventListener('pointerdown', this.hiddenResumeHandler, true);
      window.removeEventListener('touchstart', this.hiddenResumeHandler, true);
      this.hiddenResumeHandler = null;
    };
    this.handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        this.save();
        // Aba oculta: pausa a física para o jogador não morrer sem ver (só se nada já pausou).
        if (!this.isUiPaused() && !this.gameOver && !this.wasAutoPausedHidden) {
          this.wasAutoPausedHidden = true;
          this.physics.world.pause();
          this.ui.showMessage('⏸ Jogo pausado (aba oculta). Toque na tela ou aperte qualquer tecla.');
          this.detachHiddenResume();
          this.hiddenResumeHandler = () => {
            if (document.visibilityState !== 'visible') return;
            this.wasAutoPausedHidden = false;
            if (!this.isUiPaused() && !this.hitstopActive && this.physics?.world?.isPaused) {
              this.physics.world.resume();
            }
            this.detachHiddenResume();
          };
          this.input.keyboard.on('keydown', this.hiddenResumeHandler);
          window.addEventListener('pointerdown', this.hiddenResumeHandler, true);
          window.addEventListener('touchstart', this.hiddenResumeHandler, true);
        }
      }
    };
    this.handlePageHide = () => this.save();
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
    window.addEventListener('pagehide', this.handlePageHide);

    this.handleCastSkillEvent = (event) => {
      const slot = Number(event?.detail?.slot);
      if (Number.isInteger(slot) && slot >= 0 && !this.overlayBlocked()) {
        this.activeSkills?.castSlot?.(slot);
      }
    };
    window.addEventListener('lendas:cast-skill', this.handleCastSkillEvent);
    this.events.once('shutdown', () => this.save());
    this.events.once('shutdown', () => {
      window.removeEventListener('keydown', this.handleMovementKey, true);
      window.removeEventListener('keyup', this.handleMovementKey, true);
      window.removeEventListener('lendas:cast-skill', this.handleCastSkillEvent);
    });
    this.events.once('shutdown', () => {
      this.world3d?.destroy();
      this.cameraRig?.destroy();
      this.scale.off('resize', this.handleScaleResize);
      this.helpCloseEl?.removeEventListener('click', this.handleHelpClose);
      this.detachHiddenResume?.();
      this.game.canvas.removeEventListener('pointerdown', this.handleCanvasPointerDown);
      this.gameOverButton.removeEventListener('click', this.handleGameOverRestart);
      this.lan?.disconnect();
      this.touch?.destroy();
      this.worldMap?.destroy();
      this.bestiaryPanel?.destroy();
      this.achievements?.destroy();
      this.equipmentPanel?.destroy();
      this.levelUpOverlay?.destroy();
      document.removeEventListener('visibilitychange', this.handleVisibilityChange);
      window.removeEventListener('pagehide', this.handlePageHide);
    });

    this.world.revealAround(this.player.x, this.player.y);
    const returnMessage = saveResult.migrated
      ? 'Save antigo migrado para a versão 2.'
      : saved ? 'Bom retorno a LENDAS!' : 'Explore, colete e fortaleça seu lar.';
    this.ui.showMessage(returnMessage);
    this.awaitingLevel=this.progression.hasPendingChoice;
    this.raid.checkDay(this.timeState.dayCount);
    this.invasion.checkDay(this.timeState.dayCount);
    this.announceXpEvent();
    // Jogo novo: escolher o personagem (os testes automáticos pulam; ?escolha=1 força).
    if (this.skipSave) recoverAdventure(this, saveResult);
    if (!saved && shouldAskHero()) this.heroChoice = new HeroChoice(this);
    if (retrying) this.save();
    else if (this.storageBlocked) showSaveStatus(this, false);
    this.saveTimer = this.time.addEvent({ delay: 60000, loop: true, callback: () => this.save() });
    this.lastPhase = this.timeState.phase;
    // Boot com save noturno: sem isso a troca de fase nunca ocorre e o modo noturno da música não liga.
    this.audio.setNight(this.timeState.phase === 'night' || this.timeState.phase === 'dusk');
    this.warningTriggered = false;
    this.isRespawning = false;
    // Multijogador LAN (desligado por padrão; liga no painel 🌐 ou via ?lan=ws://... na URL).
    this.lan = new LanSync(this);
    this.lan.attach();

    // Renderiza o primeiro quadro 3D imediatamente (inclusive atrás da tela de início).
    this.world3d?.update(0, 16.67);
    // Atrás da tela de início o mundo fica parado; ele volta quando o jogador começa.
    window.dispatchEvent(new CustomEvent('lendas:ready', { detail: this }));
    if (window.__lendasSplash?.active) this.scene.pause();
  }

  /** Expõe atalhos de câmera na cena e em window.__LENDAS__ para HUD, testes e console. */
  bindCameraApi() {
    const api = {
      rotateCameraBy: (deg, immediate = false) => this.rotateCameraBy(deg, immediate),
      setCameraAngleDeg: (deg, immediate = false) => this.setCameraAngleDeg(deg, immediate),
      resetCameraAngle: (immediate = false) => this.resetCameraAngle(immediate),
      getCameraAngleDeg: () => this.getCameraAngleDeg(),
      getCameraAngleRad: () => this.getCameraAngleRad(),
      setRenderMode: (mode) => this.setRenderMode(mode),
      getRenderMode: () => this.getRenderMode()
    };
    if (this.game) Object.assign(this.game, api);
    if (typeof window !== 'undefined' && window.__LENDAS__) Object.assign(window.__LENDAS__, api);
  }

  is3DActive() {
    return this.world3d ? Boolean(this.world3d.active) : Boolean(this._bootIn3D);
  }

  setRenderMode(mode = '3d') {
    const resolved = this.world3d?.setMode?.(mode) ?? '2d';
    if (resolved === '2d') {
      this.camp?.defense?.ensureActive2DTextures?.();
      for (const enemy of this.enemies ?? []) enemy.ensure2DVisual?.();
    }
    return resolved;
  }

  setGfxQuality(quality) {
    return this.world3d?.setQuality?.(quality) ?? quality;
  }

  getRenderMode() {
    if (this.world3d) return this.world3d.active ? '3d' : '2d';
    return resolveInitialRenderMode();
  }

  rotateCameraBy(deg = 45, immediate = false) {
    return this.cameraRig?.rotateBy(deg, immediate) ?? 0;
  }

  setCameraAngleDeg(deg = 0, immediate = false) {
    return this.cameraRig?.setAngleDeg(deg, immediate) ?? false;
  }

  resetCameraAngle(immediate = false) {
    return this.cameraRig?.reset(immediate) ?? 0;
  }

  getCameraAngleDeg() {
    return this.cameraRig?.angleDeg ?? 0;
  }

  getCameraAngleRad() {
    return this.cameraRig?.angle ?? 0;
  }

  /** Zoom do mundo: 2 em telas até ~1440 px de altura, mais em telas maiores (2K/4K). */
  worldZoom() {
    return zoomFor(this.zoomLevel ?? loadSettings().zoom, this.scale.width, this.scale.height);
  }

  /** Aplica o nível de zoom (Ajustes) e reencaixa tudo que depende dele: máscara de luz, véus de tela cheia. */
  applyCameraZoom(level = this.zoomLevel) {
    this.zoomLevel = level;
    const camera = this.cameras.main;
    camera.setZoom(this.worldZoom());
    const { width, height } = this.scale;
    if (this.cameraRig) {
      this.cameraRig.fitOverlayRects();
    } else {
      for (const rect of [this.duskTint, this.damageFlash, this.shadows?.grade]) {
        if (rect) fitScreenRect(rect, camera, width, height);
      }
    }
    this.lighting?.place();
  }

  /** Metade da diagonal da área visível em px do mundo. */
  viewReach() {
    return viewReach(this.scale.width, this.scale.height, this.cameras.main.zoom || 1);
  }

  toggleJournal() {
    if (this.worldMap?.isOpen || this.buildingMenu?.isOpen || this.gameOver) return;
    this.campaign?.ui.toggleJournal();
  }

  /** Baú com itens aleatórios ao lado de um monstro especial derrotado. */
  dropMonsterChest(source, tier = 'elite') {
    const loot = rollMonsterChest(tier);
    const angle = Math.random() * Math.PI * 2;
    const maxW = this.regionWorld?.underground ? FULL_WORLD.width : OVERWORLD.width;
    const maxH = this.regionWorld?.underground ? FULL_WORLD.height : OVERWORLD.height;
    const x = Phaser.Math.Clamp(source.x + Math.cos(angle) * 18, 40, maxW - 40);
    const y = Phaser.Math.Clamp(source.y + Math.sin(angle) * 12 + 6, 40, maxH - 40);
    const chest = this.deathBackpacks.create(x, y, loot.items, null, { kind: 'chest', coins: loot.coins, name: source.name ?? '' });
    this.effects.spawnImpact(x, y - 8, { tint: 0xffd76b, strong: true });
    VfxBurst.spawnLootFountain?.(this, x, y - 10);
    this.audio?.playLootSparkle?.();
    this.campaign?.ui?.toast?.(`${source.name ?? 'O monstro'} deixou um baú!`, 'gold');
    return chest;
  }

  // ---------- Equipamento (elmo, peitoral, anel...) ----------

  /** Peças que o inimigo deixa: vão direto para a sacola de equipamentos. */
  dropGear(enemy) {
    const region = this.regionWorld?.regionOf?.(enemy.x, enemy.y) ?? 'vale';
    // Invasores: o dobro de chance de equipamento; o líder sempre deixa uma peça.
    const drops = rollGearDrop({
      region,
      level: enemy.level ?? null,
      elite: enemy.isElite,
      boss: enemy.isRegionBoss ? enemy.kind : null,
      chanceMultiplier: enemy.isInvader ? INVASION_CONFIG.gearChanceMultiplier : 1,
      guaranteed: Boolean(enemy.isInvasionLeader)
    });
    for (const drop of drops) {
      const item = this.gear.add(drop.id, drop.rarity);
      const definition = GEAR_ITEMS[drop.id];
      const rarity = RARITIES[drop.rarity];
      if (!item) {
        this.ui.showMessage('Sacola de equipamentos cheia! Venda peças (tecla V).');
        continue;
      }
      this.campaign?.ui?.toast?.(`${rarity.name}: ${definition.name} • Equipamento (V)`, drop.rarity === 'common' ? '' : 'gold');
    }
    const jewels = rollJewelDrop({
      elite: enemy.isElite,
      boss: Boolean(enemy.isRegionBoss),
      chanceMultiplier: enemy.isInvader ? INVASION_CONFIG.gearChanceMultiplier : 1
    });
    for (const type of jewels) {
      this.gear.addJewel(type);
      this.campaign?.ui?.toast?.(`${JEWELS[type].name} • Ferreiro`, 'gold');
    }
    if (drops.length || jewels.length) {
      if (jewels.length || drops.some((d) => d.rarity !== 'common')) {
        VfxBurst.spawnLootFountain?.(this, enemy.x, enemy.y - 10);
        this.audio?.playLootSparkle?.();
      }
      window.dispatchEvent(new CustomEvent('lendas:gear'));
    }
  }

  /** Ferreiro: aprimora uma peça (+1 a +10) gastando ferro e moedas. */
  enhanceGear(uid) {
    const cost = this.gear.enhanceCostFor(uid);
    if (!cost) return this.afterGearChange({ ok: false, message: 'Esta peça não pode ser aprimorada.' });
    if (!this.camp.canPay(cost)) return this.afterGearChange({ ok: false, message: `Faltam materiais (${cost.iron} ferro e ${cost.coins} moedas).` });
    this.camp.pay(cost);
    const result = this.gear.enhance(uid);
    this.audio.playEnhance(!!result.success);
    this.achievements?.onEnhance(result);
    return this.afterGearChange(result);
  }

  socketGear(uid, type) {
    return this.afterGearChange(this.gear.socketJewel(uid, type));
  }

  unsocketGear(uid, index) {
    return this.afterGearChange(this.gear.unsocketJewel(uid, Number(index)));
  }

  afterGearChange(result) {
    if (result?.ok) {
      this.player.recalculateEquipment(this.camp.equipment);
      this.player.refreshGear?.();
      this.save();
      window.dispatchEvent(new CustomEvent('lendas:gear'));
    }
    if (result?.message) this.ui.showMessage(result.message);
    return result;
  }

  equipGear(uid) {
    return this.afterGearChange(this.gear.equip(uid, this.progression.level));
  }

  unequipGear(slot) {
    return this.afterGearChange(this.gear.unequip(slot));
  }

  sellGear(uid) {
    const removed = this.gear.remove(uid);
    if (!removed) return this.afterGearChange({ ok: false, message: 'Peça não encontrada.' });
    this.economy.addCoins(removed.coins);
    this.audio.playCollect();
    return this.afterGearChange({ ok: true, message: `${GEAR_ITEMS[removed.item.id].name} vendido • +${removed.coins} moedas` });
  }

  /** Loja do Ferreiro: compra uma peça básica. */
  buyGear(id) {
    const definition = GEAR_ITEMS[id];
    if (!definition?.shop) return this.afterGearChange({ ok: false, message: 'Este item não está à venda.' });
    if (this.gear.isFull) return this.afterGearChange({ ok: false, message: 'Sacola de equipamentos cheia.' });
    if (!this.economy.spendCoins(definition.price)) return this.afterGearChange({ ok: false, message: `Faltam moedas (${definition.price}).` });
    this.gear.add(id, 'common');
    this.audio.playCollect();
    return this.afterGearChange({ ok: true, message: `${definition.name} comprado! Vista na tela de Equipamento (V).` });
  }

  /** Quadro de caçadas da Fogueira: aceitar, entregar ou abandonar. */
  huntAction(action, id) {
    const hunts = this.hunts;
    let result;
    if (action === 'accept') {
      result = hunts.accept(id, this.progression.level);
    } else if (action === 'turnin') {
      result = hunts.turnIn();
      if (result.ok) {
        this.economy.addCoins(result.coins);
        this.audio.playQuestComplete?.();
        this.audio.playCollect();
        VfxBurst.spawnQuestBurst?.(this, this.player.x, this.player.y - 12);
        this.grantExperience(result.xp, false);
      }
    } else if (action === 'abandon') {
      result = { ok: hunts.abandon(), message: 'Caçada abandonada.' };
    } else {
      result = { ok: false, message: '' };
    }
    this.huntUI.refresh();
    if (result.ok) this.save();
    if (result.message) this.ui.showMessage(result.message);
    return result;
  }

  /** Bênção da Fogueira: protege a mochila na próxima morte. */
  buyBlessing() {
    if (this.gear.blessed) return this.afterGearChange({ ok: false, message: 'Você já está abençoado.' });
    const price = blessingPrice(this.progression.level);
    if (!this.economy.spendCoins(price)) return this.afterGearChange({ ok: false, message: `A bênção custa ${price} moedas.` });
    this.gear.blessed = true;
    this.effects.spawnHeal(this.player.x, this.player.y - 8);
    this.audio.playCollect();
    return this.afterGearChange({ ok: true, message: 'Bênção recebida: na próxima morte você não perde nada da mochila.' });
  }

  /** Painéis que não podem ficar por baixo de outro (menu de prédio, mapa, nível, item, configurações, missão concluída). */
  overlayBlocked() {
    return Boolean(this.interiors?.isOpen || this.backpackPanel?.isOpen ||
      this.touch?.layout?.panel || this.lan?.isOpen ||
      this.gameOver ||
      this.choosingLevel ||
      this.worldMap?.isOpen ||
      this.buildingMenu?.isOpen ||
      this.itemInfo?.isOpen ||
      this.settingsPanel?.isOpen ||
      this.bestiaryPanel?.isOpen ||
      this.achievements?.isOpen ||
      this.equipmentPanel?.isOpen ||
      (this.campaign?.ui?.reward && !this.campaign.ui.reward.hidden)
    );
  }

  /** Missão que precisa estar concluída para enfrentar o Golem de Fogo (null = livre). */
  golemLockMission() {
    if (!this.campaign || !GOLEM_UNLOCK_MISSION) return null;
    return this.campaign.state.stateOf(GOLEM_UNLOCK_MISSION.id) === 'done' ? null : GOLEM_UNLOCK_MISSION;
  }

  /** Trava/destrava o golem e mostra o aviso de área restrita perto dele. */
  updateGolemLock() {
    const lock = this.golemLockMission();
    if ((!this.boss || this.boss.dead) && !lock &&
        this.campaign?.state.stateOf('m096')!=='active' && this.campaign?.state.stateOf('m097')!=='active')return;
    if (!this.boss && !lock && this.campaign?.bossNeeded(BOSS_CONFIG.campaignTag)) {
      const maxHealth=BOSS_CONFIG.maxHealth;
      this.boss=new BiomeBoss(this,BOSS_CONFIG.x,BOSS_CONFIG.y,{maxHealth,health:maxHealth*this.campaign.bossStartRatio(BOSS_CONFIG.campaignTag)});
    }
    const boss=this.boss;
    if (!boss) return;
    boss.locked = Boolean(lock);
    // Save antigo em que o golem já tinha sido derrotado: ele volta para as missões dele.
    if (boss.dead && !lock && this.campaign?.bossNeeded?.(BOSS_CONFIG.campaignTag)) {
      boss.defeated = false;
      boss.revive(this.campaign.bossStartRatio?.(BOSS_CONFIG.campaignTag) ?? 1);
      this.showEpic?.(BOSS_CONFIG.name.toUpperCase(), 'O guardião do Núcleo desperta.', 2600);
    }
    if (!lock || boss.dead) return;
    const distance = Phaser.Math.Distance.Between(this.player.x, this.player.y, boss.x, boss.y);
    if (distance < 260) this.warnRestrictedArea(lock);
  }

  warnRestrictedArea(lock = this.golemLockMission()) {
    if (!lock) return;
    const now = this.time.now;
    if (now - (this.restrictedWarnedAt ?? -Infinity) < 3500) return;
    this.restrictedWarnedAt = now;
    this.ui.showMessage(`ÁREA RESTRITA • Finalize a missão ${lock.number} (${lock.title}) para enfrentar o ${BOSS_CONFIG.name}.`);
  }

  /** O alvo é o golem travado? Mostra "IMUNE" e o aviso, e não deixa levar dano. */
  bossIsProtected(target) {
    if (!target?.isBoss || !target.locked) return false;
    this.effects.spawnDamage(target.x, target.y - 30, 'IMUNE', '#9fd2ff');
    this.effects.spawnHit(target.x, target.y - 20, 0x9fd2ff, 5);
    this.warnRestrictedArea();
    return true;
  }

  /** Cada dano no golem atualiza a fase das missões (metade da vida na missão 96). */
  onBossDamaged(boss) {
    const ratio = boss.health / boss.maxHealth;
    this.campaign?.emit({ type: 'bossPhase', target: BOSS_CONFIG.campaignTag, ratio });
    if (ratio <= 0.5 && !boss.enraged && boss.health > 0) {
      // BiomeBoss.hit aplica a fase, a velocidade e os efeitos depois deste aviso.
      this.ui.showMessage('O Golem entrou em fúria! Use Resfriar.');
    }
  }

  /** Algum painel que deve pausar o jogo está aberto? */
  get choosingLevel() {return this.levelUpOverlay?.root?.hidden===false;}

  checkLevelPrompt(time) {
    if(!this.awaitingLevel || this.choosingLevel || this.isUiPaused() || this.gameOver) return;
    if(time<(this.checkLevelAt??0)) return;
    this.checkLevelAt=time+350;
    if(this.activeCombatBoss() || this.arena?.active || this.raid?.active || this.nearestEnemy(175) ||
       this.campaign.state.tracked==='m098' || this.vale?.trials?.running) return;
    this.awaitingLevel=false;
    this.showLevelUpChoice();
  }

  isUiPaused() {
    return Boolean(this.recoveryPanel?.open || this.interiors?.isOpen || this.backpackPanel?.isOpen ||
      this.touch?.layout?.panel || this.lan?.isOpen ||
      this.choosingLevel ||
      this.worldMap?.isOpen ||
      this.buildingMenu?.isOpen ||
      this.itemInfo?.isOpen ||
      this.settingsPanel?.isOpen ||
      this.bestiaryPanel?.isOpen ||
      this.achievements?.isOpen ||
      this.equipmentPanel?.isOpen ||
      this.heroChoice?.isOpen ||
      this.campaign?.ui?.isBlocking
    );
  }

  toggleBackpack() {
    if (this.backpackPanel.isOpen) return this.backpackPanel.close();
    if (!this.isUiPaused() && !this.overlayBlocked()) this.backpackPanel.open();
  }

  update(time, delta) {
    // Uma exceção dentro do update() parava o loop do Phaser e congelava o jogo inteiro.
    // O erro continua no console (uma vez por mensagem), mas o jogo segue rodando.
    try {
      this.updateFrame(time, delta);
    } catch (error) {
      this.updateErrorCount=(this.updateErrorCount??0)+1;
      this.reportedUpdateErrors ??= new Set();
      const key = String(error?.stack ?? error);
      if (!this.reportedUpdateErrors.has(key)) {
        if (this.reportedUpdateErrors.size<20) this.reportedUpdateErrors.add(key);
        if(import.meta.env.DEV) this.ui?.showMessage('Falha de atualização • missão '+this.campaign?.state.currentMission?.number);
        console.error('[LENDAS] erro no update do jogo:', error);
      }
    }
  }

  updateFrame(time, delta) {
    // Ring buffer de ms/frame (máx 120) para o medidor __lendasPerf.
    this.frameTimes.push(delta);
    if (this.frameTimes.length > 120) this.frameTimes.shift();
    // Regeneração leve fora de combate: após 6 s sem levar dano, +0.6% da vida máx por segundo.
    if (!this.gameOver && !this.isUiPaused() && this.player.health > 0 && this.player.health < this.player.maxHealth) {
      const lastHit = this.lastPlayerDamageAt ?? -Infinity;
      if (time - lastHit > 6000) {
        const before = this.player.health;
        this.player.health = Math.min(this.player.maxHealth, this.player.health + (this.player.maxHealth * 0.006 * delta) / 1000);
        // Efeito visual espaçado (a cada ~2 s) para feedback.
        if (this.player.health - before > 0 && (this.lastRegenFxAt ?? 0) + 2000 < time) {
          this.lastRegenFxAt = time;
          this.effects.spawnHeal?.(this.player.x, this.player.y - 20);
        }
      }
    }
    this.graphics?.update(delta);
    this.lan?.update(delta);
    if (this.gameOver) {
      this.player.body.setVelocity(0, 0);
      for (const enemy of this.enemies) enemy.body?.setVelocity(0, 0);
      return;
    }
    if (this.player.health <= 0 && !this.isRespawning) this.respawn();

    // Pausa automática: escolha de nível, mapa, menus dos prédios, conversas, diário,
    // missão concluída, informações de item e configurações param o relógio, a física e os inimigos.
    // Pausa o render das câmeras WebGL enquanto o Mapa do Mundo (opaco em tela cheia) está aberto.
    const mapOpaque = Boolean(this.worldMap?.isOpen);
    if (mapOpaque !== this.wasMapOpaque) {
      this.wasMapOpaque = mapOpaque;
      this.cameras.main.setVisible(!mapOpaque && !this.world3d?.active);
      this.hudCamera?.setVisible(!mapOpaque && !this.photoMode);
    }

    this.checkLevelPrompt(time);
    const paused = this.isUiPaused();
    if (this.epicBanner) {
      this.epicBanner.style.visibility = paused ? 'hidden' : '';
      if (this.epicTimer) this.epicTimer.paused = paused;
    }
    if (paused || this.overlayBlocked() || this.gameOver || this.photoMode || this.ui.campOpen || document.hidden) {
      this.attackKey = null;
      this.attackPointer = null;
    }
    this.ui.updateCharge(time);
    if (paused !== this.wasUiPaused) {
      this.wasUiPaused = paused;
      if (paused) {
        this.physics.world.pause();
        this.cancelMining?.();
      } else if (!this.hitstopActive) this.physics.world.resume();
    }
    if (!paused) this.timeState = this.updateDayNight(delta);
    // Clima segue a região atual do mapa grande (neve no gelo, poeira no deserto, cinzas em brasa).
    this.weather = weatherAt(this.regionWorld.currentRegion(), this.timeState);
    this.isRaining = this.weather === 'rain' || this.weather === 'snow';
    // Marca "choveu antes" por 90 s depois que a chuva passa (evento arco-íris usa isso).
    if (this.isRaining) this.lastRainAt = this.time.now;
    this.lastWeatherWasRain = this.time.now - (this.lastRainAt ?? -Infinity) < 90000;
    this.updateWaypointArrow();
    // Marca de morte some quando o jogador chega perto do local.
    if (this.deathMarker && Phaser.Math.Distance.Between(this.player.x, this.player.y, this.deathMarker.x, this.deathMarker.y) < 160) {
      this.deathMarker = null;
    }
    // Coordenadas no modo foto (atualizadas aqui, no update).
    if (this.photoMode && this.photoCoords) {
      const meters = (v) => Math.round((v / TILE) * 10);
      this.photoCoords.textContent = `📍 ${meters(this.player.x)} m, ${meters(this.player.y)} m • dia ${this.timeState.dayCount}`;
    }
    // Vinheta vermelha pulsante com vida abaixo de 25% (feedback de perigo).
    this.lowHpEl ??= document.getElementById('low-hp-vignette');
    if (this.lowHpEl) this.lowHpEl.hidden = this.photoMode || !(this.player.health > 0 && this.player.health < this.player.maxHealth * 0.25);
    // Eventos aleatórios só no overworld (não dentro de caverna/torre, nem pausado).
    if (!paused && !this.regionWorld?.underground && !this.overlayBlocked()) {
      this.randomEventMs -= delta;
      if (this.randomEventMs <= 0) {
        this.randomEventMs = Phaser.Math.Between(70000, 140000);
        this.randomEvent();
      }
      // Eventos visuais de ambiente (não dão recompensa, só atmosphere).
      try { this.updateAmbientEvents(delta); } catch (e) { console.error('[LENDAS] ambientEvents:', e); }
    }
    // Ambiente sonoro segue a região, o dia/noite e a proximidade da fogueira do acampamento.
    const campDist = Phaser.Math.Distance.Between(this.player.x, this.player.y, this.camp.x, this.camp.y);
    const nearCampFactor = this.regionWorld?.underground ? 0 : Phaser.Math.Clamp(1 - (campDist - 120) / 360, 0, 1);
    this.audio.setAmbience(this.regionWorld.currentRegion(), this.timeState.isNight, { nearCamp: nearCampFactor });
    // Auto-save a cada 3 minutos (só no overworld, sem pausa/menu aberto).
    if (!paused && !this.regionWorld?.underground && !this.overlayBlocked()) {
      this.autoSaveMs -= delta;
      if (this.autoSaveMs <= 0) {
        this.autoSaveMs = 180000;
        this.save();
        this.ui.showMessage('💾 Progresso salvo automaticamente');
      }
    }
    if (!paused) {
      if (this.buffs.update(delta, this.timeState.dayCount)) this.player.recalculateEquipment(this.camp.equipment);
      this.updateFarm(delta);
      this.updateCampEffects(delta);
      this.raid.update(delta);
      this.xpBoost.update(delta);
      this.invasion.update(delta);
    }
    this.menuRefreshTimer = (this.menuRefreshTimer ?? 0) + delta;
    if (this.menuRefreshTimer >= 500) {
      this.menuRefreshTimer = 0;
      this.buildingMenu?.refresh();
    }
    if (paused) {
      this.player.body.setVelocity(0, 0);
      for (const enemy of this.enemies) enemy.body?.setVelocity(0, 0);
      this.boss?.body?.setVelocity(0, 0);
    } else {
      const pointer = this.input.activePointer;
      const pointerWorld = (this.world3d?.active ? this.world3d.screenToWorld(pointer.x, pointer.y) : null)
        ?? this.cameras.main.getWorldPoint(pointer.x, pointer.y);
      this.player.update(delta, this.keys, this.cursors, pointerWorld, this.touch.vector);
      this.player.dodge(this.keys, this.touch.consumeDodge());
      if (this.player.dodgeTimer > 0) this.training.dodge = true;
      if ((this.attackKey || this.attackPointer != null) && this.player.attackCooldown <= 0 &&
          this.player.dodgeTimer <= 0 && this.player.knockbackTimer <= 0 && !this.mining) this.attackNearby();
      this.world.revealAround(this.player.x, this.player.y);
      this.enemyDirector.update(delta, this.player, this.timeState);
      this.enemyProjectiles.update(delta, this.player);
      this.huntUI.update();
      this.effectsPanel?.update(delta);
      this.camp.defense.update(delta, this.enemies);
      this.updateBuildingLabels();
      this.villagers?.update(delta);
      updateFrontier(this, delta);
      updateLife(this, delta);
      this.vale.tick(delta);
      this.regionWorld.update(delta);
      if (this.realm.step >= 0) progressInvestigation(this);
      this.envDragon?.update(delta);
      this.shadows?.update(delta, this.timeState);
      this.updateLegendAura();
      this.updateEnemyStatus(delta);
      this.updateTraps();
      this.updateGolemLock();
      this.boss?.update(delta, this.player);
      this.campaign?.update(delta);
      // Sistemas dos jogos de referência (skills 6-9, estrada, curiosidades, faróis, incidentes, pesca).
      this.activeSkills?.update(delta);
      this.roadEncounters?.update(delta);
      this.roadEncounters?.updateMarker();
      this.curiosities?.update(delta);
      this.waylights?.update(delta);
      this.incidents?.update(delta);
      this.fishing?.update(delta);
      this.updateLockRing();
      this.updateEliteLabels();
    }

    this.updateMining(delta);
    this.experiencePickups.update(delta, this.player, (amount) => this.collectExperience(amount));
    this.coinPickups.update(delta, this.player, (amount) => this.collectCoins(amount));
    this.musicClock = (this.musicClock ?? 0) + delta;
    if (this.musicClock > 1500) {
      this.musicClock = 0;
      const activeBoss = this.activeCombatBoss();
      const musicState = activeBoss || this.raid?.active || this.arena?.active
        ? 'boss'
        : this.nearestEnemy(240)
          ? 'combat'
          : this.camp.isNear(this.player.x, this.player.y)
            ? 'village'
            : null;
      this.audio.setMusicState?.(musicState);
      const region=this.regionWorld?.regionOf?.(this.player.x,this.player.y)??'vale';
      this.audio.playMusic(region);
      const foe=activeBoss;
      if(!paused) this.audio.score?.(musicState,region,this.timeState.isNight,isFurious(foe),
        this.campaign?.state.currentMission?.number===159,this.time.now);
    }
    this.companions?.update(delta, paused);
    this.achievements?.update();
    if (!paused) this.arena?.update(delta);
    // Sincroniza rotação suave da câmera, billboard 2D, profundidade 2.5D, cena 3D e culling espacial.
    this.cameraRig?.update(delta);
    this.world3d?.update(time, delta);
    this.world.updateCulling(this.cameras.main, false, delta);
    // Progresso de exploração de cavernas para as Crônicas da Praça da Vila.
    const ug = this.regionWorld?.underground;
    const ugKey = ug ? `${ug.cave}:${ug.floor ?? 0}` : null;
    if (ugKey && ugKey !== this.lastUndergroundKey) {
      this.lastUndergroundKey = ugKey;
      this.emitSideQuest({ type: 'delve', target: ug.cave, floor: ug.floor ?? 0 });
    } else if (!ugKey) {
      this.lastUndergroundKey = null;
    }

    // Só as indicações visuais usam esta amostra. O botão interagir sempre consulta o mundo atual.
    const {x:px,y:py}=this.player;
    const sample=this.hintSample;
    if (!sample || time-sample.time>=85 || Math.abs(px-sample.x)+Math.abs(py-sample.y)>14 ||
        sample.resource?.node?.active===false || sample.structure?.collected || sample.paused!==paused) {
      const resource=this.world.nearbyResource(px,py);
      const structure=this.harvestStructures.nearest(px,py);
      const closer=structure && (!resource || Math.hypot(px-structure.x,py-structure.y)<=Math.hypot(px-resource.x,py-resource.y));
      this.hintSample={x:px,y:py,time,paused,resource,structure:closer?structure:null,backpack:this.deathBackpacks.nearest(px,py)};
      this.harvestStructures.updateHints(this.hintSample.structure);
      this.deathBackpacks.updateHints(this.hintSample.backpack);
      if (!paused && this.harvestStructures.discoverNear(px,py)) this.save();
    }
    const {resource,structure:nearestStructure,backpack}=this.hintSample;
    this.world.updateHint(nearestStructure || this.touch?.enabled ? null : resource, this.cameras.main.rotation || 0);
    if (this.worldMap.isOpen) {
      this.touch.update({ hidden: true, nearCamp: false, campOpen: this.ui.campOpen });
      this.worldMapRefreshTimer = (this.worldMapRefreshTimer ?? 0) + delta;
      if (this.worldMapRefreshTimer >= 200) {
        this.worldMapRefreshTimer = 0;
        this.worldMap.render();
      }
      return;
    }
    this.effects.updateAmbient(delta, {
      isNight: this.timeState.isNight,
      camera: this.cameras.main,
      player: this.player
    });
    const isNearCamp = this.camp.isNear(this.player.x, this.player.y);
    this.updateCampEntry(isNearCamp);
    this.touch.update({
      hidden: paused || this.worldMap.isOpen || this.buildingMenu?.isOpen || this.choosingLevel,
      nearCamp: isNearCamp,
      campOpen: this.ui.campOpen
    });
    // A HUD do toque pode atualizar a 30 Hz sem limitar movimento nem combate.
    if (this.touch.enabled && paused === this.lastHudPaused && time - this.lastHudAt < 32) return;
    const enemy = this.nearestEnemy(68);
    this.lastHudPaused = paused;
    this.lastHudAt = time;
    this.ui.update(this.player, this.inventory, this.progression, this.economy, this.camp, {
      isNight: this.timeState.isNight,
      label: this.timeState.clock,
      dayCount: this.timeState.dayCount,
      phase: this.timeState.phase,
      warningActive: this.timeState.warningActive,
      secondsUntilNight: this.timeState.secondsUntilNight
    }, resource, nearestStructure, backpack, enemy, isNearCamp, this.enemies, this.world, this.storeAllAvailable);
    const activeBoss = this.activeCombatBoss();
    updateCrest(this,activeBoss);
    this.ui.updateBossHealth?.(activeBoss, this.player);
    this.ui.updateBossBar?.(activeBoss, this.player);
  }

  /** Chefe ativo em combate mais próximo (caverna, campanha, arena ou Golem de Fogo destravado). */
  activeCombatBoss() {
    const rwBoss = this.regionWorld?.bossFight?.boss;
    if (rwBoss?.active && !rwBoss.dead && rwBoss.health > 0 &&
        Math.hypot(this.player.x-rwBoss.x,this.player.y-rwBoss.y)<=560) return rwBoss;
    const questBoss = this.campaign?.nearestBoss?.();
    if (questBoss?.active && !questBoss.dead && questBoss.health > 0) return questBoss;
    const arenaBoss = this.arena?.bosses?.find((b) => b?.active && !b.dead && b.health > 0);
    if (arenaBoss) return arenaBoss;
    if (this.boss && !this.boss.dead && !this.boss.locked && this.boss.health > 0 && this.player) {
      const dist = Phaser.Math.Distance.Between(this.player.x, this.player.y, this.boss.x, this.boss.y);
      if (dist < 560) return this.boss;
    }
    return null;
  }

  // ---------- Crônicas da Praça da Vila (Side Quests) ----------

  sideQuestContext() {
    return {
      available: (type) => (this.inventory?.items?.[type] ?? 0) + (this.camp?.storage?.[type] ?? 0)
    };
  }

  emitSideQuest(event) {
    if (!this.sideQuests || !event) return [];
    const changes = this.sideQuests.emit(event);
    if (changes.length) {
      const ctx = this.sideQuestContext();
      const notified = new Set();
      for (const change of changes) {
        const q = change.quest;
        if (!notified.has(q.id) && this.sideQuests.canTurnIn(q.id, ctx)) {
          notified.add(q.id);
          this.campaign?.ui?.toast?.(`Crônica pronta: ${q.title}`, 'gold');
        }
      }
      this.camp?.refreshPlazaMarkers?.();
      window.dispatchEvent(new CustomEvent('lendas:sidequests', { detail: { state: this.sideQuests } }));
    }
    return changes;
  }

  acceptSideQuest(id) {
    const quest = SIDE_QUESTS_BY_ID[id];
    if (!quest || !this.sideQuests) return { ok: false, quest: null, message: 'Missão indisponível.' };
    if (!this.sideQuests.accept(id)) return { ok: false, quest, message: 'Esta missão não pode ser aceita agora.' };
    this.audio?.playQuestAccept?.();
    this.camp?.refreshPlazaMarkers?.();
    const npcName = SIDE_QUEST_NPCS[quest.npc]?.name ?? 'Vila';
    const message = `📜 ${npcName}: ${quest.title} aceita!`;
    this.ui?.showMessage(message);
    this.campaign?.ui?.toast?.(`Nova Crônica da Vila: ${quest.title}`, 'gold');
    window.dispatchEvent(new CustomEvent('lendas:sidequests', { detail: { state: this.sideQuests } }));
    this.save();
    return { ok: true, quest, message };
  }

  claimSideQuest(id) {
    const quest = SIDE_QUESTS_BY_ID[id];
    if (!quest || !this.sideQuests) return { ok: false, quest: null, message: 'Missão indisponível.' };
    const ctx = this.sideQuestContext();
    if (!this.sideQuests.canTurnIn(id, ctx)) {
      return { ok: false, quest, message: 'Objetivos ainda não concluídos.' };
    }
    const cost = this.sideQuests.deliveryCost(quest);
    const hasCost = Object.keys(cost).length > 0;
    if (hasCost && !this.camp.canPay(cost)) {
      return { ok: false, quest, message: 'Faltam itens para entrega.' };
    }
    const result = this.sideQuests.turnIn(id, ctx);
    if (!result) return { ok: false, quest, message: 'Não foi possível concluir a missão.' };
    if (hasCost) this.camp.pay(cost);
    const { rewards } = result;
    if (rewards.coins) this.economy.addCoins(rewards.coins);
    if (rewards.items && Object.keys(rewards.items).length > 0) {
      const added = this.inventory.addBundle(rewards.items);
      if (Object.keys(added.remaining).length > 0) {
        const stored = this.camp.store(added.remaining);
        if (Object.keys(stored.remaining).length > 0) {
          this.deathBackpacks.create(this.player.x, this.player.y, stored.remaining);
        }
      }
    }
    if (rewards.xp) this.grantExperience(rewards.xp, false);
    this.audio?.playQuestComplete?.();
    VfxBurst.spawnQuestBurst?.(this, this.player.x, this.player.y - 12);
    this.camp?.refreshPlazaMarkers?.();
    const message = `✨ Crônica concluída: ${quest.title} (+${rewards.xp ?? 0} XP, +${rewards.coins ?? 0} moedas)!`;
    this.ui?.showMessage(message);
    this.campaign?.ui?.toast?.(`Crônica concluída: ${quest.title}`, 'gold');
    window.dispatchEvent(new CustomEvent('lendas:sidequests', { detail: { state: this.sideQuests } }));
    this.save();
    return { ok: true, quest, rewards, message };
  }

  /** Interação com os pontos vivos da praça (Boticária Lívia, Lina Mercadora, Marco Rúnico). */
  interactPlazaNpc(npc) {
    if (!npc || this.overlayBlocked() || this.gameOver) return false;
    const sq = this.sideQuests;
    const ctx = this.sideQuestContext();
    if (sq?.npcQuestState) {
      for (const qNpcId of npc.questNpcIds ?? []) {
        const info = sq.npcQuestState(qNpcId, ctx);
        if (info?.status === 'ready' && info.quest) {
          const claimed = this.claimSideQuest(info.quest.id);
          if (claimed.ok) this.ui?.showMessage(`${npc.name}: "${info.quest.outro}"`);
          return true;
        }
        if (info?.status === 'available' && info.quest) {
          const accepted = this.acceptSideQuest(info.quest.id);
          if (accepted.ok) this.ui?.showMessage(`${npc.name}: "${info.quest.intro}"`);
          return true;
        }
      }
    }
    if (npc.buildingKey && this.camp?.auxiliaryLevels?.[npc.buildingKey] !== undefined) {
      this.openBuilding(npc.buildingKey);
      return true;
    }
    if (this.campaign?.ui?.openVillageTab) {
      this.campaign.ui.openVillageTab();
      return true;
    }
    return false;
  }

  updateDayNight(delta) {
    const state = this.dayNight.update(delta);
    this.isNight = state.isNight;
    this.clockLabel = state.clock;
    this.dayCount = state.dayCount;
    this.duskTint.setFillStyle(0xd88952, state.phase === 'dusk' ? 0.18 * state.lightLevel : state.phase === 'dawn' ? 0.12 * (1 - state.lightLevel) : 0);
    this.camp.setLightLevel(state.lightLevel);
    this.world.setNight(state.isNight);
    this.harvestStructures.setNight(state.isNight);
    // Nas cavernas é sempre escuro: só a luz do herói (e da tocha) ilumina.
    const lightState = this.regionWorld?.underground ? { ...state, lightLevel: Math.max(state.lightLevel, 0.72) } : state;
    // O modo 3D usa luz própria e oculta a câmera com a máscara 2D.
    if (!this.world3d?.active) {
      this.lighting.update(this.wasLightingHidden ? Math.max(500, delta) : delta, lightState, this.player);
    }
    this.wasLightingHidden = this.world3d?.active;
    this.worldTexts?.update();

    if (state.rolledOver) {
      this.handleDayAdvance(state.dayCount);
    }

    if (state.warningActive && !this.warningTriggered) {
      this.warningTriggered = true;
      this.audio.playNightWarning(DAY_NIGHT_CONFIG.warningTone);
    } else if (!state.warningActive) {
      this.warningTriggered = false;
    }

    if (state.phase !== this.lastPhase) {
      if (state.phase === 'night') {
        this.audio.playNightfall();
        this.ui.showMessage('A noite chegou. Os inimigos noturnos ficaram mais fortes.');
      } else if (state.phase === 'dawn') {
        this.audio.playDawn();
        this.ui.showMessage(`Amanheceu. Dia ${state.dayCount} começou.`);
      }
      // A trilha da região continua, mas à noite/crepúsculo desce 2 semitons e abaixa o volume.
      this.audio.setNight(state.phase === 'night' || state.phase === 'dusk');
      this.lastPhase = state.phase;
    }
    return state;
  }

  handleDayAdvance(dayCount) {
    const day = Math.max(1, Math.floor(Number(dayCount) || 1));
    this.harvestStructures.handleDayChange(day);
    collectTribute(this, day);
    if (this.market.day !== day) {
      const { auctionResult, orders } = this.market.advanceDay(day, this.economy);
      this.applyAuctionResult(auctionResult);
      for (const order of orders) {
        const { remaining } = this.camp.store(order.bundle);
        if (Object.keys(remaining).length > 0) this.deathBackpacks.create(this.camp.x + 30, this.camp.y + 60, remaining);
      }
      if (orders.length > 0) this.ui.showMessage(`Encomenda entregue no armazém (${orders.length}).`);
    }
    if (this.travelers.refresh(day, this.camp.levels.campfire)) {
      this.ui.showMessage('Um viajante chegou à fogueira com uma missão.');
    }
    this.raid.checkDay(day);
    // Incidente diário do acampamento (fogo, lobo no curral, morador ferido).
    this.incidents?.maybeSpawn(day);
    if (this.achievements?.refreshDaily()) this.ui.showMessage("Novas missões do dia (tecla T).");
    this.invasion.checkDay(day);
    this.announceXpEvent();
    this.campaign?.onDayAdvance(day);
    // Avisa o clima do novo dia na região atual (só no amanhecer natural, não ao dormir — já avisa lá).
    if (!this.sleptJustNow) {
      const w = weatherAt(this.regionWorld.currentRegion(), this.timeState);
      const label = { clear: 'céu limpo ☀️', rain: 'chuva 🌧️', snow: 'neve ❄️', dust: 'poeira 🌪️', ash: 'cinzas 🌋' }[w] ?? w;
      this.ui.showMessage(`🌅 Dia ${day} — clima na região: ${label}`);
    }
    this.save();
  }

  buildingName(key) {
    return BUILDING_DEFS[key]?.name ?? key;
  }

  /** Derrota no ataque: congela o jogo e oferece recomeçar do save de antes do ataque. */
  triggerGameOver(text) {
    this.gameOver = true;
    this.skipSave = true;
    this.buildingMenu.close();
    this.worldMap.close();
    // Dica contextual conforme onde e quando o jogador caiu.
    let hint = '💡 Dica: poções (tecla 1) e comida (2) salvam em apuros; a Esquiva (tecla configurável) livra de golpes.';
    const region = this.regionWorld?.currentRegion?.();
    const info = region ? REGION_INFO[region] : null;
    if (this.timeState?.isNight) hint = '💡 Dica: de noite os inimigos são mais fortes — durma na fogueira (N) ou numa cama de vilarejo antes de anoitecer. ' + hint;
    if (info && (info.levelRange?.[0] ?? 0) >= (this.progression?.level ?? 1) + 6) hint = `💡 A região ${info.name} é perigosa para o seu nível (sugerido ${info.levels}, você nível ${this.progression?.level ?? 1}). Explore regiões do seu nível primeiro. ` + hint;
    this.gameOverText.textContent = `${text}\n\n${hint}`;
    this.gameOverRoot.hidden = false;
    this.cameras.main.shake(600, 0.012, true);
  }

  applyAuctionResult(result) {
    if (!result) return;
    if (!result.won) {
      if (result.refunded > 0) this.ui.showMessage(`Leilão perdido • ${result.refunded} moedas devolvidas.`);
      return;
    }
    if (result.item) {
      this.camp.equipment.addAccessory(result.item);
      this.player.recalculateEquipment(this.camp.equipment);
      this.showEpic('LEILÃO VENCIDO', `Você arrematou: ${this.market.auctionItemLabel}.`);
    } else if (result.fallback) {
      this.camp.store(result.fallback);
      this.ui.showMessage('Leilão vencido • ouro guardado no armazém.');
    }
  }

  updateCampEntry(isNearCamp) {
    if (isNearCamp && !this.wasNearCamp) {
      this.storeAllAvailable = true;
      if (this.camp.unlocked('house', 'autoStore') && this.inventory.total > 0) {
        const stored = this.camp.storeAll(this.inventory);
        if (stored.storedTotal > 0) {
          this.ui.showMessage(stored.complete ? 'Casa: mochila guardada automaticamente.' : 'Casa: armazém cheio, parte ficou na mochila.');
          this.save();
        }
      }
    } else if (!isNearCamp) {
      this.storeAllAvailable = false;
    }
    this.wasNearCamp = isNearCamp;
  }

  storeAllAtCamp() {
    if (!this.camp.isNear(this.player.x, this.player.y)) {
      const result = { ok: false, message: 'Entre no acampamento para usar o armazém.' };
      this.ui.showMessage(result.message);
      return result;
    }
    if (!this.camp.storageAccessible()) {
      const result = { ok: false, message: 'A Casa está destruída. Repare-a para usar o armazém.' };
      this.ui.showMessage(result.message);
      return result;
    }
    if (this.inventory.total === 0) {
      const result = { ok: false, message: 'A mochila já está vazia.' };
      this.ui.showMessage(result.message);
      return result;
    }
    const stored = this.camp.storeAll(this.inventory);
    const result = stored.complete
      ? { ok: true, message: 'Mochila guardada no armazém da casa.' }
      : {
          ok: false,
          message: 'Armazém sem espaço para guardar toda a mochila.'
        };
    this.ui.showMessage(result.message);
    if (stored.storedTotal > 0) this.save();
    return { ...result, ...stored };
  }

  nearestEnemy(range) {
    const normal = this.enemyDirector.nearest(range, this.player);
    if (!this.boss || this.boss.dead) return normal;
    const bossDistance = Phaser.Math.Distance.Between(this.boss.x, this.boss.y, this.player.x, this.player.y);
    if (bossDistance > range) return normal;
    if (!normal) return this.boss;
    const normalDistance = Phaser.Math.Distance.Between(normal.x, normal.y, this.player.x, this.player.y);
    return bossDistance <= normalDistance ? this.boss : normal;
  }

  attackNearby() {
    if ((this.player.paralyzedMs ?? 0) > 0 || this.choosingLevel || this.worldMap?.isOpen || this.buildingMenu?.isOpen || this.itemInfo?.isOpen || this.settingsPanel?.isOpen || this.campaign?.ui?.isBlocking || this.gameOver) return;
    if (this.player.attackCooldown > 0) {
      this.player.bufferAction?.('attack');
      return;
    }
    this.player.attackCooldown = COMBAT_CONFIG.basicAttackCooldownMs;
    this.training.attack = true;
    const held = this.attackKey || this.attackPointer != null;
    const charge = !this.gear?.weapon?.thrown && this.settingsPanel?.settings.combatHold!=='combo' && held && this.time.now - this.heldSince >= 780 && this.player.stamina >= 12;
    const weapon = this.gear?.weapon;
    this.audio.playSwing(charge ? 3 : this.comboStep, weapon?.id ?? weapon?.name ?? this.player.animator?.weaponLook);
    if (this.mining) this.cancelMining();
    const thrown = this.gear?.weapon?.thrown ? this.gear.weapon : null;
    // Lock-on (Tab): se houver alvo travado vivo, o ataque corpo a corpo mira nele.
    const locked = this.lockTarget?.active && !this.lockTarget?.dead ? this.lockTarget : null;
    const range = thrown ? thrown.range * TILE : COMBAT_CONFIG.basicAttackRange;
    const target = locked && Math.hypot(locked.x - this.player.x, locked.y - this.player.y) <= range
      ? locked : this.nearestEnemy(range);
    const facing = this.player.facing ?? { x: 0, y: 1 };
    const swingAngle = target
      ? Phaser.Math.Angle.Between(this.player.x, this.player.y - 8, target.x, target.y - 8)
      : Math.atan2(facing.y, facing.x);
    this.player.showAttack(swingAngle, !target && this.camp.equipment.hasBow ? { handLook: BOW_LOOK } : {});
    if (!target) {
      this.effects.spawnSwingTrail(this.player.x, this.player.y, swingAngle, false, this.player.animator?.weaponLook);
      this.comboStep = 0;
      // Arco Longo: sem inimigo corpo a corpo, dispara uma flecha no mais próximo ao alcance.
      if (this.camp.equipment.hasBow) this.fireBow();
      return;
    }
    // Combo: golpes encadeados dentro da janela avançam 1 → 2 → 3; o terceiro é o golpe final.
    const now = this.time.now;
    const chained = now - (this.lastHitAt ?? -Infinity) <= COMBAT_CONFIG.combo.windowMs;
    this.comboStep = chained ? ((this.comboStep ?? 0) % COMBAT_CONFIG.combo.length) + 1 : 1;
    this.lastHitAt = now;
    const finisher = this.comboStep === COMBAT_CONFIG.combo.length;
    const multiplier = finisher
      ? this.progression.hasPerk('rhythm') ? PERK_EFFECTS.rhythmFinisherMultiplier : COMBAT_CONFIG.combo.finisherMultiplier
      : 1;
    let perkMultiplier = this.progression.damageMultiplier(this.player.health / Math.max(1, this.player.maxHealth));
    const jewelCrit = Math.random() < (this.player.jewelCrit ?? 0);
    if (jewelCrit) perkMultiplier *= 2;
    // Skill Lâmina: +2% de dano corpo a corpo por nível treinado.
    perkMultiplier *= this.skills?.bladeDamageMultiplier?.() ?? 1;
    let attack = Math.round(this.player.attack * multiplier * perkMultiplier) + (this.player.jewelPoison ?? 0);
    const angle = swingAngle;
    if (this.bossIsProtected(target)) {
      this.effects.spawnSwingTrail(this.player.x, this.player.y, angle, false, this.player.animator?.weaponLook);
      return;
    }
    const prepared=!!target.slow || target.stunMs>0;
    const counter = now < this.player.counterUntil;
    const charged = charge && !thrown;
    if (charged) {
      this.heldSince = now;
      this.chargedUntil = now + 335;
      this.player.stamina -= 12;
      this.player.staminaRegenDelayMs = 450;
      attack = Math.round(attack * 1.38);
      this.effects.spawnDamage(target.x, target.y - 50, 'CARGA', '#ffcc65');
      this.effects.spawnSlash(target.x, target.y - 12, -angle + 0.8, 2);
      this.audio.playTone?.(98, 0.18, 'triangle', 0.08);
      if (!target.isBoss && !target.isQuestBoss && !target.isRegionBoss) target.stun?.(240);
    }
    if (this.vale?.legendHit(target, charged, counter)) attack = Math.round(attack * 1.25);
    attack = strikeBonus(this,target,attack,{charged,counter,finisher,prepared});
    const strike = resolveStrike(target, counter && this.life.trophies.east ? Math.round(attack * 1.2) : attack, { counter, finisher, element:this.camp.equipment.activeEnchant });
    if (counter) {
      this.player.counterUntil = -Infinity;
      if (!target.isBoss) {
        target.sidestepUntil = 0;
        target.stun?.(650);
      }
    }
    this.showStrike(target, strike);
    const hitAmount = this.bossWeakAmount(target, strike.damage);
    const damage = Math.min(target.health, hitAmount);
    this.effects.spawnSwingTrail(this.player.x, this.player.y, angle, finisher, this.player.animator?.weaponLook);
    this.effects.spawnSlash(target.x, target.y - 10, angle, finisher || counter ? 2 : 1);
    if (strike.execute || (finisher && hitAmount >= target.health)) {
      const x = target.x, y = target.y;
      this.effects.spawnSlash(x, y - 10, angle + Math.PI / 2, 2);
      this.time.delayedCall(85, () => this.effects.spawnElementalBurst(x, y - 12, 'lightning', {strong:true}));
      this.audio.playTone?.(430, 0.12, 'sine', 0.06);
    }
    const killed = target.hit(hitAmount, angle);
    if ((charged || counter) && !jewelCrit) {
      this.hitstop(counter ? 55 : 36);
      this.cameraRig?.punch?.(angle,counter ? 5 : 3,95);
      this.audio.playTone(counter ? 660 : 134,.1,'triangle',.06);
    }
    if (counter) equipEffect(this,'counter');
    if (finisher) {
      equipEffect(this,'combo');
      if (this.life.trophies.north) this.player.stamina = Math.min(100, this.player.stamina + 5);
    }
    this.player.addShoutCharge(finisher ? COMBAT_CONFIG.shout.chargePerFinisher : COMBAT_CONFIG.shout.chargePerHit);
    this.grantSkillXp('blade', finisher ? 9 : 6);
    if (thrown) {
      const broken = this.gear.rollThrownBreak();
      if (broken) this.afterGearChange({ ok: true, message: `${broken.name} quebrou!` });
    }
    this.effects.spawnImpact(target.x, target.y - 10, { tint: finisher || jewelCrit ? 0xffd76b : 0xffe0a0, strong: finisher || killed || jewelCrit });
    this.audio.playHit();
    // Crítico de joia: hitstop curto + texto dourado "CRÍTICO" + micro-recuo de câmera.
    if (jewelCrit) {
      this.hitstop(60);
      this.audio.playCrit?.();
      this.cameraRig?.punch?.(angle, 6, 120);
      this.effects.spawnDamage(target.x, target.y - 26, 'CRÍTICO!', '#ffd76b');
    }
    if (finisher || killed) {
      this.hitstop(killed ? 70 : 50);
      this.cameraRig?.punch?.(angle, killed ? 7 : 5, 110);
    }
    this.effects.spawnDamage(target.x, target.y - 18, damage, finisher ? '#ffe28a' : undefined);
    this.applyWeaponEffects(target, damage, killed);
    const shake = finisher ? COMBAT_CONFIG.screenShake.enemyDefeated : COMBAT_CONFIG.screenShake.enemyHit;
    this.cameras.main.shake(shake.duration, shake.intensity, true);
    if (killed) {
      this.defeatEnemy(target);
    } else {
      if (finisher && !target.isBoss) target.applyKnockback?.(angle, COMBAT_CONFIG.knockback.elite * COMBAT_CONFIG.combo.finisherKnockback);
      this.effects.spawnHit(target.x, target.y - 10, 0xffe0a0, finisher ? 11 : 7);
    }
  }

  showStrike(enemy, strike) {
    if (strike.shock) {
      enemy.burn = null;
      enemy.slow = null;
      this.effects.spawnImpact(enemy.x, enemy.y - 8, { tint:0x90f4ff, strong:true });
    }
    if (strike.label) this.effects.spawnDamage(enemy.x, enemy.y - 42, strike.label, strike.execute ? '#ffd367' : '#99ebff');
  }

  /** Encantamento ativo e desgaste da arma após um golpe que acertou. */
  applyWeaponEffects(target, damage, killed) {
    const equipment = this.camp.equipment;
    const enchant = equipment.activeEnchant;
    if (enchant === 'vampire') {
      const healed = Math.max(1, Math.round(damage * ENCHANTMENTS.vampire.lifeStealRatio));
      this.player.heal(healed);
    } else if (!killed && !target.isBoss && enchant === 'fire') {
      target.applyBurn?.(ENCHANTMENTS.fire.burnDamagePerSecond, ENCHANTMENTS.fire.burnMs);
    } else if (!killed && !target.isBoss && enchant === 'ice') {
      target.applySlow?.(ENCHANTMENTS.ice.slowRatio, ENCHANTMENTS.ice.slowMs);
    }
    if (equipment.wear('weapon')) {
      this.player.recalculateEquipment(equipment);
      this.ui.showMessage('Sua arma quebrou! Repare no Ferreiro (nível 4).');
    }
  }

  fireBow() {
    const range = 280;
    const candidates = [...this.enemies, ...(this.boss && !this.boss.dead ? [this.boss] : [])]
      .filter((enemy) => enemy.active && Phaser.Math.Distance.Between(enemy.x, enemy.y, this.player.x, this.player.y) <= range)
      .sort((left, right) => Phaser.Math.Distance.Between(left.x, left.y, this.player.x, this.player.y) -
        Phaser.Math.Distance.Between(right.x, right.y, this.player.x, this.player.y));
    const target = candidates[0];
    if (!target) return false;
    return this.launchArrow(target);
  }

  launchArrow(target, skillDamage = null, delay = 0) {
    const arrowPower = empoweredShot(this,skillDamage ?? this.player.attack * .7);
    const arrow = this.add.rectangle(this.player.x, this.player.y - 8, 8, 2, 0xf3e3b0).setDepth(OVERLAY_DEPTH + 9000);
    arrow.skipBillboard = true;
    this.hudCamera?.ignore(arrow);
    arrow.rotation = Phaser.Math.Angle.Between(this.player.x, this.player.y - 8, target.x, target.y - 8);
    const distance = Phaser.Math.Distance.Between(this.player.x, this.player.y, target.x, target.y);
    this.tweens.add({
      targets: arrow,
      delay,
      x: target.x,
      y: target.y - 8,
      duration: Math.max(80, (distance / 520) * 1000),
      onComplete: () => {
        arrow.destroy();
        if (!target.active || target.dead) return;
        // Skill Arco: +2% de dano de flecha por nível treinado.
        const damage = Math.max(1, Math.round(arrowPower * (this.skills?.archeryDamageMultiplier?.() ?? 1)));
        if (skillDamage == null) this.grantSkillXp('archery', 6);
        this.damageEnemy(target, damage, { weapon: true });
      }
    });
    return true;
  }

  /**
   * Dano vindo de fora do golpe corpo a corpo: torres, flechas, armadilhas, queimadura e auras.
   * options: { color, burn: { dps, ms }, slow: { ratio, ms }, weapon }
   */
  damageEnemy(enemy, amount, options = {}) {
    if (!enemy?.active || enemy.dead || amount <= 0) return false;
    if (this.bossIsProtected(enemy)) return false;
    const element = options.burn ? 'fire' : options.slow ? 'ice' : options.weapon ? this.camp.equipment.activeEnchant : null;
    if (element) {
      const strike = resolveStrike(enemy, amount, { element });
      if (strike.shock) {
        this.showStrike(enemy, strike);
        amount = strike.damage;
      }
    }
    const hitAmount = this.bossWeakAmount(enemy, Math.round(amount));
    const damage = Math.min(enemy.health, hitAmount);
    const killed = enemy.hit(hitAmount, null);
    this.effects.spawnDamage(enemy.x, enemy.y - 18, damage, hitAmount > amount ? '#ffd76b' : options.color);
    if (options.weapon) this.applyWeaponEffects(enemy, damage, killed);
    if (killed) {
      this.defeatEnemy(enemy);
      return true;
    }
    if (options.burn) enemy.applyBurn?.(options.burn.dps, options.burn.ms);
    if (options.slow) enemy.applySlow?.(options.slow.ratio, options.slow.ms);
    return false;
  }

  specialAttack() {
    if ((this.player.paralyzedMs ?? 0) > 0 ||
        this.choosingLevel || this.worldMap?.isOpen || this.ui.campOpen || this.buildingMenu?.isOpen || this.isUiPaused()) return;
    if (this.player.specialCooldown > 0) {
      if (this.player.specialCooldown <= 240) this.player.bufferAction?.('special');
      return;
    }
    if (this.player.stamina < COMBAT_CONFIG.specialStaminaCost) return;
    this.player.specialCooldown = 4800;
    this.player.stamina -= COMBAT_CONFIG.specialStaminaCost;
    this.player.addShoutCharge(COMBAT_CONFIG.shout.chargePerSpecial);
    this.player.showAttack();
    this.effects.spawnSpecial(this.player.x, this.player.y - 4);
    const style = this.life.style;
    const reach = COMBAT_CONFIG.specialAttackRange * (style === 'ice' ? 1.25 : 1);
    const targets = this.enemies.filter((enemy) => enemy.active &&
      Phaser.Math.Distance.Between(enemy.x, enemy.y, this.player.x, this.player.y) < reach);
    if (this.boss && !this.boss.dead &&
        Phaser.Math.Distance.Between(this.boss.x, this.boss.y, this.player.x, this.player.y) < reach &&
        !this.bossIsProtected(this.boss)) {
      targets.push(this.boss);
    }
    if (targets.length && style === 'guard') this.player.stamina = Math.min(100, this.player.stamina + 10);
    if (targets.length && style === 'blade') {
      this.aftercut = { ms:280, targets, x:this.player.x, y:this.player.y, damage:Math.round(this.player.attack * 0.55) };
    }
    const specialMultiplier = this.progression.hasPerk('brute')
      ? PERK_EFFECTS.bruteSpecialMultiplier
      : COMBAT_CONFIG.specialAttackMultiplier;
    targets.forEach((enemy) => {
      const angle = Phaser.Math.Angle.Between(this.player.x, this.player.y, enemy.x, enemy.y);
      const damage = Math.min(enemy.health, this.player.attack * specialMultiplier);
      this.effects.spawnSlash(enemy.x, enemy.y - 10, angle, 1);
      if (style === 'guard' && !enemy.isBoss && !enemy.isRegionBoss && !enemy.titanId) enemy.stun?.(1100);
      if (style === 'ice') enemy.applySlow?.(0.45, 2600);
      if (style !== 'blade') this.effects.spawnElementalBurst(enemy.x, enemy.y - 10, style === 'ice' ? 'frost' : 'steel', {strong:true,angle});
      const killed = enemy.hit(this.player.attack * specialMultiplier, angle);
      this.effects.spawnDamage(enemy.x, enemy.y - 18, damage, '#ffe28a');
      if (killed) this.defeatEnemy(enemy);
    });
    this.cameras.main.shake(
      COMBAT_CONFIG.screenShake.enemyHit.duration,
      COMBAT_CONFIG.screenShake.enemyHit.intensity * 1.5,
      true
    );
    this.ui.showMessage(targets.length ? STYLES[style][0] + '!' : 'Golpe especial — sem alvo por perto.');
  }

  /** Grito (Z): consome a Fúria cheia (100) e causa dano em área + empurrão forte. */
  shout() {
    const player = this.player;
    if (!player) return;
    if (player.shoutCooldown > 0 || (player.paralyzedMs ?? 0) > 0 || player.shoutCharge < 100 ||
        this.choosingLevel || this.worldMap?.isOpen || this.ui.campOpen ||
        this.buildingMenu?.isOpen || this.isUiPaused() || this.gameOver) {
      if (player.shoutCooldown <= 0 && player.shoutCharge < 100) {
        this.ui.showMessage(`Fúria carregando: ${Math.floor(player.shoutCharge)}% (acerte ou leve dano)`);
      }
      return;
    }
    const shout = COMBAT_CONFIG.shout;
    player.shoutCharge = 0;
    player.shoutCooldown = shout.cooldownMs;
    player.showAttack();
    this.effects.spawnShout(player.x, player.y, shout.range);
    this.lan?.rally?.();
    VfxBurst.spawnFuryRing?.(this, player.x, player.y - 4, { scale: 1.45 });
    this.cameras.main.shake(shout ? COMBAT_CONFIG.screenShake.shout.duration : 420, COMBAT_CONFIG.screenShake.shout.intensity, true);
    this.hitstop(90);
    this.audio.playSpecial?.() ?? this.audio.playHit?.();
    // Recuo leve do grito: empurra o jogador na direção oposta ao olhar (game feel).
    const facing = player.facing ?? { x: 0, y: 1 };
    player.body?.setVelocity(player.body.velocity.x - facing.x * 140, player.body.velocity.y - facing.y * 140);
    const targets = this.enemies.filter((enemy) => enemy.active &&
      Phaser.Math.Distance.Between(enemy.x, enemy.y, player.x, player.y) < shout.range);
    if (this.boss && !this.boss.dead &&
        Phaser.Math.Distance.Between(this.boss.x, this.boss.y, player.x, player.y) < shout.range &&
        !this.bossIsProtected(this.boss)) {
      targets.push(this.boss);
    }
    targets.forEach((enemy) => {
      const angle = Phaser.Math.Angle.Between(player.x, player.y, enemy.x, enemy.y);
      enemy.applyKnockback?.(angle, shout.knockback);
      const damage = Math.min(enemy.health, Math.round(player.attack * shout.damageMultiplier + shout.flatDamage));
      this.effects.spawnSlash(enemy.x, enemy.y - 10, angle, 2);
      const killed = enemy.hit(Math.round(player.attack * shout.damageMultiplier + shout.flatDamage), angle);
      this.effects.spawnDamage(enemy.x, enemy.y - 18, damage, '#e0a0ff');
      if (killed) this.defeatEnemy(enemy);
    });
    this.showEpic?.('FUS RO DAH!', targets.length ? `${targets.length} ${targets.length === 1 ? 'inimigo empurrado' : 'inimigos empurrados'}!` : 'A onda de choque varre a área.', 1800);
  }

  /** Tab: trava no inimigo mais próximo (ou cicla para o seguinte) dentro do alcance. */
  cycleLock() {
    if (this.gameOver) return;
    const candidates = [...this.enemies, ...(this.boss && !this.boss.dead ? [this.boss] : [])];
    this.lockTarget = nextLockTarget(candidates, this.lockTarget, this.player.x, this.player.y, 520);
    if (this.lockTarget) {
      this.ui.showMessage(`🎯 Alvo travado: ${this.lockTarget.name ?? 'inimigo'} (ataque mira nele automaticamente)`);
      this.audio?.playPick?.();
    }
  }

  /** Anel verde pulsante sobre o alvo travado; some se o alvo morrer/sair de cena. */
  updateLockRing() {
    if (!this.lockTarget || !this.lockTarget.active || this.lockTarget.dead) {
      this.lockTarget = null;
      this.lockRing?.setVisible(false);
      return;
    }
    this.lockRing ??= this.add.graphics().setDepth(9000);
    this.lockRing.clear();
    this.lockRing.lineStyle(2, 0x5aff8a, 0.9);
    this.lockRing.strokeCircle(this.lockTarget.x, this.lockTarget.y - 10, 26 + Math.sin(this.time.now / 160) * 3);
    this.lockRing.setVisible(true);
  }

  /** Se o golpe for no ponto fraco do Golem (círculo no peito), dobra o dano e avisa. */
  bossWeakAmount(enemy, amount) {
    if (enemy !== this.boss || !BOSS_CONFIG.weakPoint || enemy.dead) return amount;
    const wp = BOSS_CONFIG.weakPoint;
    const d = Phaser.Math.Distance.Between(this.player.x, this.player.y, enemy.x + wp.dx, enemy.y + wp.dy);
    if (d <= wp.radius) {
      this.effects.spawnDamage(enemy.x + wp.dx, enemy.y + wp.dy - 20, 'PONTO FRACO!', '#ffd76b');
      return Math.round(amount * wp.multiplier);
    }
    return amount;
  }

  /** Etiqueta "Nome • NvX" sobre cada elite visível (estilo nameplate de RPG). */
  updateEliteLabels() {
    const cam = this.cameras.main;
    const reach = this.touch?.enabled ? Math.min(190,this.viewReach()) : this.viewReach() + 80;
    const rot = cam.rotation || 0;
    const upX = Math.sin(rot) * 44;
    const upY = -Math.cos(rot) * 44;
    const seen = new Set();
    for (const enemy of this.enemies) {
      if (!enemy.active || enemy.dead || !enemy.isElite) continue;
      if (Phaser.Math.Distance.Between(enemy.x, enemy.y, cam.midPoint.x, cam.midPoint.y) > reach) continue;
      seen.add(enemy);
      let label = this.eliteLabels.get(enemy);
      if (!label) {
        label = this.add.text(enemy.x + upX, enemy.y + upY, '', {
          fontFamily: 'Press Start 2P', fontSize: '8px', color: '#ffd76b',
          stroke: '#140f14', strokeThickness: 3
        }).setOrigin(0.5).setDepth(OVERLAY_DEPTH + 4250);
        this.hudCamera?.ignore(label);
        this.eliteLabels.set(enemy, label);
      }
      label.setText(this.touch?.enabled && !enemy.isQuestBoss ? `Elite • Nv${enemy.level}` : `${enemy.name} • Nv${enemy.level}`);
      label.setPosition(enemy.x + upX, enemy.y + upY);
      label.setRotation(-rot);
      label.setVisible(true);
    }
    for (const [enemy, label] of this.eliteLabels) {
      if (!seen.has(enemy)) {
        label.destroy();
        this.eliteLabels.delete(enemy);
      }
    }
  }

  /** Observar estrelas à noite perto da fogueira: buff de XP + rumores de curiosidades no mapa. */
  stargaze() {
    const phase = this.dayNight?.getState?.().phase ?? 'day';
    if (phase !== 'night' && phase !== 'dusk') {
      this.ui.showMessage('Só dá para observar as estrelas à noite.');
      return { ok: false };
    }
    if (!this.camp.isNear(this.player.x, this.player.y)) {
      this.ui.showMessage('Fique perto da fogueira do acampamento para observar o céu.');
      return { ok: false };
    }
    this.buffs.apply('starryEyes', { durationMs: 300000 });
    const p = this.player;
    const near = [...CURIOSITIES]
      .filter((c) => !this.curiosities.tracker.discovered.has(c.id))
      .sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))
      .slice(0, 3);
    for (const c of near) this.curiosities.tracker.rumour(c.id);
    this.curiosities.syncMarkers();
    this.player.recalculateEquipment(this.camp.equipment);
    this.effects?.spawnHarvest(p.x, p.y - 30, 0x9fb8ff);
    this.showEpic?.('🔭 OBSERVANDO AS ESTRELAS', '+10% XP por 5 minutos. O céu mostrou rumores no mapa (M).', 4200);
    this.ui.showMessage('🔭 Olhos Estrelados: +10% XP por 5 min!');
    this.audio?.playLevelUp?.();
    this.save();
    return { ok: true };
  }

  /** Aplica as teclas de ação (esquiva usa uma tecla do Phaser; as outras vêm do evento keydown). */
  applyKeybinds(binds) {
    this.keybinds = binds;
    const keyCode = keyCodeFor(binds.dodge);
    if (keyCode && this.keys) {
      const old = this.keys.dodge;
      if (old?.keyCode !== keyCode) {
        this.keys.dodge = this.input.keyboard.addKey(keyCode);
        if (old && old.keyCode !== 32) this.input.keyboard.removeKey(old, false);
      }
    }
  }

  useHotkey(hotkey) {
    const type = itemForHotkey(hotkey, this.inventory.items, {
      level: this.progression.level,
      missingHealth: this.player.maxHealth - this.player.health
    });
    if (!type) {
      const missing = {
        1: 'Sem poções de vida.',
        2: 'Sem comida na mochila.',
        3: 'Sem tochas na mochila.',
        4: 'Sem poção de vigor ou armadilha.',
        5: 'Sem elixir na mochila.'
      };
      this.ui.showMessage(missing[hotkey] ?? 'Nada para usar.');
      return;
    }
    this.useItem(type);
  }

  useItem(type) {
    if (this.choosingLevel || this.worldMap?.isOpen || this.buildingMenu?.isOpen ||
        this.player.health <= 0 || this.gameOver) return;
    // Poções de vida têm um pequeno intervalo entre um gole e outro.
    const isHealthPotion = HOTKEY_ITEMS[1].includes(type);
    if (isHealthPotion && this.time.now - (this.lastPotionAt ?? -Infinity) < POTION_COOLDOWN_MS) return;
    const result = useConsumable(type, this.inventory, this.player);
    const label = RESOURCE_TYPES[type]?.label ?? type;
    if (result.ok && isHealthPotion) this.lastPotionAt = this.time.now;
    if (!result.ok) {
      if (result.reason === 'level') this.ui.showMessage(`${label} requer nível ${result.level}.`);
      if (result.reason === 'full-health') this.ui.showMessage('A vida já está cheia.');
      if (result.reason === 'full-stamina') this.ui.showMessage('O vigor já está cheio.');
      return;
    }
    if (result.healed) {
      this.effects.spawnHeal(this.player.x, this.player.y - 8);
      VfxBurst.spawnHealBurst?.(this, this.player.x, this.player.y);
      this.audio.playPotionDrink?.();
      this.ui.showMessage(`${label} • +${result.healed} de vida`);
    } else if (result.stamina) {
      this.ui.showMessage(`${label} • vigor restaurado`);
    } else if (result.trap) {
      this.placeTrap(this.player.x, this.player.y + 6);
      this.ui.showMessage('Armadilha armada no chão.');
    } else if (result.buff) {
      this.buffs.apply(result.buff);
      this.player.recalculateEquipment(this.camp.equipment);
      this.ui.showMessage(`${label} • +20% ATQ e DEF por 5 min`);
    } else {
      this.ui.showMessage(`Tocha acesa • luz ampliada por ${Math.round(result.durationMs / 1000)}s`);
    }
    this.audio.playCollect();
    this.save();
  }

  placeTrap(x, y) {
    if (!this.textures.exists('trap-placed')) {
      const texture = this.textures.createCanvas('trap-placed', 14, 8);
      const context = texture.getContext();
      context.fillStyle = '#4b4f53';
      context.fillRect(0, 4, 14, 4);
      context.fillStyle = '#c9ced1';
      for (let tooth = 1; tooth < 14; tooth += 3) context.fillRect(tooth, 0, 1, 4);
      texture.setFilter(Phaser.Textures.FilterMode.NEAREST);
      texture.refresh();
    }
    const sprite = this.add.image(x, y, 'trap-placed').setDepth(y - 4);
    this.hudCamera?.ignore(sprite);
    this.traps.push({ x, y, sprite });
  }

  updateTraps() {
    const trapConfig = CONSUMABLES.trap;
    for (const trap of [...this.traps]) {
      const victim = this.enemies.find((enemy) => enemy.active && !enemy.dead &&
        Phaser.Math.Distance.Between(enemy.x, enemy.y, trap.x, trap.y) < 18);
      if (!victim) continue;
      this.traps.splice(this.traps.indexOf(trap), 1);
      trap.sprite.destroy();
      victim.stun?.(trapConfig.rootMs);
      this.effects.spawnHit(trap.x, trap.y - 4, 0xc9ced1, 10);
      this.damageEnemy(victim, trapConfig.damage, { color: '#e6e6e6' });
    }
  }

  collectCoins(amount) {
    this.economy.addCoins(amount);
    this.achievements?.note('coins', amount);
    this.ui.showMessage(`+${amount} moedas`);
    this.audio.playCoin();
    this.save();
  }

  /** Nível máximo: aura dourada pulsando no pé do personagem. */
  updateLegendAura() {
    if (!this.progression.hasLegendAura) {
      this.legendAura?.setVisible(false);
      return;
    }
    if (!this.legendAura) {
      this.legendAura = this.add.ellipse(0, 0, 44, 16, 0xffd56b, 0.35).setStrokeStyle(2, 0xfff1a8, 0.8);
    }
    const pulse = 0.25 + 0.15 * Math.sin(this.time.now / 260);
    this.legendAura.setVisible(true).setPosition(this.player.x, this.player.y + 14)
      .setFillStyle(0xffd56b, pulse).setDepth(this.player.depth - 1);
  }

  collectExperience(amount) {
    this.grantExperience(amount, true);
    this.audio.playCollect();
  }

  /** Aviso do evento "XP em dobro" (1 vez no dia do evento). */
  announceXpEvent() {
    const day = this.timeState?.dayCount ?? 1;
    if (!this.xpBoost?.shouldAnnounce(day)) return;
    this.showEpic?.('XP EM DOBRO', 'Hoje é dia de evento: todo o XP vale o dobro até o fim do dia.', 4200);
  }

  /** Bônus de novato (Fogueira): 10 minutos de XP em dobro, 1 vez por dia nos 7 primeiros dias. */
  claimXpBonus() {
    const result = this.xpBoost.claim(this.timeState.dayCount);
    if (result.ok) {
      this.effects.spawnHeal(this.player.x, this.player.y - 8);
      this.audio.playCollect();
      this.save();
    }
    this.ui.showMessage(result.message);
    return result;
  }

  /** Refazer talentos e atributos na Fogueira: nível x 50 moedas (mín. 100). */
  respecTalents() {
    const cost = this.progression.respecCost;
    if (this.progression.spentChoices === 0) {
      const message = 'Você ainda não escolheu talentos nem atributos.';
      this.ui.showMessage(message);
      return { ok: false, message };
    }
    if (!this.economy.spendCoins(cost)) {
      const message = `Refazer custa ${cost} moedas.`;
      this.ui.showMessage(message);
      return { ok: false, message };
    }
    this.progression.respec();
    const previousMax = this.player.maxHealth;
    this.player.recalculateEquipment(this.camp.equipment);
    this.player.health = Math.min(this.player.health, this.player.maxHealth);
    this.effects.spawnHeal(this.player.x, this.player.y - 8);
    this.audio.playCollect();
    this.worldMap.close();
    this.showLevelUpChoice();
    this.save();
    const message = 'Escolhas refeitas: distribua seus pontos e talentos de novo.';
    this.ui.showMessage(message);
    return { ok: true, message, previousMax };
  }

  /** Renascer no nível 150 (Fogueira): nível 1, equipamento guardado, +5% de dano, vida e XP. */
  rebirthHero() {
    const result = this.progression.rebirth();
    if (!result.ok) {
      const message = 'Só é possível renascer no nível 150 (até 10 vezes).';
      this.ui.showMessage(message);
      return { ok: false, message };
    }
    this.player.recalculateEquipment(this.camp.equipment);
    this.player.health = this.player.maxHealth;
    this.effects.spawnHeal(this.player.x, this.player.y - 8);
    this.audio.playCollect();
    this.levelUpOverlay.hide();
    this.save();
    const message = `Você renasceu! Renascimentos: ${result.rebirths} (+${result.rebirths * 5}% de dano, vida e XP).`;
    this.ui.showMessage(message);
    this.achievements?.checkAchievements(); // conquistas de renascimento
    return { ok: true, message };
  }

  /** Arena de chefes: começa ou desiste. */
  arenaAction(kind, arg) {
    if (kind === 'start') return this.arena.start();
    if (kind === 'summon') {
      const result = this.arena.summonBoss(arg);
      if (!result.ok) this.ui?.showMessage(result.message);
      return result.ok;
    }
    this.arena.end('Você deixou a arena.');
    return true;
  }

  /** Personagem: 'male' (cavaleiro) ou 'female' (heroína). */
  setHeroGender(gender) {
    this.heroGender = normalizeGender(gender);
    this.player.setGender(this.heroGender);
    this.save();
    window.dispatchEvent(new CustomEvent('lendas:gear'));
    this.ui?.showMessage(`Personagem: ${HERO_LABELS[this.heroGender]}.`);
    return this.heroGender;
  }

  invasionStatus() {
    return this.invasion?.statusText ?? '';
  }

  /** XP de skill por uso; avisa quando sobe de nível. */
  /** Tecla R: coleta todos os recursos coletáveis perto de uma vez (máx. 8, sem picareta). */
  collectAllNearby() {
    if (this.mining || this.overlayBlocked() || this.campaign?.ui?.isOpen) return;
    if (this.campaign?.interact()) return;
    if (this.regionWorld?.interact()) return;
    const list = this.world.nearbyResources(this.player.x, this.player.y, 110)
      .filter((resource) => !resource.definition?.requiresPickaxe);
    if (!list.length) return;
    let got = 0;
    const gained = {};
    for (const resource of list.slice(0, 8)) {
      const amount = resource.amount ?? Phaser.Math.Between(2, 4);
      if (!this.inventory.add(resource.type, amount)) break;
      gained[resource.type] = (gained[resource.type] ?? 0) + amount;
      this.effects.spawnHarvest(resource.x, resource.y - 8, RESOURCE_TYPES[resource.type]?.accent ?? 0x9ed36e);
      if (resource.type === 'wood') VfxBurst.spawnWoodChop?.(this, resource.x, resource.y - 8);
      this.campaign?.onGathered?.({ [resource.type]: amount });
      this.emitSideQuest({ type: 'gather', target: resource.type, amount });
      this.world.harvest(resource);
      got += 1;
    }
    if (got) {
      if (gained.wood && !gained.herbs) this.audio.playWoodChop?.();
      else if (gained.herbs) this.audio.playHerb?.();
      this.audio.playCollect();
      const parts = Object.entries(gained).map(([type, amount]) => `${amount} ${RESOURCE_TYPES[type]?.label.toLowerCase() ?? type}`);
      this.ui.showMessage(`🧺 Loot rápido: ${parts.join(', ')}!`);
      this.save();
    }
  }

  /** Modo foto: esconde a câmera de HUD (Phaser) e os painéis DOM, dejando só o mundo. */
  togglePhotoMode() {
    this.photoMode = !this.photoMode;
    this.hudCamera?.setVisible(!this.photoMode);
    for (const el of document.querySelectorAll('#game > *')) {
      if (el.tagName === 'CANVAS') continue;
      if (this.photoMode) {
        if (el.dataset.prevDisplay === undefined) el.dataset.prevDisplay = el.style.display;
        el.style.display = 'none';
      } else if (el.dataset.prevDisplay !== undefined) {
        el.style.display = el.dataset.prevDisplay;
        delete el.dataset.prevDisplay;
      }
    }
    // No modo foto mostramos só as coordenadas (canto inferior direito) — útil para registrar lugares.
    this.photoCoords = document.getElementById('photo-coords');
    if (this.photoCoords) this.photoCoords.hidden = !this.photoMode;
    if (this.photoMode) {
      this.ui.showMessage('📷 Modo foto — aperte P para voltar, O para trocar filtro');
      this.applyPhotoFilter();
    } else {
      this.applyPhotoFilterOff();
    }
  }

  applyPhotoFilterOff() {
    const canvas = this.game.canvas;
    if (canvas) canvas.style.filter = '';
    const game = document.getElementById('game');
    if (game) { game.style.border = ''; game.style.boxShadow = ''; }
  }

  /** Seta na borda da tela → direção do waypoint quando ele está fora da visão (muda de lado ao passar por ele). */
  updateWaypointArrow() {
    const arrow = this.waypointArrow;
    const waypoint = this.waypoint;
    if (!arrow || !waypoint || this.photoMode) {
      arrow?.setVisible(false);
      return;
    }
    const margin = 46;
    const cam = this.cameras.main;
    const screenPt = this.cameraRig
      ? this.cameraRig.worldToScreen(waypoint.x, waypoint.y)
      : {
          x: (waypoint.x - cam.worldView.x) * (cam.zoom || 1),
          y: (waypoint.y - cam.worldView.y) * (cam.zoom || 1)
        };
    const inside = screenPt.x > margin && screenPt.x < this.scale.width - margin
      && screenPt.y > margin && screenPt.y < this.scale.height - margin;
    if (inside) {
      arrow.setVisible(false);
      return;
    }
    const cx = this.scale.width / 2;
    const cy = this.scale.height / 2;
    const angle = Math.atan2(waypoint.y - this.player.y, waypoint.x - this.player.x) + (cam.rotation || 0);
    // Ponto na borda do retângulo da tela na direção do waypoint (interseção raio × borda).
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    const scaleX = dx !== 0 ? (cx - margin) / Math.abs(dx) : Infinity;
    const scaleY = dy !== 0 ? (cy - margin) / Math.abs(dy) : Infinity;
    const t = Math.min(scaleX, scaleY);
    const px = cx + dx * t;
    const py = cy + dy * t;
    // Triângulo rotacionado (vértices calculados em JS, sem depender de rotate do Graphics).
    const tip = { x: px + dx * 14, y: py + dy * 14 };
    const back = { x: px - dx * 8, y: py - dy * 8 };
    const perp = { x: -dy * 9, y: dx * 9 };
    arrow.setVisible(true);
    arrow.clear();
    arrow.fillStyle(0x5aff8a, 0.92);
    arrow.lineStyle(2, 0x0c2a14, 0.9);
    arrow.beginPath();
    arrow.moveTo(tip.x, tip.y);
    arrow.lineTo(back.x + perp.x, back.y + perp.y);
    arrow.lineTo(back.x - perp.x, back.y - perp.y);
    arrow.closePath();
    arrow.fillPath();
    arrow.strokePath();
  }

  /** Painel de ajuda (tecla ?): lista todas as teclas fixas e as configuráveis. */
  toggleHelp(force) {
    this.helpOpen = force ?? !this.helpOpen;
    if (!this.helpRoot) return;
    if (this.helpOpen && this.helpKeys && !this.helpKeys.childElementCount) {
      const kb = this.keybinds ?? loadKeybinds();
      const rows = [
        ['WASD / setas', 'Mover'],
        [', / . ou [ / ]', 'Girar câmera (±45° · arraste com botão direito)'],
        ['0', 'Resetar câmera para o Norte (0°)'],
        [`${keyLabel(kb.attack)}`, 'Atacar'],
        [`${keyLabel(kb.special)}`, 'Golpe especial'],
        [`${keyLabel(kb.dodge)}`, 'Esquiva'],
        [`${keyLabel(kb.interact)}`, 'Interagir (E)'],
        [`${keyLabel(kb.potion)} … 5`, 'Poção / comer / tocha / vigor / elixir'],
        ['B ou I', 'Mochila (filtros: todos/usáveis/materiais)'],
        ['V', 'Equipamento'],
        ['L', 'Diário (missões, descobertas, skills)'],
        ['M', 'Mapa do mundo (clique: região · Shift+clique: waypoint · perto de POI: viajar)'],
        ['T', 'Conquistas'],
        ['C', 'Acampamento'],
        ['K', 'Ajustes'],
        ['F', 'Descansar (no acampamento)'],
        ['N', 'Dormir até de manhã (fogueira do acampamento ou cama de vilarejo)'],
        ['G', 'Montar/desmontar'],
        ['H', 'Convocar o cavalo e montar'],
        ['Z', 'GRITO FUS RO DAH! (barra de Fúria cheia)'],
        ['Tab', 'Travar alvo (lock-on; ataque mira nele)'],
        ['6 … 9', 'Poderes equipados no Diário → Poderes'],
        ['−', 'Escolher classe ou ativar o poder dela. Troque em Diário → Classes.'],
        ['X', 'Mascote: toque = agrupar · segurar = esperar aqui'],
        ['E (perto)', 'Farol apagado, pescaria no píer, incidente "!" no acampamento'],
        ['R', 'Loot rápido (pega tudo perto)'],
        ['Y', 'Voltar ao acampamento (60 s de cooldown)'],
        ['P', 'Modo foto (esconde a HUD)'],
        ['O', 'No modo foto: trocar filtro (normal/P&B/sépia/vinheta/moldura)'],
        ['U', 'Marcar local no mapa (LAN: outros jogadores veem)'],
        ['?', 'Esta ajuda']
      ];
      this.helpKeys.innerHTML = rows.map(([key, label]) => `<div><span>${label}</span><b>${key}</b></div>`).join('');
    }
    this.helpRoot.hidden = !this.helpOpen;
  }

  /** Tecla Y: volta ao acampamento de graça (60 s de cooldown; bloqueado em caverna/luta/ataque). */
  recallCamp() {
    if (this.overlayBlocked()) return;
    if (this.regionWorld?.underground) {
      this.ui.showMessage('Dentro de caverna não dá para voltar — ache a escada de saída.');
      return;
    }
    const now = this.time.now;
    const remaining = 60000 - (now - this.lastRecallAt);
    if (remaining > 0) {
      this.ui.showMessage(`O recall recarrega em ${Math.ceil(remaining / 1000)} s.`);
      return;
    }
    const inCombat = (this.enemies ?? []).some((enemy) => enemy.active
      && Phaser.Math.Distance.Between(enemy.x, enemy.y, this.player.x, this.player.y) < 420);
    if (inCombat) {
      this.ui.showMessage('Não dá para voltar ao acampamento no meio da luta!');
      return;
    }
    if (this.raid?.active || this.raid?.warning) {
      this.ui.showMessage('O acampamento está sob ataque agora!');
      return;
    }
    this.lastRecallAt = now;
    VfxBurst.spawnPortalSwirl?.(this, this.player.x, this.player.y);
    this.audio.playPortalWarp?.();
    this.regionWorld?.fastTravelTo({ type: 'camp', name: 'Acampamento', cost: 0 });
    VfxBurst.spawnPortalSwirl?.(this, this.player.x, this.player.y);
  }

  /** Evento aleatório do overworld: moedas, XP, cura, vento a favor ou um presságio. */
  randomEvent() {
    const roll = Math.random();
    if (roll < 0.000000008 && this.timeState?.phase === 'day' && this.regionWorld?.currentRegion?.() === 'brejo' && this.weather === 'rain') {
      const hp = Phaser.Math.Between(8, 15);
      this.player.heal(hp);
      this.effects.spawnDamage(this.player.x, this.player.y - 30, `+${hp} ❤`, '#7af0a0');
      this.ui.showMessage(`🌧️ Evento: chuva morna do brejo cura +${hp} vida!`);
    } else if (roll < 0.00000001 && this.timeState?.phase === 'day' && this.regionWorld?.currentRegion?.() === 'neve' && this.weather === 'clear') {
      const xp = Phaser.Math.Between(8, 14);
      this.grantExperience(xp);
      this.effects.spawnDamage(this.player.x, this.player.y - 30, '🐺', '#e8ecf4');
      this.ui.showMessage(`🐺 Evento: lobo das neves no sol da neve! +${xp} XP`);
    } else if (roll < 0.000000015 && this.timeState?.phase === 'night' && this.regionWorld?.currentRegion?.() === 'vale' && this.weather === 'clear') {
      const xp = Phaser.Math.Between(8, 14);
      this.grantExperience(xp);
      this.effects.spawnDamage(this.player.x, this.player.y - 30, '🌠', '#b8ccff');
      this.ui.showMessage(`🌠 Evento: estrela cadente no vale noturno! +${xp} XP`);
    } else if (roll < 0.00000002 && this.timeState?.phase === 'night' && this.regionWorld?.currentRegion?.() === 'antiga' && this.weather === 'clear') {
      const xp = Phaser.Math.Between(14, 22);
      this.grantExperience(xp);
      this.effects.spawnDamage(this.player.x, this.player.y - 30, '👻', '#c8e8f8');
      this.ui.showMessage(`👻 Evento: eco de herói antigo nas terras antigas! +${xp} XP`);
    } else if (roll < 0.00000003 && this.timeState?.phase === 'day' && this.regionWorld?.currentRegion?.() === 'selva' && this.weather === 'clear') {
      const xp = Phaser.Math.Between(10, 18);
      this.grantExperience(xp);
      this.effects.spawnDamage(this.player.x, this.player.y - 30, '🌺', '#f8a8d0');
      this.ui.showMessage(`🌺 Evento: flor exótica rara na selva! +${xp} XP`);
    } else if (roll < 0.00000004 && this.timeState?.phase === 'night' && this.regionWorld?.currentRegion?.() === 'praia' && this.weather === 'clear') {
      const coins = Phaser.Math.Between(8, 14);
      this.economy.addCoins(coins);
      this.audio.playCoin();
      this.effects.spawnDamage(this.player.x, this.player.y - 30, '🌟', '#f8e8a0');
      this.ui.showMessage(`🌟 Evento: estrela-do-mar luminosa na praia noturna! +${coins} moedas`);
    } else if (roll < 0.00000006 && this.timeState?.phase === 'night' && this.regionWorld?.currentRegion?.() === 'gelo' && this.weather === 'snow') {
      const xp = Phaser.Math.Between(12, 20);
      this.grantExperience(xp);
      this.effects.spawnDamage(this.player.x, this.player.y - 30, '❄️', '#c8e8ff');
      this.ui.showMessage(`❄️ Evento: nevasca mágica no gelo! +${xp} XP`);
    } else if (roll < 0.00000008 && this.timeState?.phase === 'day' && this.regionWorld?.currentRegion?.() === 'floresta' && this.weather === 'rain') {
      const xp = Phaser.Math.Between(8, 14);
      this.grantExperience(xp);
      this.effects.spawnDamage(this.player.x, this.player.y - 30, '🍄', '#e8a8c8');
      this.ui.showMessage(`🍄 Evento: cogumelo raro na chuva da floresta! +${xp} XP`);
    } else if (roll < 0.0000001 && this.timeState?.phase === 'night' && this.regionWorld?.currentRegion?.() === 'brejo' && this.weather === 'clear') {
      const xp = Phaser.Math.Between(10, 18);
      this.grantExperience(xp);
      this.effects.spawnDamage(this.player.x, this.player.y - 30, '🪷', '#f8c8e8');
      this.ui.showMessage(`🪷 Evento: flor de lótus noturna no brejo! +${xp} XP`);
    } else if (roll < 0.00000015 && this.timeState?.phase === 'night' && this.regionWorld?.currentRegion?.() === 'floresta' && this.weather === 'clear') {
      const xp = Phaser.Math.Between(10, 16);
      this.grantExperience(xp);
      this.effects.spawnDamage(this.player.x, this.player.y - 30, '🦉', '#c8d8f0');
      this.ui.showMessage(`🦉 Evento: coruja sábia na floresta noturna! +${xp} XP`);
    } else if (roll < 0.0000002 && this.timeState?.phase === 'day' && this.regionWorld?.currentRegion?.() === 'areia' && this.weather === 'clear') {
      const xp = Phaser.Math.Between(8, 14);
      this.grantExperience(xp);
      this.effects.spawnDamage(this.player.x, this.player.y - 30, '🦂', '#e8c878');
      this.ui.showMessage(`🦂 Evento: escorpião dourado no deserto! +${xp} XP`);
    } else if (roll < 0.0000003 && this.timeState?.phase === 'night' && this.regionWorld?.currentRegion?.() === 'selva' && this.weather === 'clear') {
      const xp = Phaser.Math.Between(12, 20);
      this.grantExperience(xp);
      this.effects.spawnDamage(this.player.x, this.player.y - 30, '🕸️', '#c8b8e8');
      this.ui.showMessage(`🕸️ Evento: teia de aranha brilhante na selva noturna! +${xp} XP`);
    } else if (roll < 0.0000004 && this.timeState?.phase === 'day' && this.regionWorld?.currentRegion?.() === 'praia') {
      const coins = Phaser.Math.Between(6, 12);
      this.economy.addCoins(coins);
      this.audio.playCoin();
      this.effects.spawnDamage(this.player.x, this.player.y - 30, '🐚', '#f8d8e8');
      this.ui.showMessage(`🐚 Evento: concha cintilante na areia! +${coins} moedas`);
    } else if (roll < 0.0000005 && this.timeState?.phase === 'day' && this.regionWorld?.currentRegion?.() === 'vale') {
      const xp = Phaser.Math.Between(6, 12);
      this.grantExperience(xp);
      this.effects.spawnDamage(this.player.x, this.player.y - 30, '🍃', '#a8e080');
      this.ui.showMessage(`🍃 Evento: brisa fresca do vale! +${xp} XP`);
    } else if (roll < 0.0000006 && this.timeState?.phase === 'night' && this.regionWorld?.currentRegion?.() === 'neve' && this.weather === 'clear') {
      const xp = Phaser.Math.Between(10, 16);
      this.grantExperience(xp);
      this.effects.spawnDamage(this.player.x, this.player.y - 30, '🌌', '#b8ccff');
      this.ui.showMessage(`🌌 Evento: aurora boreal sobre a neve! +${xp} XP`);
    } else if (roll < 0.0000008 && this.timeState?.phase === 'day' && this.regionWorld?.currentRegion?.() === 'esmeralda' && this.weather === 'clear') {
      const xp = Phaser.Math.Between(10, 16);
      this.grantExperience(xp);
      this.effects.spawnDamage(this.player.x, this.player.y - 30, '💚', '#7af0b0');
      this.ui.showMessage(`💚 Evento: fonte de vida da ilha Esmeralda! +${xp} XP`);
    } else if (roll < 0.000001 && this.timeState?.phase === 'night' && this.regionWorld?.currentRegion?.() === 'cinzas') {
      const xp = Phaser.Math.Between(12, 20);
      this.grantExperience(xp);
      this.effects.spawnDamage(this.player.x, this.player.y - 30, '💀', '#d8d0c8');
      this.ui.showMessage(`💀 Evento: caveira sussurrante nas cinzas à noite! +${xp} XP`);
    } else if (roll < 0.0000015 && this.timeState?.phase === 'day' && this.regionWorld?.currentRegion?.() === 'antiga' && this.weather === 'clear') {
      const coins = Phaser.Math.Between(6, 12);
      this.economy.addCoins(coins);
      this.audio.playCoin();
      this.effects.spawnDamage(this.player.x, this.player.y - 30, '🏺', '#e8c890');
      this.ui.showMessage(`🏺 Evento: ânfora antiga encontrada entre ruínas! +${coins} moedas`);
    } else if (roll < 0.000002 && this.timeState?.phase === 'night' && this.regionWorld?.currentRegion?.() === 'brasa' && this.weather === 'ash') {
      const xp = Phaser.Math.Between(15, 25);
      this.grantExperience(xp);
      this.effects.spawnDamage(this.player.x, this.player.y - 30, '🔥', '#ff8040');
      this.ui.showMessage(`🔥 Evento: brasa viva na cinza da ilha de Brasa! +${xp} XP`);
    } else if (roll < 0.000003 && this.timeState?.phase === 'day' && this.regionWorld?.currentRegion?.() === 'brejo' && this.weather === 'rain') {
      const xp = Phaser.Math.Between(8, 14);
      this.grantExperience(xp);
      this.effects.spawnDamage(this.player.x, this.player.y - 30, '🐸', '#7ac86a');
      this.ui.showMessage(`🐸 Evento: sapo da chuva canta no brejo! +${xp} XP`);
    } else if (roll < 0.000004 && this.timeState?.phase === 'night' && this.regionWorld?.currentRegion?.() === 'gelo' && this.weather === 'snow') {
      const xp = Phaser.Math.Between(12, 20);
      this.grantExperience(xp);
      this.effects.spawnDamage(this.player.x, this.player.y - 30, '❄️', '#cfe8ff');
      this.ui.showMessage(`❄️ Evento: nevasca mágica no gelo! +${xp} XP`);
    } else if (roll < 0.000005 && this.timeState?.phase === 'day' && this.regionWorld?.currentRegion?.() === 'areia' && this.weather === 'clear') {
      const xp = Phaser.Math.Between(8, 14);
      this.grantExperience(xp);
      this.effects.spawnDamage(this.player.x, this.player.y - 30, '🌵', '#9ae070');
      this.ui.showMessage(`🌵 Evento: cacto em flor no calor do deserto! +${xp} XP`);
    } else if (roll < 0.000006 && this.timeState?.phase === 'night' && this.regionWorld?.currentRegion?.() === 'floresta' && this.weather === 'clear') {
      const xp = Phaser.Math.Between(10, 16);
      this.grantExperience(xp);
      this.effects.spawnDamage(this.player.x, this.player.y - 30, '🍄', '#c8a0e0');
      this.ui.showMessage(`🍄 Evento: cogumelo lunar brilhando na floresta! +${xp} XP`);
    } else if (roll < 0.000008 && this.timeState?.phase === 'day' && this.regionWorld?.currentRegion?.() === 'selva') {
      const xp = Phaser.Math.Between(8, 14);
      this.grantExperience(xp);
      this.effects.spawnDamage(this.player.x, this.player.y - 30, '🦋', '#f0b060');
      this.ui.showMessage(`🦋 Evento: borboleta dourada na selva de dia! +${xp} XP`);
    } else if (roll < 0.00001 && this.timeState?.phase === 'night' && this.regionWorld?.currentRegion?.() === 'antiga') {
      const xp = Phaser.Math.Between(15, 25);
      this.grantExperience(xp);
      this.effects.spawnDamage(this.player.x, this.player.y - 30, '👻', '#b8c8e8');
      this.ui.showMessage(`👻 Evento: eco de um herói antigo nas terras antigas! +${xp} XP`);
    } else if (roll < 0.000015 && this.timeState?.phase === 'day' && this.regionWorld?.currentRegion?.() === 'floresta' && this.weather === 'rain') {
      const xp = Phaser.Math.Between(10, 16);
      this.grantExperience(xp);
      this.effects.spawnDamage(this.player.x, this.player.y - 30, '🍄', '#e07a9a');
      this.ui.showMessage(`🍄 Evento: cogumelo raro brotou na chuva da floresta! +${xp} XP`);
    } else if (roll < 0.00002 && this.timeState?.phase === 'night' && this.regionWorld?.currentRegion?.() === 'praia') {
      const xp = Phaser.Math.Between(10, 16);
      this.grantExperience(xp);
      this.effects.spawnDamage(this.player.x, this.player.y - 30, '🐚', '#f0c8d8');
      this.ui.showMessage(`🐚 Evento: concha rara brilhando na praia à noite! +${xp} XP`);
    } else if (roll < 0.00003 && this.timeState?.phase === 'day' && this.regionWorld?.currentRegion?.() === 'neve') {
      const xp = Phaser.Math.Between(10, 16);
      this.grantExperience(xp);
      this.effects.spawnDamage(this.player.x, this.player.y - 30, '🐺', '#c8d8e8');
      this.ui.showMessage(`🐺 Evento: lobo das neves uiva perto! +${xp} XP`);
    } else if (roll < 0.00004 && this.timeState?.phase === 'night' && this.regionWorld?.currentRegion?.() === 'selva') {
      const xp = Phaser.Math.Between(12, 20);
      this.grantExperience(xp);
      this.effects.spawnDamage(this.player.x, this.player.y - 30, '🐸', '#8ad86a');
      this.ui.showMessage(`🐸 Evento: sapo dourado na selva noturna! +${xp} XP`);
    } else if (roll < 0.00006 && this.timeState?.phase === 'day' && this.regionWorld?.currentRegion?.() === 'brejo' && this.weather === 'clear') {
      const xp = Phaser.Math.Between(8, 14);
      this.grantExperience(xp);
      this.effects.spawnDamage(this.player.x, this.player.y - 30, '🐝', '#f4d040');
      this.ui.showMessage(`🐝 Evento: abelha dourada no brejo ensolarado! +${xp} XP`);
    } else if (roll < 0.00008 && this.timeState?.phase === 'night' && this.regionWorld?.currentRegion?.() === 'vale' && this.weather === 'clear') {
      const coins = Phaser.Math.Between(8, 14);
      this.economy.addCoins(coins);
      this.audio.playCoin();
      this.effects.spawnDamage(this.player.x, this.player.y - 30, '🌠', '#fff8c8');
      this.ui.showMessage(`🌠 Evento: estrela cadente sobre o vale! +${coins} moedas`);
    } else if (roll < 0.0001 && this.timeState?.phase === 'day' && this.regionWorld?.currentRegion?.() === 'esmeralda') {
      const xp = Phaser.Math.Between(10, 18);
      this.grantExperience(xp);
      this.effects.spawnDamage(this.player.x, this.player.y - 30, '🌿', '#6af0a0');
      this.ui.showMessage(`🌿 Evento: orquídea rara floresceu na ilha Esmeralda! +${xp} XP`);
    } else if (roll < 0.00015 && this.timeState?.phase === 'night' && this.regionWorld?.currentRegion?.() === 'vale') {
      const xp = Phaser.Math.Between(8, 14);
      this.grantExperience(xp);
      this.effects.spawnDamage(this.player.x, this.player.y - 30, '🦉', '#c8b8f0');
      this.ui.showMessage(`🦉 Evento: coruja do vale à noite! +${xp} XP`);
    } else if (roll < 0.0002 && this.timeState?.phase === 'day' && this.regionWorld?.currentRegion?.() === 'praia') {
      const coins = Phaser.Math.Between(4, 8);
      this.economy.addCoins(coins);
      this.audio.playCoin();
      this.effects.spawnDamage(this.player.x, this.player.y - 30, '🦀', '#f08050');
      this.ui.showMessage(`🦀 Evento: caranguejo dourado saiu da toca na praia! +${coins} moedas`);
    } else if (roll < 0.0003 && this.timeState?.phase === 'day' && this.regionWorld?.currentRegion?.() === 'antiga' && this.weather === 'clear') {
      const xp = Phaser.Math.Between(10, 18);
      this.grantExperience(xp);
      this.effects.spawnDamage(this.player.x, this.player.y - 30, '🏛️', '#e8d8a0');
      this.ui.showMessage(`🏛️ Evento: ruínas banhadas de sol nas terras antigas! +${xp} XP`);
    } else if (roll < 0.0004 && this.timeState?.phase === 'night' && this.regionWorld?.currentRegion?.() === 'brasa') {
      const xp = Phaser.Math.Between(15, 25);
      this.grantExperience(xp);
      this.effects.spawnDamage(this.player.x, this.player.y - 30, '🌋', '#ff7040');
      this.ui.showMessage(`🌋 Evento: erupção distante na ilha de Brasa! +${xp} XP`);
    } else if (roll < 0.0005 && this.timeState?.phase === 'day' && this.regionWorld?.currentRegion?.() === 'brejo') {
      const coins = Phaser.Math.Between(5, 10);
      this.economy.addCoins(coins);
      this.audio.playCoin();
      this.effects.spawnDamage(this.player.x, this.player.y - 30, '🪷', '#f0a0c8');
      this.ui.showMessage(`🪷 Evento: lírio d'água dourado no brejo! +${coins} moedas`);
    } else if (roll < 0.0006 && this.timeState?.phase === 'night' && this.regionWorld?.currentRegion?.() === 'areia') {
      const xp = Phaser.Math.Between(8, 14);
      this.grantExperience(xp);
      this.effects.spawnDamage(this.player.x, this.player.y - 30, '🌵', '#8ad86a');
      this.ui.showMessage(`🌵 Evento: cacto florido no deserto à noite! +${xp} XP`);
    } else if (roll < 0.0008 && this.timeState?.phase === 'day' && this.regionWorld?.currentRegion?.() === 'gelo') {
      const xp = Phaser.Math.Between(6, 12);
      this.grantExperience(xp);
      this.effects.spawnDamage(this.player.x, this.player.y - 30, '🧊', '#a8d8f8');
      this.ui.showMessage(`🧊 Evento: bloco de gelo brilhante no gelo! +${xp} XP`);
    } else if (roll < 0.001 && this.timeState?.phase === 'night' && this.regionWorld?.currentRegion?.() === 'esmeralda') {
      const xp = Phaser.Math.Between(15, 25);
      this.grantExperience(xp);
      this.effects.spawnDamage(this.player.x, this.player.y - 30, '💎', '#6af0c8');
      this.ui.showMessage(`💎 Evento: cristal da ilha esmeralda pulsa à noite! +${xp} XP`);
    } else if (roll < 0.0012 && this.timeState?.phase === 'night' && this.regionWorld?.currentRegion?.() === 'cinzas') {
      const xp = Phaser.Math.Between(12, 20);
      this.grantExperience(xp);
      this.effects.spawnDamage(this.player.x, this.player.y - 30, '👺', '#ff6a50');
      this.ui.showMessage(`👺 Evento: espírito das cinzas à noite! +${xp} XP`);
    } else if (roll < 0.0015 && this.timeState?.phase === 'day' && this.regionWorld?.currentRegion?.() === 'praia') {
      const coins = Phaser.Math.Between(4, 9);
      this.economy.addCoins(coins);
      this.audio.playCoin();
      this.effects.spawnDamage(this.player.x, this.player.y - 30, '🐚', '#f0c8a0');
      this.ui.showMessage(`🐚 Evento: uma concha brilhante na areia! +${coins} moedas`);
    } else if (roll < 0.002 && this.timeState?.phase === 'night' && this.weather === 'rain') {
      const heal = Math.max(1, Math.round(this.player.maxHealth * 0.06));
      this.player.health = Math.min(this.player.maxHealth, this.player.health + heal);
      this.effects.spawnDamage(this.player.x, this.player.y - 30, '🌙', '#b0c8f0');
      this.ui.showMessage(`🌙 Evento: chuva morna à noite Cura leve! +${heal} vida`);
    } else if (roll < 0.0025 && this.timeState?.phase === 'day' && this.regionWorld?.currentRegion?.() === 'vale') {
      const xp = Phaser.Math.Between(6, 12);
      this.grantExperience(xp);
      this.effects.spawnDamage(this.player.x, this.player.y - 30, '🍃', '#a8e88a');
      this.ui.showMessage(`🍃 Evento: vento forte带来 folhas no vale! +${xp} XP`);
    } else if (roll < 0.003 && this.timeState?.phase === 'day' && this.regionWorld?.currentRegion?.() === 'cinzas') {
      const xp = Phaser.Math.Between(10, 18);
      this.grantExperience(xp);
      this.effects.spawnDamage(this.player.x, this.player.y - 30, '🔥', '#ff9040');
      this.ui.showMessage(`🔥 Evento: brasa viva salta das cinzas! +${xp} XP`);
    } else if (roll < 0.004 && this.timeState?.phase === 'night' && this.regionWorld?.currentRegion?.() === 'selva') {
      const coins = Phaser.Math.Between(6, 12);
      this.economy.addCoins(coins);
      this.audio.playCoin();
      this.effects.spawnDamage(this.player.x, this.player.y - 30, '🦋', '#c0a0f0');
      this.ui.showMessage(`🦋 Evento: vaga-lumes da selva à noite! +${coins} moedas`);
    } else if (roll < 0.005 && this.timeState?.phase === 'day' && this.regionWorld?.currentRegion?.() === 'gelo' && this.weather === 'snow') {
      const xp = Phaser.Math.Between(8, 14);
      this.grantExperience(xp);
      this.effects.spawnDamage(this.player.x, this.player.y - 30, '🌨️', '#e8f4ff');
      this.ui.showMessage(`🌨️ Evento: nevasca mágica no gelo! +${xp} XP`);
    } else if (roll < 0.006 && this.timeState?.phase === 'night' && this.regionWorld?.currentRegion?.() === 'brejo') {
      const xp = Phaser.Math.Between(10, 16);
      this.grantExperience(xp);
      this.effects.spawnDamage(this.player.x, this.player.y - 30, '🐸', '#a8e88a');
      this.ui.showMessage(`🐸 Evento: coro de sapos do brejo à noite! +${xp} XP`);
    } else if (roll < 0.008 && this.timeState?.phase === 'day' && this.regionWorld?.currentRegion?.() === 'vale' && this.weather === 'rain') {
      const heal = Math.max(2, Math.round(this.player.maxHealth * 0.1));
      this.player.health = Math.min(this.player.maxHealth, this.player.health + heal);
      this.effects.spawnDamage(this.player.x, this.player.y - 30, '🌧️', '#8ad8f0');
      this.ui.showMessage(`🌧️ Evento: chuva fresca no vale cura suas feridas! +${heal} vida`);
    } else if (roll < 0.01 && this.timeState?.phase === 'night' && this.regionWorld?.currentRegion?.() === 'antiga') {
      const xp = Phaser.Math.Between(12, 20);
      this.grantExperience(xp);
      this.effects.spawnDamage(this.player.x, this.player.y - 30, '👻', '#cfe0ff');
      this.ui.showMessage(`👻 Evento: um fantasma antigo sussurrou segredos! +${xp} XP`);
    } else if (roll < 0.012 && this.timeState?.phase === 'day' && this.regionWorld?.currentRegion?.() === 'selva') {
      const xp = Phaser.Math.Between(10, 18);
      this.grantExperience(xp);
      this.effects.spawnDamage(this.player.x, this.player.y - 30, '🌺', '#ff88c0');
      this.ui.showMessage(`🌺 Evento: flor exótica da selva te deu energia! +${xp} XP`);
    } else if (roll < 0.015 && this.timeState?.phase === 'night' && this.regionWorld?.currentRegion?.() === 'gelo') {
      const coins = Phaser.Math.Between(10, 18);
      this.economy.addCoins(coins);
      this.audio.playCoin();
      this.effects.spawnDamage(this.player.x, this.player.y - 30, '❄️', '#cfe8ff');
      this.ui.showMessage(`❄️ Evento: aurora boreal no gelo! +${coins} moedas`);
    } else if (roll < 0.02 && this.timeState?.phase === 'night' && this.regionWorld?.currentRegion?.() === 'floresta') {
      const xp = 20;
      this.grantExperience(xp);
      this.effects.spawnDamage(this.player.x, this.player.y - 30, '🍄', '#c080e8');
      this.ui.showMessage(`🍄 Evento: cogumelo mágico brilhando na floresta! +${xp} XP`);
    } else if (roll < 0.025 && this.timeState?.phase === 'day' && terrainAt(this.player.x, this.player.y + TILE * 1.2) === T.SEA) {
      const xp = Phaser.Math.Between(5, 10);
      this.grantExperience(xp);
      this.effects.spawnDamage(this.player.x, this.player.y - 30, '🌊', '#8ad8f0');
      this.ui.showMessage(`🌊 Evento: uma onda molhou seus pés na praia! +${xp} XP`);
    } else if (roll < 0.03 && this.timeState?.phase === 'night' && this.regionWorld?.currentRegion?.() === 'areia') {
      const coins = Phaser.Math.Between(8, 15);
      this.economy.addCoins(coins);
      this.audio.playCoin();
      this.effects.spawnDamage(this.player.x, this.player.y - 30, '🦂', '#e8c060');
      this.ui.showMessage(`🦂 Evento: um escorpião dourado cruzou a duna à noite! +${coins} moedas`);
    } else if (roll < 0.04 && this.timeState?.phase === 'day' && this.regionWorld?.currentRegion?.() === 'brejo') {
      // Sapo no brejo: cura pequena.
      const heal = Math.max(1, Math.round(this.player.maxHealth * 0.08));
      this.player.health = Math.min(this.player.maxHealth, this.player.health + heal);
      this.effects.spawnHeal?.(this.player.x, this.player.y - 20);
      this.effects.spawnDamage(this.player.x, this.player.y - 32, '🐸', '#8ad86a');
      this.ui.showMessage(`🐸 Evento: um sapo do brejo te deu um beijo! +${heal} vida`);
    } else if (roll < 0.05 && this.timeState?.phase === 'night' && this.weather === 'clear') {
      const coins = Phaser.Math.Between(5, 12);
      this.economy.addCoins(coins);
      this.audio.playCoin();
      this.effects.spawnDamage(this.player.x, this.player.y - 30, '⭐', '#fff8c8');
      this.ui.showMessage(`⭐ Evento: estrelas cadentes na noite limpa! +${coins} moedas`);
    } else if (roll < 0.06 && this.timeState?.phase === 'day' && this.weather === 'clear') {
      const xp = 8;
      this.grantExperience(xp);
      this.effects.spawnDamage(this.player.x, this.player.y - 30, '☀️', '#ffe080');
      this.ui.showMessage(`☀️ Evento: sol forte no céu aberto! +${xp} XP`);
    } else if (roll < 0.08 && this.timeState?.phase === 'day') {
      const xp = Phaser.Math.Between(2, 5);
      this.grantExperience(xp);
      this.effects.spawnDamage(this.player.x, this.player.y - 28, '🍃', '#8ad86a');
      this.ui.showMessage(`🍃 Evento: uma folha soprou no vento... +${xp} XP`);
    } else if (roll < 0.1 && this.timeState?.phase === 'night' && this.timeState.dayCount % 7 === 0) {
      const xp = 20 + this.player.level * 2;
      this.grantExperience(xp);
      this.effects.spawnDamage(this.player.x, this.player.y - 32, '🌕', '#f0e8c8');
      this.ui.showMessage(`🌕 Evento: lua cheia (dia ${this.timeState.dayCount})! +${xp} XP`);
    } else if (roll < 0.12 && this.timeState?.phase === 'day' && this.weather !== 'dust' && terrainAt(this.player.x, this.player.y + TILE * 1.2) === T.SEA) {
      const ok = this.inventory?.add?.('food', 1);
      this.effects.spawnDamage(this.player.x, this.player.y - 30, '🐟', '#8ad8f0');
      this.ui.showMessage(ok === false ? '🐟 Evento: um peixe saltou perto da praia (mochila cheia)!' : '🐟 Evento: um peixe saltou perto da praia! +1 comida');
      if (ok !== false) this.audio.playCollect();
    } else if (roll < 0.14 && this.timeState?.phase === 'day' && ['floresta', 'vale'].includes(this.regionWorld?.currentRegion?.())) {
      const xp = Phaser.Math.Between(5, 12);
      this.grantExperience(xp);
      this.effects.spawnDamage(this.player.x, this.player.y - 30, '🦋', '#a8d8ff');
      this.ui.showMessage(`🦋 Evento: uma borboleta azul passou... +${xp} XP`);
    } else if (roll < 0.16 && this.timeState?.phase === 'day' && this.regionWorld?.currentRegion?.() === 'vale') {
      const ok = this.inventory?.add?.('food', 1);
      this.effects.spawnDamage(this.player.x, this.player.y - 30, '🐇', '#e8e0d0');
      this.ui.showMessage(ok === false ? '🐇 Evento: um coelho passou correndo (mochila cheia)!' : '🐇 Evento: você pegou um coelhinho! +1 comida');
      if (ok !== false) this.audio.playCollect();
    } else if (roll < 0.18 && this.timeState?.phase === 'night') {
      const xp = Phaser.Math.Between(15, 30);
      this.grantExperience(xp);
      this.effects.spawnDamage(this.player.x, this.player.y - 30, '🍀', '#6ad86a');
      this.ui.showMessage(`🍀 Evento: trevo da sorte na noite! +${xp} XP`);
    } else if (roll < 0.2 && this.timeState?.phase === 'day' && this.weather === 'dust') {
      // Calor do deserto: stamina recupera mais devagar por 30 s (avisado na mensagem).
      this.eventSlowRegenUntil = this.time.now + 30000;
      this.effects.spawnDamage(this.player.x, this.player.y - 30, '🔥', '#ffab6b');
      this.ui.showMessage('🔥 Evento: onda de calor no deserto! regeneração de stamina -50% por 30 s');
    } else if (roll < 0.22 && this.timeState?.phase === 'day' && this.lastWeatherWasRain) {
      // Arco-íris depois da chuva: presentinho visual + mensagem.
      this.effects.spawnDamage(this.player.x, this.player.y - 34, '🌈', '#ff9ad8');
      this.ui.showMessage('🌈 Evento: um arco-íris abriu no céu depois da chuva!');
    } else if (roll < 0.26 && this.timeState?.phase === 'day') {
      const coins = Phaser.Math.Between(3, 8);
      this.economy.addCoins(coins);
      this.audio.playCoin();
      this.effects.spawnDamage(this.player.x, this.player.y - 30, '🐦', '#bfe8a0');
      this.ui.showMessage(`🐦 Evento: um passarinho deixou cair uma moedinha... +${coins} moedas!`);
    } else if (roll < 0.28) {
      const coins = Phaser.Math.Between(8, 24);
      this.economy.addCoins(coins);
      this.audio.playCoin();
      this.ui.showMessage(`🪙 Evento: um baúzinho tombou de um galho... +${coins} moedas!`);
    } else if (roll < 0.52) {
      const xp = Phaser.Math.Between(15, 40);
      this.grantExperience(xp, true);
      this.ui.showMessage(`✨ Evento: uma pedra runica brilhou perto de você! +${xp} XP`);
    } else if (roll < 0.72 && this.player.health < this.player.maxHealth) {
      const amount = Math.round(this.player.maxHealth * 0.3);
      this.player.heal(amount);
      this.effects.spawnHeal?.(this.player.x, this.player.y - 20) ?? this.effects.spawnHarvest(this.player.x, this.player.y - 20, 0x7ad84a);
      this.ui.showMessage(`🌿 Evento: você achou ervas medicinais! +${amount} vida`);
    } else if (roll < 0.88) {
      this.eventSpeedUntil = this.time.now + 30000;
      this.ui.showMessage('💨 Evento: vento a favor! +25% velocidade por 30 s');
    } else if (roll < 0.94 && this.timeState?.phase === 'night' && this.regionWorld?.currentRegion?.() === 'gelo') {
      // Nevasca no gelo à noite: 20% mais lento por 20 s.
      this.eventSlowUntil = this.time.now + 20000;
      this.effects.spawnDamage(this.player.x, this.player.y - 30, '🌨️', '#cfe8ff');
      this.ui.showMessage('🌨️ Evento: nevasca! -20% velocidade por 20 s');
    } else if (roll < 0.94 && this.timeState?.phase === 'night') {
      // Cometa à noite: moedas + um pouco de XP (efeito visual leve).
      const coins = Phaser.Math.Between(20, 45);
      this.economy.addCoins(coins);
      this.grantExperience(Phaser.Math.Between(10, 25), true);
      this.audio.playCoin();
      this.effects.spawnDamage(this.player.x, this.player.y - 34, '☄️', '#9ad8ff');
      this.ui.showMessage(`☄️ Evento: um cometa cruzou o céu noturno! +${coins} moedas e boa sorte (+XP)`);
    } else if (roll < 0.94 && roadAt(this.player.x, this.player.y)) {
      // Baú abandonado na beira da estrada: moedas e, às vezes, um suprimento.
      const coins = Phaser.Math.Between(15, 35);
      this.economy.addCoins(coins);
      let extra = '';
      if (Math.random() < 0.4) {
        const type = Math.random() < 0.5 ? 'potion' : 'food';
        if (this.inventory.add(type, 1)) extra = ` +1 ${type === 'potion' ? 'poção' : 'comida'}`;
      }
      this.audio.playChest();
      this.effects.spawnHarvest(this.player.x, this.player.y - 16, 0xffd76b);
      this.ui.showMessage(`🧰 Evento: baú abandonado na estrada! +${coins} moedas${extra}`);
    } else {
      this.ui.showMessage('👀 Evento: você viu algo se mover entre as árvores... foi só o vento.');
    }
    this.save?.();
  }

  /** Marca/limpa o waypoint personalizado (Shift+clique no mapa grande). */
  setWaypoint(point) {
    // Limita o waypoint aos limites do mundo (o mapa grande pode mostrar bordas além).
    this.waypoint = point ? {
      x: Math.max(0, Math.min(WORLD_COLS * TILE, Math.round(point.x))),
      y: Math.max(0, Math.min(OVERWORLD_ROWS * TILE, Math.round(point.y)))
    } : null;
    this.ui.showMessage(point ? 'Destino marcado. Siga a seta verde.' : 'Destino removido.');
    this.save?.();
  }

  grantSkillXp(skill, amount) {
    const levels = this.skills?.addXp(skill, amount) ?? 0;
    if (levels > 0 && SKILLS[skill]) {
      const level = this.skills.level(skill);
      this.ui.showMessage(`${SKILLS[skill].icon} ${SKILLS[skill].name} subiu para o nível ${level}!`);
      this.audio.playCollect?.();
      this.save?.();
    }
  }

  /** Pedra rúnica de um vilarejo: +50% XP até o fim do dia (1x por dia). */
  touchRuneStone(village) {
    const day = this.timeState?.dayCount ?? 1;
    if (this.runeDay === day) {
      this.ui.showMessage(`💠 A pedra rúnica de ${village.name} já te abençoou hoje.`);
      return;
    }
    this.runeDay = day;
    this.audio.playCollect?.();
    this.effects.spawnDamage(this.player.x, this.player.y - 30, '💠 ABENÇOADO!', '#9ad8ff');
    this.ui.showMessage(`💠 Pedra rúnica de ${village.name}: +50% XP até amanhecer!`);
    this.save?.();
  }

  grantExperience(amount, announce = true) {
    const levelBefore = this.progression.level;
    // Evento "XP em dobro" (dia 7, 14...), bônus de novato da Fogueira e pedra rúnica (não acumulam entre si no máx? acumulam o rúnico).
    let boosted = Math.round((Number(amount) || 0) * this.xpBoost.multiplier(this.timeState?.dayCount ?? 1));
    if (this.runeDay === (this.timeState?.dayCount ?? 1)) boosted = Math.round(boosted * 1.5);
    // Farol aceso na região atual: +10% XP (bônus não acumula com o rúnico, mas soma aqui).
    const region = this.regionWorld?.currentRegion?.();
    if (region && this.waylights?.tracker?.isLit(region)) boosted = Math.round(boosted * (1 + WAYLIGHT_BONUS_XP));
    // Buff "Olhos Estrelados" (observar estrelas à noite): +10% XP.
    if (this.buffs?.has('starryEyes')) boosted = Math.round(boosted * 1.10);
    amount = boosted;
    const result = this.progression.addXp(amount);
    this.player.recalculateEquipment(this.camp.equipment);
    if (result.leveledUp) {
      this.audio.playLevelUp();
      VfxBurst.spawnLevelUpPillar?.(this, this.player.x, this.player.y);
    }
    if (result.leveledUp) this.achievements?.checkAchievements();
    if (result.leveledUp && shouldShowWardTip(levelBefore, this.progression.level)) {
      this.showEpic(WARD_TIP_TITLE, WARD_TIP_TEXT, 7000);
    }
    if (result.leveledUp) {
      this.awaitingLevel=true;
    } else if (announce) {
      this.ui.showMessage(`+${amount} XP`);
      // Texto flutuante ciano no jogador (com throttle para não virarwall of text em hordas).
      const now = this.time.now;
      if (!this.lastXpFloatAt || now - this.lastXpFloatAt > 700) {
        this.lastXpFloatAt = now;
        this.effects?.spawnDamage(this.player.x, this.player.y - 34, `+${amount} XP`, '#8ad8ff');
      }
    }
    this.save();
    return result;
  }

  showLevelUpChoice() {
    if (!this.progression.hasPendingChoice) {
      this.levelUpOverlay.hide();
      return false;
    }
    if (this.progression.hasPendingAttribute) {
      this.levelUpOverlay.show(this.progression.nextChoiceLevel);
    } else {
      this.levelUpOverlay.showPerks(this.progression.pendingPerks[0], this.progression.perkOffer());
    }
    return true;
  }

  choosePerk(perk) {
    const result = this.progression.choosePerk(perk);
    if (!result.applied) return false;
    const previousMax = this.player.maxHealth;
    this.player.recalculateEquipment(this.camp.equipment);
    this.player.heal(this.player.maxHealth - previousMax);
    if (!this.showLevelUpChoice()) {
      this.ui.showMessage(`Talento obtido • ${PERKS[perk].name}`);
    }
    this.save();
    return true;
  }

  chooseLevelUp(attribute) {
    const result = this.progression.choose(attribute);
    if (!result.applied) return false;
    const previousMax = this.player.maxHealth;
    this.player.recalculateEquipment(this.camp.equipment);
    this.player.heal(this.player.maxHealth - previousMax);
    if (!this.showLevelUpChoice()) {
      this.ui.showMessage(`Nível ${this.progression.level} • ${LEVEL_CHOICES[attribute].label}`);
    }
    this.save();
    return true;
  }

  defeatBoss(boss) {
    if (!boss || boss.defeated) return;
    boss.dead = true;
    boss.defeated = true;
    this.vale?.kill(boss);
    this.campaign?.emit({ type: 'boss', target: BOSS_CONFIG.campaignTag });
    this.emitSideQuest({ type: 'kill', kind: boss.kind ?? 'boss', tag: BOSS_CONFIG.campaignTag, elite: true, region: this.regionWorld?.currentRegion?.() ?? 'vale', night: Boolean(this.timeState?.isNight) });
    boss.body?.setVelocity(0, 0);
    boss.body?.disableBody?.(true, true);
    boss.setVisible(false);
    this.effects.spawnDeath(boss.x, boss.y - 10, 0xe56a4c);
    VfxBurst.spawnExplosion?.(this, boss.x, boss.y - 12, { scale: 1.65 });
    this.audio.playExplosion?.({ heavy: true });
    const rareAccepted = this.inventory.add(BOSS_CONFIG.rareItem, BOSS_CONFIG.rareItemAmount);
    if (!rareAccepted) {
      this.deathBackpacks.create(boss.x, boss.y, {
        [BOSS_CONFIG.rareItem]: BOSS_CONFIG.rareItemAmount
      });
    }
    this.coinPickups.spawn(boss.x, boss.y + 8, BOSS_CONFIG.coinDrop);
    this.dropMonsterChest(boss, 'boss');
    this.companions?.onBossDefeated();
    this.achievements?.note('bosses', 1);
    this.camp.equipment.unlockRecipe(BOSS_CONFIG.recipeId);
    this.player.recalculateEquipment(this.camp.equipment);
    this.ui.showMessage(`${BOSS_CONFIG.name} derrotado! Núcleo do Titã e receita rara obtidos.`);
    this.audio.playEnemyDefeat?.();
    this.audio.playCollect();
    this.cameras.main.shake(420, 0.012, true);
    this.save();
  }

  defeatEnemy(enemy) {
    if (enemy?.isBoss) {
      this.defeatBoss(enemy);
      return;
    }
    // Torres, queimadura e golpe podem acertar o mesmo inimigo no mesmo quadro.
    if (!enemy || enemy.dead) return;
    enemy.dead = true;
    this.vale?.kill(enemy);
    if (this.realm.path==='reaper') this.souls=Math.min(3,(this.souls||0)+1);
    this.training.hunt = true;
    frontierKill(this, enemy);
    lifeKill(this, enemy);
    this.travelers.recordKill(enemy.kind);
    this.achievements?.note('kills', 1);
    const deathColor = enemy.isElite ? 0xffd56b : enemy.kind === 'wolf' ? 0xb9a984 : 0x9fd477;
    this.effects.spawnDeath(enemy.x, enemy.y - 8, deathColor);
    const drops = enemy.rollDrops();
    if (this.progression.hasPerk('scavenger') && Math.random() < PERK_EFFECTS.scavengerChance) {
      for (const type of Object.keys(drops)) drops[type] *= 2;
    }
    if (this.progression.hasPerk('vampirism')) this.player.heal(PERK_EFFECTS.vampirismHealPerKill);
    const result = this.inventory.addBundle(drops);
    this.campaign?.onGathered(result.accepted);
    for (const [itemType, qty] of Object.entries(result.accepted)) {
      if (qty > 0) this.emitSideQuest({ type: 'gather', target: itemType, amount: qty });
    }
    this.campaign?.onEnemyDefeated(enemy);
    this.emitSideQuest({
      type: 'kill',
      kind: enemy.kind,
      tag: enemy.questTag ?? enemy.kind,
      elite: Boolean(enemy.isElite),
      region: this.regionWorld?.regionOf?.(enemy.x, enemy.y) ?? this.regionWorld?.currentRegion?.() ?? 'vale',
      night: Boolean(this.timeState?.isNight)
    });
    this.regionWorld?.onEnemyDefeated(enemy);
    if (this.hunts.onKill(enemy.kind)) {
      this.huntUI.refresh();
      if (this.hunts.complete) this.ui.showMessage('Caçada completa! Entregue na Fogueira.');
    }
    if (this.bestiary?.recordKill(enemy.kind)) this.ui.showMessage(`Bestiário: ${enemy.definition.name} registrado no Bestiário (tecla K).`);
    // Invasores não deixam cristais: o XP deles volta dobrado na recompensa do ataque.
    if (enemy.isRaider) this.raid.onRaiderDefeated(enemy);
    else this.experiencePickups.spawn(enemy.x, enemy.y, enemyXp(enemy.kind, enemy.isElite, enemy.level));
    // Monstros das regiões mais perigosas deixam mais moedas.
    const coinTier = 1 + Math.max(0, (enemy.definition.tier ?? 1) - 2) * 0.5;
    const coins = Math.round(rollCoinDrop(enemy.definition.period, Math.random, enemy.isElite) * coinTier * (enemy.coinScale ?? 1) * this.progression.coinMultiplier);
    this.coinPickups.spawn(enemy.x + 9, enemy.y, enemy.isInvader ? invasionCoins(coins) : coins);
    this.invasion?.onDefeated(enemy);
    if (Object.keys(result.remaining).length > 0) {
      this.deathBackpacks.create(enemy.x, enemy.y, result.remaining);
    }
    if (enemy.isElite || enemy.isQuestBoss) this.dropMonsterChest(enemy, enemy.isQuestBoss ? 'boss' : 'elite');
    if (enemy.isQuestBoss) { this.companions?.onBossDefeated(); this.achievements?.note('bosses', 1); }
    this.dropGear(enemy);
    this.camp.questKills += 1;
    const gained = Object.entries(result.accepted)
      .map(([type, amount]) => `+${amount} ${RESOURCE_TYPES[type]?.label.toLowerCase() ?? type}`)
      .join(', ');
    this.ui.showMessage(Object.keys(result.remaining).length > 0
      ? INVENTORY_CONFIG.fullMessage
      : gained ? `${enemy.name} derrotado • ${gained}` : `${enemy.name} derrotado`);
    this.audio.playEnemyDefeat?.();
    this.audio.playCollect();
    this.cameras.main.shake(
      COMBAT_CONFIG.screenShake.enemyDefeated.duration,
      COMBAT_CONFIG.screenShake.enemyDefeated.intensity,
      true
    );
    this.enemyDirector.remove(enemy);
    this.save();
  }

  respawn() {
    this.isRespawning = true;
    // Marca onde o jogador caiu (caveira vermelha no minimapa) para voltar e pegar o loot.
    this.deathMarker = { x: Math.round(this.player.x), y: Math.round(this.player.y) };
    const practicing=this.arena?.checkBoundary();
    this.achievements?.note('deaths'); // conquista de mortes (só aviso/título)
    const day = this.timeState.dayCount;
    const camp = this.camp;
    const raidActive = Boolean(this.raid?.active);
    let mode = 'normal';
    if (camp.unlocked('house', 'autoRevive') && camp.lastAutoReviveDay !== day) mode = 'house';
    else if (practicing) mode='practice';
    else if (camp.unlocked('campfire', 'unlimitedRevive')) mode = 'campfire';
    else if (camp.unlocked('campfire', 'localRevive') && this.timeState.isNight && camp.lastLocalReviveNight !== day) mode = 'campfire';
    else if (raidActive) mode = 'raid';

    if(practicing && mode!=='house') this.arena.end('Fim do treino. Mochila preservada.');
    this.player.knockbackTimer = 0;
    this.player.dodgeTimer = 0;
    this.player.knockbackX = 0;
    this.player.knockbackY = 0;
    this.player.stamina = 100;
    this.player.invulnerable = 1600;
    let message;
    if (mode === 'house') {
      // Casa nível 9: volta no mesmo lugar, sem perder nada.
      camp.lastAutoReviveDay = day;
      this.player.health = Math.max(1, Math.round(this.player.maxHealth * BUILDING_DEFS.house.autoReviveHealthRatio));
      message = 'A proteção da Casa te trouxe de volta (30% de vida).';
    } else {
      // Bênção da Fogueira ou Amuleto de Proteção: nada da mochila fica para trás.
      // Até o nível 5 (novato) morrer não tira nada: a bênção e o amuleto ficam guardados.
      const newbie = mode === 'normal' && isNewbieProtected(this.progression.level);
      const ward = mode === 'normal' && !newbie ? this.gear.consumeDeathProtection() : null;
      if (ward) {
        this.player.recalculateEquipment(this.camp.equipment);
        window.dispatchEvent(new CustomEvent('lendas:gear'));
      }
      if (mode === 'normal' && !ward && !newbie) {
        const lost = this.inventory.removeFraction(COMBAT_CONFIG.death.carriedResourceLossRatio);
        if (Object.keys(lost).length > 0) this.deathBackpacks.create(this.player.x, this.player.y, lost);
      }
      if (mode === 'campfire' && !camp.unlocked('campfire', 'unlimitedRevive')) camp.lastLocalReviveNight = day;
      this.player.body.reset(WORLD.camp.x, WORLD.camp.y + 85);
      this.regionWorld?.onRespawn();
      const ratio = mode === 'campfire'
        ? Math.max(BUILDING_DEFS.campfire.reviveHealthRatio, raidActive ? 0.3 : 0)
        : mode === 'raid' ? 0.3 : 1;
      this.player.health = Math.max(1, Math.round(this.player.maxHealth * ratio));
      message = mode === 'practice' ? 'Treino encerrado. Sua mochila foi preservada.' : mode === 'campfire'
        ? 'A Fogueira te ressuscitou com 50% de vida.'
        : mode === 'raid'
          ? 'Você caiu no ataque e voltou à fogueira com 30% de vida.'
          : newbie
            ? 'Você caiu, mas a proteção de novato guardou toda a sua mochila.'
            : ward === 'blessing'
            ? 'Você caiu, mas a Bênção da Fogueira protegeu sua mochila.'
            : ward === 'amulet'
              ? 'Você caiu. O Amuleto de Proteção se quebrou e salvou sua mochila.'
              : 'Você caiu. Parte da mochila foi deixada no local da morte.';
    }
    this.effects.spawnHeal(this.player.x, this.player.y - 8);
    this.audio.playDeath();
    this.cameras.main.shake(
      COMBAT_CONFIG.screenShake.playerHit.duration,
      COMBAT_CONFIG.screenShake.playerHit.intensity,
      true
    );
    this.buildingMenu?.close();
    this.ui.showMessage(message);
    this.save();
    this.isRespawning = false;
  }

  interact(allowRest = true) {
    if (this.mining || this.overlayBlocked() || this.campaign?.ui?.isBlocking) return;
    if (this.vale?.interact()) return;
    const resource = this.world.nearbyResource(this.player.x, this.player.y);
    const structure = this.harvestStructures.nearest(this.player.x, this.player.y);
    const backpack = this.deathBackpacks.nearest(this.player.x, this.player.y);
    const resourceDistance = resource
      ? Phaser.Math.Distance.Between(this.player.x, this.player.y, resource.x, resource.y)
      : Infinity;
    const structureDistance = structure
      ? Phaser.Math.Distance.Between(this.player.x, this.player.y, structure.x, structure.y)
      : Infinity;
    // Pontos de missão podem compartilhar a posição de árvores e outros nós.
    // A ação contextual deve coletar o recurso próximo antes de abrir o texto.
    // Pontos de missão que não são de coleta (baú, altar, resgate…) abrem mesmo com árvore/pedra encostada, senão a missão trava.
    const questTarget = this.campaign?.nearestInteraction();
    const questChest = questTarget?.type === 'site' && this.campaign.sites.get(questTarget.id)?.def.kind !== 'source';
    if (questChest && this.campaign.interact()) return;
    if (!resource && !structure && !backpack) {
      if (this.campaign?.interact()) return;
      const plazaNpc = this.camp?.nearestPlazaNpc?.(this.player.x, this.player.y);
      if (plazaNpc && this.interactPlazaNpc(plazaNpc)) return;
      // Incidente no acampamento (marcador "!"), farol apagado e pesca no píer.
      if (this.incidents?.interact(this.player)) return;
      if (this.waylights?.interact(this.player)) return;
      if (this.fishing?.interact(this.player)) return;
      if (this.regionWorld?.interact()) return;
    }
    if (structure && structureDistance <= resourceDistance) {
      this.collectHarvestStructure(structure);
      return;
    }
    if (resource) {
      if (resource.definition?.requiresPickaxe && !this.camp.pickaxeTier) {
        this.ui.showMessage(PICKAXE_MESSAGE);
        return;
      }
      const amount = resource.amount ?? Phaser.Math.Between(2, 4);
      const gather = () => {
        if (!this.inventory.add(resource.type, amount)) {
          this.ui.showMessage(INVENTORY_CONFIG.fullMessage);
          return;
        }
        this.effects.spawnHarvest(resource.x, resource.y - 8, RESOURCE_TYPES[resource.type]?.accent ?? 0x9ed36e);
        if (resource.type === 'wood') VfxBurst.spawnWoodChop?.(this, resource.x, resource.y - 8);
        this.campaign?.onGathered({ [resource.type]: amount });
        this.emitSideQuest({ type: 'gather', target: resource.type, amount });
        this.world.harvest(resource);
        if (resource.definition?.requiresPickaxe) practice(this, 'mining');
        if (resource.type === 'herbs') this.audio.playHerb?.();
        else if (resource.type === 'wood') this.audio.playWoodChop?.();
        else this.audio.playCollect();
        this.ui.showMessage(`Coletou ${amount} ${RESOURCE_TYPES[resource.type]?.label.toLowerCase() ?? resource.type}!`);
        this.save();
      };
      if (resource.definition?.requiresPickaxe) {
        if (!this.inventory.canAdd(resource.type, amount)) {
          this.ui.showMessage(INVENTORY_CONFIG.fullMessage);
          return;
        }
        this.beginMining({
          x: resource.x,
          y: resource.y,
          node: resource.node,
          label: RESOURCE_TYPES[resource.type]?.label.toLowerCase() ?? 'pedra',
          iron: this.camp.pickaxeTier === 'iron',
          onDone: gather
        });
      } else {
        // Madeira: um golpe de machadinha (a arma continua nas costas).
        if (resource.type === 'wood') this.player.gestureTool?.('hatchet');
        gather();
      }
      return;
    }
    if (backpack) {
      const isChest = backpack.kind === 'chest';
      const result = this.deathBackpacks.collect(backpack, this.inventory);
      if (result.coins > 0) this.economy.addCoins(result.coins);
      this.campaign?.onGathered(result.accepted);
      const gained = [
        ...Object.entries(result.accepted).map(([type, amount]) => `+${amount} ${RESOURCE_TYPES[type]?.label.toLowerCase() ?? type}`),
        ...(result.coins > 0 ? [`+${result.coins} moedas`] : [])
      ].join(', ');
      this.audio.playCollect();
      if (isChest) {
        this.effects.spawnHarvest(backpack.x, backpack.y - 10, 0xffd76b);
        VfxBurst.spawnLootFountain?.(this, backpack.x, backpack.y - 10);
        this.audio.playLootSparkle?.();
      }
      this.ui.showMessage(result.complete
        ? `${isChest ? 'Baú do monstro aberto' : 'Recuperou a mochila de morte'} • ${gained}`
        : `${INVENTORY_CONFIG.fullMessage}${gained ? ` • ${gained}` : ''}`);
      this.save();
      return;
    }
    if (allowRest && this.camp.isNear(this.player.x, this.player.y)) this.restAtCamp();
    else this.ui.showMessage('Aproxime-se de um recurso ou de um ponto de interação.');
  }

  collectHarvestStructure(structure) {
    if (!structure?.available || structure.collecting) return;
    const definition = HARVEST_STRUCTURE_TYPES[structure.type];
    const pickaxeTier = this.camp.pickaxeTier;
    if (definition.requiresPickaxe && !pickaxeTier) {
      this.ui.showMessage(PICKAXE_MESSAGE);
      return;
    }
    const reward = this.harvestStructures.previewReward(structure);
    if (!reward.loot) {
      if (pickaxeTier === 'iron' && definition.requiresPickaxe) reward.amount += 1;
      if (this.camp.hasTool('axe') && ['tree', 'herbBush', 'rock', 'oreVein', 'coalVein', 'goldVein'].includes(structure.type)) {
        reward.amount += 1;
      }
    }
    if (reward.loot && !this.inventory.canAddBundle(reward.loot)) {
      this.ui.showMessage(INVENTORY_CONFIG.fullMessage);
      return;
    }
    if (!reward.loot && !this.inventory.canAdd(reward.type, reward.amount)) {
      this.ui.showMessage(INVENTORY_CONFIG.fullMessage);
      return;
    }
    if (!this.harvestStructures.reserveCollection(structure)) return;

    const finish = () => {
      let gained = '';
      let leftover = {};
      if (reward.loot) {
        const result = this.inventory.addBundle(reward.loot);
        this.campaign?.onGathered(result.accepted);
        leftover = result.remaining;
        if (Object.keys(leftover).length > 0) {
          this.deathBackpacks.create(structure.x, structure.y, leftover);
        }
        gained = Object.entries(result.accepted)
          .map(([type, amount]) => `+${amount} ${RESOURCE_TYPES[type]?.label.toLowerCase() ?? type}`)
          .join(', ');
        // Baús também guardam moedas: elas caem no chão e são atraídas pelo jogador.
        const coins = chestCoins(structure.id);
        this.coinPickups.spawn(structure.x, structure.y + 10, coins);
        gained = `${gained}${gained ? ', ' : ''}+${coins} moedas`;
      } else {
        if (!this.inventory.add(reward.type, reward.amount)) {
          this.harvestStructures.cancelCollection(structure);
          this.ui.showMessage(INVENTORY_CONFIG.fullMessage);
          return;
        }
        gained = `+${reward.amount} ${RESOURCE_TYPES[reward.type]?.label.toLowerCase() ?? reward.type}`;
        if (definition.requiresPickaxe) practice(this, 'mining');
        this.campaign?.onGathered({ [reward.type]: reward.amount });
        this.emitSideQuest({ type: 'gather', target: reward.type, amount: reward.amount });
      }
      this.campaign?.emit({ type: 'structure', target: structure.type });
      this.emitSideQuest({ type: 'structure', target: structure.type });
      if (!this.harvestStructures.collect(structure)) return;
      const accent = reward.loot
        ? 0xe2b64d
        : RESOURCE_TYPES[reward.type]?.accent ?? 0x9ed36e;
      this.effects.spawnHarvest(structure.x, structure.y - 8, accent);
      if (reward.loot) {
        VfxBurst.spawnLootFountain?.(this, structure.x, structure.y - 10);
        this.audio.playLootSparkle?.();
        this.audio.playChest();
      } else {
        if (structure.type === 'tree') {
          VfxBurst.spawnWoodChop?.(this, structure.x, structure.y - 8);
          this.audio.playWoodChop?.();
        } else {
          this.audio.playCollect();
        }
      }
      const label = definition.label.toLowerCase();
      this.ui.showMessage(Object.keys(leftover).length > 0
        ? INVENTORY_CONFIG.fullMessage
        : reward.loot ? `Baú aberto • ${gained}` : `Coletou ${gained} • ${label}`);
      this.save();
    };

    if (definition.requiresPickaxe) {
      this.beginMining({
        x: structure.x,
        y: structure.y,
        node: structure.node,
        label: definition.label.toLowerCase(),
        iron: pickaxeTier === 'iron',
        onDone: () => {
          structure.node?.clearTint();
          finish();
        },
        onCancel: () => this.harvestStructures.cancelCollection(structure)
      });
    } else {
      finish();
    }
  }

  /** Botão de ação está apertado? (tecla E, botão da tela ou toque). */
  isActionHeld() {
    return Boolean(this.keys?.interact?.isDown || this.actionHeld);
  }

  /** Começa a picaretar: o jogador precisa segurar o botão até a barra encher. */
  beginMining({ x, y, node = null, label, iron = false, onDone, onCancel = null }) {
    this.cancelMining();
    const duration = iron ? MINING_DURATION_MS / 2 : MINING_DURATION_MS;
    this.mining = {
      x, y, node, label, duration, onDone, onCancel,
      elapsed: 0,
      strikeTimer: MINING_STRIKE_MS,
      baseX: node?.x ?? x
    };
    node?.setTint(0xffd9a0);
    this.player.startMining(x, y);
    if (!this.miningBar) {
      this.miningBar = this.add.graphics().setDepth(OVERLAY_DEPTH + 9500);
      this.miningLabel = this.add.text(0, 0, '', {
        fontFamily: 'Press Start 2P',
        fontSize: '8px',
        color: '#ffe9b0',
        stroke: '#2a1d1a',
        strokeThickness: 3
      }).setOrigin(0.5, 1).setDepth(OVERLAY_DEPTH + 9501).setResolution(2);
      this.hudCamera?.ignore([this.miningBar, this.miningLabel]);
    }
    this.miningBar.setVisible(true);
    this.miningLabel.setVisible(true);
    this.ui.showMessage(`Segure para minerar ${label}...`);
    this.drawMiningBar();
  }

  updateMining(delta) {
    const mining = this.mining;
    if (!mining) return;
    const distance = Phaser.Math.Distance.Between(this.player.x, this.player.y, mining.x, mining.y);
    if (distance > MINING_MAX_DISTANCE) {
      this.cancelMining('Você se afastou da rocha.');
      return;
    }
    if (!this.isActionHeld() || this.buildingMenu?.isOpen || this.worldMap?.isOpen || this.gameOver) {
      this.cancelMining('Mineração interrompida — segure o botão para continuar.');
      return;
    }
    this.player.body?.setVelocity(0, 0);
    mining.elapsed += delta;
    mining.strikeTimer -= delta;
    if (mining.strikeTimer <= 0) {
      // Cada batida da picareta: faíscas, lascas, tremida na rocha e som.
      mining.strikeTimer += MINING_STRIKE_MS;
      const side = this.player.x <= mining.x ? -1 : 1;
      this.effects.spawnMiningHit(mining.x + side * 6, mining.y - 8);
      VfxBurst.spawnMiningSparks?.(this, mining.x + side * 6, mining.y - 8);
      this.audio.playMineClink?.() ?? this.audio.playPick?.();
      this.cameras.main.shake(60, 0.0016, true);
      if (mining.node) {
        mining.node.x = mining.baseX;
        this.tweens.add({ targets: mining.node, x: mining.baseX - side * 1.5, duration: 45, yoyo: true });
      }
    }
    if (mining.elapsed >= mining.duration) {
      const done = mining.onDone;
      this.clearMining();
      done?.();
      return;
    }
    this.drawMiningBar();
  }

  drawMiningBar() {
    const mining = this.mining;
    if (!mining || !this.miningBar) return;
    const ratio = Phaser.Math.Clamp(mining.elapsed / mining.duration, 0, 1);
    const width = 40;
    const rot = this.cameras.main.rotation || 0;
    const headDist = Math.abs((this.player.headTopY?.() ?? this.player.y - 52) - this.player.y) + 10;
    const upX = Math.sin(rot);
    const upY = -Math.cos(rot);
    const bx = this.player.x + upX * headDist;
    const by = this.player.y + upY * headDist;
    this.miningBar.setPosition(bx, by).setRotation(-rot);
    this.miningBar.clear();
    this.miningBar.fillStyle(0x1d1612, 0.9).fillRect(-width / 2 - 2, -2, width + 4, 9);
    this.miningBar.fillStyle(0x4a3a2c, 1).fillRect(-width / 2, 0, width, 5);
    this.miningBar.fillStyle(0xf0a840, 1).fillRect(-width / 2, 0, Math.round(width * ratio), 5);
    this.miningBar.fillStyle(0xffe6a0, 1).fillRect(-width / 2, 0, Math.round(width * ratio), 1);
    const seconds = Math.max(0, (mining.duration - mining.elapsed) / 1000);
    this.miningLabel
      .setText(`${seconds.toFixed(1)}s`)
      .setPosition(bx + upX * 5, by + upY * 5)
      .setRotation(-rot);
  }

  cancelMining(message = null) {
    const mining = this.mining;
    if (!mining) return;
    const cancel = mining.onCancel;
    mining.node?.clearTint();
    this.clearMining();
    cancel?.();
    if (message) this.ui.showMessage(message);
  }

  clearMining() {
    const mining = this.mining;
    if (mining?.node) mining.node.x = mining.baseX;
    this.mining = null;
    this.player.stopMining();
    this.miningBar?.clear().setVisible(false);
    this.miningLabel?.setVisible(false);
  }

  /** Pausa curtinha no impacto para o golpe "pesar". */
  hitstop(ms = 50) {
    if (this.hitstopActive) return;
    this.hitstopActive = true;
    this.physics.world.pause();
    this.anims.pauseAll();
    setTimeout(() => {
      this.hitstopActive = false;
      if (!this.sys.isActive()) return;
      if (!this.isUiPaused()) this.physics.world.resume();
      this.anims.resumeAll();
    }, ms);
  }

  /** No celular, o nome dos prédios só aparece perto do jogador (menos poluição na tela). */
  /**
   * Nomes dos prédios ("CASA • NV 1"): no modo Automático (padrão) e em "Só de perto" aparecem só perto
   * do herói, no celular e no PC, com transição suave (120 -> 180 px); assim não cobrem a arte do
   * acampamento nem uns aos outros. "Sempre" mostra todos.
   */
  updateBuildingLabels() {
    const radius = this.touch?.enabled ? 86 : 120;
    const mode = this.settingsPanel?.labels ?? 'auto';
    for (const npc of [...this.camp.plazaNpcs, ...this.campaign.npcs.values()]) {
      const near = mode==='always' || Math.hypot(npc.x-this.player.x,npc.y-this.player.y)<(this.touch.enabled ? 110 : 170);
      npc.label?.setVisible(near && !this.crestOwner);
    }
    const labels = [
      ...Object.values(this.camp.buildings).map((building) => building.label),
      ...Object.values(this.camp.auxiliaryBuildings ?? {}).map((building) => building.label),
      this.camp.defense?.wallBuilding?.label
    ].filter((label, index, list) => label?.active && list.indexOf(label) === index);
    for (const label of labels) {
      let alpha = 1;
      if (mode !== 'always') {
        const ax = label.__camAnchorX ?? label.x;
        const ay = label.__camAnchorY ?? (label.y + 30);
        const distance = Phaser.Math.Distance.Between(this.player.x, this.player.y, ax, ay);
        alpha = Phaser.Math.Clamp(1 - (distance - radius) / 60, 0, 1);
      }
      if (Math.abs(label.alpha - alpha) > 0.02) label.setAlpha(alpha);
    }
  }

  upgradeBuilding(key) {
    const result = this.camp.auxiliaryLevels?.[key] !== undefined
      ? this.camp.upgradeAuxiliary(key)
      : this.camp.upgrade(key);
    if (result.ok) {
      if (key === 'farm') this.farm.setLevel(this.camp.levels.farm);
      if (key === 'market') this.market.setLevel(this.camp.levels.market);
      if (key === 'campfire') this.travelers.refresh(this.timeState.dayCount, this.camp.levels.campfire);
      this.player.recalculateEquipment(this.camp.equipment);
      const bSprite = this.camp.buildings?.[key]?.sprite ?? this.camp.auxiliaryBuildings?.[key]?.sprite;
      if (bSprite) VfxBurst.spawnForgeSparks?.(this, bSprite.x, bSprite.y - 18);
      this.audio.playBuildHammer?.();
      this.campaign?.afterProgress?.();
      this.camp?.refreshPlazaMarkers?.();
      if (result.completed) this.completeCamp();
      this.save();
    }
    this.ui.showMessage(result.message);
    return result;
  }

  collectAuxiliary(key) {
    const result = this.camp.collectAuxiliary(key);
    if (result.ok) this.save();
    this.ui.showMessage(result.message);
    return result;
  }

  /** Todos os 7 prédios no nível 10: mensagem épica e masmorra marcada no mapa. */
  completeCamp() {
    this.camp.dungeonRevealed = true;
    this.createDungeonMarker();
    this.showEpic('ACAMPAMENTO LENDÁRIO', CAMP_COMPLETION_MESSAGE, 9000);
    this.cameras.main.shake(500, 0.01, true);
    this.audio.playDawn();
  }

  createDungeonMarker() {
    if (this.dungeonMarker || !(this.camp.dungeonRevealed || this.camp.defense?.dragonRadar)) return;
    if (!this.textures.exists('dungeon-entrance')) {
      // Portal de pedra escura com runas e brilho vermelho do Dragão.
      // Arte pintada em alta resolução (Fase 20 G-predios; item 19: 120x90, boca ~1,2x o herói); o desenho abaixo fica de reserva.
      const baked = bakedBuilding('dungeon-entrance');
      const texture = this.textures.createCanvas('dungeon-entrance', baked?.width ?? 40, baked?.height ?? 30);
      const gate = baked ?? new PixelCanvas(40, 30);
      if (!baked) {
        const stone = ['#1f1a1d', '#3a3337', '#544a50', '#6f6469', '#8a7f84'];
        gate.shadow(20, 28, 18, 2, 120);
        gate.forPolygon([[1, 30], [3, 9], [10, 3], [30, 3], [37, 9], [39, 30]], (x, y) => {
          const seam = y % 5 === 4 || (x + (Math.floor(y / 5) % 2) * 4) % 8 === 0;
          gate.pixel(x, y, seam ? stone[0] : x < 12 ? stone[3] : x > 28 ? stone[1] : stone[2]);
        });
        gate.forEllipse(20, 18, 9, 12, (x, y) => { if (y >= 9) gate.pixel(x, y, '#0c0809'); });
        gate.forEllipse(20, 22, 5, 6, (x, y) => gate.pixel(x, y, '#2a0c0c'));
        gate.rect(18, 18, 4, 3, '#e2463f');
        gate.pixel(19, 18, '#ffb0a0');
        for (const [x, y] of [[6, 14], [6, 20], [33, 14], [33, 20], [20, 5]]) {
          gate.rect(x, y, 2, 2, '#e2463f');
          gate.pixel(x, y, '#ff9a7a');
        }
        gate.outline();
      }
      texture.getContext().putImageData(new ImageData(quantizePixels(gate).data, gate.width, gate.height), 0, 0);
      texture.setFilter(Phaser.Textures.FilterMode.NEAREST);
      texture.refresh();
    }
    const sprite = this.add.image(DUNGEON_CONFIG.x, DUNGEON_CONFIG.y, 'dungeon-entrance').setOrigin(0.5, 1).setDepth(DUNGEON_CONFIG.y);
    const label = this.add.text(DUNGEON_CONFIG.x, DUNGEON_CONFIG.y - sprite.height - 8, DUNGEON_CONFIG.label.toUpperCase(), {
      fontFamily: 'Press Start 2P', fontSize: '8px', color: '#ffb0a0', backgroundColor: '#2a1513dd', padding: { x: 5, y: 3 }
    }).setOrigin(0.5).setDepth(DUNGEON_CONFIG.y + 1);
    this.hudCamera?.ignore([sprite, label]);
    this.dungeonMarker = { sprite, label };
  }

  showEpic(title, text, durationMs = 5000) {
    this.epicBanner.style.visibility = this.isUiPaused() ? 'hidden' : '';
    this.epicTitle.textContent = title;
    this.epicText.textContent = text;
    this.epicBanner.hidden = false;
    this.epicTimer?.remove(false);
    this.epicTimer = this.time.delayedCall(durationMs, () => {
      this.epicBanner.hidden = true;
    });
  }

  openBuilding(key) {
    return this.buildingMenu.open(key);
  }

  // Tecla C ou botão ACAMP. no celular: visão geral dos 7 prédios.
  toggleCampMenu() {
    if (this.ui.campOpen) this.buildingMenu.close();
    else if (this.camp.isNear(this.player.x, this.player.y)) this.buildingMenu.open('camp');
    else this.ui.showMessage('O acampamento está longe. Volte para a fogueira.');
  }

  onBuildingMenuStateChanged(open) {
    this.ui.buildingMenuOpen = open;
    this.ui.worldAction.hidden = open;
    this.ui.gatherAction.hidden = open;
  }

  /** Cobra do conjunto mochila + armazém + moedas. */
  payCost(cost) {
    return this.camp.pay(cost);
  }

  giveToBackpack(bundle) {
    if (!this.inventory.canAddBundle(bundle)) return false;
    this.inventory.addBundle(bundle);
    return true;
  }

  /** Itens que o jogador não pode vender: entregas das missões ativas e das diárias. */
  protectedSellTypes() {
    const types = new Set();
    try {
      const state = this.campaign?.state;
      for (const mission of state?.activeMissions?.() ?? []) {
        for (const type of Object.keys(state.deliveryCost(mission))) types.add(type);
      }
      for (const daily of state?.daily?.list ?? []) {
        const objective = state.dailyTemplate(daily)?.objective;
        if (objective?.type === 'deliver') types.add(objective.target);
      }
      for (const quest of this.sideQuests?.activeQuests?.() ?? []) {
        for (const type of Object.keys(this.sideQuests.deliveryCost(quest))) types.add(type);
      }
    } catch { /* sem campanha: nada protegido */ }
    return types;
  }

  buildingMenuAction(action, arg, arg2, arg3) {
    const wasFull = this.inventory.isFull;
    let result = { ok: false, message: 'Ação inválida.' };
    const camp = this.camp;
    if (action === 'plant') {
      const crop = arg2;
      if (!this.farm.canPlantCrop(crop)) {
        result = { ok: false, message: 'Esta semente ainda não está disponível.' };
      } else if (!camp.canPay(FARM_CROP_COST(crop))) {
        result = { ok: false, message: 'Faltam sementes. Compre no mercado.' };
      } else {
        const planted = this.farm.plant(Number(arg), crop);
        if (planted.ok) {
          camp.pay(FARM_CROP_COST(crop));
          this.campaign?.emit({ type: 'plant', target: crop });
          result = { ok: true, message: 'Semente plantada. Volte quando o crescimento terminar.' };
        } else {
          result = { ok: false, message: 'Este canteiro não pode receber essa plantação.' };
        }
      }
    } else if (action === 'harvest') {
      const harvestedCrop = this.farm.plots[Number(arg)]?.crop ?? null;
      const harvested = this.farm.harvestPlot(Number(arg), Date.now(), (bundle) => this.inventory.canAddBundle(bundle));
      if (harvested.ok) {
        this.inventory.addBundle(harvested.bundle);
        practice(this, 'farming');
        this.campaign?.onGathered(harvested.bundle);
        this.campaign?.emit({ type: 'harvest', target: harvestedCrop });
        result = { ok: true, message: `Colheita: ${formatGain(harvested.bundle)}.` };
      } else {
        result = { ok: false, message: harvested.reason === 'inventory' ? INVENTORY_CONFIG.fullMessage : 'A colheita ainda não está pronta.' };
      }
    } else if (action === 'collect-animal') {
      const collected = this.farm.collectAnimal(arg, Date.now(), (bundle) => this.inventory.canAddBundle(bundle));
      if (collected.ok) {
        this.inventory.addBundle(collected.bundle);
        this.campaign?.onGathered(collected.bundle);
        result = { ok: true, message: `Produto coletado: ${formatGain(collected.bundle)}.` };
      } else {
        result = { ok: false, message: collected.reason === 'inventory' ? INVENTORY_CONFIG.fullMessage : 'O produto ainda não está pronto.' };
      }
    } else if (action === 'barn-take') {
      const wanted = Math.min(Number(arg) || 5, this.farm.barn);
      if (wanted > 0 && this.inventory.canAdd('food', wanted)) {
        this.inventory.add('food', this.farm.withdrawBarn(wanted));
        result = { ok: true, message: `Celeiro: +${wanted} comida na mochila.` };
      } else {
        result = { ok: false, message: INVENTORY_CONFIG.fullMessage };
      }
    } else if (action === 'barn-store') {
      const { stored } = camp.store({ food: this.farm.barn });
      this.farm.withdrawBarn(stored.food ?? 0);
      result = stored.food ? { ok: true, message: `Celeiro: ${stored.food} comida movida para o armazém.` } : { ok: false, message: 'Armazém sem espaço.' };
    } else if (action === 'craft') {
      result = camp.craft(arg);
      if (result.ok) {
        this.campaign?.emit({ type: 'craft', target: arg });
        this.emitSideQuest({ type: 'craft', target: arg });
      }
    } else if (action === 'craft-item') {
      // Receitas de itens (aba Receitas da Fogueira, Casa, Ferreiro e Fazenda).
      const recipe = CRAFT_RECIPES_BY_ID[arg];
      const items = recipe ? recipeItems(recipe) : {};
      if (!recipe) result = { ok: false, message: 'Receita desconhecida.' };
      else if ((camp.levels[recipe.station] ?? 0) < recipe.level) {
        result = { ok: false, message: `Requer ${CRAFT_STATIONS[recipe.station]} nível ${recipe.level}.` };
      } else if (Object.keys(items).length > 0 && !this.inventory.canAddBundle(items)) {
        result = { ok: false, message: INVENTORY_CONFIG.fullMessage };
      } else if (!camp.pay(recipe.cost)) {
        result = { ok: false, message: 'Faltam materiais para esta receita.' };
      } else {
        if (Object.keys(items).length > 0) this.inventory.addBundle(items);
        if (items.potion || items.potionStrong || items.potionGreat) practice(this, 'alchemy');
        const extras = [];
        if (recipe.yield.coins) {
          this.economy.addCoins(recipe.yield.coins);
          extras.push(`+${recipe.yield.coins} moedas`);
        }
        if (recipe.yield.xp) {
          this.grantExperience(recipe.yield.xp, false);
          extras.push(`+${recipe.yield.xp} XP`);
        }
        this.campaign?.emit({ type: 'craft', target: arg });
        this.emitSideQuest({ type: 'craft', target: arg });
        this.effects.spawnHarvest(this.player.x, this.player.y - 10, 0xf2c45c);
        VfxBurst.spawnForgeSparks?.(this, this.player.x, this.player.y - 12);
        this.audio.playCraft();
        const gained = [formatGain(items), ...extras].filter(Boolean).join(', ');
        result = { ok: true, message: `${recipe.name}: ${gained}.` };
      }
    } else if (action === 'craft-torch') {
      // Fogueira: 2 madeiras + 1 tecido = 1 tocha (TORCH_RECIPE no catálogo de itens).
      if (!this.inventory.canAdd('torch', 1) && this.inventory.items.torch === 0) result = { ok: false, message: INVENTORY_CONFIG.fullMessage };
      else if (!camp.pay(TORCH_RECIPE.cost)) result = { ok: false, message: 'A tocha precisa de 2 madeiras e 1 tecido.' };
      else {
        this.inventory.restore('torch', 1);
        this.campaign?.emit({ type: 'craft', target: 'torch' });
        this.emitSideQuest({ type: 'craft', target: 'torch' });
        result = { ok: true, message: 'Você fabricou uma tocha.' };
      }
    } else if (action === 'enchant') {
      camp.equipment.setActiveEnchant(arg);
      result = { ok: true, message: `Encantamento ativo: ${ENCHANTMENTS[arg]?.name ?? 'nenhum'}.` };
    } else if (action === 'repair-item') {
      result = camp.equipment.repair(arg, (cost) => this.payCost(cost));
      this.player.recalculateEquipment(camp.equipment);
    } else if (action === 'upgrade-item') {
      result = camp.equipment.upgrade(arg, (cost) => this.payCost(cost));
      this.player.recalculateEquipment(camp.equipment);
    } else if (action === 'dismantle') {
      result = camp.equipment.dismantle(arg, (bundle) => {
        const { remaining } = camp.store(bundle);
        return Object.keys(remaining).length === 0 || this.giveToBackpack(remaining);
      });
      if (result.ok) result.message = `${result.message} Materiais guardados: ${formatGain(result.returned)}.`;
      this.player.recalculateEquipment(camp.equipment);
    } else if (action === 'upgrade') {
      result = this.upgradeBuilding(arg);
    } else if (action === 'repair') {
      result = camp.repair(arg);
    } else if (action === 'repair-wall') {
      result = camp.defense.repairWall();
    } else if (action === 'store-all') {
      result = this.storeAllAtCamp();
    } else if (action === 'deposit') {
      const room = freeUnitsFor(camp.storage, arg, camp.storageSlots, camp.storageStackSize);
      const quantity = arg2 === 'all' ? Math.min(this.inventory.items[arg] ?? 0, room) : 1;
      result = quantity > 0 ? camp.deposit(arg, quantity, this.inventory) : { ok: false, message: 'Armazém sem espaço.' };
    } else if (action === 'withdraw') {
      const quantity = arg2 === 'all' ? Math.min(camp.storage[arg] ?? 0, this.inventory.freeUnitsFor(arg)) : 1;
      result = quantity > 0 ? camp.withdraw(arg, quantity, this.inventory) : { ok: false, message: INVENTORY_CONFIG.fullMessage };
    } else if (action === 'secret-deposit') {
      result = camp.depositSecret(arg, 1, this.inventory);
    } else if (action === 'secret-withdraw') {
      result = camp.withdrawSecret(arg, 1, this.inventory);
    } else if (action === 'rest') {
      result = this.restAtHouse();
    } else if (action === 'sleep') {
      result = this.sleepAtHouse();
    } else if (action === 'sleep-camp') {
      result = this.sleepAtCamp() ?? { ok: false, message: '' };
    } else if (action === 'daily-buff') {
      result = this.chooseDailyBuff(arg);
    } else if (action === 'rest-fire') {
      this.restAtCamp();
      result = { ok: true, message: 'Descansou junto à fogueira.' };
    } else if (action === 'cook') {
      const recipe = BUILDING_DEFS.campfire.cookRecipe;
      if (!camp.unlocked('campfire', 'cook')) result = { ok: false, message: 'Cozinhar requer Fogueira nível 3.' };
      else if (!this.inventory.canAddBundle(recipe.yield)) result = { ok: false, message: INVENTORY_CONFIG.fullMessage };
      else if (!camp.pay(recipe.cost)) result = { ok: false, message: 'Faltam 2 comidas.' };
      else {
        this.inventory.addBundle(recipe.yield);
        result = { ok: true, message: 'Você cozinhou uma poção de vida.' };
      }
    } else if (action === 'accept-quest') {
      const accepted = this.travelers.acceptQuest();
      if (accepted) this.audio.playQuestAccept?.();
      result = accepted
        ? { ok: true, message: 'Missão aceita. Volte à fogueira quando terminar.' }
        : { ok: false, message: 'Termine a missão atual primeiro.' };
    } else if (action === 'claim-quest') {
      const reward = this.travelers.claim(camp.paymentSources(), (cost) => camp.pay(cost));
      if (reward) {
        this.audio.playQuestComplete?.();
        VfxBurst.spawnQuestBurst?.(this, this.player.x, this.player.y - 12);
        this.economy.addCoins(reward.coins);
        const { remaining } = camp.store(reward.items);
        if (Object.keys(remaining).length > 0) this.giveToBackpack(remaining);
        result = { ok: true, message: `Missão concluída! +${reward.coins} moedas e ${formatGain(reward.items)} no armazém.` };
      } else {
        result = { ok: false, message: 'A missão ainda não foi cumprida.' };
      }
    } else if (action === 'traveler-buy') {
      const bought = this.travelers.buy(arg, this.economy, (bundle) => this.giveToBackpack(bundle));
      const good = TRAVELER_GOODS.find((entry) => entry.id === arg);
      if (bought.ok) this.campaign?.emit({ type: 'buy', amount: 1 });
      result = bought.ok
        ? { ok: true, message: `Comprou ${good.name}: -${bought.spent} moedas.` }
        : { ok: false, message: bought.reason === 'coins' ? 'Moedas insuficientes.' : bought.reason === 'inventory' ? INVENTORY_CONFIG.fullMessage : 'Esgotado.' };
    } else if (action === 'buy') {
      const bought = this.market.buy(arg, this.inventory, this.economy, arg2 === 'traveler' ? 'traveler' : 'daily');
      if (bought.ok) this.campaign?.emit({ type: 'buy', amount: 1 });
      result = bought.ok
        ? { ok: true, message: `Compra realizada: -${bought.spent} moedas.` }
        : { ok: false, message: bought.reason === 'coins' ? 'Moedas insuficientes.' : bought.reason === 'inventory' ? INVENTORY_CONFIG.fullMessage : 'Produto esgotado.' };
    } else if (action === 'buy-n') {
      const bought = this.market.buyMany(arg, this.inventory, this.economy, arg2 === 'traveler' ? 'traveler' : 'daily', arg3);
      if (bought.ok) this.campaign?.emit({ type: 'buy', amount: bought.bought });
      result = bought.ok
        ? { ok: true, message: `Comprou ${bought.bought}: -${bought.spent} moedas.` }
        : { ok: false, message: bought.reason === 'coins' ? 'Moedas insuficientes.' : bought.reason === 'inventory' ? INVENTORY_CONFIG.fullMessage : 'Produto esgotado.' };
    } else if (action === 'sell-multi') {
      let selection = {};
      try { selection = JSON.parse(arg); } catch { selection = {}; }
      const sold = this.market.sellMany(selection, this.inventory, this.economy, this.protectedSellTypes());
      if (sold.ok) this.campaign?.emit({ type: 'sell', amount: sold.amount });
      result = sold.ok
        ? { ok: true, message: `Venda concluída: ${sold.amount} itens, +${sold.coins} moedas.` }
        : { ok: false, message: sold.reason === 'locked' ? 'Vendas exigem Mercado nível 2.' : 'Nada para vender.' };
    } else if (action === 'sell') {
      const sold = this.market.sell(arg, this.inventory, this.economy);
      if (sold.ok) this.campaign?.emit({ type: 'sell', amount: 1 });
      result = sold.ok
        ? { ok: true, message: `Venda concluída: +${sold.coins} ${sold.coins === 1 ? 'moeda' : 'moedas'}.` }
        : { ok: false, message: sold.reason === 'locked' ? 'Vendas exigem Mercado nível 2.' : 'Item indisponível.' };
    } else if (action === 'order') {
      const ordered = this.market.placeOrder(arg, this.economy);
      result = ordered.ok
        ? { ok: true, message: `Encomenda feita: -${ordered.spent} moedas. Chega no dia ${ordered.order.readyDay}.` }
        : { ok: false, message: ordered.reason === 'coins' ? 'Moedas insuficientes.' : 'Encomendas exigem Mercado nível 8.' };
    } else if (action === 'bid') {
      const bid = this.market.bid(this.economy);
      result = bid.ok
        ? { ok: true, message: bid.leading ? `Lance de ${bid.bid} moedas. Você está vencendo!` : `Lance de ${bid.bid}. O rival cobriu!` }
        : { ok: false, message: bid.reason === 'coins' ? 'Moedas insuficientes para o lance.' : 'Não é possível dar lance agora.' };
    }
    if (!wasFull && this.inventory.isFull) {
      result = { ...result, message: INVENTORY_CONFIG.fullMessage };
    }
    this.lastBuildingMessage = result.message;
    if (result.ok) {
      this.ui.showMessage(result.message);
      this.save();
    }
    return result;
  }

  performContextAction() {
    if (this.overlayBlocked()) return;
    this.interact(false);
  }

  restAtHouse() {
    if (!this.camp.isNear(this.player.x, this.player.y)) {
      return { ok: false, message: 'Entre no acampamento para descansar.' };
    }
    if (this.restState) return { ok: false, message: 'Você já está descansando.' };
    const camp = this.camp;
    const ratio = camp.stat('house', 'restHealRatio') ?? 0.5;
    this.player.heal(Math.round(this.player.maxHealth * ratio));
    if (camp.stat('house', 'restStamina')) this.player.stamina = 100;
    this.applyWellRested();
    this.effects.spawnHeal(this.player.x, this.player.y - 8);
    const endsAt = Date.now() + 30000;
    this.restState = { endsAt };
    this.restTimer = this.time.delayedCall(30000, () => {
      this.restState = null;
      this.restTimer = null;
      const state = this.dayNight.advanceGameMinutes(30);
      if (state.rolledOver) this.handleDayAdvance(state.dayCount);
      this.ui.showMessage('Descanso concluído: 30 minutos de jogo passaram.');
      this.save();
    });
    return { ok: true, message: `Descansando... ${Math.round(ratio * 100)}% da vida restaurada.` };
  }

  /** Casa nível 3: +10% ATQ por 2 min; nível 7: até o fim do dia. */
  applyWellRested() {
    if (!this.camp.unlocked('house', 'wellRested')) return;
    if (this.camp.unlocked('house', 'wellRestedAllDay')) {
      this.buffs.apply('wellRested', { untilDay: this.dayNight.dayCount });
    } else {
      this.buffs.apply('wellRested', { durationMs: BUILDING_DEFS.house.wellRestedBuff.durationMs });
    }
    this.player.recalculateEquipment(this.camp.equipment);
  }

  /** Efeitos ao acordar: Bem Descansado e, na Casa nível 8, a refeição da cozinheira. */
  applyWakeUp() {
    this.applyWellRested();
    if (this.camp.unlocked('house', 'cook')) {
      const meal = BUILDING_DEFS.house.mealBuff;
      this.buffs.apply('meal', { durationMs: meal.durationMs });
      this.camp.store({ food: meal.food });
      return ' A cozinheira preparou uma refeição.';
    }
    return '';
  }

  canSleepNow() {
    if (this.raid?.active || this.raid?.warning) return 'Não dá para dormir durante um ataque ao acampamento!';
    if (!this.camp.unlocked('house', 'sleep')) return 'Melhore a Casa para o nível 2 para dormir e pular a noite.';
    return null;
  }

  sleepAtHouse() {
    if (!this.camp.isNear(this.player.x, this.player.y)) {
      return { ok: false, message: 'Entre no acampamento para dormir.' };
    }
    const blocked = this.canSleepNow();
    if (blocked) return { ok: false, message: blocked };
    if (this.restTimer) {
      this.restTimer.remove(false);
      this.restTimer = null;
    }
    this.restState = null;
    this.dayNight.skipToNextDay();
    this.enemyDirector.clearNightEnemies();
    this.handleDayAdvance(this.dayNight.dayCount);
    this.world.setNight(false);
    this.harvestStructures.setNight(false);
    this.lastPhase = 'day';
    this.warningTriggered = false;
    this.player.health = this.player.maxHealth;
    this.player.stamina = 100;
    this.player.invulnerable = 1000;
    const extra = this.applyWakeUp();
    this.audio.playDawn();
    return { ok: true, message: `Você dormiu. Dia ${this.dayNight.dayCount} começou e o progresso foi salvo.${extra}` };
  }

  chooseDailyBuff(type) {
    const camp = this.camp;
    if (!camp.unlocked('house', 'dailyBuff')) return { ok: false, message: 'O buff diário exige Casa nível 10.' };
    const day = this.dayNight.dayCount;
    if (camp.dailyBuffDay === day) return { ok: false, message: 'Você já escolheu o buff de hoje.' };
    const buffId = DAILY_BUFF_IDS[type];
    if (!buffId) return { ok: false, message: 'Buff desconhecido.' };
    camp.dailyBuffDay = day;
    this.buffs.apply(buffId, { untilDay: day });
    this.player.recalculateEquipment(camp.equipment);
    return { ok: true, message: `Buff do dia: ${BUILDING_DEFS.house.dailyBuffs[type].description}` };
  }

  recoverAtCamp() {
    this.player.heal(this.player.maxHealth);
    this.player.stamina = 100;
    this.effects.spawnHeal(this.player.x, this.player.y - 8);
    if (this.camp.unlocked('campfire', 'warmth')) {
      this.buffs.apply('warmth', { durationMs: BUILDING_DEFS.campfire.warmthBuff.durationMs });
      this.player.recalculateEquipment(this.camp.equipment);
    }
    if (this.camp.questKills >= 5 && !this.camp.questClaimed) {
      this.camp.questClaimed = true;
      const reward = this.inventory.addBundle({ food: 8, herbs: 2 });
      const rewardStorage = this.camp.store(reward.remaining);
      if (Object.keys(rewardStorage.remaining).length > 0) {
        this.deathBackpacks.create(this.player.x, this.player.y, rewardStorage.remaining);
      }
      if (Object.keys(reward.remaining).length > 0) return INVENTORY_CONFIG.fullMessage;
      return 'Missão concluída! Recompensa: 8 comidas e 2 ervas.';
    }
    return this.camp.unlocked('campfire', 'warmth')
      ? 'Descansou e salvou. Calor da Fogueira: +10% ATQ por 3 min.'
      : 'Descansou, recuperou a vida e salvou o jogo.';
  }

  restAtCamp() {
    if (!this.camp.isNear(this.player.x, this.player.y)) {
      this.ui.showMessage('Só é possível descansar junto à fogueira.');
      return;
    }
    const phase = this.dayNight.getState().phase;
    if ((phase === 'night' || phase === 'dawn') && !this.canSleepNow()) {
      this.sleepAtCamp();
      return;
    }
    this.ui.showMessage(this.recoverAtCamp());
    this.save();
  }

  sleepAtCamp() {
    if (!this.camp.isNear(this.player.x, this.player.y)) {
      this.ui.showMessage('Só é possível dormir junto à fogueira ou à casa.');
      return { ok: false, message: 'Só é possível dormir junto à fogueira ou à casa.' };
    }
    return this.doSleep('acampamento');
  }

  /** Dormir numa cama de vilarejo (interação da feature 'bed'). Cura e avança para o amanhecer. */
  sleepAtBed(village) {
    const place = village?.name ?? 'vilarejo';
    const result = this.doSleep(place);
    if (result.ok && village) this.world.discovered?.add?.(`vila:${village.id}`);
    return result;
  }

  /** Lógica comum de dormir: valida fase/perigos, pula a noite, cura e salva. */
  doSleep(place) {
    const phase = this.dayNight.getState().phase;
    if (phase !== 'night' && phase !== 'dawn') {
      this.ui.showMessage('Você só pode pular a noite depois que ela começar.');
      return { ok: false, message: 'Você só pode pular a noite depois que ela começar.' };
    }
    const blocked = this.canSleepNow();
    if (blocked) {
      this.ui.showMessage(blocked);
      return { ok: false, message: blocked };
    }
    this.dayNight.skipNight();
    this.enemyDirector.clearNightEnemies();
    this.sleptJustNow = true; // evita aviso duplo de clima (o doSleep já mostra na própria mensagem)
    this.handleDayAdvance(this.dayNight.dayCount);
    this.sleptJustNow = false;
    this.world.setNight(false);
    this.harvestStructures.setNight(false);
    this.lastPhase = 'day';
    this.warningTriggered = false;
    this.player.invulnerable = 1000;
    const recoveryMessage = this.recoverAtCamp();
    const extra = this.applyWakeUp();
    this.audio.playDawn();
    // Clima previsto para o novo dia na região atual.
    const todayWeather = weatherAt(this.regionWorld.currentRegion(), this.timeState);
    const weatherLabel = { clear: 'céu limpo ☀️', rain: 'chuva 🌧️', snow: 'neve ❄️', dust: 'poeira 🌪️', ash: 'cinzas 🌋' }[todayWeather] ?? todayWeather;
    const message = `Você dormiu até amanhecer no ${place}. Dia ${this.dayNight.dayCount} começou (${weatherLabel}). ${recoveryMessage}${extra}`;
    this.ui.showMessage(message);
    this.save();
    return { ok: true, message };
  }

  // ---------- Efeitos contínuos do acampamento ----------

  updateFarm(delta) {
    const produced = this.farm.update(Date.now(), delta, {
      efficiency: this.camp.efficiency('farm'),
      raining: this.isRaining,
      store: (bundle) => this.camp.store(bundle),
      canStore: (bundle) => this.camp.storageCanAccept(bundle)
    });
    if (!produced) return;
    const parts = [];
    if (produced.barn > 0) parts.push(`+${produced.barn} comida no celeiro`);
    if (Object.keys(produced.storage).length > 0) parts.push(`${formatGain(produced.storage)} no armazém`);
    const now = this.time.now;
    if (now - (this.lastFarmMessageAt ?? -Infinity) > 8000) {
      this.lastFarmMessageAt = now;
      this.ui.showMessage(`Fazenda • ${parts.join(' • ')}`);
    }
    this.farmSaveTimer = (this.farmSaveTimer ?? 0) + 1;
    if (this.farmSaveTimer >= 10) {
      this.farmSaveTimer = 0;
      this.save();
    }
  }

  /** Cura da Fogueira (nível 2+) e da refeição; dano em inimigos dentro do fogo (nível 6+). */
  updateCampEffects(delta) {
    const seconds = delta / 1000;
    const distance = Phaser.Math.Distance.Between(this.player.x, this.player.y, this.camp.x, this.camp.y);
    let regen = this.buffs.effects.regenPerSecond;
    if (distance < this.camp.protectRadius) regen += this.camp.campfireRegen;
    if (regen > 0 && this.player.health > 0 && this.player.health < this.player.maxHealth) {
      this.player.heal(regen * seconds);
    }
  }

  updateEnemyStatus(delta) {
    const camp = this.camp;
    const radius = camp.protectRadius;
    const aura = (camp.stat('campfire', 'auraDamagePerSecond') ?? 0) * (camp.efficiency('campfire') > 0 ? 1 : 0);
    const flames = this.raid?.active ? (camp.stat('campfire', 'raidFlameDamagePerSecond') ?? 0) * (camp.efficiency('campfire') > 0 ? 1 : 0) : 0;
    this.auraTimer = (this.auraTimer ?? 0) + delta;
    const auraTick = this.auraTimer >= 1000;
    if (auraTick) this.auraTimer -= 1000;
    for (const enemy of [...this.enemies]) {
      if (!enemy.active || enemy.dead) continue;
      const burn = enemy.tickStatus?.(delta) ?? 0;
      if (burn > 0 && this.damageEnemy(enemy, burn, { color: '#ffb066' })) continue;
      if (auraTick && (aura + flames) > 0 &&
          Phaser.Math.Distance.Between(enemy.x, enemy.y, camp.x, camp.y) < radius) {
        this.damageEnemy(enemy, aura + flames, { color: '#ffcf6b' });
      }
    }
  }

  onPlayerDamaged() {
    const equipment = this.camp.equipment;
    const brokeArmor = equipment.wear('armor');
    const brokeShield = equipment.wear('shield');
    if (brokeArmor || brokeShield) {
      this.player.recalculateEquipment(equipment);
      this.ui.showMessage(`${brokeArmor ? 'Sua armadura' : 'Seu escudo'} quebrou! Repare no Ferreiro (nível 4).`);
    }
  }

  /** Recomeçar do zero (engrenagem): apaga o progresso e recarrega o jogo. */
  restartFromScratch() {
    // Sem isso, o save automático ao fechar a página gravaria o jogo antigo de volta.
    this.skipSave = true;
    clearAllSaves();
    window.location.reload();
  }

  restartFromLastSave() {
    this.gameOverRoot.hidden = true;
    this.skipSave = true;
    this.raidRetry = this.raid?.restoreSnapshot?.();
    this.scene.restart();
  }

  buildSaveSnapshot() {
    return {
      mapRevision: MAP_REVISION,
      realm: this.realm,
      frontier: this.frontier,
      life: this.life,
      training: this.training,
      inventory: this.inventory.serialize(),
      player: {
        health: this.player.health, maxHealth: this.player.maxHealth,
        attack: this.player.attack, defense: this.player.defense,
        baseAttack: this.player.baseAttack, baseDefense: this.player.baseDefense
      },
      progression: this.progression.serialize(),
      skills: this.skills.serialize(),
      economy: this.economy.serialize(),
      boss: this.boss ? this.boss.serialize() : { defeated: true, health: 0 },
      camp: this.camp.serialize(),
      farm: this.farm.serialize(),
      market: this.market.serialize(),
      buffs: this.buffs.serialize(),
      travelers: this.travelers.serialize(),
      raid: this.raid?.serialize?.() ?? this.savedRaid ?? null,
      campaign: this.campaign?.serialize() ?? this.savedCampaign ?? undefined,
      sideQuests: this.sideQuests?.serialize?.(),
      time: {
        cycleTime: this.dayNight.cycleTime,
        dayCount: this.dayNight.dayCount
      },
      deathBackpacks: this.deathBackpacks.serialize(),
      harvestStructures: this.harvestStructures.serialize(),
      fog: this.world.serializeFog(),
      waypoint: this.waypoint ? { ...this.waypoint } : null,
      runeDay: this.runeDay ?? 0,
      regions: this.regionWorld?.serialize(),
      bestiary: this.bestiary?.serialize(),
      gear: this.gear?.serialize(),
      hunts: this.hunts?.serialize(),
      invasion: this.invasion?.serialize(),
      xpBoost: this.xpBoost?.serialize(),
      companions: this.companions?.serialize(),
      achievements: this.achievements?.serialize(),
      arena: this.arena?.serialize(),
      curiosities: this.curiosities?.serialize(),
      waylights: this.waylights?.serialize(),
      incidents: this.incidents?.serialize(),
      activeSkills: this.activeSkills?.serialize?.(),
      hero: { gender: this.heroGender }
    };
  }

  save(prepared) {
    if (!this.inventory || !this.player || !this.camp || this.skipSave || this.heroChoice?.isOpen) return;
    const snapshot = prepared ?? this.buildSaveSnapshot();
    const saved=!this.storageBlocked && saveGame(snapshot);
    this.unsavedSnapshot=saved?null:snapshot;
    showSaveStatus(this,saved);
    if (saved) this.lan?.link?.schedule();
    return saved;
  }

  // ========== EVENTOS AMBIENTAIS VISUAIS ==========

  /** Atualiza eclipse, cardume e meteoro — chamado só no overworld sem pausa. */
  updateAmbientEvents(delta) {
    const cam = this.cameras.main;
    const region = this.regionWorld?.currentRegion?.();
    const isNight = this.timeState?.isNight;

    // --- Cardume de pássaros (de dia, regiões abertas) ---
    this.ambientBirdMs -= delta;
    if (this.ambientBirdMs <= 0) {
      this.ambientBirdMs = 90_000 + Math.random() * 120_000;
      if (!isNight && ['vale', 'floresta', 'praia', 'areia', 'antiga', 'outono', 'canion', 'cristal', 'brumas'].includes(region)) this.spawnBirdFlock();
    }
    if (this.activeBirdFlock) {
      const flock = this.activeBirdFlock;
      flock.x += flock.speed * (delta / 1000);
      let anyVisible = false;
      for (const b of flock.birds) {
        b.sprite.x = flock.x + b.ox;
        b.sprite.y = flock.baseY + b.oy + Math.sin((flock.x + b.ox) * 0.02) * 6;
        if (b.sprite.x > cam.scrollX - 60 && b.sprite.x < cam.scrollX + cam.width + 60) anyVisible = true;
      }
      if (!anyVisible) {
        for (const b of flock.birds) b.sprite.destroy();
        this.activeBirdFlock = null;
      }
    }

    // --- Meteoro (à noite) ---
    this.ambientMeteorMs -= delta;
    if (this.ambientMeteorMs <= 0) {
      this.ambientMeteorMs = 150_000 + Math.random() * 240_000;
      if (isNight) this.spawnMeteor();
    }
    if (this.activeMeteorSprite) {
      const m = this.activeMeteorSprite;
      m.x += m.vx * (delta / 1000);
      m.y += m.vy * (delta / 1000);
      m.sprite.setPosition(m.x, m.y).setRotation(Math.atan2(m.vy, m.vx));
      if (m.x < cam.scrollX - 100 || m.x > cam.scrollX + cam.width + 100 || m.y > cam.scrollY + cam.height + 100) {
        m.sprite.destroy();
        this.activeMeteorSprite = null;
      }
    }

    // --- Eclipse solar (de dia, raro) ---
    this.ambientEclipseMs -= delta;
    if (this.ambientEclipseMs <= 0) {
      this.ambientEclipseMs = 420_000 + Math.random() * 480_000;
      if (!isNight) this.spawnEclipse();
    }
    if (this.eclipseOverlay) {
      this.eclipseT += delta;
      const progress = this.eclipseT / 12_000;
      let dark = 0;
      if (progress < 0.3) dark = (progress / 0.3) * 0.55;
      else if (progress < 0.7) dark = 0.55;
      else dark = 0.55 * Math.max(0, 1 - (progress - 0.7) / 0.3);
      this.eclipseOverlay.setFillStyle(0x080818, dark);
      // Segue a câmera cobrindo também os cantos rotacionados.
      const diag = Math.ceil(Math.hypot(cam.width, cam.height) / (cam.zoom || 1)) + 8;
      this.eclipseOverlay.setPosition(cam.midPoint.x, cam.midPoint.y);
      this.eclipseOverlay.setSize(diag, diag);
      if (progress >= 1) {
        this.eclipseOverlay.destroy();
        this.eclipseOverlay = null;
        this.ui?.showMessage('☀️ O eclipse passou...');
      }
    }
  }

  spawnBirdFlock() {
    const cam = this.cameras.main;
    const key = this.ensureBirdTexture();
    const count = 5 + Math.floor(Math.random() * 6);
    const fromLeft = Math.random() < 0.5;
    const baseY = cam.scrollY + 30 + Math.random() * 120;
    const startX = fromLeft ? cam.scrollX - 40 : cam.scrollX + cam.width + 40;
    const birds = [];
    for (let i = 0; i < count; i += 1) {
      const sprite = this.add.image(0, 0, key)
        .setDepth(OVERLAY_DEPTH + 4200)
        .setScale(1.6)
        .setFlipX(!fromLeft);
      this.hudCamera?.ignore(sprite);
      birds.push({ sprite, ox: (fromLeft ? -1 : 1) * (i * 22 + Math.random() * 10), oy: (Math.random() - 0.5) * 30 });
    }
    this.activeBirdFlock = { birds, x: startX, baseY, speed: (fromLeft ? 1 : -1) * (120 + Math.random() * 60) };
  }

  ensureBirdTexture() {
    const key = 'ambient-bird';
    if (this.textures.exists(key)) return key;
    const px = new PixelCanvas(8, 5);
    px.line(1, 2, 4, 0, '#1a1020');
    px.line(4, 0, 7, 2, '#1a1020');
    px.pixel(3, 2, '#1a1020');
    px.pixel(4, 2, '#1a1020');
    const canvas = document.createElement('canvas');
    canvas.width = 8; canvas.height = 5;
    canvas.getContext('2d').putImageData(new ImageData(px.data, 8, 5), 0, 0);
    this.textures.addCanvas(key, canvas);
    return key;
  }

  spawnMeteor() {
    const cam = this.cameras.main;
    const key = this.ensureMeteorTexture();
    const startX = cam.scrollX + Math.random() * cam.width;
    const startY = cam.scrollY - 20;
    const speed = 400 + Math.random() * 300;
    const dirX = Math.random() < 0.5 ? 1 : -1;
    const sprite = this.add.image(startX, startY, key)
      .setDepth(OVERLAY_DEPTH + 4201)
      .setScale(2);
    sprite.skipBillboard = true;
    this.hudCamera?.ignore(sprite);
    this.activeMeteorSprite = {
      sprite, x: startX, y: startY,
      vx: dirX * speed * 0.6, vy: speed * 0.8
    };
    this.ui?.showMessage('☄️ Um meteoro cruza o céu...');
  }

  ensureMeteorTexture() {
    const key = 'ambient-meteor';
    if (this.textures.exists(key)) return key;
    const px = new PixelCanvas(24, 6);
    const tones = ['#fff8e0', '#ffd060', '#ff9040', '#c05030', '#803020'];
    for (let i = 0; i < 20; i += 1) {
      const t = Math.min(tones.length - 1, Math.floor(i / 4));
      px.pixel(i, 2 + (i % 3 === 0 ? -1 : i % 3 === 1 ? 0 : 1), tones[t]);
    }
    px.pixel(21, 2, '#ffffff');
    px.pixel(22, 2, '#fff8e0');
    px.pixel(23, 2, '#ffd060');
    px.pixel(22, 1, '#fff8e0');
    px.pixel(22, 3, '#ffd060');
    const canvas = document.createElement('canvas');
    canvas.width = 24; canvas.height = 6;
    canvas.getContext('2d').putImageData(new ImageData(px.data, 24, 6), 0, 0);
    this.textures.addCanvas(key, canvas);
    return key;
  }

  spawnEclipse() {
    const cam = this.cameras.main;
    const diag = Math.ceil(Math.hypot(cam.width, cam.height) / (cam.zoom || 1)) + 8;
    this.eclipseOverlay = this.add.rectangle(
      cam.midPoint.x, cam.midPoint.y,
      diag, diag, 0x080818, 0
    ).setScrollFactor(1).setDepth(OVERLAY_DEPTH + 4500);
    this.eclipseOverlay.skipBillboard = true;
    this.hudCamera?.ignore(this.eclipseOverlay);
    this.eclipseT = 0;
    this.ui?.showMessage('🌑 ECLIPSE SOLAR! O dia escurece por alguns segundos...');
    this.audio?.playRoar?.();
  }

  // ========== MODO FOTO EXPANDIDO ==========

  /** Avança o filtro do modo foto: none → bw → sepia → vignette → frame → none. */
  cyclePhotoFilter() {
    const order = ['none', 'bw', 'sepia', 'vignette', 'frame'];
    const idx = order.indexOf(this.photoFilter);
    this.photoFilter = order[(idx + 1) % order.length];
    this.applyPhotoFilter();
    const labels = { none: 'Normal', bw: 'Preto e branco', sepia: 'Sépia', vignette: 'Vinheta', frame: 'Moldura' };
    this.ui?.showMessage(`📷 Filtro: ${labels[this.photoFilter]}`);
  }

  applyPhotoFilter() {
    const canvas = this.game.canvas;
    if (!canvas) return;
    switch (this.photoFilter) {
      case 'bw': canvas.style.filter = 'grayscale(1) contrast(1.1)'; break;
      case 'sepia': canvas.style.filter = 'sepia(0.7) contrast(1.05)'; break;
      case 'vignette': canvas.style.filter = 'brightness(0.95) contrast(1.1)'; break;
      case 'frame': canvas.style.filter = 'contrast(1.05) saturate(1.1)'; break;
      default: canvas.style.filter = '';
    }
    // Moldura: adiciona uma borda decorativa no modo foto.
    const game = document.getElementById('game');
    if (game) {
      if (this.photoFilter === 'frame' && this.photoMode) {
        game.style.border = '12px solid #2a1a0e';
        game.style.boxShadow = 'inset 0 0 0 2px #e8c779, 0 0 40px rgba(0,0,0,0.8)';
      } else {
        game.style.border = '';
        game.style.boxShadow = '';
      }
    }
  }
}

function formatGain(bundle = {}) {
  return Object.entries(bundle)
    .map(([type, amount]) => `+${amount} ${RESOURCE_TYPES[type]?.label.toLowerCase() ?? type}`)
    .join(', ');
}

function FARM_CROP_COST(crop) {
  return FARM_CROPS[crop]?.cost ?? { seeds: 1 };
}
