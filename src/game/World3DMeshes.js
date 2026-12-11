/**
 * World3DMeshes.js — Crisp HD-2D 3D pixel-art mesh factories for LENDAS.
 *
 * Coordinate convention (1:1 with Phaser world pixels):
 *   - 1 Three.js unit = 1 world px
 *   - Phaser (wx, wy) -> Three.js (X = wx, Y = up, Z = wy)
 *   - Every returned THREE.Group rests its base/foundation cleanly at Y = 0.
 *   - All 24 textures live in public/assets/textures3d/*.png (64x64 Endesga-64
 *     palette, NearestFilter, no mipmaps -> razor-sharp pixel art with zero blur).
 */

export const TEXTURE_3D_NAMES = Object.freeze([
  'timber-window', 'roof-terracotta', 'stone-castle', 'wood-planks',
  'rock-cave', 'cobble', 'timber-door', 'rune-stone',
  'awning-red', 'awning-blue', 'sandstone', 'arcane-crystal',
  'nordic-logs', 'volcanic-lava', 'thatch', 'crates',
  'leaves-oak', 'leaves-pine', 'leaves-autumn', 'leaves-snow',
  'leaves-fruit', 'leaves-festive', 'bark', 'rock-ore'
]);

const FALLBACK_COLORS = {
  'timber-window': 0xe6c79c,
  'roof-terracotta': 0xb85233,
  'stone-castle': 0x858585,
  'wood-planks': 0x8a4836,
  'rock-cave': 0x5d5d5d,
  cobble: 0x775c5b,
  'timber-door': 0x8a4836,
  'rune-stone': 0x657392,
  'awning-red': 0xc64524,
  'awning-blue': 0x2b6cb0,
  sandstone: 0xe69c69,
  'arcane-crystal': 0x00cdf9,
  'nordic-logs': 0x775c5b,
  'volcanic-lava': 0x272727,
  thatch: 0xcba36f,
  crates: 0xad7954,
  'leaves-oak': 0x33984b,
  'leaves-pine': 0x1e6f50,
  'leaves-autumn': 0xe07438,
  'leaves-snow': 0xd5e8ef,
  'leaves-fruit': 0x33984b,
  'leaves-festive': 0x1e6f50,
  bark: 0x5d2c28,
  'rock-ore': 0x657392
};

function hasImageData(texture) {
  const img = texture?.image;
  if (!img) return false;
  if (typeof img.complete === 'boolean') return img.complete && (img.naturalWidth || img.width) > 0;
  return (img.width ?? 0) > 0 && (img.height ?? 0) > 0;
}

function configurePixelTexture(THREE, texture, repeatX = 1, repeatY = 1) {
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeatX, repeatY);
  if ('SRGBColorSpace' in THREE) texture.colorSpace = THREE.SRGBColorSpace;
  // Evita warning WebGL "Texture marked for update but no image data found" antes do PNG terminar de carregar.
  if (hasImageData(texture)) texture.needsUpdate = true;
  return texture;
}

/**
 * Loads all 24 crisp NearestFilter pixel-art textures from public/assets/textures3d/.
 * Returns a shared texture & material bundle with caching helpers to keep mobile draw calls fast.
 */
export function load3DTextures(THREE, buildTag = '') {
  const suffix = buildTag ? `?v=${encodeURIComponent(buildTag)}` : '';
  const hasDomLoader = typeof Image !== 'undefined' && typeof THREE.TextureLoader === 'function';
  const loader = hasDomLoader ? new THREE.TextureLoader() : null;

  const textures = {};
  const clonesByBase = new Map();
  const materials = {};
  const tiledMaterials = new Map();
  const solidMaterials = new Map();
  const geoCache = new Map();

  for (const name of TEXTURE_3D_NAMES) {
    let tex = null;
    if (loader) {
      clonesByBase.set(name, []);
      tex = loader.load(`assets/textures3d/${name}.png${suffix}`, (loaded) => {
        loaded.needsUpdate = true;
        const clones = clonesByBase.get(name);
        if (clones) {
          for (const clone of clones) {
            clone.image = loaded.image;
            clone.needsUpdate = true;
          }
          clones.length = 0;
        }
      });
      configurePixelTexture(THREE, tex, 1, 1);
    }
    textures[name] = tex;
    const opts = {
      color: tex ? 0xffffff : (FALLBACK_COLORS[name] ?? 0xffffff),
      map: tex
    };
    if (name === 'timber-window') {
      opts.emissive = new THREE.Color(0xffb84d);
      opts.emissiveIntensity = 0.22;
    } else if (name === 'arcane-crystal') {
      opts.emissive = new THREE.Color(0x00cdf9);
      opts.emissiveIntensity = 0.42;
    } else if (name === 'volcanic-lava') {
      opts.emissive = new THREE.Color(0xe04826);
      opts.emissiveIntensity = 0.32;
    } else if (name === 'rune-stone') {
      opts.emissive = new THREE.Color(0xffc825);
      opts.emissiveIntensity = 0.24;
    } else if (name === 'leaves-festive') {
      opts.emissive = new THREE.Color(0xffc825);
      opts.emissiveIntensity = 0.14;
    }
    materials[name] = new THREE.MeshLambertMaterial(opts);
  }

  /** Returns a cached material with tiled UV repeat (cloning texture cleanly without reloading). */
  const mat = (name, rx = 1, ry = 1, tint = 0xffffff, emissiveHex = 0x000000, emissiveIntensity = 0) => {
    if (rx === 1 && ry === 1 && tint === 0xffffff && !emissiveHex && materials[name]) {
      return materials[name];
    }
    const key = `${name}:${rx}:${ry}:${tint}:${emissiveHex}:${emissiveIntensity}`;
    if (tiledMaterials.has(key)) return tiledMaterials.get(key);
    const baseTex = textures[name];
    let map = baseTex;
    if (baseTex && (rx !== 1 || ry !== 1)) {
      map = baseTex.clone();
      configurePixelTexture(THREE, map, rx, ry);
      if (!hasImageData(map)) {
        const list = clonesByBase.get(name);
        if (list) list.push(map);
      }
    }
    const opts = {
      color: map ? tint : (tint !== 0xffffff ? tint : (FALLBACK_COLORS[name] ?? 0xffffff)),
      map
    };
    if (emissiveHex) {
      opts.emissive = new THREE.Color(emissiveHex);
      opts.emissiveIntensity = emissiveIntensity;
    } else if (name === 'timber-window') {
      opts.emissive = new THREE.Color(0xffb84d);
      opts.emissiveIntensity = 0.22;
    } else if (name === 'arcane-crystal') {
      opts.emissive = new THREE.Color(0x00cdf9);
      opts.emissiveIntensity = 0.42;
    } else if (name === 'volcanic-lava') {
      opts.emissive = new THREE.Color(0xe04826);
      opts.emissiveIntensity = 0.32;
    } else if (name === 'rune-stone') {
      opts.emissive = new THREE.Color(0xffc825);
      opts.emissiveIntensity = 0.24;
    }
    const material = new THREE.MeshLambertMaterial(opts);
    tiledMaterials.set(key, material);
    return material;
  };

  /** Cached flat-color Endesga-64 Lambert or Basic material for iron trim, glowing glass, flames, flags. */
  const solid = (color, { emissive = 0x000000, emissiveIntensity = 0, basic = false, side = null, transparent = false, opacity = 1 } = {}) => {
    const key = `${color}:${emissive}:${emissiveIntensity}:${basic}:${side ?? 0}:${transparent}:${opacity}`;
    if (solidMaterials.has(key)) return solidMaterials.get(key);
    const opts = { color, transparent, opacity };
    if (side !== null) opts.side = side;
    let m;
    if (basic) {
      m = new THREE.MeshBasicMaterial(opts);
    } else {
      if (emissive) {
        opts.emissive = new THREE.Color(emissive);
        opts.emissiveIntensity = emissiveIntensity;
      }
      m = new THREE.MeshLambertMaterial(opts);
    }
    solidMaterials.set(key, m);
    return m;
  };

  /** Cached geometry factory so identical boxes/cylinders/cones share GPU buffers. */
  const geo = (key, create) => {
    if (!geoCache.has(key)) geoCache.set(key, create());
    return geoCache.get(key);
  };

  const dispose = () => {
    for (const t of Object.values(textures)) t?.dispose?.();
    for (const m of Object.values(materials)) m?.dispose?.();
    for (const m of tiledMaterials.values()) {
      if (m.map && !Object.values(textures).includes(m.map)) m.map.dispose?.();
      m.dispose?.();
    }
    for (const m of solidMaterials.values()) m?.dispose?.();
    for (const g of geoCache.values()) g?.dispose?.();
    tiledMaterials.clear();
    solidMaterials.clear();
    geoCache.clear();
  };

  return { textures, materials, mat, solid, geo, dispose };
}

