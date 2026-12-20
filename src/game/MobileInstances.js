// Mantém os objetos originais para animação, transparência e seleção pelo toque.
// Apenas folhas opacas com a mesma geometria, material e sombras são agrupadas.
export class MobileInstances {
  constructor(THREE, scene) {
    this.THREE = THREE;
    this.scene = scene;
    this.meshKeys = new WeakMap();
    this.frustum = new THREE.Frustum();
    this.projection = new THREE.Matrix4();
    this.solid = new THREE.MeshLambertMaterial({ color:0xffffff });
    this.buckets = new Map();
    this.used = [];
    this.hidden = [];
    this.frame = 0;
    this.pool = new THREE.Group();
    this.pool.name = 'mobile-instances';
    scene.add(this.pool);
    this.collect = obj => {
      // A travessia já ocorre do pai para o filho. Evita uma segunda caminhada
      // que recalcularia até os grupos ocultos de outras regiões.
      if (this.updateMatrices) obj.updateWorldMatrix(false, false, true);
      if (!obj.isMesh || obj.children.length || obj.isInstancedMesh || obj.isSkinnedMesh ||
          obj.morphTargetInfluences || obj.layers.mask !== 1 || obj.renderOrder !== 0 ||
          Array.isArray(obj.material) || obj.material.transparent || !obj.material.visible ||
          !(obj.material.isMeshLambertMaterial || obj.material.isMeshStandardMaterial) ||
          obj.scale.x < 0 || obj.scale.y < 0 || obj.scale.z < 0) return;
      if (!obj.castShadow && obj.frustumCulled && !this.frustum.intersectsObject(obj)) return;
      // Peças de cor sólida do herói e dos NPCs variam só no pigmento.
      const mat = obj.material;
      const solid = mat.isMeshLambertMaterial && !mat.map && !mat.emissiveMap &&
        !mat.emissive.r && !mat.emissive.g && !mat.emissive.b && mat.side === 0 &&
        mat.opacity === 1 && !mat.alphaTest && !mat.vertexColors && !mat.flatShading &&
        !mat.wireframe && !mat.normalMap && !mat.envMap && !mat.alphaMap &&
        !mat.lightMap && !mat.aoMap && mat.fog && mat.toneMapped && mat.depthWrite && mat.depthTest;
      const materialId = solid ? -1 : mat.id;
      const shadows = +obj.castShadow + 2 * obj.receiveShadow;
      let key = this.meshKeys.get(obj);
      if (!key || key.geometry !== obj.geometry || key.materialId !== materialId || key.shadows !== shadows) {
        key = {geometry:obj.geometry, materialId, shadows, id:obj.geometry.id + '/' + materialId + '/' + shadows};
        this.meshKeys.set(obj,key);
      }
      let entry = this.buckets.get(key.id);
      if (!entry) {
        entry = { items:[], batch:null, solid };
        this.buckets.set(key.id,entry);
      }
      if (!entry.items.length) this.used.push(entry);
      entry.items.push(obj);
      entry.last = this.frame;
    };
  }

  draw(renderer, camera) {
    const scene = this.scene;
    const auto = scene.matrixWorldAutoUpdate;
    this.frame++;
    camera.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(this.projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    this.updateMatrices = auto;
    scene.matrixWorldAutoUpdate = false;
    try {
      scene.traverseVisible(this.collect);
      for (const entry of this.used) {
        const items = entry.items;
        if (items.length < 3) continue;
        const first = items[0];
        if (!entry.batch || entry.batch.instanceMatrix.count < items.length) {
          this.release(entry);
          const capacity = 2 ** Math.ceil(Math.log2(items.length));
          const batch = new this.THREE.InstancedMesh(first.geometry, entry.solid ? this.solid : first.material, capacity);
          batch.instanceMatrix.setUsage(this.THREE.DynamicDrawUsage);
          batch.matrixAutoUpdate = false;
          batch.frustumCulled = false;
          batch.castShadow = first.castShadow;
          batch.receiveShadow = first.receiveShadow;
          this.pool.add(batch);
          entry.batch = batch;
        }
        const batch = entry.batch;
        batch.visible = true;
        batch.count = items.length;
        for (let i = 0; i < items.length; i++) {
          const item = items[i];
          batch.setMatrixAt(i, item.matrixWorld);
          if (entry.solid) batch.setColorAt(i, item.material.color);
          this.hidden.push(item);
          item.visible = false;
        }
        batch.instanceMatrix.needsUpdate = true;
        if (batch.instanceColor) batch.instanceColor.needsUpdate = true;
      }
      renderer.render(scene, camera);
    } finally {
      scene.matrixWorldAutoUpdate = auto;
      for (const item of this.hidden) item.visible = true;
      this.hidden.length = 0;
      for (const entry of this.used) {
        if (entry.batch) entry.batch.visible = false;
        entry.items.length = 0;
      }
      this.used.length = 0;
    }
    if (this.frame % 180 === 0) {
      for (const [key, entry] of this.buckets) {
        if (this.frame - entry.last > 180) {
          this.release(entry);
          this.buckets.delete(key);
        }
      }
    }
  }

  release(entry) {
    if (!entry.batch) return;
    this.pool.remove(entry.batch);
    entry.batch.dispose();
    entry.batch = null;
  }

  dispose() {
    for (const entry of this.buckets.values()) this.release(entry);
    this.solid.dispose();
    this.buckets.clear();
    this.scene.remove(this.pool);
  }
}
