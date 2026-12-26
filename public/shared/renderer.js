// Shared crisp pixel-art Canvas 2D renderer for TOWER MUST DIE.
// Runs identically on the PC web game host AND on the phone's lightweight Mirror mode!

import { GAME_WIDTH, GAME_HEIGHT, PLAYER_COLORS, WEAPONS, getThemeForFloor } from './constants.js';

function drawPixelRect(ctx, x, y, w, h, color) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

function drawBackground(ctx, state, theme) {
  // Gradient tower wall backdrop
  const grad = ctx.createLinearGradient(0, 0, 0, GAME_HEIGHT);
  grad.addColorStop(0, theme.bgTop);
  grad.addColorStop(1, theme.bgBot);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

  // Parallax city skyline strip through high corporate windows
  const winY = 34;
  const winH = 54;
  drawPixelRect(ctx, 24, winY, GAME_WIDTH - 48, winH, '#070b14');

  // Distant neon city silhouettes scrolling downward slightly on elevator climb
  const scrollY = (state.floor * 9 + (state.phase === 'elevator' ? (1 - state.elevatorProgress) * 40 : 0)) % 24;
  ctx.save();
  ctx.beginPath();
  ctx.rect(24, winY, GAME_WIDTH - 48, winH);
  ctx.clip();
  for (let i = 0; i < 16; i++) {
    const bx = 26 + i * 28;
    const bh = 20 + ((i * 19 + state.floor * 7) % 30);
    drawPixelRect(ctx, bx, winY + winH - bh + scrollY * 0.25, 22, bh + 12, '#131d33');
    // Tiny lit building windows
    ctx.fillStyle = i % 3 === 0 ? theme.trim : '#fef08a';
    ctx.globalAlpha = 0.35;
    for (let wy = winY + winH - bh + 5; wy < winY + winH - 3; wy += 7) {
      ctx.fillRect(bx + 4, wy, 3, 3);
      ctx.fillRect(bx + 12, wy, 3, 3);
    }
    ctx.globalAlpha = 1;
  }
  // Window glass mullions
  ctx.fillStyle = 'rgba(255,255,255,0.06)';
  for (let x = 24; x < GAME_WIDTH - 24; x += 54) {
    ctx.fillRect(x, winY, 4, winH);
  }
  ctx.restore();

  // Corporate wall paneling lines
  ctx.fillStyle = 'rgba(255,255,255,0.04)';
  for (let x = 32; x < GAME_WIDTH - 32; x += 64) {
    ctx.fillRect(x, 0, 2, GAME_HEIGHT);
  }
  ctx.fillRect(16, 94, GAME_WIDTH - 32, 2);

  // Center Elevator Shaft (classic Nitrome Must Die landmark!)
  const ex = GAME_WIDTH / 2 - 34;
  const ey = 148;
  const ew = 68;
  const eh = 104;
  drawPixelRect(ctx, ex - 4, ey - 16, ew + 8, eh + 16, theme.wall);
  drawPixelRect(ctx, ex, ey, ew, eh, '#090d16');

  // Elevator floor number marquee
  drawPixelRect(ctx, ex + 8, ey - 12, ew - 16, 10, '#020617');
  ctx.fillStyle = state.floor % 5 === 0 ? '#fb7185' : theme.trim;
  ctx.font = 'bold 8px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const label = state.floor % 5 === 0 ? `BOSS F${String(state.floor).padStart(2, '0')}` : `FLOOR ${String(state.floor).padStart(2, '0')}`;
  ctx.fillText(label, GAME_WIDTH / 2, ey - 7);

  // Sliding elevator doors (open during gameplay, close during elevator transition)
  const doorOpen = state.phase === 'elevator' ? Math.max(0, 1 - state.elevatorProgress * 1.4) : 1;
  const doorW = Math.round((ew / 2) * (1 - doorOpen * 0.72));
  drawPixelRect(ctx, ex + 1, ey + 1, doorW, eh - 1, '#334155');
  drawPixelRect(ctx, ex + ew - doorW - 1, ey + 1, doorW, eh - 1, '#334155');
  drawPixelRect(ctx, ex + doorW, ey + 1, 2, eh - 1, theme.trim);
  drawPixelRect(ctx, ex + ew - doorW - 2, ey + 1, 2, eh - 1, theme.trim);

  // Ceiling Enemy Spawn Chutes
  const chutes = [88, 240, 392];
  for (const cx of chutes) {
    drawPixelRect(ctx, cx - 16, 14, 32, 8, '#1e293b');
    drawPixelRect(ctx, cx - 12, 19, 24, 3, state.spawnFlash > 0 ? '#f43f5e' : '#0f172a');
  }
}

