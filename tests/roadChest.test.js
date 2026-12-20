import test from 'node:test';
import assert from 'node:assert/strict';
import { DeathBackpackManager } from '../src/game/DeathBackpack.js';
import { Inventory } from '../src/game/Inventory.js';

// Apenas a renderização é simulada. O inventário e a coleta são os do jogo.
const sprite = () => ({
  setBlendMode() { return this; }, setAlpha() { return this; },
  setDepth() { return this; }, setTint() { return this; },
  setScale() { return this; }, setOrigin() { return this; },
  setVisible() { return this; }, destroy() {}
});
const scene = {
  add: { image: sprite, text: sprite },
  textures: { exists: () => true },
  tweens: { add() {}, killTweensOf() {} }
};

test('a stranded road chest from 1.15.1 pays once and keeps the backpack at 8/24', () => {
  const old = {id:'death-bag-2', x:120, y:80, items:{coins:43}, coins:0, kind:'backpack'};
  const inv = new Inventory({items:{wood:3, iron:2, food:12, stone:2, silk:1, herbs:1, leather:1, bone:1}});
  const before = inv.serialize();
  const migrated = new DeathBackpackManager(scene, [old]).serialize();
  assert.equal(migrated[0].kind, 'chest');
  assert.deepEqual(migrated[0].items, {});
  const ground = new DeathBackpackManager(scene, migrated);
  const result = ground.collect(ground.nearest(120,80), inv);
  assert.equal(result.coins, 43);
  assert.equal(result.complete, true);
  assert.equal(inv.usedSlots, 8);
  assert.deepEqual(inv.serialize(), before);
  assert.deepEqual(ground.serialize(), []);
});

test('a chest pays coins with a full backpack and keeps only unclaimed materials on reload', () => {
  const inv = new Inventory({items:{wood:1000}}, {maxSlots:1});
  const ground = new DeathBackpackManager(scene);
  const chest = ground.create(10, 20, {iron:2}, null, {kind:'chest', coins:50});
  const first = ground.collect(chest, inv);
  assert.equal(first.coins, 50);
  assert.deepEqual(first.remaining, {iron:2});
  const loaded = new DeathBackpackManager(scene, ground.serialize());
  inv.remove({wood:1000});
  const second = loaded.collect(loaded.nearest(10,20), inv);
  assert.equal(second.coins, 0);
  assert.deepEqual(second.accepted, {iron:2});
  assert.equal(second.complete, true);
});

test('ordinary lost items stay a backpack and coins alone never require a slot', () => {
  const inv = new Inventory({items:{wood:1000}}, {maxSlots:1});
  const ground = new DeathBackpackManager(scene);
  const bag = ground.create(10, 20, {herbs:1});
  const chest = ground.create(30, 40, {}, null, {kind:'chest', coins:68});
  assert.equal(ground.collect(chest, inv).coins, 68);
  assert.equal(ground.backpacks.length, 1);
  assert.equal(bag.kind, 'backpack');
  assert.deepEqual(bag.items, {herbs:1});
});
