// Pontos exatos de empunhadura (mão direita) e bainha nas costas medidos pixel a pixel
// nas 4 folhas-base Nano Banana (56 x 64, pés em y = 62): Cavaleiro, Heroína, Espadachim e Guerreiras.
// walkBob = [0, 0, 0, 0] em todas as direções (andar aterrado com passada real das pernas, sem pular).

const NO_BOB = [0, 0, 0, 0];
const W1 = 55;
const mx = ([x, y]) => [W1 - x, y];

/** Constrói rig completo para uma skin a partir da palma em repouso (down, right) e da bainha nas costas. */
function makeSkinRig({ downHand: [dx, dy], rightHand: [rx, ry], downBack, rightBack }) {
  const downHands = {
    0: [dx, dy + 2],
    1: [dx, dy],
    2: [dx - 1, dy - 2],
    3: [dx, dy - 1],
    4: [dx, dy + 1],
    5: [dx + 3, dy - 8],
    6: [downBack[0] + 1, downBack[1]],
    7: [dx, dy - 24],
    8: [dx + 8, dy + 4],
    9: [dx + 2, dy + 1],
    10: [dx - 2, dy - 2],
    11: [dx, dy]
  };
  const rightHands = {
    0: [rx - 2, ry],
    1: [rx, ry],
    2: [rx + 2, ry],
    3: [rx + 1, ry],
    4: [rx, ry + 1],
    5: [rx + 1, ry - 9],
    6: [rightBack[0] + 1, rightBack[1]],
    7: [rx - 6, ry - 25],
    8: [rx + 10, ry - 3],
    9: [rx + 4, ry],
    10: [rx - 4, ry - 2],
    11: [rx, ry]
  };
  const mirrorHands = (h) => Object.fromEntries(Object.entries(h).map(([k, p]) => [k, mx(p)]));
  return {
    down:  { hands: downHands,              back: { grip: downBack },      walkBob: NO_BOB },
    right: { hands: rightHands,             back: { grip: rightBack },     walkBob: NO_BOB },
    left:  { hands: mirrorHands(rightHands), back: { grip: mx(rightBack) }, walkBob: NO_BOB },
    up:    { hands: mirrorHands(downHands),  back: { grip: mx(downBack) },  walkBob: NO_BOB }
  };
}

export const PAINTED_RIGS = {
  // Cavaleiro (player-sheet.png): palma [16,44] frente, [28,45] direita, costas [19,27] / [24,28]
  player: makeSkinRig({ downHand: [16, 44], rightHand: [28, 45], downBack: [19, 27], rightBack: [24, 28] }),
  // Heroína (player-female-sheet.png): palma [16,41] frente, [29,42] direita, costas [19,25] / [25,26]
  'player-female': makeSkinRig({ downHand: [16, 41], rightHand: [29, 42], downBack: [19, 25], rightBack: [25, 26] }),
  // Espadachim (player-swordsman-sheet.png): palma [17,44] frente, [27,44] direita, costas [20,25] / [24,25]
  'player-swordsman': makeSkinRig({ downHand: [17, 44], rightHand: [27, 44], downBack: [20, 25], rightBack: [24, 25] }),
  // Guerreiras (vinho/azul/verde/negra): palma [16,43] frente, [29,43] direita, costas [19,26] / [25,26]
  'player-warrior': makeSkinRig({ downHand: [16, 43], rightHand: [29, 43], downBack: [19, 26], rightBack: [25, 26] })
};
