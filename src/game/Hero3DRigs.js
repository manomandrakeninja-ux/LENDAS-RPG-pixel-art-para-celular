/**
 * Hero3DRigs.js — Articulated 3D skeletal models & realistic animations for
 * ALL 7 playable Hero skins and ALL 23 Camp/Village NPCs in LENDAS 3D.
 *
 * Coordinate & scale convention (matches World3DRenderer.js / World3DMeshes.js 1:1):
 *   - 1 unit = 1 world px; Phaser (wx, wy) -> Three.js (X = wx, Y = up, Z = wy)
 *   - Feet rest cleanly at Y = 0; local forward (rotation.y = 0) faces +Z (South)
 *   - Character's RIGHT side is -X (weapon hand), LEFT side is +X (shield arm)
 *   - Shared unit geometries per THREE instance -> zero per-spawn GPU buffer leaks
 *   - Works in browser WebGL and headless Node unit tests (pure THREE, tex optional)
 */

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;

function shortestAngleDelta(from, to) {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

// ------------------------------------------------------------------ Shared Geometry & Material Helpers

const GEO_CACHE = new WeakMap();
const FALLBACK_MAT_CACHE = new WeakMap();

function getSharedGeos(THREE, tex) {
  if (tex?.unit?.box) {
    return {
      box: tex.unit.box,
      cyl: tex.unit.cyl,
      cyl6: tex.unit.cyl,
      cone: tex.unit.cone,
      sphere: tex.unit.sphere,
      oct: tex.unit.octa ?? tex.unit.sphere
    };
  }
  let g = GEO_CACHE.get(THREE);
  if (!g) {
    g = {
      box: new THREE.BoxGeometry(1, 1, 1),
      cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 8),
      cyl6: new THREE.CylinderGeometry(0.5, 0.5, 1, 6),
      cone: new THREE.ConeGeometry(0.5, 1, 6),
      sphere: new THREE.SphereGeometry(0.5, 8, 6),
      oct: new THREE.OctahedronGeometry(0.5, 0)
    };
    GEO_CACHE.set(THREE, g);
  }
  return g;
}

function getFallbackSolid(THREE, color, { emissive = 0x000000, emissiveIntensity = 0, transparent = false, opacity = 1, side = null } = {}) {
  let map = FALLBACK_MAT_CACHE.get(THREE);
  if (!map) { map = new Map(); FALLBACK_MAT_CACHE.set(THREE, map); }
  const key = `${color}:${emissive}:${emissiveIntensity}:${transparent ? 1 : 0}:${opacity}:${side ?? 0}`;
  let m = map.get(key);
  if (!m) {
    const opts = { color, transparent, opacity };
    if (emissive) {
      opts.emissive = new THREE.Color(emissive);
      opts.emissiveIntensity = emissiveIntensity;
    }
    if (side !== null) opts.side = side;
    m = new THREE.MeshLambertMaterial(opts);
    map.set(key, m);
  }
  return m;
}

/** Resolves a textured material from Actor3DTextures (`tex`) with automatic solid fallback. */
function actorMat(THREE, tex, texKey, color = 0xffffff, opts = {}) {
  const { rx = 1, ry = 1, tint = 0xffffff, emissive = 0x000000, emissiveIntensity = 0, transparent = false, opacity = 1, side = null } = opts;
  if (tex && texKey) {
    const hasTex = Boolean(tex.textures?.[texKey] || tex.materials?.[texKey]);
    if (hasTex && typeof tex.mat === 'function') {
      const m = tex.mat(texKey, { rx, ry, tint, emissive, emissiveIntensity, transparent, opacity, side });
      if (m) return m;
    }
    if (tex.materials?.[texKey] && tint === 0xffffff && !emissive && !transparent) {
      return tex.materials[texKey];
    }
  }
  if (tex && typeof tex.solid === 'function') {
    return tex.solid(color, { emissive, emissiveIntensity, transparent, opacity, side });
  }
  return getFallbackSolid(THREE, color, { emissive, emissiveIntensity, transparent, opacity, side });
}

function solidMat(THREE, tex, color, opts = {}) {
  if (tex && typeof tex.solid === 'function') return tex.solid(color, opts);
  return getFallbackSolid(THREE, color, opts);
}

function part(THREE, geos, geoName, mat, [sx, sy, sz], [px = 0, py = 0, pz = 0] = [], { castShadow = true, rot = null, name = '' } = {}) {
  const mesh = new THREE.Mesh(geos[geoName] ?? geos.box, mat);
  mesh.scale.set(sx, sy, sz);
  mesh.position.set(px, py, pz);
  if (rot) mesh.rotation.set(rot[0], rot[1], rot[2]);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = false;
  if (name) mesh.name = name;
  return mesh;
}

function clearGroup(group) {
  while (group.children.length > 0) group.remove(group.children[0]);
}

// ------------------------------------------------------------------ 3D Weapons, Tools & Shields

const ELEMENT_COLORS = Object.freeze({
  fire:   { blade: 0xffa214, emissive: 0xe04826, intensity: 0.72, gem: 0xffeb57 },
  frost:  { blade: 0x94fdff, emissive: 0x0098dc, intensity: 0.65, gem: 0xd5e8ef },
  poison: { blade: 0x5ac54f, emissive: 0x1e6f50, intensity: 0.58, gem: 0x99e65f },
  void:   { blade: 0xc85086, emissive: 0x622461, intensity: 0.75, gem: 0xf68187 },
  holy:   { blade: 0xffeb57, emissive: 0xffc825, intensity: 0.72, gem: 0xffffff }
});

/**
 * Builds an articulated 3D pixel-art weapon mesh with grip centered at local (0, 0, 0)
 * and blade/head extending along local +Y so socket rotation aims cleanly from the fist!
 */
function buildWeaponMesh3D(THREE, weaponLook, element, tex) {
  const geos = getSharedGeos(THREE, tex);
  const g = new THREE.Group();
  g.name = `weapon-${weaponLook || 'sword'}`;

  const elem = element ? ELEMENT_COLORS[element] : null;
  const woodMat = solidMat(THREE, tex, 0x6b3e26);
  const gripMat = solidMat(THREE, tex, 0x391f21);
  const goldMat = solidMat(THREE, tex, 0xffc825);
  const darkIron = solidMat(THREE, tex, 0x424c6e);
  const bladeTex = element === 'fire' ? 'flame-blade'
    : element === 'frost' ? 'ice-crystal'
    : element === 'void' ? 'abyss-runes'
    : element === 'holy' ? 'gold-feathers'
    : 'steel-blade';
  const bladeMat = elem
    ? actorMat(THREE, tex, bladeTex, elem.blade, { tint: elem.blade, emissive: elem.emissive, emissiveIntensity: elem.intensity })
    : actorMat(THREE, tex, 'steel-blade', 0xc7cfdd, { tint: 0xe6eef6 });
  const edgeMat = elem
    ? solidMat(THREE, tex, elem.gem, { emissive: elem.emissive, emissiveIntensity: 0.85 })
    : solidMat(THREE, tex, 0xf2f6fa);

  const look = String(weaponLook || 'sword').toLowerCase();

  if (look === 'axe' || look === 'hatchet') {
    const len = look === 'hatchet' ? 20 : 28;
    g.add(part(THREE, geos, 'box', woodMat, [2.2, len, 2.2], [0, len * 0.36, 0]));
    g.add(part(THREE, geos, 'box', gripMat, [2.6, 7, 2.6], [0, 0, 0]));
    g.add(part(THREE, geos, 'box', goldMat, [2.8, 2.2, 2.8], [0, -4.5, 0]));
    const headY = len * 0.74;
    g.add(part(THREE, geos, 'box', darkIron, [3.6, 5.5, 4.2], [0, headY, 0]));
    // Bearded pixel axe blade (curved double-tiered profile)
    g.add(part(THREE, geos, 'box', bladeMat, [2.0, 9.5, 7.5], [0, headY - 0.5, 4.5]));
    g.add(part(THREE, geos, 'box', edgeMat, [1.4, 11.0, 2.2], [0, headY - 0.8, 8.2]));
    if (look === 'axe') {
      g.add(part(THREE, geos, 'box', bladeMat, [1.8, 7.5, 5.2], [0, headY, -3.8]));
    }
  } else if (look === 'hammer' || look === 'club' || look === 'mace') {
    const len = 27;
    g.add(part(THREE, geos, 'box', woodMat, [2.4, len, 2.4], [0, len * 0.35, 0]));
    g.add(part(THREE, geos, 'box', gripMat, [2.8, 7, 2.8], [0, 0, 0]));
    g.add(part(THREE, geos, 'box', goldMat, [3.2, 2.2, 3.2], [0, -4.5, 0]));
    const headY = len * 0.76;
    g.add(part(THREE, geos, 'box', bladeMat, [7.2, 7.2, 11.5], [0, headY, 0]));
    g.add(part(THREE, geos, 'box', goldMat, [7.8, 2.2, 3.0], [0, headY, 0]));
    g.add(part(THREE, geos, 'box', edgeMat, [5.4, 5.4, 1.4], [0, headY, 6.0]));
    g.add(part(THREE, geos, 'box', edgeMat, [5.4, 5.4, 1.4], [0, headY, -6.0]));
  } else if (look === 'spear' || look === 'trident') {
    g.add(part(THREE, geos, 'cyl6', woodMat, [2.0, 38, 2.0], [0, 12, 0]));
    g.add(part(THREE, geos, 'box', goldMat, [2.8, 2.4, 2.8], [0, 30, 0]));
    g.add(part(THREE, geos, 'cone', bladeMat, [4.6, 11, 2.2], [0, 36.5, 0]));
    if (look === 'trident') {
      g.add(part(THREE, geos, 'box', goldMat, [10.5, 2.0, 2.0], [0, 31.5, 0]));
      g.add(part(THREE, geos, 'cone', edgeMat, [2.4, 7.5, 1.8], [-4.5, 36.0, 0]));
      g.add(part(THREE, geos, 'cone', edgeMat, [2.4, 7.5, 1.8], [4.5, 36.0, 0]));
    }
  } else if (look === 'staff' || look === 'wand') {
    g.add(part(THREE, geos, 'cyl6', woodMat, [2.3, 36, 2.3], [0, 11, 0]));
    g.add(part(THREE, geos, 'box', goldMat, [3.8, 2.8, 3.8], [0, 28, 0]));
    const gemColor = elem ? elem.gem : 0x00cdf9;
    const gemEmissive = elem ? elem.emissive : 0x0098dc;
    g.add(part(THREE, geos, 'oct', solidMat(THREE, tex, gemColor, { emissive: gemEmissive, emissiveIntensity: 0.9 }), [6.2, 7.2, 6.2], [0, 33, 0], { castShadow: false }));
  } else if (look === 'bow') {
    g.add(part(THREE, geos, 'box', woodMat, [2.2, 18, 2.4], [0, 0, 2.2]));
    g.add(part(THREE, geos, 'box', woodMat, [2.0, 9, 2.2], [0, 11, -0.5], { rot: [-0.55, 0, 0] }));
    g.add(part(THREE, geos, 'box', woodMat, [2.0, 9, 2.2], [0, -11, -0.5], { rot: [0.55, 0, 0] }));
    g.add(part(THREE, geos, 'box', solidMat(THREE, tex, 0xf9e6cf), [0.8, 26, 0.8], [0, 0, -2.8], { castShadow: false }));
  } else if (look === 'pickaxe') {
    g.add(part(THREE, geos, 'box', woodMat, [2.2, 24, 2.2], [0, 8, 0]));
    g.add(part(THREE, geos, 'box', darkIron, [3.0, 4.2, 16.5], [0, 19.5, 0]));
    g.add(part(THREE, geos, 'box', bladeMat, [2.4, 3.2, 4.5], [0, 18.2, 8.8], { rot: [0.32, 0, 0] }));
    g.add(part(THREE, geos, 'box', bladeMat, [2.4, 3.2, 4.5], [0, 18.2, -8.8], { rot: [-0.32, 0, 0] }));
  } else {
    // Sword / Sabre / Dagger (iconic crisp medieval pixel-art blade!)
    const isDagger = look === 'dagger';
    const isSabre = look === 'sabre';
    const bladeLen = isDagger ? 14 : 24;
    const bladeW = isDagger ? 2.8 : 4.2;
    // Pommel + Leather Grip (centered at y = 0!)
    g.add(part(THREE, geos, 'box', goldMat, [3.2, 2.8, 3.2], [0, -4.4, 0]));
    g.add(part(THREE, geos, 'box', gripMat, [2.2, 6.8, 2.4], [0, 0, 0]));
    // Beveled Crossguard
    g.add(part(THREE, geos, 'box', goldMat, [3.0, 2.4, isDagger ? 7.2 : 10.6], [0, 4.2, 0]));
    // Fuller / Steel Blade + Sharp Taper Tip
    g.add(part(THREE, geos, 'box', bladeMat, [1.5, bladeLen, bladeW], [0, 4.6 + bladeLen * 0.5, isSabre ? 0.6 : 0]));
    g.add(part(THREE, geos, 'box', edgeMat, [1.0, bladeLen - 1, 1.4], [0, 4.6 + bladeLen * 0.5, isSabre ? 2.0 : 0]));
    g.add(part(THREE, geos, 'cone', bladeMat, [bladeW * 0.9, 5.5, 1.6], [0, 4.6 + bladeLen + 2.6, isSabre ? 0.8 : 0], { rot: [0, Math.PI * 0.5, 0] }));
    // Glowing elemental fuller ridge
    if (elem) {
      g.add(part(THREE, geos, 'box', edgeMat, [2.1, bladeLen * 0.82, 1.2], [0, 5.5 + bladeLen * 0.45, 0], { castShadow: false }));
    }
  }

  return g;
}

