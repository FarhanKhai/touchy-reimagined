// Crisp 480x270 2.5D Cyber-Pixel Renderer for LAB MELTDOWN
// Features 5 distinct campus environments, Ready-Up Lobby, Melee Slash Arcs,
// Enemy Telegraph Flashes, Jumpable Floor Hazards, and GO -> Exit Door!

import {
  GAME_WIDTH,
  GAME_HEIGHT,
  ARENA_X_MAX,
  ARENA_Z_MIN,
  ARENA_Z_MAX,
  PLAYER_COLORS,
  WEAPONS,
  MAX_STAGE,
} from './constants.js';

function drawShadow(ctx, x, z, rx, ry) {
  ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
  ctx.beginPath();
  ctx.ellipse(x, z + 3, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawWallScenery(ctx, env, th, now) {
  if (env === 'lobby') {
    // Glass campus windows + night skyline + reception desk
    for (let wx = 26; wx < GAME_WIDTH - 40; wx += 92) {
      ctx.fillStyle = '#070e1f';
      ctx.fillRect(wx, 28, 72, 46);
      // City skyline silhouettes
      ctx.fillStyle = '#172554';
      ctx.fillRect(wx + 6, 48, 14, 26);
      ctx.fillRect(wx + 24, 40, 18, 34);
      ctx.fillRect(wx + 46, 52, 20, 22);
      // Window frame
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1;
      ctx.strokeRect(wx + 0.5, 28.5, 71, 45);
    }
    // Campus sign
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(175, 76, 130, 14);
    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 8px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('INFORMATICS LAB', 240, 86);
  } else if (env === 'pclab') {
    // Whiteboard + Rows of glowing PC lab monitors
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(170, 30, 140, 34);
    ctx.strokeStyle = '#64748b';
    ctx.strokeRect(170.5, 30.5, 139, 33);
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 7px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('function debug(ai) {', 240, 44);
    ctx.fillText('  return ai.stop();', 240, 55);

    for (let dx = 22; dx < GAME_WIDTH - 30; dx += 64) {
      // Desk + glowing monitor
      ctx.fillStyle = '#334155';
      ctx.fillRect(dx, 76, 44, 15);
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(dx + 10, 62, 22, 14);
      ctx.fillStyle = ((Math.floor(now / 400) + dx) % 2 === 0) ? '#22d3ee' : '#38bdf8';
      ctx.fillRect(dx + 12, 64, 18, 10);
    }
  } else if (env === 'hallway') {
    // Student lockers + Soda Vending Machine
    for (let lx = 20; lx < 360; lx += 28) {
      ctx.fillStyle = '#1e3a3a';
      ctx.fillRect(lx, 36, 24, 54);
      ctx.strokeStyle = '#34d399';
      ctx.lineWidth = 0.8;
      ctx.strokeRect(lx + 0.5, 36.5, 23, 53);
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(lx + 5, 42, 14, 3);
      ctx.fillRect(lx + 5, 47, 14, 3);
    }
    // Glowing Vending Machine on right
    ctx.fillStyle = '#be123c';
    ctx.fillRect(390, 34, 42, 56);
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(396, 40, 22, 26);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(396, 72, 28, 12);
  } else if (env === 'boss_core') {
    // Giant animated AI Mainframe Core Screen!
    ctx.fillStyle = '#18050d';
    ctx.fillRect(120, 26, 240, 62);
    ctx.strokeStyle = '#f43f5e';
    ctx.lineWidth = 2;
    ctx.strokeRect(120, 26, 240, 62);
    const pulseR = 12 + Math.sin(now / 180) * 5;
    ctx.strokeStyle = 'rgba(244, 63, 94, 0.7)';
    ctx.beginPath();
    ctx.arc(240, 57, pulseR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#fb7185';
    ctx.beginPath();
    ctx.arc(240, 57, 6, 0, Math.PI * 2);
    ctx.fill();
    // Side blast pillars
    ctx.fillStyle = '#2a0a14';
    ctx.fillRect(24, 28, 60, 62);
    ctx.fillRect(396, 28, 60, 62);
  } else {
    // 'serverbay': Tall blinking server racks
    for (let rx = 22; rx < GAME_WIDTH - 24; rx += 56) {
      ctx.fillStyle = 'rgba(6, 10, 20, 0.7)';
      ctx.fillRect(rx, 30, 38, ARENA_Z_MIN - 34);
      ctx.strokeStyle = 'rgba(255,255,255,0.08)';
      ctx.strokeRect(rx + 0.5, 30.5, 37, ARENA_Z_MIN - 35);
      for (let row = 0; row < 4; row++) {
        const blink = ((Math.floor(now / 320) + rx + row) % 3) === 0;
        ctx.fillStyle = blink ? th.trim : 'rgba(148,163,184,0.25)';
        ctx.fillRect(rx + 6, 38 + row * 12, 16, 3);
        ctx.fillStyle = blink ? '#4ade80' : '#ef4444';
        ctx.fillRect(rx + 27, 38 + row * 12, 4, 3);
      }
    }
  }
}

function drawArenaBackground(ctx, state, now) {
  const th = state.theme || {
    wallTop: '#0b1324',
    wallBot: '#182b4d',
    floorA: '#1e293b',
    floorB: '#26354d',
    trim: '#38bdf8',
  };

  // Back wall gradient
  const wallGrad = ctx.createLinearGradient(0, 0, 0, ARENA_Z_MIN);
  wallGrad.addColorStop(0, th.wallTop);
  wallGrad.addColorStop(1, th.wallBot);
  ctx.fillStyle = wallGrad;
  ctx.fillRect(0, 0, GAME_WIDTH, ARENA_Z_MIN);

  drawWallScenery(ctx, state.stageEnv || 'lobby', th, now);

  // Neon baseboard trim
  ctx.fillStyle = th.trim;
  ctx.fillRect(0, ARENA_Z_MIN - 4, GAME_WIDTH, 3);

  // 2.5D Checkered floor
  const tileW = 32;
  const tileH = 19;
  for (let z = ARENA_Z_MIN; z < GAME_HEIGHT; z += tileH) {
    const rowIdx = Math.floor((z - ARENA_Z_MIN) / tileH);
    for (let x = 0; x < GAME_WIDTH; x += tileW) {
      const colIdx = Math.floor(x / tileW);
      ctx.fillStyle = (rowIdx + colIdx) % 2 === 0 ? th.floorA : th.floorB;
      ctx.fillRect(x, z, tileW, tileH);
    }
  }

  // Front safety border
  ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.fillRect(0, ARENA_Z_MAX + 8, GAME_WIDTH, GAME_HEIGHT - ARENA_Z_MAX);
  ctx.fillStyle = th.trim;
  ctx.globalAlpha = 0.45;
  ctx.fillRect(0, ARENA_Z_MAX + 7, GAME_WIDTH, 2);
  ctx.globalAlpha = 1;

  // Draw glowing Right-Wall EXIT DOOR & classic flashing GO -> when stage is cleared!
  if (state.exitOpen) {
    const pulse = 0.55 + 0.45 * Math.sin(now / 140);
    ctx.fillStyle = `rgba(74, 222, 128, ${0.22 + pulse * 0.25})`;
    ctx.fillRect(ARENA_X_MAX - 16, 134, 38, 76);
    ctx.strokeStyle = '#4ade80';
    ctx.lineWidth = 2;
    ctx.strokeRect(ARENA_X_MAX - 16, 134, 36, 76);

    if (Math.floor(now / 260) % 2 === 0) {
      ctx.fillStyle = '#4ade80';
      ctx.font = 'bold 14px monospace';
      ctx.textAlign = 'right';
      ctx.fillText('GO →', ARENA_X_MAX - 20, 176);
    }
  }
}

function drawHazards(ctx, hazards, now) {
  for (const h of hazards || []) {
    const x0 = h.x - h.w / 2;
    const z0 = h.z - h.h / 2;
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(x0, z0, h.w, h.h);
    ctx.strokeStyle = h.active ? '#fef08a' : h.warning ? '#f59e0b' : '#475569';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x0, z0, h.w, h.h);

    if (h.active) {
      // Crackling electric arc (JUMP with B!)
      ctx.strokeStyle = Math.floor(now / 60) % 2 === 0 ? '#38bdf8' : '#fef08a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let y = z0 + 4; y < z0 + h.h - 4; y += 10) {
        const jx = h.x + (Math.random() - 0.5) * (h.w - 4);
        if (y === z0 + 4) ctx.moveTo(jx, y);
        else ctx.lineTo(jx, y);
      }
      ctx.stroke();
    } else if (h.warning && Math.floor(now / 120) % 2 === 0) {
      ctx.fillStyle = '#fbbf24';
      ctx.font = 'bold 8px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('⚡', h.x, h.z);
    }
  }
}

function drawTerminal(ctx, t, now) {
  const pulse = 0.5 + 0.5 * Math.sin(now / 180);
  drawShadow(ctx, t.x, t.z, 13, 5);
  const sx = t.x;
  const sy = t.z;

  ctx.fillStyle = '#334155';
  ctx.fillRect(sx - 10, sy - 14, 20, 14);
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(sx - 12, sy - 26, 24, 15);

  ctx.fillStyle = t.solved ? '#15803d' : t.hackedBySlot ? '#38bdf8' : t.active ? (pulse > 0.5 ? '#a855f7' : '#22d3ee') : '#475569';
  ctx.fillRect(sx - 9, sy - 23, 18, 9);

  ctx.fillStyle = '#020617';
  ctx.font = 'bold 7px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(t.solved ? 'OK' : 'JS', sx, sy - 16);

  if (t.active && !t.solved) {
    const bob = Math.sin(now / 200) * 2;
    ctx.fillStyle = t.hackedBySlot ? '#38bdf8' : '#fef08a';
    ctx.font = 'bold 8px monospace';
    ctx.fillText(t.hackedBySlot ? `P${t.hackedBySlot} HACKING...` : '[A] HACK JS', sx, sy - 31 + bob);
  }
}

function drawThrowable(ctx, o, now) {
  const sx = o.x;
  const sy = o.z - o.y;
  drawShadow(ctx, o.x, o.z, 8, 3.5);

  if (o.kind === 'crate') {
    ctx.fillStyle = '#9a3412';
    ctx.fillRect(sx - 7, sy - 12, 14, 12);
    ctx.fillStyle = '#fb923c';
    ctx.fillRect(sx - 6, sy - 11, 12, 3);
    ctx.strokeStyle = '#fdba74';
    ctx.strokeRect(sx - 6.5, sy - 11.5, 13, 11);
  } else {
    const isOverload = o.kind === 'overload_core';
    const pulse = 0.6 + 0.4 * Math.sin(now / 120);
    ctx.fillStyle = isOverload ? '#0284c7' : '#6d28d9';
    ctx.beginPath();
    ctx.arc(sx, sy - 7, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = isOverload ? `rgba(125,211,252,${pulse})` : `rgba(196,181,253,${pulse})`;
    ctx.beginPath();
    ctx.arc(sx, sy - 7, 4, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawWeaponCrate(ctx, c, now) {
  const bob = Math.sin(now / 180 + c.x) * 2;
  const w = WEAPONS[c.weaponId] || WEAPONS.shotgun;
  drawShadow(ctx, c.x, c.z, 9, 4);
  const sy = c.z - 6 + bob;

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(c.x - 9, sy - 9, 18, 12);
  ctx.strokeStyle = w.color;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(c.x - 8.5, sy - 8.5, 17, 11);
  ctx.fillStyle = w.color;
  ctx.font = 'bold 7px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(w.short, c.x, sy);
}

function drawPlayer(ctx, p, state, now) {
  const col = PLAYER_COLORS[p.slot] || PLAYER_COLORS[1];
  const sx = p.x;
  const sy = p.z - p.y;

  drawShadow(ctx, p.x, p.z, 9, 4);

  if (p.invuln && Math.floor(now / 60) % 2 === 0) return;

  if (p.downed) {
    ctx.strokeStyle = '#fb7185';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(p.x, p.z, 13, 6, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = col.dark;
    ctx.fillRect(sx - 8, sy - 6, 16, 6);
    ctx.fillStyle = '#fef08a';
    ctx.font = 'bold 7px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('[A] REVIVE', sx, sy - 11);
    return;
  }

  // Aerial Jump Slam trail!
  if (p.slamming) {
    ctx.fillStyle = 'rgba(56, 189, 248, 0.45)';
    ctx.beginPath();
    ctx.arc(sx, sy - 10, 14, 0, Math.PI * 2);
    ctx.fill();
  }

  if (p.hacking) {
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(p.x, p.z, 14 + Math.sin(now / 120) * 2, 6, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  const stride = p.anim % 2 === 1 ? 1.5 : 0;
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(sx - 5, sy - 5 - stride, 4, 5);
  ctx.fillRect(sx + 1, sy - 5 + stride, 4, 5);

  ctx.fillStyle = col.dark;
  ctx.fillRect(sx - 6, sy - 15, 12, 11);
  ctx.fillStyle = col.primary;
  ctx.fillRect(sx - 5, sy - 14, 10, 8);

  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(sx - 5, sy - 22, 10, 8);
  ctx.fillStyle = col.visor;
  const vx = p.facing > 0 ? sx - 1 : sx - 5;
  ctx.fillRect(vx, sy - 20, 6, 3);

  // Cyber-Blade Melee Slash Arc OR Pickup Gun OR Carried Object!
  if (p.carrying) {
    drawThrowable(ctx, { kind: p.carrying, x: sx, z: sy - 24, y: 0 }, now);
  } else if (p.swing > 0) {
    const isFinisher = p.swing === 3;
    const arcR = isFinisher ? 26 : 20;
    const arcColor = isFinisher ? '#fef08a' : col.primary;
    ctx.strokeStyle = arcColor;
    ctx.lineWidth = isFinisher ? 4 : 3;
    ctx.beginPath();
    if (p.facing > 0) {
      ctx.arc(sx + 4, sy - 11, arcR, -Math.PI * 0.45, Math.PI * 0.45);
    } else {
      ctx.arc(sx - 4, sy - 11, arcR, Math.PI * 0.55, Math.PI * 1.45);
    }
    ctx.stroke();
  } else if (p.weapon !== 'melee') {
    const w = WEAPONS[p.weapon];
    const gx = sx + p.facing * 8;
    const gy = sy - 11;
    ctx.fillStyle = '#334155';
    ctx.fillRect(gx - 3, gy - 2, 6, 4);
    ctx.fillStyle = w.color;
    ctx.fillRect(gx + p.facing * 3 - 1, gy - 1, 3, 2);
  } else {
    // Held glowing Cyber-Blade at side
    ctx.fillStyle = col.primary;
    ctx.fillRect(sx + p.facing * 7, sy - 14, 3, 10);
  }

  // Player Tag (plus READY badge in Lobby!)
  ctx.font = 'bold 7px monospace';
  ctx.textAlign = 'center';
  if (state.phase === 'lobby') {
    ctx.fillStyle = p.ready ? '#4ade80' : '#fbbf24';
    ctx.fillText(p.ready ? `${col.name} READY ✓` : `${col.name} [A] READY`, sx, sy - 27);
  } else {
    ctx.fillStyle = col.primary;
    ctx.fillText(col.name, sx, sy - (p.carrying ? 38 : 26));
  }
}

function drawEnemy(ctx, e, now) {
  const sx = e.x;
  const sy = e.z - e.y;
  drawShadow(ctx, e.x, e.z, e.r * 0.85, 4);

  const flash = e.flash ? '#ffffff' : e.telegraph && Math.floor(now / 70) % 2 === 0 ? '#fef08a' : null;
  if (e.kind === 'slime') {
    ctx.fillStyle = flash || '#4ade80';
    ctx.beginPath();
    ctx.arc(sx, sy - 7, 8, Math.PI, 0);
    ctx.lineTo(sx + 8, sy);
    ctx.lineTo(sx - 8, sy);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#052e16';
    ctx.fillRect(sx - 4, sy - 7, 2, 3);
    ctx.fillRect(sx + 2, sy - 7, 2, 3);
  } else if (e.kind === 'bot') {
    ctx.fillStyle = flash || '#e11d48';
    ctx.fillRect(sx - 7, sy - 18, 14, 15);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(sx - 5, sy - 15, 10, 5);
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(sx + (e.facing > 0 ? 0 : -4), sy - 14, 4, 3);
  } else if (e.kind === 'drone') {
    ctx.fillStyle = flash || '#f59e0b';
    ctx.beginPath();
    ctx.ellipse(sx, sy - 8, 10, 6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(sx - 4, sy - 10, 8, 4);
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(sx - 1, sy - 9, 2, 2);
  } else if (e.kind === 'charger') {
    ctx.fillStyle = flash || '#94a3b8';
    ctx.fillRect(sx - 10, sy - 20, 20, 18);
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(sx - 6, sy - 16, 12, 4);
  } else if (e.kind === 'turret') {
    ctx.fillStyle = '#4c1d95';
    ctx.fillRect(sx - 11, sy - 20, 22, 20);
    ctx.strokeStyle = '#c084fc';
    ctx.lineWidth = 2;
    ctx.strokeRect(sx - 12, sy - 21, 24, 22);
    ctx.fillStyle = '#e879f9';
    ctx.beginPath();
    ctx.arc(sx, sy - 11, 5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Clear attack telegraph "!" or Stun stars
  ctx.font = 'bold 9px monospace';
  ctx.textAlign = 'center';
  if (e.telegraph) {
    ctx.fillStyle = '#fef08a';
    ctx.fillText('!', sx, sy - 24);
  } else if (e.stun) {
    ctx.fillStyle = '#38bdf8';
    ctx.fillText('✦ STUN', sx, sy - 24);
  }
}

function drawBoss(ctx, b, now) {
  const sx = b.x;
  const sy = b.z - b.y;
  drawShadow(ctx, b.x, b.z, b.r * 1.1, 8);

  const baseColor = b.flash ? '#ffffff' : b.telegraph && Math.floor(now / 70) % 2 === 0 ? '#f59e0b' : b.kind === 'firewall_sentinel' ? '#be123c' : '#7f1d1d';
  const trimColor = b.kind === 'firewall_sentinel' ? '#fb7185' : '#f43f5e';

  ctx.fillStyle = baseColor;
  ctx.fillRect(sx - b.r, sy - b.r * 1.6, b.r * 2, b.r * 1.5);
  ctx.strokeStyle = trimColor;
  ctx.lineWidth = 2;
  ctx.strokeRect(sx - b.r, sy - b.r * 1.6, b.r * 2, b.r * 1.5);

  ctx.fillStyle = '#090d16';
  ctx.fillRect(sx - 15, sy - b.r * 1.25, 30, 10);
  ctx.fillStyle = b.finalShutdown ? '#4ade80' : b.stun ? '#38bdf8' : '#fef08a';
  ctx.fillRect(sx - 8 + Math.sin(now / 150) * 4, sy - b.r * 1.25 + 2, 16, 6);

  if (b.shielded) {
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.9)';
    ctx.fillStyle = 'rgba(56, 189, 248, 0.16)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(sx, sy - b.r * 0.85, b.r + 9 + Math.sin(now / 110) * 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  ctx.font = 'bold 9px monospace';
  ctx.textAlign = 'center';
  if (b.telegraph) {
    ctx.fillStyle = '#fef08a';
    ctx.fillText('⚠ ATTACK!', sx, sy - b.r * 1.85);
  } else if (b.stun) {
    ctx.fillStyle = '#38bdf8';
    ctx.fillText('STUNNED! SLASH IT!', sx, sy - b.r * 1.85);
  } else if (b.finalShutdown) {
    ctx.fillStyle = '#4ade80';
    ctx.fillText('CRITICAL! HACK ROOT TERMINAL!', sx, sy - b.r * 1.85);
  }
}

function drawHUD(ctx, state) {
  ctx.fillStyle = 'rgba(5, 8, 17, 0.82)';
  ctx.fillRect(0, 0, GAME_WIDTH, 24);

  ctx.font = 'bold 9px monospace';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#38bdf8';
  ctx.fillText(state.phase === 'lobby' ? 'READY-UP LOBBY' : `STAGE ${String(state.stage).padStart(2, '0')}/${MAX_STAGE}`, 8, 10);
  ctx.fillStyle = '#cbd5e1';
  ctx.font = '8px monospace';
  ctx.fillText(state.phase === 'lobby' ? 'INFORMATICS CAMPUS' : state.stageName || '', 8, 20);

  const pCount = state.players.length;
  const startX = 162;
  const slotW = pCount > 2 ? 56 : 82;
  state.players.forEach((p, idx) => {
    const col = PLAYER_COLORS[p.slot] || PLAYER_COLORS[1];
    const px = startX + idx * slotW;
    ctx.fillStyle = col.primary;
    ctx.font = 'bold 8px monospace';
    ctx.textAlign = 'left';
    const w = WEAPONS[p.weapon] || WEAPONS.melee;
    ctx.fillText(`${col.name} ${w.short}`, px, 10);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(px, 13, slotW - 10, 5);
    ctx.fillStyle = p.downed ? '#ef4444' : col.primary;
    ctx.fillRect(px, 13, ((slotW - 10) * Math.max(0, p.hp)) / p.maxHp, 5);
  });

  ctx.textAlign = 'right';
  ctx.fillStyle = '#fef08a';
  ctx.font = 'bold 9px monospace';
  ctx.fillText(`${String(state.score).padStart(6, '0')}`, GAME_WIDTH - 8, 10);
  ctx.fillStyle = state.combo > 1 ? '#fb923c' : '#94a3b8';
  ctx.font = '8px monospace';
  ctx.fillText(state.combo > 1 ? `COMBO x${state.combo}` : `LEFT: ${state.enemiesLeft}`, GAME_WIDTH - 8, 20);

  if (state.boss) {
    const bw = 240;
    const bx = (GAME_WIDTH - bw) / 2;
    const by = 28;
    ctx.fillStyle = 'rgba(5, 8, 17, 0.82)';
    ctx.fillRect(bx - 4, by - 2, bw + 8, 18);
    ctx.fillStyle = '#fb7185';
    ctx.font = 'bold 8px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(state.boss.shielded ? `${state.boss.name} [SHIELDED]` : state.boss.name, GAME_WIDTH / 2, by + 6);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(bx, by + 9, bw, 5);
    ctx.fillStyle = state.boss.shielded ? '#38bdf8' : '#f43f5e';
    ctx.fillRect(bx, by + 9, (bw * Math.max(0, state.boss.hp)) / state.boss.maxHp, 5);
  }

  if (state.soloSlowMo) {
    ctx.fillStyle = 'rgba(14, 165, 233, 0.2)';
    ctx.fillRect(0, 24, GAME_WIDTH, GAME_HEIGHT - 24);
    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 9px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('⚡ HACKING TERMINAL — SLOW-MO ACTIVE (CHECK PHONE / KEYPAD) ⚡', GAME_WIDTH / 2, GAME_HEIGHT - 8);
  }
}

function drawOverlay(ctx, title, subtitle, prompt, accent = '#38bdf8') {
  ctx.fillStyle = 'rgba(5, 8, 17, 0.78)';
  ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

  ctx.textAlign = 'center';
  ctx.fillStyle = accent;
  ctx.font = 'bold 21px monospace';
  ctx.fillText(title, GAME_WIDTH / 2, 108);

  ctx.fillStyle = '#e2e8f0';
  ctx.font = '10px monospace';
  ctx.fillText(subtitle, GAME_WIDTH / 2, 132);

  ctx.fillStyle = '#fef08a';
  ctx.font = 'bold 11px monospace';
  ctx.fillText(prompt, GAME_WIDTH / 2, 172);
}

export function renderGame(ctx, state, now = Date.now()) {
  if (!ctx || !state) return;

  ctx.save();
  ctx.imageSmoothingEnabled = false;

  if (state.shake > 0) {
    ctx.translate((Math.random() - 0.5) * state.shake, (Math.random() - 0.5) * state.shake);
  }

  drawArenaBackground(ctx, state, now);
  drawHazards(ctx, state.hazards, now);

  for (const s of state.shockwaves || []) {
    ctx.strokeStyle = s.color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(s.x, s.z, s.r, s.r * 0.45, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  const drawList = [];
  for (const t of state.terminals || []) drawList.push({ z: t.z, fn: () => drawTerminal(ctx, t, now) });
  for (const c of state.crates || []) drawList.push({ z: c.z, fn: () => drawWeaponCrate(ctx, c, now) });
  for (const o of state.throwables || []) drawList.push({ z: o.z, fn: () => drawThrowable(ctx, o, now) });
  for (const p of state.players || []) drawList.push({ z: p.z, fn: () => drawPlayer(ctx, p, state, now) });
  for (const e of state.enemies || []) drawList.push({ z: e.z, fn: () => drawEnemy(ctx, e, now) });
  if (state.boss) drawList.push({ z: state.boss.z, fn: () => drawBoss(ctx, state.boss, now) });

  drawList.sort((a, b) => a.z - b.z);
  for (const item of drawList) item.fn();

  for (const b of state.bullets || []) {
    ctx.fillStyle = b.color;
    ctx.beginPath();
    ctx.arc(b.x, b.z - b.y, b.size * 0.65, 0, Math.PI * 2);
    ctx.fill();
  }

  for (const pt of state.particles || []) {
    ctx.fillStyle = pt.color;
    ctx.fillRect(pt.x - pt.size / 2, pt.z - pt.y - pt.size / 2, pt.size, pt.size);
  }

  ctx.font = 'bold 8px monospace';
  ctx.textAlign = 'center';
  for (const f of state.floaters || []) {
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, f.x, f.y);
  }

  ctx.restore();

  drawHUD(ctx, state);

  // Non-blocking Ready-Up Lobby Banner (players can walk around & test controls underneath!)
  if (state.phase === 'lobby') {
    ctx.fillStyle = 'rgba(5, 8, 17, 0.72)';
    ctx.fillRect(50, 30, GAME_WIDTH - 100, 56);
    ctx.strokeStyle = '#38bdf8';
    ctx.strokeRect(50.5, 30.5, GAME_WIDTH - 101, 55);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 14px monospace';
    ctx.fillText('LAB MELTDOWN — SQUAD READY ROOM', GAME_WIDTH / 2, 48);
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '8px monospace';
    ctx.fillText('Adjust phone view/opacity, test [B] Jump & move, then ALL press [A] READY!', GAME_WIDTH / 2, 62);
    ctx.fillStyle = state.lobbyCountdown > 0 ? '#4ade80' : '#fef08a';
    ctx.font = 'bold 10px monospace';
    const readyCount = state.players.filter((p) => p.ready).length;
    ctx.fillText(
      state.lobbyCountdown > 0
        ? `ALL READY! STARTING IN ${Math.ceil(state.lobbyCountdown)}...`
        : `READY: ${readyCount} / ${state.players.length} PLAYERS`,
      GAME_WIDTH / 2,
      78
    );
  } else if (state.phase === 'stage_clear') {
    ctx.fillStyle = 'rgba(5, 8, 17, 0.72)';
    ctx.fillRect(110, 32, GAME_WIDTH - 220, 32);
    ctx.strokeStyle = '#4ade80';
    ctx.strokeRect(110.5, 32.5, GAME_WIDTH - 221, 31);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#4ade80';
    ctx.font = 'bold 12px monospace';
    ctx.fillText(state.exitOpen ? 'STAGE CLEAR! WALK RIGHT TO EXIT →' : 'STAGE CLEAR!', GAME_WIDTH / 2, 52);
  } else if (state.phase === 'stage_intro') {
    drawOverlay(
      ctx,
      `STAGE ${String(state.stage).padStart(2, '0')}: ${state.stageName}`,
      state.stageSubtitle || '',
      state.stage === 5 ? '⚠ MINI-BOSS WARNING ⚠' : state.stage === 10 ? '⚠ FINAL BOSS ⚠' : 'GET READY!',
      state.stage % 5 === 0 ? '#fb7185' : '#38bdf8'
    );
  } else if (state.phase === 'paused') {
    drawOverlay(ctx, 'PAUSED', 'Take a breath, Informatics squad.', 'PRESS [START] TO RESUME', '#fbbf24');
  } else if (state.phase === 'gameover') {
    drawOverlay(
      ctx,
      'SYSTEM CRASHED',
      `Reached Stage ${state.stage}/10 · Final Score: ${state.score}`,
      'PRESS [A] OR [START] FOR LOBBY',
      '#fb7185'
    );
  } else if (state.phase === 'victory') {
    drawOverlay(
      ctx,
      'CAMPUS LAB SAVED!',
      `Mainframe Shut Down · Final Score: ${state.score}`,
      'PRESS [A] OR [START] FOR LOBBY',
      '#4ade80'
    );
  }
}
