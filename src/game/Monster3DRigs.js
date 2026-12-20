/**
 * Monster3DRigs.js — True Articulated 3D Skeletal Rigs & Realistic Locomotion/Combat Animators
 * for ALL 65 LENDAS Monsters & Bosses, 9 Farm Animals & Pets, Armored Warhorse Mount, and
 * the Massive Crimson Fire-Breathing Sky Dragon.
 *
 * Coordinate & Scale Convention (1:1 with World3DRenderer / World3DMeshes):
 *   - 1 Three.js unit = 1 world px
 *   - Local +Z = Forward (South at yaw = 0), +Y = Up, +X = Character's Left
 *   - Feet / ground contact rest cleanly at Y = 0
 *   - Uses shared unit geometries & cached materials from Actor3DTextures.js (zero per-spawn GPU leaks)
 *   - 100% pure-THREE & headless Node testable.
 */

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;

const FALLBACK_CACHE = new WeakMap();

/** Ensures a valid { unit, mat, solid } bundle even if called without Actor3DTextures in tests. */
// Shared forms keep the existing animation pivots. The waist and jaw taper
// independently of the bounding box, so hit ranges remain unchanged.
function sculpt(THREE, unit) {
  if (unit.muscle) return;
  for (const [name,profile] of Object.entries({
    muscle:[.56,.96,1,.56], chest:[.73,1,.88,.63], crag:[.72,1,.98,.77]
  })) {
    const shell=new THREE.CylinderGeometry(.5,.5,1,8,3).toNonIndexed();
    const p=shell.attributes.position;
    for(let i=0;i<p.count;i++) {
      const row=Math.round((.5-p.getY(i))*3);
      const radius=profile[row]*(name==='crag'?1+.10*Math.sin(14*p.getX(i)+9*p.getZ(i)+row):1.06);
      p.setXYZ(i,p.getX(i)*radius,p.getY(i),p.getZ(i)*radius);
    }
    shell.computeVertexNormals();
    unit[name]=shell;
  }
  // A series of ribs joined at scalloped trailing edges. Negative X
  // scaling mirrors one wing about its articulated socket.
  for(const name of ['sail','wing','cape']) {
    const span=new THREE.PlaneGeometry(1,1,8,1);
    const p=span.attributes.position;
    for(let i=0;i<p.count;i++){
      const x=p.getX(i), k=i%9, edge=k%2?.19:0;
      const height=name==='cape' ? (i<9?.5:-.5+edge) :
        i<9 ? .5-.2*x*x : -.52+edge+(k>5?(k-5)*.21:0);
      p.setXYZ(i,x*(name==='cape' && i<9?.7:1),height,.22*Math.sin(k*Math.PI/4));
    }
    if(name==='wing') span.rotateX(Math.PI/2);
    span.computeVertexNormals();
    unit[name]=span;
  }
}

function ensureTex(THREE, tex) {
  if (tex?.unit && typeof tex.mat === 'function' && typeof tex.solid === 'function') return tex;
  if (FALLBACK_CACHE.has(THREE)) return FALLBACK_CACHE.get(THREE);
  const unit = {
    box: new THREE.BoxGeometry(1, 1, 1),
    cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 8),
    cone: new THREE.ConeGeometry(0.5, 1, 8),
    sphere: new THREE.IcosahedronGeometry(0.5, 1),
    octa: new THREE.OctahedronGeometry(0.5, 0),
    plane: new THREE.PlaneGeometry(1, 1)
  };
  const cache = new Map();
  const solid = (color, opts = {}) => {
    const key = `s|${color}|${opts.emissive ?? 0}|${opts.emissiveIntensity ?? 0}|${opts.transparent ? 1 : 0}|${opts.opacity ?? 1}|${opts.doubleSide ? 1 : 0}`;
    if (cache.has(key)) return cache.get(key);
    const m = new THREE.MeshLambertMaterial({
      color,
      transparent: Boolean(opts.transparent),
      opacity: opts.opacity ?? 1,
      side: opts.doubleSide ? THREE.DoubleSide : THREE.FrontSide,
      ...(opts.emissive ? { emissive: new THREE.Color(opts.emissive), emissiveIntensity: opts.emissiveIntensity ?? 0.5 } : {})
    });
    cache.set(key, m);
    return m;
  };
  const mat = (_name, opts = {}) => {
    const o = typeof opts === 'number' ? { tint: opts } : (opts || {});
    return solid(o.tint ?? 0x92a1b9, o);
  };
  const bundle = { unit, mat, solid };
  FALLBACK_CACHE.set(THREE, bundle);
  return bundle;
}

/** Creates a shadow-casting unit-scaled mesh positioned relative to its parent pivot. */
function part(THREE, unitGeo, material, sx, sy, sz, px = 0, py = 0, pz = 0, { rx = 0, ry = 0, rz = 0, shadow = true } = {}) {
  const m = new THREE.Mesh(unitGeo, material);
  m.scale.set(sx, sy, sz);
  m.position.set(px, py, pz);
  if (rx || ry || rz) m.rotation.set(rx, ry, rz);
  m.castShadow = shadow;
  m.receiveShadow = false;
  return m;
}

/** Shortest-path smooth 3D yaw interpolation toward world-space facing vector (fx, fz). */
function turnToward(rig, fx, fz, dt, rate = 11) {
  if (!Number.isFinite(fx) || !Number.isFinite(fz)) return;
  if (Math.abs(fx) < 1e-4 && Math.abs(fz) < 1e-4) return;
  const target = Math.atan2(fx, fz);
  let diff = target - rig.rotation.y;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  rig.rotation.y += diff * clamp(dt * rate, 0, 1);
}

/** Smoothly resets/applies hurt flinch & death collapse on the body pivot. */
function applyCombatModifiers(body, state, dt, baseH) {
  const hurt = state?.hurt ? clamp(state.hurtT ?? 0.6, 0, 1) : 0;
  if (hurt > 0.01) {
    const flinch = Math.sin(hurt * Math.PI);
    body.rotation.x -= flinch * 0.28;
    body.rotation.z += flinch * 0.16;
  }
  if (state?.dead) {
    const t = clamp(dt * 8, 0, 1);
    body.rotation.x = lerp(body.rotation.x, -Math.PI * 0.48, t);
    body.position.y = lerp(body.position.y, Math.max(2, baseH * 0.12), t);
    return true;
  }
  return false;
}

// ============================================================================
// ALL 65+ MONSTER & BOSS CONFIGURATIONS (Endesga-64 Palette + Actor3DTextures)
// ============================================================================

const MONSTER_CONFIGS = {
  // ---------- 13 EPIC BOSSES ----------
  titan: {
    arch: 'colossus', h: 108, boss: true,
    skinTex: 'magma-rock', skinTint: 0x494834, armorTex: 'magma-rock', armorTint: 0x391f21,
    coreColor: 0xff5000, eyeColor: 0xffeb57, horns: true, weapon: 'fists'
  },
  abyssLord: {
    arch: 'biped', h: 116, boss: true, bulky: 1.35,
    skinTex: 'abyss-runes', skinTint: 0x571c27, armorTex: 'dark-armor', armorTint: 0x2a2f4e,
    capeColor: 0x3b1443, eyeColor: 0xff5000, horns: 'demon', wings: { color: 0x3b1443, membrane: 0x891e2b, span: 1.55 },
    weapon: 'scythe', weaponColor: 0xea323c, coreColor: 0xff5000
  },
  orcChief: {
    arch: 'biped', h: 104, boss: true, bulky: 1.42,
    skinTex: 'orc-scales', skinTint: 0x5ac54f, armorTex: 'dark-armor', armorTint: 0x5d5d5d,
    capeColor: 0x8a4836, eyeColor: 0xea323c, headgear: 'crown', tusks: true, pauldrons: true,
    weapon: 'cleaver', weaponColor: 0xc7cfdd
  },
  hydra: {
    arch: 'hydra', h: 106, boss: true,
    skinTex: 'orc-scales', skinTint: 0x33984b, bellyColor: 0xd3fc7e, ridgeColor: 0x134c4c,
    eyeColor: 0xffeb57, spineColor: 0x99e65f
  },
  frostGiant: {
    arch: 'colossus', h: 108, boss: true,
    skinTex: 'ice-crystal', skinTint: 0x9cc8e6, armorTex: 'ice-crystal', armorTint: 0x0098dc,
    coreColor: 0x94fdff, eyeColor: 0x94fdff, headgear: 'iceCrown', beardColor: 0xd5e8ef,
    weapon: 'iceAxe'
  },
  pharaoh: {
    arch: 'biped', h: 98, boss: true, bulky: 1.08,
    skinTex: 'bone-armor', skinTint: 0xf6ca9f, armorTex: 'gold-feathers', armorTint: 0xffc825,
    accentColor: 0x0069aa, eyeColor: 0x99e65f, headgear: 'nemes', weapon: 'ankh'
  },
  dragon: {
    arch: 'flier', h: 112, boss: true, wingspan: 138, draconic: true,
    skinTex: 'dragon-scales', skinTint: 0xc42430, wingTex: 'dragon-wing', wingTint: 0xe07438,
    bellyColor: 0xedab50, eyeColor: 0xffeb57, horns: true, hoverY: 16
  },
  ghostCaptain: {
    arch: 'biped', h: 98, boss: true, floating: true,
    skinTex: 'ice-crystal', skinTint: 0x00cdf9, armorTex: 'merchant-robe', armorTint: 0x134c4c,
    accentColor: 0xffc825, eyeColor: 0x94fdff, headgear: 'tricorn', beardColor: 0x94fdff,
    weapon: 'cutlass', weaponColor: 0x94fdff
  },
  wolfBoss: {
    arch: 'quad', h: 80, boss: true,
    skinTex: 'beast-fur', skinTint: 0x3d3d3d, maneColor: 0xc7cfdd, bellyColor: 0x858585,
    eyeColor: 0xffa214, bushyTail: true, fangs: true
  },
  banditBoss: {
    arch: 'biped', h: 86, boss: true, bulky: 1.08,
    skinTex: 'skin-hair', skinTint: 0xf6ca9f, armorTex: 'crimson-cape', armorTint: 0xc42430,
    capeColor: 0x891e2b, eyeColor: 0xffeb57, headgear: 'tricorn', weapon: 'dualCutlass', weaponColor: 0xc7cfdd
  },
  emberKnightBoss: {
    arch: 'biped', h: 106, boss: true, bulky: 1.32,
    skinTex: 'gold-feathers', skinTint: 0xffa214, armorTex: 'magma-rock', armorTint: 0xe07438,
    capeColor: 0xc42430, eyeColor: 0xffeb57, headgear: 'hornedHelm', pauldrons: true,
    weapon: 'flameSword', coreColor: 0xffeb57
  },
  waterSpirit: {
    arch: 'spirit', h: 96, boss: true,
    skinTex: 'ice-crystal', skinTint: 0x00cdf9, coreColor: 0x94fdff, eyeColor: 0xffffff,
    orbitCount: 5, orbitColor: 0x0098dc, hoverY: 16
  },
  griffin: {
    arch: 'flier', h: 102, boss: true, wingspan: 126, griffin: true,
    skinTex: 'gold-feathers', skinTint: 0xedab50, wingTex: 'gold-feathers', wingTint: 0xf9e6cf,
    bellyColor: 0xf6ca9f, eyeColor: 0xffeb57, hoverY: 12
  },

  // ---------- 52 REGULAR & ELITE MONSTERS (+ BONUS KINDS) ----------
  slime: {
    arch: 'slime', h: 28,
    skinTex: 'slime-green', skinTint: 0x5ac54f, coreColor: 0xd3fc7e, eyeColor: 0x131313
  },
  magmaSlime: {
    arch: 'slime', h: 32,
    skinTex: 'fireball-ember', skinTint: 0xff5000, coreColor: 0xffeb57, eyeColor: 0x1c121c, spikes: true
  },
  frog: {
    arch: 'slime', h: 28, frog: true,
    skinTex: 'orc-scales', skinTint: 0x5ac54f, coreColor: 0xd3fc7e, eyeColor: 0xffc825
  },
  wolf: {
    arch: 'quad', h: 38,
    skinTex: 'beast-fur', skinTint: 0x858585, maneColor: 0xb4b4b4, bellyColor: 0xc7cfdd,
    eyeColor: 0xffc825, bushyTail: true
  },
  frostWolf: {
    arch: 'quad', h: 40,
    skinTex: 'beast-fur', skinTint: 0xd5e8ef, maneColor: 0xffffff, bellyColor: 0x9cc8e6,
    eyeColor: 0x00cdf9, bushyTail: true, iceSpikes: true
  },
  lavaHound: {
    arch: 'quad', h: 40,
    skinTex: 'magma-rock', skinTint: 0x5d2c28, maneColor: 0xff5000, bellyColor: 0xe07438,
    eyeColor: 0xffeb57, bushyTail: true, fangs: true
  },
  abyssHound: {
    arch: 'quad', h: 42,
    skinTex: 'abyss-runes', skinTint: 0x272727, maneColor: 0xc42430, bellyColor: 0x571c27,
    eyeColor: 0xff5000, bushyTail: true, fangs: true
  },
  boar: {
    arch: 'quad', h: 38, stout: 1.25,
    skinTex: 'horse-coat', skinTint: 0x8a4836, maneColor: 0x391f21, bellyColor: 0xbf6f4a,
    eyeColor: 0xffc825, tusks: true
  },
  mammoth: {
    arch: 'quad', h: 56, stout: 1.4,
    skinTex: 'horse-coat', skinTint: 0x5d2c28, maneColor: 0x391f21, bellyColor: 0x8a4836,
    eyeColor: 0xffeb57, tusks: true, trunk: true
  },
  bear: {
    arch: 'quad', h: 50, stout: 1.38,
    skinTex: 'horse-coat', skinTint: 0x8a4836, maneColor: 0x5d2c28, bellyColor: 0xbf6f4a,
    eyeColor: 0xffeb57, roundEars: true
  },
  rat: {
    arch: 'quad', h: 24,
    skinTex: 'beast-fur', skinTint: 0x775c5b, maneColor: 0x918275, bellyColor: 0xcba36f,
    eyeColor: 0xea323c, longTail: true, pinkNose: true
  },
  salamander: {
    arch: 'quad', h: 34, lowSprawl: true,
    skinTex: 'dragon-scales', skinTint: 0xc64524, maneColor: 0xffa214, bellyColor: 0xedab50,
    eyeColor: 0xffeb57, longTail: true
  },
  alligator: {
    arch: 'quad', h: 34, lowSprawl: true,
    skinTex: 'orc-scales', skinTint: 0x33984b, maneColor: 0x1e6f50, bellyColor: 0x99e65f,
    eyeColor: 0xffeb57, longTail: true
  },
  goblin: {
    arch: 'biped', h: 34,
    skinTex: 'orc-scales', skinTint: 0x5ac54f, armorTex: 'leather-tunic', armorTint: 0x8a4836,
    eyeColor: 0xffeb57, longEars: true, headgear: 'hood', weapon: 'dagger'
  },
  orc: {
    arch: 'biped', h: 50, bulky: 1.3,
    skinTex: 'orc-scales', skinTint: 0x5ac54f, armorTex: 'leather-tunic', armorTint: 0x5d2c28,
    eyeColor: 0xea323c, tusks: true, pauldrons: true, weapon: 'axe'
  },
  bandit: {
    arch: 'biped', h: 46,
    skinTex: 'skin-hair', skinTint: 0xf6ca9f, armorTex: 'leather-tunic', armorTint: 0x3d3d3d,
    capeColor: 0x2a2f4e, eyeColor: 0xffeb57, headgear: 'hood', weapon: 'sword'
  },
  skeleton: {
    arch: 'biped', h: 46, skeletal: true,
    skinTex: 'bone-armor', skinTint: 0xf9e6cf, armorTex: 'knight-plate', armorTint: 0x858585,
    eyeColor: 0xea323c, headgear: 'helm', shield: true, weapon: 'sword'
  },
  pirate: {
    arch: 'biped', h: 46, skeletal: true,
    skinTex: 'bone-armor', skinTint: 0xf9e6cf, armorTex: 'crimson-cape', armorTint: 0x891e2b,
    eyeColor: 0xff5000, headgear: 'tricorn', weapon: 'cutlass'
  },
  mummy: {
    arch: 'biped', h: 46,
    skinTex: 'bone-armor', skinTint: 0xcba36f, armorTex: 'bone-armor', armorTint: 0xf6ca9f,
    eyeColor: 0x99e65f, weapon: 'cutlass', weaponColor: 0xffc825
  },
  zombie: {
    arch: 'biped', h: 46, hunched: true,
    skinTex: 'orc-scales', skinTint: 0x494834, armorTex: 'leather-tunic', armorTint: 0x5d2c28,
    eyeColor: 0xd3fc7e, weapon: 'claws'
  },
  witch: {
    arch: 'biped', h: 46,
    skinTex: 'orc-scales', skinTint: 0x5ac54f, armorTex: 'apothecary-dress', armorTint: 0x3b1443,
    eyeColor: 0xffeb57, headgear: 'shaman', weapon: 'staff', weaponColor: 0x5ac54f
  },
  knight: {
    arch: 'biped', h: 50, bulky: 1.12,
    skinTex: 'knight-plate', skinTint: 0x92a1b9, armorTex: 'dark-armor', armorTint: 0x424c6e,
    capeColor: 0x622461, eyeColor: 0xea323c, headgear: 'helm', pauldrons: true, weapon: 'sword'
  },
  obsidianKnight: {
    arch: 'biped', h: 52, bulky: 1.18,
    skinTex: 'abyss-runes', skinTint: 0x2a2f4e, armorTex: 'dark-armor', armorTint: 0x1a1932,
    capeColor: 0x571c27, eyeColor: 0xca52c9, headgear: 'hornedHelm', pauldrons: true, weapon: 'greatsword'
  },
  emberKnight: {
    arch: 'biped', h: 52, bulky: 1.18,
    skinTex: 'magma-rock', skinTint: 0x5d2c28, armorTex: 'dark-armor', armorTint: 0x391f21,
    capeColor: 0xc64524, eyeColor: 0xffa214, headgear: 'hornedHelm', pauldrons: true, weapon: 'flameHalberd'
  },
  werewolf: {
    arch: 'biped', h: 54, bulky: 1.24, hunched: true, lupine: true,
    skinTex: 'beast-fur', skinTint: 0x5d5d5d, armorTex: 'beast-fur', armorTint: 0x3d3d3d,
    eyeColor: 0xffa214, weapon: 'claws'
  },
  yeti: {
    arch: 'biped', h: 54, bulky: 1.38,
    skinTex: 'sheep-wool', skinTint: 0xd5e8ef, armorTex: 'ice-crystal', armorTint: 0x9cc8e6,
    eyeColor: 0x00cdf9, horns: 'short', weapon: 'club', weaponColor: 0x9cc8e6
  },
  troll: {
    arch: 'biped', h: 54, bulky: 1.35, hunched: true,
    skinTex: 'orc-scales', skinTint: 0x494834, armorTex: 'orc-scales', armorTint: 0x33984b,
    eyeColor: 0xffeb57, tusks: true, weapon: 'club', weaponColor: 0x8a4836
  },
  demon: {
    arch: 'biped', h: 54, bulky: 1.28,
    skinTex: 'dragon-scales', skinTint: 0xc42430, armorTex: 'magma-rock', armorTint: 0x571c27,
    eyeColor: 0xffeb57, horns: 'demon', wings: { color: 0x571c27, membrane: 0x8e251d, span: 1.25 },
    weapon: 'fireFists'
  },
  soulReaper: {
    arch: 'biped', h: 52, floating: true,
    skinTex: 'abyss-runes', skinTint: 0x1a1932, armorTex: 'abyss-runes', armorTint: 0x3b1443,
    capeColor: 0x0e071b, eyeColor: 0xca52c9, headgear: 'hood', weapon: 'scythe', weaponColor: 0xca52c9
  },
  golem: {
    arch: 'colossus', h: 54,
    skinTex: 'knight-plate', skinTint: 0x657392, armorTex: 'ice-crystal', armorTint: 0x424c6e,
    coreColor: 0x00cdf9, eyeColor: 0x94fdff, weapon: 'fists'
  },
  sandGolem: {
    arch: 'colossus', h: 58,
    skinTex: 'gold-feathers', skinTint: 0xcba36f, armorTex: 'horse-coat', armorTint: 0xad7954,
    coreColor: 0xffc825, eyeColor: 0xffeb57, weapon: 'fists'
  },
  cinderGiant: {
    arch: 'colossus', h: 58,
    skinTex: 'magma-rock', skinTint: 0x391f21, armorTex: 'magma-rock', armorTint: 0x5d2c28,
    coreColor: 0xff5000, eyeColor: 0xffeb57, horns: true, weapon: 'fists'
  },
  hellWarden: {
    arch: 'colossus', h: 54,
    skinTex: 'dark-armor', skinTint: 0x272727, armorTex: 'abyss-runes', armorTint: 0x571c27,
    coreColor: 0xea323c, eyeColor: 0xff5000, horns: true, weapon: 'hammer'
  },
  treant: {
    arch: 'colossus', h: 60, treant: true,
    skinTex: 'horse-coat', skinTint: 0x5d2c28, armorTex: 'orc-scales', armorTint: 0x33984b,
    coreColor: 0x99e65f, eyeColor: 0xd3fc7e, weapon: 'fists'
  },
  spider: {
    arch: 'crawler', h: 34, legs: 8,
    skinTex: 'dark-armor', skinTint: 0x272727, markColor: 0xc42430, eyeColor: 0xea323c
  },
  scorpion: {
    arch: 'crawler', h: 36, legs: 6, scorpion: true,
    skinTex: 'gold-feathers', skinTint: 0xad7954, markColor: 0x8a4836, eyeColor: 0xffeb57, stingerColor: 0xea323c
  },
  crab: {
    arch: 'crawler', h: 32, legs: 6, crab: true,
    skinTex: 'dragon-scales', skinTint: 0xc64524, markColor: 0xf5555d, eyeColor: 0x131313
  },
  scarab: {
    arch: 'crawler', h: 32, legs: 6, scarab: true,
    skinTex: 'ice-crystal', skinTint: 0x1e6f50, markColor: 0xffc825, eyeColor: 0xffeb57
  },
  snake: {
    arch: 'serpent', h: 32,
    skinTex: 'orc-scales', skinTint: 0x33984b, bellyColor: 0xd3fc7e, eyeColor: 0xffeb57
  },
  cobra: {
    arch: 'serpent', h: 38, hooded: true,
    skinTex: 'gold-feathers', skinTint: 0xedab50, bellyColor: 0xf9e6cf, eyeColor: 0xea323c
  },
  sandworm: {
    arch: 'serpent', h: 46, worm: true,
    skinTex: 'horse-coat', skinTint: 0xbf6f4a, bellyColor: 0xf6ca9f, eyeColor: 0xffeb57
  },
  lavaWorm: {
    arch: 'serpent', h: 48, worm: true,
    skinTex: 'magma-rock', skinTint: 0x391f21, bellyColor: 0xff5000, eyeColor: 0xffeb57
  },
  bat: {
    arch: 'flier', h: 30, wingspan: 52,
    skinTex: 'abyss-runes', skinTint: 0x3b1443, wingTex: 'abyss-runes', wingTint: 0x622461,
    bellyColor: 0x775c5b, eyeColor: 0xea323c, hoverY: 16
  },
  snowOwl: {
    arch: 'flier', h: 34, wingspan: 56, bird: true,
    skinTex: 'sheep-wool', skinTint: 0xd5e8ef, wingTex: 'sheep-wool', wingTint: 0xffffff,
    bellyColor: 0x9cc8e6, eyeColor: 0xffc825, hoverY: 18
  },
  phoenix: {
    arch: 'flier', h: 42, wingspan: 66, bird: true,
    skinTex: 'fireball-ember', skinTint: 0xffa214, wingTex: 'dragon-wing', wingTint: 0xff5000,
    bellyColor: 0xffeb57, eyeColor: 0xffffff, hoverY: 18
  },
  imp: {
    arch: 'flier', h: 34, wingspan: 46, imp: true,
    skinTex: 'dragon-scales', skinTint: 0xc42430, wingTex: 'dragon-wing', wingTint: 0x8e251d,
    bellyColor: 0xe07438, eyeColor: 0xffeb57, horns: true, hoverY: 12
  },
  gargoyle: {
    arch: 'flier', h: 46, wingspan: 64, imp: true,
    skinTex: 'dark-armor', skinTint: 0x5d5d5d, wingTex: 'dark-armor', wingTint: 0x3d3d3d,
    bellyColor: 0x858585, eyeColor: 0xffa214, horns: true, hoverY: 10
  },
  boneWyrm: {
    arch: 'flier', h: 52, wingspan: 74, draconic: true,
    skinTex: 'bone-armor', skinTint: 0xf9e6cf, wingTex: 'bone-armor', wingTint: 0xcba36f,
    bellyColor: 0xb4b4b4, eyeColor: 0xff5000, horns: true, hoverY: 14
  },
  crystalWyrm: {
    arch: 'flier', h: 56, wingspan: 78, draconic: true,
    skinTex: 'ice-crystal', skinTint: 0x00cdf9, wingTex: 'ice-crystal', wingTint: 0x94fdff,
    bellyColor: 0x9cc8e6, eyeColor: 0xffffff, horns: true, hoverY: 16
  },
  ghost: {
    arch: 'spirit', h: 38,
    skinTex: 'ice-crystal', skinTint: 0x94fdff, coreColor: 0xd5e8ef, eyeColor: 0x0e071b,
    hooded: true, hoverY: 10
  },
  ashWraith: {
    arch: 'spirit', h: 44,
    skinTex: 'dark-armor', skinTint: 0x3d3d3d, coreColor: 0xff5000, eyeColor: 0xffa214,
    hooded: true, orbitCount: 3, orbitColor: 0xff5000, hoverY: 12
  },
  fireElemental: {
    arch: 'spirit', h: 46,
    skinTex: 'fireball-ember', skinTint: 0xff5000, coreColor: 0xffeb57, eyeColor: 0xffffff,
    orbitCount: 4, orbitColor: 0xffa214, hoverY: 10
  },
  iceElemental: {
    arch: 'spirit', h: 46, crystal: true,
    skinTex: 'ice-crystal', skinTint: 0x00cdf9, coreColor: 0x94fdff, eyeColor: 0xffffff,
    orbitCount: 4, orbitColor: 0x9cc8e6, hoverY: 10
  },
  djinn: {
    arch: 'spirit', h: 48, hooded: true,
    skinTex: 'royal-shield', skinTint: 0x0069aa, coreColor: 0xffc825, eyeColor: 0xffeb57,
    orbitCount: 3, orbitColor: 0x00cdf9, hoverY: 12
  },
  voidStalker: {
    arch: 'spirit', h: 46, beholder: true,
    skinTex: 'abyss-runes', skinTint: 0x622461, coreColor: 0x00cdf9, eyeColor: 0x94fdff,
    orbitCount: 6, orbitColor: 0xca52c9, hoverY: 14
  },
  raptor: {
    arch: 'flier', h: 40, wingspan: 62, bird: true,
    skinTex: 'gold-feathers', skinTint: 0xad7954, wingTex: 'gold-feathers', wingTint: 0xcba36f,
    bellyColor: 0xf6ca9f, eyeColor: 0xffeb57, hoverY: 14
  },
  stag: {
    arch: 'quad', h: 46,
    skinTex: 'horse-coat', skinTint: 0xbf6f4a, maneColor: 0x8a4836, bellyColor: 0xf6ca9f,
    eyeColor: 0x131313, antlers: true
  }
};