/** Builds a crisp 3D layered medieval shield mounted cleanly on left forearm `shieldSocket`. */
function buildShieldMesh3D(THREE, shieldLook, tex) {
  const geos = getSharedGeos(THREE, tex);
  const g = new THREE.Group();
  g.name = `shield-${shieldLook || 'kite'}`;

  const look = String(shieldLook || 'kite').toLowerCase();
  const isWood = look.includes('wood') || look.includes('buckler');
  const isTower = look.includes('tower') || look.includes('aegis') || look.includes('titan');
  const isDemon = look.includes('demon') || look.includes('dragon') || look.includes('obsidian') || look.includes('void');

  const w = isTower ? 13 : isWood ? 10.5 : 11.5;
  const h = isTower ? 18 : isWood ? 12 : 15;
  const rimColor = isWood ? 0x6b3e26 : isDemon ? 0xc42430 : 0xffc825;
  const faceColor = isWood ? 0x8a4836 : isDemon ? 0x2a2f4e : 0x2e5cc0;

  const faceMat = isWood
    ? actorMat(THREE, tex, 'leather-tunic', faceColor, { tint: 0xd9a066 })
    : actorMat(THREE, tex, 'royal-shield', faceColor, { tint: isDemon ? 0xc44555 : 0xffffff });
  const rimMat = solidMat(THREE, tex, rimColor);
  const bossMat = solidMat(THREE, tex, isDemon ? 0xffa214 : 0xffeb57, isDemon ? { emissive: 0xe04826, emissiveIntensity: 0.45 } : {});

  // Shield body oriented facing +X (outward from left forearm) so when arm swings across chest it faces +Z!
  g.add(part(THREE, geos, 'box', rimMat, [2.2, h, w], [0, 0, 0]));
  g.add(part(THREE, geos, 'box', faceMat, [2.6, h - 2.2, w - 2.2], [0.3, 0, 0]));
  // Tapered bottom kite point
  if (!isWood && !isTower) {
    g.add(part(THREE, geos, 'box', rimMat, [2.1, 3.6, w * 0.62], [0, -h * 0.5 - 1.2, 0]));
  }
  // Central metallic boss / crest
  g.add(part(THREE, geos, 'oct', bossMat, [2.6, 4.2, 4.2], [1.4, 0.8, 0], { castShadow: false }));

  // Flash overlay mesh for golden Perfect Parry feedback
  const parryFlash = part(
    THREE, geos, 'box',
    solidMat(THREE, tex, 0xffeb57, { emissive: 0xffc825, emissiveIntensity: 1.0, transparent: true, opacity: 0.65 }),
    [3.4, h + 2, w + 2], [0.5, 0, 0], { castShadow: false, name: 'parryFlash' }
  );
  parryFlash.visible = false;
  g.add(parryFlash);
  g.userData.parryFlash = parryFlash;
  return g;
}

// ------------------------------------------------------------------ Shared Articulated 3D Humanoid Skeleton Builder

const BUILDS = Object.freeze({
  normal: { sx: 0.92, sy: 0.88, sz: 0.92 },
  slim:   { sx: 0.85, sy: 0.87, sz: 0.86 },
  stout:  { sx: 1.04, sy: 0.87, sz: 1.02 },
  dwarf:  { sx: 1.02, sy: 0.74, sz: 1.00 },
  child:  { sx: 0.72, sy: 0.66, sz: 0.74 },
  tall:   { sx: 0.94, sy: 0.95, sz: 0.94 }
});

/**
 * Core articulated humanoid skeleton builder shared by ALL 7 Heroes & ALL 23 NPCs.
 * Total natural height = ~50 units (feet strictly at Y = 0, facing +Z).
 */
