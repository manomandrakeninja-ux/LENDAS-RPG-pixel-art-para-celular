/**
 * Actor3DTextures.js — Crisp Nano Banana 3D actor, NPC, monster, mount & dragon texture/material/geometry pool.
 *
 * All 24 textures live in public/assets/textures3d/actors/*.png (64x64 Endesga-64, NearestFilter, no mipmaps).
 * Zero WebGL warnings: texture.needsUpdate is ONLY set once the PNG image finishes decoding.
 * Shared unit geometries (tex.unit.{box,cyl,cone,sphere,octa,plane}) eliminate per-actor GPU allocations.
 */

export const ACTOR_3D_TEXTURE_NAMES = Object.freeze([
  // Pack 1: Hero & NPC Clothing / Armor
  'knight-plate', 'crimson-cape', 'leather-tunic', 'dark-armor',
  'apothecary-dress', 'merchant-robe', 'guard-mail', 'skin-hair',
  // Pack 2: Monster & Boss Skins
  'slime-green', 'beast-fur', 'orc-scales', 'bone-armor',
  'magma-rock', 'ice-crystal', 'gold-feathers', 'abyss-runes',
  // Pack 3: Dragon, Mount & Weapons
  'dragon-scales', 'dragon-wing', 'horse-coat', 'sheep-wool',
  'steel-blade', 'flame-blade', 'royal-shield', 'fireball-ember'
]);

const FALLBACK_COLORS = {
  'knight-plate': 0xb4b4b4,
  'crimson-cape': 0xc64524,
  'leather-tunic': 0x8a4836,
  'dark-armor': 0x3d3d3d,
  'apothecary-dress': 0x33984b,
  'merchant-robe': 0x1e6f50,
  'guard-mail': 0x657392,
  'skin-hair': 0xf6ca9f,
  'slime-green': 0x5ac54f,
  'beast-fur': 0x858585,
  'orc-scales': 0x494834,
  'bone-armor': 0xf9e6cf,
  'magma-rock': 0x391f21,
  'ice-crystal': 0x00cdf9,
  'gold-feathers': 0xffc825,
  'abyss-runes': 0x2a2f4e,
  'dragon-scales': 0x8e251d,
  'dragon-wing': 0xe07438,
  'horse-coat': 0x8a4836,
  'sheep-wool': 0xf9e6cf,
  'steel-blade': 0xc7cfdd,
  'flame-blade': 0xffa214,
  'royal-shield': 0x2b6cb0,
  'fireball-ember': 0xffeb57
};

const DEFAULT_EMISSIVE = {
  'magma-rock': [0xe04826, 0.36],
  'ice-crystal': [0x00cdf9, 0.32],
  'abyss-runes': [0xa040ff, 0.42],
  'flame-blade': [0xff6a1a, 0.55],
  'fireball-ember': [0xffa214, 0.85],
  'slime-green': [0x33984b, 0.14]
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
  if (hasImageData(texture)) texture.needsUpdate = true;
  return texture;
}

/**
 * Loads all 24 crisp Nano Banana 3D actor textures and returns a cached material & unit-geometry bundle.
 * Safe in headless Node tests (gracefully falls back to Lambert palette colors without DOM Image).
 */
