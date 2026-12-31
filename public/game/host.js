// Desktop / TV Game Host for LAB MELTDOWN:
// - Runs the 60fps 2.5D Lab Meltdown engine & Canvas renderer
// - Connects to the Touchy WebSocket server (up to 4 phones!)
// - Routes Touchy JS Keypad puzzle states & token taps between Engine & Phones
// - Streams live canvas video via WebRTC (STREAM mode) or 60Hz snapshots (MIRROR mode)

import { renderGame } from '../shared/renderer.js';
import { drawQRToCanvas } from '../shared/qr.js';
import { RetroAudio } from '../shared/audio.js';
import { assets } from '../shared/assets.js';
import { createEmptyInput, MAX_PLAYERS } from '../shared/constants.js';
import { LabMeltdownEngine } from './engine.js';

assets.preload();

const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');
const qrCanvas = document.getElementById('qr-canvas');
const roomCodeEl = document.getElementById('room-code');
const urlInputEl = document.getElementById('controller-url');
const openPadLink = document.getElementById('open-local-pad');
const wsDot = document.getElementById('ws-dot');

const slotEls = {
  1: document.getElementById('slot-1'),
  2: document.getElementById('slot-2'),
  3: document.getElementById('slot-3'),
  4: document.getElementById('slot-4'),
};

const stageSelect = document.getElementById('stage-select');
const btnMute = document.getElementById('btn-mute');
const btnPause = document.getElementById('btn-pause');
const btnFullscreen = document.getElementById('btn-fullscreen');
const btnCopy = document.getElementById('btn-copy');

// Desktop JS Keypad overlay elements (for solo PC testing without a phone)
const dkOverlay = document.getElementById('desktop-keypad');
const dkTitle = document.getElementById('dk-title');
const dkPrompt = document.getElementById('dk-prompt');
const dkCode = document.getElementById('dk-code');
const dkFeedback = document.getElementById('dk-feedback');
const dkTokens = document.getElementById('dk-tokens');
const dkBackspace = document.getElementById('dk-backspace');
const dkCancel = document.getElementById('dk-cancel');

const audio = new RetroAudio();
let ws = null;
let roomCode = null;
let serverInfo = null;

// Connected phone controllers: Map<controllerId, { slot, name, mode }>
const controllers = new Map();
// Latest phone input per player slot (1..4)
const phoneInputs = {};
for (let s = 1; s <= MAX_PLAYERS; s++) {
  phoneInputs[s] = createEmptyInput();
}

// Active WebRTC peer connections per controllerId
const rtcPeers = new Map();
let capturedStream = null;

function renderDesktopKeypad(puzzle) {
  if (!puzzle || !puzzle.active) {
    dkOverlay.classList.add('hidden');
    return;
  }
  dkOverlay.classList.remove('hidden');
  dkTitle.textContent = puzzle.title || 'JS TERMINAL';
  dkPrompt.textContent = `${puzzle.prompt} (e.g. ${puzzle.hint})`;
  dkCode.textContent = puzzle.entered.length ? puzzle.entered.join('') : '_';
  dkFeedback.textContent = puzzle.feedback || '';

  dkTokens.innerHTML = '';
  for (const tok of puzzle.tokens) {
    const btn = document.createElement('button');
    btn.className = 'dk-tok-btn';
    btn.textContent = tok;
    btn.addEventListener('click', () => {
      audio.unlock();
      engine.handlePuzzleAction(1, 'token', tok);
    });
    dkTokens.appendChild(btn);
  }
}

dkBackspace.addEventListener('click', () => {
  audio.unlock();
  engine.handlePuzzleAction(1, 'backspace');
});

dkCancel.addEventListener('click', () => {
  audio.unlock();
  engine.handlePuzzleAction(1, 'cancel');
});

const engine = new LabMeltdownEngine({
  onSfx: (sfx) => audio.play(sfx),
  onMusic: (track) => audio.setMusic(track),
  onHaptic: (slot, pattern) => {
    if (ws && ws.readyState === WebSocket.OPEN && controllers.size > 0) {
      ws.send(JSON.stringify({ type: 'haptic', slot, pattern }));
    }
  },
  onPuzzleChange: (slot, puzzle) => {
    if (ws && ws.readyState === WebSocket.OPEN && controllers.size > 0) {
      ws.send(JSON.stringify({ type: 'puzzle_state', slot, puzzle }));
    }
    // Show clickable Desktop JS Keypad when P1 hacks on PC
    if (slot === 1) {
      renderDesktopKeypad(puzzle);
    }
  },
});

// Keyboard handling for P1
const keysDown = new Set();

function isGameKey(code) {
  return [
    'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
    'Space', 'Enter', 'Escape',
    'KeyW', 'KeyA', 'KeyS', 'KeyD',
    'KeyJ', 'KeyK', 'KeyZ', 'KeyX', 'KeyP',
  ].includes(code);
}

window.addEventListener('keydown', (e) => {
  audio.unlock();
  if (isGameKey(e.code)) e.preventDefault();
  keysDown.add(e.code);
  if (e.code === 'KeyP') engine.togglePause();
  if (e.code === 'Escape') engine.handlePuzzleAction(1, 'cancel');
});