function buildArticulatedHumanoid(THREE, spec, tex) {
  const geos = getSharedGeos(THREE, tex);
  const build = BUILDS[spec.build ?? 'normal'] ?? BUILDS.normal;
  const isGhost = Boolean(spec.ghostly);

  const root = new THREE.Group();
  root.name = spec.name ?? 'humanoid-3d';

  const bodyScale = new THREE.Group();
  bodyScale.scale.set(build.sx, build.sy, build.sz);
  root.add(bodyScale);

  const matOpts = isGhost ? { transparent: true, opacity: 0.88, emissive: 0x3a6b8a, emissiveIntensity: 0.35 } : {};
  const skinMat = solidMat(THREE, tex, spec.skin ?? 0xf6ca9f, matOpts);
  const hairMat = solidMat(THREE, tex, spec.hairColor ?? 0x5d2c28, matOpts);
  const eyeDark = solidMat(THREE, tex, spec.eyeColor ?? 0x1c121c, spec.eyeEmissive ? { emissive: spec.eyeColor, emissiveIntensity: 0.9 } : {});
  const eyeWhite = solidMat(THREE, tex, 0xf9f6f0);
  const torsoMat = spec.torsoTex
    ? actorMat(THREE, tex, spec.torsoTex, spec.torsoColor ?? 0x92a1b9, { tint: spec.torsoTint ?? 0xffffff, ...matOpts })
    : solidMat(THREE, tex, spec.torsoColor ?? 0x657392, matOpts);
  const pantsMat = solidMat(THREE, tex, spec.pantsColor ?? 0x3d3d4a, matOpts);
  const bootMat = solidMat(THREE, tex, spec.bootColor ?? 0x4a2f1e, matOpts);
  const beltMat = solidMat(THREE, tex, spec.beltColor ?? 0x391f21);
  const buckleMat = solidMat(THREE, tex, spec.buckleColor ?? 0xffc825);
  const sleeveMat = spec.sleeveColor ? solidMat(THREE, tex, spec.sleeveColor, matOpts) : torsoMat;
  const gloveMat = spec.gloveColor ? solidMat(THREE, tex, spec.gloveColor, matOpts) : skinMat;
  const trimMat = solidMat(THREE, tex, spec.trimColor ?? 0xc7cfdd, matOpts);

  // ---- HIPS (pelvis pivot at y = 20 so legs of length 20 touch Y = 0!) ----
  const BASE_HIP_Y = 20;
  const hips = new THREE.Group();
  hips.position.set(0, BASE_HIP_Y, 0);
  bodyScale.add(hips);

  // Pelvis + Belt + Buckle
  hips.add(part(THREE, geos, 'box', pantsMat, [13.2, 4.2, 8.2], [0, 0.4, 0]));
  hips.add(part(THREE, geos, 'box', beltMat, [14.2, 2.6, 9.0], [0, 2.2, 0]));
  hips.add(part(THREE, geos, 'box', buckleMat, [3.2, 2.8, 1.4], [0, 2.2, 4.4], { castShadow: false }));

  // Optional pleated skirt / armored tassets / robe lower hem
  let skirtFront = null, skirtBack = null;
  if (spec.dress || spec.skirtColor) {
    const skColor = spec.skirtColor ?? spec.torsoColor ?? 0x33984b;
    const skMat = spec.dressTex
      ? actorMat(THREE, tex, spec.dressTex, skColor, { tint: spec.skirtTint ?? 0xffffff, ...matOpts })
      : solidMat(THREE, tex, skColor, matOpts);
    const skH = spec.dress ? 14.5 : 8.5;
    skirtFront = new THREE.Group();
    skirtFront.position.set(0, 1.2, 0);
    skirtFront.add(part(THREE, geos, 'box', skMat, [14.8, skH, 9.4], [0, -skH * 0.5, 0]));
    if (spec.apronColor) {
      const apMat = solidMat(THREE, tex, spec.apronColor, matOpts);
      skirtFront.add(part(THREE, geos, 'box', apMat, [10.4, skH - 1.2, 1.6], [0, -skH * 0.48, 4.6]));
    }
    hips.add(skirtFront);
  } else if (spec.tabardColor) {
    const tbMat = solidMat(THREE, tex, spec.tabardColor, matOpts);
    skirtFront = new THREE.Group();
    skirtFront.position.set(0, 0.8, 4.0);
    skirtFront.add(part(THREE, geos, 'box', tbMat, [7.6, 8.8, 1.4], [0, -4.4, 0]));
    hips.add(skirtFront);
    skirtBack = new THREE.Group();
    skirtBack.position.set(0, 0.8, -4.0);
    skirtBack.add(part(THREE, geos, 'box', tbMat, [7.6, 8.8, 1.4], [0, -4.4, 0]));
    hips.add(skirtBack);
  }
  if (spec.tassets) {
    hips.add(part(THREE, geos, 'box', trimMat, [3.4, 6.2, 6.8], [-7.4, -2.0, 0]));
    hips.add(part(THREE, geos, 'box', trimMat, [3.4, 6.2, 6.8], [7.4, -2.0, 0]));
  }

  // ---- ARTICULATED LEGS (hip -> thigh -> knee/shin -> foot touching Y = 0) ----
  const buildLeg = (sideSign) => {
    const hipPivot = new THREE.Group();
    hipPivot.position.set(sideSign * 3.6, -0.5, 0);
    hips.add(hipPivot);
    // Upper thigh (length 9.5)
    hipPivot.add(part(THREE, geos, 'box', pantsMat, [4.8, 9.5, 5.2], [0, -4.6, 0]));
    if (spec.armoredLegs) {
      hipPivot.add(part(THREE, geos, 'box', trimMat, [5.1, 3.0, 5.6], [0, -8.8, 0.5])); // knee cop
    }
    // Articulated Knee / Shin Pivot (at y = -9.2 -> bottom of foot at y = -19.5 => Y = 0!)
    const shin = new THREE.Group();
    shin.position.set(0, -9.2, 0);
    hipPivot.add(shin);
    const shinMat = spec.armoredLegs ? trimMat : bootMat;
    shin.add(part(THREE, geos, 'box', shinMat, [4.5, 7.6, 4.8], [0, -3.8, 0]));
    // Foot / Boot sole extending slightly forward (+Z) so stride silhouette reads clearly!
    shin.add(part(THREE, geos, 'box', bootMat, [5.0, 3.4, 7.4], [0, -8.6, 1.1]));
    return { hip: hipPivot, shin };
  };
  const legL = buildLeg(1);   // +X = character's LEFT leg
  const legR = buildLeg(-1);  // -X = character's RIGHT leg

  // ---- TORSO (pivot above pelvis at y = 2.0) ----
  const torso = new THREE.Group();
  torso.position.set(0, 2.0, 0);
  hips.add(torso);

  // Chestplate / Tunic
  torso.add(part(THREE, geos, 'box', torsoMat, [14.2, 14.5, 8.8], [0, 7.2, 0]));
  // Optional vest / apron bib / armor breastplate / scarf / sash
  if (spec.plateChest) {
    torso.add(part(THREE, geos, 'box', trimMat, [13.2, 10.5, 2.0], [0, 8.4, 4.0]));
    torso.add(part(THREE, geos, 'box', buckleMat, [2.2, 8.5, 0.9], [0, 8.4, 4.9], { castShadow: false }));
  }
  if (spec.apronBib && spec.apronColor) {
    torso.add(part(THREE, geos, 'box', solidMat(THREE, tex, spec.apronColor), [9.8, 11.2, 1.4], [0, 6.2, 4.4]));
  }
  if (spec.vestColor) {
    const vm = solidMat(THREE, tex, spec.vestColor);
    torso.add(part(THREE, geos, 'box', vm, [4.4, 13.0, 9.4], [-5.2, 7.0, 0]));
    torso.add(part(THREE, geos, 'box', vm, [4.4, 13.0, 9.4], [5.2, 7.0, 0]));
  }
  if (spec.scarfColor) {
    const sm = solidMat(THREE, tex, spec.scarfColor);
    torso.add(part(THREE, geos, 'box', sm, [14.8, 3.6, 10.2], [0, 13.8, 0.2]));
  }
  if (spec.emblemColor) {
    torso.add(part(THREE, geos, 'box', solidMat(THREE, tex, spec.emblemColor), [4.4, 5.2, 0.8], [0, 8.0, 4.55], { castShadow: false }));
  }
  if (spec.backpackColor) {
    const pm = solidMat(THREE, tex, spec.backpackColor);
    torso.add(part(THREE, geos, 'box', pm, [10.6, 11.5, 6.0], [0, 8.0, -6.8]));
    torso.add(part(THREE, geos, 'cyl', solidMat(THREE, tex, spec.rollColor ?? 0xc64524), [3.6, 11.2, 3.6], [0, 14.5, -6.8], { rot: [0, 0, Math.PI * 0.5] }));
  }
  if (spec.quiver) {
    torso.add(part(THREE, geos, 'cyl6', solidMat(THREE, tex, 0x5d2c28), [3.4, 12.5, 3.4], [-3.2, 9.5, -5.8], { rot: [0.15, 0, -0.35] }));
    torso.add(part(THREE, geos, 'box', solidMat(THREE, tex, 0xf9e6cf), [2.4, 3.4, 2.4], [-5.0, 16.0, -6.2], { castShadow: false }));
  }
  if (spec.satchel) {
    torso.add(part(THREE, geos, 'box', solidMat(THREE, tex, 0x8a4836), [4.5, 5.4, 3.6], [7.2, 1.5, 2.2]));
  }

  // Back Weapon Sheath Socket (behind cape/shoulders)
  const backSocket = new THREE.Group();
  backSocket.position.set(1.5, 11.5, -6.4);
  // Diagonal across the back: hilt up-right (-X, +Y), blade down-left (+X, -Y)
  backSocket.rotation.set(0.14, 0, -2.35);
  torso.add(backSocket);

  // ---- 2-SEGMENT FLOWING 3D CAPE / SCARF TAIL ----
  let capeUpper = null, capeLower = null;
  if (spec.capeColor || spec.capeTex) {
    const capeMat = spec.capeTex
      ? actorMat(THREE, tex, spec.capeTex, spec.capeColor ?? 0xc42430, { tint: spec.capeTint ?? 0xffffff, ...matOpts })
      : solidMat(THREE, tex, spec.capeColor, matOpts);
    const capeW = spec.scarfTail ? 5.6 : 14.2;
    const capeLen = spec.scarfTail ? 11.0 : 12.2;
    capeUpper = new THREE.Group();
    capeUpper.position.set(spec.scarfTail ? 3.2 : 0, 13.8, -4.6);
    capeUpper.rotation.x = 0.14;
    capeUpper.add(part(THREE, geos, 'box', capeMat, [capeW, capeLen, 1.4], [0, -capeLen * 0.5, -0.4]));
    torso.add(capeUpper);

    capeLower = new THREE.Group();
    capeLower.position.set(0, -capeLen, -0.4);
    capeLower.rotation.x = 0.08;
    capeLower.add(part(THREE, geos, 'box', capeMat, [capeW * (spec.scarfTail ? 0.92 : 1.08), capeLen * 0.95, 1.3], [0, -capeLen * 0.48, 0]));
    capeUpper.add(capeLower);
  }

  // ---- HEAD PIVOT (at y = 15.2 above torso -> head top at ~50!) ----
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 15.2, 0);
  torso.add(headPivot);

  // Neck + Sculpted Stylized Head (13 x 12.5 x 12)
  headPivot.add(part(THREE, geos, 'cyl', skinMat, [4.2, 3.0, 4.2], [0, 0.8, 0], { castShadow: false }));
  headPivot.add(part(THREE, geos, 'box', skinMat, [12.4, 12.2, 11.6], [0, 7.6, 0]));

  // Crisp Pixel-Art Eyes + Glints + Brows (on +Z face!)
  headPivot.add(part(THREE, geos, 'box', eyeDark, [2.0, 2.4, 0.8], [-2.7, 7.6, 5.75], { castShadow: false }));
  headPivot.add(part(THREE, geos, 'box', eyeDark, [2.0, 2.4, 0.8], [2.7, 7.6, 5.75], { castShadow: false }));
  if (!spec.eyeEmissive) {
    headPivot.add(part(THREE, geos, 'box', eyeWhite, [0.9, 0.9, 0.5], [-2.2, 8.2, 6.0], { castShadow: false }));
    headPivot.add(part(THREE, geos, 'box', eyeWhite, [0.9, 0.9, 0.5], [3.2, 8.2, 6.0], { castShadow: false }));
  }
  // Eyebrows
  headPivot.add(part(THREE, geos, 'box', hairMat, [2.6, 0.9, 0.8], [-2.7, 9.6, 5.8], { castShadow: false }));
  headPivot.add(part(THREE, geos, 'box', hairMat, [2.6, 0.9, 0.8], [2.7, 9.6, 5.8], { castShadow: false }));

  // Optional Face Mask (bandit)
  if (spec.maskColor) {
    headPivot.add(part(THREE, geos, 'box', solidMat(THREE, tex, spec.maskColor), [12.8, 4.6, 6.2], [0, 4.2, 3.2]));
  }
  // Optional Beard / Mustache
  if (spec.beardColor) {
    const bm = solidMat(THREE, tex, spec.beardColor, matOpts);
    const bLen = spec.beardLen ?? 4.5;
    if (spec.mustacheOnly) {
      headPivot.add(part(THREE, geos, 'box', bm, [6.4, 1.8, 1.8], [0, 4.6, 5.9], { castShadow: false }));
    } else {
      headPivot.add(part(THREE, geos, 'box', bm, [10.8, bLen, 4.2], [0, 4.2 - bLen * 0.35, 4.6]));
      headPivot.add(part(THREE, geos, 'box', bm, [7.2, 2.0, 2.0], [0, 5.0, 5.9], { castShadow: false }));
    }
  }

  // Sculpted 3D Hair
  let hairTail = null;
  if (spec.hairStyle && spec.hairStyle !== 'bald') {
    // Top hair cap + back hair
    headPivot.add(part(THREE, geos, 'box', hairMat, [13.4, 4.4, 12.6], [0, 12.8, -0.3]));
    headPivot.add(part(THREE, geos, 'box', hairMat, [13.2, 8.8, 3.6], [0, 8.6, -5.2]));
    headPivot.add(part(THREE, geos, 'box', hairMat, [2.2, 6.5, 9.5], [-6.2, 9.4, -0.6]));
    headPivot.add(part(THREE, geos, 'box', hairMat, [2.2, 6.5, 9.5], [6.2, 9.4, -0.6]));
    // Front bangs
    headPivot.add(part(THREE, geos, 'box', hairMat, [12.8, 2.4, 2.0], [0, 11.4, 5.4]));

    if (spec.hairStyle === 'spiky') {
      headPivot.add(part(THREE, geos, 'cone', hairMat, [4.6, 5.2, 4.6], [-2.8, 16.0, 1.2], { rot: [0.2, 0, 0.3] }));
      headPivot.add(part(THREE, geos, 'cone', hairMat, [4.8, 5.8, 4.8], [1.8, 16.4, -0.4], { rot: [-0.15, 0, -0.25] }));
      headPivot.add(part(THREE, geos, 'cone', hairMat, [4.2, 4.6, 4.2], [4.2, 15.2, 1.8], { rot: [0.1, 0, -0.45] }));
    } else if (spec.hairStyle === 'long') {
      hairTail = new THREE.Group();
      hairTail.position.set(0, 7.0, -5.5);
      hairTail.add(part(THREE, geos, 'box', hairMat, [13.0, 13.5, 3.6], [0, -6.4, 0]));
      headPivot.add(hairTail);
      // Side flowing locks
      headPivot.add(part(THREE, geos, 'box', hairMat, [2.8, 10.5, 3.4], [-6.2, 3.5, 1.8]));
      headPivot.add(part(THREE, geos, 'box', hairMat, [2.8, 10.5, 3.4], [6.2, 3.5, 1.8]));
    } else if (spec.hairStyle === 'braids' || spec.hairStyle === 'ponytail') {
      hairTail = new THREE.Group();
      hairTail.position.set(0, 8.2, -5.8);
      hairTail.add(part(THREE, geos, 'box', hairMat, [4.4, 13.0, 4.0], [0, -6.2, -0.6]));
      headPivot.add(hairTail);
      if (spec.hairStyle === 'braids') {
        headPivot.add(part(THREE, geos, 'box', hairMat, [2.6, 9.5, 2.6], [-6.0, 3.5, 2.5]));
        headPivot.add(part(THREE, geos, 'box', hairMat, [2.6, 9.5, 2.6], [6.0, 3.5, 2.5]));
      }
    } else if (spec.hairStyle === 'bun') {
      headPivot.add(part(THREE, geos, 'sphere', hairMat, [6.4, 5.6, 6.4], [0, 16.2, -1.8]));
    }
  } else if (spec.hairStyle === 'bald') {
    // Elder fringe ring around sides & back
    headPivot.add(part(THREE, geos, 'box', hairMat, [13.2, 3.8, 4.2], [0, 8.4, -4.8]));
    headPivot.add(part(THREE, geos, 'box', hairMat, [2.0, 3.8, 7.6], [-6.2, 8.4, -1.2]));
    headPivot.add(part(THREE, geos, 'box', hairMat, [2.0, 3.8, 7.6], [6.2, 8.4, -1.2]));
  }

  // ---- HELMET / HAT / CROWN / HOOD + SWAYING PLUME ----
  let plumePivot = null;
  if (spec.hat) {
    const h = spec.hat;
    const hMat = h.tex
      ? actorMat(THREE, tex, h.tex, h.color ?? 0xc7cfdd, { tint: h.tint ?? 0xffffff })
      : solidMat(THREE, tex, h.color ?? 0xc7cfdd, h.emissive ? { emissive: h.emissive, emissiveIntensity: 0.35 } : {});

    if (h.kind === 'helm') {
      headPivot.add(part(THREE, geos, 'box', hMat, [14.2, 6.2, 13.6], [0, 12.6, 0]));
      headPivot.add(part(THREE, geos, 'box', hMat, [14.0, 8.2, 4.2], [0, 7.5, -5.0]));
      headPivot.add(part(THREE, geos, 'box', hMat, [2.4, 7.5, 9.6], [-6.4, 7.8, -0.8]));
      headPivot.add(part(THREE, geos, 'box', hMat, [2.4, 7.5, 9.6], [6.4, 7.8, -0.8]));
      // Visor ridge & brow guard
      headPivot.add(part(THREE, geos, 'box', solidMat(THREE, tex, 0x657392), [13.2, 2.0, 3.0], [0, 10.6, 6.0]));
      headPivot.add(part(THREE, geos, 'box', hMat, [2.8, 3.8, 2.2], [0, 15.8, 0]));
      if (h.plume) {
        const pm = solidMat(THREE, tex, h.plume);
        plumePivot = new THREE.Group();
        plumePivot.position.set(0, 16.5, 0.2);
        plumePivot.add(part(THREE, geos, 'box', pm, [3.6, 6.2, 5.2], [0, 2.8, -0.8]));
        plumePivot.add(part(THREE, geos, 'box', pm, [3.2, 5.2, 6.0], [0, 4.2, -4.8], { rot: [-0.35, 0, 0] }));
        plumePivot.add(part(THREE, geos, 'box', pm, [2.4, 5.0, 3.4], [0, 1.4, -8.2], { rot: [-0.6, 0, 0] }));
        headPivot.add(plumePivot);
      }
    } else if (h.kind === 'straw' || h.kind === 'wide') {
      const brimW = h.kind === 'straw' ? 22.5 : 21.0;
      headPivot.add(part(THREE, geos, 'cyl', hMat, [brimW, 1.6, brimW], [0, 13.0, 0]));
      headPivot.add(part(THREE, geos, 'cyl', hMat, [13.4, 5.6, 13.4], [0, 16.0, 0]));
      if (h.band) headPivot.add(part(THREE, geos, 'cyl', solidMat(THREE, tex, h.band), [13.9, 1.8, 13.9], [0, 14.2, 0], { castShadow: false }));
      if (h.feather) {
        plumePivot = new THREE.Group();
        plumePivot.position.set(-5.8, 15.5, 0);
        plumePivot.add(part(THREE, geos, 'box', solidMat(THREE, tex, h.feather), [1.8, 7.6, 3.0], [-1.6, 3.2, -1.0], { rot: [-0.3, 0, 0.35] }));
        headPivot.add(plumePivot);
      }
    } else if (h.kind === 'hood') {
      headPivot.add(part(THREE, geos, 'box', hMat, [14.8, 14.2, 13.8], [0, 8.6, -1.0]));
      headPivot.add(part(THREE, geos, 'cone', hMat, [11.5, 6.8, 11.5], [0, 16.6, -2.6], { rot: [-0.45, 0, 0] }));
      if (h.feather) {
        headPivot.add(part(THREE, geos, 'box', solidMat(THREE, tex, h.feather), [1.6, 6.2, 2.4], [-6.6, 14.5, 1.2], { rot: [0, 0, 0.35] }));
      }
    } else if (h.kind === 'bandana' || h.kind === 'kerchief') {
      headPivot.add(part(THREE, geos, 'box', hMat, [13.6, 4.6, 12.8], [0, 12.6, 0]));
      headPivot.add(part(THREE, geos, 'box', hMat, [3.2, 5.2, 2.4], [-5.6, 10.0, -5.8], { rot: [0.25, 0, 0.25] }));
    } else if (h.kind === 'cap') {
      headPivot.add(part(THREE, geos, 'box', hMat, [13.8, 4.8, 13.2], [0, 13.2, 0]));
      headPivot.add(part(THREE, geos, 'box', solidMat(THREE, tex, 0x1c121c), [12.2, 1.6, 5.2], [0, 11.6, 6.4]));
    } else if (h.kind === 'crown') {
      const crMat = solidMat(THREE, tex, h.color ?? 0xffc825, { emissive: 0xffa214, emissiveIntensity: 0.45 });
      headPivot.add(part(THREE, geos, 'cyl', crMat, [13.0, 3.2, 13.0], [0, 14.4, 0]));
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        headPivot.add(part(THREE, geos, 'cone', crMat, [2.8, 4.2, 2.8], [Math.sin(a) * 5.2, 17.5, Math.cos(a) * 5.2]));
      }
    }
  }

  // ---- ARTICULATED ARMS (shoulder -> upper arm -> elbow/forearm -> fist + socket) ----
  const buildArm = (sideSign) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(sideSign * 9.0, 13.0, 0);
    torso.add(shoulder);
    // Optional Armored Pauldron
    if (spec.pauldrons) {
      const pMat = spec.pauldronColor ? solidMat(THREE, tex, spec.pauldronColor) : trimMat;
      if (spec.pauldrons === 'both' || (spec.pauldrons === 'left' && sideSign > 0) || (spec.pauldrons === 'right' && sideSign < 0)) {
        shoulder.add(part(THREE, geos, 'box', pMat, [6.4, 5.4, 6.8], [sideSign * 0.6, 0.4, 0]));
      }
    }
    // Upper arm (length 7.6)
    shoulder.add(part(THREE, geos, 'box', sleeveMat, [4.6, 7.6, 4.8], [0, -3.6, 0]));

    // Elbow / Forearm Pivot (at y = -7.2)
    const forearm = new THREE.Group();
    forearm.position.set(0, -7.2, 0);
    shoulder.add(forearm);
    const foreMat = spec.rolledSleeves ? skinMat : (spec.armoredArms ? trimMat : sleeveMat);
    forearm.add(part(THREE, geos, 'box', foreMat, [4.3, 6.2, 4.5], [0, -3.0, 0]));
    // Hand / Gauntlet Fist
    forearm.add(part(THREE, geos, 'box', gloveMat, [4.2, 3.6, 4.4], [0, -7.2, 0.3]));
    return { shoulder, forearm };
  };

  const armL = buildArm(1);   // +X = character's LEFT arm (shield)
  const armR = buildArm(-1);  // -X = character's RIGHT arm (weapon / prop)

  // Weapon Socket centered right inside the RIGHT fist!
  const weaponSocket = new THREE.Group();
  weaponSocket.position.set(0, -7.4, 1.4);
  // Point blade naturally forward (+Z) & slightly up when arm hangs down
  weaponSocket.rotation.set(Math.PI * 0.44, 0, 0);
  armR.forearm.add(weaponSocket);

  // Shield Socket on outer LEFT forearm!
  const shieldSocket = new THREE.Group();
  shieldSocket.position.set(2.6, -4.4, 1.6);
  armL.forearm.add(shieldSocket);

  // Optional static NPC prop attached straight into weaponSocket!
  if (spec.npcProp) {
    const propMesh = buildNpcProp3D(THREE, spec.npcProp, tex);
    if (propMesh) weaponSocket.add(propMesh);
  }

  root.userData = {
    is3DRig: true,
    kind: spec.kind ?? 'humanoid',
    skinId: spec.skinId ?? null,
    npcId: spec.npcId ?? null,
    build: spec.build ?? 'normal',
    baseHipY: BASE_HIP_Y,
    ghostly: isGhost,
    hasProp: Boolean(spec.npcProp),
    bodyScale,
    hips,
    torso,
    headPivot,
    plumePivot,
    hairTail,
    capeUpper,
    capeLower,
    skirtFront,
    skirtBack,
    legL,
    legR,
    armL,
    armR,
    weaponSocket,
    shieldSocket,
    backSocket,
    // Runtime animation accumulators & references
    _THREE: THREE,
    _tex: tex,
    yaw: 0,
    yawInit: false,
    walkPhase: Math.random() * Math.PI * 2,
    idlePhase: Math.random() * Math.PI * 2,
    equipKey: '',
    weaponMesh: null,
    shieldMesh: null,
    toolMesh: null,
    currentTool: null
  };

  return root;
}

