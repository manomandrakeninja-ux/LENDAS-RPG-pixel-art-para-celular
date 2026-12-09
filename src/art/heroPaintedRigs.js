// Ajustes do esqueleto da mão (heroRig.js) para as folhas Nano Banana do herói.
// O balanço do andar está nos quadros de passo (colunas 0 e 2: -1 px); as mãos caem nos pontos padrão do rig.
const WALK = { down: { walkBob: [-1, 0, -1, 0] }, left: { walkBob: [-1, 0, -1, 0] }, right: { walkBob: [-1, 0, -1, 0] }, up: { walkBob: [-1, 0, -1, 0] } };
export const PAINTED_RIGS = {
  player: WALK,
  'player-female': WALK,
  'player-swordsman': WALK,
  'player-warrior': WALK
};
