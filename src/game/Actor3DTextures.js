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
  'magma-rock': [0xe04826, 0.085],
  'ice-crystal': [0x00cdf9, 0.14],
  'abyss-runes': [0xa040ff, 0.24],
  'flame-blade': [0xff6a1a, 0.65],
  'fireball-ember': [0xffa214, 0.92],
  'slime-green': [0x33984b, 0.16]
};

/** Contraste PBR estilizado AAA (metalness/roughness) por superfície, mantendo pixel art NearestFilter. */
const SURFACE_PBR = {
  'knight-plate': { metalness: 0.62, roughness: 0.32 },
  'dark-armor': { metalness: 0.58, roughness: 0.36 },
  'guard-mail': { metalness: 0.52, roughness: 0.42 },
  'steel-blade': { metalness: 0.78, roughness: 0.22 },
  'flame-blade': { metalness: 0.7, roughness: 0.24 },
  'royal-shield': { metalness: 0.55, roughness: 0.34 },
  'gold-feathers': { metalness: 0.45, roughness: 0.38 },
  'slime-green': { metalness: 0.05, roughness: 0.16 },
  'ice-crystal': { metalness: 0.18, roughness: 0.14 },
  'abyss-runes': { metalness: 0.45, roughness: 0.34 },
  'dragon-scales': { metalness: 0.24, roughness: 0.44 },
  'magma-rock': { metalness: 0.12, roughness: 0.68 }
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
 * Zero WebGL warnings: textures are ONLY created & bound inside Image.onload after full pixel decode!
 * Safe in headless Node tests (gracefully falls back to palette colors without DOM Image).
 */
export function loadActor3DTextures(THREE, buildTag = '', options = {}) {
  const suffix = buildTag ? `?v=${encodeURIComponent(buildTag)}` : '';
  const hasDomImage = typeof Image !== 'undefined';
  const useStandard = options.quality !== 'low' && typeof THREE.MeshStandardMaterial === 'function';

  const textures = {};
  const boundEntries = new Map(); // name -> [{ material, rx, ry, tint }]
  const clonedTextures = [];
  const materials = {};
  const matCache = new Map();
  const solidCache = new Map();
  const geoCache = new Map();
  let disposed = false;

  const makeMat = (opts, pbr) => {
    if (useStandard) {
      return new THREE.MeshStandardMaterial({
        ...opts,
        metalness: pbr?.metalness ?? 0.06,
        roughness: pbr?.roughness ?? 0.82
      });
    }
    return new THREE.MeshLambertMaterial(opts);
  };

  const bindTextureWhenReady = (name, material, rx, ry, tint) => {
    const loaded = textures[name];
    if (loaded && hasImageData(loaded)) {
      let mTex = loaded;
      if (rx !== 1 || ry !== 1) {
        mTex = configurePixelTexture(THREE, loaded.clone(), rx, ry);
        mTex.needsUpdate = true;
        clonedTextures.push(mTex);
      }
      material.map = mTex;
      material.color.setHex(tint);
      material.needsUpdate = true;
      return;
    }
    let list = boundEntries.get(name);
    if (!list) {
      list = [];
      boundEntries.set(name, list);
    }
    list.push({ material, rx, ry, tint });
  };

  for (const name of ACTOR_3D_TEXTURE_NAMES) {
    textures[name] = null;
    boundEntries.set(name, []);
    const em = DEFAULT_EMISSIVE[name];
    const opts = {
      color: FALLBACK_COLORS[name] ?? 0xffffff,
      map: null
    };
    if (em) {
      opts.emissive = new THREE.Color(em[0]);
      opts.emissiveIntensity = em[1];
    }
    const baseMat = makeMat(opts, SURFACE_PBR[name]);
    materials[name] = baseMat;
    boundEntries.get(name).push({ material: baseMat, rx: 1, ry: 1, tint: 0xffffff });

    if (hasDomImage) {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        if (disposed || !img.complete || (img.naturalWidth || img.width) <= 0) return;
        const tex = new THREE.Texture(img);
        configurePixelTexture(THREE, tex, 1, 1);
        tex.needsUpdate = true;
        textures[name] = tex;
        const waiting = boundEntries.get(name);
        if (waiting) {
          for (const entry of waiting) {
            let mTex = tex;
            if (entry.rx !== 1 || entry.ry !== 1) {
              mTex = configurePixelTexture(THREE, tex.clone(), entry.rx, entry.ry);
              mTex.needsUpdate = true;
              clonedTextures.push(mTex);
            }
            entry.material.map = mTex;
            entry.material.color.setHex(entry.tint);
            entry.material.needsUpdate = true;
          }
          waiting.length = 0;
        }
      };
      img.src = `assets/textures3d/actors/${name}.png${suffix}`;
    }
  }

  /**
   * Returns a cached 3D actor material with optional tint, UV tiling, emissive, or opacity.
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

    const fallbackColor = tint !== 0xffffff ? tint : (FALLBACK_COLORS[name] ?? 0xffffff);
    const opts = {
      color: fallbackColor,
      map: null,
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
    const m = makeMat(opts, SURFACE_PBR[name]);
    bindTextureWhenReady(name, m, rx, ry, tint);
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
    opacity = 1,
    metalness = 0.08,
    roughness = 0.78
  } = {}) => {
    const key = `${color}|${emissive}|${emissiveIntensity}|${basic ? 1 : 0}|${doubleSide ? 1 : 0}|${transparent ? 1 : 0}|${opacity}|${metalness}|${roughness}`;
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
      m = makeMat(opts, { metalness, roughness });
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
    disposed = true;
    boundEntries.clear();
    for (const t of clonedTextures) t?.dispose?.();
    clonedTextures.length = 0;
    for (const t of Object.values(textures)) t?.dispose?.();
    for (const m of Object.values(materials)) m?.dispose?.();
    for (const m of matCache.values()) m?.dispose?.();
    for (const m of solidCache.values()) m?.dispose?.();
    for (const g of geoCache.values()) g?.dispose?.();
    for(const shape of ['muscle','crag','chest','cape','wing','sail'])unit[shape]?.dispose();
    matCache.clear();
    solidCache.clear();
    geoCache.clear();
  };

  return { textures, materials, mat, solid, geo, unit, dispose };
}