// ------------------------------------------------------------------ Signature 3D NPC Props

function buildNpcProp3D(THREE, propKind, tex) {
  const geos = getSharedGeos(THREE, tex);
  const wood = solidMat(THREE, tex, 0x6b3e26);
  const gold = solidMat(THREE, tex, 0xffc825);
  const steel = solidMat(THREE, tex, 0xc7cfdd);

  switch (propKind) {
    case 'spear': return buildWeaponMesh3D(THREE, 'spear', null, tex);
    case 'sword': return buildWeaponMesh3D(THREE, 'sword', null, tex);
    case 'hammer': return buildWeaponMesh3D(THREE, 'hammer', null, tex);
    case 'bow': return buildWeaponMesh3D(THREE, 'bow', null, tex);
    case 'dagger': return buildWeaponMesh3D(THREE, 'dagger', null, tex);
    case 'book': {
      const g = new THREE.Group();
      g.add(part(THREE, geos, 'box', solidMat(THREE, tex, 0x8a4836), [6.4, 7.6, 2.2], [0, 2.5, 1.5]));
      g.add(part(THREE, geos, 'box', solidMat(THREE, tex, 0xf9e6cf), [5.4, 6.6, 1.6], [0.2, 2.5, 1.9], { castShadow: false }));
      g.add(part(THREE, geos, 'box', gold, [2.2, 2.2, 0.8], [0, 2.5, 2.8], { castShadow: false }));
      return g;
    }
    case 'mallet': {
      const g = new THREE.Group();
      g.add(part(THREE, geos, 'box', wood, [2.2, 18, 2.2], [0, 6, 0]));
      g.add(part(THREE, geos, 'box', solidMat(THREE, tex, 0xad7954), [6.2, 6.2, 9.6], [0, 15, 0]));
      return g;
    }
    case 'coins': {
      const g = new THREE.Group();
      g.add(part(THREE, geos, 'sphere', solidMat(THREE, tex, 0xcba36f), [6.6, 7.2, 6.6], [0, -2.5, 1.0]));
      g.add(part(THREE, geos, 'cyl', gold, [3.6, 1.8, 3.6], [0, 1.6, 1.0]));
      return g;
    }
    case 'oar': {
      const g = new THREE.Group();
      g.add(part(THREE, geos, 'box', wood, [2.0, 36, 2.0], [0, 12, 0]));
      g.add(part(THREE, geos, 'box', solidMat(THREE, tex, 0xad7954), [1.4, 12, 5.4], [0, 29, 0]));
      return g;
    }
    case 'royalStaff': {
      const g = new THREE.Group();
      g.add(part(THREE, geos, 'cyl6', solidMat(THREE, tex, 0x9cc8e6, { emissive: 0x3a6b8a, emissiveIntensity: 0.4 }), [2.2, 40, 2.2], [0, 13, 0]));
      g.add(part(THREE, geos, 'oct', solidMat(THREE, tex, 0xea323c, { emissive: 0xc42430, emissiveIntensity: 0.9 }), [5.6, 6.8, 5.6], [0, 35, 0], { castShadow: false }));
      return g;
    }
    case 'lantern': {
      const g = new THREE.Group();
      g.add(part(THREE, geos, 'box', solidMat(THREE, tex, 0x391f21), [5.2, 2.0, 5.2], [0, -1.5, 1.0]));
      g.add(part(THREE, geos, 'box', solidMat(THREE, tex, 0xffeb57, { emissive: 0xffa214, emissiveIntensity: 1.0 }), [4.2, 5.8, 4.2], [0, -5.2, 1.0], { castShadow: false }));
      g.add(part(THREE, geos, 'box', solidMat(THREE, tex, 0x391f21), [5.4, 1.8, 5.4], [0, -8.5, 1.0]));
      return g;
    }
    case 'leafStaff': {
      const g = new THREE.Group();
      g.add(part(THREE, geos, 'cyl6', wood, [2.2, 36, 2.2], [0, 12, 0]));
      g.add(part(THREE, geos, 'box', solidMat(THREE, tex, 0x5ac54f), [4.2, 3.2, 2.4], [2.4, 29, 0]));
      g.add(part(THREE, geos, 'box', solidMat(THREE, tex, 0x33984b), [3.6, 2.8, 2.4], [-2.0, 25, 0]));
      return g;
    }
    case 'ladle': {
      const g = new THREE.Group();
      g.add(part(THREE, geos, 'box', wood, [1.8, 17, 1.8], [0, 6.5, 0]));
      g.add(part(THREE, geos, 'sphere', wood, [4.8, 3.6, 4.8], [0, 15.5, 0.8]));
      return g;
    }
    case 'pitchfork': {
      const g = new THREE.Group();
      g.add(part(THREE, geos, 'cyl6', wood, [2.0, 34, 2.0], [0, 11, 0]));
      g.add(part(THREE, geos, 'box', steel, [8.6, 1.8, 1.8], [0, 28, 0]));
      for (const tx of [-3.4, 0, 3.4]) g.add(part(THREE, geos, 'box', steel, [1.2, 7.6, 1.2], [tx, 32, 0]));
      return g;
    }
    case 'basket': {
      const g = new THREE.Group();
      g.add(part(THREE, geos, 'box', solidMat(THREE, tex, 0xcba36f), [7.5, 5.8, 6.8], [0, -2.5, 1.5]));
      g.add(part(THREE, geos, 'box', solidMat(THREE, tex, 0xea323c), [2.6, 2.4, 2.6], [-1.8, 1.0, 1.6], { castShadow: false }));
      g.add(part(THREE, geos, 'box', solidMat(THREE, tex, 0xffeb57), [2.6, 2.4, 2.6], [1.8, 1.0, 1.2], { castShadow: false }));
      return g;
    }
    case 'broom': {
      const g = new THREE.Group();
      g.add(part(THREE, geos, 'cyl6', wood, [1.8, 34, 1.8], [0, 10, 0]));
      g.add(part(THREE, geos, 'cone', solidMat(THREE, tex, 0xedab50), [7.2, 9.0, 5.2], [0, -7, 0]));
      return g;
    }
    case 'woodSword': {
      const g = new THREE.Group();
      g.add(part(THREE, geos, 'box', wood, [2.2, 16, 2.6], [0, 6.5, 0]));
      g.add(part(THREE, geos, 'box', wood, [2.6, 2.0, 7.5], [0, 2.8, 0]));
      return g;
    }
    default:
      return null;
  }
}