export const SUPPORTED_MONSTERS = Object.freeze(Object.keys(MONSTER_CONFIGS));
export const SUPPORTED_ANIMALS = Object.freeze([
  'chicken', 'sheep', 'pig', 'cow', 'wolfpup', 'fairy', 'magpie', 'dragonling', 'phoenix'
]);

function resolveConfig(kind, isBoss) {
  if (kind === 'boss') return MONSTER_CONFIGS.titan;
  if(isBoss && kind==='bear')return {...MONSTER_CONFIGS.bear,h:78,polar:true,skinTint:0xe4eff8,maneColor:0xf6f9ff,bellyColor:0xacc4db,eyeColor:0x172653};
  if(isBoss && kind==='treant')return {...MONSTER_CONFIGS.treant,h:85};
  if (MONSTER_CONFIGS[kind]) return MONSTER_CONFIGS[kind];
  return isBoss ? MONSTER_CONFIGS.orcChief : MONSTER_CONFIGS.goblin;
}

// ============================================================================
// WEAPON & HEADGEAR SUB-BUILDERS
// ============================================================================

function attachWeapon(THREE, socket, weapon, colorHex, s, t) {
  if (!weapon || weapon === 'claws' || weapon === 'fists') return;
  const g = new THREE.Group();
  const wood = t.solid(0x5d2c28);
  const metal = t.mat('steel-blade', colorHex ?? 0xc7cfdd);
  const gold = t.solid(0xffc825, { emissive: 0xedab50, emissiveIntensity: 0.25 });
  const flame = t.mat('flame-blade', { tint: 0xffa214, emissive: 0xff5000, emissiveIntensity: 0.7 });

  if (weapon === 'dagger') {
    g.add(part(THREE, t.unit.box, wood, 2 * s, 6 * s, 2 * s, 0, -2 * s, 0));
    g.add(part(THREE, t.unit.box, gold, 5 * s, 1.5 * s, 2.2 * s, 0, 1.5 * s, 0));
    g.add(part(THREE, t.unit.cone, metal, 2.6 * s, 12 * s, 1.4 * s, 0, 8 * s, 0));
  } else if (weapon === 'sword' || weapon === 'greatsword' || weapon === 'flameSword') {
    const isGreat = weapon !== 'sword';
    const bladeLen = (isGreat ? 30 : 20) * s;
    const bladeMat = weapon === 'flameSword' ? flame : metal;
    g.add(part(THREE, t.unit.box, wood, 2.2 * s, 7 * s, 2.2 * s, 0, -3 * s, 0));
    g.add(part(THREE, t.unit.box, gold, (isGreat ? 10 : 7) * s, 2 * s, 3 * s, 0, 1.2 * s, 0));
    g.add(part(THREE, t.unit.box, bladeMat, (isGreat ? 4.2 : 3) * s, bladeLen, 1.4 * s, 0, 2 * s + bladeLen * 0.5, 0));
    g.add(part(THREE, t.unit.cone, bladeMat, (isGreat ? 4.2 : 3) * s, 5 * s, 1.4 * s, 0, 4.5 * s + bladeLen, 0));
  } else if (weapon === 'cutlass' || weapon === 'dualCutlass') {
    const bladeMat = colorHex === 0x94fdff ? t.solid(0x94fdff, { emissive: 0x00cdf9, emissiveIntensity: 0.75 }) : metal;
    g.add(part(THREE, t.unit.box, gold, 3 * s, 6 * s, 3 * s, 0, -2 * s, 0));
    g.add(part(THREE, t.unit.box, bladeMat, 2.4 * s, 20 * s, 3.6 * s, 0, 11 * s, 1.2 * s, { rx: 0.14 }));
    g.add(part(THREE, t.unit.cone, bladeMat, 2.2 * s, 6 * s, 3.2 * s, 0, 22 * s, 2.8 * s, { rx: 0.25 }));
  } else if (weapon === 'axe' || weapon === 'cleaver' || weapon === 'iceAxe' || weapon === 'flameHalberd') {
    const len = (weapon === 'flameHalberd' || weapon === 'iceAxe' ? 38 : 28) * s;
    const headMat = weapon === 'iceAxe' ? t.mat('ice-crystal', { emissive: 0x00cdf9, emissiveIntensity: 0.55 })
      : weapon === 'flameHalberd' ? flame : metal;
    g.add(part(THREE, t.unit.cyl, wood, 2.4 * s, len, 2.4 * s, 0, len * 0.36, 0));
    g.add(part(THREE, t.unit.box, headMat, 2.2 * s, 11 * s, 12 * s, 0, len * 0.72, 4.5 * s));
    if (weapon === 'iceAxe' || weapon === 'flameHalberd') {
      g.add(part(THREE, t.unit.cone, headMat, 3 * s, 9 * s, 3 * s, 0, len * 0.92, 0));
    }
  } else if (weapon === 'club' || weapon === 'hammer') {
    const headMat = weapon === 'hammer' ? t.mat('dark-armor', 0x3d3d3d) : t.solid(colorHex ?? 0x8a4836);
    g.add(part(THREE, t.unit.cyl, wood, 2.4 * s, 22 * s, 2.4 * s, 0, 8 * s, 0));
    g.add(part(THREE, t.unit.box, headMat, 7 * s, 10 * s, 7 * s, 0, 20 * s, 0));
    if (weapon === 'hammer') {
      g.add(part(THREE, t.unit.box, t.solid(0xea323c, { emissive: 0xff5000, emissiveIntensity: 0.7 }), 7.4 * s, 2.2 * s, 7.4 * s, 0, 20 * s, 0));
    }
  } else if (weapon === 'staff' || weapon === 'ankh') {
    g.add(part(THREE, t.unit.cyl, weapon === 'ankh' ? gold : wood, 2 * s, 36 * s, 2 * s, 0, 12 * s, 0));
    if (weapon === 'ankh') {
      g.add(part(THREE, t.unit.box, gold, 11 * s, 2.4 * s, 2.4 * s, 0, 29 * s, 0));
      g.add(part(THREE, t.unit.octa, t.solid(0xffeb57, { emissive: 0xffc825, emissiveIntensity: 0.9 }), 6.5 * s, 9 * s, 3 * s, 0, 35 * s, 0));
    } else {
      const orbColor = colorHex ?? 0x5ac54f;
      g.add(part(THREE, t.unit.octa, t.solid(orbColor, { emissive: orbColor, emissiveIntensity: 0.85 }), 6 * s, 7.5 * s, 6 * s, 0, 32 * s, 0));
    }
  } else if (weapon === 'scythe') {
    const bladeColor = colorHex ?? 0xca52c9;
    const bladeMat = t.solid(bladeColor, { emissive: bladeColor, emissiveIntensity: 0.65 });
    g.add(part(THREE, t.unit.cyl, t.solid(0x1c121c), 2.2 * s, 42 * s, 2.2 * s, 0, 14 * s, 0));
    g.add(part(THREE, t.unit.box, bladeMat, 2 * s, 4.5 * s, 18 * s, 0, 34 * s, 8 * s, { rx: 0.25 }));
    g.add(part(THREE, t.unit.cone, bladeMat, 2 * s, 10 * s, 4 * s, 0, 30 * s, 18 * s, { rx: 1.95 }));
  } else if (weapon === 'fireFists') {
    g.add(part(THREE, t.unit.octa, t.mat('fireball-ember', { emissive: 0xff5000, emissiveIntensity: 0.9 }), 7 * s, 7 * s, 7 * s, 0, -2 * s, 2 * s));
  }
  g.rotation.x = 0.55; // angled forward naturally from grip
  socket.add(g);
}

// ============================================================================
// ARCHETYPE BUILDERS (ALL RETURN { root, userData: { archetype, joints, ... } })
// ============================================================================

