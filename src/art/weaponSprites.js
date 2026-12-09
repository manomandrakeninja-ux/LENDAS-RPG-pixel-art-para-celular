// Fase 22: sprite da arma/ferramenta que o herói leva nas costas e na mão.
// G-armas: a arte é a mesma pintura dos ícones (scripts/bake-gear.mjs), na escala real do herói 56 x 64:
// 40 x 40, na diagonal, cabo embaixo à esquerda e ponta em cima à direita (-45 graus). Assim, nas costas e
// nas poses principais a arma fica nítida (só espelhada), e só gira de verdade no meio do golpe.
import { PixelCanvas, ramp } from './pixel.js';
import { drawWeaponArt } from './gearIcons.js';
import { bakedGearIcon, bakedWeaponHand } from './bakedGear.js';
import { SHIELD_OFFHAND_ANCHORS, SHIELD_SPRITE_SIZE, WEAPON_GRIPS, WEAPON_SPRITE_SIZE } from './weaponGrips.js';
import { GEAR_ITEMS } from '../data/gear.js';
import { SWORD_TIERS, swordTierFor } from './gear.js';

export { SHIELD_OFFHAND_ANCHORS, SHIELD_SPRITE_SIZE, WEAPON_GRIPS, WEAPON_SPRITE_SIZE };
/** Ângulo (graus, tela) do cabo para a ponta no desenho original. */
export const WEAPON_NATIVE_ANGLE = -45;

/** Jeito de atacar: corte, estocada (lança), conjuração (cajado), tiro (arco), pancada (maça/machado). */
export const WEAPON_STYLE = Object.freeze({
  sword: 'slash', dagger: 'slash', sabre: 'slash', claw: 'slash', axe: 'heavy', club: 'heavy',
  spear: 'thrust', trident: 'thrust', staff: 'cast', bow: 'bow', pickaxe: 'tool', hatchet: 'tool'
});

const WOOD = ['#3e2618', '#6e4628', '#94633a', '#b8865a'];

function bow(c, main, accent) {
  // Arco: madeira curva da ponta de baixo (4, 27) à de cima (27, 4), barriga para cima/esquerda; corda reta.
  const wood = ramp(main);
  const pts = [];
  for (let i = 0; i <= 24; i += 1) {
    const t = i / 24;
    const x = 4 + 23 * t - Math.sin(t * Math.PI) * 6;
    const y = 27 - 23 * t - Math.sin(t * Math.PI) * 6;
    pts.push([x, y]);
  }
  for (let i = 1; i < pts.length; i += 1) {
    c.line(Math.round(pts[i - 1][0]), Math.round(pts[i - 1][1]), Math.round(pts[i][0]), Math.round(pts[i][1]), wood[1]);
    c.line(Math.round(pts[i - 1][0]) + 1, Math.round(pts[i - 1][1]), Math.round(pts[i][0]) + 1, Math.round(pts[i][1]), wood[2]);
  }
  c.line(5, 26, 26, 5, '#e8e0c8');
  // Empunhadura enrolada no meio.
  const [gx, gy] = [Math.round(pts[12][0]), Math.round(pts[12][1])];
  c.rect(gx - 1, gy - 1, 3, 3, ramp(accent)[1]);
  c.pixel(gx, gy - 1, ramp(accent)[2]);
  c.pixel(4, 27, wood[3]);
  c.pixel(27, 4, wood[3]);
}

function pickaxe(c, main, accent) {
  // Cabo de madeira na diagonal e cabeça curva de metal atravessada no topo.
  c.line(6, 28, 19, 9, WOOD[1]);
  c.line(7, 28, 20, 9, WOOD[2]);
  const head = ramp(accent);
  const arc = [];
  for (let i = 0; i <= 16; i += 1) {
    const t = i / 16;
    arc.push([11 + 16 * t, 3 + 15 * t - Math.sin(t * Math.PI) * 4]);
  }
  for (let i = 1; i < arc.length; i += 1) {
    const [x0, y0] = arc[i - 1];
    const [x1, y1] = arc[i];
    c.line(Math.round(x0), Math.round(y0), Math.round(x1), Math.round(y1), head[1]);
    c.line(Math.round(x0), Math.round(y0) + 1, Math.round(x1), Math.round(y1) + 1, head[0]);
  }
  c.line(13, 3, 22, 7, head[2]);
  c.pixel(11, 3, head[3]);
  c.pixel(27, 18, head[3]);
  c.rect(18, 8, 3, 3, ramp(main)[0]);
}