window.addEventListener('keyup', (e) => {
  keysDown.delete(e.code);
});

window.addEventListener('blur', () => {
  keysDown.clear();
});

window.addEventListener('pointerdown', () => audio.unlock());

function readKeyboardForP1() {
  const inp = createEmptyInput();
  inp.left = keysDown.has('KeyA') || keysDown.has('ArrowLeft');
  inp.right = keysDown.has('KeyD') || keysDown.has('ArrowRight');
  inp.up = keysDown.has('KeyW') || keysDown.has('ArrowUp');
  inp.down = keysDown.has('KeyS') || keysDown.has('ArrowDown');
  inp.a = keysDown.has('KeyJ') || keysDown.has('KeyZ');
  inp.b = keysDown.has('KeyK') || keysDown.has('KeyX') || keysDown.has('Space');
  inp.start = keysDown.has('Enter');
  return inp;
}

function mergeInputs(a, b) {
  return {
    left: a.left || b.left,
    right: a.right || b.right,
    up: a.up || b.up,
    down: a.down || b.down,
    a: a.a || b.a,
    b: a.b || b.b,
    start: a.start || b.start,
  };
}

// Topbar UI Buttons
stageSelect.addEventListener('change', () => {
  audio.unlock();
  const st = Number(stageSelect.value) || 1;
  engine.startNewGame(st);
  stageSelect.blur();
});

btnMute.addEventListener('click', () => {
  audio.setMuted(!audio.muted);
  if (!audio.muted) audio.unlock();
  btnMute.textContent = `Audio: ${audio.muted ? 'OFF' : 'ON'}`;
});

btnPause.addEventListener('click', () => {
  audio.unlock();
  engine.togglePause();
});

btnFullscreen.addEventListener('click', () => {
  audio.unlock();
  const bezel = document.querySelector('.screen-bezel');
  if (!document.fullscreenElement) {
    bezel.requestFullscreen?.().catch(() => {});
  } else {
    document.exitFullscreen?.().catch(() => {});
  }
});

btnCopy.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(urlInputEl.value);
    btnCopy.textContent = 'Copied!';
    setTimeout(() => (btnCopy.textContent = 'Copy'), 1400);
  } catch {
    urlInputEl.select();
  }
});

function syncConnectedPlayers() {
  const activeSlots = new Set(Array.from(controllers.values()).map((c) => c.slot));
  for (let s = 1; s <= MAX_PLAYERS; s++) {
    if (!activeSlots.has(s)) {
      phoneInputs[s] = createEmptyInput();
    }
    if (s >= 2) {
      engine.setPlayerEnabled(s, activeSlots.has(s));
    }
  }
  renderSlotBadges();
}

function renderSlotBadges() {
  for (let s = 1; s <= MAX_PLAYERS; s++) {
    const el = slotEls[s];
    if (!el) continue;
    const pad = Array.from(controllers.values()).find((c) => c.slot === s);
    if (pad) {
      el.className = 'slot-card connected';
      el.querySelector('.slot-info').innerHTML = `<strong>${escapeHtml(pad.name)}</strong><small>Mode: ${pad.mode.toUpperCase()}${s === 1 ? ' + Keyboard' : ''}</small>`;
    } else if (s === 1) {
      el.className = 'slot-card empty';
      el.querySelector('.slot-info').innerHTML = `<strong>Keyboard Ready</strong><small>Pair Phone #1 to control P1</small>`;
    } else {
      el.className = 'slot-card empty';
      el.querySelector('.slot-info').innerHTML = `<strong>Open Co-op Slot</strong><small>Pair Phone #${s} to join!</small>`;
    }
  }
}

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

async function loadServerInfo() {
  try {
    const res = await fetch('/api/info');
    if (res.ok) serverInfo = await res.json();
  } catch {
    serverInfo = null;
  }
}

function updatePairingUI() {
  if (!roomCode) return;
  roomCodeEl.textContent = roomCode;

  const isLocalHost = ['localhost', '127.0.0.1'].includes(window.location.hostname);
  const hostForPhone = isLocalHost && serverInfo?.primaryHost ? serverInfo.primaryHost : window.location.host;
  const proto = window.location.protocol;
  const phoneUrl = `${proto}//${hostForPhone}/controller/?room=${roomCode}`;
  const localTestUrl = `${window.location.origin}/controller/?room=${roomCode}`;

  urlInputEl.value = phoneUrl;
  openPadLink.href = localTestUrl;

  const netHint = document.getElementById('net-hint');
  if (serverInfo?.wslNat) {
    netHint.innerHTML =
      'WSL2 detected: phones can\'t reach WSL directly. Run <code>scripts/wsl-expose.ps1</code> once in an Administrator PowerShell (see server console / README).';
    netHint.classList.remove('hidden');
  } else {
    netHint.classList.add('hidden');
  }

  try {
    drawQRToCanvas(qrCanvas, phoneUrl, { fg: '#0f172a', bg: '#ffffff', quietZone: 3 });
  } catch (err) {
    console.warn('QR render skipped:', err);
  }
}

