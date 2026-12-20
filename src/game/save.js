import { migrateLegacyDayTime } from './DayNightCycle.js';
import { INVENTORY_CONFIG, restoredSlots } from './config.js';

// A primeira partida conserva todas as chaves anteriores, inclusive migração e backups.
const suffix = new URLSearchParams(globalThis.location?.search).get('partida') === '2' ? '-partida2' : '';
export const SAVE_VERSION = 2;
export const SAVE_KEY_V1 = 'brumavale-save-v1' + suffix;
export const SAVE_KEY_V2 = 'lendas-save-v2' + suffix;
export const SYNC_COPY = 'lendas-sync-copy' + suffix;
export const SYNC_PREVIOUS = 'lendas-sync-previous' + suffix;
export const SAVE_KEY_BEFORE_CENTER = 'lendas-antes-do-vale-central' + suffix;
export const SAVE_KEY_CORRUPT = 'lendas-save-v2-corrupt' + suffix;
// Cópia do save feita no início de um ataque ao acampamento; usada no "recomeçar" após a derrota.
export const SAVE_KEY_PRE_RAID = 'lendas-save-v2-pre-raid' + suffix;
// Chave usada quando o jogo ainda se chamava Brumavale; lida só se a nova não existir.
export const LEGACY_SAVE_KEY_V2 = 'brumavale-save-v2' + suffix;

const storageAvailable = () => typeof localStorage !== 'undefined';

export function migrateV1ToV2(data = {}) {
  const legacyTime = Number(data.dayTime);
  const cycleTime = Number.isFinite(legacyTime)
    ? migrateLegacyDayTime(legacyTime)
    : migrateLegacyDayTime(8 / 24);
  return {
    version: SAVE_VERSION,
    savedAt: new Date().toISOString(),
    time: {
      cycleTime,
      dayCount: 1
    },
    inventory: data.inventory ?? {
      capacityVersion: INVENTORY_CONFIG.capacityVersion,
      maxSlots: INVENTORY_CONFIG.maxSlots,
      unitsPerSlot: INVENTORY_CONFIG.unitsPerSlot,
      items: {}
    },
    player: data.player ?? { health: 100, maxHealth: 100, attack: 12, defense: 0 },
    progression: data.progression ?? {},
    skills: (data.skills && typeof data.skills === 'object') ? data.skills : {},
    economy: data.economy ?? {},
    boss: data.boss ?? {},
    camp: data.camp ?? { levels: {}, questKills: 0, questClaimed: false, crafted: {}, storage: {} },
    farm: data.farm ?? { plots: [], animals: {} },
    market: data.market ?? { day: 1, offers: [] },
    deathBackpacks: Array.isArray(data.deathBackpacks) ? data.deathBackpacks : [],
    harvestStructures: Array.isArray(data.harvestStructures) ? data.harvestStructures : [],
    fog: Array.isArray(data.fog) ? data.fog : [],
    waypoint: (data.waypoint && Number.isFinite(data.waypoint.x) && Number.isFinite(data.waypoint.y)) ? { x: data.waypoint.x, y: data.waypoint.y } : null
  };
}

export function migrateSave(data = {}) {
  const version = Number(data.version) || 1;
  if (version > SAVE_VERSION) {
    throw new Error(`Save versão ${version} é mais recente que a versão suportada (${SAVE_VERSION}).`);
  }
  if (version === SAVE_VERSION) {
    const cycleTime = Number(data.time?.cycleTime);
    const dayCount = Number(data.time?.dayCount);
    return {
      ...data,
      version: SAVE_VERSION,
      savedAt: data.savedAt ?? new Date().toISOString(),
      time: {
        cycleTime: Number.isFinite(cycleTime) ? cycleTime : migrateLegacyDayTime(8 / 24),
        dayCount: Number.isFinite(dayCount) ? Math.max(1, Math.floor(dayCount)) : 1
      },
      inventory: {
        ...(data.inventory ?? {}),
        capacityVersion: INVENTORY_CONFIG.capacityVersion,
        maxSlots: restoredSlots(data.inventory ?? {}, data.camp?.inventoryLevel),
        unitsPerSlot: INVENTORY_CONFIG.unitsPerSlot,
        items: data.inventory?.items ?? {}
      },
      progression: data.progression ?? {},
      skills: (data.skills && typeof data.skills === 'object') ? data.skills : {},
      economy: data.economy ?? {},
      boss: data.boss ?? {},
      camp: {
        ...(data.camp ?? {}),
        levels: data.camp?.levels ?? {},
        crafted: data.camp?.crafted ?? {},
        storage: data.camp?.storage ?? {}
      },
      farm: data.farm ?? { plots: [], animals: {} },
      market: data.market ?? { day: 1, offers: [] },
      deathBackpacks: Array.isArray(data.deathBackpacks) ? data.deathBackpacks : [],
      harvestStructures: Array.isArray(data.harvestStructures) ? data.harvestStructures : [],
      fog: Array.isArray(data.fog) ? data.fog : [],
      waypoint: (data.waypoint && Number.isFinite(data.waypoint.x) && Number.isFinite(data.waypoint.y)) ? { x: data.waypoint.x, y: data.waypoint.y } : null
    };
  }
  return migrateV1ToV2(data);
}

