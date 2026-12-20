import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SAVE_KEY_V2, SAVE_KEY_PRE_RAID, loadSaveDetailed, saveGame,
  savePreRaidSnapshot, restorePreRaidSnapshot
} from '../src/game/save.js';
import { MAP_REVISION } from '../src/game/worldMigration.js';
import { CampaignState } from '../src/game/CampaignState.js';
import { detectTouchMode } from '../src/game/TouchControls.js';
import { recoveryOptions } from '../src/game/Recovery.js';

function installStorage(t, descriptor) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, ...descriptor });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
    else delete globalThis.localStorage;
  });
}

test('raid retries use this attack even if only the main save fits', t => {
  const older = JSON.stringify({ progression: { level: 10 } });
  const slots = new Map([[SAVE_KEY_PRE_RAID, older]]);
  installStorage(t, {value: {
    getItem: key => slots.get(key) ?? null,
    setItem(key, value) {
      if (key === SAVE_KEY_PRE_RAID) throw new Error('quota');
      slots.set(key, value);
    }
  }});
  const state = { mapRevision: MAP_REVISION, progression: {level: 35}, camp: {durability: {wall: 42}} };
  const checkpoint = JSON.stringify(state);
  assert.ok(saveGame(state));
  assert.equal(savePreRaidSnapshot(checkpoint), false);
  state.camp.durability.wall = 0;
  const retry = restorePreRaidSnapshot(checkpoint);
  assert.equal(retry.progression.level, 35);
  assert.equal(retry.camp.durability.wall, 100);
  assert.equal(restorePreRaidSnapshot(null), null);
  assert.equal(slots.get(SAVE_KEY_PRE_RAID), older);
  assert.equal(loadSaveDetailed().data.progression.level, 35);
});

test('blocked site data does not stop touch controls or initialization', t => {
  const blocked = { get() { throw new Error('Access denied'); } };
  installStorage(t, blocked);
  const win = Object.defineProperty({matchMedia: () => ({matches:true})}, 'localStorage', blocked);
  assert.equal(detectTouchMode(win).enabled, true);
  assert.equal(loadSaveDetailed().storageBlocked, true);
  assert.equal(saveGame({mapRevision: MAP_REVISION}), false);
});

test('storage can be accessible while reads are forbidden', t => {
  installStorage(t, {value: {getItem() { throw new Error('Access denied'); }}});
  assert.equal(loadSaveDetailed().storageBlocked, true);
});

test('future saves and maps are protected without being marked corrupt', t => {
  let raw;
  const writes = [];
  const store = {getItem: () => raw, setItem: key => writes.push(key)};
  installStorage(t, {value: store});
  for (const future of [{version:3}, {version:2, mapRevision:MAP_REVISION+1}]) {
    raw = JSON.stringify({...future, progression: {level:42}});
    const result = loadSaveDetailed();
    assert.equal(result.incompatible, true);
    assert.equal(result.raw, raw);
    assert.equal(saveGame({mapRevision: MAP_REVISION}), false);
    assert.deepEqual(recoveryOptions(store), []);
  }
  assert.deepEqual(writes, []);
});

test('campaign sources keep independent daily stock across reloads and site recreation', () => {
  const state = new CampaignState();
  state.sourceStock('mina-abandonada', 1, 4).usesLeft = 0;
  state.sourceStock('poco', 1, 8).usesLeft = 3;
  const loaded = new CampaignState(state.serialize());
  assert.equal(loaded.sourceStock('mina-abandonada', 1, 4).usesLeft, 0);
  assert.equal(loaded.sourceStock('poco', 1, 8).usesLeft, 3);
  assert.equal(loaded.sourceStock('mina-abandonada', 2, 4).usesLeft, 4);
  loaded.sourceStock('mina-abandonada', 2, 4).usesLeft--;
  assert.equal(loaded.sourceStock('mina-abandonada', 2, 4).usesLeft, 3);
  assert.equal(loaded.sourceStock('poco', 4, 8).usesLeft, 8);
});