function buildBipedRig(THREE, cfg, t, scale) {
  const root = new THREE.Group();
  const s = (cfg.h / 48) * scale;
  const bulky = cfg.bulky ?? 1;
  const body = new THREE.Group();
  root.add(body);

  const skinMat = t.mat(cfg.skinTex, cfg.skinTint ?? 0xffffff);
  const armorMat = t.mat(cfg.armorTex ?? cfg.skinTex, cfg.armorTint ?? 0xffffff);
  const darkMat = t.solid(0x1c121c);
  const eyeMat = t.solid(cfg.eyeColor ?? 0xffeb57, { emissive: cfg.eyeColor ?? 0xffeb57, emissiveIntensity: 0.9 });
  const bootMat = t.solid(0x272727);

  const hipY = (cfg.floating ? 20 : 18) * s;
  const hips = new THREE.Group();
  hips.position.y = hipY;
  body.add(hips);
  hips.add(part(THREE, t.unit.muscle, armorMat, 13 * s * bulky, 6 * s, 9 * s * bulky, 0, 0, 0));

  // Articulated legs (leg -> shin -> foot)
  const makeLeg = (side) => {
    const leg = new THREE.Group();
    leg.position.set(side * 4.2 * s * bulky, -2 * s, 0);
    hips.add(leg);
    const thighW = (cfg.skeletal ? 2.4 : 4.6) * s * bulky;
    leg.add(part(THREE, t.unit.muscle, cfg.skeletal ? skinMat : armorMat, thighW, 8.5 * s, thighW, 0, -4.2 * s, 0));
    const shin = new THREE.Group();
    shin.position.set(0, -8.2 * s, 0);
    leg.add(shin);
    shin.add(part(THREE, t.unit.muscle, cfg.skeletal ? skinMat : bootMat, thighW * 0.9, 8 * s, thighW * 0.9, 0, -4 * s, 0));
    shin.add(part(THREE, t.unit.muscle, bootMat, thighW * 1.1, 2.4 * s, thighW * 1.45, 0, -7.2 * s, 1.2 * s));
    return { leg, shin };
  };

  let legL = null, legR = null, skirt = null;
  if (cfg.floating) {
    skirt = new THREE.Group();
    skirt.position.set(0, -2 * s, 0);
    hips.add(skirt);
    skirt.add(part(THREE, t.unit.cone, armorMat, 16 * s * bulky, 18 * s, 14 * s * bulky, 0, -8 * s, 0, { rx: Math.PI }));
    skirt.add(part(THREE, t.unit.chest, t.solid(cfg.capeColor ?? cfg.armorTint ?? 0x1a1932), 12 * s * bulky, 10 * s, 6 * s, 0, -10 * s, -3 * s));
  } else {
    legL = makeLeg(1);
    legR = makeLeg(-1);
  }

  // Torso
  const torso = new THREE.Group();
  torso.position.set(0, 3 * s, 0);
  hips.add(torso);
  if (cfg.skeletal) {
    torso.add(part(THREE, t.unit.muscle, skinMat, 3.2 * s, 14 * s, 3.2 * s, 0, 7 * s, -1 * s));
    for (let i = 0; i < 3; i += 1) {
      torso.add(part(THREE, t.unit.muscle, skinMat, 11 * s, 1.8 * s, 7 * s, 0, (4 + i * 3.8) * s, 0.4 * s));
    }
    torso.add(part(THREE, t.unit.chest, armorMat, 13 * s, 5 * s, 8 * s, 0, 12 * s, 0));
  } else {
    torso.add(part(THREE, t.unit.chest, armorMat, 15 * s * bulky, 15.5 * s, 10.5 * s * bulky, 0, 7.8 * s, 0));
  }
  if (cfg.coreColor) {
    torso.add(part(THREE, t.unit.octa, t.solid(cfg.coreColor, { emissive: cfg.coreColor, emissiveIntensity: 0.95 }), 5 * s * bulky, 6 * s * bulky, 4 * s, 0, 9 * s, 5.2 * s * bulky));
  }
  if(cfg.boss && cfg.wings) for(const side of [-1,1]) {
    torso.add(part(THREE,t.unit.octa,armorMat,12*s,22*s,9*s,side*12*s,15*s,0,{rz:-side*.8}));
    torso.add(part(THREE,t.unit.octa,t.solid(0xff823b),2*s,14*s,3*s,side*7*s,10*s,6*s,{rz:-side*.98}));
  }
  if (cfg.pauldrons) {
    const pMat = t.mat('knight-plate', cfg.armorTint ?? 0x858585);
    for (const side of [-1, 1]) {
      torso.add(part(THREE, t.unit.sphere, pMat, 7.5 * s * bulky, 6.5 * s * bulky, 7.5 * s * bulky, side * 9.5 * s * bulky, 13.5 * s, 0));
      torso.add(part(THREE, t.unit.cone, t.solid(0xc7cfdd), 2.2 * s, 5.5 * s, 2.2 * s, side * 11 * s * bulky, 17.5 * s, 0, { rz: -side * 0.45 }));
    }
  }

  // Flowing cape
  let cape = null;
  if (cfg.capeColor) {
    cape = new THREE.Group();
    cape.position.set(0, 14 * s, -5.5 * s * bulky);
    torso.add(cape);
    const cMat = t.mat('crimson-cape', { tint: cfg.capeColor, doubleSide: true });
    cape.add(part(THREE, t.unit.cape, cMat, 14 * s * bulky, 21 * s, 1.4 * s, 0, -10.5 * s, -0.6 * s, { rx: 0.12 }));
  }

  // Optional articulated wings (Demon, Abyss Lord)
  let wingL1 = null, wingL2 = null, wingR1 = null, wingR2 = null;
  if (cfg.wings) {
    const wBone = t.solid(cfg.wings.color);
    const wMem = t.mat('dragon-wing', { tint: cfg.wings.membrane, doubleSide: true });
    const sp = cfg.wings.span;
    const makeWing = (side) => {
      const w1 = new THREE.Group();
      w1.position.set(side * 6 * s * bulky, 13 * s, -5.5 * s * bulky);
      torso.add(w1);
      w1.add(part(THREE, t.unit.muscle, wBone, 18 * s * sp, 2.4 * s, 2.4 * s, side * 9 * s * sp, 2 * s, 0, { rz: side * 0.25 }));
      w1.add(part(THREE, t.unit.sail, wMem, side * 17 * s * sp, 14 * s * sp, 0.9 * s, side * 9 * s * sp, -3 * s, -0.8 * s));
      const w2 = new THREE.Group();
      w2.position.set(side * 17 * s * sp, 4 * s, 0);
      w1.add(w2);
      w2.add(part(THREE, t.unit.muscle, wBone, 16 * s * sp, 2 * s, 2 * s, side * 8 * s * sp, -2 * s, 0, { rz: -side * 0.25 }));
      w2.add(part(THREE, t.unit.sail, wMem, side * 16 * s * sp, 13 * s * sp, 0.8 * s, side * 8 * s * sp, -6 * s, -0.6 * s));
      return [w1, w2];
    };
    [wingL1, wingL2] = makeWing(1);
    [wingR1, wingR2] = makeWing(-1);
  }

  // Head + facial & headgear details
  const head = new THREE.Group();
  head.position.set(0, 16.5 * s, cfg.hunched ? 2.5 * s : 0);
  torso.add(head);
  const headSize = 10.5 * s * (cfg.bulky ? 1.08 : 1);
  head.add(part(THREE, t.unit.muscle, skinMat, headSize, headSize * 0.98, headSize * 0.98, 0, headSize * 0.48, 0));

  // Eyes (bright emissive dots on +Z face)
  for (const side of [-1, 1]) {
    head.add(part(THREE, t.unit.box, eyeMat, 2.1 * s, 1.7 * s, 1 * s, side * 2.4 * s, headSize * 0.56, headSize * 0.49, { shadow: false }));
  }

  if (cfg.lupine) {
    const fur=t.solid(0x645872);
    for(const side of [-1,1]){
      torso.add(part(THREE,t.unit.cone,fur,8*s,12*s,9*s,side*9*s,13*s,0,{rz:side*.77,rx:-.72}));
      head.add(part(THREE,t.unit.cone,fur,5*s,10*s,7*s,side*5*s,4*s,0,{rz:-side*2.33}));
      head.add(part(THREE,t.unit.cone,t.solid(0xffebca),1.5*s,4*s,1.5*s,side*2*s,.8*s,8*s,{rx:Math.PI}));
    }
    head.add(part(THREE,t.unit.muscle,t.solid(0x8f8393),6*s,3*s,6*s,0,3*s,7*s));
    head.add(part(THREE, t.unit.muscle, skinMat, 5.5 * s, 4.5 * s, 6 * s, 0, headSize * 0.35, headSize * 0.65));
    for (const side of [-1, 1]) {
      head.add(part(THREE, t.unit.cone, skinMat, 3 * s, 6 * s, 3 * s, side * 3.8 * s, headSize * 1.15, -0.5 * s, { rz: -side * 0.2 }));
    }
  }
  if (cfg.longEars) {
    for (const side of [-1, 1]) {
      head.add(part(THREE, t.unit.cone, skinMat, 2.6 * s, 8 * s, 2.2 * s, side * 7.2 * s, headSize * 0.62, 0, { rz: -side * 1.15 }));
    }
  }
  if (cfg.tusks) {
    const ivory = t.solid(0xf9e6cf);
    for (const side of [-1, 1]) {
      head.add(part(THREE, t.unit.cone, ivory, 1.8 * s, 4.2 * s, 1.8 * s, side * 2.8 * s, headSize * 0.25, headSize * 0.55, { rx: 0.35 }));
    }
  }
  if (cfg.beardColor) {
    head.add(part(THREE, t.unit.cone, t.solid(cfg.beardColor), 7 * s, 8.5 * s, 4.5 * s, 0, -1.5 * s, headSize * 0.42, { rx: Math.PI }));
  }

  // Headgear
  if (cfg.headgear === 'hood') {
    head.add(part(THREE, t.unit.muscle, armorMat, headSize * 1.14, headSize * 1.1, headSize * 1.14, 0, headSize * 0.54, -0.8 * s));
    head.add(part(THREE, t.unit.cone, armorMat, headSize * 0.9, 6 * s, headSize * 0.9, 0, headSize * 1.05, -2.5 * s, { rx: -0.45 }));
  } else if (cfg.headgear === 'helm' || cfg.headgear === 'hornedHelm') {
    const hMat = t.mat('knight-plate', cfg.armorTint ?? 0x92a1b9);
    head.add(part(THREE, t.unit.muscle, hMat, headSize * 1.15, headSize * 1.1, headSize * 1.15, 0, headSize * 0.52, 0));
    head.add(part(THREE, t.unit.box, darkMat, headSize * 0.85, 2.2 * s, 1.2 * s, 0, headSize * 0.56, headSize * 0.57, { shadow: false }));
    if (cfg.headgear === 'hornedHelm') {
      const hornMat = t.solid(cfg.boss ? 0xffc825 : 0xc7cfdd);
      for (const side of [-1, 1]) {
        head.add(part(THREE, t.unit.cone, hornMat, 2.8 * s, 9 * s, 2.8 * s, side * 6.8 * s, headSize * 1.15, 0, { rz: -side * 0.45 }));
      }
    }
  } else if (cfg.headgear === 'crown') {
    const crMat = t.solid(0xffc825, { emissive: 0xedab50, emissiveIntensity: 0.35 });
    head.add(part(THREE, t.unit.cyl, crMat, headSize * 1.1, 3.2 * s, headSize * 1.1, 0, headSize * 1.06, 0));
    for (let i = -2; i <= 2; i += 1) {
      head.add(part(THREE, t.unit.cone, t.solid(0xf9e6cf), 2 * s, 5.2 * s, 2 * s, i * 2.2 * s, headSize * 1.32, 2.8 * s));
    }
  } else if (cfg.headgear === 'tricorn') {
    const hatMat = t.solid(0x1c121c);
    const trimMat = t.solid(0xffc825);
    head.add(part(THREE, t.unit.muscle, hatMat, headSize * 1.75, 2.2 * s, headSize * 1.55, 0, headSize * 1.02, 0));
    head.add(part(THREE, t.unit.muscle, trimMat, headSize * 1.78, 0.8 * s, headSize * 1.58, 0, headSize * 0.94, 0));
    head.add(part(THREE, t.unit.muscle, hatMat, headSize * 1.05, 5.5 * s, headSize * 1.05, 0, headSize * 1.3, 0));
  } else if (cfg.headgear === 'nemes') {
    const gMat = t.solid(0xffc825, { emissive: 0xedab50, emissiveIntensity: 0.25 });
    const bMat = t.solid(0x0069aa);
    head.add(part(THREE, t.unit.muscle, gMat, headSize * 1.5, headSize * 1.25, headSize * 0.9, 0, headSize * 0.5, -1.5 * s));
    head.add(part(THREE, t.unit.muscle, bMat, headSize * 1.54, 2.2 * s, headSize * 0.92, 0, headSize * 0.92, -1.5 * s));
    head.add(part(THREE, t.unit.muscle, bMat, headSize * 1.54, 2.2 * s, headSize * 0.92, 0, headSize * 0.42, -1.5 * s));
    head.add(part(THREE, t.unit.cone, gMat, 2.4 * s, 5 * s, 2.4 * s, 0, headSize * 1.22, headSize * 0.45));
  } else if (cfg.headgear === 'shaman') {
    const feathers = [0xea323c, 0xffc825, 0x5ac54f, 0xffc825, 0xea323c];
    feathers.forEach((c, idx) => {
      const a = (idx - 2) * 0.32;
      head.add(part(THREE, t.unit.cone, t.solid(c), 2.4 * s, 8.5 * s, 1.5 * s, Math.sin(a) * 6.5 * s, headSize * 1.22, -1 * s, { rz: -a }));
    });
  }

  if (cfg.horns === 'demon' || cfg.horns === 'short') {
    const hLen = (cfg.horns === 'demon' ? 11 : 6) * s;
    const hMat = t.solid(cfg.horns === 'demon' ? 0x1c121c : 0x9cc8e6);
    for (const side of [-1, 1]) {
      head.add(part(THREE, t.unit.cone, hMat, 2.8 * s, hLen, 2.8 * s, side * 6 * s, headSize * 1.18, 0, { rz: -side * 0.52, rx: -0.2 }));
    }
  }

  // Articulated arms (arm -> forearm -> weapon/shield socket)
  const makeArm = (side) => {
    const arm = new THREE.Group();
    arm.position.set(side * 9.5 * s * bulky, 13.5 * s, 0);
    torso.add(arm);
    const w = (cfg.skeletal ? 2.2 : 4.4) * s * bulky;
    arm.add(part(THREE, t.unit.muscle, cfg.skeletal ? skinMat : skinMat, w, 8 * s, w, 0, -4 * s, 0));
    const forearm = new THREE.Group();
    forearm.position.set(0, -7.8 * s, 0);
    arm.add(forearm);
    forearm.add(part(THREE, t.unit.muscle, skinMat, w * 0.92, 7.6 * s, w * 0.92, 0, -3.8 * s, 0));
    const socket = new THREE.Group();
    socket.position.set(0, -7.2 * s, 1.5 * s);
    forearm.add(socket);
    return { arm, forearm, socket };
  };

  const armL = makeArm(1);
  const armR = makeArm(-1);

  attachWeapon(THREE, armR.socket, cfg.weapon, cfg.weaponColor, s, t);
  if (cfg.weapon === 'dualCutlass' || cfg.weapon === 'fireFists') {
    attachWeapon(THREE, armL.socket, cfg.weapon === 'dualCutlass' ? 'cutlass' : 'fireFists', cfg.weaponColor, s, t);
  }
  if (cfg.shield) {
    const shMat = t.mat('royal-shield', 0x8a4836);
    armL.socket.add(part(THREE, t.unit.cyl, shMat, 11 * s, 2.2 * s, 11 * s, 2 * s, 2 * s, 2 * s, { rz: Math.PI * 0.5 }));
  }

  // Werewolf tail
  let tail = null;
  if (cfg.lupine) {
    tail = new THREE.Group();
    tail.position.set(0, 1 * s, -5.5 * s * bulky);
    hips.add(tail);
    tail.add(part(THREE, t.unit.cone, skinMat, 4.5 * s, 14 * s, 4.5 * s, 0, -4 * s, -5 * s, { rx: -1.1 }));
  }

  root.userData = {
    archetype: 'biped',
    baseH: cfg.h * scale,
    hipY,
    floating: Boolean(cfg.floating),
    hunched: Boolean(cfg.hunched),
    phase: Math.random() * Math.PI * 2,
    joints: { body, hips, torso, head, legL, legR, skirt, armL, armR, cape, tail, wingL1, wingL2, wingR1, wingR2 }
  };
  return root;
}