const EXTRA = { bow, pickaxe };

/**
 * Desenha a arma/ferramenta (PixelCanvas 40 x 40, já com contorno). Com `id` (peça, espada da Forja,
 * ferramenta ou arco), usa a arte pintada; sem ela, o desenho antigo de 32 x 32 com 4 px de folga.
 */
export function drawWeaponSprite(look, main = '#7d8792', accent = '#c8a030', id = null) {
  const baked = bakedWeaponHand(id);
  if (baked) return baked;
  const small = new PixelCanvas(32, 32);
  if (EXTRA[look]) EXTRA[look](small, main, accent);
  else drawWeaponArt(small, look === 'hatchet' ? 'axe' : look, main, accent);
  small.outline({ strength: 0.85, ink: '#120d12', rim: false });
  const canvas = new PixelCanvas(WEAPON_SPRITE_SIZE, WEAPON_SPRITE_SIZE);
  canvas.blit(small, 4, 4);
  return canvas.quantize();
}

/**
 * Qual arma mostrar: a peça vestida (gear.js) tem prioridade; senão a espada da Forja (cor do tier);
 * sem nenhuma, a espada enferrujada. `hasBow` sozinho não troca a arma: o arco aparece só no tiro.
 */
export function weaponLookFor({ lootId = null, forgeWeapon = null } = {}) {
  const item = lootId ? GEAR_ITEMS[lootId] : null;
  if (item?.slot === 'weapon') {
    const [main, accent] = item.colors ?? ['#7d8792', '#c8a030'];
    return { key: `hero-weapon-${lootId}`, id: lootId, look: item.look ?? 'sword', main, accent };
  }
  const tier = swordTierFor(forgeWeapon);
  const palette = SWORD_TIERS[tier] ?? SWORD_TIERS.rusty;
  return { key: `hero-weapon-forge-${tier}`, id: `forge-${tier}`, look: 'sword', main: palette.guard, accent: palette.blade[1] };
}

/** Ferramenta da coleta: picareta (pedra/ferro) ou machadinha. */
export function toolLookFor(tool = 'pickaxe', tier = 'stone') {
  if (tool === 'hatchet') return { key: 'hero-tool-hatchet', id: 'tool-hatchet', look: 'hatchet', main: '#6e4628', accent: '#a7b0b8' };
  const accent = tier === 'iron' ? '#9fc0dc' : '#8d9298';
  return { key: `hero-tool-pickaxe-${tier}`, id: `tool-pickaxe-${tier === 'iron' ? 'iron' : 'stone'}`, look: 'pickaxe', main: '#4a2f1e', accent };
}

/**
 * Variante nítida mais próxima do ângulo pedido: o desenho original e seus espelhos apontam para as
 * 4 diagonais; o resto vira uma rotação pequena (|delta| <= 45 graus).
 * Devolve { flipX, flipY, rotation (graus), grip: [x, y] já espelhado }.
 */
export function weaponPose(look, angle) {
  const variants = [
    { a: -45, flipX: false, flipY: false },
    { a: -135, flipX: true, flipY: false },
    { a: 45, flipX: false, flipY: true },
    { a: 135, flipX: true, flipY: true }
  ];
  const norm = (d) => ((d + 540) % 360) - 180;
  let best = variants[0];
  let bestDelta = Infinity;
  for (const v of variants) {
    const d = Math.abs(norm(angle - v.a));
    if (d < bestDelta) { bestDelta = d; best = v; }
  }
  const [gx, gy] = WEAPON_GRIPS[look] ?? WEAPON_GRIPS.sword;
  const S = WEAPON_SPRITE_SIZE - 1;
  return {
    flipX: best.flipX,
    flipY: best.flipY,
    rotation: norm(angle - best.a),
    grip: [best.flipX ? S - gx : gx, best.flipY ? S - gy : gy]
  };
}

/** Arco Longo da Forja: aparece na mão só no tiro (a arma das costas continua a equipada). */
export const BOW_LOOK = Object.freeze({ key: 'hero-weapon-longbow', id: 'longbow', look: 'bow', main: '#6e4628', accent: '#c8a030' });

const FORGE_SHIELD_MAP = Object.freeze({
  shield: 'woodBuckler',
  woodShield: 'woodBuckler',
  ironShield: 'ferro-shield',
  steelShield: 'malha-shield',
  legendaryShield: 'celestial-shield',
  dragonShield: 'magmaAegis',
  titanShield: 'titanico-shield'
});

