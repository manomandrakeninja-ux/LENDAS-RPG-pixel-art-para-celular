// Ponto de empunhadura (onde fica a mão) de cada aparência de arma, no sprite 40 x 40 da arma
// (cabo embaixo à esquerda, ponta em cima à direita; 4 px de folga em volta para cabeças largas).
// Usado pelo jogo e por scripts/bake-gear.mjs.
export const WEAPON_SPRITE_SIZE = 40;
export const WEAPON_GRIPS = Object.freeze({
  sword: [11, 28], dagger: [13, 26], sabre: [11, 28], axe: [13, 29], spear: [15, 26], trident: [15, 27],
  club: [13, 29], staff: [15, 26], claw: [16, 27], bow: [19, 20], pickaxe: [13, 27], hatchet: [13, 29]
});

// Escudo equipado na mão esquerda (off-hand) do herói 56 x 64.
// `idle`: posição descansando no braço esquerdo; `block`: posição erguida defendendo/aparando.
export const SHIELD_SPRITE_SIZE = 18;
export const SHIELD_OFFHAND_ANCHORS = Object.freeze({
  down:  Object.freeze({ idle: [38, 43], block: [30, 40], front: true,  blockFront: true,  scaleX: 1 }),
  left:  Object.freeze({ idle: [24, 44], block: [18, 41], front: true,  blockFront: true,  scaleX: 0.78 }),
  right: Object.freeze({ idle: [31, 44], block: [36, 41], front: false, blockFront: true,  scaleX: 0.78 }),
  up:    Object.freeze({ idle: [18, 42], block: [22, 39], front: false, blockFront: false, scaleX: 1 })
});
