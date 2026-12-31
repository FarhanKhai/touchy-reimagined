// Shared game constants for LAB MELTDOWN (Touchy Reimagined)
// 1-4 Player 2.5D Double Edged-style Arena Shooter + Dynamic Touchy JS Keypad

export const GAME_WIDTH = 480;
export const GAME_HEIGHT = 270;
export const GRAVITY = 880;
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

export const WEAPONS = {
  blaster: {
    id: 'blaster',
    label: 'PULSE BLASTER',
    short: 'PLS',
    color: '#fef08a',
    ammo: Infinity,
    cooldown: 0.22,
    speed: 330,
    damage: 1,
    pellets: 1,
    spread: 0.03,
    size: 4,
    pierce: false,
    bounce: 0,
    explosive: 0,
    life: 1.05,
    shake: 1.1,
  },
  shotgun: {
    id: 'shotgun',
    label: 'PACKET SHOTGUN',
    short: 'PKT',
    color: '#fb923c',
    ammo: 22,
    cooldown: 0.46,
    speed: 340,
    damage: 1,
    pellets: 5,
    spread: 0.36,
    size: 3.5,
    pierce: false,
    bounce: 0,
    explosive: 0,
    life: 0.46,
    shake: 3.6,
  },
  laser: {
    id: 'laser',
    label: 'FIBER LASER',
    short: 'FBR',
    color: '#22d3ee',
    ammo: 18,
    cooldown: 0.33,
    speed: 520,
    damage: 3,
    pellets: 1,
    spread: 0,
    size: 5,
    pierce: true,
    bounce: 0,
    explosive: 0,
    life: 0.65,
    shake: 2.8,
  },
  emp: {
    id: 'emp',
    label: 'EMP LAUNCHER',
    short: 'EMP',
    color: '#a78bfa',
    ammo: 12,
    cooldown: 0.56,
    speed: 250,
    damage: 4,
    pellets: 1,
    spread: 0.02,
    size: 6,
    pierce: false,
    bounce: 0,
    explosive: 52,
    life: 1.4,
    shake: 5.0,
  },
  sawdisc: {
    id: 'sawdisc',
    label: 'FORK-BOMB DISC',
    short: 'FRK',
    color: '#34d399',
    ammo: 16,
    cooldown: 0.36,
    speed: 285,
    damage: 2,
    pellets: 1,
    spread: 0.04,
    size: 6.5,
    pierce: true,
    bounce: 4,
    explosive: 0,
    life: 2.1,
    shake: 2.0,
  },
};

export const CRATE_WEAPON_POOL = ['shotgun', 'laser', 'emp', 'sawdisc'];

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