// ---------- Low-Poly Pixel-Art Geometry Helpers ----------

function addPart(group, mesh, x = 0, y = 0, z = 0, { cast = true, receive = true, rx = 0, ry = 0, rz = 0 } = {}) {
  mesh.position.set(x, y, z);
  if (rx) mesh.rotation.x = rx;
  if (ry) mesh.rotation.y = ry;
  if (rz) mesh.rotation.z = rz;
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  group.add(mesh);
  return mesh;
}

function addBox(THREE, group, tex, w, h, d, material, x, y, z, opts) {
  const g = tex.geo(`box:${w}:${h}:${d}`, () => new THREE.BoxGeometry(w, h, d));
  return addPart(group, new THREE.Mesh(g, material), x, y, z, opts);
}

function addCyl(THREE, group, tex, rt, rb, h, segs, material, x, y, z, opts) {
  const g = tex.geo(`cyl:${rt}:${rb}:${h}:${segs}`, () => new THREE.CylinderGeometry(rt, rb, h, segs));
  return addPart(group, new THREE.Mesh(g, material), x, y, z, opts);
}

function addCone(THREE, group, tex, r, h, segs, material, x, y, z, opts) {
  const g = tex.geo(`cone:${r}:${h}:${segs}`, () => new THREE.ConeGeometry(r, h, segs));
  return addPart(group, new THREE.Mesh(g, material), x, y, z, opts);
}

function addIco(THREE, group, tex, r, detail, material, x, y, z, opts) {
  const g = tex.geo(`ico:${r}:${detail}`, () => new THREE.IcosahedronGeometry(r, detail));
  return addPart(group, new THREE.Mesh(g, material), x, y, z, opts);
}

/**
 * True 3D pitched gable roof (two overhanging sloped shingle planes + ridge beam + gable triangles).
 * Ridge runs along the X axis by default (eaves along +Z / -Z). Pass rotateY = Math.PI/2 for Z-axis ridge.
 */
function addGableRoof(THREE, group, tex, width, depth, ridgeHeight, baseY, roofMat, gableMat, {
  overhangX = 7,
  overhangZ = 7,
  thick = 4,
  rotateY = 0
} = {}) {
  const roofGroup = new THREE.Group();
  roofGroup.position.set(0, baseY, 0);
  if (rotateY) roofGroup.rotation.y = rotateY;

  const halfD = depth / 2 + overhangZ;
  const slopeLen = Math.hypot(halfD, ridgeHeight);
  const slopeAngle = Math.atan2(ridgeHeight, halfD);
  const fullW = width + overhangX * 2;
  const midY = ridgeHeight / 2;
  const midZ = halfD / 2;

  // Front (+Z) and Back (-Z) sloped roof panels
  addBox(THREE, roofGroup, tex, fullW, thick, slopeLen, roofMat, 0, midY, midZ, { rx: slopeAngle });
  addBox(THREE, roofGroup, tex, fullW, thick, slopeLen, roofMat, 0, midY, -midZ, { rx: -slopeAngle });

  // Solid wooden ridge cap beam along top peak
  const ridgeMat = tex.mat('wood-planks', 2, 1, 0x8a523c);
  addBox(THREE, roofGroup, tex, fullW + 2, 5, 6, ridgeMat, 0, ridgeHeight + 1, 0);

  // Gable triangular end-walls (left -X and right +X) so the attic is 100% solid from every angle
  const gableGeoKey = `gable:${depth}:${ridgeHeight}`;
  const gableGeo = tex.geo(gableGeoKey, () => {
    const shape = new THREE.Shape();
    shape.moveTo(-depth / 2, 0);
    shape.lineTo(depth / 2, 0);
    shape.lineTo(0, ridgeHeight);
    shape.closePath();
    const g = new THREE.ExtrudeGeometry(shape, { depth: 3, bevelEnabled: false });
    g.center();
    return g;
  });
  addPart(roofGroup, new THREE.Mesh(gableGeo, gableMat), -width / 2 + 1.5, ridgeHeight / 2 - 1, 0, { ry: Math.PI / 2 });
  addPart(roofGroup, new THREE.Mesh(gableGeo, gableMat), width / 2 - 1.5, ridgeHeight / 2 - 1, 0, { ry: Math.PI / 2 });

  group.add(roofGroup);
  return roofGroup;
}

/** Multi-material wall box: front (+Z) gets doorMat, other 3 sides get windowMat. */
function makeWallMats(frontMat, sideMat, topMat) {
  return [sideMat, sideMat, topMat, topMat, frontMat, sideMat];
}

function addChimney(THREE, group, tex, x, baseY, z, height = 28, w = 14) {
  const stone = tex.mat('cobble', 1, Math.max(1, Math.round(height / 18)));
  addBox(THREE, group, tex, w, height, w, stone, x, baseY + height / 2, z);
  addBox(THREE, group, tex, w + 4, 4, w + 4, tex.mat('stone-castle', 1, 1), x, baseY + height + 1.5, z);
  addBox(THREE, group, tex, w - 4, 2, w - 4, tex.solid(0x1c121c), x, baseY + height + 3.2, z, { cast: false });
}

function addCrenellations(THREE, group, tex, radius, y, count, mat, w = 8, h = 8, d = 7) {
  for (let i = 0; i < count; i += 1) {
    const a = (i / count) * Math.PI * 2;
    addBox(THREE, group, tex, w, h, d, mat, Math.cos(a) * radius, y + h / 2, Math.sin(a) * radius, { ry: -a + Math.PI / 2 });
  }
}

function addBannerFlag(THREE, group, tex, x, baseY, z, poleH = 26, flagColor = 0xc64524) {
  addCyl(THREE, group, tex, 1.4, 1.8, poleH, 6, tex.solid(0x3d3d3d), x, baseY + poleH / 2, z);
  addBox(THREE, group, tex, 15, 8, 1.2, tex.solid(flagColor, { side: THREE.DoubleSide }), x + 8, baseY + poleH - 5, z, { cast: false });
  addBox(THREE, group, tex, 7, 5, 1.2, tex.solid(0xffc825, { side: THREE.DoubleSide }), x + 16, baseY + poleH - 5, z, { cast: false });
}

// ===========================================================================
// 1. CAMP BUILDINGS (house, forge, market, farm, sawmill, mine, tower, walls)
// ===========================================================================

