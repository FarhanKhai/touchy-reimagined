// Hybrid Retro Arcade Audio Engine:
// - Plays bundled CC0 chiptune SFX (.wav) and looping BGM (.mp3) from /assets/
// - Automatically falls back to crisp procedural Web Audio synthesis if a file isn't ready

const SFX_FILES = {
  jump: '/assets/sfx/jump.wav',
  shoot_blaster: '/assets/sfx/shoot_blaster.wav',
  shoot_shotgun: '/assets/sfx/shoot_shotgun.wav',
  shoot_laser: '/assets/sfx/shoot_laser.wav',
  shoot_emp: '/assets/sfx/shoot_emp.wav',
  shoot_sawdisc: '/assets/sfx/shoot_sawdisc.wav',
  hit: '/assets/sfx/hit.wav',
  kill: '/assets/sfx/kill.wav',
  explosion: '/assets/sfx/explosion.wav',
  hurt: '/assets/sfx/hurt.wav',
  pickup: '/assets/sfx/pickup.wav',
  throw: '/assets/sfx/throw.wav',
  hack_key: '/assets/sfx/hack_key.wav',
  hack_ok: '/assets/sfx/hack_ok.wav',
  hack_err: '/assets/sfx/hack_err.wav',
  revive: '/assets/sfx/revive.wav',
  shockwave: '/assets/sfx/shockwave.wav',
  stage_clear: '/assets/sfx/stage_clear.wav',
  boss_roar: '/assets/sfx/boss_roar.wav',
  gameover: '/assets/sfx/gameover.wav',
};

const BGM_FILES = {
  stage: '/assets/music/stage_bgm.mp3',
  boss: '/assets/music/boss_bgm.mp3',
  victory: '/assets/music/victory_bgm.mp3',
};