function buildColossusRig(THREE, cfg, t, scale) {
  const root = new THREE.Group();
  const s = (cfg.h / 60) * scale;
  const body = new THREE.Group();
  root.add(body);

  const rockMat = t.mat(cfg.skinTex, cfg.skinTint ?? 0xffffff);
  const accentMat = t.mat(cfg.armorTex ?? cfg.skinTex, cfg.armorTint ?? 0xffffff);
  const coreMat = t.solid(cfg.coreColor ?? 0xff5000, { emissive: cfg.coreColor ?? 0xff5000, emissiveIntensity: 0.9 });
  const eyeMat = t.solid(cfg.eyeColor ?? 0xffeb57, { emissive: cfg.eyeColor ?? 0xffeb57, emissiveIntensity: 0.95 });

  const hipY = 20 * s;
  const pelvis = new THREE.Group();
  pelvis.position.y = hipY;
  body.add(pelvis);
  pelvis.add(part(THREE, t.unit.crag, rockMat, 20 * s, 8 * s, 14 * s, 0, 0, 0));

  const makeLeg = (side) => {
    const leg = new THREE.Group();
    leg.position.set(side * 7.5 * s, -3 * s, 0);
    pelvis.add(leg);
    leg.add(part(THREE, t.unit.crag, rockMat, 8.5 * s, 10 * s, 9 * s, 0, -5 * s, 0));
    const shin = new THREE.Group();
    shin.position.set(0, -9.5 * s, 0);
    leg.add(shin);
    shin.add(part(THREE, t.unit.crag, accentMat, 9.5 * s, 8.5 * s, 11 * s, 0, -4.2 * s, 1 * s));
    return { leg, shin };
  };
  const legL = makeLeg(1);
  const legR = makeLeg(-1);

  const torso = new THREE.Group();
  torso.position.set(0, 4 * s, 0);
  pelvis.add(torso);
  torso.add(part(THREE, t.unit.crag, rockMat, 28 * s, 22 * s, 18 * s, 0, 11 * s, 0));
  const core = part(THREE, t.unit.octa, coreMat, 9 * s, 10 * s, 5 * s, 0, 12 * s, 8.8 * s);
  torso.add(core);
  if(cfg.horns && !cfg.treant) {
    // The back is often the side facing the camera.
    torso.add(part(THREE,t.unit.octa,coreMat,9*s,17*s,6*s,0,12*s,-8*s));
    for(const side of [-1,1]){
      torso.add(part(THREE,t.unit.crag,accentMat,11*s,8*s,8*s,side*8*s,16*s,-7*s,{rz:side*.5}));
      torso.add(part(THREE,t.unit.octa,coreMat,2*s,12*s,3*s,side*7*s,9*s,-8*s,{rz:-side*.96}));
    }
  }
  // Clusters of broken obsidian with exposed veins beside the core.
  for (const side of [-1,1]) {
    torso.add(part(THREE,t.unit.octa,accentMat,8*s,17*s,7*s,side*17*s,25*s,-2*s,{rz:-side*.54}));
    torso.add(part(THREE,t.unit.octa,coreMat,2*s,12*s,2.4*s,side*8*s,14*s,8*s,{rz:-side*.83}));
  }
  // Broad shoulder boulders
  for (const side of [-1, 1]) {
    torso.add(part(THREE, t.unit.sphere, accentMat, 13 * s, 12 * s, 13 * s, side * 16.5 * s, 19 * s, 0));
  }

  const head = new THREE.Group();
  head.position.set(0, 23 * s, 2 * s);
  torso.add(head);
  head.add(part(THREE, t.unit.crag, rockMat, 13 * s, 12 * s, 12 * s, 0, 6 * s, 0));
  for (const side of [-1, 1]) {
    head.add(part(THREE, t.unit.box, eyeMat, 2.8 * s, 2 * s, 1.2 * s, side * 3 * s, 6.8 * s, 6 * s, { shadow: false }));
  }
  if (cfg.horns) {
    for (const side of [-1, 1]) {
      head.add(part(THREE, t.unit.cone, accentMat, 3.2 * s, 9 * s, 3.2 * s, side * 6.5 * s, 13 * s, 0, { rz: -side * 0.4 }));
    }
  }
  if (cfg.headgear === 'iceCrown') {
    for (let i = -2; i <= 2; i += 1) {
      head.add(part(THREE, t.unit.cone, coreMat, 2.6 * s, (7 - Math.abs(i)) * s, 2.6 * s, i * 2.6 * s, 14 * s, 1 * s));
    }
  }
  if (cfg.beardColor) {
    head.add(part(THREE, t.unit.cone, t.solid(cfg.beardColor), 10 * s, 11 * s, 6 * s, 0, -2 * s, 5 * s, { rx: Math.PI }));
  }
  if (cfg.treant) {
    // Lush multi-tiered ancient oak canopy on top of treant
    const leafMat = t.mat('orc-scales', 0x33984b);
    const leafBright = t.solid(0x5ac54f);
    head.add(part(THREE, t.unit.sphere, leafMat, 28 * s, 16 * s, 24 * s, 0, 16 * s, 0));
    head.add(part(THREE, t.unit.sphere, leafBright, 18 * s, 12 * s, 18 * s, -8 * s, 20 * s, 2 * s));
    head.add(part(THREE, t.unit.sphere, leafBright, 16 * s, 11 * s, 16 * s, 9 * s, 19 * s, -2 * s));
  }

  // Massive articulated arms
  const makeArm = (side) => {
    const arm = new THREE.Group();
    arm.position.set(side * 18.5 * s, 18 * s, 0);
    torso.add(arm);
    arm.add(part(THREE, t.unit.crag, rockMat, 8.5 * s, 13 * s, 8.5 * s, 0, -6.5 * s, 0));
    const forearm = new THREE.Group();
    forearm.position.set(0, -12.5 * s, 0);
    arm.add(forearm);
    forearm.add(part(THREE, t.unit.crag, accentMat, 10.5 * s, 13 * s, 10.5 * s, 0, -6.5 * s, 1 * s));
    forearm.add(part(THREE, t.unit.crag, coreMat, 3 * s, 3 * s, 11 * s, 0, -11 * s, 1.4 * s, { shadow: false }));
    const socket = new THREE.Group();
    socket.position.set(0, -12 * s, 3 * s);
    forearm.add(socket);
    return { arm, forearm, socket };
  };
  const armL = makeArm(1);
  const armR = makeArm(-1);
  if (cfg.weapon && cfg.weapon !== 'fists') {
    attachWeapon(THREE, armR.socket, cfg.weapon, cfg.coreColor, s * 1.15, t);
  }

  root.userData = {
    archetype: 'colossus',
    baseH: cfg.h * scale,
    hipY,
    phase: Math.random() * Math.PI * 2,
    joints: { body, pelvis, torso, head, core, legL, legR, armL, armR }
  };
  return root;
}

function buildQuadRig(THREE, cfg, t, scale) {
  const root = new THREE.Group();
  const s = (cfg.h / 38) * scale;
  const stout = cfg.stout ?? 1;
  const body = new THREE.Group();
  root.add(body);

  const furMat = cfg.polar?t.solid(cfg.skinTint):t.mat(cfg.skinTex, cfg.skinTint ?? 0xffffff);
  const maneMat = t.solid(cfg.maneColor ?? cfg.skinTint ?? 0x5d5d5d);
  const bellyMat = t.solid(cfg.bellyColor ?? 0xc7cfdd);
  const eyeMat = t.solid(cfg.eyeColor ?? 0xffc825, { emissive: cfg.eyeColor ?? 0xffc825, emissiveIntensity: 0.9 });
  const darkMat = t.solid(0x1c121c);

  const spineY = (cfg.lowSprawl ? 12.2 : 19.2) * s;
  const spine = new THREE.Group();
  spine.position.y = spineY;
  body.add(spine);

  // Sculpted torso (chest + rump + belly)
  spine.add(part(THREE, t.unit.muscle, furMat, 14 * s * stout, 11 * s * stout, 26 * s, 0, 2 * s, 0));
  spine.add(part(THREE, t.unit.muscle, maneMat, 15.5 * s * stout, 12.5 * s * stout, 12 * s, 0, 3.2 * s, 7.5 * s));
  spine.add(part(THREE, t.unit.muscle, bellyMat, 11 * s * stout, 4 * s, 22 * s, 0, -2.5 * s, 0));

  if(cfg.boss && cfg.bushyTail) {
    for(const side of [-1,1])for(const z of [3,9])spine.add(part(THREE,t.unit.cone,maneMat,6*s,13*s,7*s,side*6*s,6*s,z*s,{rx:-1.15,rz:-side*.35}));
  }
  if (cfg.iceSpikes) {
    const ice = t.mat('ice-crystal', { emissive: 0x00cdf9, emissiveIntensity: 0.5 });
    for (let z = -8; z <= 8; z += 5.5) {
      spine.add(part(THREE, t.unit.cone, ice, 3.2 * s, 7 * s, 3.2 * s, 0, 10 * s, z * s, { rx: -0.25 }));
    }
  }

  // Neck + Head + Hinged Jaw
  const neck = new THREE.Group();
  neck.position.set(0, 4.5 * s, 12 * s);
  spine.add(neck);
  neck.add(part(THREE, t.unit.muscle, maneMat, 9 * s * stout, 8.5 * s, 8 * s, 0, 3.5 * s, 2.5 * s, { rx: 0.3 }));

  const head = new THREE.Group();
  head.position.set(0, 6.5 * s, 5.5 * s);
  neck.add(head);
  head.add(part(THREE, t.unit.muscle, furMat, 10 * s * stout, 9 * s, 10.5 * s, 0, 1 * s, 3 * s));
  // Upper snout + nose
  head.add(part(THREE, t.unit.muscle, furMat, 6.2 * s * stout, 4.5 * s, 7.5 * s, 0, 0.2 * s, 9.5 * s));
  head.add(part(THREE, t.unit.muscle, cfg.pinkNose ? t.solid(0xf68187) : darkMat, 3 * s, 2.2 * s, 1.5 * s, 0, 1.2 * s, 13.4 * s));

  const jaw = new THREE.Group();
  jaw.position.set(0, -1.5 * s, 5.5 * s);
  head.add(jaw);
  jaw.add(part(THREE, t.unit.muscle, bellyMat, 5.4 * s * stout, 2.4 * s, 7 * s, 0, -0.8 * s, 3.2 * s));
  if (cfg.fangs || cfg.tusks) {
    const ivory = t.solid(0xf9e6cf);
    const tLen = (cfg.tusks ? 8 : 3.2) * s;
    for (const side of [-1, 1]) {
      jaw.add(part(THREE, t.unit.cone, ivory, 1.8 * s, tLen, 1.8 * s, side * 3.2 * s, tLen * 0.35, 5.5 * s, { rx: cfg.tusks ? 0.55 : 0 }));
    }
  }
  if (cfg.trunk) {
    for(const side of [-1,1]){
      head.add(part(THREE,t.unit.muscle,maneMat,10*s,14*s,3*s,side*7*s,0,1*s,{rz:side*.25}));
      head.add(part(THREE,t.unit.cone,t.solid(0xfbe9bf),3.4*s,13*s,3.4*s,side*5*s,-3*s,14*s,{rx:1.43,rz:-side*.18}));
    }
    head.add(part(THREE, t.unit.cyl, furMat, 3.8 * s, 16 * s, 3.8 * s, 0, -6 * s, 13.5 * s, { rx: 0.25 }));
  }

  for (const side of [-1, 1]) {
    head.add(part(THREE, t.unit.box, eyeMat, 2 * s, 1.8 * s, 1 * s, side * 3.6 * s, 2.8 * s, 8.2 * s, { shadow: false }));
    if (cfg.bushyTail && !cfg.fangs) {
      head.add(part(THREE,t.unit.cone,maneMat,4*s,8*s,4*s,side*4*s,0,2*s,{rx:-2.15,rz:side*.38}));
      head.add(part(THREE,t.unit.cone,t.solid(0xffebcd),1.3*s,3*s,1.5*s,side*2*s,-2*s,11*s,{rx:Math.PI}));
    }
    if (cfg.roundEars) {
      head.add(part(THREE, t.unit.sphere, furMat, 3.8 * s, 3.8 * s, 2.2 * s, side * 4.6 * s, 6 * s, 2 * s));
    } else {
      head.add(part(THREE, t.unit.cone, maneMat, 3.2 * s, 6.2 * s, 2.4 * s, side * 3.6 * s, 7.2 * s, 1.2 * s, { rz: -side * 0.22 }));
    }
  }
  if (cfg.antlers) {
    const antMat = t.solid(0xcba36f);
    for (const side of [-1, 1]) {
      head.add(part(THREE, t.unit.cyl, antMat, 1.4 * s, 12 * s, 1.4 * s, side * 4.5 * s, 10 * s, 1 * s, { rz: -side * 0.45 }));
      head.add(part(THREE, t.unit.cone, antMat, 1.2 * s, 6 * s, 1.2 * s, side * 7.5 * s, 14 * s, 2 * s, { rz: -side * 0.1 }));
    }
  }

  // 3-segment articulated wagging tail
  const tail = [];
  let prev = spine;
  const segCount = cfg.longTail ? 4 : 3;
  for (let i = 0; i < segCount; i += 1) {
    const seg = new THREE.Group();
    seg.position.set(0, i === 0 ? 3 * s : 0, i === 0 ? -13 * s : -5.5 * s);
    prev.add(seg);
    const w = (cfg.bushyTail ? 5.2 - i * 0.8 : 2.6 - i * 0.4) * s;
    seg.add(part(THREE, t.unit.muscle, i === segCount - 1 ? bellyMat : maneMat, w, w, 6.5 * s, 0, 0, -3 * s));
    tail.push(seg);
    prev = seg;
  }

  // 4 Articulated Legs (upper leg -> knee/shin)
  const legLen = cfg.lowSprawl ? 5.5 * s : 8.5 * s;
  const makeLeg = (x, z) => {
    const hip = new THREE.Group();
    hip.position.set(x, -2 * s, z);
    spine.add(hip);
    const lw = 3.8 * s * stout;
    hip.add(part(THREE, t.unit.muscle, furMat, lw, legLen, lw, 0, -legLen * 0.5, 0));
    const knee = new THREE.Group();
    knee.position.set(0, -legLen, 0);
    hip.add(knee);
    knee.add(part(THREE, t.unit.muscle, maneMat, lw * 0.85, legLen * 0.9, lw * 0.85, 0, -legLen * 0.45, 0));
    knee.add(part(THREE, t.unit.muscle, darkMat, lw * 1.05, 2.2 * s, lw * 1.25, 0, -legLen * 0.88, 0.8 * s));
    return { hip, knee };
  };
  const lx = 5.6 * s * stout;
  const legFL = makeLeg(lx, 9.5 * s);
  const legFR = makeLeg(-lx, 9.5 * s);
  const legBL = makeLeg(lx, -9.5 * s);
  const legBR = makeLeg(-lx, -9.5 * s);

  root.userData = {
    archetype: 'quad',
    baseH: cfg.h * scale,
    spineY,
    phase: Math.random() * Math.PI * 2,
    joints: { body, spine, neck, head, jaw, tail, legFL, legFR, legBL, legBR }
  };
  return root;
}

function buildSlimeRig(THREE, cfg, t, scale) {
  const root = new THREE.Group();
  const s = (cfg.h / 28) * scale;
  const body = new THREE.Group();
  root.add(body);

  const jelly = new THREE.Group();
  body.add(jelly);

  const outerMat = t.mat(cfg.skinTex, { tint: cfg.skinTint ?? 0xffffff, transparent: !cfg.frog, opacity: cfg.frog ? 1 : 0.88 });
  const coreMat = t.solid(cfg.coreColor ?? 0xd3fc7e, { emissive: cfg.coreColor ?? 0xd3fc7e, emissiveIntensity: 0.75 });
  const eyeMat = t.solid(cfg.eyeColor ?? 0x131313, cfg.frog ? { emissive: cfg.eyeColor, emissiveIntensity: 0.65 } : {});

  jelly.add(part(THREE, t.unit.sphere, outerMat, 26 * s, 21 * s, 24 * s, 0, 10.5 * s, 0));
  jelly.add(part(THREE, t.unit.cyl, outerMat, 28 * s, 4 * s, 26 * s, 0, 2 * s, 0));
  const core = part(THREE, t.unit.octa, coreMat, 11 * s, 10 * s, 11 * s, 0, 10 * s, 0, { shadow: false });
  jelly.add(core);

  if (cfg.frog) {
    // Bulging frog eye stalks + folded hind legs
    for (const side of [-1, 1]) {
      jelly.add(part(THREE, t.unit.sphere, outerMat, 6.5 * s, 6.5 * s, 6.5 * s, side * 6.5 * s, 20 * s, 5 * s));
      jelly.add(part(THREE, t.unit.box, eyeMat, 3.2 * s, 3.2 * s, 2 * s, side * 6.5 * s, 20.5 * s, 8.2 * s, { shadow: false }));
      jelly.add(part(THREE, t.unit.muscle, outerMat, 6 * s, 8 * s, 11 * s, side * 12 * s, 5 * s, -4 * s));
    }
  } else {
    for (const side of [-1, 1]) {
      jelly.add(part(THREE, t.unit.box, eyeMat, 3.4 * s, 3.8 * s, 1.6 * s, side * 5.2 * s, 12.5 * s, 11.4 * s, { shadow: false }));
      jelly.add(part(THREE, t.unit.muscle, t.solid(0xffffff), 1.4 * s, 1.4 * s, 1.8 * s, side * 4.6 * s, 13.4 * s, 11.6 * s, { shadow: false }));
    }
  }
  if (cfg.spikes) {
    for (let i = 0; i < 6; i += 1) {
      const a = (i / 6) * Math.PI * 2;
      jelly.add(part(THREE, t.unit.cone, coreMat, 4 * s, 9 * s, 4 * s, Math.cos(a) * 9 * s, 19 * s, Math.sin(a) * 9 * s, { rx: Math.sin(a) * 0.4, rz: -Math.cos(a) * 0.4 }));
    }
  }

  root.userData = {
    archetype: 'slime',
    baseH: cfg.h * scale,
    phase: Math.random() * Math.PI * 2,
    joints: { body, jelly, core }
  };
  return root;
}

function buildCrawlerRig(THREE, cfg, t, scale) {
  const root = new THREE.Group();
  const s = (cfg.h / 34) * scale;
  const body = new THREE.Group();
  root.add(body);

  const shellMat = t.mat(cfg.skinTex, cfg.skinTint ?? 0xffffff);
  const markMat = t.solid(cfg.markColor ?? 0xc42430, { emissive: cfg.markColor ?? 0xc42430, emissiveIntensity: 0.35 });
  const eyeMat = t.solid(cfg.eyeColor ?? 0xea323c, { emissive: cfg.eyeColor ?? 0xea323c, emissiveIntensity: 0.9 });

  const hull = new THREE.Group();
  hull.position.y = 11 * s;
  body.add(hull);

  if (cfg.crab) {
    hull.add(part(THREE, t.unit.sphere, shellMat, 26 * s, 13 * s, 19 * s, 0, 2 * s, 0));
    for (const side of [-1, 1]) {
      hull.add(part(THREE, t.unit.cyl, shellMat, 2 * s, 6 * s, 2 * s, side * 5 * s, 10 * s, 7 * s));
      hull.add(part(THREE, t.unit.sphere, eyeMat, 3 * s, 3 * s, 3 * s, side * 5 * s, 13 * s, 7.5 * s, { shadow: false }));
    }
  } else if (cfg.scarab) {
    hull.add(part(THREE, t.unit.sphere, shellMat, 20 * s, 14 * s, 26 * s, 0, 3 * s, 0));
    hull.add(part(THREE, t.unit.muscle, markMat, 14 * s, 2 * s, 18 * s, 0, 9.5 * s, -1 * s));
    hull.add(part(THREE, t.unit.cone, markMat, 4 * s, 14 * s, 4 * s, 0, 6 * s, 16 * s, { rx: 0.75 }));
  } else {
    // Spider / Scorpion segmented thorax + abdomen
    hull.add(part(THREE, t.unit.sphere, shellMat, 14 * s, 10 * s, 14 * s, 0, 1 * s, 5 * s));
    hull.add(part(THREE, t.unit.sphere, shellMat, 18 * s, 14 * s, 20 * s, 0, 4 * s, -9 * s));
    hull.add(part(THREE, t.unit.octa, markMat, 7 * s, 3 * s, 9 * s, 0, 10.5 * s, -9 * s, { shadow: false }));
    for (let i = -1; i <= 1; i += 1) {
      hull.add(part(THREE, t.unit.box, eyeMat, 2.2 * s, 2.2 * s, 1.5 * s, i * 3.2 * s, 2.5 * s, 12 * s, { shadow: false }));
    }
  }

  // Twin articulated claws / pincers
  const makeClaw = (side) => {
    const claw = new THREE.Group();
    claw.position.set(side * 8 * s, 0, 10 * s);
    hull.add(claw);
    const cScale = cfg.crab || cfg.scorpion ? 1.45 : 0.7;
    claw.add(part(THREE, t.unit.muscle, shellMat, 4 * s * cScale, 3.5 * s * cScale, 10 * s * cScale, side * 2 * s, 0, 5 * s * cScale));
    claw.add(part(THREE, t.unit.sphere, markMat, 6 * s * cScale, 4.5 * s * cScale, 8 * s * cScale, side * 2.5 * s, 0, 11 * s * cScale));
    return claw;
  };
  const clawL = makeClaw(1);
  const clawR = makeClaw(-1);

  // 6-8 Articulated jointed legs (alternating tripod gait!)
  const legCount = cfg.legs ?? 8;
  const pairs = Math.floor(legCount / 2);
  const legs = [];
  for (let p = 0; p < pairs; p += 1) {
    const zOff = lerp(8 * s, -9 * s, pairs > 1 ? p / (pairs - 1) : 0.5);
    for (const side of [-1, 1]) {
      const rootLeg = new THREE.Group();
      rootLeg.position.set(side * 7.5 * s, 0, zOff);
      hull.add(rootLeg);
      rootLeg.add(part(THREE, t.unit.muscle, shellMat, 11 * s, 2.4 * s, 2.4 * s, side * 5.5 * s, 3 * s, 0, { rz: side * 0.45 }));
      const tibia = new THREE.Group();
      tibia.position.set(side * 10.5 * s, 5.5 * s, 0);
      rootLeg.add(tibia);
      tibia.add(part(THREE, t.unit.muscle, shellMat, 2.2 * s, 16 * s, 2.2 * s, side * 2.5 * s, -7.5 * s, 0, { rz: -side * 0.25 }));
      legs.push({ rootLeg, tibia, side, pair: p, group: (p + (side > 0 ? 1 : 0)) % 2 });
    }
  }

  // Optional 5-segment arching scorpion stinger tail
  const stingerSegs = [];
  if (cfg.scorpion) {
    let prev = hull;
    for (let i = 0; i < 5; i += 1) {
      const seg = new THREE.Group();
      seg.position.set(0, i === 0 ? 5 * s : 5.5 * s, i === 0 ? -16 * s : 0);
      prev.add(seg);
      const w = (5.5 - i * 0.7) * s;
      seg.add(part(THREE, t.unit.muscle, shellMat, w, 6 * s, w, 0, 3 * s, 0));
      if (i === 4) {
        const stMat = t.solid(cfg.stingerColor ?? 0xea323c, { emissive: 0xff5000, emissiveIntensity: 0.7 });
        seg.add(part(THREE, t.unit.cone, stMat, 3.2 * s, 8 * s, 3.2 * s, 0, 7 * s, 3 * s, { rx: 1.0 }));
      }
      stingerSegs.push(seg);
      prev = seg;
    }
  }

  root.userData = {
    archetype: 'crawler',
    baseH: cfg.h * scale,
    hullY: 11 * s,
    phase: Math.random() * Math.PI * 2,
    joints: { body, hull, clawL, clawR, legs, stingerSegs }
  };
  return root;
}