export function buildCampBuilding3D(THREE, kind, stage = 1, tex) {
  const g = new THREE.Group();
  g.name = `camp-${kind}-s${stage}`;
  const s = stage >= 8 ? 8 : stage >= 4 ? 4 : 1;

  if (kind === 'house') {
    if (s === 1) {
      // Cozy starter cottage (terracotta gable roof, timber walls, warm window, stone plinth)
      addBox(THREE, g, tex, 84, 8, 66, tex.mat('cobble', 3, 1), 0, 4, 0);
      const wallMats = makeWallMats(tex.mat('timber-door'), tex.mat('timber-window'), tex.mat('wood-planks'));
      addBox(THREE, g, tex, 78, 38, 60, wallMats, 0, 27, 0);
      addGableRoof(THREE, g, tex, 78, 60, 28, 46, tex.mat('roof-terracotta', 3, 2), tex.mat('timber-window'));
      addChimney(THREE, g, tex, 22, 46, -12, 32, 13);
      // Porch step + oak barrel by front corner
      addBox(THREE, g, tex, 22, 4, 10, tex.mat('stone-castle'), 0, 2, 34);
      addCyl(THREE, g, tex, 6, 6.5, 13, 8, tex.mat('wood-planks'), 32, 6.5, 28);
    } else if (s === 4) {
      // Expanded cozy medieval timber house with dormer & flower boxes
      addBox(THREE, g, tex, 106, 9, 76, tex.mat('cobble', 3, 1), 0, 4.5, 0);
      const wallMats = makeWallMats(tex.mat('timber-door'), tex.mat('timber-window', 2, 1), tex.mat('wood-planks'));
      addBox(THREE, g, tex, 98, 44, 68, wallMats, 0, 31, 0);
      addGableRoof(THREE, g, tex, 98, 68, 34, 53, tex.mat('roof-terracotta', 3, 2), tex.mat('timber-window'));
      // Central cross-gable dormer facing front (+Z)
      addBox(THREE, g, tex, 34, 22, 22, tex.mat('timber-window'), 0, 62, 22);
      addGableRoof(THREE, g, tex, 24, 34, 14, 72, tex.mat('roof-terracotta', 2, 1), tex.mat('timber-window'), { overhangX: 4, overhangZ: 4, rotateY: Math.PI / 2 });
      addChimney(THREE, g, tex, 30, 54, -14, 38, 15);
      addBox(THREE, g, tex, 26, 4, 12, tex.mat('stone-castle'), 0, 2, 39);
      // Flower boxes under front windows
      for (const sx of [-28, 28]) {
        addBox(THREE, g, tex, 18, 6, 7, tex.mat('wood-planks'), sx, 16, 36);
        addBox(THREE, g, tex, 15, 4, 5, tex.mat('leaves-oak'), sx, 20, 36);
      }
    } else {
      // Stage 8: Grand 2-story medieval inn/manor
      addBox(THREE, g, tex, 124, 10, 88, tex.mat('cobble', 4, 1), 0, 5, 0);
      const lowerMats = makeWallMats(tex.mat('timber-door'), tex.mat('stone-castle', 3, 1), tex.mat('wood-planks'));
      addBox(THREE, g, tex, 114, 38, 78, lowerMats, 0, 29, 0);
      // Overhanging timber second floor
      const upperMats = makeWallMats(tex.mat('timber-window', 2, 1), tex.mat('timber-window', 2, 1), tex.mat('wood-planks'));
      addBox(THREE, g, tex, 122, 36, 84, upperMats, 0, 66, 0);
      addGableRoof(THREE, g, tex, 122, 84, 38, 84, tex.mat('roof-terracotta', 4, 2), tex.mat('timber-window'));
      addGableRoof(THREE, g, tex, 36, 44, 22, 84, tex.mat('roof-terracotta', 2, 1), tex.mat('timber-window'), { overhangX: 5, overhangZ: 5, rotateY: Math.PI / 2 });
      addChimney(THREE, g, tex, 38, 84, -18, 44, 16);
      addBox(THREE, g, tex, 32, 4, 14, tex.mat('stone-castle'), 0, 2, 44);
      // Hanging golden tavern sign
      addBox(THREE, g, tex, 18, 2.5, 2.5, tex.solid(0x272727), 56, 44, 42);
      addBox(THREE, g, tex, 12, 12, 2, tex.solid(0xffc825, { emissive: 0xffa214, emissiveIntensity: 0.28 }), 60, 36, 42);
    }
    return g;
  }

  if (kind === 'forge') {
    const scale = s === 8 ? 1.18 : s === 4 ? 1.08 : 1.0;
    const body = new THREE.Group();
    body.scale.setScalar(scale);
    // Cobblestone hearth floor
    addBox(THREE, body, tex, 96, 7, 72, tex.mat('cobble', 3, 2), 0, 3.5, 0);
    // Enclosed back & side workshop stone/timber walls
    addBox(THREE, body, tex, 90, 40, 28, tex.mat('stone-castle', 3, 1), 0, 27, -18);
    // Pitched main terracotta roof + front porch timber overhang
    addGableRoof(THREE, body, tex, 92, 42, 26, 47, tex.mat('roof-terracotta', 3, 2), tex.mat('timber-window'), { overhangZ: 6 });
    addBox(THREE, body, tex, 96, 4, 34, tex.mat('wood-planks', 3, 1), 0, 42, 18, { rx: 0.24 });
    // 4 front wooden awning posts
    for (const px of [-42, -16, 16, 42]) {
      addBox(THREE, body, tex, 5, 36, 5, tex.mat('bark'), px, 23, 30);
    }
    // Glowing brick forge furnace on right + tall stone chimney
    addBox(THREE, body, tex, 28, 30, 26, tex.mat('cobble', 2, 2), 24, 22, 0);
    const furnaceGlow = addBox(THREE, body, tex, 16, 14, 4, tex.solid(0xffa214, { emissive: 0xff6a1a, emissiveIntensity: 0.95 }), 24, 17, 12.5, { cast: false });
    addBox(THREE, body, tex, 10, 8, 3, tex.solid(0xffeb57, { emissive: 0xffeb57, emissiveIntensity: 1.0 }), 24, 16, 13.8, { cast: false });
    addChimney(THREE, body, tex, 26, 48, -14, 38, 16);
    // Anvil on tree stump (left front) + workbench
    addCyl(THREE, body, tex, 7, 8, 12, 8, tex.mat('bark'), -24, 13, 18);
    addBox(THREE, body, tex, 16, 6, 8, tex.solid(0x424c6e), -24, 21, 18);
    addBox(THREE, body, tex, 10, 4, 6, tex.solid(0x657392), -24, 24, 18);
    addBox(THREE, body, tex, 24, 14, 12, tex.mat('wood-planks'), -4, 14, 6);
    g.add(body);
    g.userData.glowMesh = furnaceGlow;
    return g;
  }

  if (kind === 'market') {
    if (s === 1) {
      // Vibrant Red-and-White Striped Market Stall (matches reference concept!)
      addBox(THREE, g, tex, 84, 4, 54, tex.mat('wood-planks', 3, 2, 0x8a523c), 0, 2, 0);
      // Counter front + produce crates
      addBox(THREE, g, tex, 76, 18, 22, tex.mat('wood-planks', 2, 1), 0, 13, 12);
      addBox(THREE, g, tex, 26, 12, 16, tex.mat('crates'), -20, 25, 12);
      addBox(THREE, g, tex, 26, 12, 16, tex.mat('crates'), 20, 25, 12);
      addBox(THREE, g, tex, 20, 11, 14, tex.mat('crates'), -22, 9.5, 25);
      addBox(THREE, g, tex, 20, 11, 14, tex.mat('crates'), 22, 9.5, 25);
      // 4 timber posts
      for (const [px, pz] of [[-37, -21], [37, -21], [-37, 21], [37, 21]]) {
        addBox(THREE, g, tex, 4.5, 44, 4.5, tex.mat('bark'), px, 24, pz);
      }
      // Sloped red-white striped awning + scalloped front trim
      addBox(THREE, g, tex, 88, 4, 58, tex.mat('awning-red', 2, 1), 0, 48, 0, { rx: 0.18 });
      addBox(THREE, g, tex, 88, 7, 3, tex.mat('awning-red', 2, 1), 0, 42, 28);
    } else {
      // Stage 4/8: Full apothecary & merchant house with striped front awning + potion shelves
      const sc = s === 8 ? 1.14 : 1.0;
      const body = new THREE.Group();
      body.scale.setScalar(sc);
      addBox(THREE, body, tex, 102, 8, 74, tex.mat('cobble', 3, 2), 0, 4, 0);
      const wallMats = makeWallMats(tex.mat('timber-door'), tex.mat('timber-window'), tex.mat('wood-planks'));
      addBox(THREE, body, tex, 94, 42, 64, wallMats, 0, 29, -4);
      addGableRoof(THREE, body, tex, 94, 64, 30, 50, tex.mat('roof-terracotta', 3, 2), tex.mat('timber-window'));
      addChimney(THREE, body, tex, 28, 52, -16, 34, 14);
      // Front red-white market awning + produce counter
      addBox(THREE, body, tex, 62, 3.5, 24, tex.mat('awning-red', 2, 1), -14, 34, 36, { rx: 0.28 });
      addBox(THREE, body, tex, 56, 16, 16, tex.mat('wood-planks', 2, 1), -14, 14, 36);
      addBox(THREE, body, tex, 24, 10, 12, tex.mat('crates'), -24, 24, 36);
      addBox(THREE, body, tex, 24, 10, 12, tex.mat('crates'), 0, 24, 36);
      g.add(body);
    }
    return g;
  }

  if (kind === 'farm') {
    if (s === 1) {
      // Cozy timber-framed farmhouse garden cottage + mini crop planter bed
      addBox(THREE, g, tex, 82, 7, 62, tex.mat('cobble', 3, 1), -8, 3.5, 0);
      const wallMats = makeWallMats(tex.mat('timber-door'), tex.mat('timber-window'), tex.mat('wood-planks'));
      addBox(THREE, g, tex, 72, 34, 54, wallMats, -8, 24, 0);
      addGableRoof(THREE, g, tex, 72, 54, 24, 41, tex.mat('roof-terracotta', 3, 2), tex.mat('timber-window'));
      addChimney(THREE, g, tex, -26, 42, -10, 28, 12);
      // Side garden planter + golden wheat/leaf beds
      addBox(THREE, g, tex, 28, 6, 42, tex.mat('wood-planks', 1, 2), 40, 3, 4);
      addBox(THREE, g, tex, 22, 6, 36, tex.mat('leaves-oak', 1, 2), 40, 8, 4);
      addBox(THREE, g, tex, 10, 8, 10, tex.mat('crates'), 40, 11, -18);
    } else {
      // Stage 4/8: Classic red barn + stone silo (+ windmill sails at Stage 8)
      const barnWall = tex.mat('wood-planks', 2, 2, 0xc64524);
      addBox(THREE, g, tex, 96, 8, 72, tex.mat('cobble', 3, 2), 0, 4, 0);
      addBox(THREE, g, tex, 88, 48, 64, barnWall, 0, 32, 0);
      // White X-braced barn doors on front (+Z)
      addBox(THREE, g, tex, 36, 34, 3, tex.solid(0xf9e6cf), 0, 25, 32);
      addBox(THREE, g, tex, 30, 30, 4, tex.mat('wood-planks', 1, 1, 0xa83822), 0, 25, 32.5);
      addGableRoof(THREE, g, tex, 88, 64, 32, 56, tex.mat('stone-castle', 3, 2, 0x424c6e), barnWall);
      // Stone grain silo
      addCyl(THREE, g, tex, 14, 15, 72, 10, tex.mat('stone-castle', 2, 3), -52, 36, -6);
      addCone(THREE, g, tex, 16, 16, 10, tex.mat('roof-terracotta', 2, 1), -52, 80, -6);
      if (s === 8) {
        // Windmill tower + 4 blades on right
        addCyl(THREE, g, tex, 13, 17, 68, 8, tex.mat('cobble', 2, 3), 54, 34, -4);
        addCone(THREE, g, tex, 16, 16, 8, tex.mat('roof-terracotta', 2, 1), 54, 76, -4);
        const sails = new THREE.Group();
        sails.position.set(54, 58, 15);
        for (let i = 0; i < 4; i += 1) {
          const arm = new THREE.Group();
          arm.rotation.z = (i * Math.PI) / 2 + 0.35;
          addBox(THREE, arm, tex, 4, 34, 2, tex.mat('wood-planks'), 0, 17, 0);
          addBox(THREE, arm, tex, 11, 26, 1.5, tex.solid(0xf9e6cf), 5, 20, 0.5);
          sails.add(arm);
        }
        g.add(sails);
        g.userData.windmillSails = sails;
      }
    }
    return g;
  }

  if (kind === 'sawmill') {
    const scale = s === 8 ? 1.15 : s === 4 ? 1.07 : 1.0;
    const body = new THREE.Group();
    body.scale.setScalar(scale);
    addBox(THREE, body, tex, 90, 5, 66, tex.mat('wood-planks', 3, 2, 0x775c5b), 0, 2.5, 0);
    for (const [px, pz] of [[-38, -24], [0, -24], [38, -24], [-38, 24], [38, 24]]) {
      addBox(THREE, body, tex, 5.5, 40, 5.5, tex.mat('bark'), px, 22, pz);
    }
    addGableRoof(THREE, body, tex, 86, 58, 24, 42, tex.mat('wood-planks', 3, 2), tex.mat('wood-planks'));
    // Saw table + metallic circular saw blade
    addBox(THREE, body, tex, 46, 14, 18, tex.mat('wood-planks'), 6, 11, 0);
    const blade = addCyl(THREE, body, tex, 12, 12, 2, 12, tex.solid(0xc7cfdd), 16, 19, 0, { rx: Math.PI / 2 });
    // Stacked round logs on left + cut planks on right
    for (let i = 0; i < 3; i += 1) {
      addCyl(THREE, body, tex, 5.5, 5.5, 32, 8, tex.mat('bark'), -24, 9 + (i === 2 ? 8 : 0), -6 + (i === 2 ? 6 : i * 12), { rz: Math.PI / 2 });
    }
    addBox(THREE, body, tex, 24, 10, 14, tex.mat('wood-planks', 2, 1, 0xd4a373), 24, 8, 22);
    g.add(body);
    g.userData.sawBlade = blade;
    return g;
  }

  if (kind === 'mine') {
    const scale = s === 8 ? 1.14 : s === 4 ? 1.06 : 1.0;
    const body = new THREE.Group();
    body.scale.setScalar(scale);
    const rockMat = tex.mat('rock-cave', 2, 2);
    const oreMat = tex.mat('rock-ore', 2, 2);
    // Layered rocky hillside dome (matches reference concept, squashed vertically so base sits flush at Y=0!)
    const dome = addIco(THREE, body, tex, 44, 1, rockMat, 0, 25, -12);
    dome.scale.set(1.05, 0.64, 0.92);
    const leftRock = addIco(THREE, body, tex, 30, 1, oreMat, -28, 17, 4);
    leftRock.scale.set(1.0, 0.64, 1.0);
    const rightRock = addIco(THREE, body, tex, 28, 1, rockMat, 28, 16, 4);
    rightRock.scale.set(1.0, 0.64, 1.0);
    addIco(THREE, body, tex, 22, 1, rockMat, -14, 38, -16);
    addIco(THREE, body, tex, 20, 1, oreMat, 16, 35, -14);
    // Dark recessed mine mouth
    addBox(THREE, body, tex, 30, 32, 22, tex.solid(0x0e071b), 0, 16, 18, { cast: false });
    // Heavy timber entrance frame
    addBox(THREE, body, tex, 7, 36, 8, tex.mat('bark'), -17, 18, 28);
    addBox(THREE, body, tex, 7, 36, 8, tex.mat('bark'), 17, 18, 28);
    addBox(THREE, body, tex, 44, 8, 10, tex.mat('wood-planks'), 0, 37, 28);
    // Emerging wooden crossties + steel mine rails
    for (let z = 22; z <= 50; z += 7) {
      addBox(THREE, body, tex, 22, 2, 3, tex.mat('bark'), 0, 1, z, { cast: false });
    }
    addBox(THREE, body, tex, 2, 2.5, 36, tex.solid(0x92a1b9), -7, 2.5, 36, { cast: false });
    addBox(THREE, body, tex, 2, 2.5, 36, tex.solid(0x92a1b9), 7, 2.5, 36, { cast: false });
    // Ore cart on tracks
    addBox(THREE, body, tex, 16, 11, 18, tex.mat('wood-planks'), 0, 9.5, 40);
    addIco(THREE, body, tex, 6, 0, tex.solid(0xffc825, { emissive: 0xffa214, emissiveIntensity: 0.25 }), 0, 16, 40);
    g.add(body);
    return g;
  }

  if (kind === 'tower') {
    const h = s === 8 ? 118 : s === 4 ? 96 : 78;
    const r = s === 8 ? 28 : 24;
    addCyl(THREE, g, tex, r + 3, r + 5, 10, 10, tex.mat('cobble', 3, 1), 0, 5, 0);
    addCyl(THREE, g, tex, r, r + 2, h, 10, tex.mat('stone-castle', 3, Math.round(h / 24)), 0, 10 + h / 2, 0);
    // Battlement parapet ring + crenellations
    addCyl(THREE, g, tex, r + 4, r + 3, 10, 10, tex.mat('stone-castle', 3, 1), 0, 10 + h + 3, 0);
    addCrenellations(THREE, g, tex, r + 1.5, 10 + h + 8, 8, tex.mat('stone-castle'), 8, 9, 6);
    // Arched door at base (+Z) + dark arrow slits
    addBox(THREE, g, tex, 16, 22, 4, tex.mat('timber-door'), 0, 16, r + 1);
    for (let i = 0; i < 4; i += 1) {
      const a = (i * Math.PI) / 2;
      addBox(THREE, g, tex, 4, 11, 3, tex.solid(0x1a1932), Math.cos(a) * (r + 0.5), 10 + h * 0.68, Math.sin(a) * (r + 0.5), { ry: -a + Math.PI / 2, cast: false });
    }
    addBannerFlag(THREE, g, tex, 0, 10 + h + 8, 0, 30, 0xc64524);
    return g;
  }

  if (kind === 'wall-post') {
    const h = s === 8 ? 52 : s === 4 ? 42 : 34;
    addBox(THREE, g, tex, 20, h, 20, s >= 4 ? tex.mat('stone-castle', 1, 2) : tex.mat('bark', 1, 2), 0, h / 2, 0);
    addBox(THREE, g, tex, 24, 5, 24, tex.mat('cobble'), 0, h + 2.5, 0);
    return g;
  }

  if (kind === 'gatehouse') {
    const h = s === 8 ? 78 : 64;
    const stone = tex.mat('stone-castle', 2, 3);
    for (const sx of [-42, 42]) {
      addBox(THREE, g, tex, 32, h, 36, stone, sx, h / 2, 0);
      addBox(THREE, g, tex, 36, 8, 40, tex.mat('cobble', 2, 1), sx, h + 4, 0);
      addBannerFlag(THREE, g, tex, sx, h + 8, 0, 22, 0x2b6cb0);
    }
    // Bridge lintel over road
    addBox(THREE, g, tex, 56, 22, 28, stone, 0, h - 14, 0);
    for (let bx = -22; bx <= 22; bx += 14) {
      addBox(THREE, g, tex, 8, 8, 6, stone, bx, h + 1, 12);
      addBox(THREE, g, tex, 8, 8, 6, stone, bx, h + 1, -12);
    }
    return g;
  }

  // Fallback cozy cottage
  return buildCampBuilding3D(THREE, 'house', 1, tex);
}