export function loadActor3DTextures(THREE, buildTag = '') {
  const suffix = buildTag ? `?v=${encodeURIComponent(buildTag)}` : '';
  const hasDomLoader = typeof Image !== 'undefined' && typeof THREE.TextureLoader === 'function';
  const loader = hasDomLoader ? new THREE.TextureLoader() : null;

  const textures = {};
  const clonesByBase = new Map();
  const materials = {};
  const matCache = new Map();
  const solidCache = new Map();
  const geoCache = new Map();

  for (const name of ACTOR_3D_TEXTURE_NAMES) {
    let tex = null;
    if (loader) {
      clonesByBase.set(name, []);
      tex = loader.load(`assets/textures3d/actors/${name}.png${suffix}`, (loaded) => {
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
    const em = DEFAULT_EMISSIVE[name];
    const opts = {
      color: tex ? 0xffffff : (FALLBACK_COLORS[name] ?? 0xffffff),
      map: tex
    };
    if (em) {
      opts.emissive = new THREE.Color(em[0]);
      opts.emissiveIntensity = em[1];
    }
    materials[name] = new THREE.MeshLambertMaterial(opts);
  }

  /**
   * Returns a cached MeshLambertMaterial for a 3D actor texture key with optional tint, UV tiling, emissive, or opacity.
   * Accepts either `mat(name, { rx, ry, tint, emissive, emissiveIntensity, doubleSide, transparent, opacity })`
   * or shorthand `mat(name, tintHex)`.
   */
  const mat = (name, options = {}) => {
    const o = typeof options === 'number' ? { tint: options } : (options || {});
    const rx = o.rx ?? 1;
    const ry = o.ry ?? 1;
    const tint = o.tint ?? 0xffffff;
    const emissive = o.emissive ?? 0;
    const emissiveIntensity = o.emissiveIntensity ?? 0;
    const doubleSide = Boolean(o.doubleSide);
    const transparent = Boolean(o.transparent);
    const opacity = o.opacity ?? 1;

    if (
      rx === 1 && ry === 1 && tint === 0xffffff && !emissive && !doubleSide && !transparent && opacity === 1
      && materials[name]
    ) {
      return materials[name];
    }

    const key = `${name}|${rx}|${ry}|${tint}|${emissive}|${emissiveIntensity}|${doubleSide ? 1 : 0}|${transparent ? 1 : 0}|${opacity}`;
    if (matCache.has(key)) return matCache.get(key);

    const baseTex = textures[name] ?? null;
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
      map,
      transparent,
      opacity
    };
    if (doubleSide) opts.side = THREE.DoubleSide;
    if (emissive) {
      opts.emissive = new THREE.Color(emissive);
      opts.emissiveIntensity = emissiveIntensity || 0.45;
    } else if (DEFAULT_EMISSIVE[name]) {
      opts.emissive = new THREE.Color(DEFAULT_EMISSIVE[name][0]);
      opts.emissiveIntensity = DEFAULT_EMISSIVE[name][1];
    }
    const m = new THREE.MeshLambertMaterial(opts);
    matCache.set(key, m);
    return m;
  };

  /** Cached flat-color Endesga-64 material for eyes, skin, hair, boots, horns, claws, weapon hilts, glowing VFX. */
  const solid = (color, {
    emissive = 0,
    emissiveIntensity = 0,
    basic = false,
    doubleSide = false,
    transparent = false,
    opacity = 1
  } = {}) => {
    const key = `${color}|${emissive}|${emissiveIntensity}|${basic ? 1 : 0}|${doubleSide ? 1 : 0}|${transparent ? 1 : 0}|${opacity}`;
    if (solidCache.has(key)) return solidCache.get(key);
    const opts = { color, transparent, opacity };
    if (doubleSide) opts.side = THREE.DoubleSide;
    let m;
    if (basic) {
      m = new THREE.MeshBasicMaterial(opts);
    } else {
      if (emissive) {
        opts.emissive = new THREE.Color(emissive);
        opts.emissiveIntensity = emissiveIntensity || 0.5;
      }
      m = new THREE.MeshLambertMaterial(opts);
    }
    solidCache.set(key, m);
    return m;
  };

  /** Cached geometry factory so rigs reuse identical GPU buffers. */
  const geo = (key, create) => {
    if (!geoCache.has(key)) geoCache.set(key, create());
    return geoCache.get(key);
  };

  /** Shared unit primitives for zero-allocation skeletal limb building (scale to exact dimensions). */
  const unit = {
    box: geo('unit:box', () => new THREE.BoxGeometry(1, 1, 1)),
    cyl: geo('unit:cyl', () => new THREE.CylinderGeometry(0.5, 0.5, 1, 8)),
    cone: geo('unit:cone', () => new THREE.ConeGeometry(0.5, 1, 8)),
    sphere: geo('unit:sphere', () => new THREE.IcosahedronGeometry(0.5, 1)),
    octa: geo('unit:octa', () => new THREE.OctahedronGeometry(0.5, 0)),
    plane: geo('unit:plane', () => new THREE.PlaneGeometry(1, 1))
  };

  const dispose = () => {
    for (const t of Object.values(textures)) t?.dispose?.();
    for (const m of Object.values(materials)) m?.dispose?.();
    for (const m of matCache.values()) {
      if (m.map && !Object.values(textures).includes(m.map)) m.map.dispose?.();
      m.dispose?.();
    }
    for (const m of solidCache.values()) m?.dispose?.();
    for (const g of geoCache.values()) g?.dispose?.();
    matCache.clear();
    solidCache.clear();
    geoCache.clear();
  };

  return { textures, materials, mat, solid, geo, unit, dispose };
}