function buildSerpentRig(THREE, cfg, t, scale) {
  const root = new THREE.Group();
  const s = (cfg.h / 36) * scale;
  const body = new THREE.Group();
  root.add(body);

  const scaleMat = t.mat(cfg.skinTex, cfg.skinTint ?? 0xffffff);
  const bellyMat = t.solid(cfg.bellyColor ?? 0xd3fc7e);
  const eyeMat = t.solid(cfg.eyeColor ?? 0xffeb57, { emissive: cfg.eyeColor ?? 0xffeb57, emissiveIntensity: 0.9 });

  const segs = [];
  const count = 6;
  let prev = body;
  for (let i = 0; i < count; i += 1) {
    const seg = new THREE.Group();
    if (i === 0) seg.position.set(0, (cfg.worm ? 23 : 22) * s, 8 * s);
    else if (i === 1) seg.position.set(0, -10 * s, -5 * s);
    else seg.position.set(0, i === 2 ? -7 * s : 0, -9 * s);
    prev.add(seg);
    const radius = (cfg.worm ? 12 - i * 1.1 : 8.5 - i * 0.9) * s;
    seg.add(part(THREE, t.unit.sphere, scaleMat, radius * 1.2, radius, radius * 1.4, 0, 0, 0));
    seg.add(part(THREE, t.unit.muscle, bellyMat, radius * 0.7, radius * 0.5, radius * 1.2, 0, -radius * 0.35, 0));
    segs.push(seg);
    prev = seg;
  }

  // Head & hinged fanged jaw on segs[0]
  const head = segs[0];
  if (cfg.hooded) {
    head.add(part(THREE, t.unit.muscle, scaleMat, 18 * s, 14 * s, 3 * s, 0, -2 * s, -2 * s));
    head.add(part(THREE, t.unit.muscle, bellyMat, 12 * s, 11 * s, 3.2 * s, 0, -2 * s, -1.6 * s));
  }
  const jaw = new THREE.Group();
  jaw.position.set(0, -3 * s, 4 * s);
  head.add(jaw);
  jaw.add(part(THREE, t.unit.muscle, bellyMat, 7 * s, 2.5 * s, 9 * s, 0, -1 * s, 3.5 * s));
  if (cfg.worm) {
    const maw = t.solid(0x391f21);
    head.add(part(THREE, t.unit.cyl, maw, 12 * s, 4 * s, 12 * s, 0, 0, 7 * s, { rx: Math.PI * 0.5 }));
    for (let k = 0; k < 6; k += 1) {
      const a = (k / 6) * Math.PI * 2;
      head.add(part(THREE, t.unit.cone, t.solid(0xf9e6cf), 2 * s, 4.5 * s, 2 * s, Math.cos(a) * 5 * s, Math.sin(a) * 5 * s, 9 * s, { rx: Math.PI * 0.5 }));
    }
  } else {
    for (const side of [-1, 1]) {
      head.add(part(THREE, t.unit.box, eyeMat, 2.4 * s, 2 * s, 1.2 * s, side * 3.8 * s, 2.2 * s, 6.2 * s, { shadow: false }));
      head.add(part(THREE, t.unit.cone, t.solid(0xffffff), 1.3 * s, 4 * s, 1.3 * s, side * 2.2 * s, -2.5 * s, 8.2 * s, { rx: Math.PI }));
    }
  }

  root.userData = {
    archetype: 'serpent',
    baseH: cfg.h * scale,
    phase: Math.random() * Math.PI * 2,
    joints: { body, segs, head, jaw }
  };
  return root;
}

function buildFlierRig(THREE, cfg, t, scale) {
  const root = new THREE.Group();
  const s = (cfg.h / 46) * scale;
  const body = new THREE.Group();
  const hoverY = (cfg.hoverY ?? 14) * s;
  body.position.y = hoverY;
  root.add(body);

  const skinMat = t.mat(cfg.skinTex, cfg.skinTint ?? 0xffffff);
  const wingMat = t.mat(cfg.wingTex ?? cfg.skinTex, { tint: cfg.wingTint ?? 0xffffff, doubleSide: true });
  const bellyMat = t.solid(cfg.bellyColor ?? 0xedab50);
  const eyeMat = t.solid(cfg.eyeColor ?? 0xffeb57, { emissive: cfg.eyeColor ?? 0xffeb57, emissiveIntensity: 0.95 });

  const torso = new THREE.Group();
  torso.position.y = 14 * s;
  body.add(torso);
  torso.add(part(THREE, t.unit.muscle, skinMat, 14 * s, 12 * s, 24 * s, 0, 0, 0));
  torso.add(part(THREE, t.unit.muscle, bellyMat, 10 * s, 5 * s, 20 * s, 0, -4.5 * s, 1 * s));

  // Neck + Head + Hinged Jaw / Beak
  const neck = new THREE.Group();
  neck.position.set(0, 4 * s, 11 * s);
  torso.add(neck);
  if (cfg.draconic) {
    neck.add(part(THREE, t.unit.muscle, skinMat, 7 * s, 11 * s, 9 * s, 0, 5 * s, 3 * s, { rx: 0.35 }));
  }
  const head = new THREE.Group();
  head.position.set(0, cfg.draconic ? 11 * s : 4 * s, cfg.draconic ? 7 * s : 4 * s);
  neck.add(head);
  head.add(part(THREE, t.unit.muscle, skinMat, 10 * s, 8.5 * s, 12 * s, 0, 0, 3 * s));

  const jaw = new THREE.Group();
  jaw.position.set(0, -2.5 * s, 4 * s);
  head.add(jaw);
  if(cfg.draconic) {
    head.add(part(THREE,t.unit.muscle,skinMat,7*s,5*s,9*s,0,0,9*s));
    for (const z of [-7,0,7]) torso.add(part(THREE,t.unit.cone,bellyMat,4*s,9*s,5*s,0,8*s,z*s,{rx:-.55}));
  }
  if(cfg.griffin) for (const side of [-1,1]) head.add(part(THREE,t.unit.cone,bellyMat,3*s,9*s,4*s,side*3*s,5*s,0,{rx:-.72,rz:-side*.3}));
  if (cfg.bird || cfg.griffin) {
    head.add(part(THREE, t.unit.cone, t.solid(0xffc825), 4.5 * s, 8 * s, 4.5 * s, 0, 0, 10.5 * s, { rx: Math.PI * 0.5 }));
    jaw.add(part(THREE, t.unit.cone, t.solid(0xedab50), 3 * s, 5 * s, 3 * s, 0, -1 * s, 5 * s, { rx: Math.PI * 0.5 }));
  } else {
    jaw.add(part(THREE, t.unit.muscle, bellyMat, 7 * s, 2.6 * s, 9 * s, 0, -1 * s, 4 * s));
  }
  for (const side of [-1, 1]) {
    head.add(part(THREE, t.unit.box, eyeMat, 2.2 * s, 1.8 * s, 1.2 * s, side * 3.8 * s, 1.8 * s, 8.5 * s, { shadow: false }));
    if (cfg.horns) {
      head.add(part(THREE, t.unit.cone, t.solid(0xf9e6cf), 2.4 * s, 10 * s, 2.4 * s, side * 4 * s, 6.5 * s, -1 * s, { rx: -0.65, rz: -side * 0.35 }));
    }
  }

  // 2-Joint Articulated Flapping Wings (wingInner -> wingOuter)
  const halfSpan = ((cfg.wingspan ?? 60) * 0.5) * scale;
  const innerLen = halfSpan * 0.52;
  const outerLen = halfSpan * 0.48;
  const makeWing = (side) => {
    const inner = new THREE.Group();
    inner.position.set(side * 6.5 * s, 4 * s, 2 * s);
    torso.add(inner);
    inner.add(part(THREE, t.unit.muscle, skinMat, innerLen, 2.4 * s, 3.2 * s, side * innerLen * 0.5, 0, 3 * s));
    inner.add(part(THREE, t.unit.wing, wingMat, side * innerLen, 1.1 * s, 16 * s, side * innerLen * 0.5, -0.5 * s, -4 * s));
    const outer = new THREE.Group();
    outer.position.set(side * innerLen, 0, 0);
    inner.add(outer);
    outer.add(part(THREE, t.unit.muscle, skinMat, outerLen, 1.8 * s, 2.4 * s, side * outerLen * 0.5, 0, 2 * s));
    outer.add(part(THREE, t.unit.wing, wingMat, side * outerLen, 0.9 * s, 14 * s, side * outerLen * 0.5, -0.4 * s, -4 * s));
    if(cfg.griffin || cfg.draconic) {
      for(let k=0;k<4;k++){
        const feather=cfg.griffin?bellyMat:skinMat;
        outer.add(part(THREE,t.unit.cone,feather,(cfg.griffin?4:1.4)*s,(14-k)*s,1.3*s,side*outerLen*(.16+.22*k),0,-6*s,{rx:-1.54,rz:-side*(.19+k*.13)}));
      }
    }
    return [inner, outer];
  };
  const [wingL1, wingL2] = makeWing(1);
  const [wingR1, wingR2] = makeWing(-1);

  // 3-Segment Articulated Tail
  const tail = [];
  let prev = torso;
  for (let i = 0; i < 3; i += 1) {
    const seg = new THREE.Group();
    seg.position.set(0, i === 0 ? -1 * s : 0, i === 0 ? -12 * s : -8 * s);
    prev.add(seg);
    const w = (6.5 - i * 1.6) * s;
    seg.add(part(THREE, t.unit.muscle, skinMat, w, w, 9 * s, 0, 0, -4.5 * s));
    tail.push(seg);
    prev = seg;
  }

  // Talons / Legs underneath
  const legL = new THREE.Group();
  const legR = new THREE.Group();
  legL.position.set(5 * s, -6 * s, 3 * s);
  legR.position.set(-5 * s, -6 * s, 3 * s);
  torso.add(legL, legR);
  legL.add(part(THREE, t.unit.muscle, skinMat, 3.6 * s, 10 * s, 4 * s, 0, -5 * s, 0));
  legR.add(part(THREE, t.unit.muscle, skinMat, 3.6 * s, 10 * s, 4 * s, 0, -5 * s, 0));

  root.userData = {
    archetype: 'flier',
    baseH: cfg.h * scale,
    hoverY,
    phase: Math.random() * Math.PI * 2,
    joints: { body, torso, neck, head, jaw, wingL1, wingL2, wingR1, wingR2, tail, legL, legR }
  };
  return root;
}

function buildSpiritRig(THREE, cfg, t, scale) {
  const root = new THREE.Group();
  const s = (cfg.h / 46) * scale;
  const body = new THREE.Group();
  const hoverY = (cfg.hoverY ?? 12) * s;
  body.position.y = hoverY;
  root.add(body);

  const skinMat = t.mat(cfg.skinTex, { tint: cfg.skinTint ?? 0xffffff, transparent: !cfg.beholder, opacity: cfg.beholder ? 1 : 0.92 });
  const coreMat = t.solid(cfg.coreColor ?? 0x94fdff, { emissive: cfg.coreColor ?? 0x94fdff, emissiveIntensity: 0.95 });
  const eyeMat = t.solid(cfg.eyeColor ?? 0xffffff, { emissive: cfg.eyeColor ?? 0xffffff, emissiveIntensity: 0.95 });

  const core = new THREE.Group();
  core.position.y = 18 * s;
  body.add(core);

  const orbiters = [];
  let tailWisp = null;
  let armL = null, armR = null;

  if (cfg.beholder) {
    // Void Beholder: giant glowing central eye + 6 independently writhing eyestalks!
    core.add(part(THREE, t.unit.sphere, skinMat, 22 * s, 22 * s, 22 * s, 0, 0, 0));
    core.add(part(THREE, t.unit.sphere, coreMat, 11 * s, 11 * s, 4 * s, 0, 1 * s, 9.8 * s, { shadow: false }));
    core.add(part(THREE, t.unit.box, t.solid(0x0e071b), 3.2 * s, 7.5 * s, 2 * s, 0, 1 * s, 11.4 * s, { shadow: false }));
    const count = cfg.orbitCount ?? 6;
    for (let i = 0; i < count; i += 1) {
      const a = (i / count) * Math.PI * 2;
      const stalk = new THREE.Group();
      stalk.position.set(Math.cos(a) * 9 * s, Math.sin(a) * 9 * s, 0);
      stalk.rotation.z = a - Math.PI * 0.5;
      core.add(stalk);
      stalk.add(part(THREE, t.unit.cyl, skinMat, 2.4 * s, 11 * s, 2.4 * s, 0, 5.5 * s, 0));
      stalk.add(part(THREE, t.unit.sphere, eyeMat, 4.2 * s, 4.2 * s, 4.2 * s, 0, 11.5 * s, 0, { shadow: false }));
      orbiters.push({ node: stalk, baseAngle: a, isStalk: true });
    }
  } else {
    // Hooded / Crystal / Elemental hovering spirit
    core.add(part(THREE, t.unit.octa, skinMat, 18 * s, 22 * s, 16 * s, 0, 2 * s, 0));
    core.add(part(THREE, t.unit.sphere, coreMat, 9 * s, 10 * s, 9 * s, 0, 4 * s, 2 * s, { shadow: false }));
    if (cfg.hooded) {
      core.add(part(THREE, t.unit.cone, skinMat, 16 * s, 14 * s, 16 * s, 0, 14 * s, -1 * s));
    }
    for (const side of [-1, 1]) {
      core.add(part(THREE, t.unit.box, eyeMat, 3 * s, 2.5 * s, 1.5 * s, side * 3.5 * s, 7 * s, 8.2 * s, { shadow: false }));
    }
    tailWisp = new THREE.Group();
    tailWisp.position.set(0, -9 * s, 0);
    core.add(tailWisp);
    tailWisp.add(part(THREE, t.unit.cone, skinMat, 12 * s, 14 * s, 10 * s, 0, -7 * s, -2 * s, { rx: Math.PI + 0.25 }));

    armL = new THREE.Group();
    armR = new THREE.Group();
    armL.position.set(11 * s, 4 * s, 2 * s);
    armR.position.set(-11 * s, 4 * s, 2 * s);
    core.add(armL, armR);
    armL.add(part(THREE, t.unit.octa, skinMat, 5.5 * s, 9 * s, 5.5 * s, 0, -2 * s, 4 * s));
    armR.add(part(THREE, t.unit.octa, skinMat, 5.5 * s, 9 * s, 5.5 * s, 0, -2 * s, 4 * s));

    const count = cfg.orbitCount ?? 0;
    const oMat = t.solid(cfg.orbitColor ?? cfg.coreColor ?? 0x00cdf9, { emissive: cfg.orbitColor ?? 0x00cdf9, emissiveIntensity: 0.85 });
    for (let i = 0; i < count; i += 1) {
      const a = (i / count) * Math.PI * 2;
      const orb = part(THREE, t.unit.octa, oMat, 5 * s, 8 * s, 5 * s, Math.cos(a) * 16 * s, 0, Math.sin(a) * 16 * s, { shadow: false });
      core.add(orb);
      orbiters.push({ node: orb, baseAngle: a, radius: 16 * s, isStalk: false });
    }
  }

  root.userData = {
    archetype: 'spirit',
    baseH: cfg.h * scale,
    hoverY,
    phase: Math.random() * Math.PI * 2,
    joints: { body, core, tailWisp, armL, armR, orbiters }
  };
  return root;
}