// ===========================================================================
// 2. CAMPFIRE & STREET LANTERN
// ===========================================================================

export function buildCampfire3D(THREE, tex) {
  const g = new THREE.Group();
  g.name = 'campfire-3d';
  const stoneMat = tex.mat('cobble');
  // Ring of 10 perimeter rocks
  for (let i = 0; i < 10; i += 1) {
    const a = (i / 10) * Math.PI * 2;
    addIco(THREE, g, tex, 4.5, 0, stoneMat, Math.cos(a) * 16, 3.2, Math.sin(a) * 16);
  }
  // Ash pit + crossed firewood logs
  addCyl(THREE, g, tex, 14, 14, 2, 10, tex.solid(0x272727), 0, 1, 0, { cast: false });
  for (let i = 0; i < 4; i += 1) {
    addCyl(THREE, g, tex, 2.5, 2.8, 22, 6, tex.mat('bark'), 0, 4.5, 0, { rx: Math.PI / 2 - 0.18, ry: (i * Math.PI) / 4 });
  }
  // Layered glowing pixel flame cones (animated by World3DRenderer via userData.flameGroup)
  const flame = new THREE.Group();
  flame.position.set(0, 6, 0);
  addCone(THREE, flame, tex, 10, 22, 6, tex.solid(0xe04826, { emissive: 0xe04826, emissiveIntensity: 0.95, basic: true }), 0, 10, 0, { cast: false, receive: false });
  addCone(THREE, flame, tex, 7, 17, 6, tex.solid(0xffa214, { emissive: 0xffa214, emissiveIntensity: 1.0, basic: true }), 0, 9, 0, { cast: false, receive: false });
  addCone(THREE, flame, tex, 4.2, 11, 5, tex.solid(0xffeb57, { emissive: 0xffeb57, emissiveIntensity: 1.0, basic: true }), 0, 7, 0, { cast: false, receive: false });
  g.add(flame);
  g.userData.flameGroup = flame;
  return g;
}