// ------------------------------------------------------------------ ALL 7 HERO SKINS

const HERO_SKIN_SPECS = Object.freeze({
  player: {
    name: 'hero-3d-knight',
    build: 'normal',
    skin: 0xf6ca9f,
    hairColor: 0x5d2c28,
    hairStyle: 'short',
    torsoTex: 'knight-plate',
    torsoColor: 0xc7cfdd,
    trimColor: 0xd5e8ef,
    plateChest: true,
    tassets: true,
    armoredLegs: true,
    armoredArms: true,
    pauldrons: 'both',
    pantsColor: 0x657392,
    bootColor: 0x5d6676,
    gloveColor: 0x424c6e,
    scarfColor: 0xc42430,
    capeTex: 'crimson-cape',
    capeColor: 0xc42430,
    hat: { kind: 'helm', tex: 'knight-plate', color: 0xc7cfdd, plume: 0xea323c }
  },
  'player-female': {
    name: 'hero-3d-female',
    build: 'slim',
    skin: 0xf6ca9f,
    hairColor: 0xf0c25a,
    hairStyle: 'long',
    torsoTex: 'knight-plate',
    torsoColor: 0xc7cfdd,
    trimColor: 0xd5e8ef,
    plateChest: true,
    tassets: true,
    armoredArms: true,
    pauldrons: 'both',
    sleeveColor: 0x622461,
    skirtColor: 0x7a3a8a,
    pantsColor: 0x3b1443,
    bootColor: 0x6b3e26,
    gloveColor: 0xc7cfdd,
    capeTex: 'crimson-cape',
    capeColor: 0x7a3a8a,
    capeTint: 0xa662c4
  },
  'player-swordsman': {
    name: 'hero-3d-swordsman',
    build: 'normal',
    skin: 0xf0be94,
    hairColor: 0x4a2818,
    hairStyle: 'spiky',
    torsoTex: 'leather-tunic',
    torsoColor: 0x26526b,
    torsoTint: 0x5e8fa8,
    trimColor: 0x8a4836,
    pauldrons: 'left',
    pauldronColor: 0x8a4836,
    pantsColor: 0x233847,
    bootColor: 0x6b3e26,
    gloveColor: 0x7a4424,
    scarfColor: 0xedab50,
    capeColor: 0xedab50,
    scarfTail: true
  },
  'player-warrior': {
    name: 'hero-3d-warrior',
    build: 'slim',
    skin: 0xe6a87c,
    hairColor: 0x2e1a14,
    hairStyle: 'braids',
    torsoTex: 'dark-armor',
    torsoColor: 0x424c6e,
    trimColor: 0x657392,
    plateChest: true,
    tassets: true,
    armoredLegs: true,
    armoredArms: true,
    pauldrons: 'both',
    pantsColor: 0x2a2f4e,
    bootColor: 0x2a2f4e,
    gloveColor: 0x391f21,
    tabardColor: 0x8e1a34,
    capeTex: 'crimson-cape',
    capeColor: 0x8e1a34,
    capeTint: 0xc93b52
  },
  'player-warrior-blue': {
    name: 'hero-3d-warrior-blue',
    build: 'slim',
    skin: 0xe6a87c,
    hairColor: 0x2e1a14,
    hairStyle: 'braids',
    torsoTex: 'dark-armor',
    torsoColor: 0x424c6e,
    trimColor: 0x657392,
    plateChest: true,
    tassets: true,
    armoredLegs: true,
    armoredArms: true,
    pauldrons: 'both',
    pantsColor: 0x2a2f4e,
    bootColor: 0x2a2f4e,
    gloveColor: 0x391f21,
    tabardColor: 0x2e5cc0,
    capeTex: 'crimson-cape',
    capeColor: 0x2e5cc0,
    capeTint: 0x4c84e8
  },
  'player-warrior-green': {
    name: 'hero-3d-warrior-green',
    build: 'slim',
    skin: 0xe6a87c,
    hairColor: 0x2e1a14,
    hairStyle: 'braids',
    torsoTex: 'dark-armor',
    torsoColor: 0x424c6e,
    trimColor: 0x657392,
    plateChest: true,
    tassets: true,
    armoredLegs: true,
    armoredArms: true,
    pauldrons: 'both',
    pantsColor: 0x2a2f4e,
    bootColor: 0x2a2f4e,
    gloveColor: 0x391f21,
    tabardColor: 0x3e7a34,
    capeTex: 'crimson-cape',
    capeColor: 0x3e7a34,
    capeTint: 0x5ac54f
  },
  'player-warrior-black': {
    name: 'hero-3d-warrior-black',
    build: 'slim',
    skin: 0xe6a87c,
    hairColor: 0x1a1932,
    hairStyle: 'braids',
    torsoTex: 'dark-armor',
    torsoColor: 0x2a2f4e,
    trimColor: 0x657392,
    plateChest: true,
    tassets: true,
    armoredLegs: true,
    armoredArms: true,
    pauldrons: 'both',
    pantsColor: 0x1c121c,
    bootColor: 0x1c121c,
    gloveColor: 0x272727,
    tabardColor: 0x2a2a32,
    capeTex: 'crimson-cape',
    capeColor: 0x2a2a32,
    capeTint: 0x444452
  }
});

function normalizeSkinKey(skinId) {
  const s = String(skinId || 'player');
  if (HERO_SKIN_SPECS[s]) return s;
  if (s === 'male' || s === 'knight') return 'player';
  if (HERO_SKIN_SPECS[`player-${s}`]) return `player-${s}`;
  return 'player';
}

/**
 * Builds an articulated 3D Hero rig for ANY of the 7 playable skins.
 */
export function buildHero3DRig(THREE, skinId = 'player', tex = null) {
  const key = normalizeSkinKey(skinId);
  const spec = { ...HERO_SKIN_SPECS[key], kind: 'hero', skinId: key };
  const rig = buildArticulatedHumanoid(THREE, spec, tex);
  // Fivela em losango e filete de contraste na capa do herói.
  const {torso, capeUpper}=rig.userData;
  const trim=solidMat(THREE,tex,0xeebd66);
  const gem=solidMat(THREE,tex,0x60dad2);
  const geos=getSharedGeos(THREE,tex);
  torso.add(part(THREE,geos,'box',trim,[3.4,3.4,1.2],[0,11.8,5.1],{rot:[0,0,Math.PI/4]}));
  torso.add(part(THREE,geos,'box',gem,[1.9,1.9,1.2],[0,11.8,5.5],{rot:[0,0,Math.PI/4]}));
  if (capeUpper) capeUpper.add(part(THREE,geos,'box',trim,[7,1,1.8],[0,-2,-0.5]));
  // Equip default steel sword on back until updateHeroEquipment3D configures actual gear
  updateHeroEquipment3D(rig, { weaponLook: 'sword', shieldLook: null, element: null, inHand: false, onBack: true }, tex, THREE);
  return rig;
}

/**
 * Updates 3D weapon & shield attachments on a Hero rig (in hand vs sheathed on back, elemental glow).
 * Only rebuilds child weapon/shield meshes when equipment signature changes (zero per-frame allocations!).
 */
export function updateHeroEquipment3D(rig, equip = {}, tex = null, THREEOverride = null) {
  if (!rig?.userData?.weaponSocket) return rig;
  const ud = rig.userData;
  const THREE = THREEOverride ?? ud._THREE ?? rig.constructor?.THREE;
  // Recover THREE constructors from existing rig nodes when not passed explicitly
  const T = THREE ?? (ud.weaponSocket ? {
    Group: ud.weaponSocket.constructor,
    Mesh: ud.torso.children[0]?.constructor,
    BoxGeometry: ud.torso.children[0]?.geometry?.constructor,
    CylinderGeometry: ud.headPivot.children[0]?.geometry?.constructor,
    ConeGeometry: ud.torso.children[0]?.geometry?.constructor,
    SphereGeometry: ud.torso.children[0]?.geometry?.constructor,
    OctahedronGeometry: ud.torso.children[0]?.geometry?.constructor,
    MeshLambertMaterial: ud.torso.children[0]?.material?.constructor,
    Color: ud.torso.children[0]?.material?.color?.constructor
  } : null);
  if (THREEOverride) ud._THREE = THREEOverride;

  const weaponLook = equip?.weaponLook ?? null;
  const shieldLook = equip?.shieldLook ?? null;
  const element = equip?.element ?? null;
  const inHand = Boolean(equip?.inHand);
  const onBack = equip?.onBack !== undefined ? Boolean(equip.onBack) : !inHand;

  const wSig = `${weaponLook || ''}:${element || ''}`;
  if (ud._weaponSig !== wSig) {
    ud._weaponSig = wSig;
    if (ud.weaponMesh?.parent) ud.weaponMesh.parent.remove(ud.weaponMesh);
    ud.weaponMesh = (weaponLook && T) ? buildWeaponMesh3D(T, weaponLook, element, tex) : null;
  }

  // Mount weapon cleanly into either hand socket or back sheath socket (unless a harvesting tool is active)
  if (ud.weaponMesh && !ud.currentTool) {
    const target = inHand ? ud.weaponSocket : (onBack ? ud.backSocket : null);
    if (target && ud.weaponMesh.parent !== target) {
      if (ud.weaponMesh.parent) ud.weaponMesh.parent.remove(ud.weaponMesh);
      target.add(ud.weaponMesh);
    }
    ud.weaponMesh.visible = Boolean(target);
  } else if (ud.weaponMesh) {
    ud.weaponMesh.visible = false;
  }

  const sSig = `${shieldLook || ''}`;
  if (ud._shieldSig !== sSig) {
    ud._shieldSig = sSig;
    clearGroup(ud.shieldSocket);
    ud.shieldMesh = (shieldLook && T) ? buildShieldMesh3D(T, shieldLook, tex) : null;
    if (ud.shieldMesh) ud.shieldSocket.add(ud.shieldMesh);
  }
  if (ud.shieldMesh) ud.shieldMesh.visible = Boolean(shieldLook);
  return rig;
}