export function createSaveEnvelope(data = {}) {
  return {
    ...data,
    version: SAVE_VERSION,
    savedAt: new Date().toISOString()
  };
}

export function loadSaveDetailed() {
  if (!storageAvailable()) return { data: null, sourceVersion: null, migrated: false, error: null };

  let rawV2 = localStorage.getItem(SAVE_KEY_V2);
  if (rawV2 === null) {
    rawV2 = localStorage.getItem(LEGACY_SAVE_KEY_V2);
    if (rawV2 !== null) {
      try {
        localStorage.setItem(SAVE_KEY_V2, rawV2);
      } catch {
        // Se a cópia falhar, o save antigo continua sendo lido na próxima vez.
      }
    }
  }
  if (rawV2 !== null) {
    try {
      const parsed = JSON.parse(rawV2);
      const data = migrateSave(parsed);
      return { data, sourceVersion: 2, migrated: false, error: null };
    } catch (error) {
      try {
        localStorage.setItem(SAVE_KEY_CORRUPT, rawV2);
      } catch {
        // A quarentena é best effort; o jogo ainda deve iniciar.
      }
      return { data: null, sourceVersion: 2, migrated: false, error };
    }
  }

  const rawV1 = localStorage.getItem(SAVE_KEY_V1);
  if (rawV1 === null) return { data: null, sourceVersion: null, migrated: false, error: null };
  try {
    const parsed = JSON.parse(rawV1);
    const data = migrateSave(parsed);
    const saved = saveGame(data);
    return { data, sourceVersion: 1, migrated: true, error: saved ? null : new Error('Não foi possível gravar o save migrado.') };
  } catch (error) {
    return { data: null, sourceVersion: 1, migrated: false, error };
  }
}

/** Apaga todos os saves (atual, antigos, cópia antes da invasão e corrompido). As configurações ficam. */
export function clearAllSaves() {
  if (!storageAvailable()) return false;
  for (const key of [SAVE_KEY_V2, SAVE_KEY_V1, LEGACY_SAVE_KEY_V2, SAVE_KEY_PRE_RAID, SAVE_KEY_CORRUPT, SAVE_KEY_BEFORE_CENTER, SYNC_COPY, SYNC_PREVIOUS]) {
    try {
      localStorage.removeItem(key);
    } catch {
      return false;
    }
  }
  return true;
}

export function loadSave() {
  return loadSaveDetailed().data;
}

export function saveGame(data) {
  if (!storageAvailable()) return false;
  try {
    if (data.mapRevision) {
      const original = localStorage.getItem(SAVE_KEY_V2);
      if (original) {
        let previous;
        try { previous = JSON.parse(original); } catch { localStorage.setItem(SAVE_KEY_CORRUPT, original); }
        if (previous?.version > SAVE_VERSION || previous?.mapRevision > data.mapRevision) return false;
        if (previous && !previous.mapRevision && !localStorage.getItem(SAVE_KEY_BEFORE_CENTER)) {
          localStorage.setItem(SAVE_KEY_BEFORE_CENTER, original);
        }
      }
    }
    localStorage.setItem(SAVE_KEY_V2, JSON.stringify(createSaveEnvelope(data)));
    return true;
  } catch (error) {
    console.error('Não foi possível salvar o progresso local.', error);
    return false;
  }
}

export function savePreRaidSnapshot() {
  if (!storageAvailable()) return false;
  const current = localStorage.getItem(SAVE_KEY_V2);
  if (current === null) return false;
  try {
    localStorage.setItem(SAVE_KEY_PRE_RAID, current);
    return true;
  } catch {
    return false;
  }
}

/** Volta ao save de antes do ataque. Sem cópia, mantém o save atual.
 *  Ao recomeçar após a derrota no ataque, o acampamento volta reparado (durability 100):
 *  isso é a regra de jogo (os prédios são reconstruídos) e também elimina a corrida entre
 *  o restore e novos danos durante o scene.restart. */
export function restorePreRaidSnapshot() {
  if (!storageAvailable()) return false;
  const snapshot = localStorage.getItem(SAVE_KEY_PRE_RAID);
  if (snapshot === null) return false;
  try {
    const parsed = JSON.parse(snapshot);
    if (parsed && typeof parsed === 'object') {
      const durability = {};
      for (const key of Object.keys(parsed.camp?.durability ?? {})) durability[key] = 100;
      parsed.camp = { ...(parsed.camp ?? {}), durability };
      localStorage.setItem(SAVE_KEY_V2, JSON.stringify(parsed));
    } else {
      localStorage.setItem(SAVE_KEY_V2, snapshot);
    }
    return true;
  } catch {
    return false;
  }
}