function drawArenaGeometry(ctx, state, theme) {
  // Solid outer tower walls & floor/ceiling
  drawPixelRect(ctx, 0, 0, GAME_WIDTH, 16, theme.wall);
  drawPixelRect(ctx, 0, GAME_HEIGHT - 18, GAME_WIDTH, 18, theme.wall);
  drawPixelRect(ctx, 0, 0, 16, GAME_HEIGHT, theme.wall);
  drawPixelRect(ctx, GAME_WIDTH - 16, 0, 16, GAME_HEIGHT, theme.wall);

  // Bright top/inner hazard trim lines
  drawPixelRect(ctx, 16, GAME_HEIGHT - 18, GAME_WIDTH - 32, 3, theme.platTop);
  drawPixelRect(ctx, 16, 14, GAME_WIDTH - 32, 2, theme.trim);
  drawPixelRect(ctx, 14, 16, 2, GAME_HEIGHT - 34, theme.trim);
  drawPixelRect(ctx, GAME_WIDTH - 16, 16, 2, GAME_HEIGHT - 34, theme.trim);

  // Jump-through Platforms
  for (const p of state.platforms) {
    drawPixelRect(ctx, p.x, p.y, p.w, p.h, theme.plat);
    drawPixelRect(ctx, p.x, p.y, p.w, 3, theme.platTop);
    // Rivet accents
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    for (let rx = p.x + 6; rx < p.x + p.w - 6; rx += 16) {
      ctx.fillRect(rx, p.y + 5, 2, 2);
    }
  }
}

function drawCrate(ctx, c, time) {
  const bob = Math.sin(time * 6 + c.id) * 2;
  const x = Math.round(c.x);
  const y = Math.round(c.y + bob);
  const wDef = WEAPONS[c.weapon] || WEAPONS.smg;

  // Pulsing glow halo
  ctx.fillStyle = wDef.color;
  ctx.globalAlpha = 0.22 + Math.sin(time * 8) * 0.1;
  ctx.fillRect(x - 3, y - 3, c.w + 6, c.h + 6);
  ctx.globalAlpha = 1;

  // Crate body
  drawPixelRect(ctx, x, y, c.w, c.h, '#0f172a');
  drawPixelRect(ctx, x + 1, y + 1, c.w - 2, c.h - 2, wDef.color);
  drawPixelRect(ctx, x + 3, y + 3, c.w - 6, c.h - 6, '#1e293b');

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 6px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(wDef.short, x + c.w / 2, y + c.h / 2 + 0.5);
}