// 10-Stage Campus Lab Meltdown Campaign
export const STAGES = [
  {
    stage: 1,
    name: 'INFORMATICS LOBBY',
    subtitle: 'Rogue AI escaped the server room! Blast bugs & throw crates [A].',
    theme: { wallTop: '#0b1324', wallBot: '#162544', floorA: '#1e293b', floorB: '#253349', trim: '#38bdf8' },
    enemies: ['slime', 'slime', 'slime', 'bot', 'slime'],
    throwables: ['crate', 'crate'],
    puzzleId: null,
  },
  {
    stage: 2,
    name: 'PC LAB CLUSTER',
    subtitle: 'Watch for Syntax Drones! Grab glowing IT weapon crates.',
    theme: { wallTop: '#0f172a', wallBot: '#1e293b', floorA: '#1c2a3a', floorB: '#223447', trim: '#22d3ee' },
    enemies: ['slime', 'bot', 'drone', 'slime', 'bot', 'drone'],
    throwables: ['crate', 'emp_core'],
    puzzleId: null,
  },
  {
    stage: 3,
    name: 'GIT SERVER BAY',
    subtitle: 'JS TERMINAL DETECTED! Walk up & press [A] to hack on your phone!',
    theme: { wallTop: '#140f2e', wallBot: '#24184d', floorA: '#231b42', floorB: '#2c2252', trim: '#c084fc' },
    enemies: ['bot', 'drone', 'slime', 'bot', 'drone', 'slime'],
    throwables: ['crate', 'emp_core'],
    puzzleId: 'stage3_gate',
  },
  {
    stage: 4,
    name: 'COOLING CORRIDOR',
    subtitle: 'Armored Chargers incoming! Jump [B] over rushes & throw EMP cores.',
    theme: { wallTop: '#091f1d', wallBot: '#11332f', floorA: '#173834', floorB: '#1d4540', trim: '#34d399' },
    enemies: ['charger', 'bot', 'slime', 'charger', 'drone', 'bot', 'slime'],
    throwables: ['emp_core', 'crate', 'emp_core'],
    puzzleId: null,
  },
  {
    stage: 5,
    name: 'FIREWALL GATE',
    subtitle: 'MINI-BOSS! Throw Overload Cores [A] or hack Terminal to drop its shield!',
    theme: { wallTop: '#260b16', wallBot: '#3f1024', floorA: '#351422', floorB: '#42192a', trim: '#fb7185' },
    enemies: [],
    throwables: ['emp_core'],
    boss: 'firewall_sentinel',
    puzzleId: 'stage5_firewall',
  },
  {
    stage: 6,
    name: 'CLOUD RACK ALPHA',
    subtitle: 'Firewall breached! Ascending into the cloud cluster.',
    theme: { wallTop: '#0c1b2e', wallBot: '#152e4d', floorA: '#1b314a', floorB: '#213c59', trim: '#60a5fa' },
    enemies: ['drone', 'drone', 'bot', 'charger', 'slime', 'drone', 'bot'],
    throwables: ['crate', 'emp_core', 'crate'],
    puzzleId: null,
  },
  {
    stage: 7,
    name: 'DATABASE VAULT',
    subtitle: 'Corrupted SQL daemons everywhere! Use EMP cores for heavy stun.',
    theme: { wallTop: '#1f160d', wallBot: '#362414', floorA: '#33261b', floorB: '#403022', trim: '#fbbf24' },
    enemies: ['charger', 'charger', 'bot', 'bot', 'drone', 'slime', 'drone', 'bot'],
    throwables: ['emp_core', 'emp_core', 'crate'],
    puzzleId: null,
  },
  {
    stage: 8,
    name: 'KERNEL GATEWAY',
    subtitle: 'Hack the Kernel Console [A] to shut down the enemy shield loop!',
    theme: { wallTop: '#190d29', wallBot: '#2e164a', floorA: '#29173d', floorB: '#331d4d', trim: '#e879f9' },
    enemies: ['bot', 'charger', 'drone', 'bot', 'charger', 'drone', 'slime'],
    throwables: ['emp_core', 'crate'],
    puzzleId: 'stage8_spawner',
  },
  {
    stage: 9,
    name: 'MAINFRAME BRIDGE',
    subtitle: 'Final gauntlet before the AI Core! Keep teammates revived [A]!',
    theme: { wallTop: '#1c1118', wallBot: '#331a29', floorA: '#2e1c28', floorB: '#3b2433', trim: '#f472b6' },
    enemies: ['charger', 'drone', 'bot', 'charger', 'drone', 'bot', 'charger', 'slime', 'drone'],
    throwables: ['emp_core', 'crate', 'emp_core'],
    puzzleId: null,
  },
  {
    stage: 10,
    name: 'THE MAINFRAME CORE',
    subtitle: 'FINAL BOSS! Jump shockwaves [B], throw cores [A], & hack the root terminal!',
    theme: { wallTop: '#24070e', wallBot: '#420c19', floorA: '#330d16', floorB: '#42121d', trim: '#f43f5e' },
    enemies: [],
    throwables: ['emp_core'],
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
