import test from 'node:test';
import assert from 'node:assert/strict';
import { CAMP_POINT, OVERWORLD, VALLEY, TILE, ROADS, ISLAND_TRAILS, DOCKS, dockPosition, BLOCKING, terrainAt, regionAt, REGION_CENTERS } from '../src/data/worldRegions.js';
import { WORLD } from '../src/game/config.js';
import { SITES } from '../src/data/campaign.js';
import { BOSS_CONFIG } from '../src/data/boss.js';
import { MINE_CONFIG } from '../src/data/buildingSystems.js';
import { DUNGEON_CONFIG } from '../src/data/buildings.js';
import { migrateWorld } from '../src/game/worldMigration.js';

test('Vila central, quatro saídas e rede continental contínua', () => {
  assert.deepEqual(CAMP_POINT,{x:OVERWORLD.width/2,y:OVERWORLD.height/2});
  assert.deepEqual(CAMP_POINT,WORLD.camp);
  assert.equal(VALLEY.x + VALLEY.width / 2, CAMP_POINT.x);
  assert.equal(VALLEY.y + VALLEY.height / 2, CAMP_POINT.y);
  for (const p of [...Object.values(SITES),BOSS_CONFIG,MINE_CONFIG,DUNGEON_CONFIG]) assert.equal(regionAt(p.x,p.y),'vale',p.name);
  for (const [region,p] of Object.entries(REGION_CENTERS)) assert.equal(regionAt(p.x,p.y),region);
  const reached = new Set([[CAMP_POINT.x,CAMP_POINT.y].join()]);
  for (const dock of DOCKS.filter(d => d.island)) {
    const { x, y } = dockPosition(dock);
    reached.add([x,y+TILE].join());
  }
  for (const road of [...ROADS,...ISLAND_TRAILS]) {
    assert.ok(reached.has(road.points[0].join()), road.name);
    road.points.forEach((p,i) => {
      reached.add(p.join());
      if (!i) return;
      const [x,y] = road.points[i-1];
      const n = Math.ceil(Math.hypot(p[0]-x,p[1]-y)/12);
      for (let j=0;j<=n;j++) assert.ok(!BLOCKING.has(terrainAt(x+(p[0]-x)*j/n, y+(p[1]-y)*j/n)),road.name);
    });
  }
  const exits = ROADS.filter(r=>r.points[0][0]===CAMP_POINT.x && r.points[0][1]===CAMP_POINT.y);
  assert.equal(new Set(exits.map(r=>Math.atan2(r.points[1][1]-CAMP_POINT.y,r.points[1][0]-CAMP_POINT.x))).size,4);
});

test('save antigo desloca só o Vale, uma vez, sem alterar o original nem o subterrâneo', () => {
  const old = {waypoint:{x:1440,y:1080},deathBackpacks:[{x:1420,y:1100,coins:7},{x:550,y:22000}],fog:[[15,11],[7,280]],
    companions:{waitPoint:{x:1440,y:1080}}, harvestStructures:[{x:2380,y:760,collected:true}]};
  const next = migrateWorld(old);
  assert.deepEqual(next.waypoint,CAMP_POINT);
  assert.deepEqual(next.companions.waitPoint,CAMP_POINT);
  assert.equal(next.deathBackpacks[0].x,CAMP_POINT.x-20);
  assert.equal(next.deathBackpacks[0].coins,7);
  assert.equal(next.harvestStructures[0].x,MINE_CONFIG.x);
  assert.equal(next.harvestStructures[0].collected,true);
  assert.deepEqual(next.deathBackpacks[1],old.deathBackpacks[1]);
  assert.deepEqual(next.fog,[[140,105],[7,280]]);
  assert.equal(old.waypoint.x,1440);
  assert.equal(migrateWorld(next),next);
});