/**
 * Qual escudo mostrar na mão esquerda do herói: prioridade para a peça vestida (`gear.shield`),
 * senão o escudo forjado (`forge.shield`), ou `null` se nenhum escudo estiver equipado.
 */
export function shieldLookFor({ lootId = null, forgeShield = null } = {}) {
  const loot = lootId ? GEAR_ITEMS[lootId] : null;
  if (loot?.slot === 'shield') {
    const [main, accent] = loot.colors ?? ['#8a5a32', '#b8c0c8'];
    return { key: `hero-shield-${lootId}`, id: lootId, main, accent };
  }
  if (forgeShield) {
    const mappedId = FORGE_SHIELD_MAP[forgeShield] ?? 'woodBuckler';
    const item = GEAR_ITEMS[mappedId];
    const [main, accent] = item?.colors ?? ['#8a5a32', '#b8c0c8'];
    return { key: `hero-shield-forge-${forgeShield}`, id: mappedId, main, accent };
  }
  return null;
}

/**
 * Desenha o escudo equipado na escala do herói (18 x 18, BOX/NEAREST sem blur a partir da arte
 * Nano Banana 32 x 32 em `gearSprites.js`, quantizado para a paleta-mestre).
 */
export function drawShieldSprite(id = 'woodBuckler', size = SHIELD_SPRITE_SIZE) {
  const src = bakedGearIcon(id) ?? bakedGearIcon('woodBuckler');
  const out = new PixelCanvas(size, size);
  if (!src) return out;
  const sw = src.width;
  const sh = src.height;
  let x0 = sw; let y0 = sh; let x1 = -1; let y1 = -1;
  for (let y = 0; y < sh; y += 1) {
    for (let x = 0; x < sw; x += 1) {
      if (src.data[(y * sw + x) * 4 + 3] > 0) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  if (x1 < x0) return out;
  const bw = x1 - x0 + 1;
  const bh = y1 - y0 + 1;
  const avail = Math.max(1, size - 2);
  const scale = Math.min(avail / bw, avail / bh);
  const dw = Math.max(1, Math.round(bw * scale));
  const dh = Math.max(1, Math.round(bh * scale));
  const ox = Math.floor((size - dw) / 2);
  const oy = Math.floor((size - dh) / 2);

  for (let ty = 0; ty < dh; ty += 1) {
    const sy0 = y0 + Math.floor((ty / dh) * bh);
    const sy1 = Math.max(sy0 + 1, y0 + Math.floor(((ty + 1) / dh) * bh));
    for (let tx = 0; tx < dw; tx += 1) {
      const sx0 = x0 + Math.floor((tx / dw) * bw);
      const sx1 = Math.max(sx0 + 1, x0 + Math.floor(((tx + 1) / dw) * bw));
      let total = 0; let solid = 0; let sr = 0; let sg = 0; let sb = 0;
      for (let sy = sy0; sy < sy1 && sy < sh; sy += 1) {
        for (let sx = sx0; sx < sx1 && sx < sw; sx += 1) {
          total += 1;
          const p = (sy * sw + sx) * 4;
          if (src.data[p + 3] > 0) {
            solid += 1;
            sr += src.data[p];
            sg += src.data[p + 1];
            sb += src.data[p + 2];
          }
        }
      }
      if (total > 0 && solid / total >= 0.36) {
        const dp = ((oy + ty) * size + (ox + tx)) * 4;
        out.data[dp] = Math.round(sr / solid);
        out.data[dp + 1] = Math.round(sg / solid);
        out.data[dp + 2] = Math.round(sb / solid);
        out.data[dp + 3] = 255;
      }
    }
  }
  return out.quantize();
}

/** Elemento visual sutil para partículas da lâmina na mão ('fire' | 'frost' | 'void' | 'holy' | 'poison' | null). */
export function weaponElementFor(look) {
  const id = String(look?.id ?? '');
  if (!id) return null;
  if (/dragon|titan|magma|vulcanico|demoniaco/i.test(id)) return 'fire';
  if (/glacial|frost|mithril|eterno|ice/i.test(id)) return 'frost';
  if (/abissal|abyss|cosmico|adamante|runico/i.test(id)) return 'void';
  if (/legendary|celestial|divino|faraonico|pharaoh|sun/i.test(id)) return 'holy';
  if (/brejo|hydra|drowned|bog/i.test(id)) return 'poison';
  return null;
}