// ------------------------------------------------------------------ ALL 23 ARTICULATED 3D NPCs

const NPC_3D_SPECS = Object.freeze({
  // ---- Camp & Plaza NPCs ----
  vigia: {
    build: 'normal', skin: 0xe69c69, hairColor: 0x5d5d5d, hairStyle: 'short', beardColor: 0xc7cfdd, beardLen: 3.5,
    torsoTex: 'guard-mail', torsoColor: 0x657392, trimColor: 0xc7cfdd, tabardColor: 0x8a4836, emblemColor: 0xedab50,
    scarfColor: 0x891e2b, pantsColor: 0x494834, bootColor: 0x391f21, gloveColor: 0x5d2c28, pauldrons: 'both',
    hat: { kind: 'helm', tex: 'knight-plate', color: 0xc7cfdd },
    npcProp: 'spear'
  },
  curandeira: {
    build: 'slim', skin: 0xf6ca9f, hairColor: 0xc64524, hairStyle: 'braids',
    torsoTex: 'apothecary-dress', torsoColor: 0x33984b, dressTex: 'apothecary-dress', dress: true, skirtColor: 0x33984b,
    apronColor: 0xf9e6cf, satchel: true, sleeveColor: 0xf9e6cf, bootColor: 0x5d2c28,
    npcProp: 'book'
  },
  livia: null, // alias -> curandeira
  ferreiro: {
    build: 'stout', skin: 0xbf6f4a, hairColor: 0x391f21, hairStyle: 'short', beardColor: 0x391f21, beardLen: 5.0,
    torsoColor: 0x5d5d5d, rolledSleeves: true, apronBib: true, apronColor: 0x8a4836, pantsColor: 0x3d3d3d, bootColor: 0x272727,
    hat: { kind: 'bandana', color: 0x891e2b },
    npcProp: 'hammer'
  },
  cacador: {
    build: 'normal', skin: 0xe69c69, hairColor: 0x5d2c28, hairStyle: 'short', beardColor: 0x5d2c28, beardLen: 2.2,
    torsoTex: 'leather-tunic', torsoColor: 0x1e6f50, torsoTint: 0x4da06b, pantsColor: 0x5d2c28, bootColor: 0x391f21,
    capeColor: 0x1e6f50, quiver: true,
    hat: { kind: 'hood', color: 0x1e6f50, feather: 0xea323c },
    npcProp: 'bow'
  },
  construtor: {
    build: 'stout', skin: 0xe69c69, hairColor: 0x8a4836, hairStyle: 'short', beardColor: 0x8a4836, mustacheOnly: true,
    torsoColor: 0xedab50, vestColor: 0x8a4836, rolledSleeves: true, pantsColor: 0x424c6e, bootColor: 0x391f21,
    hat: { kind: 'straw', color: 0xedab50, band: 0x5d2c28 },
    npcProp: 'mallet'
  },
  capitao: {
    build: 'slim', skin: 0xbf6f4a, hairColor: 0x1a1932, hairStyle: 'ponytail',
    torsoTex: 'knight-plate', torsoColor: 0xc7cfdd, trimColor: 0xd5e8ef, plateChest: true, pauldrons: 'both',
    armoredLegs: true, armoredArms: true, tabardColor: 0x891e2b, capeTex: 'crimson-cape', capeColor: 0xc42430,
    pantsColor: 0x2a2f4e, bootColor: 0x1c121c, gloveColor: 0x391f21,
    hat: { kind: 'helm', tex: 'knight-plate', color: 0xc7cfdd, plume: 0xea323c },
    npcProp: 'sword'
  },
  mercador: {
    build: 'stout', skin: 0xe69c69, hairColor: 0x391f21, hairStyle: 'short', beardColor: 0x391f21, mustacheOnly: true,
    torsoTex: 'merchant-robe', torsoColor: 0x622461, torsoTint: 0xa662c4, dress: true, skirtColor: 0x622461,
    beltColor: 0xedab50, buckleColor: 0xffc825, backpackColor: 0x8a4836, rollColor: 0xc64524, bootColor: 0x391f21,
    hat: { kind: 'wide', color: 0x3b1443, band: 0xedab50, feather: 0xffc825 },
    npcProp: 'coins'
  },
  lina: {
    build: 'slim', skin: 0xf6ca9f, hairColor: 0x5d2c28, hairStyle: 'long',
    torsoTex: 'merchant-robe', torsoColor: 0x1e6f50, dress: true, skirtColor: 0x1e6f50,
    scarfColor: 0xffc825, beltColor: 0xedab50, apronColor: 0xf9e6cf, bootColor: 0x5d2c28,
    npcProp: 'coins'
  },
  barqueiro: {
    build: 'normal', skin: 0xbf6f4a, hairColor: 0x5d2c28, hairStyle: 'short', beardColor: 0x5d2c28, beardLen: 4.0,
    torsoColor: 0x0069aa, vestColor: 0x00396d, rolledSleeves: true, scarfColor: 0xea323c, pantsColor: 0x00396d, bootColor: 0x391f21,
    hat: { kind: 'cap', color: 0x2a2f4e },
    npcProp: 'oar'
  },
  aurelian: {
    build: 'tall', ghostly: true, skin: 0x9cc8e6, eyeColor: 0x94fdff, eyeEmissive: true,
    hairColor: 0xffffff, hairStyle: 'long', beardColor: 0xd5e8ef, beardLen: 6.5,
    torsoColor: 0x3b1443, dress: true, skirtColor: 0x3b1443, scarfColor: 0xc42430, beltColor: 0xffc825,
    capeColor: 0x891e2b, bootColor: 0x1c121c,
    hat: { kind: 'crown', color: 0xffc825 },
    npcProp: 'royalStaff'
  },
  saqueador: {
    build: 'normal', skin: 0x8a4836, hairColor: 0x131313, hairStyle: 'short', maskColor: 0x3d3d3d,
    torsoTex: 'leather-tunic', torsoColor: 0x391f21, vestColor: 0x5d2c28, pantsColor: 0x272727, bootColor: 0x131313, gloveColor: 0x1c121c,
    hat: { kind: 'hood', color: 0x272727 },
    npcProp: 'dagger'
  },
  contrabandista: {
    build: 'slim', skin: 0xbf6f4a, hairColor: 0x131313, hairStyle: 'short',
    torsoColor: 0x1a1932, dress: true, skirtColor: 0x1a1932, capeColor: 0x2a2f4e, bootColor: 0x131313,
    hat: { kind: 'hood', color: 0x1a1932 },
    npcProp: 'lantern'
  },

  // ---- All 12 Walking Villagers ----
  tiao: {
    build: 'normal', skin: 0xbf6f4a, hairColor: 0xc7cfdd, hairStyle: 'bald', beardColor: 0xd5e8ef, beardLen: 6.0,
    torsoColor: 0x775c5b, dress: true, skirtColor: 0x775c5b, scarfColor: 0xc42430, bootColor: 0x391f21,
    npcProp: 'leafStaff'
  },
  nina: {
    build: 'slim', skin: 0xe69c69, hairColor: 0x5d2c28, hairStyle: 'bun',
    torsoColor: 0xc64524, dress: true, skirtColor: 0xc64524, apronBib: true, apronColor: 0xf9e6cf, rolledSleeves: true, bootColor: 0x5d2c28,
    hat: { kind: 'kerchief', color: 0xc42430 },
    npcProp: 'ladle'
  },
  joaquim: {
    build: 'normal', skin: 0xe69c69, hairColor: 0x8a4836, hairStyle: 'short', beardColor: 0x8a4836, beardLen: 2.0,
    torsoColor: 0xc42430, apronBib: true, apronColor: 0x00396d, scarfColor: 0xea323c, rolledSleeves: true, pantsColor: 0x0069aa, bootColor: 0x5d2c28,
    hat: { kind: 'straw', color: 0xedab50, band: 0xc42430 },
    npcProp: 'pitchfork'
  },
  rosa: {
    build: 'slim', skin: 0xf6ca9f, hairColor: 0xc64524, hairStyle: 'long',
    torsoColor: 0xc85086, dress: true, skirtColor: 0xc85086, apronColor: 0xf9e6cf, sleeveColor: 0xf9e6cf, bootColor: 0x5d2c28,
    hat: { kind: 'straw', color: 0xffc825, band: 0xf68187 },
    npcProp: 'basket'
  },
  borin: {
    build: 'dwarf', skin: 0xbf6f4a, hairColor: 0xc64524, hairStyle: 'bald', beardColor: 0xc64524, beardLen: 7.5,
    torsoColor: 0x424c6e, apronColor: 0x391f21, rolledSleeves: true, pantsColor: 0x3d3d3d, bootColor: 0x272727,
    hat: { kind: 'helm', color: 0x657392 },
    npcProp: 'hammer'
  },
  hilda: {
    build: 'dwarf', skin: 0xe69c69, hairColor: 0xffc825, hairStyle: 'braids',
    torsoColor: 0x891e2b, apronBib: true, apronColor: 0x5d2c28, rolledSleeves: true, pantsColor: 0x3d3d3d, bootColor: 0x272727,
    hat: { kind: 'bandana', color: 0xedab50 },
    npcProp: 'hammer'
  },
  marta: {
    build: 'slim', skin: 0xe69c69, hairColor: 0x391f21, hairStyle: 'bun',
    torsoColor: 0x0069aa, dress: true, skirtColor: 0x00396d, apronColor: 0xf9e6cf, scarfColor: 0xc7cfdd, bootColor: 0x391f21,
    npcProp: 'broom'
  },
  pipo: {
    build: 'child', skin: 0xf6ca9f, hairColor: 0x8a4836, hairStyle: 'spiky',
    torsoColor: 0xea323c, scarfColor: 0xffc825, pantsColor: 0x5d2c28, bootColor: 0x391f21,
    npcProp: 'woodSword'
  },
  otavio: {
    build: 'stout', skin: 0xe69c69, hairColor: 0x272727, hairStyle: 'short', beardColor: 0x272727, beardLen: 3.0,
    torsoTex: 'merchant-robe', torsoColor: 0x622461, torsoTint: 0xa662c4, beltColor: 0xedab50, buckleColor: 0xffc825,
    backpackColor: 0x5d2c28, rollColor: 0xffc825, pantsColor: 0x3b1443, bootColor: 0x391f21,
    hat: { kind: 'wide', color: 0x3b1443, band: 0xedab50, feather: 0x5ac54f },
    npcProp: 'coins'
  },
  selma: {
    build: 'slim', skin: 0x8a4836, hairColor: 0x131313, hairStyle: 'long',
    torsoTex: 'merchant-robe', torsoColor: 0x1e6f50, dress: true, skirtColor: 0x134c4c, scarfColor: 0xffc825,
    beltColor: 0xedab50, bootColor: 0x391f21,
    npcProp: 'coins'
  },
  rui: {
    build: 'normal', skin: 0xbf6f4a, hairColor: 0x391f21, hairStyle: 'short', beardColor: 0x391f21, mustacheOnly: true,
    torsoTex: 'guard-mail', torsoColor: 0x657392, tabardColor: 0x891e2b, emblemColor: 0xffc825, pauldrons: 'both',
    pantsColor: 0x424c6e, bootColor: 0x1c121c, gloveColor: 0x391f21,
    hat: { kind: 'helm', color: 0x858585 },
    npcProp: 'spear'
  },
  iara: {
    build: 'slim', skin: 0x8a4836, hairColor: 0x131313, hairStyle: 'ponytail',
    torsoTex: 'guard-mail', torsoColor: 0x5d5d5d, tabardColor: 0x1e6f50, emblemColor: 0xedab50, pauldrons: 'both',
    pantsColor: 0x2d2e25, bootColor: 0x1c121c, gloveColor: 0x391f21,
    hat: { kind: 'helm', color: 0x858585 },
    npcProp: 'spear'
  }
});