export function buildLantern3D(THREE, tex) {
  const g = new THREE.Group();
  g.name = 'lantern-3d';
  const iron = tex.solid(0x272727);
  const ironLight = tex.solid(0x424c6e);
  addBox(THREE, g, tex, 12, 6, 12, tex.mat('cobble'), 0, 3, 0);
  addCyl(THREE, g, tex, 2.2, 3, 42, 6, iron, 0, 27, 0);
  addBox(THREE, g, tex, 12, 2.5, 2.5, ironLight, 0, 42, 0);
  // Glowing lantern glass housing
  const glowMesh = addBox(THREE, g, tex, 9, 11, 9, tex.solid(0xffeb57, { emissive: 0xffc825, emissiveIntensity: 1.0, basic: true }), 0, 51, 0, { cast: false, receive: false });
  addBox(THREE, g, tex, 11, 2.5, 11, iron, 0, 45.5, 0);
  addCone(THREE, g, tex, 8.5, 7, 4, iron, 0, 59.5, 0, { ry: Math.PI / 4 });
  g.userData.glowMesh = glowMesh;
  return g;
}

// ===========================================================================
// 3. VILLAGE PROPS (well, stalls, portal, board, barrels, festive pine, etc.)
// ===========================================================================

export function buildVillageProp3D(THREE, kind, tex) {
  const g = new THREE.Group();
  g.name = `prop-${kind}`;

  if (kind === 'well') {
    addCyl(THREE, g, tex, 19, 21, 18, 10, tex.mat('cobble', 3, 1), 0, 9, 0);
    addCyl(THREE, g, tex, 15, 15, 2, 10, tex.solid(0x2b6cb0, { emissive: 0x00cdf9, emissiveIntensity: 0.15 }), 0, 14, 0, { cast: false });
    addBox(THREE, g, tex, 4, 28, 4, tex.mat('bark'), -16, 28, 0);
    addBox(THREE, g, tex, 4, 28, 4, tex.mat('bark'), 16, 28, 0);
    addCyl(THREE, g, tex, 2, 2, 32, 6, tex.mat('wood-planks'), 0, 30, 0, { rz: Math.PI / 2 });
    addGableRoof(THREE, g, tex, 38, 28, 14, 40, tex.mat('roof-terracotta', 2, 1), tex.mat('wood-planks'), { overhangX: 4, overhangZ: 4 });
    return g;
  }

  if (kind === 'stall-blue' || kind === 'stall-red') {
    const awning = kind === 'stall-blue' ? tex.mat('awning-blue', 2, 1) : tex.mat('awning-red', 2, 1);
    addBox(THREE, g, tex, 58, 16, 20, tex.mat('wood-planks', 2, 1), 0, 8, 6);
    addBox(THREE, g, tex, 20, 10, 14, tex.mat('crates'), -14, 19, 6);
    addBox(THREE, g, tex, 20, 10, 14, tex.mat('crates'), 14, 19, 6);
    for (const [px, pz] of [[-28, -14], [28, -14], [-28, 16], [28, 16]]) {
      addBox(THREE, g, tex, 3.8, 38, 3.8, tex.mat('bark'), px, 19, pz);
    }
    addBox(THREE, g, tex, 66, 3.5, 42, awning, 0, 40, 1, { rx: 0.18 });
    addBox(THREE, g, tex, 66, 6, 2.5, awning, 0, 35, 21);
    return g;
  }

  if (kind === 'portal') {
    const runeMat = tex.mat('rune-stone', 2, 2);
    // Stepped stone dais
    addBox(THREE, g, tex, 84, 6, 44, tex.mat('cobble', 3, 2), 0, 3, 0);
    addBox(THREE, g, tex, 68, 5, 32, tex.mat('stone-castle', 2, 1), 0, 8.5, 0);
    // Left & right carved runic pillars + stone arch crown
    addBox(THREE, g, tex, 16, 62, 18, runeMat, -26, 42, 0);
    addBox(THREE, g, tex, 16, 62, 18, runeMat, 26, 42, 0);
    addBox(THREE, g, tex, 72, 16, 20, runeMat, 0, 79, 0);
    addBox(THREE, g, tex, 46, 10, 22, tex.mat('rune-stone'), 0, 90, 0);
    // Glowing golden swirling portal energy
    const portalCore = addBox(THREE, g, tex, 38, 60, 5, tex.solid(0xffeb57, {
      emissive: 0xffc825, emissiveIntensity: 0.95, basic: true, transparent: true, opacity: 0.88
    }), 0, 41, 0, { cast: false, receive: false });
    g.userData.portalCore = portalCore;
    return g;
  }

  if (kind === 'board') {
    addBox(THREE, g, tex, 4, 34, 4, tex.mat('bark'), -16, 17, 0);
    addBox(THREE, g, tex, 4, 34, 4, tex.mat('bark'), 16, 17, 0);
    addBox(THREE, g, tex, 36, 20, 3.5, tex.mat('wood-planks'), 0, 24, 0);
    // Pinned parchment notices (front and back so legible at 0 and 180 deg)
    for (const sz of [2.1, -2.1]) {
      addBox(THREE, g, tex, 8, 9, 0.8, tex.solid(0xf9e6cf), -8, 25, sz, { cast: false });
      addBox(THREE, g, tex, 9, 8, 0.8, tex.solid(0xf6ca9f), 6, 23, sz, { cast: false });
    }
    addBox(THREE, g, tex, 42, 3.5, 11, tex.mat('roof-terracotta'), 0, 36, 0, { rx: 0.14 });
    return g;
  }

  if (kind === 'barrels') {
    addCyl(THREE, g, tex, 7, 7.5, 16, 8, tex.mat('wood-planks'), -9, 8, 3);
    addCyl(THREE, g, tex, 6.5, 7, 14, 8, tex.mat('wood-planks'), 7, 7, -5);
    addBox(THREE, g, tex, 15, 13, 15, tex.mat('crates'), 8, 6.5, 9);
    return g;
  }

  if (kind === 'pine-festive') {
    const fest = tex.mat('leaves-festive', 2, 2);
    addCyl(THREE, g, tex, 5.5, 7.5, 20, 7, tex.mat('bark'), 0, 10, 0);
    addCone(THREE, g, tex, 28, 34, 8, fest, 0, 30, 0);
    addCone(THREE, g, tex, 22, 30, 8, fest, 0, 50, 0);
    addCone(THREE, g, tex, 14, 24, 8, fest, 0, 68, 0);
    // Golden star topper
    const star = addIco(THREE, g, tex, 5.5, 0, tex.solid(0xffeb57, { emissive: 0xffc825, emissiveIntensity: 1.0, basic: true }), 0, 83, 0, { cast: false });
    g.userData.glowMesh = star;
    return g;
  }

  if (kind === 'bunting') {
    addCyl(THREE, g, tex, 2, 2.4, 44, 6, tex.mat('bark'), -36, 22, 0);
    addCyl(THREE, g, tex, 2, 2.4, 44, 6, tex.mat('bark'), 36, 22, 0);
    const flagColors = [0xc64524, 0xffc825, 0x2b6cb0, 0x33984b, 0xc64524, 0xffc825];
    for (let i = 0; i < flagColors.length; i += 1) {
      const t = (i + 0.5) / flagColors.length;
      const x = -32 + t * 64;
      const sag = Math.sin(t * Math.PI) * 7;
      addCone(THREE, g, tex, 4.5, 9, 3, tex.solid(flagColors[i]), x, 37 - sag, 0, { rx: Math.PI, cast: false });
    }
    return g;
  }

  if (kind === 'flowerbed') {
    addBox(THREE, g, tex, 36, 7, 18, tex.mat('wood-planks'), 0, 3.5, 0);
    addBox(THREE, g, tex, 30, 5, 13, tex.mat('leaves-oak'), 0, 8, 0);
    const blooms = [0xffeb57, 0xf68187, 0x94fdff, 0xffa214];
    for (let i = 0; i < 4; i += 1) {
      addBox(THREE, g, tex, 4, 3.5, 4, tex.solid(blooms[i]), -10 + i * 6.5, 11.5, (i % 2 ? 2.5 : -2.5), { cast: false });
    }
    return g;
  }

  return buildVillageProp3D(THREE, 'barrels', tex);
}

