// Shared game constants for LAB MELTDOWN (Touchy Reimagined)
// 1-4 Player 2.5D Double Edged-style Melee Beat-'em-up + Dynamic Touchy JS Keypad

export const GAME_WIDTH = 480;
export const GAME_HEIGHT = 270;
export const GRAVITY = 860;
export const MAX_PLAYERS = 4;
export const PLAYER_MAX_HP = 5;
export const MAX_STAGE = 10;

// 2.5D Walkable Floor Plane Bounds
export const ARENA_X_MIN = 24;
export const ARENA_X_MAX = 456;
export const ARENA_Z_MIN = 96;
export const ARENA_Z_MAX = 248;

export const PLAYER_COLORS = {
  1: {
    name: 'P1',
    primary: '#38bdf8',
    dark: '#0284c7',
    visor: '#fef08a',
    accent: '#0ea5e9',
    glow: 'rgba(56, 189, 248, 0.45)',
  },
  2: {
    name: 'P2',
    primary: '#fb7185',
    dark: '#be123c',
    visor: '#a7f3d0',
    accent: '#f43f5e',
    glow: 'rgba(251, 113, 133, 0.45)',
  },
  3: {
    name: 'P3',
    primary: '#4ade80',
    dark: '#15803d',
    visor: '#fef08a',
    accent: '#22c55e',
    glow: 'rgba(74, 222, 128, 0.45)',
  },
  4: {
    name: 'P4',
    primary: '#fbbf24',
    dark: '#b45309',
    visor: '#e0f2fe',
    accent: '#f59e0b',
    glow: 'rgba(251, 191, 36, 0.45)',
  },
};

// Primary combat is Double Edged-style Melee (Cyber-Blade); rare pickups grant limited-ammo guns (zero ricochet clutter!)
export const WEAPONS = {
  melee: {
    id: 'melee',
    label: 'CYBER BLADE',
    short: 'BLD',
    color: '#38bdf8',
    ammo: Infinity,
    melee: true,
  },
  shotgun: {
    id: 'shotgun',
    label: 'PACKET SHOTGUN',
    short: 'SHG',
    color: '#fb923c',
    ammo: 8,
    cooldown: 0.48,
    speed: 310,
    damage: 2,
    pellets: 3,
    spread: 0.24,
    size: 4,
    pierce: false,
    explosive: 0,
    life: 0.45,
    shake: 3.2,
  },
  laser: {
    id: 'laser',
    label: 'FIBER LASER',
    short: 'LSR',
    color: '#22d3ee',
    ammo: 10,
    cooldown: 0.38,
    speed: 440,
    damage: 3,
    pellets: 1,
    spread: 0,
    size: 5,
    pierce: true,
    explosive: 0,
    life: 0.6,
    shake: 2.5,
  },
  emp: {
    id: 'emp',
    label: 'EMP CANNON',
    short: 'EMP',
    color: '#a78bfa',
    ammo: 6,
    cooldown: 0.58,
    speed: 230,
    damage: 4,
    pellets: 1,
    spread: 0,
    size: 6,
    pierce: false,
    explosive: 50,
    life: 1.1,
    shake: 4.5,
  },
};

export const CRATE_WEAPON_POOL = ['shotgun', 'laser', 'emp'];

// Simple Informatics / JS snippets for the Touchy JS Keypad
export const JS_PUZZLES = {
  stage3_gate: {
    id: 'stage3_gate',
    title: 'GIT BAY TERMINAL',
    prompt: 'Disable the armored turret barrier:',
    hint: 'turret.disable();',
    answer: ['turret', '.disable()', ';'],
    tokens: ['turret', '.disable()', ';', 'console', '.log()', 'null'],
  },
  stage5_firewall: {
    id: 'stage5_firewall',
    title: 'FIREWALL OVERRIDE',
    prompt: 'Drop FIREWALL SENTINEL shield:',
    hint: 'firewall.off();',
    answer: ['firewall', '.off()', ';'],
    tokens: ['firewall', '.off()', ';', 'shield', '.boost()', 'break'],
  },
  stage8_spawner: {
    id: 'stage8_spawner',
    title: 'KERNEL CONSOLE',
    prompt: 'Kill the reinforcement spawner:',
    hint: 'spawner.kill();',
    answer: ['spawner', '.kill()', ';'],
    tokens: ['spawner', '.kill()', ';', 'while', '.loop()', 'true'],
  },
  stage10_nerf: {
    id: 'stage10_nerf',
    title: 'MAINFRAME ACCESS',
    prompt: 'Weaken MAINFRAME OVERLORD armor:',
    hint: 'boss.nerf();',
    answer: ['boss', '.nerf()', ';'],
    tokens: ['boss', '.nerf()', ';', 'player', '.buff()', 'throw'],
  },
  stage10_shutdown: {
    id: 'stage10_shutdown',
    title: 'ROOT SHUTDOWN',
    prompt: 'Execute final mainframe shutdown:',
    hint: 'system.shutdown();',
    answer: ['system', '.shutdown()', ';'],
    tokens: ['system', '.shutdown()', ';', 'kernel', '.reboot()', 'void'],
  },
};