function buildHydraRig(THREE, cfg, t, scale) {
  const root = new THREE.Group();
  const s = (cfg.h / 100) * scale;
  const body = new THREE.Group();
  root.add(body);

  const scaleMat = t.mat(cfg.skinTex, cfg.skinTint ?? 0x33984b);
  const bellyMat = t.solid(cfg.bellyColor ?? 0xd3fc7e);
  const ridgeMat = t.solid(cfg.ridgeColor ?? 0x134c4c);
  const eyeMat = t.solid(cfg.eyeColor ?? 0xffeb57, { emissive: cfg.eyeColor ?? 0xffeb57, emissiveIntensity: 0.95 });

  const hull = new THREE.Group();
  hull.position.y = 26 * s;
  body.add(hull);
  hull.add(part(THREE, t.unit.sphere, scaleMat, 42 * s, 28 * s, 54 * s, 0, 2 * s, 0));
  hull.add(part(THREE, t.unit.muscle, bellyMat, 28 * s, 10 * s, 44 * s, 0, -9 * s, 2 * s));

  // 4 Heavy Clawed Legs
  const legs = [];
  for (const [x, z, idx] of [[18, 16, 0], [-18, 16, 1], [18, -16, 2], [-18, -16, 3]]) {
    const leg = new THREE.Group();
    leg.position.set(x * s, -8 * s, z * s);
    hull.add(leg);
    leg.add(part(THREE, t.unit.muscle, scaleMat, 11 * s, 18 * s, 12 * s, 0, -9 * s, 0));
    leg.add(part(THREE, t.unit.muscle, ridgeMat, 12 * s, 4 * s, 15 * s, 0, -17 * s, 2 * s));
    legs.push({ leg, idx });
  }

  // 3-Segment Undulating Tail
  const tail = [];
  let prev = hull;
  for (let i = 0; i < 3; i += 1) {
    const seg = new THREE.Group();
    seg.position.set(0, i === 0 ? -2 * s : 0, i === 0 ? -26 * s : -14 * s);
    prev.add(seg);
    const w = (16 - i * 4) * s;
    seg.add(part(THREE, t.unit.muscle, scaleMat, w, w, 16 * s, 0, 0, -8 * s));
    seg.add(part(THREE, t.unit.cone, ridgeMat, 4 * s, 9 * s, 4 * s, 0, w * 0.6, -8 * s));
    tail.push(seg);
    prev = seg;
  }

  // 3 INDEPENDENTLY ARTICULATED MULTI-SEGMENT SNAKE NECKS & SNAPPING JAWS!
  const necks = [];
  const offsets = [
    { x: 14 * s, y: 10 * s, z: 20 * s, yaw: 0.34, phaseOffset: 0.0, len: 0.92 },
    { x: 0,      y: 13 * s, z: 22 * s, yaw: 0.0,  phaseOffset: 2.1, len: 1.08 },
    { x: -14 * s, y: 10 * s, z: 20 * s, yaw: -0.34, phaseOffset: 4.2, len: 0.92 }
  ];
  for (const o of offsets) {
    const base = new THREE.Group();
    base.position.set(o.x, o.y, o.z);
    base.rotation.y = o.yaw;
    hull.add(base);
    base.add(part(THREE, t.unit.cyl, scaleMat, 11 * s, 24 * s * o.len, 11 * s, 0, 12 * s * o.len, 2 * s, { rx: 0.2 }));
    base.add(part(THREE, t.unit.cone, ridgeMat, 3.5 * s, 8 * s, 3.5 * s, 0, 14 * s * o.len, -4 * s, { rx: -0.5 }));

    const mid = new THREE.Group();
    mid.position.set(0, 23 * s * o.len, 5 * s);
    base.add(mid);
    mid.add(part(THREE, t.unit.cyl, scaleMat, 9.5 * s, 22 * s * o.len, 9.5 * s, 0, 11 * s * o.len, 3 * s, { rx: 0.28 }));
    mid.add(part(THREE, t.unit.muscle, bellyMat, 6 * s, 18 * s * o.len, 3 * s, 0, 11 * s * o.len, 7.5 * s, { rx: 0.28 }));

    const head = new THREE.Group();
    head.position.set(0, 22 * s * o.len, 6 * s);
    mid.add(head);
    head.add(part(THREE, t.unit.muscle, scaleMat, 13 * s, 9 * s, 18 * s, 0, 2 * s, 7 * s));
    for (const side of [-1, 1]) {
      head.add(part(THREE, t.unit.box, eyeMat, 2.8 * s, 2.2 * s, 1.5 * s, side * 5.2 * s, 4 * s, 10 * s, { shadow: false }));
      head.add(part(THREE, t.unit.cone, t.solid(0xcba36f), 2.5 * s, 9 * s, 2.5 * s, side * 4.5 * s, 7.5 * s, -1 * s, { rx: -0.65, rz: -side * 0.3 }));
      head.add(part(THREE, t.unit.cone, t.solid(0xffffff), 1.6 * s, 4.5 * s, 1.6 * s, side * 3.8 * s, -2.5 * s, 14 * s, { rx: Math.PI }));
    }
    const jaw = new THREE.Group();
    jaw.position.set(0, -2.2 * s, 4 * s);
    head.add(jaw);
    jaw.add(part(THREE, t.unit.muscle, bellyMat, 10 * s, 3.2 * s, 14 * s, 0, -1.5 * s, 6.5 * s));
    jaw.add(part(THREE, t.unit.muscle, t.solid(0x891e2b), 7 * s, 1.4 * s, 11 * s, 0, 0.2 * s, 6 * s, { shadow: false }));

    necks.push({ base, mid, head, jaw, baseYaw: o.yaw, phaseOffset: o.phaseOffset });
  }

  root.userData = {
    archetype: 'hydra',
    baseH: cfg.h * scale,
    hullY: 26 * s,
    phase: Math.random() * Math.PI * 2,
    joints: { body, hull, legs, tail, necks }
  };
  return root;
}

// ============================================================================
// PUBLIC API 1: MONSTERS & BOSSES
// ============================================================================

export function buildMonster3DRig(THREE, kind, isElite = false, isBoss = false, tex = null) {
  const t = ensureTex(THREE, tex);
  sculpt(THREE,t.unit);
  const cfg = resolveConfig(kind, isBoss);
  const bossFlag = Boolean(isBoss || cfg.boss);
  const eliteScale = isElite && !bossFlag ? 1.22 : 1.0;

  let rig;
  if (cfg.arch === 'colossus') rig = buildColossusRig(THREE, cfg, t, eliteScale);
  else if (cfg.arch === 'quad') rig = buildQuadRig(THREE, cfg, t, eliteScale);
  else if (cfg.arch === 'slime') rig = buildSlimeRig(THREE, cfg, t, eliteScale);
  else if (cfg.arch === 'crawler') rig = buildCrawlerRig(THREE, cfg, t, eliteScale);
  else if (cfg.arch === 'serpent') rig = buildSerpentRig(THREE, cfg, t, eliteScale);
  else if (cfg.arch === 'flier') rig = buildFlierRig(THREE, cfg, t, eliteScale);
  else if (cfg.arch === 'spirit') rig = buildSpiritRig(THREE, cfg, t, eliteScale);
  else if (cfg.arch === 'hydra') rig = buildHydraRig(THREE, cfg, t, eliteScale);
  else rig = buildBipedRig(THREE, cfg, t, eliteScale);

  // Subtle golden floating crown diamond on Elite monsters so they stand out in 3D!
  if (isElite && !bossFlag) {
    const crest = part(
      THREE, t.unit.octa,
      t.solid(0xffeb57, { emissive: 0xffc825, emissiveIntensity: 0.95 }),
      6, 9, 6, 0, (rig.userData.baseH ?? 48) + 10, 0, { shadow: false }
    );
    rig.add(crest);
    rig.userData.eliteCrest = crest;
  }

  rig.userData.kind = kind;
  rig.userData.isElite = Boolean(isElite);
  rig.userData.isBoss = bossFlag;
  return rig;
}

export function animateMonster3D(rig, state = {}, dt = 0.016) {
  if (!rig?.userData?.joints) return;
  const safeDt = clamp(Number.isFinite(dt) ? dt : 0.016, 0.001, 0.06);
  const ud = rig.userData;
  const j = ud.joints;

  // Smooth 3D facing toward actual movement/target direction
  turnToward(rig, state.facingX, state.facingZ, safeDt, ud.isBoss ? 7.5 : 11.5);

  const moving = Boolean(state.moving);
  const speedRatio = clamp(state.speedRatio ?? (moving ? 1 : 0), 0, 2);
  const enrageBoost = state.enraged ? 1.32 : 1.0;
  const time = Number.isFinite(state.time) ? state.time : (ud.phase += safeDt);
  const strideFreq = (moving ? (5.5 + speedRatio * 3.8) : 2.1) * enrageBoost;
  ud.phase = (ud.phase ?? 0) + safeDt * strideFreq;
  const ph = ud.phase;

  const tele = state.telegraphing ? clamp(state.telegraphT ?? 0.5, 0, 1) : 0;
  const atk = state.attacking ? clamp(state.attackT ?? 0.5, 0, 1) : 0;
  const atkSwing = atk > 0 ? Math.sin(atk * Math.PI) : 0;

  if (ud.eliteCrest) {
    ud.eliteCrest.rotation.y += safeDt * 2.6;
    ud.eliteCrest.position.y = (ud.baseH ?? 48) + 10 + Math.sin(time * 4) * 2.2;
  }

  if (applyCombatModifiers(j.body, state, safeDt, ud.baseH ?? 48)) return;

  // Reset per-frame body baseline before archetype motion
  j.body.rotation.set(0, 0, 0);
  j.body.position.set(0, ud.hoverY ?? 0, 0);

  // ---------- 1. BIPED ----------
  if (ud.archetype === 'biped') {
    const stride = moving ? Math.sin(ph) * clamp(0.45 + speedRatio * 0.4, 0, 1.1) : 0;
    const strideCos = moving ? Math.cos(ph) : 0;
    const breath = Math.sin(time * 2.8 * enrageBoost);

    if (ud.floating) {
      j.hips.position.y = ud.hipY + Math.sin(time * 3.1) * 3.2;
      if (j.skirt) j.skirt.rotation.x = 0.12 + (moving ? 0.22 : 0) + Math.sin(time * 4.2) * 0.08;
    } else {
      j.hips.position.y = ud.hipY + (moving ? Math.abs(strideCos) * 2.2 : breath * 0.6);
      j.hips.rotation.y = stride * 0.16;
      if (j.legL && j.legR) {
        j.legL.leg.rotation.x = stride * 0.65;
        j.legL.shin.rotation.x = Math.max(0, -stride) * 0.8;
        j.legR.leg.rotation.x = -stride * 0.65;
        j.legR.shin.rotation.x = Math.max(0, stride) * 0.8;
      }
    }

    j.torso.rotation.x = (ud.hunched ? 0.24 : 0.06) + (moving ? 0.12 : 0) + breath * 0.03;
    j.torso.rotation.y = -stride * 0.18;
    j.head.rotation.x = -j.torso.rotation.x * 0.5 + breath * 0.04;
    j.head.rotation.y = Math.sin(time * 1.4) * 0.08;

    // Counter-swinging arms
    j.armL.arm.rotation.x = -stride * 0.65 - (ud.hunched ? 0.65 : 0.12);
    j.armL.forearm.rotation.x = -0.35 - Math.max(0, stride) * 0.35;
    j.armR.arm.rotation.x = stride * 0.65 - (ud.hunched ? 0.65 : 0.25);
    j.armR.forearm.rotation.x = -0.45 - Math.max(0, -stride) * 0.35;
    j.armR.arm.rotation.z = 0;

    // Dramatic 3D Telegraph Windup -> Explosive Slash/Slam!
    if (tele > 0) {
      j.torso.rotation.x -= tele * 0.36;
      j.torso.rotation.y -= tele * 0.55;
      j.armR.arm.rotation.x = -2.25 * tele;
      j.armR.arm.rotation.z = -0.35 * tele;
      j.armL.arm.rotation.x = -0.95 * tele;
      j.body.position.z = -tele * 3.5;
    } else if (atk > 0) {
      j.torso.rotation.x += atkSwing * 0.45;
      j.torso.rotation.y += (atk * 1.3 - 0.55) * 0.9;
      j.armR.arm.rotation.x = lerp(-2.3, 1.15, clamp(atk * 1.4, 0, 1));
      j.armR.forearm.rotation.x = -0.15;
      j.armL.arm.rotation.x = -0.4 + atkSwing * 0.7;
      j.body.position.z = atkSwing * 7.5;
    }

    if (j.cape) {
      j.cape.rotation.x = 0.12 + (moving ? 0.36 * clamp(speedRatio, 0, 1.3) : 0) + Math.sin(time * 4.5) * 0.08 + atkSwing * 0.25;
    }
    if (j.tail) {
      j.tail.rotation.y = Math.sin(time * 5) * 0.4;
    }
    if (j.wingL1 && j.wingR1) {
      const flap = Math.sin(time * 5.2) * 0.45 + tele * 0.55 - atkSwing * 0.75;
      j.wingL1.rotation.y = -0.35 - flap * 0.6;
      j.wingR1.rotation.y = 0.35 + flap * 0.6;
      j.wingL2.rotation.y = -0.3 - Math.sin(time * 5.2 - 0.6) * 0.4;
      j.wingR2.rotation.y = 0.3 + Math.sin(time * 5.2 - 0.6) * 0.4;
    }
  }

  // ---------- 2. COLOSSUS (TITAN / GOLEMS / TREANT / FROST GIANT) ----------
  else if (ud.archetype === 'colossus') {
    const stride = moving ? Math.sin(ph * 0.75) : 0;
    const stepLift = moving ? Math.abs(Math.cos(ph * 0.75)) : 0;
    const breath = Math.sin(time * 2.0 * enrageBoost);

    j.pelvis.position.y = ud.hipY + (moving ? stepLift * 3.0 : breath * 0.9);
    j.pelvis.rotation.z = stride * 0.09; // heavy stomping weight transfer!
    j.legL.leg.rotation.x = stride * 0.5;
    j.legL.shin.rotation.x = Math.max(0, -stride) * 0.6;
    j.legR.leg.rotation.x = -stride * 0.5;
    j.legR.shin.rotation.x = Math.max(0, stride) * 0.6;

    j.torso.rotation.x = 0.06 + breath * 0.03;
    j.torso.rotation.y = -stride * 0.14;
    j.armL.arm.rotation.x = -stride * 0.55 - 0.15;
    j.armL.forearm.rotation.x = -0.35;
    j.armR.arm.rotation.x = stride * 0.55 - 0.15;
    j.armR.forearm.rotation.x = -0.35;

    if (j.core) {
      const pulse = 1 + Math.sin(time * (state.enraged ? 8 : 3.5)) * (state.enraged ? 0.18 : 0.08);
      j.core.scale.setScalar(pulse * (ud.baseH / 60) * 9);
    }

    if (tele > 0) {
      j.torso.rotation.x = -0.32 * tele;
      j.armL.arm.rotation.x = -2.4 * tele;
      j.armR.arm.rotation.x = -2.4 * tele;
      j.pelvis.position.y = ud.hipY + tele * 4;
    } else if (atk > 0) {
      const slam = clamp(atk * 1.6, 0, 1);
      j.torso.rotation.x = lerp(-0.3, 0.58, slam);
      j.armL.arm.rotation.x = lerp(-2.4, 0.95, slam);
      j.armR.arm.rotation.x = lerp(-2.4, 0.95, slam);
      j.pelvis.position.y = ud.hipY - atkSwing * 6;
      j.body.position.z = atkSwing * 9;
    }
  }

  // ---------- 3. QUADRUPED (WOLVES / BOAR / BEAR / MAMMOTH / HOUNDS) ----------
  else if (ud.archetype === 'quad') {
    const trot = moving ? Math.sin(ph * 1.15) : 0;
    const opp = moving ? Math.sin(ph * 1.15 + Math.PI) : 0;
    const bound = moving ? Math.cos(ph * 2.3) : 0;
    const breath = Math.sin(time * 3.0);

    j.spine.position.y = ud.spineY + (moving ? bound * 2.0 : breath * 0.6);
    j.spine.rotation.x = (moving ? Math.sin(ph * 1.15) * 0.1 : 0);

    // Diagonal trot/gallop: FL+BR paired, FR+BL paired
    const amp = clamp(0.55 + speedRatio * 0.35, 0.4, 0.95);
    j.legFL.hip.rotation.x = trot * amp;
    j.legFL.knee.rotation.x = Math.max(0, -trot) * 0.75;
    j.legBR.hip.rotation.x = trot * amp * 0.92;
    j.legBR.knee.rotation.x = Math.max(0, trot) * 0.65;

    j.legFR.hip.rotation.x = opp * amp;
    j.legFR.knee.rotation.x = Math.max(0, -opp) * 0.75;
    j.legBL.hip.rotation.x = opp * amp * 0.92;
    j.legBL.knee.rotation.x = Math.max(0, opp) * 0.65;

    j.neck.rotation.x = -0.05 + breath * 0.04 - (moving ? bound * 0.06 : 0);
    j.jaw.rotation.x = 0.08 + Math.max(0, breath) * 0.12;

    // 3-segment wagging tail
    for (let i = 0; i < j.tail.length; i += 1) {
      j.tail[i].rotation.y = Math.sin(time * (moving ? 9 : 4.2) - i * 0.8) * (0.28 + i * 0.12);
      j.tail[i].rotation.x = 0.15 + Math.cos(time * 3 - i) * 0.08;
    }

    // Crouch-and-pounce telegraph -> biting lunge!
    if (tele > 0) {
      j.spine.position.y = ud.spineY - tele * 5.5;
      j.spine.rotation.x = -0.25 * tele;
      j.neck.rotation.x = 0.25 * tele;
      j.jaw.rotation.x = 0.65 * tele;
      j.body.position.z = -tele * 5;
    } else if (atk > 0) {
      j.spine.position.y = ud.spineY + atkSwing * 6;
      j.spine.rotation.x = 0.22 * atkSwing;
      j.jaw.rotation.x = 0.75 * (1 - atk * 0.7);
      j.legFL.hip.rotation.x = -0.9 * atkSwing;
      j.legFR.hip.rotation.x = -0.9 * atkSwing;
      j.body.position.z = atkSwing * 11;
    }
  }

  // ---------- 4. SLIME & FROG (VOLUME-PRESERVING 3D SQUASH & STRETCH) ----------
  else if (ud.archetype === 'slime') {
    const hopCycle = moving ? Math.sin(ph) : Math.sin(time * 3.0) * 0.35;
    const lift = moving ? Math.max(0, hopCycle) * 10 : 0;
    let sy = 1 + hopCycle * (moving ? 0.28 : 0.12);

    if (tele > 0) {
      sy = 1 - tele * 0.42;
      j.jelly.position.y = 0;
    } else if (atk > 0) {
      sy = 1 + atkSwing * 0.45 - (1 - atkSwing) * 0.22;
      j.jelly.position.y = atkSwing * 14;
      j.body.position.z = atkSwing * 9;
    } else {
      j.jelly.position.y = lift;
    }

    const inv = 1 / Math.sqrt(Math.max(0.45, sy));
    j.jelly.scale.set(inv, sy, inv);
    if (j.core) j.core.rotation.y += safeDt * 2.4;
  }

  // ---------- 5. CRAWLER (SPIDER / SCORPION / CRAB / SCARAB) ----------
  else if (ud.archetype === 'crawler') {
    const gait = moving ? Math.sin(ph * 1.7) : Math.sin(time * 2.2) * 0.15;
    const lift = moving ? Math.cos(ph * 1.7) : 0;

    j.hull.position.y = ud.hullY + Math.abs(gait) * (moving ? 1.8 : 0.4);
    j.hull.rotation.z = gait * (moving ? 0.08 : 0.02);

    for (const l of j.legs) {
      const sign = l.group === 0 ? 1 : -1;
      l.rootLeg.rotation.y = gait * sign * 0.42;
      l.rootLeg.rotation.z = l.side * (0.1 + Math.max(0, lift * sign) * 0.35);
      l.tibia.rotation.z = -l.side * Math.max(0, lift * sign) * 0.25;
    }

    const snap = Math.sin(time * 5) * 0.15 + tele * 0.4 - atkSwing * 0.65;
    j.clawL.rotation.y = 0.2 + snap;
    j.clawR.rotation.y = -0.2 - snap;

    // Arching scorpion tail strike!
    if (j.stingerSegs.length) {
      for (let i = 0; i < j.stingerSegs.length; i += 1) {
        const baseArc = 0.52 + Math.sin(time * 3.2 - i * 0.5) * 0.06;
        const strike = tele > 0 ? -0.18 * tele : atkSwing * 0.32;
        j.stingerSegs[i].rotation.x = baseArc + strike;
      }
    }
    if (atk > 0) j.body.position.z = atkSwing * 8;
  }

  // ---------- 6. SERPENT (SNAKE / COBRA / SANDWORM / LAVAWORM) ----------
  else if (ud.archetype === 'serpent') {
    const amp = moving ? 0.48 : 0.18;
    for (let i = 0; i < j.segs.length; i += 1) {
      j.segs[i].rotation.y = Math.sin(ph * 1.1 - i * 0.85) * amp;
    }
    j.head.rotation.x = Math.sin(time * 3) * 0.1 - tele * 0.45 + atkSwing * 0.55;
    j.jaw.rotation.x = 0.12 + tele * 0.55 + atkSwing * 0.65;
    if (tele > 0) j.body.position.z = -tele * 5;
    else if (atk > 0) j.body.position.z = atkSwing * 12;
  }

  // ---------- 7. FLIER (DRAGONS / GRIFFIN / BAT / OWL / PHOENIX / IMP / GARGOYLE) ----------
  else if (ud.archetype === 'flier') {
    const flapFreq = moving ? 1.35 : 0.95;
    const flap = Math.sin(ph * flapFreq);
    const outerLag = Math.sin(ph * flapFreq - 0.65);

    j.body.position.y = ud.hoverY - flap * 4.5 + tele * 6;
    j.torso.rotation.x = (moving ? 0.16 : 0.04) - tele * 0.32 + atkSwing * 0.38;

    const wAmp = 0.72 + (tele > 0 ? 0.25 : 0);
    j.wingL1.rotation.z = flap * wAmp + 0.18;
    j.wingR1.rotation.z = -flap * wAmp - 0.18;
    j.wingL2.rotation.z = outerLag * 0.55 - 0.12;
    j.wingR2.rotation.z = -outerLag * 0.55 + 0.12;

    if (j.jaw) j.jaw.rotation.x = 0.08 + tele * 0.55 + atkSwing * 0.68;
    for (let i = 0; i < j.tail.length; i += 1) {
      j.tail[i].rotation.y = Math.sin(ph * 0.9 - i * 0.9) * 0.25;
      j.tail[i].rotation.x = Math.cos(ph * 0.9 - i * 0.7) * 0.14;
    }
    if (atk > 0) j.body.position.z = atkSwing * 11;
  }

  // ---------- 8. SPIRIT (GHOST / WATER SPIRIT / ELEMENTALS / DJINN / VOID BEHOLDER) ----------
  else if (ud.archetype === 'spirit') {
    j.body.position.y = ud.hoverY + Math.sin(time * 3.2) * 4.5;
    j.core.rotation.x = (moving ? 0.2 : 0) - tele * 0.25 + atkSwing * 0.42;

    if (j.tailWisp) {
      j.tailWisp.rotation.x = 0.2 + (moving ? 0.35 : 0) + Math.sin(time * 5.5) * 0.18;
      j.tailWisp.rotation.y = Math.cos(time * 4.0) * 0.22;
    }
    if (j.armL && j.armR) {
      j.armL.rotation.x = -0.3 + Math.sin(time * 3.5) * 0.25 - tele * 1.1 + atkSwing * 1.2;
      j.armR.rotation.x = -0.3 + Math.cos(time * 3.5) * 0.25 - tele * 1.1 + atkSwing * 1.2;
    }
    for (const o of j.orbiters) {
      if (o.isStalk) {
        o.node.rotation.x = Math.sin(time * 4.2 + o.baseAngle * 2) * 0.42;
        o.node.rotation.y = Math.cos(time * 3.4 + o.baseAngle) * 0.35;
      } else {
        const a = o.baseAngle + time * (state.enraged ? 3.8 : 2.1);
        o.node.position.set(Math.cos(a) * o.radius, Math.sin(time * 4 + o.baseAngle) * 4, Math.sin(a) * o.radius);
        o.node.rotation.y = a * 2;
      }
    }
    if (atk > 0) j.body.position.z = atkSwing * 10;
  }

  // ---------- 9. HYDRA (3 INDEPENDENTLY WEAVING & SNAPPING 3D HEADS!) ----------
  else if (ud.archetype === 'hydra') {
    const step = moving ? Math.sin(ph * 0.85) : 0;
    j.hull.position.y = ud.hullY + Math.abs(step) * 2.5;
    j.hull.rotation.z = step * 0.06;

    for (const l of j.legs) {
      const sign = (l.idx === 0 || l.idx === 3) ? 1 : -1;
      l.leg.rotation.x = step * sign * 0.48;
    }
    for (let i = 0; i < j.tail.length; i += 1) {
      j.tail[i].rotation.y = Math.sin(time * 3.2 - i * 0.8) * 0.32;
    }
    // Each of the 3 necks weaves, coils, and lunges in its own organic phase!
    j.necks.forEach((n, idx) => {
      const p = time * (state.enraged ? 4.2 : 2.8) + n.phaseOffset;
      const weaveY = Math.sin(p) * 0.26;
      const weaveX = Math.cos(p * 0.85) * 0.14;
      const staggerAtk = atk > 0 ? Math.sin(clamp((atk - idx * 0.12) * 1.4, 0, 1) * Math.PI) : 0;

      n.base.rotation.y = n.baseYaw + weaveY;
      n.base.rotation.x = weaveX - tele * 0.52 + staggerAtk * 0.72;
      n.mid.rotation.x = -weaveX * 0.7 + tele * 0.35 + staggerAtk * 0.4;
      n.mid.rotation.y = Math.cos(p) * 0.2;
      n.head.rotation.x = -n.base.rotation.x * 0.35 + staggerAtk * 0.25;
      n.jaw.rotation.x = 0.14 + Math.max(0, Math.sin(p * 1.4)) * 0.22 + tele * 0.5 + staggerAtk * 0.75;
    });
    if (atk > 0) j.body.position.z = atkSwing * 10;
  }

  // Re-apply hurt flinch on top of final pose
  if (state.hurt) applyCombatModifiers(j.body, state, safeDt, ud.baseH ?? 48);
}