// WebRTC canvas.captureStream() — True PS Remote Play video feed for STREAM mode
async function startWebRTCForController(controllerId) {
  stopWebRTCForController(controllerId);
  if (typeof RTCPeerConnection === 'undefined' || typeof canvas.captureStream !== 'function') {
    return;
  }

  if (!capturedStream) {
    capturedStream = canvas.captureStream(60);
  }

  const pc = new RTCPeerConnection({
    iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
  });
  rtcPeers.set(controllerId, pc);

  for (const track of capturedStream.getTracks()) {
    pc.addTrack(track, capturedStream);
  }

  pc.onicecandidate = (ev) => {
    if (ev.candidate && ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'webrtc_ice', controllerId, candidate: ev.candidate }));
    }
  };

  pc.onconnectionstatechange = () => {
    if (['failed', 'closed', 'disconnected'].includes(pc.connectionState)) {
      stopWebRTCForController(controllerId);
    }
  };

  try {
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'webrtc_offer', controllerId, sdp: offer }));
    }
  } catch (err) {
    console.warn('WebRTC offer failed:', err);
    stopWebRTCForController(controllerId);
  }
}

function stopWebRTCForController(controllerId) {
  const pc = rtcPeers.get(controllerId);
  if (pc) {
    pc.close();
    rtcPeers.delete(controllerId);
  }
}

function connectWebSocket() {
  const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  ws = new WebSocket(`${wsProto}//${window.location.host}/ws`);

  ws.addEventListener('open', () => {
    wsDot.classList.add('online');
    ws.send(JSON.stringify({ type: 'host_create', preferredCode: roomCode || undefined }));
  });

  ws.addEventListener('close', () => {
    wsDot.classList.remove('online');
    setTimeout(connectWebSocket, 1800);
  });

  ws.addEventListener('message', async (ev) => {
    let msg;
    try {
      msg = JSON.parse(ev.data);
    } catch {
      return;
    }

    switch (msg.type) {
      case 'room_created':
        roomCode = msg.code;
        updatePairingUI();
        break;

      case 'controller_connected':
      case 'controller_updated':
      case 'controller_disconnected': {
        controllers.clear();
        for (const c of msg.controllers || []) {
          controllers.set(c.controllerId, c);
        }
        if (msg.type === 'controller_disconnected') {
          stopWebRTCForController(msg.controllerId);
        }
        syncConnectedPlayers();
        break;
      }

      case 'input':
        if (msg.slot >= 1 && msg.slot <= MAX_PLAYERS) {
          phoneInputs[msg.slot] = { ...createEmptyInput(), ...msg.state };
        }
        break;

      case 'puzzle_token':
        engine.handlePuzzleAction(msg.slot, 'token', msg.token);
        break;

      case 'puzzle_backspace':
        engine.handlePuzzleAction(msg.slot, 'backspace');
        break;

      case 'puzzle_cancel':
        engine.handlePuzzleAction(msg.slot, 'cancel');
        break;

      case 'webrtc_request':
        startWebRTCForController(msg.controllerId);
        break;

      case 'webrtc_stop':
        stopWebRTCForController(msg.controllerId);
        break;

      case 'webrtc_answer': {
        const pc = rtcPeers.get(msg.controllerId);
        if (pc && msg.sdp) {
          await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp)).catch(() => {});
        }
        break;
      }

      case 'webrtc_ice': {
        const pc = rtcPeers.get(msg.controllerId);
        if (pc && msg.candidate) {
          await pc.addIceCandidate(new RTCIceCandidate(msg.candidate)).catch(() => {});
        }
        break;
      }

      default:
        break;
    }
  });
}

// Main 60fps simulation & render loop + 60Hz state sync broadcast
let lastFrameTime = performance.now();
let syncAccumulator = 0;

function gameLoop(now) {
  const dt = Math.min(0.05, (now - lastFrameTime) / 1000);
  lastFrameTime = now;

  // Combine Keyboard + Phone Controller inputs for P1..P4
  engine.setInput(1, mergeInputs(readKeyboardForP1(), phoneInputs[1]));
  for (let s = 2; s <= MAX_PLAYERS; s++) {
    engine.setInput(s, phoneInputs[s]);
  }

  engine.step(dt);
  const snapshot = engine.getSnapshot();
  renderGame(ctx, snapshot, now);

  if (stageSelect.value !== String(snapshot.stage)) {
    stageSelect.value = String(snapshot.stage);
  }

  syncAccumulator += dt;
  if (syncAccumulator >= 1 / 62) {
    syncAccumulator = 0;
    if (ws && ws.readyState === WebSocket.OPEN && controllers.size > 0 && ws.bufferedAmount < 32768) {
      ws.send(JSON.stringify({ type: 'state_snapshot', state: snapshot }));
    }
  }

  requestAnimationFrame(gameLoop);
}

// Boot
await loadServerInfo();
connectWebSocket();
renderSlotBadges();
requestAnimationFrame(gameLoop);