// ===========================================================================
// 4. VOLUMETRIC PIXEL-ART TREES & BUSHES
// ===========================================================================

export function buildTree3D(THREE, kind = 'oak', tex) {
  const g = new THREE.Group();
  g.name = `tree-${kind}`;
  const bark = tex.mat('bark');

  if (kind === 'bush') {
    const leaf = tex.mat('leaves-oak');
    addIco(THREE, g, tex, 13, 1, leaf, 0, 10, 0);
    addIco(THREE, g, tex, 10, 1, leaf, -9, 8, 4);
    addIco(THREE, g, tex, 9, 1, leaf, 9, 8, -3);
    return g;
  }

  if (kind === 'pine' || kind === 'snow-pine') {
    const leaf = kind === 'snow-pine' ? tex.mat('leaves-snow', 2, 2) : tex.mat('leaves-pine', 2, 2);
    addCyl(THREE, g, tex, 5, 7.5, 24, 7, bark, 0, 12, 0);
    addCone(THREE, g, tex, 26, 36, 7, leaf, 0, 34, 0);
    addCone(THREE, g, tex, 20, 32, 7, leaf, 0, 54, 0);
    addCone(THREE, g, tex, 13, 26, 7, leaf, 0, 72, 0);
    return g;
  }

  if (kind === 'palm') {
    const palmBark = tex.mat('bark', 1, 2, 0xcba36f);
    addCyl(THREE, g, tex, 4.5, 6.5, 24, 7, palmBark, 0, 12, 0, { rz: -0.08 });
    addCyl(THREE, g, tex, 3.5, 4.8, 28, 7, palmBark, 2, 36, 0, { rz: -0.14 });
    const frondMat = tex.mat('leaves-oak', 2, 1, 0x99e65f);
    for (let i = 0; i < 5; i += 1) {
      const a = (i / 5) * Math.PI * 2;
      addBox(THREE, g, tex, 26, 3, 9, frondMat, 4 + Math.cos(a) * 14, 49, Math.sin(a) * 14, { ry: -a, rz: -0.35 });
    }
    for (let i = 0; i < 3; i += 1) {
      const a = (i / 3) * Math.PI * 2;
      addIco(THREE, g, tex, 3, 0, tex.solid(0x5d2c28), 4 + Math.cos(a) * 4, 46, Math.sin(a) * 4);
    }
    return g;
  }

  if (kind === 'dead' || kind === 'charred') {
    const mat = kind === 'charred' ? tex.mat('volcanic-lava') : tex.mat('bark', 1, 2, 0x775c5b);
    addCyl(THREE, g, tex, 4, 7.5, 42, 6, mat, 0, 21, 0);
    addCyl(THREE, g, tex, 2, 3.8, 22, 5, mat, -9, 38, 2, { rz: 0.68 });
    addCyl(THREE, g, tex, 2, 3.5, 20, 5, mat, 9, 35, -3, { rz: -0.62 });
    addCyl(THREE, g, tex, 1.5, 3, 16, 5, mat, 2, 46, 7, { rx: 0.55 });
    return g;
  }

  if (kind === 'willow') {
    const mossLeaf = tex.mat('leaves-pine', 2, 2, 0x5ac54f);
    addCyl(THREE, g, tex, 6, 9, 30, 7, bark, 0, 15, 0);
    addIco(THREE, g, tex, 25, 1, mossLeaf, 0, 42, 0);
    addCyl(THREE, g, tex, 24, 28, 18, 8, mossLeaf, 0, 30, 0);
    return g;
  }

  // Lush volumetric oak / fruit / autumn multi-cluster crown (matches reference concept!)
  const leafKey = kind === 'autumn' ? 'leaves-autumn' : kind === 'fruit' ? 'leaves-fruit' : 'leaves-oak';
  const leafMat = tex.mat(leafKey, 2, 2);
  addCyl(THREE, g, tex, 5.5, 8.5, 30, 7, bark, 0, 15, 0);
  addIco(THREE, g, tex, 22, 1, leafMat, 0, 46, 0);
  addIco(THREE, g, tex, 17, 1, leafMat, -13, 39, 7);
  addIco(THREE, g, tex, 16, 1, leafMat, 13, 40, -6);
  addIco(THREE, g, tex, 14, 1, leafMat, 4, 57, 4);
  return g;
}

