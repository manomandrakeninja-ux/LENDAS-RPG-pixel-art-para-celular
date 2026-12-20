import { inValley } from './worldRegions.js';
export const SPAWN_ZONES = {
  field: {
    name: 'Campinas',
    rect: { ...inValley(900, 680), width: 1080, height: 820 },
    enemies: {
      day: ['slime', 'boar'],
      night: ['skeleton', 'ghost']
    }
  },
  forest: {
    name: 'Floresta densa',
    rect: { ...inValley(90, 90), width: 1120, height: 980 },
    enemies: {
      day: ['slime', 'wolf'],
      night: ['werewolf', 'spider']
    }
  },
  quarry: {
    name: 'Pedreira',
    rect: { ...inValley(1740, 430), width: 1040, height: 920 },
    enemies: {
      day: ['boar', 'wolf', 'bandit'],
      night: ['skeleton', 'werewolf']
    }
  },
  mine: {
    name: 'Mina de Ferro',
    rect: { ...inValley(2110, 510), width: 540, height: 500 },
    enemies: {
      day: ['boar', 'boar', 'wolf'],
      night: ['werewolf', 'werewolf', 'skeleton']
    }
  },
  swamp: {
    name: 'Pântano',
    rect: { ...inValley(960, 1370), width: 1260, height: 710 },
    enemies: {
      day: ['slime', 'boar'],
      night: ['ghost', 'spider']
    }
  }
};

export const SPAWN_ZONE_NAMES = Object.keys(SPAWN_ZONES);