function drawPlayer(ctx, p, time) {
  if (!p.alive) return;
  const colors = PLAYER_COLORS[p.slot] || PLAYER_COLORS[1];

  // Blink when invulnerable after taking a hit
  if (p.invuln > 0 && Math.floor(time * 24) % 2 === 0 && p.dashTime <= 0) {
    return;
  }

  // Dash ghost trail
  if (p.dashTime > 0) {
    ctx.globalAlpha = 0.35;
    drawPixelRect(ctx, p.x - p.facing * 8, p.y, p.w, p.h, colors.primary);
    ctx.globalAlpha = 0.18;
    drawPixelRect(ctx, p.x - p.facing * 15, p.y, p.w, p.h, colors.primary);
    ctx.globalAlpha = 1;
  }

  const x = Math.round(p.x);
  const y = Math.round(p.y);
  const walkBob = Math.abs(p.vx) > 20 && p.onGround ? Math.sin(time * 22) * 1.5 : 0;

  // Shadow
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.fillRect(x + 1, y + p.h - 1, p.w - 2, 2);

  // Legs
  const stride = Math.abs(p.vx) > 20 && p.onGround ? Math.sin(time * 22) * 2.5 : 0;
  drawPixelRect(ctx, x + 2, y + p.h - 5, 4, 5 + (stride > 0 ? 0 : -1), '#0f172a');
  drawPixelRect(ctx, x + p.w - 6, y + p.h - 5, 4, 5 + (stride < 0 ? 0 : -1), '#0f172a');

  // Torso & hood
  drawPixelRect(ctx, x, y + 4 + walkBob, p.w, p.h - 8, colors.dark);
  drawPixelRect(ctx, x + 1, y + 1 + walkBob, p.w - 2, p.h - 7, colors.primary);

  // Pixel Head / Visor facing aim direction
  const visorX = p.facing > 0 ? x + 5 : x + 1;
  drawPixelRect(ctx, visorX, y + 3 + walkBob, 8, 5, '#0f172a');
  drawPixelRect(ctx, visorX + 1, y + 4 + walkBob, 6, 3, colors.visor);

  // Equipped Weapon Barrel
  const wDef = WEAPONS[p.weapon] || WEAPONS.blaster;
  const gx = p.facing > 0 ? x + p.w - 2 : x - 7;
  const gy = y + 9 + walkBob;
  drawPixelRect(ctx, gx, gy, 9, 4, '#0f172a');
  drawPixelRect(ctx, gx + 1, gy + 1, 7, 2, wDef.color);

  // Tiny P1 / P2 indicator arrow above head
  ctx.fillStyle = colors.primary;
  ctx.font = 'bold 6px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(colors.name, x + p.w / 2, y - 4);
}