export class RetroAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.buffers = new Map();
    this.loadingStarted = false;
    this.bgmTracks = new Map();
    this.currentBgmKey = null;
    this.bgmVolume = 0.28;
  }

  unlock() {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (!this.loadingStarted) {
      this.loadingStarted = true;
      this._preloadSfx();
      this._initBgm();
    }
    if (!this.muted && this.currentBgmKey) {
      this._playBgmElement(this.currentBgmKey);
    }
  }

  _preloadSfx() {
    if (!this.ctx || typeof fetch === 'undefined') return;
    for (const [key, url] of Object.entries(SFX_FILES)) {
      fetch(url)
        .then((r) => (r.ok ? r.arrayBuffer() : null))
        .then((buf) => (buf && this.ctx ? this.ctx.decodeAudioData(buf) : null))
        .then((decoded) => {
          if (decoded) this.buffers.set(key, decoded);
        })
        .catch(() => {});
    }
  }

  _initBgm() {
    if (typeof Audio === 'undefined') return;
    for (const [key, url] of Object.entries(BGM_FILES)) {
      const el = new Audio(url);
      el.loop = key !== 'victory';
      el.volume = this.bgmVolume;
      el.preload = 'auto';
      this.bgmTracks.set(key, el);
    }
  }

  setMusic(trackKey) {
    if (trackKey === this.currentBgmKey) return;
    // Pause previous
    if (this.currentBgmKey) {
      const prev = this.bgmTracks.get(this.currentBgmKey);
      if (prev) {
        prev.pause();
        prev.currentTime = 0;
      }
    }
    this.currentBgmKey = trackKey || null;
    if (!this.muted && this.currentBgmKey) {
      this._playBgmElement(this.currentBgmKey);
    }
  }

  _playBgmElement(key) {
    const el = this.bgmTracks.get(key);
    if (!el) return;
    el.volume = this.bgmVolume;
    el.play().catch(() => {});
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    for (const el of this.bgmTracks.values()) {
      if (this.muted) {
        el.pause();
      }
    }
    if (!this.muted && this.currentBgmKey) {
      this._playBgmElement(this.currentBgmKey);
    }
  }

  _playBuffer(key, volume = 0.35) {
    if (!this.ctx || this.ctx.state !== 'running') return false;
    const buffer = this.buffers.get(key);
    if (!buffer) return false;
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const gain = this.ctx.createGain();
    gain.gain.value = volume;
    src.connect(gain);
    gain.connect(this.ctx.destination);
    src.start(0);
    return true;
  }

  _tone({ type = 'square', freq = 440, endFreq = null, duration = 0.08, gain = 0.08, delay = 0 }) {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const vol = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }
    vol.gain.setValueAtTime(gain, now);
    vol.gain.exponentialRampToValueAtTime(0.0008, now + duration);
    osc.connect(vol);
    vol.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.01);
  }

  _noise({ duration = 0.14, gain = 0.1, filterFreq = 900 }) {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const length = Math.floor(this.ctx.sampleRate * duration);
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(filterFreq, now);
    const vol = this.ctx.createGain();
    vol.gain.setValueAtTime(gain, now);
    vol.gain.exponentialRampToValueAtTime(0.001, now + duration);
    src.connect(filter);
    filter.connect(vol);
    vol.connect(this.ctx.destination);
    src.start(now);
  }

  play(sfx) {
    if (this.muted || !this.ctx) return;
    // Prefer bundled CC0 WAV SFX when loaded
    if (this._playBuffer(sfx, sfx === 'explosion' || sfx === 'boss_roar' ? 0.42 : 0.28)) {
      return;
    }
    // Procedural fallback
    switch (sfx) {
      case 'jump':
        this._tone({ type: 'square', freq: 240, endFreq: 560, duration: 0.09, gain: 0.055 });
        break;
      case 'shoot_blaster':
        this._tone({ type: 'square', freq: 680, endFreq: 220, duration: 0.06, gain: 0.045 });
        break;
      case 'shoot_shotgun':
        this._noise({ duration: 0.12, gain: 0.09, filterFreq: 1400 });
        this._tone({ type: 'sawtooth', freq: 210, endFreq: 75, duration: 0.11, gain: 0.06 });
        break;
      case 'shoot_laser':
        this._tone({ type: 'sawtooth', freq: 1200, endFreq: 260, duration: 0.14, gain: 0.06 });
        break;
      case 'shoot_emp':
        this._tone({ type: 'triangle', freq: 520, endFreq: 110, duration: 0.16, gain: 0.07 });
        break;
      case 'shoot_sawdisc':
        this._tone({ type: 'sawtooth', freq: 520, endFreq: 780, duration: 0.09, gain: 0.05 });
        break;
      case 'pickup':
        this._tone({ type: 'square', freq: 523, duration: 0.05, gain: 0.06, delay: 0 });
        this._tone({ type: 'square', freq: 784, duration: 0.08, gain: 0.06, delay: 0.05 });
        break;
      case 'throw':
        this._tone({ type: 'triangle', freq: 280, endFreq: 620, duration: 0.09, gain: 0.065 });
        break;
      case 'hack_key':
        this._tone({ type: 'square', freq: 920, endFreq: 1180, duration: 0.04, gain: 0.05 });
        break;
      case 'hack_ok':
        this._tone({ type: 'square', freq: 523, duration: 0.06, gain: 0.06, delay: 0 });
        this._tone({ type: 'square', freq: 659, duration: 0.06, gain: 0.06, delay: 0.06 });
        this._tone({ type: 'square', freq: 1046, duration: 0.12, gain: 0.07, delay: 0.12 });
        break;
      case 'hack_err':
        this._tone({ type: 'sawtooth', freq: 180, endFreq: 95, duration: 0.16, gain: 0.07 });
        break;
      case 'revive':
        this._tone({ type: 'triangle', freq: 440, duration: 0.07, gain: 0.06, delay: 0 });
        this._tone({ type: 'triangle', freq: 660, duration: 0.07, gain: 0.06, delay: 0.07 });
        this._tone({ type: 'triangle', freq: 880, duration: 0.12, gain: 0.07, delay: 0.14 });
        break;
      case 'shockwave':
        this._noise({ duration: 0.2, gain: 0.1, filterFreq: 500 });
        this._tone({ type: 'sawtooth', freq: 160, endFreq: 45, duration: 0.22, gain: 0.08 });
        break;
      case 'hit':
        this._tone({ type: 'square', freq: 190, endFreq: 110, duration: 0.05, gain: 0.05 });
        break;
      case 'kill':
        this._noise({ duration: 0.11, gain: 0.07, filterFreq: 1100 });
        this._tone({ type: 'square', freq: 340, endFreq: 680, duration: 0.08, gain: 0.045 });
        break;
      case 'explosion':
        this._noise({ duration: 0.24, gain: 0.12, filterFreq: 650 });
        this._tone({ type: 'sawtooth', freq: 140, endFreq: 38, duration: 0.22, gain: 0.08 });
        break;
      case 'hurt':
        this._tone({ type: 'sawtooth', freq: 260, endFreq: 85, duration: 0.16, gain: 0.08 });
        break;
      case 'stage_clear':
        this._tone({ type: 'triangle', freq: 440, duration: 0.08, gain: 0.06, delay: 0 });
        this._tone({ type: 'triangle', freq: 554, duration: 0.08, gain: 0.06, delay: 0.08 });
        this._tone({ type: 'triangle', freq: 659, duration: 0.08, gain: 0.06, delay: 0.16 });
        this._tone({ type: 'triangle', freq: 880, duration: 0.18, gain: 0.07, delay: 0.24 });
        break;
      case 'boss_roar':
        this._tone({ type: 'sawtooth', freq: 140, endFreq: 55, duration: 0.35, gain: 0.09 });
        break;
      case 'gameover':
        this._tone({ type: 'sawtooth', freq: 330, duration: 0.16, gain: 0.07, delay: 0 });
        this._tone({ type: 'sawtooth', freq: 247, duration: 0.16, gain: 0.07, delay: 0.16 });
        this._tone({ type: 'sawtooth', freq: 165, duration: 0.32, gain: 0.07, delay: 0.32 });
        break;
      default:
        break;
    }
  }
}