// ============================================================================
// PUBLIC API 2: 9 FARM ANIMALS & COMPANION PETS
// ============================================================================

export function buildAnimal3DRig(THREE, animalId, tex = null) {
  const t = ensureTex(THREE, tex);
  const id = String(animalId ?? 'chicken').toLowerCase();
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const eyeMat = t.solid(0x131313);
  const joints = { body, legs: [], wingL: null, wingR: null, head: null, tail: null };
  let kindType = 'quad';
  let hoverY = 0;

  if (id === 'chicken') {
    kindType = 'bird-walk';
    const white = t.mat('sheep-wool', 0xf9e6cf);
    const comb = t.solid(0xea323c);
    const beak = t.solid(0xffc825);
    const torso = new THREE.Group();
    torso.position.y = 9;
    body.add(torso);
    torso.add(part(THREE, t.unit.sphere, white, 12, 10, 14, 0, 0, 0));
    const head = new THREE.Group();
    head.position.set(0, 5, 6);
    torso.add(head);
    head.add(part(THREE, t.unit.sphere, white, 7, 7, 7, 0, 3, 1));
    head.add(part(THREE, t.unit.box, comb, 2, 3.5, 4.5, 0, 7.2, 1));
    head.add(part(THREE, t.unit.cone, beak, 2.6, 4.5, 2.6, 0, 3, 5.5, { rx: Math.PI * 0.5 }));
    for (const side of [-1, 1]) {
      head.add(part(THREE, t.unit.box, eyeMat, 1.2, 1.2, 1, side * 2.8, 3.8, 3.5, { shadow: false }));
      const w = new THREE.Group();
      w.position.set(side * 6, 1, 0);
      torso.add(w);
      w.add(part(THREE, t.unit.box, white, 2, 6, 9, side * 0.8, -1, -1));
      if (side > 0) joints.wingL = w; else joints.wingR = w;
      const leg = new THREE.Group();
      leg.position.set(side * 2.6, -4, 0);
      torso.add(leg);
      leg.add(part(THREE, t.unit.box, beak, 1.5, 5, 1.5, 0, -2.5, 0));
      joints.legs.push(leg);
    }
    const tail = new THREE.Group();
    tail.position.set(0, 3, -7);
    torso.add(tail);
    tail.add(part(THREE, t.unit.cone, white, 5, 7, 4, 0, 2, -2, { rx: -0.6 }));
    joints.head = head;
    joints.tail = tail;
    joints.torso = torso;
  } else if (id === 'sheep' || id === 'pig' || id === 'cow' || id === 'wolfpup') {
    kindType = 'quad';
    const isCow = id === 'cow';
    const isSheep = id === 'sheep';
    const isPig = id === 'pig';
    const s = isCow ? 1.25 : id === 'wolfpup' ? 0.82 : 1.0;
    const coatMat = isSheep ? t.mat('sheep-wool', 0xf9e6cf)
      : isPig ? t.solid(0xf68187)
      : isCow ? t.mat('sheep-wool', 0xf9e6cf)
      : t.mat('beast-fur', 0x858585);
    const faceMat = isSheep ? t.solid(0x3d3d3d) : isPig ? t.solid(0xf68187) : isCow ? t.solid(0x272727) : t.solid(0xb4b4b4);
    const torso = new THREE.Group();
    torso.position.y = 11 * s;
    body.add(torso);
    torso.add(part(THREE, isSheep ? t.unit.sphere : t.unit.box, coatMat, 14 * s, 11 * s, 20 * s, 0, 1 * s, 0));
    if (isCow) {
      torso.add(part(THREE, t.unit.box, faceMat, 14.4 * s, 6 * s, 7 * s, 0, 2 * s, -3 * s));
      torso.add(part(THREE, t.unit.box, faceMat, 14.4 * s, 5 * s, 6 * s, 0, 3 * s, 5 * s));
    }
    const head = new THREE.Group();
    head.position.set(0, 3.5 * s, 10 * s);
    torso.add(head);
    head.add(part(THREE, t.unit.box, isSheep ? faceMat : coatMat, 9 * s, 8.5 * s, 9.5 * s, 0, 1 * s, 3.5 * s));
    if (isPig) head.add(part(THREE, t.unit.box, t.solid(0xf6ca9f), 5 * s, 3.5 * s, 3 * s, 0, -0.5 * s, 9 * s));
    if (isCow) {
      for (const side of [-1, 1]) {
        head.add(part(THREE, t.unit.cone, t.solid(0xf9e6cf), 1.8 * s, 5 * s, 1.8 * s, side * 4.5 * s, 6.5 * s, 2 * s, { rz: -side * 0.45 }));
      }
    }
    for (const side of [-1, 1]) {
      head.add(part(THREE, t.unit.box, eyeMat, 1.5 * s, 1.5 * s, 1, side * 3 * s, 2 * s, 8.4 * s, { shadow: false }));
      head.add(part(THREE, t.unit.cone, faceMat, 2.5 * s, 5 * s, 2 * s, side * 4.5 * s, 5 * s, 2.5 * s, { rz: -side * (id === 'wolfpup' ? 0.2 : 1.0) }));
    }
    const tail = new THREE.Group();
    tail.position.set(0, 2 * s, -10 * s);
    torso.add(tail);
    tail.add(part(THREE, t.unit.box, faceMat, 2.4 * s, 2.4 * s, (id === 'wolfpup' ? 9 : 5) * s, 0, 0, -3 * s));
    for (const [x, z] of [[4.5, 6.5], [-4.5, 6.5], [4.5, -6.5], [-4.5, -6.5]]) {
      const leg = new THREE.Group();
      leg.position.set(x * s, -3.5 * s, z * s);
      torso.add(leg);
      leg.add(part(THREE, t.unit.box, faceMat, 3 * s, 7.5 * s, 3 * s, 0, -3.7 * s, 0));
      joints.legs.push(leg);
    }
    joints.torso = torso;
    joints.head = head;
    joints.tail = tail;
  } else {
    // Flying pets: fairy, magpie, dragonling, phoenix
    kindType = 'pet-fly';
    hoverY = 18;
    body.position.y = hoverY;
    const isFairy = id === 'fairy';
    const isMagpie = id === 'magpie';
    const isPhoenix = id === 'phoenix';
    const mainMat = isFairy ? t.solid(0x94fdff, { emissive: 0x00cdf9, emissiveIntensity: 0.9 })
      : isMagpie ? t.solid(0x1a1932)
      : isPhoenix ? t.mat('fireball-ember', { emissive: 0xffa214, emissiveIntensity: 0.75 })
      : t.mat('dragon-scales', 0xc42430);
    const wingMat = isFairy ? t.solid(0xfdd2ed, { emissive: 0x94fdff, emissiveIntensity: 0.7, transparent: true, opacity: 0.85, doubleSide: true })
      : isMagpie ? t.solid(0xffffff, { doubleSide: true })
      : t.mat('dragon-wing', { tint: isPhoenix ? 0xffeb57 : 0xe07438, doubleSide: true });

    const torso = new THREE.Group();
    body.add(torso);
    torso.add(part(THREE, t.unit.sphere, mainMat, isFairy ? 8 : 10, isFairy ? 8 : 8, isFairy ? 8 : 14, 0, 0, 0));
    const head = new THREE.Group();
    head.position.set(0, 3, 7);
    torso.add(head);
    if (!isFairy) {
      head.add(part(THREE, t.unit.box, mainMat, 7, 6.5, 8, 0, 1, 2));
      for (const side of [-1, 1]) {
        head.add(part(THREE, t.unit.box, t.solid(0xffeb57, { emissive: 0xffeb57, emissiveIntensity: 0.9 }), 1.5, 1.5, 1, side * 2.5, 2, 6, { shadow: false }));
      }
    }
    for (const side of [-1, 1]) {
      const w = new THREE.Group();
      w.position.set(side * 4.5, 2, 0);
      torso.add(w);
      w.add(part(THREE, t.unit.box, wingMat, 12, 1, 9, side * 6, 0, -1));
      if (side > 0) joints.wingL = w; else joints.wingR = w;
    }
    const tail = new THREE.Group();
    tail.position.set(0, 0, -7);
    torso.add(tail);
    tail.add(part(THREE, t.unit.cone, wingMat, 4, 11, 4, 0, 0, -5, { rx: -Math.PI * 0.5 }));
    joints.torso = torso;
    joints.head = head;
    joints.tail = tail;
  }

  root.userData = {
    animalId: id,
    kindType,
    hoverY,
    baseH: id === 'cow' ? 30 : 22,
    phase: Math.random() * Math.PI * 2,
    joints
  };
  return root;
}

export function animateAnimal3D(rig, state = {}, dt = 0.016) {
  if (!rig?.userData?.joints) return;
  const safeDt = clamp(Number.isFinite(dt) ? dt : 0.016, 0.001, 0.06);
  const ud = rig.userData;
  const j = ud.joints;

  turnToward(rig, state.facingX, state.facingZ, safeDt, 12);
  const moving = Boolean(state.moving);
  const speedRatio = clamp(state.speedRatio ?? (moving ? 1 : 0), 0, 2);
  const time = Number.isFinite(state.time) ? state.time : (ud.phase += safeDt);
  ud.phase = (ud.phase ?? 0) + safeDt * (moving ? 7.5 + speedRatio * 4.5 : 2.6);
  const ph = ud.phase;

  if (ud.kindType === 'pet-fly' || state.flying) {
    const flap = Math.sin(ph * (ud.animalId === 'fairy' ? 2.8 : 1.7));
    j.body.position.y = (ud.hoverY || 16) + Math.sin(time * 3.8) * 3.5 - flap * 1.8;
    if (j.wingL && j.wingR) {
      j.wingL.rotation.z = flap * 0.85 + 0.15;
      j.wingR.rotation.z = -flap * 0.85 - 0.15;
    }
    if (j.tail) j.tail.rotation.y = Math.sin(time * 5) * 0.35;
  } else if (ud.kindType === 'bird-walk') {
    const s = moving ? Math.sin(ph) : 0;
    j.body.position.y = state.hopping || moving ? Math.abs(Math.cos(ph)) * 2.5 : 0;
    if (j.legs.length >= 2) {
      j.legs[0].rotation.x = s * 0.7;
      j.legs[1].rotation.x = -s * 0.7;
    }
    if (j.head) j.head.rotation.x = moving ? Math.sin(ph * 2) * 0.25 : Math.max(0, Math.sin(time * 2.2) - 0.5) * 0.85;
    if (j.wingL && j.wingR) {
      const f = moving ? Math.abs(s) * 0.4 : 0;
      j.wingL.rotation.z = f;
      j.wingR.rotation.z = -f;
    }
  } else {
    const s = moving ? Math.sin(ph) : 0;
    j.body.position.y = moving ? Math.abs(Math.cos(ph)) * 1.8 : 0;
    if (j.legs.length >= 4) {
      j.legs[0].rotation.x = s * 0.65;
      j.legs[3].rotation.x = s * 0.65;
      j.legs[1].rotation.x = -s * 0.65;
      j.legs[2].rotation.x = -s * 0.65;
    }
    if (j.head) j.head.rotation.x = moving ? Math.sin(ph) * 0.12 : Math.sin(time * 2.0) * 0.15;
    if (j.tail) j.tail.rotation.y = Math.sin(time * (ud.animalId === 'wolfpup' ? 11 : 4.5)) * 0.45;
  }
}