// 10-Stage Campus Lab Meltdown Campaign with 5 distinct environments
export const STAGES = [
  {
    stage: 1,
    name: 'INFORMATICS LOBBY',
    env: 'lobby',
    subtitle: 'Melee combo [A], Jump Slam [B -> A], and throw crates [A]!',
    theme: { wallTop: '#0b1324', wallBot: '#182b4d', floorA: '#1e293b', floorB: '#26354d', trim: '#38bdf8' },
    enemies: ['slime', 'slime', 'bot', 'slime'],
    throwables: ['crate', 'crate'],
    hazards: [],
    puzzleId: null,
  },
  {
    stage: 2,
    name: 'PC LAB CLUSTER',
    env: 'pclab',
    subtitle: 'Watch for attack flashes (!). Grab rare weapon crates!',
    theme: { wallTop: '#0f172a', wallBot: '#1e293b', floorA: '#1c2a3a', floorB: '#24364a', trim: '#22d3ee' },
    enemies: ['slime', 'bot', 'drone', 'slime', 'bot'],
    throwables: ['crate', 'emp_core'],
    hazards: [],
    puzzleId: null,
  },
  {
    stage: 3,
    name: 'GIT SERVER BAY',
    env: 'serverbay',
    subtitle: 'Walk up to the JS Terminal & press [A] to hack on your phone!',
    theme: { wallTop: '#140f2e', wallBot: '#24184d', floorA: '#231b42', floorB: '#2d2354', trim: '#c084fc' },
    enemies: ['bot', 'drone', 'slime', 'bot', 'slime'],
    throwables: ['crate', 'emp_core'],
    hazards: [],
    puzzleId: 'stage3_gate',
  },
  {
    stage: 4,
    name: 'CAMPUS HALLWAY',
    env: 'hallway',
    subtitle: 'Jump [B] over exposed electric cables & Jump-Slam [B -> A] chargers!',
    theme: { wallTop: '#091f1d', wallBot: '#133a35', floorA: '#173834', floorB: '#1f4a44', trim: '#34d399' },
    enemies: ['charger', 'bot', 'slime', 'charger', 'drone'],
    throwables: ['emp_core', 'crate'],
    hazards: [{ x: 240, z: 172, w: 18, h: 120 }],
    puzzleId: null,
  },
  {
    stage: 5,
    name: 'FIREWALL GATE',
    env: 'boss_core',
    subtitle: 'MINI-BOSS! Throw Overload Cores [A] or hack Terminal to drop its shield!',
    theme: { wallTop: '#260b16', wallBot: '#3f1024', floorA: '#351422', floorB: '#42192a', trim: '#fb7185' },
    enemies: [],
    throwables: ['emp_core'],
    hazards: [],
    boss: 'firewall_sentinel',
    puzzleId: 'stage5_firewall',
  },
  {
    stage: 6,
    name: 'CLOUD ATRIUM',
    env: 'lobby',
    subtitle: 'Firewall breached! Clear the upper atrium squad.',
    theme: { wallTop: '#0c1b2e', wallBot: '#173457', floorA: '#1b314a', floorB: '#223e5e', trim: '#60a5fa' },
    enemies: ['drone', 'bot', 'charger', 'slime', 'drone', 'bot'],
    throwables: ['crate', 'emp_core'],
    hazards: [],
    puzzleId: null,
  },
  {
    stage: 7,
    name: 'DATABASE LAB',
    env: 'pclab',
    subtitle: 'Jump over live cables [B] and use EMP cores to stun heavy bots!',
    theme: { wallTop: '#1f160d', wallBot: '#382514', floorA: '#33261b', floorB: '#423123', trim: '#fbbf24' },
    enemies: ['charger', 'bot', 'drone', 'charger', 'slime', 'bot'],
    throwables: ['emp_core', 'emp_core'],
    hazards: [{ x: 185, z: 172, w: 16, h: 110 }, { x: 305, z: 172, w: 16, h: 110 }],
    puzzleId: null,
  },
  {
    stage: 8,
    name: 'KERNEL GATEWAY',
    env: 'serverbay',
    subtitle: 'Hack the Kernel Console [A] to shut down enemy reinforcements!',
    theme: { wallTop: '#190d29', wallBot: '#2e164a', floorA: '#29173d', floorB: '#351f4f', trim: '#e879f9' },
    enemies: ['bot', 'charger', 'drone', 'bot', 'charger', 'slime'],
    throwables: ['emp_core', 'crate'],
    hazards: [],
    puzzleId: 'stage8_spawner',
  },
  {
    stage: 9,
    name: 'MAINFRAME CORRIDOR',
    env: 'hallway',
    subtitle: 'Final hallway before the AI Core! Keep teammates revived [A]!',
    theme: { wallTop: '#1c1118', wallBot: '#361b2b', floorA: '#2e1c28', floorB: '#3d2535', trim: '#f472b6' },
    enemies: ['charger', 'drone', 'bot', 'charger', 'drone', 'bot', 'slime'],
    throwables: ['emp_core', 'crate', 'emp_core'],
    hazards: [{ x: 245, z: 172, w: 18, h: 120 }],
    puzzleId: null,
  },
  {
    stage: 10,
    name: 'THE MAINFRAME CORE',
    env: 'boss_core',
    subtitle: 'FINAL BOSS! Jump shockwaves [B], Slam [B -> A], throw cores & hack root!',
    theme: { wallTop: '#24070e', wallBot: '#420c19', floorA: '#330d16', floorB: '#42121d', trim: '#f43f5e' },
    enemies: [],
    throwables: ['emp_core'],
    hazards: [],
    boss: 'mainframe_overlord',
    puzzleId: 'stage10_nerf',
  },
];

export function getStageConfig(stageNum) {
  const idx = Math.max(0, Math.min(STAGES.length - 1, (stageNum || 1) - 1));
  return STAGES[idx];
}

export function createEmptyInput() {
  return {
    left: false,
    right: false,
    up: false,
    down: false,
    a: false,
    b: false,
    start: false,
  };
}
