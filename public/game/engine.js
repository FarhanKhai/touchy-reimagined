// TOWER MUST DIE — Pure simulation game engine (runs in browser or headless in Node tests).
// Inspired by Nitrome Must Die: floor-by-floor skyscraper arena action with weapon crates & bosses.

import {
  GAME_WIDTH,
  GAME_HEIGHT,
  GRAVITY,
  WEAPONS,
  CRATE_WEAPON_POOL,
  createEmptyInput,
} from '../shared/constants.js';

const FLOOR_LAYOUTS = [
  // Layout 0: Classic Nitrome symmetry
  [
    { x: 56, y: 196, w: 112, h: 9 },
    { x: 312, y: 196, w: 112, h: 9 },
    { x: 168, y: 146, w: 144, h: 9 },
    { x: 48, y: 98, w: 96, h: 9 },
    { x: 336, y: 98, w: 96, h: 9 },
  ],
  // Layout 1: Twin bridges
  [
    { x: 112, y: 200, w: 256, h: 9 },
    { x: 36, y: 148, w: 116, h: 9 },
    { x: 328, y: 148, w: 116, h: 9 },
    { x: 176, y: 98, w: 128, h: 9 },
  ],
  // Layout 2: Staggered factory catwalks
  [
    { x: 40, y: 204, w: 128, h: 9 },
    { x: 312, y: 204, w: 128, h: 9 },
    { x: 128, y: 158, w: 96, h: 9 },
    { x: 256, y: 158, w: 96, h: 9 },
    { x: 64, y: 108, w: 120, h: 9 },
    { x: 296, y: 108, w: 120, h: 9 },
  ],
  // Layout 3: Pyramid tower
  [
    { x: 72, y: 202, w: 104, h: 9 },
    { x: 304, y: 202, w: 104, h: 9 },
    { x: 140, y: 154, w: 200, h: 9 },
    { x: 192, y: 102, w: 96, h: 9 },
  ],
  // Layout 4: Boss Penthouse arena
  [
    { x: 44, y: 196, w: 100, h: 9 },
    { x: 336, y: 196, w: 100, h: 9 },
    { x: 168, y: 162, w: 144, h: 9 },
    { x: 60, y: 112, w: 84, h: 9 },
    { x: 336, y: 112, w: 84, h: 9 },
  ],
];

const SPAWN_CHUTES = [88, 240, 392];

