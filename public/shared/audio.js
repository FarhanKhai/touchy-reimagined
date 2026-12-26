// Lightweight procedural retro arcade sound effects via Web Audio API.
// Zero audio files required — crisp chiptune SFX inspired by classic Nitrome games.

export class RetroAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  unlock() {
    if (this.muted) return;
    if (!this.ctx && typeof window !== 'undefined') {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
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
    if (this.muted) return;
    if (!this.ctx) return;
    switch (sfx) {
      case 'jump':
        this._tone({ type: 'square', freq: 240, endFreq: 560, duration: 0.09, gain: 0.055 });
        break;
      case 'dash':
        this._noise({ duration: 0.07, gain: 0.06, filterFreq: 2200 });
        this._tone({ type: 'triangle', freq: 420, endFreq: 180, duration: 0.07, gain: 0.05 });
        break;
      case 'shoot_blaster':
        this._tone({ type: 'square', freq: 680, endFreq: 220, duration: 0.06, gain: 0.045 });
        break;
      case 'shoot_smg':
        this._tone({ type: 'square', freq: 820, endFreq: 340, duration: 0.045, gain: 0.038 });
        break;
      case 'shoot_shotgun':
        this._noise({ duration: 0.12, gain: 0.09, filterFreq: 1400 });
        this._tone({ type: 'sawtooth', freq: 210, endFreq: 75, duration: 0.11, gain: 0.06 });
        break;
      case 'shoot_laser':
        this._tone({ type: 'sawtooth', freq: 1200, endFreq: 260, duration: 0.14, gain: 0.06 });
        break;
      case 'shoot_rocket':
        this._noise({ duration: 0.14, gain: 0.07, filterFreq: 800 });
        this._tone({ type: 'triangle', freq: 180, endFreq: 90, duration: 0.15, gain: 0.06 });
        break;
      case 'shoot_sawblade':
        this._tone({ type: 'sawtooth', freq: 520, endFreq: 780, duration: 0.09, gain: 0.05 });
        break;
      case 'shoot_flame':
        this._noise({ duration: 0.06, gain: 0.045, filterFreq: 1600 });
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
      case 'pickup':
        this._tone({ type: 'square', freq: 523, duration: 0.06, gain: 0.06, delay: 0 });
        this._tone({ type: 'square', freq: 659, duration: 0.06, gain: 0.06, delay: 0.06 });
        this._tone({ type: 'square', freq: 784, duration: 0.09, gain: 0.065, delay: 0.12 });
        break;
      case 'elevator':
        this._tone({ type: 'triangle', freq: 660, duration: 0.08, gain: 0.06, delay: 0 });
        this._tone({ type: 'triangle', freq: 880, duration: 0.16, gain: 0.07, delay: 0.09 });
        break;
      case 'boss_roar':
        this._tone({ type: 'sawtooth', freq: 150, endFreq: 55, duration: 0.35, gain: 0.09 });
        this._noise({ duration: 0.3, gain: 0.08, filterFreq: 500 });
        break;
      case 'gameover':
        this._tone({ type: 'sawtooth', freq: 330, duration: 0.14, gain: 0.07, delay: 0 });
        this._tone({ type: 'sawtooth', freq: 262, duration: 0.14, gain: 0.07, delay: 0.15 });
        this._tone({ type: 'sawtooth', freq: 196, duration: 0.28, gain: 0.08, delay: 0.3 });
        break;
      default:
        break;
    }
  }
}