// ===========================================================================
// 5. ROCKS, ORES, CRYSTALS, CHESTS, STUMPS, MUSHROOMS & HERBS
// ===========================================================================

export function buildRock3D(THREE, kind = 'stone', tex) {
  const g = new THREE.Group();
  g.name = `rock-${kind}`;

  if (kind === 'crystal') {
    const cMat = tex.mat('arcane-crystal', 1, 2);
    addCone(THREE, g, tex, 7, 30, 6, cMat, 0, 15, 0);
    addCone(THREE, g, tex, 5, 22, 6, cMat, -9, 10, 5, { rz: 0.28 });
    addCone(THREE, g, tex, 4.5, 19, 6, cMat, 8, 9, -4, { rz: -0.26 });
    return g;
  }

  if (kind === 'chest') {
    addBox(THREE, g, tex, 24, 13, 17, tex.mat('wood-planks'), 0, 6.5, 0);
    addCyl(THREE, g, tex, 8.5, 8.5, 24, 8, tex.mat('wood-planks'), 0, 13, 0, { rz: Math.PI / 2 });
    // Gold lock clasp & iron bands
    addBox(THREE, g, tex, 5, 6, 2, tex.solid(0xffc825, { emissive: 0xffa214, emissiveIntensity: 0.35 }), 0, 11, 9);
    addBox(THREE, g, tex, 25, 2.5, 18, tex.solid(0xffc825), 0, 12.5, 0);
    return g;
  }

  if (kind === 'stump') {
    addCyl(THREE, g, tex, 9, 11, 12, 8, tex.mat('bark'), 0, 6, 0);
    addCyl(THREE, g, tex, 8.2, 8.2, 1.5, 8, tex.solid(0xd4a373), 0, 12.2, 0, { cast: false });
    return g;
  }

  if (kind === 'mushroom') {
    const cap = tex.solid(0xc64524);
    const stem = tex.solid(0xf9e6cf);
    for (const [x, z, sc] of [[0, 0, 1.0], [-9, 5, 0.72], [8, 4, 0.65]]) {
      addCyl(THREE, g, tex, 3 * sc, 4 * sc, 10 * sc, 6, stem, x, 5 * sc, z);
      addCone(THREE, g, tex, 10 * sc, 9 * sc, 8, cap, x, 13 * sc, z);
    }
    return g;
  }

  if (kind === 'herbs') {
    const leaf = tex.mat('leaves-oak');
    addCone(THREE, g, tex, 10, 14, 6, leaf, 0, 7, 0);
    addCone(THREE, g, tex, 7, 11, 6, leaf, -7, 5.5, 4);
    addIco(THREE, g, tex, 3.2, 0, tex.solid(0xffeb57, { emissive: 0xffc825, emissiveIntensity: 0.45 }), 0, 14, 0, { cast: false });
    addIco(THREE, g, tex, 2.8, 0, tex.solid(0x94fdff, { emissive: 0x00cdf9, emissiveIntensity: 0.45 }), -7, 11, 4, { cast: false });
    return g;
  }

  if (kind === 'coal') {
    const mat = tex.mat('volcanic-lava');
    addIco(THREE, g, tex, 15, 0, mat, 0, 9, 0);
    addIco(THREE, g, tex, 10, 0, mat, 11, 6, 6);
    return g;
  }

  if (kind === 'gold') {
    addIco(THREE, g, tex, 16, 0, tex.mat('rock-ore'), 0, 10, 0);
    const goldMat = tex.solid(0xffc825, { emissive: 0xffa214, emissiveIntensity: 0.45 });
    addIco(THREE, g, tex, 5.5, 0, goldMat, -7, 16, 6);
    addIco(THREE, g, tex, 5, 0, goldMat, 8, 14, -4);
    return g;
  }

  const mat = kind === 'ore' ? tex.mat('rock-ore') : tex.mat('rock-cave');
  addIco(THREE, g, tex, 16, 0, mat, 0, 10, 0);
  addIco(THREE, g, tex, 11, 0, mat, -11, 7, 6);
  addIco(THREE, g, tex, 9, 0, mat, 10, 6, -5);
  return g;
}

// ===========================================================================
// 6. ALL 12 MONUMENTAL STRUCTURES & BIOME LANDMARKS
// ===========================================================================