function rectsOverlap(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function round1(n) {
  return Math.round(n * 10) / 10;
}

export class TowerMustDieEngine {
  constructor({ onSfx = () => {}, onHaptic = () => {} } = {}) {
    this.onSfx = onSfx;
    this.onHaptic = onHaptic;
    this.nextId = 1;
    this.inputs = {
      1: createEmptyInput(),
      2: createEmptyInput(),
    };
    this.prevInputs = {
      1: createEmptyInput(),
      2: createEmptyInput(),
    };
    this.activeSlots = new Set([1]);
    this.resetToTitle();
  }

  resetToTitle() {
    this.phase = 'title'; // 'title' | 'playing' | 'elevator' | 'paused' | 'gameover'
    this.time = 0;
    this.floor = 1;
    this.score = 0;
    this.combo = 1;
    this.comboTimer = 0;
    this.shake = 0;
    this.spawnFlash = 0;
    this.elevatorTimer = 0;
    this.elevatorDuration = 1.65;
    this.platforms = FLOOR_LAYOUTS[0];
    this.players = [this._createPlayer(1)];
    if (this.activeSlots.has(2)) {
      this.players.push(this._createPlayer(2));
    }
    this.enemies = [];
    this.bullets = [];
    this.crates = [];
    this.particles = [];
    this.floaters = [];
    this.waveQueue = [];
    this.spawnTimer = 0;
    this.crateTimer = 2.0;
  }

  _createPlayer(slot) {
    return {
      slot,
      x: slot === 1 ? GAME_WIDTH / 2 - 26 : GAME_WIDTH / 2 + 12,
      y: GAME_HEIGHT - 44,
      w: 14,
      h: 18,
      vx: 0,
      vy: 0,
      facing: slot === 1 ? 1 : -1,
      hp: 5,
      maxHp: 5,
      alive: true,
      onGround: false,
      coyote: 0,
      jumpBuf: 0,
      dropTimer: 0,
      weapon: 'blaster',
      ammo: Infinity,
      fireCd: 0,
      dashTime: 0,
      dashCd: 0,
      invuln: 0.8,
    };
  }

  setPlayerEnabled(slot, enabled) {
    if (slot === 1) return; // P1 is always active
    if (enabled) {
      this.activeSlots.add(2);
      if (!this.players.some((p) => p.slot === 2)) {
        const p2 = this._createPlayer(2);
        this.players.push(p2);
        this._spawnFloater(p2.x + 7, p2.y - 8, 'P2 JOINED!', '#fb7185');
      }
    } else {
      this.activeSlots.delete(2);
      this.players = this.players.filter((p) => p.slot !== 2);
    }
  }

  setInput(slot, inputState) {
    if (!this.inputs[slot]) return;
    this.inputs[slot] = { ...createEmptyInput(), ...inputState };
  }

  startNewGame() {
    this.phase = 'elevator';
    this.floor = 1;
    this.score = 0;
    this.combo = 1;
    this.comboTimer = 0;
    this.shake = 0;
    this.bullets = [];
    this.enemies = [];
    this.crates = [];
    this.particles = [];
    this.floaters = [];
    this.players = [this._createPlayer(1)];
    if (this.activeSlots.has(2)) {
      this.players.push(this._createPlayer(2));
    }
    this._setupFloor(1);
    this.elevatorTimer = 1.1;
    this.elevatorDuration = 1.1;
    this.onSfx('elevator');
  }

  togglePause() {
    if (this.phase === 'playing') {
      this.phase = 'paused';
    } else if (this.phase === 'paused') {
      this.phase = 'playing';
    }
  }

  _setupFloor(floor) {
    this.floor = floor;
    const isBoss = floor % 5 === 0;
    this.platforms = isBoss ? FLOOR_LAYOUTS[4] : FLOOR_LAYOUTS[(floor - 1) % 4];
    this.bullets = [];
    this.enemies = [];
    this.crates = [];

    // Reposition players near elevator & heal/revive
    for (const p of this.players) {
      p.x = p.slot === 1 ? GAME_WIDTH / 2 - 24 : GAME_WIDTH / 2 + 10;
      p.y = GAME_HEIGHT - 18 - p.h;
      p.vx = 0;
      p.vy = 0;
      if (!p.alive) {
        p.alive = true;
        p.hp = Math.max(2, Math.floor(p.maxHp / 2));
        p.weapon = 'blaster';
        p.ammo = Infinity;
      } else if (floor > 1) {
        p.hp = Math.min(p.maxHp, p.hp + 1);
      }
      p.invuln = 1.0;
    }

    // Build wave queue
    this.waveQueue = [];
    if (isBoss) {
      this.waveQueue.push('boss');
      const escorts = Math.min(6, 2 + Math.floor(floor / 5) * 2);
      for (let i = 0; i < escorts; i++) {
        this.waveQueue.push(i % 2 === 0 ? 'drone' : 'slime');
      }
    } else {
      const count = Math.min(26, 5 + floor * 2 + (this.players.length > 1 ? 3 : 0));
      for (let i = 0; i < count; i++) {
        const r = Math.random();
        if (floor === 1) {
          this.waveQueue.push(r < 0.72 ? 'slime' : 'bot');
        } else if (floor === 2) {
          this.waveQueue.push(r < 0.45 ? 'slime' : r < 0.8 ? 'bot' : 'drone');
        } else {
          if (r < 0.3) this.waveQueue.push('slime');
          else if (r < 0.56) this.waveQueue.push('bot');
          else if (r < 0.8) this.waveQueue.push('drone');
          else this.waveQueue.push('charger');
        }
      }
    }

    this.spawnTimer = 0.45;
    this.crateTimer = 1.6;
    this._spawnCrate();
  }

  _spawnCrate() {
    if (this.crates.length >= 2) return;
    const plat = this.platforms[Math.floor(Math.random() * this.platforms.length)];
    const weapon = CRATE_WEAPON_POOL[Math.floor(Math.random() * CRATE_WEAPON_POOL.length)];
    const x = Math.max(24, Math.min(GAME_WIDTH - 40, plat.x + 12 + Math.random() * Math.max(8, plat.w - 38)));
    this.crates.push({
      id: this.nextId++,
      x,
      y: plat.y - 16,
      w: 14,
      h: 14,
      weapon,
      life: 16,
    });
  }

  _spawnEnemy(kind) {
    const chuteX = SPAWN_CHUTES[Math.floor(Math.random() * SPAWN_CHUTES.length)];
    this.spawnFlash = 0.25;
    const scale = 1 + (this.floor - 1) * 0.14;

    if (kind === 'boss') {
      const tier = Math.max(1, Math.floor(this.floor / 5));
      const maxHp = 44 + tier * 24 + (this.players.length > 1 ? 20 : 0);
      this.enemies.push({
        id: this.nextId++,
        kind: 'boss',
        name: `WARDEN MK-${tier}`,
        x: GAME_WIDTH / 2 - 22,
        y: 36,
        w: 44,
        h: 36,
        vx: 72,
        vy: 0,
        facing: 1,
        hp: maxHp,
        maxHp,
        hitFlash: 0,
        aiTimer: 1.4,
        shootTimer: 1.6,
        chargeTimer: 0,
        phaseDir: 1,
      });
      this.onSfx('boss_roar');
      this.shake = Math.max(this.shake, 7);
      return;
    }

    const specs = {
      slime: { w: 14, h: 12, hp: Math.round(2 * scale), speed: 68 },
      bot: { w: 14, h: 16, hp: Math.round(3 * scale), speed: 54 },
      drone: { w: 15, h: 12, hp: Math.round(2 * scale), speed: 74 },
      charger: { w: 18, h: 16, hp: Math.round(5 * scale), speed: 46 },
    };
    const s = specs[kind] || specs.slime;
    this.enemies.push({
      id: this.nextId++,
      kind,
      x: chuteX - s.w / 2,
      y: 20,
      w: s.w,
      h: s.h,
      vx: (Math.random() < 0.5 ? -1 : 1) * s.speed,
      vy: 30,
      facing: Math.random() < 0.5 ? -1 : 1,
      hp: s.hp,
      maxHp: s.hp,
      hitFlash: 0,
      aiTimer: 0.7 + Math.random() * 0.8,
      shootTimer: 1.3 + Math.random() * 1.4,
      chargeTimer: 0,
      onGround: false,
    });
  }

  _spawnParticles(x, y, color, count = 8, speed = 130) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 25 + Math.random() * speed;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 35,
        size: 2 + Math.floor(Math.random() * 2.5),
        color,
        life: 0.22 + Math.random() * 0.28,
        maxLife: 0.5,
      });
    }
    if (this.particles.length > 90) {
      this.particles.splice(0, this.particles.length - 90);
    }
  }

  _spawnFloater(x, y, text, color = '#fef08a') {
    this.floaters.push({ x, y, text, color, life: 0.95, maxLife: 0.95 });
    if (this.floaters.length > 16) this.floaters.shift();
  }

  _pressedEdge(slot, key) {
    return Boolean(this.inputs[slot]?.[key] && !this.prevInputs[slot]?.[key]);
  }

  step(dt) {
    const clampedDt = Math.min(0.05, Math.max(0.001, dt));
    this.time += clampedDt;
    if (this.shake > 0) this.shake = Math.max(0, this.shake - clampedDt * 18);
    if (this.spawnFlash > 0) this.spawnFlash = Math.max(0, this.spawnFlash - clampedDt);

    // Handle start/pause edges from any active player
    const anyStart = this._pressedEdge(1, 'start') || this._pressedEdge(2, 'start');
    const anyJumpEdge = this._pressedEdge(1, 'jump') || this._pressedEdge(2, 'jump');

    if (this.phase === 'title') {
      if (anyStart || anyJumpEdge) {
        this.startNewGame();
      }
      this._commitPrevInputs();
      return;
    }

    if (this.phase === 'gameover') {
      if (anyStart || anyJumpEdge) {
        this.startNewGame();
      }
      this._commitPrevInputs();
      return;
    }

    if (anyStart) {
      this.togglePause();
      this._commitPrevInputs();
      return;
    }

    if (this.phase === 'paused') {
      this._commitPrevInputs();
      return;
    }

    if (this.phase === 'elevator') {
      this.elevatorTimer -= clampedDt;
      this._updateParticlesAndFloaters(clampedDt);
      if (this.elevatorTimer <= 0) {
        this.phase = 'playing';
      }
      this._commitPrevInputs();
      return;
    }

    // Combo decay
    if (this.comboTimer > 0) {
      this.comboTimer -= clampedDt;
      if (this.comboTimer <= 0) this.combo = 1;
    }

    // Wave spawning
    const maxConcurrent = this.floor % 5 === 0 ? 5 : Math.min(9, 4 + Math.floor(this.floor / 2));
    if (this.waveQueue.length > 0 && this.enemies.length < maxConcurrent) {
      this.spawnTimer -= clampedDt;
      if (this.spawnTimer <= 0) {
        const nextKind = this.waveQueue.shift();
        this._spawnEnemy(nextKind);
        this.spawnTimer = nextKind === 'boss' ? 1.8 : Math.max(0.45, 1.35 - this.floor * 0.05);
      }
    }

    // Crate spawning
    this.crateTimer -= clampedDt;
    if (this.crateTimer <= 0) {
      this._spawnCrate();
      this.crateTimer = 5.5 + Math.random() * 2.5;
    }

    // Update players
    for (const p of this.players) {
      this._updatePlayer(p, clampedDt);
    }

    // Update crates
    for (let i = this.crates.length - 1; i >= 0; i--) {
      const c = this.crates[i];
      c.life -= clampedDt;
      let picked = false;
      for (const p of this.players) {
        if (!p.alive) continue;
        if (rectsOverlap(p, c)) {
          const wDef = WEAPONS[c.weapon];
          p.weapon = c.weapon;
          p.ammo = wDef.ammo;
          this.score += 50;
          this.onSfx('pickup');
          this.onHaptic(p.slot, [18, 20, 28]);
          this._spawnParticles(c.x + c.w / 2, c.y + c.h / 2, wDef.color, 12, 110);
          this._spawnFloater(p.x + p.w / 2, p.y - 6, wDef.label, wDef.color);
          picked = true;
          break;
        }
      }
      if (picked || c.life <= 0) {
        this.crates.splice(i, 1);
      }
    }

    // Update enemies
    for (const e of this.enemies) {
      this._updateEnemy(e, clampedDt);
    }

    // Update bullets
    this._updateBullets(clampedDt);

    // Check enemy-player contact damage
    for (const p of this.players) {
      if (!p.alive || p.invuln > 0 || p.dashTime > 0) continue;
      for (const e of this.enemies) {
        if (rectsOverlap(p, e)) {
          this._damagePlayer(p, 1, p.x + p.w / 2 < e.x + e.w / 2 ? -1 : 1);
          break;
        }
      }
    }

    // Update particles & floating text
    this._updateParticlesAndFloaters(clampedDt);

    // Check Game Over
    if (this.players.every((p) => !p.alive)) {
      this.phase = 'gameover';
      this.onSfx('gameover');
      this.onHaptic(null, [80, 40, 120]);
    } else if (this.waveQueue.length === 0 && this.enemies.length === 0) {
      // Floor Cleared! Ascend elevator!
      this.score += 250 * this.floor;
      this.onSfx('elevator');
      this.onHaptic(null, [25, 30, 45]);
      this._spawnFloater(GAME_WIDTH / 2, 120, `FLOOR ${this.floor} CLEAR!`, '#4ade80');
      this._setupFloor(this.floor + 1);
      this.phase = 'elevator';
      this.elevatorTimer = 1.65;
      this.elevatorDuration = 1.65;
    }

    this._commitPrevInputs();
  }

  _updatePlayer(p, dt) {
    if (!p.alive) return;
    const inp = this.inputs[p.slot] || createEmptyInput();
    const prev = this.prevInputs[p.slot] || createEmptyInput();

    if (p.invuln > 0) p.invuln = Math.max(0, p.invuln - dt);
    if (p.fireCd > 0) p.fireCd = Math.max(0, p.fireCd - dt);
    if (p.dashCd > 0) p.dashCd = Math.max(0, p.dashCd - dt);
    if (p.dropTimer > 0) p.dropTimer = Math.max(0, p.dropTimer - dt);

    const moveDir = (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
    if (moveDir !== 0) p.facing = moveDir;

    // Dash edge
    if (inp.dash && !prev.dash && p.dashCd <= 0) {
      p.dashTime = 0.14;
      p.dashCd = 0.72;
      p.vy = 0;
      p.vx = p.facing * 350;
      this.onSfx('dash');
      this.onHaptic(p.slot, [15]);
      this._spawnParticles(p.x + p.w / 2, p.y + p.h / 2, '#e0f2fe', 6, 70);
    }

    if (p.dashTime > 0) {
      p.dashTime = Math.max(0, p.dashTime - dt);
    } else {
      const targetVx = moveDir * 162;
      const accel = p.onGround ? 1450 : 980;
      if (p.vx < targetVx) p.vx = Math.min(targetVx, p.vx + accel * dt);
      else if (p.vx > targetVx) p.vx = Math.max(targetVx, p.vx - accel * dt);

      // Jump buffering & coyote time
      if (inp.jump && !prev.jump) {
        if (inp.down && p.onGround && p.y + p.h < GAME_HEIGHT - 22) {
          p.dropTimer = 0.2;
          p.onGround = false;
        } else {
          p.jumpBuf = 0.11;
        }
      } else {
        p.jumpBuf = Math.max(0, p.jumpBuf - dt);
      }

      if (p.onGround) p.coyote = 0.09;
      else p.coyote = Math.max(0, p.coyote - dt);

      if (p.jumpBuf > 0 && p.coyote > 0) {
        p.vy = -318;
        p.onGround = false;
        p.coyote = 0;
        p.jumpBuf = 0;
        this.onSfx('jump');
        this._spawnParticles(p.x + p.w / 2, p.y + p.h, '#cbd5e1', 5, 60);
      }

      // Variable jump height when releasing early
      if (!inp.jump && p.vy < -140) {
        p.vy += GRAVITY * 0.85 * dt;
      }

      p.vy = Math.min(460, p.vy + GRAVITY * dt);
    }

    // Move X & collide outer walls
    p.x += p.vx * dt;
    if (p.x < 16) {
      p.x = 16;
      p.vx = 0;
    } else if (p.x + p.w > GAME_WIDTH - 16) {
      p.x = GAME_WIDTH - 16 - p.w;
      p.vx = 0;
    }

    // Move Y & collide floor/ceiling/jump-through platforms
    const prevBottom = p.y + p.h;
    p.y += p.vy * dt;
    p.onGround = false;

    if (p.y < 16) {
      p.y = 16;
      if (p.vy < 0) p.vy = 0;
    }

    // Jump-through platforms
    if (p.vy >= 0 && p.dropTimer <= 0) {
      for (const plat of this.platforms) {
        const horiz = p.x + p.w > plat.x + 2 && p.x < plat.x + plat.w - 2;
        if (horiz && prevBottom <= plat.y + 4 && p.y + p.h >= plat.y) {
          p.y = plat.y - p.h;
          p.vy = 0;
          p.onGround = true;
          break;
        }
      }
    }

    // Solid bottom floor
    if (p.y + p.h >= GAME_HEIGHT - 18) {
      p.y = GAME_HEIGHT - 18 - p.h;
      p.vy = 0;
      p.onGround = true;
    }

    // Shooting
    if (inp.shoot && p.fireCd <= 0) {
      this._fireWeapon(p, inp);
    }
  }

  _fireWeapon(p, inp) {
    const wDef = WEAPONS[p.weapon] || WEAPONS.blaster;
    p.fireCd = wDef.cooldown;

    // Aim straight up when holding up without left/right, or diagonally / horizontally
    let baseAngle = p.facing > 0 ? 0 : Math.PI;
    if (inp.up && !inp.left && !inp.right) {
      baseAngle = -Math.PI / 2;
    } else if (inp.up) {
      baseAngle = p.facing > 0 ? -Math.PI / 4 : (-3 * Math.PI) / 4;
    }

    const originX = p.x + p.w / 2 + Math.cos(baseAngle) * 8;
    const originY = p.y + 9 + Math.sin(baseAngle) * 6;

    for (let i = 0; i < wDef.pellets; i++) {
      const spread = (Math.random() - 0.5) * wDef.spread;
      const angle = baseAngle + spread;
      this.bullets.push({
        id: this.nextId++,
        owner: 'player',
        slot: p.slot,
        weapon: wDef.id,
        x: originX,
        y: originY,
        vx: Math.cos(angle) * wDef.speed,
        vy: Math.sin(angle) * wDef.speed,
        damage: wDef.damage,
        size: wDef.size,
        color: wDef.color,
        pierce: wDef.pierce,
        bounce: wDef.bounce,
        explosive: wDef.explosive,
        life: wDef.life,
        hitSet: new Set(),
      });
    }

    // Slight recoil feel
    if (p.dashTime <= 0) {
      p.vx -= Math.cos(baseAngle) * Math.min(45, wDef.shake * 14);
    }
    this.shake = Math.max(this.shake, wDef.shake * 0.75);
    this.onSfx(`shoot_${wDef.id}`);
    if (wDef.shake >= 3) this.onHaptic(p.slot, [12]);

    if (Number.isFinite(p.ammo)) {
      p.ammo -= 1;
      if (p.ammo <= 0) {
        p.weapon = 'blaster';
        p.ammo = Infinity;
        this._spawnFloater(p.x + p.w / 2, p.y - 6, 'OUT OF AMMO', '#94a3b8');
      }
    }
  }

  _nearestAlivePlayer(x, y) {
    let best = null;
    let bestDist = Infinity;
    for (const p of this.players) {
      if (!p.alive) continue;
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < bestDist) {
        bestDist = d;
        best = p;
      }
    }
    return best;
  }

  _updateEnemy(e, dt) {
    if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - dt);
    const target = this._nearestAlivePlayer(e.x, e.y);

    if (e.kind === 'boss') {
      // Hovering pattern across upper/mid arena
      e.x += e.vx * dt;
      if (e.x < 28) {
        e.x = 28;
        e.vx = Math.abs(e.vx);
      } else if (e.x + e.w > GAME_WIDTH - 28) {
        e.x = GAME_WIDTH - 28 - e.w;
        e.vx = -Math.abs(e.vx);
      }
      e.y = 58 + Math.sin(this.time * 2.1) * 32;

      e.shootTimer -= dt;
      if (e.chargeTimer > 0) {
        e.chargeTimer -= dt;
        if (e.chargeTimer <= 0) {
          // Unleash horizontal laser wave
          for (const dir of [-1, 1]) {
            this.bullets.push({
              id: this.nextId++,
              owner: 'enemy',
              weapon: 'boss_orb',
              x: e.x + e.w / 2 + dir * 20,
              y: e.y + e.h / 2,
              vx: dir * 220,
              vy: 0,
              damage: 1,
              size: 7,
              color: '#22d3ee',
              life: 2.2,
            });
          }
          this.onSfx('shoot_laser');
          this.shake = Math.max(this.shake, 4);
        }
      } else if (e.shootTimer <= 0 && target) {
        if (Math.random() < 0.42) {
          e.chargeTimer = 0.7;
          e.shootTimer = 2.0;
        } else {
          // 3-way aimed plasma fan
          const base = Math.atan2(target.y - e.y, target.x - e.x);
          for (const off of [-0.28, 0, 0.28]) {
            this.bullets.push({
              id: this.nextId++,
              owner: 'enemy',
              weapon: 'enemy_bolt',
              x: e.x + e.w / 2,
              y: e.y + e.h - 4,
              vx: Math.cos(base + off) * 145,
              vy: Math.sin(base + off) * 145,
              damage: 1,
              size: 5,
              color: '#fb7185',
              life: 2.8,
            });
          }
          this.onSfx('shoot_blaster');
          e.shootTimer = Math.max(1.1, 1.9 - this.floor * 0.04);
        }
      }
      return;
    }

    if (e.kind === 'drone') {
      if (target) {
        const dx = target.x - e.x;
        const dy = target.y - 18 - e.y;
        const dist = Math.hypot(dx, dy) || 1;
        e.vx += ((dx / dist) * 95 - e.vx) * Math.min(1, dt * 2.5);
        e.vy += ((dy / dist) * 75 - e.vy) * Math.min(1, dt * 2.5);
        e.facing = dx >= 0 ? 1 : -1;
      }
      e.x = Math.max(18, Math.min(GAME_WIDTH - 18 - e.w, e.x + e.vx * dt));
      e.y = Math.max(20, Math.min(GAME_HEIGHT - 36 - e.h, e.y + e.vy * dt));
      return;
    }

    // Grounded enemies: slime, bot, charger
    e.vy = Math.min(440, e.vy + GRAVITY * dt);

    if (e.kind === 'slime') {
      e.aiTimer -= dt;
      if (e.onGround && e.aiTimer <= 0) {
        const dir = target ? (target.x >= e.x ? 1 : -1) : e.facing;
        e.facing = dir;
        e.vx = dir * (66 + Math.random() * 28);
        e.vy = -215 - Math.random() * 55;
        e.aiTimer = 0.65 + Math.random() * 0.55;
      }
    } else if (e.kind === 'bot') {
      e.facing = e.vx >= 0 ? 1 : -1;
      e.shootTimer -= dt;
      if (e.shootTimer <= 0 && target && Math.abs(target.y - e.y) < 60) {
        const dir = target.x >= e.x ? 1 : -1;
        e.facing = dir;
        this.bullets.push({
          id: this.nextId++,
          owner: 'enemy',
          weapon: 'enemy_bolt',
          x: e.x + e.w / 2 + dir * 7,
          y: e.y + 7,
          vx: dir * 135,
          vy: 0,
          damage: 1,
          size: 4,
          color: '#f43f5e',
          life: 2.5,
        });
        e.shootTimer = 1.9 + Math.random() * 1.1;
      }
    } else if (e.kind === 'charger') {
      e.aiTimer -= dt;
      if (target && Math.abs(target.y - e.y) < 30 && e.aiTimer <= 0) {
        e.facing = target.x >= e.x ? 1 : -1;
        e.vx = e.facing * 155;
        e.aiTimer = 1.3;
      } else if (Math.abs(e.vx) > 60) {
        e.vx *= 0.985;
      }
    }

    e.x += e.vx * dt;
    if (e.x < 16) {
      e.x = 16;
      e.vx = Math.abs(e.vx);
      e.facing = 1;
    } else if (e.x + e.w > GAME_WIDTH - 16) {
      e.x = GAME_WIDTH - 16 - e.w;
      e.vx = -Math.abs(e.vx);
      e.facing = -1;
    }

    const prevBottom = e.y + e.h;
    e.y += e.vy * dt;
    e.onGround = false;

    if (e.vy >= 0) {
      for (const plat of this.platforms) {
        const horiz = e.x + e.w > plat.x + 2 && e.x < plat.x + plat.w - 2;
        if (horiz && prevBottom <= plat.y + 5 && e.y + e.h >= plat.y) {
          e.y = plat.y - e.h;
          e.vy = 0;
          e.onGround = true;
          if (e.kind === 'slime') e.vx *= 0.4;
          break;
        }
      }
    }

    if (e.y + e.h >= GAME_HEIGHT - 18) {
      e.y = GAME_HEIGHT - 18 - e.h;
      e.vy = 0;
      e.onGround = true;
      if (e.kind === 'slime') e.vx *= 0.4;
    }
  }

  _updateBullets(dt) {
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i];
      b.life -= dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;

      let remove = b.life <= 0;

      // Wall bounce or removal
      const hitLeft = b.x < 16;
      const hitRight = b.x > GAME_WIDTH - 16;
      const hitTop = b.y < 16;
      const hitBot = b.y > GAME_HEIGHT - 18;

      if (hitLeft || hitRight || hitTop || hitBot) {
        if (b.bounce > 0) {
          b.bounce -= 1;
          if (hitLeft || hitRight) {
            b.vx = -b.vx;
            b.x = Math.max(17, Math.min(GAME_WIDTH - 17, b.x));
          }
          if (hitTop || hitBot) {
            b.vy = -b.vy;
            b.y = Math.max(17, Math.min(GAME_HEIGHT - 19, b.y));
          }
        } else {
          if (b.explosive > 0) this._explode(b.x, b.y, b.explosive, b.damage);
          remove = true;
        }
      }

      if (!remove && b.owner === 'player') {
        const bRect = { x: b.x - b.size / 2, y: b.y - b.size / 2, w: b.size, h: b.size };
        for (let j = this.enemies.length - 1; j >= 0; j--) {
          const e = this.enemies[j];
          if (b.hitSet && b.hitSet.has(e.id)) continue;
          if (rectsOverlap(bRect, e)) {
            if (b.explosive > 0) {
              this._explode(b.x, b.y, b.explosive, b.damage);
              remove = true;
              break;
            }
            this._damageEnemy(e, b.damage, j);
            if (b.pierce) {
              b.hitSet.add(e.id);
            } else {
              remove = true;
              break;
            }
          }
        }
      } else if (!remove && b.owner === 'enemy') {
        const bRect = { x: b.x - b.size / 2, y: b.y - b.size / 2, w: b.size, h: b.size };
        for (const p of this.players) {
          if (!p.alive || p.invuln > 0 || p.dashTime > 0) continue;
          if (rectsOverlap(bRect, p)) {
            this._damagePlayer(p, b.damage, b.vx >= 0 ? 1 : -1);
            remove = true;
            break;
          }
        }
      }

      if (remove) this.bullets.splice(i, 1);
    }
  }

  _explode(x, y, radius, damage) {
    this.onSfx('explosion');
    this.shake = Math.max(this.shake, 6.5);
    this._spawnParticles(x, y, '#fb923c', 16, 170);
    this._spawnParticles(x, y, '#fef08a', 10, 120);
    for (let j = this.enemies.length - 1; j >= 0; j--) {
      const e = this.enemies[j];
      const cx = e.x + e.w / 2;
      const cy = e.y + e.h / 2;
      if (Math.hypot(cx - x, cy - y) <= radius + Math.max(e.w, e.h) * 0.5) {
        this._damageEnemy(e, damage, j);
      }
    }
  }

  _damageEnemy(e, amount, index) {
    e.hp -= amount;
    e.hitFlash = 0.09;
    if (e.hp <= 0) {
      this.enemies.splice(index, 1);
      const pts = (e.kind === 'boss' ? 1000 : e.kind === 'charger' ? 150 : 100) * this.combo;
      this.score += pts;
      this.combo = Math.min(8, this.combo + 1);
      this.comboTimer = 3.2;
      this.shake = Math.max(this.shake, e.kind === 'boss' ? 9 : 2.5);
      this.onSfx(e.kind === 'boss' ? 'explosion' : 'kill');
      const color = e.kind === 'slime' ? '#4ade80' : e.kind === 'drone' ? '#c084fc' : '#fb7185';
      this._spawnParticles(e.x + e.w / 2, e.y + e.h / 2, color, e.kind === 'boss' ? 30 : 12, 160);
      this._spawnFloater(e.x + e.w / 2, e.y, `+${pts}`, '#fef08a');
    } else {
      this.onSfx('hit');
      this._spawnParticles(e.x + e.w / 2, e.y + e.h / 2, '#ffffff', 3, 70);
    }
  }

  _damagePlayer(p, amount, knockDir) {
    p.hp = Math.max(0, p.hp - amount);
    p.invuln = 1.25;
    p.vx = knockDir * 170;
    p.vy = -170;
    this.combo = 1;
    this.shake = Math.max(this.shake, 5.5);
    this.onSfx('hurt');
    this.onHaptic(p.slot, [45, 25, 45]);
    this._spawnParticles(p.x + p.w / 2, p.y + p.h / 2, '#fb7185', 14, 140);

    if (p.hp <= 0) {
      p.alive = false;
      this._spawnFloater(p.x + p.w / 2, p.y - 6, `P${p.slot} DOWN!`, '#f43f5e');
    }
  }

  _updateParticlesAndFloaters(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life -= dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vy += 320 * dt;
      if (pt.life <= 0) this.particles.splice(i, 1);
    }
    for (let i = this.floaters.length - 1; i >= 0; i--) {
      const f = this.floaters[i];
      f.life -= dt;
      f.y -= 22 * dt;
      if (f.life <= 0) this.floaters.splice(i, 1);
    }
  }

  _commitPrevInputs() {
    this.prevInputs[1] = { ...this.inputs[1] };
    this.prevInputs[2] = { ...this.inputs[2] };
  }

  /**
   * Produces a compact, JSON-serializable snapshot for both local rendering
   * and ultra-lightweight phone Mirror Mode streaming (~1-3 KB per packet).
   */
  getSnapshot() {
    const boss = this.enemies.find((e) => e.kind === 'boss');
    return {
      phase: this.phase,
      time: round1(this.time),
      floor: this.floor,
      score: this.score,
      combo: this.combo,
      shake: round1(this.shake),
      spawnFlash: round1(this.spawnFlash),
      elevatorProgress: this.phase === 'elevator' ? round1(Math.max(0, this.elevatorTimer / this.elevatorDuration)) : 0,
      enemiesLeft: this.enemies.length + this.waveQueue.length,
      platforms: this.platforms,
      boss: boss ? { name: boss.name, hp: boss.hp, maxHp: boss.maxHp } : null,
      players: this.players.map((p) => ({
        slot: p.slot,
        x: round1(p.x),
        y: round1(p.y),
        w: p.w,
        h: p.h,
        vx: Math.round(p.vx),
        facing: p.facing,
        hp: p.hp,
        maxHp: p.maxHp,
        alive: p.alive,
        onGround: p.onGround,
        weapon: p.weapon,
        ammo: Number.isFinite(p.ammo) ? p.ammo : null,
        dashTime: round1(p.dashTime),
        dashCd: round1(p.dashCd),
        invuln: round1(p.invuln),
      })),
      enemies: this.enemies.map((e) => ({
        id: e.id,
        kind: e.kind,
        x: round1(e.x),
        y: round1(e.y),
        w: e.w,
        h: e.h,
        facing: e.facing,
        hp: e.hp,
        maxHp: e.maxHp,
        hitFlash: e.hitFlash > 0 ? 1 : 0,
        chargeTimer: round1(e.chargeTimer || 0),
      })),
      crates: this.crates.map((c) => ({
        id: c.id,
        x: Math.round(c.x),
        y: Math.round(c.y),
        w: c.w,
        h: c.h,
        weapon: c.weapon,
      })),
      bullets: this.bullets.map((b) => ({
        x: Math.round(b.x),
        y: Math.round(b.y),
        weapon: b.weapon,
        size: b.size,
        color: b.color,
      })),
      particles: this.particles.map((pt) => ({
        x: Math.round(pt.x),
        y: Math.round(pt.y),
        size: pt.size,
        color: pt.color,
        alpha: round1(pt.life / pt.maxLife),
      })),
      floaters: this.floaters.map((f) => ({
        x: Math.round(f.x),
        y: Math.round(f.y),
        text: f.text,
        color: f.color,
        alpha: round1(f.life / f.maxLife),
      })),
    };
  }
}
