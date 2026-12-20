import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import { resolveInitialRenderMode } from '../src/game/World3DRenderer.js';
import { paintTerrainWindow } from '../src/game/TerrainWindow.js';

test('mobile launches in 2D, desktop in 3D, and explicit selections take precedence', () => {
  const prefs = value => ({getItem:()=>value});
  assert.equal(resolveInitialRenderMode('',prefs(null),true),'2d');
  assert.equal(resolveInitialRenderMode('',prefs(null),false),'3d');
  assert.equal(resolveInitialRenderMode('',prefs('3d'),true),'3d');
  assert.equal(resolveInitialRenderMode('?mode=2d&gfx=low',prefs('3d'),true),'2d');
  assert.equal(resolveInitialRenderMode('?mode=3d',prefs(null),true),'3d');
  assert.equal(resolveInitialRenderMode('',{getItem(){throw Error();}},true),'2d');
});

test('mobile atlas preserves every index with a quarter of the decoded pixel count',()=>{
  const read = name=>readFileSync('public/assets/tiles/terrain-'+name);
  const {columns,tile,index}=JSON.parse(read('sheet.json'));
  const mobile=PNG.sync.read(read('mobile.png'));
  assert.equal(mobile.width,columns*tile/2);
  assert.ok(mobile.height <= 2048);
  assert.ok(Math.max(...Object.values(index)) < columns*mobile.height/(tile/2));
  const source=PNG.sync.read(read('sheet.png'));
  assert.equal(mobile.data.length,source.data.length/4);
  for (const id of Object.values(index)) {
    const offset=(Math.floor(id/columns)*mobile.width+id%columns)*tile/2;
    assert.equal(mobile.data.readUInt32LE(4*offset),source.data.readUInt32LE(4*(Math.floor(offset/mobile.width)*2*source.width+2*(offset%mobile.width))));
  }
});

test('the mobile window reuses each frame, grows for busy regions and preserves global IDs',()=>{
  const calls=[];
  const atlas={width:96,height:48,context:{clearRect(){},drawImage(...args){calls.push(args.slice(1));}},
    setSize(w,h){this.height=h;},refresh(){}};
  const cache={atlas,tileset:{firstgid:100,columns:2,texCoordinates:Array.from({length:5},()=>({}))},sourceTile:24,ids:new Set()};
  const grid={cols:3,ground:[1,100,103,101,100,104],overlay:[0,0,0,102,0,0],overlay2:[0,0,0,0,0,0]};
  paintTerrainWindow(cache,grid,0,0,2,48);
  assert.equal(calls.length,3);
  assert.equal(atlas.height,96);
  assert.deepEqual(calls[2],[0,24,24,24,0,48,48,48]);
  paintTerrainWindow(cache,grid,1,0,2,48);
  assert.deepEqual([...cache.ids],[0,3,4]);
  assert.equal(grid.ground[5],104);
  assert.deepEqual(cache.tileset.texCoordinates[4],{x:0,y:48});
});
