import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { MobileInstances } from '../src/game/MobileInstances.js';
import { installCanvasTerrain } from '../src/game/CanvasTerrain.js';
import { installWorldFilter } from '../src/game/viewportFilter.js';

test('Canvas reaproveita a imagem mas respeita transparência, zoom, mudança de janela e rotação', t=>{
  const draws = [], tiles = [], released = [];
  let fallback=0;
  const canvas = () => ({
    width:0, height:0,
    getContext:()=>({clearRect(){},drawImage(image){tiles.push(image);}})
  });
  const old = globalThis.document;
  globalThis.document={createElement:canvas};
  t.after(()=>{ if (old) globalThis.document=old; else delete globalThis.document; });
  const ctx = {save(){},restore(){},translate(){},setTransform(){},drawImage(...args){draws.push(args);},
    getTransform:()=>({a:0.75,d:0.75,e:0.49,f:0.75})};
  function layer(name){
    const set = {image:{getSourceImage:()=>name},getTileTextureCoordinates:()=>({x:0,y:0})};
    const data = Array.from({length:64},()=>Array(64).fill({index:1}));
    return {visible:true,alpha:1,scaleX:1,scaleY:1,gidMap:[null,set],
      layer:{data,width:64,height:64},renderCanvas(){fallback++;}};
  }
  const world={scene:{events:{once(name,fn){released.push(fn);}}},winCol0:0,winRow0:0,
    groundLayer:layer('chão'),overlayLayer2:layer('detalhe'),overlayLayer:layer('topo')};
  const camera={rotation:0,alpha:1,worldView:{left:0,top:0,right:450,bottom:320}};
  installCanvasTerrain(world,48);
  const render=()=>{
    for(const l of [world.groundLayer,world.overlayLayer2,world.overlayLayer]){
      if(l.visible)l.renderCanvas({currentContext:ctx},l,camera);
    }
  };
  render();
  assert.equal(tiles.length,2*3*64);
  assert.deepEqual([tiles[0],tiles[64],tiles[128]],['chão','detalhe','topo']);
  assert.equal(draws[0][1]+draws[0][3],draws[1][1]);
  assert.equal(draws[0][2],1);
  render();
  assert.equal(tiles.length,2*3*64);
  world.overlayLayer.visible=false;
  render();
  assert.equal(tiles.length,2*5*64);
  world.winCol0=3;
  render();
  assert.equal(tiles.length,2*5*64+5*8*2);
  camera.rotation=Math.PI/3;
  render();
  assert.equal(fallback,2);
  released[0]();
  assert.equal(draws[0][0].width,0);
});

test('O filtro da HUD respeita a câmera, as regras de visibilidade e o encerramento da cena',()=>{
  let reset;
  const original=()=>['original'];
  const scene={cameras:{getVisibleChildren:original},hudCamera:{id:2},events:{once(k,fn){reset=fn;}}};
  installWorldFilter(scene);
  const shown={cameraFilter:1,willRender:()=>true};
  const ignored={cameraFilter:2,willRender(){throw Error('Ignorado pela HUD');}};
  assert.deepEqual(scene.cameras.getVisibleChildren([ignored,shown,{willRender:()=>false}],scene.hudCamera),[shown]);
  assert.deepEqual(scene.cameras.getVisibleChildren([],{}),['original']);
  reset();
  assert.equal(scene.cameras.getVisibleChildren,original);
});

test('Instâncias preservam posição, cores, sombras e seleção após o desenho e em falhas',()=>{
  const scene=new THREE.Scene(), camera=new THREE.PerspectiveCamera(55,1,0.1,200);
  const instances=new MobileInstances(THREE,scene);
  const root=new THREE.Group();
  root.position.set(0,1,-20);
  scene.add(root);
  const geometry=new THREE.BoxGeometry();
  const objects=[0xff0000,0x00ff00,0x0000ff,0xffffff].map((color,i)=>{
    const obj=new THREE.Mesh(geometry,new THREE.MeshLambertMaterial({color,transparent:i===3}));
    obj.castShadow=true;
    obj.position.x=i;
    root.add(obj);
    return obj;
  });
  const renderer={render(){
    const batch=instances.pool.children[0];
    assert.equal(batch.count,3);
    assert.equal(batch.castShadow,true);
    assert.deepEqual(objects.map(x=>x.visible),[false,false,false,true]);
    const matrix=new THREE.Matrix4(), color=new THREE.Color();
    for(let i=0;i<3;i++){
      batch.getMatrixAt(i,matrix);
      batch.getColorAt(i,color);
      assert.ok(matrix.equals(objects[i].matrixWorld));
      assert.ok(color.equals(objects[i].material.color));
    }
  }};
  instances.draw(renderer,camera);
  assert.throws(()=>instances.draw({render(){throw Error('falha simulada');}},camera),/falha simulada/);
  assert.ok(objects.every(m=>m.visible));
  assert.equal(scene.matrixWorldAutoUpdate,true);
  assert.equal(instances.pool.children[0].visible,false);
  instances.dispose();
  assert.equal(instances.pool.parent,null);
  geometry.dispose();
  objects.forEach(m=>m.material.dispose());
});

test('Agrupamento acompanha peças móveis e não inclui ramos ocultos',()=>{
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera();
  const instances = new MobileInstances(THREE,scene);
  const group = new THREE.Group();
  const geometry = new THREE.BoxGeometry(), material = new THREE.MeshLambertMaterial();
  for(let i=0;i<4;i++){
    const m = new THREE.Mesh(geometry,material);
    m.castShadow = true;
    group.add(m);
  }
  scene.add(group);
  const renderer = {render(){}};
  instances.draw(renderer,camera);
  group.position.y = 4;
  group.children[3].visible = false;
  instances.draw(renderer,camera);
  const batch = instances.pool.children[0];
  assert.equal(batch.count,3);
  assert.equal(batch.instanceMatrix.array[13],4);
  assert.equal(group.children[3].visible,false);
  group.children[0].castShadow=false;
  instances.draw({render(){assert.equal(batch.visible,false);}},camera);
  instances.dispose();
  geometry.dispose();
  material.dispose();
});