/**
 * Builds an articulated 3D NPC rig for ANY camp NPC, plaza NPC, or walking villager.
 */
export function buildNpc3DRig(THREE, npcId = 'vigia', tex = null) {
  const cleanId = String(npcId || 'vigia').replace(/^npcsheet-|^npc-/i, '').toLowerCase();
  const baseSpec = cleanId === 'livia'
    ? NPC_3D_SPECS.curandeira
    : (NPC_3D_SPECS[cleanId] ?? NPC_3D_SPECS.vigia);
  const spec = { ...baseSpec, name: `npc-3d-${cleanId}`, kind: 'npc', npcId: cleanId };
  return buildArticulatedHumanoid(THREE, spec, tex);
}

// ------------------------------------------------------------------ Realistic 3D Articulated Animation Engines

function updateYaw(rig, ud, facingX, facingZ, dt, responsiveness = 14) {
  if (Math.hypot(facingX ?? 0, facingZ ?? 0) > 0.01) {
    const targetYaw = Math.atan2(facingX, facingZ);
    if (!ud.yawInit) {
      ud.yaw = targetYaw;
      ud.yawInit = true;
    } else {
      const alpha = 1 - Math.exp(-responsiveness * dt);
      ud.yaw += shortestAngleDelta(ud.yaw, targetYaw) * alpha;
    }
  }
  rig.rotation.y = ud.yaw;
}

/**
 * Animates a Hero 3D rig with realistic bipedal gait (articulated knees, zero pogo hopping!),
 * smooth 360° yaw, natural breathing, cape physics, 3-hit 3D sword combos, shield block/parry,
 * dodge roll, harvesting tool swing, hurt recoil, and mounted horseback riding pose.
 */
export function animateHero3D(rig, state = {}, dt = 0.016) {
  if (!rig?.userData?.hips) return;
  const ud = rig.userData;
  const stepDt = clamp(Number.isFinite(dt) ? dt : 0.016, 0.001, 0.06);
  const time = Number.isFinite(state.time) ? state.time : (ud.idlePhase += stepDt);
  const speedRatio = clamp(Number.isFinite(state.speedRatio) ? state.speedRatio : (state.moving ? 1 : 0), 0, 1.4);

  // Smooth facing yaw (fallback to velocity when facing is omitted)
  const fx = Number.isFinite(state.facingX) ? state.facingX : (state.vx ?? 0);
  const fz = Number.isFinite(state.facingZ) ? state.facingZ : (state.vz ?? 0);
  updateYaw(rig, ud, fx, fz, stepDt, state.attacking ? 22 : 14);

  // Swap temporary 3D harvesting tool (pickaxe / wood axe) if active
  const wantTool = state.tool ? String(state.tool) : null;
  if (ud.currentTool !== wantTool) {
    ud.currentTool = wantTool;
    if (ud.toolMesh?.parent) ud.toolMesh.parent.remove(ud.toolMesh);
    ud.toolMesh = null;
    if (wantTool && ud._THREE) {
      ud.toolMesh = buildWeaponMesh3D(ud._THREE, wantTool === 'axe' ? 'hatchet' : 'pickaxe', null, ud._tex ?? null);
      ud.weaponSocket.add(ud.toolMesh);
    }
    if (ud.weaponMesh) ud.weaponMesh.visible = !wantTool && Boolean(ud.weaponMesh.parent);
  }

  const { hips, torso, headPivot, plumePivot, hairTail, capeUpper, capeLower, skirtFront, skirtBack, legL, legR, armL, armR } = ud;

  // Reset base transforms cleanly before layering pose
  hips.position.set(0, ud.baseHipY, 0);
  hips.rotation.set(0, 0, 0);
  torso.position.set(0, 2.0, 0);
  torso.rotation.set(0, 0, 0);
  torso.scale.set(1, 1, 1);
  headPivot.rotation.set(0, 0, 0);
  legL.hip.rotation.set(0, 0, 0);
  legL.shin.rotation.set(0, 0, 0);
  legR.hip.rotation.set(0, 0, 0);
  legR.shin.rotation.set(0, 0, 0);
  armL.shoulder.rotation.set(0, 0, 0.10);
  armL.forearm.rotation.set(-0.22, 0, 0);
  armR.shoulder.rotation.set(0, 0, -0.10);
  armR.forearm.rotation.set(-0.22, 0, 0);

  // ---- 1. MOUNTED HORSEBACK POSE ----
  if (state.mounted) {
    const gallop = state.moving ? Math.sin(time * 12) : Math.sin(time * 2.4) * 0.25;
    hips.position.y = ud.baseHipY - 3.5 + gallop * 0.9;
    torso.rotation.x = 0.14 + (state.moving ? 0.10 : 0);
    // Legs straddling saddle cleanly with bent knees
    legL.hip.rotation.set(-0.52, 0, 0.42);
    legL.shin.rotation.set(0.86, 0, 0);
    legR.hip.rotation.set(-0.52, 0, -0.42);
    legR.shin.rotation.set(0.86, 0, 0);
    // Left arm holds reins forward
    armL.shoulder.rotation.set(-0.78, -0.22, 0.14);
    armL.forearm.rotation.set(-0.45, 0, 0);
    // Right arm holds weapon poised
    armR.shoulder.rotation.set(state.armed ? -0.45 : -0.35, 0, -0.18);
    armR.forearm.rotation.set(-0.45, 0, 0);
  }
  // ---- 2. ATHLETIC DODGE TUCK / DASH ----
  else if (state.dodging) {
    const dt01 = clamp(state.dodgeT ?? 0.5, 0, 1);
    const arc = Math.sin(dt01 * Math.PI);
    hips.position.y = ud.baseHipY - 4.2 * arc;
    torso.rotation.x = 0.62 * arc;
    headPivot.rotation.x = -0.32 * arc;
    legL.hip.rotation.set(-0.68 * arc, 0, 0.08);
    legL.shin.rotation.set(1.15 * arc, 0, 0);
    legR.hip.rotation.set(0.55 * arc, 0, -0.08);
    legR.shin.rotation.set(0.85 * arc, 0, 0);
    armL.shoulder.rotation.set(0.55 * arc, 0, 0.26);
    armL.forearm.rotation.set(-0.85 * arc, 0, 0);
    armR.shoulder.rotation.set(0.45 * arc, 0, -0.26);
    armR.forearm.rotation.set(-0.75 * arc, 0, 0);
  }
  // ---- 3. REALISTIC GROUNDED BIPEDAL WALK / RUN (ARTICULATED KNEES, ZERO HOPPING!) ----
  else if (state.moving && speedRatio > 0.03) {
    const rate = 5.4 + 5.8 * Math.min(1.2, speedRatio);
    ud.walkPhase = (ud.walkPhase + stepDt * rate) % (Math.PI * 200);
    const p = ud.walkPhase;
    const strideAmp = clamp(0.32 + 0.36 * speedRatio, 0.25, 0.70);

    // Alternating hip swing
    const lSwing = Math.sin(p) * strideAmp;
    const rSwing = -lSwing;
    legL.hip.rotation.x = lSwing;
    legR.hip.rotation.x = rSwing;

    // Articulated knee bend: leg bends back during forward recovery, straightens cleanly on heel-strike!
    const lKnee = Math.max(0, -Math.cos(p)) * (0.62 + 0.32 * speedRatio);
    const rKnee = Math.max(0, Math.cos(p)) * (0.62 + 0.32 * speedRatio);
    legL.shin.rotation.x = lKnee;
    legR.shin.rotation.x = rKnee;

    // Grounded human gait biomechanics: hips dip gently DOWN when legs split wide (ZERO upward pogo hop!)
    hips.position.y = ud.baseHipY - (1.45 * Math.abs(Math.sin(p)) * Math.min(1, speedRatio));
    hips.rotation.y = Math.sin(p) * 0.11;
    hips.rotation.z = Math.sin(p) * 0.035;

    // Counter-twisting torso + athletic forward lean
    torso.rotation.y = -Math.sin(p) * 0.15;
    torso.rotation.x = 0.06 + 0.11 * Math.min(1, speedRatio);
    headPivot.rotation.y = Math.sin(p) * 0.06;
    headPivot.rotation.x = -0.05;

    // Counter-swinging arms with natural elbow flexion
    armL.shoulder.rotation.x = -lSwing * 0.85;
    armL.forearm.rotation.x = -0.32 - Math.max(0, -lSwing) * 0.45;
    if (state.armed) {
      // Combat-ready sword carry while running
      armR.shoulder.rotation.set(-0.34 - rSwing * 0.35, 0, -0.18);
      armR.forearm.rotation.set(-0.38, 0, 0);
    } else {
      armR.shoulder.rotation.x = -rSwing * 0.85;
      armR.forearm.rotation.x = -0.32 - Math.max(0, -rSwing) * 0.45;
    }

    if (skirtFront) skirtFront.rotation.x = -Math.abs(lSwing) * 0.18;
    if (skirtBack) skirtBack.rotation.x = Math.abs(lSwing) * 0.22;
  }
  // ---- 4. ORGANIC IDLE BREATHING & PRESENCE ----
  else {
    const breath = Math.sin(time * 2.3);
    torso.position.y = 2.0 + breath * 0.35;
    torso.scale.set(1 - breath * 0.014, 1 + breath * 0.018, 1);
    headPivot.rotation.y = Math.sin(time * 0.9) * 0.07;
    headPivot.rotation.x = breath * 0.03;
    armL.shoulder.rotation.z = 0.10 + breath * 0.025;
    armR.shoulder.rotation.z = -0.10 - breath * 0.025;
    if (state.armed) {
      armR.shoulder.rotation.x = -0.28 + breath * 0.04;
      armR.forearm.rotation.x = -0.32;
    }
  }

  // ---- 5. REALISTIC 3-HIT 3D SWORD COMBO / HARVESTING SWING (overlays upper body cleanly!) ----
  if (state.attacking) {
    const t = clamp(state.attackT ?? 0.5, 0, 1);
    const step = (state.comboStep ?? 0) % 3;
    const style = state.attackStyle ?? 'slash';

    if (state.charged) {
      const wind = Math.min(1,t/0.32);
      const strike = 0.5-0.5*Math.cos(Math.PI*clamp((t-0.32)/0.42,0,1));
      const lift = wind*(1-strike);
      const recovery = clamp((1-t)*4,0,1);
      torso.rotation.x += -0.28*lift+0.42*strike*recovery;
      hips.rotation.y += 0.3*lift-0.18*strike*recovery;
      armR.shoulder.rotation.set(-2.7*lift-0.36*strike,0.18,-0.24);
      armR.forearm.rotation.x=-0.46*lift;
      armL.shoulder.rotation.x=-1.35*lift;
      legL.shin.rotation.x+=0.36*strike*recovery;
    } else if (style === 'thrust') {
      // Crisp spear lunge thrust
      const wind = t < 0.25 ? t / 0.25 : 0;
      const stab = t >= 0.25 ? Math.sin(clamp((t - 0.25) / 0.55, 0, 1) * Math.PI) : 0;
      torso.rotation.y += -0.35 * wind + 0.45 * stab;
      torso.rotation.x += 0.18 * stab;
      armR.shoulder.rotation.set(-1.35 * stab + 0.35 * wind, -0.15, -0.12);
      armR.forearm.rotation.set(-0.15, 0, 0);
    } else if (style === 'cast') {
      // Raised arcane staff cast
      const arc = Math.sin(t * Math.PI);
      torso.rotation.x += -0.12 * arc;
      armR.shoulder.rotation.set(-2.15 * arc, 0, -0.25);
      armR.forearm.rotation.set(-0.22 * arc, 0, 0);
    } else if (step === 0) {
      // Combo 0: Wide Forehand Right-to-Left 3D Slash!
      const p = t < 0.28 ? -t / 0.28 : lerp(-1, 1, clamp((t - 0.28) / 0.52, 0, 1));
      torso.rotation.y += p * 0.58;
      torso.rotation.x += 0.14 * Math.sin(t * Math.PI);
      armR.shoulder.rotation.set(-1.25, p * 0.95, -0.55 + p * 0.45);
      armR.forearm.rotation.set(-0.22, 0, 0);
      armL.shoulder.rotation.set(0.25, -p * 0.35, 0.32);
    } else if (step === 1) {
      // Combo 1: Energetic Backhand Left-to-Right Return Slash!
      const p = t < 0.25 ? t / 0.25 : lerp(1, -1, clamp((t - 0.25) / 0.55, 0, 1));
      torso.rotation.y += p * 0.62;
      torso.rotation.x += 0.16 * Math.sin(t * Math.PI);
      armR.shoulder.rotation.set(-1.20, p * 1.05, -0.35 - p * 0.45);
      armR.forearm.rotation.set(-0.18, 0, 0);
    } else {
      // Combo 2: Heavy Overhead Cleave Finisher!
      const raise = t < 0.32 ? t / 0.32 : 0;
      const slam = t >= 0.32 ? clamp((t - 0.32) / 0.42, 0, 1) : 0;
      const easeSlam = 1 - (1 - slam) * (1 - slam);
      torso.rotation.x += -0.24 * raise + 0.38 * easeSlam;
      armR.shoulder.rotation.set(lerp(-2.55, 0.42, easeSlam) * (t < 0.32 ? raise : 1), 0.12, -0.18);
      armR.forearm.rotation.set(lerp(-0.45, -0.08, easeSlam), 0, 0);
      armL.shoulder.rotation.set(-0.45 * raise + 0.35 * easeSlam, 0, 0.32);
      if (!state.mounted) hips.position.y -= 1.8 * easeSlam;
    }
  } else if (wantTool) {
    // Rhythmic overhead pickaxe/axe chop
    const tt = Math.sin((state.toolT ?? time * 5) * Math.PI * 2);
    torso.rotation.x += 0.18 * Math.max(0, tt);
    armR.shoulder.rotation.set(-1.35 + tt * 1.15, 0, -0.14);
    armR.forearm.rotation.set(-0.28, 0, 0);
  }

  // ---- 6. SHIELD BLOCK & GOLDEN PARRY FLASH ----
  if (state.blocking || state.parried) {
    armL.shoulder.rotation.set(-1.18, -0.58, 0.12);
    armL.forearm.rotation.set(-0.55, 0, 0);
    torso.rotation.y += state.parried ? -0.28 : 0.14;
    if (!state.mounted) hips.position.y -= 1.2;
  }
  if (ud.shieldMesh?.userData?.parryFlash) {
    ud.shieldMesh.userData.parryFlash.visible = Boolean(state.parried);
  }

  // ---- 7. HURT STAGGER RECOIL ----
  if (state.hurt) {
    const ht = Math.sin(clamp(state.hurtT ?? 0.5, 0, 1) * Math.PI);
    torso.rotation.x -= 0.35 * ht;
    headPivot.rotation.x -= 0.22 * ht;
    armL.shoulder.rotation.z += 0.45 * ht;
    armR.shoulder.rotation.z -= 0.45 * ht;
  }

  // ---- 8. SECONDARY CLOTH & PLUME PHYSICS (flowing 2-segment cape + helmet plume!) ----
  const wind = Math.sin(time * 3.1) * 0.06;
  const moveTrail = state.dodging ? 0.85 : (state.moving ? 0.26 + 0.44 * Math.min(1.2, speedRatio) : 0.10);
  if (capeUpper) {
    capeUpper.rotation.x = moveTrail + wind + (state.attacking ? 0.22 : 0);
    capeUpper.rotation.z = Math.sin(ud.walkPhase) * (state.moving ? 0.07 : 0.015);
    if (capeLower) {
      capeLower.rotation.x = 0.12 + moveTrail * 0.48 + Math.sin(time * 5.8 - 0.8) * (state.moving ? 0.18 : 0.05);
    }
  }
  if (plumePivot) {
    plumePivot.rotation.x = -(state.moving ? 0.18 + 0.18 * speedRatio : 0.04) + Math.sin(time * 4.5) * 0.08;
  }
  if (hairTail) {
    hairTail.rotation.x = (state.moving ? 0.22 + 0.25 * speedRatio : 0.06) + wind;
  }
}