export function buildMonument3D(THREE, spriteKey, tex) {
  const g = new THREE.Group();
  g.name = `monument-${spriteKey}`;

  if (spriteKey === 'castle-keep') {
    const stone = tex.mat('stone-castle', 3, 2);
    const wall = tex.mat('stone-castle', 4, 2);
    // Outer curtain fortress base
    addBox(THREE, g, tex, 140, 56, 124, wall, 0, 28, 0);
    // Elevated inner keep
    addBox(THREE, g, tex, 76, 46, 68, stone, 0, 74, -6);
    for (let bx = -32; bx <= 32; bx += 16) {
      addBox(THREE, g, tex, 9, 9, 8, stone, bx, 101, 28);
      addBox(THREE, g, tex, 9, 9, 8, stone, bx, 101, -38);
    }
    // 4 Corner round towers with crenellations & royal blue banners
    for (const [tx, tz] of [[-68, -60], [68, -60], [-68, 60], [68, 60]]) {
      addCyl(THREE, g, tex, 20, 22, 86, 10, stone, tx, 43, tz);
      addCrenellations(THREE, g, tex, 19, 86, 8, tex.mat('stone-castle'), 7, 8, 6);
      addBannerFlag(THREE, g, tex, tx, 90, tz, 24, 0x2b6cb0);
    }
    // Arched portcullis gate (+Z)
    addBox(THREE, g, tex, 34, 34, 6, tex.solid(0x1a1932), 0, 17, 62);
    addBox(THREE, g, tex, 42, 8, 8, tex.mat('cobble'), 0, 36, 62);
    return g;
  }

  if (spriteKey === 'tavern') {
    addBox(THREE, g, tex, 124, 10, 96, tex.mat('cobble', 4, 2), 0, 5, 0);
    const lower = makeWallMats(tex.mat('timber-door'), tex.mat('stone-castle', 3, 1), tex.mat('wood-planks'));
    addBox(THREE, g, tex, 114, 34, 86, lower, 0, 27, 0);
    addBox(THREE, g, tex, 120, 34, 92, tex.mat('timber-window', 2, 1), 0, 60, 0);
    addGableRoof(THREE, g, tex, 120, 92, 34, 77, tex.mat('roof-terracotta', 4, 2), tex.mat('timber-window'));
    addChimney(THREE, g, tex, 36, 78, -20, 40, 16);
    return g;
  }

  if (spriteKey === 'town-hall') {
    addBox(THREE, g, tex, 136, 10, 102, tex.mat('cobble', 4, 2), 0, 5, 0);
    const walls = makeWallMats(tex.mat('timber-door'), tex.mat('timber-window', 3, 1), tex.mat('wood-planks'));
    addBox(THREE, g, tex, 126, 52, 92, walls, 0, 36, 0);
    addGableRoof(THREE, g, tex, 126, 92, 36, 62, tex.mat('roof-terracotta', 4, 2), tex.mat('timber-window'));
    // Central clock belfry spire
    addBox(THREE, g, tex, 34, 36, 34, tex.mat('timber-window'), 0, 96, 8);
    addCone(THREE, g, tex, 26, 36, 4, tex.mat('roof-terracotta', 2, 2), 0, 132, 8, { ry: Math.PI / 4 });
    // Golden clock face
    addCyl(THREE, g, tex, 9, 9, 2, 10, tex.solid(0xffeb57, { emissive: 0xffc825, emissiveIntensity: 0.45 }), 0, 96, 26, { rx: Math.PI / 2 });
    return g;
  }

  if (spriteKey === 'bakery-herbalist') {
    addBox(THREE, g, tex, 108, 8, 86, tex.mat('cobble', 3, 2), 0, 4, 0);
    const walls = makeWallMats(tex.mat('timber-door'), tex.mat('timber-window', 2, 1), tex.mat('wood-planks'));
    addBox(THREE, g, tex, 98, 40, 76, walls, 0, 28, 0);
    addGableRoof(THREE, g, tex, 98, 76, 30, 48, tex.mat('roof-terracotta', 3, 2), tex.mat('timber-window'));
    addChimney(THREE, g, tex, -28, 48, -16, 34, 14);
    for (const sx of [-28, 28]) {
      addBox(THREE, g, tex, 22, 6, 8, tex.mat('wood-planks'), sx, 13, 41);
      addBox(THREE, g, tex, 18, 4, 6, tex.mat('leaves-oak'), sx, 17, 41);
    }
    return g;
  }

  if (spriteKey === 'nordic-lodge') {
    addBox(THREE, g, tex, 114, 8, 88, tex.mat('cobble', 3, 2), 0, 4, 0);
    const logs = makeWallMats(tex.mat('timber-door'), tex.mat('nordic-logs', 2, 1), tex.mat('nordic-logs'));
    addBox(THREE, g, tex, 104, 42, 78, logs, 0, 29, 0);
    // Heavy snow-blanketed pitched roof
    addGableRoof(THREE, g, tex, 104, 78, 34, 50, tex.mat('leaves-snow', 3, 2, 0xffffff), tex.mat('nordic-logs'));
    addChimney(THREE, g, tex, 28, 52, -16, 36, 15);
    return g;
  }

  if (spriteKey === 'oasis-bazaar') {
    const sand = tex.mat('sandstone', 3, 2);
    addBox(THREE, g, tex, 112, 46, 92, sand, 0, 23, 0);
    addBox(THREE, g, tex, 62, 30, 56, tex.mat('sandstone', 2, 1), -12, 61, -10);
    // Striped bazaar awning + crates
    addBox(THREE, g, tex, 46, 3.5, 28, tex.mat('awning-red', 2, 1), -28, 30, 54, { rx: 0.25 });
    addBox(THREE, g, tex, 22, 14, 16, tex.mat('crates'), -32, 7, 56);
    addBox(THREE, g, tex, 20, 12, 14, tex.mat('crates'), 30, 6, 52);
    addBox(THREE, g, tex, 22, 28, 4, tex.mat('wood-planks'), 18, 14, 46.5);
    return g;
  }

  if (spriteKey === 'harbor-house') {
    // Stilted dock deck over wood pilings + golden thatched lodge
    for (const [px, pz] of [[-46, -34], [46, -34], [-46, 34], [46, 34], [0, -34], [0, 34]]) {
      addCyl(THREE, g, tex, 4, 4.5, 24, 6, tex.mat('bark'), px, 12, pz);
    }
    addBox(THREE, g, tex, 106, 5, 82, tex.mat('wood-planks', 3, 2), 0, 24, 0);
    addBox(THREE, g, tex, 78, 36, 56, tex.mat('wood-planks', 2, 1), 0, 44, -4);
    addGableRoof(THREE, g, tex, 78, 56, 26, 62, tex.mat('thatch', 3, 2), tex.mat('wood-planks'));
    return g;
  }

  if (spriteKey === 'volcanic-bastion') {
    const lava = tex.mat('volcanic-lava', 3, 2);
    addBox(THREE, g, tex, 134, 54, 116, lava, 0, 27, 0);
    addBox(THREE, g, tex, 66, 46, 60, lava, 0, 74, -8);
    for (const [tx, tz] of [[-62, -52], [62, -52], [-62, 52], [62, 52]]) {
      addBox(THREE, g, tex, 28, 74, 28, lava, tx, 37, tz);
      // Flaming volcanic corner braziers
      addCone(THREE, g, tex, 10, 20, 6, tex.solid(0xffa214, { emissive: 0xff6a1a, emissiveIntensity: 1.0, basic: true }), tx, 84, tz, { cast: false });
    }
    addBox(THREE, g, tex, 32, 34, 6, tex.solid(0x0e071b), 0, 17, 58.5);
    return g;
  }

  if (spriteKey === 'arcane-spire') {
    const stone = tex.mat('stone-castle', 2, 4, 0x657392);
    const crystal = tex.mat('arcane-crystal', 2, 2);
    addCyl(THREE, g, tex, 28, 34, 16, 10, tex.mat('cobble', 3, 1), 0, 8, 0);
    addCyl(THREE, g, tex, 22, 28, 108, 10, stone, 0, 70, 0);
    addCone(THREE, g, tex, 30, 56, 10, tex.solid(0x2a2f4e), 0, 152, 0);
    // Glowing cyan crystal clusters jutting from tower balconies
    for (let i = 0; i < 4; i += 1) {
      const a = (i * Math.PI) / 2 + 0.4;
      addCone(THREE, g, tex, 7, 26, 6, crystal, Math.cos(a) * 26, 62 + (i % 2) * 32, Math.sin(a) * 26, { rz: Math.cos(a) * -0.35, rx: Math.sin(a) * 0.35 });
    }
    const orb = addIco(THREE, g, tex, 9, 1, tex.solid(0x94fdff, { emissive: 0x00cdf9, emissiveIntensity: 1.0, basic: true }), 0, 184, 0, { cast: false });
    g.userData.glowMesh = orb;
    return g;
  }

  if (spriteKey === 'desert-pyramid') {
    const sand = tex.mat('sandstone', 4, 2);
    const tiers = [
      [166, 22, 166, 11],
      [134, 22, 134, 33],
      [102, 22, 102, 55],
      [70, 22, 70, 77],
      [38, 20, 38, 98]
    ];
    for (const [w, h, d, y] of tiers) addBox(THREE, g, tex, w, h, d, sand, 0, y, 0);
    // Gleaming golden capstone
    addCone(THREE, g, tex, 22, 24, 4, tex.solid(0xffc825, { emissive: 0xffa214, emissiveIntensity: 0.3 }), 0, 120, 0, { ry: Math.PI / 4 });
    // Front tomb entrance portico (+Z)
    addBox(THREE, g, tex, 42, 34, 26, tex.mat('sandstone', 2, 1), 0, 17, 78);
    addBox(THREE, g, tex, 20, 24, 6, tex.solid(0x1c121c), 0, 12, 90);
    return g;
  }

  if (spriteKey === 'coastal-lighthouse') {
    addCyl(THREE, g, tex, 26, 32, 28, 10, tex.mat('stone-castle', 3, 1), 0, 14, 0);
    addCyl(THREE, g, tex, 22, 26, 30, 10, tex.solid(0xf9e6cf), 0, 43, 0);
    addCyl(THREE, g, tex, 19, 22, 30, 10, tex.mat('stone-castle', 2, 1), 0, 73, 0);
    addCyl(THREE, g, tex, 16, 19, 28, 10, tex.solid(0xf9e6cf), 0, 102, 0);
    // Gallery deck + glowing beacon lantern room + crimson conical roof
    addCyl(THREE, g, tex, 23, 21, 5, 10, tex.solid(0x272727), 0, 118, 0);
    const beacon = addCyl(THREE, g, tex, 13, 13, 20, 8, tex.solid(0xffeb57, { emissive: 0xffc825, emissiveIntensity: 1.0, basic: true }), 0, 130, 0, { cast: false });
    addCone(THREE, g, tex, 19, 22, 10, tex.mat('roof-terracotta', 2, 1), 0, 151, 0);
    g.userData.glowMesh = beacon;
    return g;
  }

  if (spriteKey === 'ruin-arch') {
    const stone = tex.mat('cobble', 2, 2);
    // Arched bridge span + stepped approaches
    addBox(THREE, g, tex, 132, 12, 46, stone, 0, 18, 0);
    addBox(THREE, g, tex, 36, 14, 48, stone, -56, 7, 0);
    addBox(THREE, g, tex, 36, 14, 48, stone, 56, 7, 0);
    // Towering ancient triumphal stone archway + mossy patches
    addBox(THREE, g, tex, 18, 62, 20, tex.mat('stone-castle', 1, 3), -26, 54, 0);
    addBox(THREE, g, tex, 18, 62, 20, tex.mat('stone-castle', 1, 3), 26, 54, 0);
    addBox(THREE, g, tex, 76, 16, 22, tex.mat('stone-castle', 3, 1), 0, 89, 0);
    addIco(THREE, g, tex, 10, 0, tex.mat('leaves-oak'), -24, 86, 8);
    addIco(THREE, g, tex, 9, 0, tex.mat('leaves-oak'), 20, 94, -6);
    return g;
  }

  return buildMonument3D(THREE, 'tavern', tex);
}