function drawEnemy(ctx, e, time) {
  const x = Math.round(e.x);
  const y = Math.round(e.y);
  const flash = e.hitFlash > 0;

  if (e.kind === 'slime') {
    const squash = Math.sin(time * 10 + e.id) * 1.5;
    drawPixelRect(ctx, x - 1, y + squash, e.w + 2, e.h - squash, '#052e16');
    drawPixelRect(ctx, x, y + 1 + squash, e.w, e.h - 2 - squash, flash ? '#ffffff' : '#4ade80');
    drawPixelRect(ctx, x + 2, y + 2 + squash, e.w - 4, 3, flash ? '#ffffff' : '#bbf7d0');
    // Eyes
    const ex = e.facing > 0 ? x + 5 : x + 2;
    drawPixelRect(ctx, ex, y + 5 + squash, 2, 3, '#052e16');
    drawPixelRect(ctx, ex + 4, y + 5 + squash, 2, 3, '#052e16');
  } else if (e.kind === 'bot') {
    drawPixelRect(ctx, x, y, e.w, e.h, '#0f172a');
    drawPixelRect(ctx, x + 1, y + 1, e.w - 2, e.h - 2, flash ? '#ffffff' : '#94a3b8');
    drawPixelRect(ctx, x + 3, y + 4, e.w - 6, 4, '#0f172a');
    drawPixelRect(ctx, x + (e.facing > 0 ? 6 : 4), y + 5, 5, 2, '#f43f5e');
    // Antenna
    drawPixelRect(ctx, x + e.w / 2 - 1, y - 4, 2, 4, '#f43f5e');
  } else if (e.kind === 'drone') {
    const hover = Math.sin(time * 12 + e.id) * 2;
    drawPixelRect(ctx, x, y + hover, e.w, e.h, '#1e1b4b');
    drawPixelRect(ctx, x + 1, y + 1 + hover, e.w - 2, e.h - 2, flash ? '#ffffff' : '#a855f7');
    drawPixelRect(ctx, x + 4, y + 4 + hover, e.w - 8, 4, '#fef08a');
    // Spinning rotors
    const rw = Math.floor(time * 25) % 2 === 0 ? 10 : 6;
    drawPixelRect(ctx, x + e.w / 2 - rw / 2, y - 3 + hover, rw, 2, '#e2e8f0');
  } else if (e.kind === 'charger') {
    drawPixelRect(ctx, x, y, e.w, e.h, '#431407');
    drawPixelRect(ctx, x + 1, y + 1, e.w - 2, e.h - 2, flash ? '#ffffff' : '#ea580c');
    // Horn / Shield front
    const hornX = e.facing > 0 ? x + e.w - 3 : x - 2;
    drawPixelRect(ctx, hornX, y + 3, 5, e.h - 6, '#fde047');
    drawPixelRect(ctx, x + (e.facing > 0 ? 9 : 4), y + 5, 4, 3, '#0f172a');
  } else if (e.kind === 'boss') {
    // MECHA-WARDEN BOSS
    drawPixelRect(ctx, x - 2, y - 2, e.w + 4, e.h + 4, '#1f0910');
    drawPixelRect(ctx, x, y, e.w, e.h, flash ? '#ffffff' : '#be123c');
    drawPixelRect(ctx, x + 4, y + 4, e.w - 8, e.h - 8, flash ? '#ffe4e6' : '#881337');

    // Shoulder cannons
    drawPixelRect(ctx, x - 6, y + 8, 8, 12, '#334155');
    drawPixelRect(ctx, x + e.w - 2, y + 8, 8, 12, '#334155');

    // Glowing reactor core eye
    const eyePulse = 0.7 + Math.sin(time * 14) * 0.3;
    ctx.fillStyle = `rgba(254, 240, 138, ${eyePulse})`;
    ctx.fillRect(x + e.w / 2 - 8, y + 12, 16, 10);
    drawPixelRect(ctx, x + e.w / 2 - 4, y + 14, 8, 6, e.chargeTimer > 0 ? '#22d3ee' : '#f43f5e');

    // Thruster flame under boss
    const flameH = 4 + Math.floor((time * 30) % 5);
    drawPixelRect(ctx, x + 6, y + e.h, 8, flameH, '#fb923c');
    drawPixelRect(ctx, x + e.w - 14, y + e.h, 8, flameH, '#fb923c');

    // Boss laser telegraph warning beam
    if (e.chargeTimer > 0) {
      ctx.fillStyle = 'rgba(34, 211, 238, 0.35)';
      ctx.fillRect(16, y + e.h / 2 - 3, GAME_WIDTH - 32, 6);
    }
  }

  // Mini HP bar above damaged non-boss enemies
  if (e.kind !== 'boss' && e.hp < e.maxHp) {
    const bw = e.w;
    const ratio = Math.max(0, e.hp / e.maxHp);
    drawPixelRect(ctx, x, y - 5, bw, 3, '#0f172a');
    drawPixelRect(ctx, x, y - 5, bw * ratio, 3, '#f43f5e');
  }
}

function drawBullet(ctx, b, time) {
  if (b.weapon === 'laser') {
    drawPixelRect(ctx, b.x - 10, b.y - 2, 20, 4, '#22d3ee');
    drawPixelRect(ctx, b.x - 8, b.y - 1, 16, 2, '#ffffff');
    return;
  }
  if (b.weapon === 'sawblade') {
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(time * 24);
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(-5, -5, 10, 10);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(-2, -2, 4, 4);
    ctx.restore();
    return;
  }
  const s = b.size || 4;
  drawPixelRect(ctx, b.x - s / 2 - 1, b.y - s / 2 - 1, s + 2, s + 2, '#0f172a');
  drawPixelRect(ctx, b.x - s / 2, b.y - s / 2, s, s, b.color || '#fef08a');
}