/**
 * Animates ANY 3D Camp/Village NPC or Walking Villager with grounded stepping walk,
 * smooth 3D turning toward nearby player, warm talking gestures, and ghostly hover for Aurelian.
 */
export function animateNpc3D(rig, state = {}, dt = 0.016) {
  if (!rig?.userData?.hips) return;
  const ud = rig.userData;
  const stepDt = clamp(Number.isFinite(dt) ? dt : 0.016, 0.001, 0.06);
  const time = Number.isFinite(state.time) ? state.time : (ud.idlePhase += stepDt);
  const speedRatio = clamp(Number.isFinite(state.speedRatio) ? state.speedRatio : (state.moving ? 0.75 : 0), 0, 1.2);

  const fx = Number.isFinite(state.facingX) ? state.facingX : (state.vx ?? 0);
  const fz = Number.isFinite(state.facingZ) ? state.facingZ : (state.vz ?? 0);
  updateYaw(rig, ud, fx, fz, stepDt, state.nearPlayer || state.talking ? 10 : 8);

  const { hips, torso, headPivot, plumePivot, hairTail, capeUpper, capeLower, skirtFront, legL, legR, armL, armR } = ud;

  // Reset cleanly
  hips.position.set(0, ud.baseHipY, 0);
  hips.rotation.set(0, 0, 0);
  torso.position.set(0, 2.0, 0);
  torso.rotation.set(0, 0, 0);
  torso.scale.set(1, 1, 1);
  headPivot.rotation.set(0, 0, 0);
  legL.hip.rotation.set(0, 0, 0);
  legL.shin.rotation.set(0, 0, 0);
  legR.hip.rotation.set(0, 0, 0);
  legR.shin.rotation.set(0, 0, 0);
  armL.shoulder.rotation.set(0, 0, 0.10);
  armL.forearm.rotation.set(-0.20, 0, 0);
  // Prop-holding right arm stays gently poised
  armR.shoulder.rotation.set(ud.hasProp ? -0.32 : 0, 0, -0.10);
  armR.forearm.rotation.set(ud.hasProp ? -0.35 : -0.20, 0, 0);

  if (ud.ghostly) {
    // Ethereal ghostly hover for Ancient King Aurelian!
    const floatY = 3.5 + Math.sin(time * 2.1) * 2.4;
    hips.position.y = ud.baseHipY + floatY;
    torso.rotation.x = Math.sin(time * 1.4) * 0.06;
    legL.hip.rotation.x = 0.18 + Math.sin(time * 2.1) * 0.08;
    legR.hip.rotation.x = 0.24 - Math.sin(time * 2.1) * 0.08;
  } else if (state.moving && speedRatio > 0.03) {
    // Grounded bipedal stepping walk for all 12 villagers & road travelers!
    ud.walkPhase = (ud.walkPhase + stepDt * (4.8 + 4.4 * speedRatio)) % (Math.PI * 200);
    const p = ud.walkPhase;
    const amp = clamp(0.28 + 0.30 * speedRatio, 0.22, 0.56);
    const lSwing = Math.sin(p) * amp;
    legL.hip.rotation.x = lSwing;
    legR.hip.rotation.x = -lSwing;
    legL.shin.rotation.x = Math.max(0, -Math.cos(p)) * 0.65;
    legR.shin.rotation.x = Math.max(0, Math.cos(p)) * 0.65;
    hips.position.y = ud.baseHipY - 1.15 * Math.abs(Math.sin(p));
    hips.rotation.y = Math.sin(p) * 0.09;
    torso.rotation.y = -Math.sin(p) * 0.12;
    torso.rotation.x = 0.05 + 0.06 * speedRatio;
    armL.shoulder.rotation.x = -lSwing * 0.8;
    armL.forearm.rotation.x = -0.28 - Math.max(0, -lSwing) * 0.35;
    armR.shoulder.rotation.x = ud.hasProp ? (-0.28 + lSwing * 0.25) : (lSwing * 0.8);
    if (skirtFront) skirtFront.rotation.x = -Math.abs(lSwing) * 0.14;
  } else {
    const breath = Math.sin(time * 2.0 + ud.idlePhase);
    torso.position.y = 2.0 + breath * 0.30;
    torso.scale.set(1 - breath * 0.012, 1 + breath * 0.015, 1);
    headPivot.rotation.y = state.nearPlayer ? 0 : Math.sin(time * 0.8 + ud.idlePhase) * 0.10;
  }

  // Warm conversational nod & hand gesture when talking or greeting nearby player!
  if (state.talking) {
    const g = Math.sin(time * 6.5);
    headPivot.rotation.x += g * 0.10;
    armL.shoulder.rotation.x = -0.58 + g * 0.22;
    armL.forearm.rotation.x = -0.55;
    torso.rotation.y += Math.sin(time * 3.2) * 0.08;
  } else if (state.nearPlayer && !state.moving) {
    headPivot.rotation.x += Math.sin(time * 2.6) * 0.05;
  }

  if (state.hurt) {
    torso.rotation.x -= 0.28;
  }

  if (capeUpper) {
    const trail = state.moving ? 0.22 + 0.26 * speedRatio : 0.08;
    capeUpper.rotation.x = trail + Math.sin(time * 2.8) * 0.05;
    if (capeLower) capeLower.rotation.x = 0.10 + trail * 0.4 + Math.sin(time * 5.0 - 0.7) * 0.08;
  }
  if (plumePivot) plumePivot.rotation.x = -0.06 + Math.sin(time * 3.8) * 0.06;
  if (hairTail) hairTail.rotation.x = (state.moving ? 0.18 : 0.05) + Math.sin(time * 2.6) * 0.04;
}
