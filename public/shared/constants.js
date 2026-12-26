// Shared game constants, weapon definitions, floor themes, and protocol types.
// Used by both the desktop game host and the phone controller app.

export const GAME_WIDTH = 480;
export const GAME_HEIGHT = 270;
export const GRAVITY = 860;
export const TILE_SIZE = 16;

export const PLAYER_COLORS = {
  1: {
    name: 'P1',
    primary: '#38bdf8',
    dark: '#0284c7',
    visor: '#fef08a',
    cape: '#0ea5e9',
    glow: 'rgba(56, 189, 248, 0.45)',
  },
  2: {
    name: 'P2',
    primary: '#fb7185',
    dark: '#be123c',
    visor: '#a7f3d0',
    cape: '#f43f5e',
    glow: 'rgba(251, 113, 133, 0.45)',
  },
};

export const WEAPONS = {
  blaster: {
    id: 'blaster',
    label: 'BLASTER',
    short: 'BLS',
    color: '#fef08a',
    ammo: Infinity,
    cooldown: 0.21,
    speed: 330,
    damage: 1,
    pellets: 1,
    spread: 0.03,
    size: 4,
    pierce: false,
    bounce: 0,
    explosive: 0,
    life: 1.2,
    shake: 1.2,
  },
  smg: {
    id: 'smg',
    label: 'RAPID SMG',
    short: 'SMG',
    color: '#fbbf24',
    ammo: 65,
    cooldown: 0.085,
    speed: 370,
    damage: 1,
    pellets: 1,
    spread: 0.14,
    size: 3,
    pierce: false,
    bounce: 0,
    explosive: 0,
    life: 0.95,
    shake: 1.4,
  },
  shotgun: {
    id: 'shotgun',
    label: 'SHOTGUN',
    short: 'SHG',
    color: '#fb923c',
    ammo: 20,
    cooldown: 0.46,
    speed: 340,
    damage: 1,
    pellets: 5,
    spread: 0.34,
    size: 3.5,
    pierce: false,
    bounce: 0,
    explosive: 0,
    life: 0.48,
    shake: 3.8,
  },
  laser: {
    id: 'laser',
    label: 'HYPER LASER',
    short: 'LSR',
    color: '#22d3ee',
    ammo: 18,
    cooldown: 0.34,
    speed: 560,
    damage: 3,
    pellets: 1,
    spread: 0,
    size: 5,
    pierce: true,
    bounce: 0,
    explosive: 0,
    life: 0.65,
    shake: 3.0,
  },
  rocket: {
    id: 'rocket',
    label: 'ROCKET',
    short: 'RKT',
    color: '#f87171',
    ammo: 12,
    cooldown: 0.56,
    speed: 245,
    damage: 4,
    pellets: 1,
    spread: 0.02,
    size: 6,
    pierce: false,
    bounce: 0,
    explosive: 46,
    life: 1.6,
    shake: 5.5,
  },
  sawblade: {
    id: 'sawblade',
    label: 'SAWBLADE',
    short: 'SAW',
    color: '#e2e8f0',
    ammo: 18,
    cooldown: 0.36,
    speed: 290,
    damage: 2,
    pellets: 1,
    spread: 0.05,
    size: 6.5,
    pierce: true,
    bounce: 4,
    explosive: 0,
    life: 2.2,
    shake: 2.2,
  },
  flame: {
    id: 'flame',
    label: 'FLAMETHROWER',
    short: 'FLM',
    color: '#f97316',
    ammo: 75,
    cooldown: 0.06,
    speed: 200,
    damage: 0.75,
    pellets: 2,
    spread: 0.28,
    size: 5,
    pierce: true,
    bounce: 0,
    explosive: 0,
    life: 0.34,
    shake: 0.9,
  },
};

export const CRATE_WEAPON_POOL = ['smg', 'shotgun', 'laser', 'rocket', 'sawblade', 'flame'];

export const FLOOR_THEMES = [
  { name: 'LOBBY LEVEL', bgTop: '#0f172a', bgBot: '#1e293b', wall: '#334155', trim: '#38bdf8', plat: '#475569', platTop: '#38bdf8' },
  { name: 'FOUNDRY WING', bgTop: '#1c1917', bgBot: '#292524', wall: '#44403c', trim: '#f59e0b', plat: '#57534e', platTop: '#fbbf24' },
  { name: 'NEON LABS', bgTop: '#170f2e', bgBot: '#261447', wall: '#3b2468', trim: '#c084fc', plat: '#4c1d95', platTop: '#e879f9' },
  { name: 'BIO-VAULT', bgTop: '#0b221a', bgBot: '#133529', wall: '#1f4d3d', trim: '#34d399', plat: '#25634d', platTop: '#4ade80' },
  { name: 'BOSS PENTHOUSE', bgTop: '#2a0a14', bgBot: '#450a1e', wall: '#6b122c', trim: '#fb7185', plat: '#7f1d1d', platTop: '#f43f5e' },
];

export function getThemeForFloor(floor) {
  if (floor % 5 === 0) return FLOOR_THEMES[4];
  return FLOOR_THEMES[(floor - 1) % 4];
}

export function createEmptyInput() {
  return {
    left: false,
    right: false,
    up: false,
    down: false,
    jump: false,
    shoot: false,
    dash: false,
    start: false,
  };
}