function drawHud(ctx, state, compactHud) {
  // Compact top bar so it stays crisp on both TV/Desktop AND phone screen mirror!
  ctx.fillStyle = 'rgba(2, 6, 23, 0.72)';
  ctx.fillRect(0, 0, GAME_WIDTH, 15);

  ctx.textBaseline = 'middle';
  ctx.font = 'bold 8px monospace';

  // Left: P1 stats
  const p1 = state.players.find((p) => p.slot === 1);
  if (p1) {
    ctx.textAlign = 'left';
    ctx.fillStyle = PLAYER_COLORS[1].primary;
    ctx.fillText('P1', 6, 8);
    for (let i = 0; i < p1.maxHp; i++) {
      drawPixelRect(ctx, 21 + i * 7, 4, 5, 7, i < p1.hp ? '#38bdf8' : '#1e293b');
    }
    const w1 = WEAPONS[p1.weapon] || WEAPONS.blaster;
    ctx.fillStyle = w1.color;
    const ammoTxt = p1.ammo === null || p1.ammo === Infinity ? '∞' : String(p1.ammo);
    ctx.fillText(`${w1.short}:${ammoTxt}`, 24 + p1.maxHp * 7, 8);
  }

  // Center: Floor + Score
  ctx.textAlign = 'center';
  ctx.fillStyle = '#f8fafc';
  const comboStr = state.combo > 1 ? ` x${state.combo}` : '';
  ctx.fillText(`F${String(state.floor).padStart(2, '0')}  SCORE ${String(state.score).padStart(6, '0')}${comboStr}`, GAME_WIDTH / 2, 8);

  // Right: P2 stats (if active) or remaining hostiles
  const p2 = state.players.find((p) => p.slot === 2);
  ctx.textAlign = 'right';
  if (p2) {
    const w2 = WEAPONS[p2.weapon] || WEAPONS.blaster;
    const ammoTxt = p2.ammo === null || p2.ammo === Infinity ? '∞' : String(p2.ammo);
    ctx.fillStyle = w2.color;
    ctx.fillText(`${w2.short}:${ammoTxt}`, GAME_WIDTH - 26 - p2.maxHp * 7, 8);
    for (let i = 0; i < p2.maxHp; i++) {
      drawPixelRect(ctx, GAME_WIDTH - 22 - (p2.maxHp - i) * 7, 4, 5, 7, i < p2.hp ? '#fb7185' : '#1e293b');
    }
    ctx.fillStyle = PLAYER_COLORS[2].primary;
    ctx.fillText('P2', GAME_WIDTH - 6, 8);
  } else {
    ctx.fillStyle = '#fbbf24';
    ctx.fillText(`HOSTILES: ${state.enemiesLeft}`, GAME_WIDTH - 8, 8);
  }

  // Boss health bar
  if (state.boss) {
    const bx = 90;
    const bw = GAME_WIDTH - 180;
    drawPixelRect(ctx, bx - 2, 20, bw + 4, 11, '#020617');
    const ratio = Math.max(0, state.boss.hp / state.boss.maxHp);
    drawPixelRect(ctx, bx, 22, bw * ratio, 7, '#f43f5e');
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 7px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(state.boss.name, GAME_WIDTH / 2, 26);
  }

  // Phase overlays (Title, Elevator, Paused, Game Over)
  if (state.phase === 'title') {
    ctx.fillStyle = 'rgba(2, 6, 23, 0.68)';
    ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 26px monospace';
    ctx.fillText('TOWER MUST DIE', GAME_WIDTH / 2, 92);

    ctx.fillStyle = '#fb7185';
    ctx.font = 'bold 9px monospace';
    ctx.fillText('NITROME TOUCHY REIMAGINED EDITION', GAME_WIDTH / 2, 112);

    const pulse = 0.55 + Math.sin(state.time * 5) * 0.45;
    ctx.fillStyle = `rgba(254, 240, 138, ${pulse})`;
    ctx.font = 'bold 11px monospace';
    ctx.fillText(
      compactHud ? 'PRESS START OR ✕ TO ASCEND' : 'PRESS ENTER / SPACE OR PHONE START',
      GAME_WIDTH / 2,
      154
    );

    if (!compactHud) {
      ctx.fillStyle = '#cbd5e1';
      ctx.font = '8px monospace';
      ctx.fillText('P1: WASD / ARROWS • SPACE JUMP • J / Z SHOOT • SHIFT DASH', GAME_WIDTH / 2, 186);
      ctx.fillText('SCAN QR CODE OR ENTER ROOM CODE ON PHONE FOR TOUCHY + SCREEN VIEW', GAME_WIDTH / 2, 202);
    }
  } else if (state.phase === 'elevator') {
    ctx.fillStyle = 'rgba(2, 6, 23, 0.52)';
    ctx.fillRect(GAME_WIDTH / 2 - 120, 96, 240, 48);
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2;
    ctx.strokeRect(GAME_WIDTH / 2 - 120, 96, 240, 48);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#fef08a';
    ctx.font = 'bold 14px monospace';
    ctx.fillText(
      state.floor % 5 === 0 ? `FLOOR ${state.floor} — BOSS ALERT!` : `ASCENDING TO FLOOR ${state.floor}`,
      GAME_WIDTH / 2,
      115
    );
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '8px monospace';
    ctx.fillText(getThemeForFloor(state.floor).name, GAME_WIDTH / 2, 132);
  } else if (state.phase === 'gameover') {
    ctx.fillStyle = 'rgba(15, 2, 10, 0.78)';
    ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#fb7185';
    ctx.font = 'bold 24px monospace';
    ctx.fillText('TOWER CLAIMED YOU', GAME_WIDTH / 2, 98);

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 11px monospace';
    ctx.fillText(`REACHED FLOOR ${state.floor}  •  FINAL SCORE ${state.score}`, GAME_WIDTH / 2, 128);

    ctx.fillStyle = '#fef08a';
    ctx.font = 'bold 10px monospace';
    ctx.fillText('PRESS START / ENTER / ✕ TO RETRY', GAME_WIDTH / 2, 166);
  } else if (state.phase === 'paused') {
    ctx.fillStyle = 'rgba(2, 6, 23, 0.65)';
    ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 20px monospace';
    ctx.fillText('PAUSED', GAME_WIDTH / 2, 126);
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '9px monospace';
    ctx.fillText('PRESS START OR P TO RESUME', GAME_WIDTH / 2, 150);
  }
}