// ============================================================================
// PUBLIC API 3: ARTICULATED 3D ARMORED WARHORSE MOUNT
// ============================================================================

export function buildHorse3DRig(THREE, tex = null) {
  const t = ensureTex(THREE, tex);
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const coat = t.mat('horse-coat', 0xffffff);
  const darkMane = t.solid(0x1c121c);
  const armor = t.mat('knight-plate', 0xc7cfdd);
  const cloth = t.mat('crimson-cape', 0xc42430);
  const gold = t.solid(0xffc825);
  const hoof = t.solid(0x272727);

  const spine = new THREE.Group();
  spine.position.y = 24;
  body.add(spine);

  // Muscular horse barrel, barding & crimson saddle
  spine.add(part(THREE, t.unit.box, coat, 16, 14, 34, 0, 1, 0));
  spine.add(part(THREE, t.unit.box, cloth, 17, 11, 16, 0, 2, -1)); // caparison
  spine.add(part(THREE, t.unit.box, armor, 17.2, 8, 10, 0, 2, 11)); // steel chest barding
  spine.add(part(THREE, t.unit.box, darkMane, 12, 3.5, 11, 0, 9.5, -1)); // saddle seat
  spine.add(part(THREE, t.unit.box, gold, 13, 2.2, 3, 0, 11.5, 4)); // pommel
  spine.add(part(THREE, t.unit.box, gold, 13, 3, 3, 0, 11.5, -6)); // cantle

  // Arched Neck + Noble Head + Flowing Mane
  const neck = new THREE.Group();
  neck.position.set(0, 6, 15);
  spine.add(neck);
  neck.add(part(THREE, t.unit.box, coat, 8, 16, 10, 0, 7, 3, { rx: 0.35 }));
  neck.add(part(THREE, t.unit.box, darkMane, 3.5, 15, 4, 0, 8, -2, { rx: 0.35 }));

  const head = new THREE.Group();
  head.position.set(0, 15, 7);
  neck.add(head);
  head.add(part(THREE, t.unit.box, coat, 7.5, 8, 15, 0, 0, 4, { rx: 0.35 }));
  head.add(part(THREE, t.unit.box, armor, 8, 3.5, 10, 0, 2.8, 4.5, { rx: 0.35 })); // steel chamfron
  for (const side of [-1, 1]) {
    head.add(part(THREE, t.unit.cone, coat, 2.4, 5.5, 2, side * 2.8, 5.5, -1, { rz: -side * 0.15 }));
    head.add(part(THREE, t.unit.box, darkMane, 1.4, 1.6, 1.4, side * 3.6, 1.5, 5, { shadow: false }));
  }

  // Flowing Swishing Tail
  const tail = new THREE.Group();
  tail.position.set(0, 5, -17);
  spine.add(tail);
  tail.add(part(THREE, t.unit.cone, darkMane, 5.5, 18, 5.5, 0, -7, -4, { rx: -0.55 }));

  // 4 Articulated Galloping Legs (hip -> knee -> hoof)
  const makeLeg = (x, z) => {
    const hip = new THREE.Group();
    hip.position.set(x, -4, z);
    spine.add(hip);
    hip.add(part(THREE, t.unit.box, coat, 4.5, 11, 4.8, 0, -5.5, 0));
    const knee = new THREE.Group();
    knee.position.set(0, -10.5, 0);
    hip.add(knee);
    knee.add(part(THREE, t.unit.box, coat, 3.6, 9.5, 3.8, 0, -4.8, 0));
    knee.add(part(THREE, t.unit.box, hoof, 4.2, 2.8, 4.8, 0, -9.2, 0.5));
    return { hip, knee };
  };
  const legFL = makeLeg(5.8, 12);
  const legFR = makeLeg(-5.8, 12);
  const legBL = makeLeg(5.8, -12);
  const legBR = makeLeg(-5.8, -12);

  root.userData = {
    saddleY: 34,
    baseH: 46,
    phase: 0,
    joints: { body, spine, neck, head, tail, legFL, legFR, legBL, legBR }
  };
  return root;
}

export function animateHorse3D(rig, state = {}, dt = 0.016) {
  if (!rig?.userData?.joints) return;
  const safeDt = clamp(Number.isFinite(dt) ? dt : 0.016, 0.001, 0.06);
  const ud = rig.userData;
  const j = ud.joints;

  turnToward(rig, state.facingX, state.facingZ, safeDt, 10);

  const moving = Boolean(state.moving);
  const galloping = Boolean(state.galloping || (state.speedRatio ?? 0) > 0.75);
  const speedRatio = clamp(state.speedRatio ?? (moving ? 1 : 0), 0, 2);
  const time = Number.isFinite(state.time) ? state.time : (ud.phase += safeDt);
  ud.phase = (ud.phase ?? 0) + safeDt * (moving ? (galloping ? 11.5 : 7.5) * Math.max(0.7, speedRatio) : 2.0);
  const ph = ud.phase;

  if (!moving) {
    const breath = Math.sin(time * 2.2);
    j.spine.position.y = 24 + breath * 0.5;
    j.spine.rotation.x = 0;
    j.neck.rotation.x = breath * 0.06;
    j.head.rotation.x = Math.sin(time * 1.3) * 0.05;
    j.tail.rotation.y = Math.sin(time * 3.0) * 0.25;
    for (const l of [j.legFL, j.legFR, j.legBL, j.legBR]) {
      l.hip.rotation.x = lerp(l.hip.rotation.x, 0, clamp(safeDt * 10, 0, 1));
      l.knee.rotation.x = lerp(l.knee.rotation.x, 0, clamp(safeDt * 10, 0, 1));
    }
    return;
  }

  if (galloping) {
    // True 4-beat asymmetric gallop: front pair leads, rear pair drives!
    const f1 = Math.sin(ph);
    const f2 = Math.sin(ph - 0.55);
    const b1 = Math.sin(ph - Math.PI + 0.3);
    const b2 = Math.sin(ph - Math.PI - 0.25);

    j.spine.position.y = 24 + Math.sin(ph) * 3.2;
    j.spine.rotation.x = Math.cos(ph) * 0.16;
    j.neck.rotation.x = -Math.cos(ph) * 0.22;

    j.legFL.hip.rotation.x = f1 * 0.92;
    j.legFL.knee.rotation.x = Math.max(0, -f1) * 0.95;
    j.legFR.hip.rotation.x = f2 * 0.92;
    j.legFR.knee.rotation.x = Math.max(0, -f2) * 0.95;
    j.legBL.hip.rotation.x = b1 * 0.88;
    j.legBL.knee.rotation.x = Math.max(0, b1) * 0.78;
    j.legBR.hip.rotation.x = b2 * 0.88;
    j.legBR.knee.rotation.x = Math.max(0, b2) * 0.78;
  } else {
    // Smooth diagonal trot
    const s = Math.sin(ph);
    const opp = -s;
    j.spine.position.y = 24 + Math.abs(Math.cos(ph)) * 1.8;
    j.spine.rotation.x = s * 0.05;
    j.neck.rotation.x = -Math.abs(Math.cos(ph)) * 0.08;

    j.legFL.hip.rotation.x = s * 0.65;
    j.legFL.knee.rotation.x = Math.max(0, -s) * 0.72;
    j.legBR.hip.rotation.x = s * 0.62;
    j.legBR.knee.rotation.x = Math.max(0, s) * 0.55;
    j.legFR.hip.rotation.x = opp * 0.65;
    j.legFR.knee.rotation.x = Math.max(0, -opp) * 0.72;
    j.legBL.hip.rotation.x = opp * 0.62;
    j.legBL.knee.rotation.x = Math.max(0, opp) * 0.55;
  }
  j.tail.rotation.y = Math.sin(ph * 0.8) * 0.35;
  j.tail.rotation.x = 0.28 + (galloping ? 0.25 : 0);
}

// ============================================================================
// PUBLIC API 4: MASSIVE ARTICULATED 3D CRIMSON FIRE-BREATHING SKY DRAGON
// ============================================================================

export function buildSkyDragon3DRig(THREE, tex = null) {
  const t = ensureTex(THREE, tex);
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const scaleMat = t.mat('dragon-scales', { tint: 0xd83232, rx: 2, ry: 2 });
  const wingMat = t.mat('dragon-wing', { tint: 0xff8a2a, doubleSide: true });
  const bellyMat = t.mat('gold-feathers', 0xedab50);
  const hornMat = t.solid(0xf9e6cf);
  const spineMat = t.solid(0x391f21);
  const eyeMat = t.solid(0xffeb57, { emissive: 0xffc825, emissiveIntensity: 1.0 });
  const throatMat = t.mat('fireball-ember', { emissive: 0xff5000, emissiveIntensity: 0.95 });

  // Broad muscular crimson dragon chest & body
  const torso = new THREE.Group();
  body.add(torso);
  torso.add(part(THREE, t.unit.box, scaleMat, 24, 18, 46, 0, 0, 0));
  torso.add(part(THREE, t.unit.box, bellyMat, 18, 7, 40, 0, -7, 2));
  for (let z = -18; z <= 16; z += 8.5) {
    torso.add(part(THREE, t.unit.cone, spineMat, 4, 10, 5, 0, 12, z, { rx: -0.25 }));
  }

  // Articulated 2-joint muscular neck -> Horned Skull -> Hinged Roaring Jaw
  const neck1 = new THREE.Group();
  neck1.position.set(0, 4, 22);
  torso.add(neck1);
  neck1.add(part(THREE, t.unit.box, scaleMat, 13, 12, 18, 0, 3, 8, { rx: -0.18 }));
  neck1.add(part(THREE, t.unit.box, bellyMat, 9, 4, 16, 0, -2, 8, { rx: -0.18 }));

  const neck2 = new THREE.Group();
  neck2.position.set(0, 6, 16);
  neck1.add(neck2);
  neck2.add(part(THREE, t.unit.box, scaleMat, 11, 10, 14, 0, 2, 6, { rx: -0.1 }));

  const head = new THREE.Group();
  head.position.set(0, 3, 12);
  neck2.add(head);
  head.add(part(THREE, t.unit.box, scaleMat, 14, 10, 18, 0, 2, 7));
  head.add(part(THREE, t.unit.box, scaleMat, 10, 6, 12, 0, 1, 18)); // upper snout
  for (const side of [-1, 1]) {
    head.add(part(THREE, t.unit.box, eyeMat, 3, 2.4, 2, side * 6.2, 4, 11, { shadow: false }));
    head.add(part(THREE, t.unit.cone, hornMat, 3.6, 18, 3.6, side * 5.5, 10, -2, { rx: -0.85, rz: -side * 0.35 }));
    head.add(part(THREE, t.unit.cone, hornMat, 2.4, 10, 2.4, side * 7, 5, 2, { rx: -0.7, rz: -side * 0.55 }));
    head.add(part(THREE, t.unit.cone, hornMat, 1.6, 4.5, 1.6, side * 3.8, -2, 21, { rx: Math.PI }));
  }

  // Hinged Lower Jaw + Inner Glowing Throat Fire Ember + mouthNode!
  const jaw = new THREE.Group();
  jaw.position.set(0, -2.5, 6);
  head.add(jaw);
  jaw.add(part(THREE, t.unit.box, bellyMat, 9.5, 3.5, 16, 0, -1.5, 8));
  jaw.add(part(THREE, t.unit.box, t.solid(0x891e2b), 7.5, 1.6, 13, 0, 0.2, 7, { shadow: false }));

  const throatGlow = part(THREE, t.unit.sphere, throatMat, 6, 5, 8, 0, -1, 14, { shadow: false });
  head.add(throatGlow);

  // Exact world-anchor inside the open dragon jaws for World3DRenderer 3D fire breath!
  const mouthNode = new THREE.Object3D();
  mouthNode.position.set(0, -1, 22);
  head.add(mouthNode);

  // MASSIVE ~168-UNIT WINGSPAN 2-JOINT ARTICULATED BAT WINGS!
  const makeWing = (side) => {
    const inner = new THREE.Group();
    inner.position.set(side * 11, 6, 8);
    torso.add(inner);
    inner.add(part(THREE, t.unit.box, scaleMat, 42, 4, 5, side * 21, 0, 4));
    inner.add(part(THREE, t.unit.box, wingMat, 42, 1.6, 36, side * 21, -0.8, -12));
    // Wing knuckle claw
    inner.add(part(THREE, t.unit.cone, hornMat, 3, 9, 3, side * 42, 2, 7, { rx: 0.9 }));

    const outer = new THREE.Group();
    outer.position.set(side * 42, 0, 4);
    inner.add(outer);
    outer.add(part(THREE, t.unit.box, scaleMat, 44, 3, 4, side * 22, 0, 0));
    outer.add(part(THREE, t.unit.box, wingMat, 44, 1.3, 32, side * 22, -0.6, -15));
    // Wing finger ribs
    outer.add(part(THREE, t.unit.box, spineMat, 34, 2, 2, side * 16, 0, -14, { ry: -side * 0.35 }));
    return [inner, outer];
  };
  const [wingL1, wingL2] = makeWing(1);
  const [wingR1, wingR2] = makeWing(-1);

  // 4-Segment Sinuous Spiked Tail
  const tail = [];
  let prev = torso;
  for (let i = 0; i < 4; i += 1) {
    const seg = new THREE.Group();
    seg.position.set(0, i === 0 ? -1 : 0, i === 0 ? -23 : -18);
    prev.add(seg);
    const w = 13 - i * 2.5;
    seg.add(part(THREE, t.unit.box, scaleMat, w, w * 0.9, 19, 0, 0, -9.5));
    seg.add(part(THREE, t.unit.cone, spineMat, 3.2, 8 - i, 3.6, 0, w * 0.65, -9.5, { rx: -0.3 }));
    if (i === 3) {
      seg.add(part(THREE, t.unit.cone, spineMat, 11, 14, 4, 0, 0, -21, { rx: -Math.PI * 0.5 }));
    }
    tail.push(seg);
    prev = seg;
  }

  // Tucked clawed legs in flight
  for (const [x, z] of [[10, 10], [-10, 10], [10, -14], [-10, -14]]) {
    torso.add(part(THREE, t.unit.box, scaleMat, 6, 13, 8, x, -10, z, { rx: -0.65 }));
  }

  root.userData = {
    baseH: 48,
    wingspan: 170,
    mouthNode,
    mouthLocal: [0, 6, 58],
    phase: 0,
    joints: { body, torso, neck1, neck2, head, jaw, throatGlow, wingL1, wingL2, wingR1, wingR2, tail }
  };
  return root;
}

export function animateSkyDragon3D(rig, state = {}, dt = 0.016) {
  if (!rig?.userData?.joints) return;
  const safeDt = clamp(Number.isFinite(dt) ? dt : 0.016, 0.001, 0.06);
  const ud = rig.userData;
  const j = ud.joints;

  turnToward(rig, state.facingX, state.facingZ, safeDt, 6.5);

  const roaring = Boolean(state.roaring);
  const roar = clamp(state.roarIntensity ?? (roaring ? 1 : 0), 0, 1);
  const bankRoll = clamp(state.bankRoll ?? 0, -0.65, 0.65);

  // Powerful deep wingbeats (faster & deeper when roaring!)
  ud.phase = (ud.phase ?? 0) + safeDt * (roaring ? 5.6 : 4.2);
  const ph = ud.phase;
  const flap = Math.sin(ph);
  const outerLag = Math.sin(ph - 0.72);

  // Vertical aerodynamic heave opposite wing downstroke + banking roll into turns
  j.body.position.y = -flap * 9.5;
  j.body.rotation.z = lerp(j.body.rotation.z, bankRoll, clamp(safeDt * 6, 0, 1));
  j.torso.rotation.x = Math.cos(ph) * 0.09 - roar * 0.14;

  // Dramatic 2-joint wing sweep
  j.wingL1.rotation.z = flap * 0.68 + 0.12;
  j.wingR1.rotation.z = -flap * 0.68 - 0.12;
  j.wingL2.rotation.z = outerLag * 0.58 - 0.16;
  j.wingR2.rotation.z = -outerLag * 0.58 + 0.16;

  // Muscular neck arch & hinged roaring jaw!
  j.neck1.rotation.x = -0.08 + Math.cos(ph) * 0.08 - roar * 0.16;
  j.neck2.rotation.x = 0.05 + roar * 0.24;
  j.neck1.rotation.y = Math.sin(ph * 0.5) * 0.1 + bankRoll * 0.3;
  j.jaw.rotation.x = 0.08 + roar * 0.78 + (roaring ? Math.sin(ph * 4.5) * 0.08 : 0);

  // Inner throat fire ember flares brightly when breathing fire!
  if (j.throatGlow) {
    const glowScale = 0.4 + roar * (1.25 + Math.sin(ph * 6) * 0.2);
    j.throatGlow.visible = roar > 0.05;
    j.throatGlow.scale.set(6 * glowScale, 5 * glowScale, 8 * glowScale);
  }

  // 4-segment sinuous serpentine tail whip
  for (let i = 0; i < j.tail.length; i += 1) {
    j.tail[i].rotation.y = Math.sin(ph * 0.85 - i * 0.78) * (0.22 + i * 0.06) - bankRoll * 0.2;
    j.tail[i].rotation.x = Math.cos(ph - i * 0.65) * 0.12;
  }
}
