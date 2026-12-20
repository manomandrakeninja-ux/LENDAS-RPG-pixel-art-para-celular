import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { sampleFrameTime, treeInSight, cameraDistance, groundSpan } from '../src/game/groundView.js';
import { zoomFor } from '../src/game/cameraZoom.js';

test('resolução automática reduz sob carga, ignora pausa e recupera com estabilidade', () => {
  const sample = { elapsed:0,frames:0,fast:0,step:2 };
  const feed = (n,dt) => { for(let i=0;i<n;i++) sampleFrameTime(sample,dt); };
  feed(20,3000);
  assert.equal(sample.step,2);
  feed(150,40);
  assert.equal(sample.step,0);
  feed(370,17);
  assert.equal(sample.step,0);
  feed(700,17);
  assert.equal(sample.step,2);
});

test('copa some entre jogador e câmera e volta atrás do herói, de lado ou fora de alcance', () => {
  assert.ok(treeInSight(0,42,0,350,260));
  assert.ok(treeInSight(-40,0,-350,0,260));
  assert.ok(!treeInSight(0,-20,0,350,260));
  assert.ok(!treeInSight(60,40,0,350,260));
  assert.ok(!treeInSight(0,155,0,350,260));
});

test('chão 3D cobre os quatro cantos em qualquer rotação, zoom e orientação', () => {
  const pitch = 46 * Math.PI / 180;
  for (const [w,h] of [[844,390],[667,375],[390,844],[1366,768],[2560,1080],[932,336]]) {
    const camera = new THREE.PerspectiveCamera(38,w/h,24,3400);
    for (const level of ['near','normal','far','farthest']) {
      const dist = cameraDistance(h,zoomFor(level,w,h),level);
      const half = groundSpan(dist,w/h,pitch,38,128,48) / 2;
      camera.position.set(0, dist*Math.sin(pitch),dist*Math.cos(pitch));
      camera.lookAt(0,16,0);
      camera.updateMatrixWorld();
      for (const x of [-1,1]) for (const y of [-1,1]) {
        const ray = new THREE.Raycaster();
        ray.setFromCamera({x,y},camera);
        const hit = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0,1,0),0),new THREE.Vector3());
        assert.ok(hit.length()+128+32 <= half);
      }
    }
  }
});