/**
 * Renders the full game frame from a pure state snapshot.
 */
export function renderGame(ctx, state, { compactHud = false } = {}) {
  if (!state) return;
  const theme = getThemeForFloor(state.floor || 1);

  ctx.save();
  ctx.imageSmoothingEnabled = false;

  // Screen shake offset
  if (state.shake > 0.2) {
    const sx = (Math.random() - 0.5) * state.shake * 2;
    const sy = (Math.random() - 0.5) * state.shake * 2;
    ctx.translate(Math.round(sx), Math.round(sy));
  }

  drawBackground(ctx, state, theme);
  drawArenaGeometry(ctx, state, theme);

  // Weapon Crates
  for (const crate of state.crates || []) {
    drawCrate(ctx, crate, state.time);
  }

  // Enemies
  for (const enemy of state.enemies || []) {
    drawEnemy(ctx, enemy, state.time);
  }

  // Players
  for (const player of state.players || []) {
    drawPlayer(ctx, player, state.time);
  }

  // Bullets
  for (const bullet of state.bullets || []) {
    drawBullet(ctx, bullet, state.time);
  }

  // Pixel particles
  for (const pt of state.particles || []) {
    ctx.globalAlpha = Math.max(0, Math.min(1, pt.alpha));
    drawPixelRect(ctx, pt.x, pt.y, pt.size, pt.size, pt.color);
  }
  ctx.globalAlpha = 1;

  // Floating weapon/score popups
  ctx.textAlign = 'center';
  ctx.font = 'bold 7px monospace';
  for (const f of state.floaters || []) {
    ctx.globalAlpha = Math.max(0, Math.min(1, f.alpha));
    ctx.fillStyle = '#020617';
    ctx.fillText(f.text, Math.round(f.x) + 1, Math.round(f.y) + 1);
    ctx.fillStyle = f.color || '#fef08a';
    ctx.fillText(f.text, Math.round(f.x), Math.round(f.y));
  }
  ctx.globalAlpha = 1;

  ctx.restore();

  // HUD drawn crisp without screen shake
  drawHud(ctx, state, compactHud);
}
