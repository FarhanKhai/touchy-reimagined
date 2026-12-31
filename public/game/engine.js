// LAB MELTDOWN — 1–4 Player 2.5D Double Edged-style Arena Shooter Engine
// Runs at 60Hz on the PC host (and headlessly in automated Node tests).

import {
  GAME_WIDTH,
  GAME_HEIGHT,
  GRAVITY,
  MAX_PLAYERS,
  PLAYER_MAX_HP,
  MAX_STAGE,
  ARENA_X_MIN,
  ARENA_X_MAX,
  ARENA_Z_MIN,
  ARENA_Z_MAX,
  WEAPONS,
  CRATE_WEAPON_POOL,
  JS_PUZZLES,
  STAGES,
  getStageConfig,
  createEmptyInput,
} from '../shared/constants.js';

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function randRange(lo, hi) {
  return lo + Math.random() * (hi - lo);
}

function shuffleCopy(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export class LabMeltdownEngine {
  constructor({ onSfx = () => {}, onMusic = () => {}, onHaptic = () => {}, onPuzzleChange = () => {} } = {}) {
    this.onSfx = onSfx;
    this.onMusic = onMusic;
    this.onHaptic = onHaptic;
    this.onPuzzleChange = onPuzzleChange;

    this.inputs = {};
    this.prevInputs = {};
    this.enabledSlots = new Set([1]);
    for (let s = 1; s <= MAX_PLAYERS; s++) {
      this.inputs[s] = createEmptyInput();
      this.prevInputs[s] = createEmptyInput();
    }

    this.nextId = 1;
    this.resetToTitle();
  }

  resetToTitle() {
    this.phase = 'title'; // 'title' | 'stage_intro' | 'playing' | 'paused' | 'gameover' | 'victory'
    this.stage = 1;
    this.score = 0;
    this.combo = 1;
    this.comboTimer = 0;
    this.time = 0;
    this.shake = 0;
    this.stageTimer = 0;
    this.spawnTimer = 0;
    this.crateTimer = 5;
    this.throwableTimer = 7;

    this.players = [];
    this.enemies = [];
    this.boss = null;
    this.bullets = [];
    this.throwables = [];
    this.crates = [];
    this.terminals = [];
    this.shockwaves = [];
    this.particles = [];
    this.floaters = [];
    this.waveQueue = [];

    this._syncEnabledPlayers();
    this.onMusic(null);
  }

  startNewGame(startStage = 1) {
    this.score = 0;
    this.combo = 1;
    this.comboTimer = 0;
    this.stage = clamp(startStage, 1, MAX_STAGE);
    this.players = [];
    this._syncEnabledPlayers(true);
    this._enterStage(this.stage);
  }

  setInput(slot, state) {
    if (slot < 1 || slot > MAX_PLAYERS) return;
    this.inputs[slot] = { ...createEmptyInput(), ...state };
  }

  setPlayerEnabled(slot, enabled) {
    if (slot < 1 || slot > MAX_PLAYERS) return;
    if (enabled) {
      this.enabledSlots.add(slot);
    } else if (slot !== 1) {
      this.enabledSlots.delete(slot);
      this._cancelHackForSlot(slot);
    }
    this._syncEnabledPlayers();
  }

  togglePause() {
    if (this.phase === 'playing') {
      this.phase = 'paused';
    } else if (this.phase === 'paused') {
      this.phase = 'playing';
    }
  }

  _createPlayer(slot) {
    const startPositions = [
      { x: 110, z: 160 },
      { x: 110, z: 205 },
      { x: 155, z: 160 },
      { x: 155, z: 205 },
    ];
    const pos = startPositions[(slot - 1) % 4];
    return {
      slot,
      x: pos.x,
      z: pos.z,
      y: 0,
      vx: 0,
      vz: 0,
      vy: 0,
      aimX: 1,
      aimZ: 0,
      facing: 1,
      hp: PLAYER_MAX_HP,
      maxHp: PLAYER_MAX_HP,
      alive: true,
      downed: false,
      invuln: 1.0,
      fireCd: 0,
      weapon: 'blaster',
      ammo: Infinity,
      carrying: null, // { kind: 'crate' | 'emp_core' | 'overload_core' }
      hackingTerminalId: null,
      animTime: 0,
    };
  }

  _syncEnabledPlayers(resetAll = false) {
    if (resetAll) {
      this.players = [];
    }
    const existing = new Map(this.players.map((p) => [p.slot, p]));
    const next = [];
    for (let s = 1; s <= MAX_PLAYERS; s++) {
      if (!this.enabledSlots.has(s)) continue;
      if (existing.has(s)) {
        next.push(existing.get(s));
      } else {
        next.push(this._createPlayer(s));
      }
    }
    this.players = next;
  }

  _enterStage(stageNum) {
    this.stage = stageNum;
    const cfg = getStageConfig(stageNum);
    this.phase = 'stage_intro';
    this.stageTimer = 1.6;
    this.spawnTimer = 0.6;
    this.crateTimer = 4.5;
    this.throwableTimer = 8.0;

    this.enemies = [];
    this.boss = null;
    this.bullets = [];
    this.throwables = [];
    this.crates = [];
    this.terminals = [];
    this.shockwaves = [];
    this.particles = [];
    this.floaters = [];

    // Cancel any open phone puzzle states
    for (const p of this.players) {
      if (p.hackingTerminalId) {
        this._cancelHackForSlot(p.slot);
      }
      // Heal +2 HP and auto-revive downed teammates on stage advance
      p.downed = false;
      p.alive = true;
      p.hp = Math.min(p.maxHp, p.hp + 2);
      p.invuln = 1.2;
      p.carrying = null;
      p.y = 0;
      p.vy = 0;
      const idx = p.slot - 1;
      p.x = 75 + (idx % 2) * 38;
      p.z = 152 + Math.floor(idx / 2) * 44;
      p.aimX = 1;
      p.aimZ = 0;
      p.facing = 1;
    }

    // Scale wave count slightly with player count
    const extraPlayers = Math.max(0, this.players.length - 1);
    this.waveQueue = [...cfg.enemies];
    if (extraPlayers > 0 && this.waveQueue.length > 0) {
      for (let i = 0; i < extraPlayers * 2; i++) {
        this.waveQueue.push(cfg.enemies[i % cfg.enemies.length]);
      }
    }

    // Spawn initial throwable arena objects
    const throwSpots = [
      { x: 190, z: 145 },
      { x: 295, z: 215 },
      { x: 240, z: 175 },
    ];
    (cfg.throwables || []).forEach((kind, idx) => {
      const spot = throwSpots[idx % throwSpots.length];
      this._spawnThrowable(kind, spot.x, spot.z);
    });

    // Spawn JS Terminal if stage has a puzzle
    if (cfg.puzzleId && !cfg.boss) {
      this._spawnTerminal(cfg.puzzleId, 240, 122, true);
      // Stage 3 spawns an armored turret that is disabled by hacking the terminal
      if (stageNum === 3) {
        this._spawnEnemy('turret', 415, 170);
      }
    }

    // Spawn Boss on Stage 5 or Stage 10
    if (cfg.boss) {
      this._spawnBoss(cfg.boss);
      this.onMusic('boss');
    } else {
      this.onMusic('stage');
    }
  }

  _spawnThrowable(kind, x, z, y = 0) {
    this.throwables.push({
      id: this.nextId++,
      kind, // 'crate' | 'emp_core' | 'overload_core'
      x: clamp(x, ARENA_X_MIN + 14, ARENA_X_MAX - 14),
      z: clamp(z, ARENA_Z_MIN + 10, ARENA_Z_MAX - 10),
      y,
      vx: 0,
      vz: 0,
      vy: 0,
      thrown: false,
      ownerSlot: 0,
      life: 25,
    });
  }

  _spawnTerminal(puzzleId, x, z, active = true) {
    const def = JS_PUZZLES[puzzleId];
    if (!def) return null;
    const term = {
      id: this.nextId++,
      puzzleId,
      x,
      z,
      active,
      solved: false,
      hackedBySlot: null,
      entered: [],
      tokens: shuffleCopy(def.tokens),
      feedback: null,
      feedbackTimer: 0,
    };
    this.terminals.push(term);
    return term;
  }

  _spawnEnemy(kind, x = null, z = null) {
    const fromRight = Math.random() < 0.72;
    const sx = x ?? (fromRight ? ARENA_X_MAX - 12 : ARENA_X_MIN + 12);
    const sz = z ?? randRange(ARENA_Z_MIN + 14, ARENA_Z_MAX - 14);
    const stageScale = 1 + (this.stage - 1) * 0.1;

    const specs = {
      slime: { hp: Math.round(3 * stageScale), speed: 56, r: 10, shootCd: 99, score: 100 },
      bot: { hp: Math.round(4 * stageScale), speed: 44, r: 11, shootCd: 1.8, score: 150 },
      drone: { hp: Math.round(3 * stageScale), speed: 68, r: 10, shootCd: 1.5, score: 180, flying: true },
      charger: { hp: Math.round(7 * stageScale), speed: 40, r: 13, shootCd: 2.2, score: 240 },
      turret: { hp: 999, speed: 0, r: 14, shootCd: 1.5, score: 300, armored: true },
    };
    const sp = specs[kind] || specs.slime;
    this.enemies.push({
      id: this.nextId++,
      kind,
      x: sx,
      z: sz,
      y: sp.flying ? 18 : 0,
      vx: 0,
      vz: 0,
      vy: 0,
      hp: sp.hp,
      maxHp: sp.hp,
      speed: sp.speed,
      r: sp.r,
      flying: Boolean(sp.flying),
      armored: Boolean(sp.armored),
      shootCd: randRange(0.7, sp.shootCd),
      stunTimer: 0,
      hitFlash: 0,
      chargeTimer: 0,
      score: sp.score,
      facing: -1,
    });
  }

  _spawnBoss(bossKind) {
    const playerMult = 1 + (this.players.length - 1) * 0.45;
    if (bossKind === 'firewall_sentinel') {
      const maxHp = Math.round(65 * playerMult);
      this.boss = {
        id: this.nextId++,
        kind: 'firewall_sentinel',
        name: 'FIREWALL_SENTINEL.exe',
        x: 375,
        z: 170,
        y: 8,
        hp: maxHp,
        maxHp,
        r: 22,
        phase: 1,
        shielded: true,
        shieldTimer: 0,
        stunTimer: 0,
        attackCd: 1.5,
        coreCd: 4.0,
        hitFlash: 0,
        facing: -1,
        finalShutdown: false,
      };
      this._spawnTerminal('stage5_firewall', 105, 118, true);
    } else {
      const maxHp = Math.round(115 * playerMult);
      this.boss = {
        id: this.nextId++,
        kind: 'mainframe_overlord',
        name: 'MAINFRAME_OVERLORD',
        x: 380,
        z: 172,
        y: 12,
        hp: maxHp,
        maxHp,
        r: 26,
        phase: 1,
        shielded: false,
        shieldTimer: 0,
        stunTimer: 0,
        attackCd: 1.4,
        shockCd: 3.6,
        coreCd: 5.0,
        hitFlash: 0,
        facing: -1,
        nerfDone: false,
        finalShutdown: false,
      };
    }
    this.onSfx('boss_roar');
  }

  // Called by host when a phone controller (or desktop PC overlay) taps a JS token
  handlePuzzleAction(slot, action, token = null) {
    const player = this.players.find((p) => p.slot === slot);
    if (!player || !player.hackingTerminalId) return false;
    const term = this.terminals.find((t) => t.id === player.hackingTerminalId);
    if (!term || !term.active || term.solved) {
      this._cancelHackForSlot(slot);
      return false;
    }

    if (action === 'cancel') {
      this._cancelHackForSlot(slot);
      return true;
    }

    if (action === 'backspace') {
      if (term.entered.length > 0) {
        term.entered.pop();
        term.feedback = null;
        this.onSfx('hack_key');
        this._emitPuzzleState(slot, term);
      }
      return true;
    }

    if (action === 'token' && typeof token === 'string') {
      const def = JS_PUZZLES[term.puzzleId];
      if (!def) return false;
      term.entered.push(token);
      this.onSfx('hack_key');
      this.onHaptic(slot, [18]);

      if (term.entered.length >= def.answer.length) {
        const correct = def.answer.every((ans, idx) => term.entered[idx] === ans);
        if (correct) {
          this._completeTerminalPuzzle(slot, term, def);
        } else {
          term.entered = [];
          term.feedback = 'SyntaxError! Try again';
          term.feedbackTimer = 1.2;
          this.onSfx('hack_err');
          this.onHaptic(slot, [60, 30, 60]);
          this._emitPuzzleState(slot, term);
        }
      } else {
        term.feedback = null;
        this._emitPuzzleState(slot, term);
      }
      return true;
    }
    return false;
  }

  _emitPuzzleState(slot, term) {
    if (!term) {
      this.onPuzzleChange(slot, null);
      return;
    }
    const def = JS_PUZZLES[term.puzzleId];
    this.onPuzzleChange(slot, {
      active: true,
      terminalId: term.id,
      puzzleId: term.puzzleId,
      title: def.title,
      prompt: def.prompt,
      hint: def.hint,
      tokens: term.tokens,
      entered: [...term.entered],
      expectedLength: def.answer.length,
      feedback: term.feedback,
    });
  }

  _cancelHackForSlot(slot) {
    const player = this.players.find((p) => p.slot === slot);
    if (player && player.hackingTerminalId) {
      const term = this.terminals.find((t) => t.id === player.hackingTerminalId);
      if (term && term.hackedBySlot === slot) {
        term.hackedBySlot = null;
        term.entered = [];
        term.feedback = null;
      }
      player.hackingTerminalId = null;
    }
    this.onPuzzleChange(slot, null);
  }

  _completeTerminalPuzzle(slot, term, def) {
    term.solved = true;
    term.active = false;
    term.hackedBySlot = null;
    const player = this.players.find((p) => p.slot === slot);
    if (player) player.hackingTerminalId = null;
    this.onPuzzleChange(slot, null);

    this.score += 500;
    this.shake = Math.max(this.shake, 5);
    this.onSfx('hack_ok');
    this.onHaptic(slot, [30, 20, 60]);
    this._addFloater(term.x, term.z - 28, `${def.hint} OK!`, '#4ade80');
    this._burst(term.x, term.z, 12, '#4ade80', 18);

    // Apply stage / boss effect!
    if (term.puzzleId === 'stage3_gate') {
      // Destroy armored turrets and stun enemies
      for (const e of this.enemies) {
        if (e.kind === 'turret') {
          e.hp = 0;
          this._burst(e.x, e.z, 10, '#c084fc', 18);
        } else {
          e.stunTimer = 3.0;
        }
      }
      this.enemies = this.enemies.filter((e) => e.hp > 0);
      this._spawnWeaponCrate(240, 175);
    } else if (term.puzzleId === 'stage5_firewall' && this.boss) {
      this.boss.shielded = false;
      this.boss.stunTimer = 4.5;
      this.boss.shieldTimer = 11.0;
      this._addFloater(this.boss.x, this.boss.z - 42, 'FIREWALL DOWN!', '#38bdf8');
      this._burst(this.boss.x, this.boss.z, 18, '#38bdf8', 22);
    } else if (term.puzzleId === 'stage8_spawner') {
      this.waveQueue = this.waveQueue.slice(0, 2);
      for (const e of this.enemies) {
        e.hp -= 3;
        e.stunTimer = 2.5;
        e.hitFlash = 0.2;
      }
      this._addFloater(240, 150, 'SPAWNER KILLED!', '#e879f9');
    } else if (term.puzzleId === 'stage10_nerf' && this.boss) {
      this.boss.shielded = false;
      this.boss.nerfDone = true;
      this.boss.stunTimer = 4.0;
      this.boss.hp = Math.max(2, this.boss.hp - 14);
      this._addFloater(this.boss.x, this.boss.z - 45, 'BOSS NERFED!', '#fbbf24');
      this._burst(this.boss.x, this.boss.z, 20, '#fbbf24', 24);
    } else if (term.puzzleId === 'stage10_shutdown' && this.boss) {
      this.boss.hp = 0;
      this._burst(this.boss.x, this.boss.z, 20, '#f43f5e', 36);
      this._burst(this.boss.x, this.boss.z, 20, '#fef08a', 24);
      this.onSfx('explosion');
      this.score += 2500;
      this.boss = null;
      this.phase = 'victory';
      this.onMusic('victory');
      this._addFloater(240, 130, 'MAINFRAME SHUT DOWN!', '#4ade80');
    }
  }

  _spawnWeaponCrate(x = null, z = null) {
    const weaponId = CRATE_WEAPON_POOL[Math.floor(Math.random() * CRATE_WEAPON_POOL.length)];
    this.crates.push({
      id: this.nextId++,
      weaponId,
      x: x ?? randRange(80, 400),
      z: z ?? randRange(ARENA_Z_MIN + 18, ARENA_Z_MAX - 18),
      life: 16,
    });
  }

  _addFloater(x, y, text, color = '#ffffff') {
    if (this.floaters.length > 16) this.floaters.shift();
    this.floaters.push({ x, y, text, color, life: 1.0, maxLife: 1.0 });
  }

  _burst(x, z, y, color, count = 10) {
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= 90) this.particles.shift();
      const ang = Math.random() * Math.PI * 2;
      const spd = randRange(30, 130);
      this.particles.push({
        x,
        z,
        y,
        vx: Math.cos(ang) * spd,
        vz: Math.sin(ang) * spd * 0.55,
        vy: randRange(40, 140),
        color,
        size: randRange(2, 4),
        life: randRange(0.22, 0.55),
      });
    }
  }

  _isSoloHacking() {
    if (this.players.length !== 1) return false;
    return Boolean(this.players[0]?.hackingTerminalId);
  }

  step(dt) {
    const clampedDt = Math.min(dt, 0.05);
    this.time += clampedDt;
    if (this.shake > 0) this.shake = Math.max(0, this.shake - clampedDt * 24);

    // Check fresh start/a presses on title, gameover, victory
    const anyStartOrA = this.players.some((p) => {
      const cur = this.inputs[p.slot];
      const prev = this.prevInputs[p.slot];
      return (cur.start && !prev.start) || (cur.a && !prev.a);
    });

    if (this.phase === 'title') {
      if (anyStartOrA) {
        this.startNewGame(1);
      }
      this._snapshotPrevInputs();
      return;
    }

    if (this.phase === 'gameover' || this.phase === 'victory') {
      if (anyStartOrA) {
        this.startNewGame(1);
      }
      this._snapshotPrevInputs();
      return;
    }

    if (this.phase === 'paused') {
      const startPressed = this.players.some((p) => this.inputs[p.slot].start && !this.prevInputs[p.slot].start);
      if (startPressed) this.phase = 'playing';
      this._snapshotPrevInputs();
      return;
    }

    if (this.phase === 'stage_intro') {
      this.stageTimer -= clampedDt;
      if (this.stageTimer <= 0) {
        this.phase = 'playing';
      }
      this._snapshotPrevInputs();
      return;
    }

    // Pause toggle during active play
    const pausePressed = this.players.some((p) => this.inputs[p.slot].start && !this.prevInputs[p.slot].start);
    if (pausePressed) {
      this.phase = 'paused';
      this._snapshotPrevInputs();
      return;
    }

    // Combo decay
    if (this.comboTimer > 0) {
      this.comboTimer -= clampedDt;
      if (this.comboTimer <= 0) this.combo = 1;
    }

    // Solo slow-mo when hacking a terminal so 1-player mode is fair!
    const enemyDt = this._isSoloHacking() ? clampedDt * 0.25 : clampedDt;

    this._updatePlayers(clampedDt);
    this._updateWavesAndDrops(enemyDt);
    this._updateEnemies(enemyDt);
    this._updateBoss(enemyDt);
    this._updateBullets(enemyDt);
    this._updateThrowables(clampedDt);
    this._updateShockwaves(enemyDt);
    this._updateParticlesAndFloaters(clampedDt);
    this._checkStageProgress();

    this._snapshotPrevInputs();
  }

  _snapshotPrevInputs() {
    for (let s = 1; s <= MAX_PLAYERS; s++) {
      this.prevInputs[s] = { ...this.inputs[s] };
    }
  }

  _updatePlayers(dt) {
    for (const p of this.players) {
      const inp = this.inputs[p.slot];
      const prev = this.prevInputs[p.slot];
      const aPressed = inp.a && !prev.a;
      const bPressed = inp.b && !prev.b;

      if (p.invuln > 0) p.invuln = Math.max(0, p.invuln - dt);
      if (p.fireCd > 0) p.fireCd = Math.max(0, p.fireCd - dt);

      if (p.downed) {
        p.vx = 0;
        p.vz = 0;
        continue;
      }

      // If hacking a terminal, lock movement; pressing B exits hack mode
      if (p.hackingTerminalId) {
        p.vx = 0;
        p.vz = 0;
        if (bPressed) {
          this._cancelHackForSlot(p.slot);
        }
        continue;
      }

      // 8-direction movement on (x, z) floor plane
      let dx = (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
      let dz = (inp.down ? 1 : 0) - (inp.up ? 1 : 0);
      if (dx !== 0 || dz !== 0) {
        const len = Math.hypot(dx, dz);
        dx /= len;
        dz /= len;
        p.aimX = dx;
        p.aimZ = dz;
        if (dx !== 0) p.facing = dx > 0 ? 1 : -1;
        p.animTime += dt * 10;
      }

      const moveSpeed = p.carrying ? 105 : 132;
      p.vx = dx * moveSpeed;
      p.vz = dz * moveSpeed * 0.78;
      p.x = clamp(p.x + p.vx * dt, ARENA_X_MIN, ARENA_X_MAX);
      p.z = clamp(p.z + p.vz * dt, ARENA_Z_MIN, ARENA_Z_MAX);

      // Jump (B button)
      if (bPressed && p.y <= 0.5) {
        p.vy = 285;
        this.onSfx('jump');
        this.onHaptic(p.slot, [12]);
      }

      // Vertical jump physics
      if (p.y > 0 || p.vy > 0) {
        p.y += p.vy * dt;
        p.vy -= GRAVITY * dt;
        if (p.y <= 0) {
          p.y = 0;
          p.vy = 0;
        }
      }

      // Weapon crate pickup by walking over it
      for (let i = this.crates.length - 1; i >= 0; i--) {
        const c = this.crates[i];
        if (Math.hypot(p.x - c.x, (p.z - c.z) * 1.3) < 20 && p.y < 14) {
          const w = WEAPONS[c.weaponId];
          p.weapon = w.id;
          p.ammo = w.ammo;
          this.onSfx('pickup');
          this.onHaptic(p.slot, [22]);
          this._addFloater(p.x, p.z - 22, w.label, w.color);
          this.crates.splice(i, 1);
        }
      }

      // Context-sensitive A button!
      if (aPressed) {
        // 1. Throw carried object
        if (p.carrying) {
          this._throwCarriedObject(p);
          continue;
        }
        // 2. Revive nearby downed teammate
        const downedMate = this.players.find(
          (other) => other.slot !== p.slot && other.downed && Math.hypot(other.x - p.x, (other.z - p.z) * 1.3) < 30
        );
        if (downedMate) {
          downedMate.downed = false;
          downedMate.alive = true;
          downedMate.hp = 3;
          downedMate.invuln = 1.6;
          this.onSfx('revive');
          this.onHaptic(downedMate.slot, [30, 20, 40]);
          this._addFloater(downedMate.x, downedMate.z - 24, 'REBOOTED!', '#4ade80');
          this._burst(downedMate.x, downedMate.z, 8, '#4ade80', 14);
          continue;
        }
        // 3. Interact with nearby active JS Terminal
        const term = this.terminals.find(
          (t) => t.active && !t.solved && !t.hackedBySlot && Math.hypot(t.x - p.x, (t.z - p.z) * 1.3) < 32
        );
        if (term) {
          term.hackedBySlot = p.slot;
          term.entered = [];
          term.feedback = null;
          p.hackingTerminalId = term.id;
          this.onSfx('hack_key');
          this.onHaptic(p.slot, [20, 20, 20]);
          this._emitPuzzleState(p.slot, term);
          continue;
        }
        // 4. Pick up nearby throwable object
        const objIdx = this.throwables.findIndex(
          (o) => !o.thrown && o.y < 10 && Math.hypot(o.x - p.x, (o.z - p.z) * 1.3) < 26
        );
        if (objIdx !== -1) {
          const obj = this.throwables[objIdx];
          p.carrying = { kind: obj.kind };
          this.throwables.splice(objIdx, 1);
          this.onSfx('pickup');
          this.onHaptic(p.slot, [18]);
          continue;
        }
      }

      // 5. Shoot equipped IT gun while A is held (and not carrying)
      if (inp.a && !p.carrying && p.fireCd <= 0) {
        this._firePlayerWeapon(p);
      }
    }
  }

  _throwCarriedObject(p) {
    const kind = p.carrying.kind;
    p.carrying = null;
    const speed = 265;
    this.throwables.push({
      id: this.nextId++,
      kind,
      x: p.x + p.aimX * 10,
      z: p.z + p.aimZ * 8,
      y: p.y + 18,
      vx: p.aimX * speed,
      vz: p.aimZ * speed * 0.72,
      vy: 135,
      thrown: true,
      ownerSlot: p.slot,
      life: 3.0,
    });
    this.onSfx('throw');
    this.onHaptic(p.slot, [25]);
  }

  _firePlayerWeapon(p) {
    const w = WEAPONS[p.weapon] || WEAPONS.blaster;
    p.fireCd = w.cooldown;
    const baseAngle = Math.atan2(p.aimZ * 0.78, p.aimX);

    for (let i = 0; i < w.pellets; i++) {
      const spread = (Math.random() - 0.5) * w.spread;
      const ang = baseAngle + spread;
      this.bullets.push({
        id: this.nextId++,
        fromPlayer: true,
        ownerSlot: p.slot,
        x: p.x + p.aimX * 12,
        z: p.z + p.aimZ * 6,
        y: p.y + 11,
        vx: Math.cos(ang) * w.speed,
        vz: Math.sin(ang) * w.speed,
        damage: w.damage,
        color: w.color,
        size: w.size,
        pierce: w.pierce,
        bounce: w.bounce,
        explosive: w.explosive,
        life: w.life,
        hitIds: new Set(),
      });
    }

    this.shake = Math.max(this.shake, w.shake);
    this.onSfx(`shoot_${w.id}`);

    if (w.ammo !== Infinity) {
      p.ammo -= 1;
      if (p.ammo <= 0) {
        p.weapon = 'blaster';
        p.ammo = Infinity;
      }
    }
  }

  _updateWavesAndDrops(dt) {
    // Spawn enemies from waveQueue
    if (this.waveQueue.length > 0) {
      this.spawnTimer -= dt;
      const maxConcurrent = 5 + this.players.length;
      if (this.spawnTimer <= 0 && this.enemies.length < maxConcurrent) {
        const nextKind = this.waveQueue.shift();
        this._spawnEnemy(nextKind);
        this.spawnTimer = Math.max(0.65, 1.5 - this.stage * 0.06);
      }
    }

    // Periodic weapon crate drops
    this.crateTimer -= dt;
    if (this.crateTimer <= 0 && this.crates.length < 2) {
      this._spawnWeaponCrate();
      this.crateTimer = 8.5;
    }
    for (let i = this.crates.length - 1; i >= 0; i--) {
      this.crates[i].life -= dt;
      if (this.crates[i].life <= 0) this.crates.splice(i, 1);
    }

    // Keep at least 1 throwable crate/core in non-boss arenas
    this.throwableTimer -= dt;
    if (this.throwableTimer <= 0 && this.throwables.length < 2 && !this.boss) {
      const kind = this.stage >= 4 ? 'emp_core' : 'crate';
      this._spawnThrowable(kind, randRange(95, 385), randRange(ARENA_Z_MIN + 20, ARENA_Z_MAX - 20));
      this.throwableTimer = 10;
    }
  }

  _nearestActivePlayer(x, z) {
    let best = null;
    let bestDist = Infinity;
    for (const p of this.players) {
      if (p.downed) continue;
      const d = Math.hypot(p.x - x, (p.z - z) * 1.2);
      if (d < bestDist) {
        bestDist = d;
        best = p;
      }
    }
    return best;
  }

  _updateEnemies(dt) {
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - dt);
      if (e.stunTimer > 0) {
        e.stunTimer = Math.max(0, e.stunTimer - dt);
        continue;
      }

      const target = this._nearestActivePlayer(e.x, e.z);
      if (!target) continue;

      const dx = target.x - e.x;
      const dz = target.z - e.z;
      const dist = Math.hypot(dx, dz) || 1;
      e.facing = dx >= 0 ? 1 : -1;

      if (e.kind === 'turret') {
        e.shootCd -= dt;
        if (e.shootCd <= 0) {
          e.shootCd = 1.65;
          this._spawnEnemyBullet(e.x, e.z, 12, (dx / dist) * 165, (dz / dist) * 130, '#c084fc');
        }
        continue;
      }

      if (e.kind === 'slime') {
        e.x += (dx / dist) * e.speed * dt;
        e.z += (dz / dist) * e.speed * 0.78 * dt;
        e.y = Math.abs(Math.sin(this.time * 7 + e.id)) * 8;
      } else if (e.kind === 'bot') {
        if (dist > 110) {
          e.x += (dx / dist) * e.speed * dt;
          e.z += (dz / dist) * e.speed * 0.75 * dt;
        }
        e.shootCd -= dt;
        if (e.shootCd <= 0) {
          e.shootCd = 1.9;
          this._spawnEnemyBullet(e.x, e.z, 11, (dx / dist) * 160, (dz / dist) * 125, '#fb7185');
        }
      } else if (e.kind === 'drone') {
        e.x += (dx / dist) * e.speed * dt;
        e.z += ((dz / dist) * e.speed * 0.7 + Math.sin(this.time * 4 + e.id) * 24) * dt;
        e.y = 16 + Math.sin(this.time * 6 + e.id) * 4;
        e.shootCd -= dt;
        if (e.shootCd <= 0) {
          e.shootCd = 1.6;
          this._spawnEnemyBullet(e.x, e.z, 14, (dx / dist) * 175, (dz / dist) * 135, '#fbbf24');
        }
      } else if (e.kind === 'charger') {
        if (e.chargeTimer > 0) {
          e.chargeTimer -= dt;
          e.x += e.vx * dt;
          e.z += e.vz * dt;
        } else {
          e.x += (dx / dist) * e.speed * dt;
          e.z += (dz / dist) * e.speed * 0.75 * dt;
          e.shootCd -= dt;
          if (e.shootCd <= 0 && dist < 170) {
            e.chargeTimer = 0.65;
            e.shootCd = 2.4;
            e.vx = (dx / dist) * 165;
            e.vz = (dz / dist) * 110;
          }
        }
      }

      e.x = clamp(e.x, ARENA_X_MIN, ARENA_X_MAX);
      e.z = clamp(e.z, ARENA_Z_MIN, ARENA_Z_MAX);

      // Contact damage with players (players jumping high can hop over ground enemies!)
      for (const p of this.players) {
        if (p.downed || p.invuln > 0) continue;
        if (Math.hypot(p.x - e.x, (p.z - e.z) * 1.35) < e.r + 9 && Math.abs(p.y - e.y) < 16) {
          this._damagePlayer(p, 1);
        }
      }
    }
  }

  _updateBoss(dt) {
    const b = this.boss;
    if (!b) return;
    if (b.hitFlash > 0) b.hitFlash = Math.max(0, b.hitFlash - dt);

    if (b.finalShutdown) {
      // Boss is immobilized at 1 HP waiting for system.shutdown()!
      if (Math.random() < 0.25) {
        this._burst(b.x + randRange(-18, 18), b.z, 18, '#fef08a', 2);
      }
      return;
    }

    if (b.stunTimer > 0) {
      b.stunTimer = Math.max(0, b.stunTimer - dt);
      return;
    }

    const target = this._nearestActivePlayer(b.x, b.z);
    if (!target) return;

    // Gentle hovering patrol on right/center side of arena
    const desiredX = b.kind === 'firewall_sentinel' ? 350 + Math.sin(this.time * 1.1) * 55 : 355 + Math.sin(this.time * 1.4) * 65;
    const desiredZ = clamp(target.z + Math.cos(this.time * 1.3) * 32, ARENA_Z_MIN + 20, ARENA_Z_MAX - 20);
    b.x += (desiredX - b.x) * Math.min(1, dt * 1.6);
    b.z += (desiredZ - b.z) * Math.min(1, dt * 1.8);
    b.y = 10 + Math.sin(this.time * 4) * 4;
    b.facing = target.x < b.x ? -1 : 1;

    // Drop throwable Overload Cores periodically (Double Edged throw mechanic!)
    b.coreCd -= dt;
    if (b.coreCd <= 0 && this.throwables.length < 2) {
      b.coreCd = 5.5;
      this._spawnThrowable('overload_core', clamp(b.x - 55, 90, 390), randRange(ARENA_Z_MIN + 20, ARENA_Z_MAX - 20), 22);
      this._addFloater(b.x - 40, b.z - 28, 'OVERLOAD CORE!', '#38bdf8');
    }

    if (b.kind === 'firewall_sentinel') {
      // Regenerate shield after cooldown
      if (!b.shielded) {
        b.shieldTimer -= dt;
        if (b.shieldTimer <= 0) {
          b.shielded = true;
          this._addFloater(b.x, b.z - 40, 'FIREWALL UP!', '#fb7185');
          // Reactivate terminal so players can hack again or throw a core
          const term = this.terminals.find((t) => t.puzzleId === 'stage5_firewall');
          if (term) {
            term.active = true;
            term.solved = false;
            term.entered = [];
          }
        }
      }

      // 3-way plasma volley
      b.attackCd -= dt;
      if (b.attackCd <= 0) {
        b.attackCd = b.shielded ? 1.7 : 1.35;
        const base = Math.atan2((target.z - b.z) * 0.78, target.x - b.x);
        for (const off of [-0.26, 0, 0.26]) {
          this._spawnEnemyBullet(b.x, b.z, 12, Math.cos(base + off) * 165, Math.sin(base + off) * 140, '#fb7185');
        }
      }
    } else if (b.kind === 'mainframe_overlord') {
      // Phase 2 transition at 66% HP -> spawn boss.nerf() terminal + Code Barrier
      if (!b.nerfDone && b.hp <= b.maxHp * 0.66) {
        b.phase = 2;
        if (!b.shielded) {
          b.shielded = true;
          this._addFloater(b.x, b.z - 46, 'CODE BARRIER! HACK TERMINAL!', '#fbbf24');
          if (!this.terminals.some((t) => t.puzzleId === 'stage10_nerf')) {
            this._spawnTerminal('stage10_nerf', 98, 122, true);
          }
        }
      } else if (b.nerfDone && b.hp <= b.maxHp * 0.35) {
        b.phase = 3;
      }

      // Plasma fan attack
      b.attackCd -= dt;
      if (b.attackCd <= 0) {
        b.attackCd = b.phase === 3 ? 1.15 : 1.55;
        const base = Math.atan2((target.z - b.z) * 0.78, target.x - b.x);
        const offsets = b.phase === 3 ? [-0.36, -0.18, 0, 0.18, 0.36] : [-0.25, 0, 0.25];
        for (const off of offsets) {
          this._spawnEnemyBullet(b.x, b.z, 12, Math.cos(base + off) * 175, Math.sin(base + off) * 145, '#f43f5e');
        }
      }

      // Expanding jumpable ground shockwave! (Press B to jump over!)
      b.shockCd -= dt;
      if (b.shockCd <= 0) {
        b.shockCd = b.phase === 3 ? 3.2 : 4.5;
        this.shockwaves.push({
          id: this.nextId++,
          x: b.x,
          z: b.z,
          radius: 14,
          maxRadius: 230,
          speed: b.phase === 3 ? 135 : 105,
          color: '#f43f5e',
          hitSlots: new Set(),
        });
        this.onSfx('shockwave');
        this.shake = Math.max(this.shake, 4.5);
      }
    }
  }

  _spawnEnemyBullet(x, z, y, vx, vz, color) {
    this.bullets.push({
      id: this.nextId++,
      fromPlayer: false,
      ownerSlot: 0,
      x,
      z,
      y,
      vx,
      vz,
      damage: 1,
      color,
      size: 4,
      pierce: false,
      bounce: 0,
      explosive: 0,
      life: 2.8,
      hitIds: new Set(),
    });
  }

  _updateBullets(dt) {
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i];
      b.x += b.vx * dt;
      b.z += b.vz * dt;
      b.life -= dt;

      // Arena wall bounce or expire
      if (b.x < ARENA_X_MIN - 8 || b.x > ARENA_X_MAX + 8) {
        if (b.bounce > 0) {
          b.vx = -b.vx;
          b.bounce -= 1;
          b.x = clamp(b.x, ARENA_X_MIN, ARENA_X_MAX);
        } else {
          this.bullets.splice(i, 1);
          continue;
        }
      }
      if (b.z < ARENA_Z_MIN - 8 || b.z > ARENA_Z_MAX + 8) {
        if (b.bounce > 0) {
          b.vz = -b.vz;
          b.bounce -= 1;
          b.z = clamp(b.z, ARENA_Z_MIN, ARENA_Z_MAX);
        } else {
          this.bullets.splice(i, 1);
          continue;
        }
      }
      if (b.life <= 0) {
        this.bullets.splice(i, 1);
        continue;
      }

      if (b.fromPlayer) {
        let consumed = false;
        // Check enemies
        for (let j = this.enemies.length - 1; j >= 0; j--) {
          const e = this.enemies[j];
          if (b.hitIds.has(e.id)) continue;
          if (Math.hypot(b.x - e.x, (b.z - e.z) * 1.35) < e.r + b.size) {
            b.hitIds.add(e.id);
            if (b.explosive > 0) {
              this._explode(b.x, b.z, b.explosive, b.damage, b.color, false);
              consumed = true;
              break;
            }
            this._damageEnemy(e, b.damage, j);
            if (!b.pierce) {
              consumed = true;
              break;
            }
          }
        }
        // Check boss
        if (!consumed && this.boss && !b.hitIds.has(this.boss.id)) {
          const boss = this.boss;
          if (Math.hypot(b.x - boss.x, (b.z - boss.z) * 1.35) < boss.r + b.size) {
            b.hitIds.add(boss.id);
            if (b.explosive > 0) {
              this._explode(b.x, b.z, b.explosive, b.damage, b.color, false);
              consumed = true;
            } else {
              this._damageBoss(b.damage, false);
              if (!b.pierce) consumed = true;
            }
          }
        }
        if (consumed) {
          this.bullets.splice(i, 1);
        }
      } else {
        // Enemy bullet hitting players (jumping high clears bullets!)
        for (const p of this.players) {
          if (p.downed || p.invuln > 0) continue;
          if (Math.hypot(b.x - p.x, (b.z - p.z) * 1.35) < 11 + b.size && Math.abs(b.y - (p.y + 10)) < 14) {
            this._damagePlayer(p, 1);
            this.bullets.splice(i, 1);
            break;
          }
        }
      }
    }
  }

  _updateThrowables(dt) {
    for (let i = this.throwables.length - 1; i >= 0; i--) {
      const o = this.throwables[i];
      if (!o.thrown) {
        if (o.y > 0) {
          o.y = Math.max(0, o.y - 120 * dt);
        }
        continue;
      }

      o.x += o.vx * dt;
      o.z += o.vz * dt;
      o.y += o.vy * dt;
      o.vy -= GRAVITY * 0.72 * dt;
      o.life -= dt;

      let hit = false;
      // Direct hit on enemy
      for (const e of this.enemies) {
        if (Math.hypot(o.x - e.x, (o.z - e.z) * 1.3) < e.r + 12) {
          hit = true;
          break;
        }
      }
      // Direct hit on boss
      if (!hit && this.boss && Math.hypot(o.x - this.boss.x, (o.z - this.boss.z) * 1.3) < this.boss.r + 14) {
        hit = true;
      }
      // Hit ground or arena boundary
      if (o.y <= 0 || o.x <= ARENA_X_MIN || o.x >= ARENA_X_MAX || o.z <= ARENA_Z_MIN || o.z >= ARENA_Z_MAX || o.life <= 0) {
        hit = true;
      }

      if (hit) {
        const isOverload = o.kind === 'overload_core';
        const isEmp = o.kind === 'emp_core';
        const radius = isOverload ? 68 : isEmp ? 62 : 48;
        const dmg = isOverload ? 12 : isEmp ? 8 : 6;
        const color = isOverload ? '#38bdf8' : isEmp ? '#a78bfa' : '#fb923c';
        this._explode(o.x, o.z, radius, dmg, color, isOverload || isEmp);
        this.throwables.splice(i, 1);
      }
    }
  }

  _explode(x, z, radius, damage, color, breaksShield) {
    this.shake = Math.max(this.shake, 6);
    this.onSfx('explosion');
    this._burst(x, z, 10, color, 20);
    this._burst(x, z, 10, '#fef08a', 8);

    for (let j = this.enemies.length - 1; j >= 0; j--) {
      const e = this.enemies[j];
      if (Math.hypot(x - e.x, (z - e.z) * 1.25) <= radius + e.r) {
        e.stunTimer = Math.max(e.stunTimer, 2.2);
        this._damageEnemy(e, damage, j);
      }
    }

    if (this.boss && Math.hypot(x - this.boss.x, (z - this.boss.z) * 1.25) <= radius + this.boss.r) {
      this._damageBoss(damage, breaksShield);
    }
  }

  _damageEnemy(e, amount, idx) {
    if (e.armored) {
      this._addFloater(e.x, e.z - 22, 'HACK TERMINAL!', '#c084fc');
      this.onSfx('hit');
      return;
    }
    e.hp -= amount;
    e.hitFlash = 0.14;
    if (e.hp <= 0) {
      this.combo = Math.min(8, this.combo + 1);
      this.comboTimer = 3.2;
      this.score += e.score * this.combo;
      this.onSfx('kill');
      this._burst(e.x, e.z, e.y + 8, '#fb7185', 12);
      this._addFloater(e.x, e.z - 20, `+${e.score * this.combo}`, '#fef08a');
      this.enemies.splice(idx, 1);
    } else {
      this.onSfx('hit');
    }
  }

  _damageBoss(amount, breaksShield) {
    const b = this.boss;
    if (!b || b.finalShutdown) return;

    if (b.shielded) {
      if (breaksShield) {
        b.shielded = false;
        b.stunTimer = 4.0;
        b.shieldTimer = 11.0;
        this._addFloater(b.x, b.z - 42, 'SHIELD SHATTERED!', '#38bdf8');
        this._burst(b.x, b.z, 18, '#38bdf8', 18);
      } else {
        this._addFloater(b.x, b.z - 38, 'SHIELDED! THROW/HACK!', '#fb7185');
        this.onSfx('hit');
        return;
      }
    }

    b.hp -= amount;
    b.hitFlash = 0.14;
    this.onSfx('hit');

    if (b.kind === 'mainframe_overlord' && b.hp <= 1) {
      b.hp = 1;
      b.finalShutdown = true;
      b.shielded = false;
      this._addFloater(b.x, b.z - 46, 'HACK ROOT TERMINAL!', '#4ade80');
      if (!this.terminals.some((t) => t.puzzleId === 'stage10_shutdown')) {
        this._spawnTerminal('stage10_shutdown', 110, 170, true);
      }
      return;
    }

    if (b.hp <= 0) {
      this.score += 1200;
      this.shake = 8;
      this.onSfx('explosion');
      this._burst(b.x, b.z, 18, '#fb7185', 28);
      this._burst(b.x, b.z, 18, '#fef08a', 16);
      this.boss = null;
      // Clear any remaining boss terminal
      for (const p of this.players) {
        if (p.hackingTerminalId) this._cancelHackForSlot(p.slot);
      }
      this.terminals = [];
    }
  }

  _damagePlayer(p, amount) {
    if (p.downed || p.invuln > 0) return;
    p.hp = Math.max(0, p.hp - amount);
    p.invuln = 1.1;
    this.shake = Math.max(this.shake, 4.5);
    this.onSfx('hurt');
    this.onHaptic(p.slot, [55, 25, 55]);
    this._burst(p.x, p.z, p.y + 10, '#fb7185', 10);

    // Cancel hack if player gets hit!
    if (p.hackingTerminalId) {
      this._cancelHackForSlot(p.slot);
    }

    if (p.hp <= 0) {
      p.downed = true;
      p.alive = false;
      p.carrying = null;
      this._addFloater(p.x, p.z - 22, 'DOWN! [A] REVIVE', '#fb7185');
      // Game over only if ALL players are downed
      if (this.players.every((pl) => pl.downed)) {
        this.phase = 'gameover';
        this.onSfx('gameover');
        this.onMusic(null);
      }
    }
  }

  _updateShockwaves(dt) {
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const s = this.shockwaves[i];
      s.radius += s.speed * dt;
      if (s.radius >= s.maxRadius) {
        this.shockwaves.splice(i, 1);
        continue;
      }
      for (const p of this.players) {
        if (p.downed || p.invuln > 0 || s.hitSlots.has(p.slot)) continue;
        // Jumping with B (y >= 10) cleanly vaults over the shockwave!
        if (p.y >= 10) continue;
        const dist = Math.hypot(p.x - s.x, (p.z - s.z) * 1.45);
        if (Math.abs(dist - s.radius) < 11) {
          s.hitSlots.add(p.slot);
          this._damagePlayer(p, 1);
        }
      }
    }
  }

  _updateParticlesAndFloaters(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.x += pt.vx * dt;
      pt.z += pt.vz * dt;
      pt.y = Math.max(0, pt.y + pt.vy * dt);
      pt.vy -= GRAVITY * 0.55 * dt;
      pt.life -= dt;
      if (pt.life <= 0) this.particles.splice(i, 1);
    }
    for (let i = this.floaters.length - 1; i >= 0; i--) {
      const f = this.floaters[i];
      f.y -= 24 * dt;
      f.life -= dt;
      if (f.life <= 0) this.floaters.splice(i, 1);
    }
  }

  _checkStageProgress() {
    if (this.phase !== 'playing') return;
    const enemiesRemaining = this.waveQueue.length + this.enemies.length + (this.boss ? 1 : 0);
    if (enemiesRemaining === 0) {
      this.score += 300 * this.stage;
      this.onSfx('stage_clear');
      if (this.stage >= MAX_STAGE) {
        this.phase = 'victory';
        this.onMusic('victory');
      } else {
        this._enterStage(this.stage + 1);
      }
    }
  }

  getSnapshot() {
    const cfg = getStageConfig(this.stage);
    return {
      phase: this.phase,
      stage: this.stage,
      stageName: cfg.name,
      stageSubtitle: cfg.subtitle,
      theme: cfg.theme,
      score: this.score,
      combo: this.combo,
      shake: Number(this.shake.toFixed(1)),
      soloSlowMo: this._isSoloHacking(),
      enemiesLeft: this.waveQueue.length + this.enemies.length + (this.boss ? 1 : 0),
      players: this.players.map((p) => ({
        slot: p.slot,
        x: Math.round(p.x),
        z: Math.round(p.z),
        y: Math.round(p.y),
        facing: p.facing,
        aimX: Number(p.aimX.toFixed(2)),
        aimZ: Number(p.aimZ.toFixed(2)),
        hp: p.hp,
        maxHp: p.maxHp,
        alive: p.alive,
        downed: p.downed,
        invuln: p.invuln > 0 ? 1 : 0,
        weapon: p.weapon,
        ammo: p.ammo === Infinity ? -1 : p.ammo,
        carrying: p.carrying ? p.carrying.kind : null,
        hacking: Boolean(p.hackingTerminalId),
        anim: Math.floor(p.animTime) % 4,
      })),
      enemies: this.enemies.map((e) => ({
        kind: e.kind,
        x: Math.round(e.x),
        z: Math.round(e.z),
        y: Math.round(e.y),
        hp: e.hp,
        maxHp: e.maxHp,
        r: e.r,
        facing: e.facing,
        stun: e.stunTimer > 0 ? 1 : 0,
        flash: e.hitFlash > 0 ? 1 : 0,
      })),
      boss: this.boss
        ? {
            kind: this.boss.kind,
            name: this.boss.name,
            x: Math.round(this.boss.x),
            z: Math.round(this.boss.z),
            y: Math.round(this.boss.y),
            hp: this.boss.hp,
            maxHp: this.boss.maxHp,
            r: this.boss.r,
            phase: this.boss.phase,
            shielded: this.boss.shielded,
            stun: this.boss.stunTimer > 0 ? 1 : 0,
            flash: this.boss.hitFlash > 0 ? 1 : 0,
            finalShutdown: this.boss.finalShutdown,
          }
        : null,
      throwables: this.throwables.map((o) => ({
        kind: o.kind,
        x: Math.round(o.x),
        z: Math.round(o.z),
        y: Math.round(o.y),
        thrown: o.thrown ? 1 : 0,
      })),
      crates: this.crates.map((c) => ({
        weaponId: c.weaponId,
        x: Math.round(c.x),
        z: Math.round(c.z),
      })),
      terminals: this.terminals.map((t) => ({
        id: t.id,
        puzzleId: t.puzzleId,
        x: Math.round(t.x),
        z: Math.round(t.z),
        active: t.active,
        solved: t.solved,
        hackedBySlot: t.hackedBySlot,
      })),
      shockwaves: this.shockwaves.map((s) => ({
        x: Math.round(s.x),
        z: Math.round(s.z),
        r: Math.round(s.radius),
        color: s.color,
      })),
      bullets: this.bullets.map((b) => ({
        x: Math.round(b.x),
        z: Math.round(b.z),
        y: Math.round(b.y),
        color: b.color,
        size: b.size,
      })),
      particles: this.particles.map((pt) => ({
        x: Math.round(pt.x),
        z: Math.round(pt.z),
        y: Math.round(pt.y),
        color: pt.color,
        size: Math.round(pt.size),
      })),
      floaters: this.floaters.map((f) => ({
        x: Math.round(f.x),
        y: Math.round(f.y),
        text: f.text,
        color: f.color,
      })),
    };
  }
}
