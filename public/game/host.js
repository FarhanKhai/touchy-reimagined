// Desktop / TV Game Host:
// - Runs the 60fps Tower Must Die game loop & Canvas renderer
// - Connects to the Touchy WebSocket server, displays a scannable LAN QR code + 4-letter Room Code
// - Merges Keyboard + Phone Controller inputs for 1-2 players
// - Broadcasts compact state snapshots (30fps) for Mirror Mode & streams live canvas video via WebRTC!

import { renderGame } from '../shared/renderer.js';
import { drawQRToCanvas } from '../shared/qr.js';
import { RetroAudio } from '../shared/audio.js';
import { createEmptyInput } from '../shared/constants.js';
import { TowerMustDieEngine } from './engine.js';

const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');
const qrCanvas = document.getElementById('qr-canvas');
const roomCodeEl = document.getElementById('room-code');
const urlInputEl = document.getElementById('controller-url');
const openPadLink = document.getElementById('open-local-pad');
const wsDot = document.getElementById('ws-dot');
const slot1El = document.getElementById('slot-1');
const slot2El = document.getElementById('slot-2');
const btnCoop = document.getElementById('btn-coop');
const btnMute = document.getElementById('btn-mute');
const btnPause = document.getElementById('btn-pause');
const btnFullscreen = document.getElementById('btn-fullscreen');
const btnCopy = document.getElementById('btn-copy');

const audio = new RetroAudio();
let ws = null;
let roomCode = null;
let serverInfo = null;
let localCoopEnabled = false;

// Connected phone controllers: Map<controllerId, { slot, name, mode }>
const controllers = new Map();
// Latest phone input per player slot
const phoneInputs = { 1: createEmptyInput(), 2: createEmptyInput() };
// Active WebRTC peer connections per controllerId
const rtcPeers = new Map();
let capturedStream = null;

const engine = new TowerMustDieEngine({
  onSfx: (sfx) => audio.play(sfx),
  onHaptic: (slot, pattern) => {
    if (ws && ws.readyState === WebSocket.OPEN && controllers.size > 0) {
      ws.send(JSON.stringify({ type: 'haptic', slot, pattern }));
    }
  },
});

// Keyboard handling (supports 1P with WASD OR Arrows, and 2P split when local Co-op is toggled ON)
const keysDown = new Set();

function isGameKey(code) {
  return [
    'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
    'Space', 'Enter', 'KeyW', 'KeyA', 'KeyS', 'KeyD',
    'KeyJ', 'KeyK', 'KeyZ', 'KeyX', 'KeyF', 'KeyG',
    'ShiftLeft', 'ShiftRight', 'KeyP', 'KeyM', 'KeyN',
  ].includes(code);
}

window.addEventListener('keydown', (e) => {
  audio.unlock();
  if (isGameKey(e.code)) e.preventDefault();
  keysDown.add(e.code);
  if (e.code === 'KeyP') engine.togglePause();
});

window.addEventListener('keyup', (e) => {
  keysDown.delete(e.code);
});

window.addEventListener('blur', () => {
  keysDown.clear();
});

window.addEventListener('pointerdown', () => audio.unlock());

function readKeyboardForSlot(slot) {
  const inp = createEmptyInput();
  if (slot === 1) {
    const shareArrows = !localCoopEnabled;
    inp.left = keysDown.has('KeyA') || (shareArrows && keysDown.has('ArrowLeft'));
    inp.right = keysDown.has('KeyD') || (shareArrows && keysDown.has('ArrowRight'));
    inp.up = keysDown.has('KeyW') || (shareArrows && keysDown.has('ArrowUp'));
    inp.down = keysDown.has('KeyS') || (shareArrows && keysDown.has('ArrowDown'));
    inp.jump = keysDown.has('Space') || keysDown.has('KeyW') || (shareArrows && keysDown.has('ArrowUp'));
    inp.shoot = keysDown.has('KeyJ') || keysDown.has('KeyZ') || keysDown.has('KeyF');
    inp.dash = keysDown.has('ShiftLeft') || keysDown.has('KeyK') || keysDown.has('KeyX') || keysDown.has('KeyG');
    inp.start = keysDown.has('Enter');
  } else if (slot === 2 && localCoopEnabled) {
    inp.left = keysDown.has('ArrowLeft');
    inp.right = keysDown.has('ArrowRight');
    inp.up = keysDown.has('ArrowUp');
    inp.down = keysDown.has('ArrowDown');
    inp.jump = keysDown.has('ArrowUp');
    inp.shoot = keysDown.has('KeyM') || keysDown.has('Numpad1');
    inp.dash = keysDown.has('KeyN') || keysDown.has('ShiftRight') || keysDown.has('Numpad2');
    inp.start = false;
  }
  return inp;
}

function mergeInputs(a, b) {
  return {
    left: a.left || b.left,
    right: a.right || b.right,
    up: a.up || b.up,
    down: a.down || b.down,
    jump: a.jump || b.jump,
    shoot: a.shoot || b.shoot,
    dash: a.dash || b.dash,
    start: a.start || b.start,
  };
}

// UI Buttons
btnCoop.addEventListener('click', () => {
  audio.unlock();
  localCoopEnabled = !localCoopEnabled;
  btnCoop.textContent = `2P Co-op: ${localCoopEnabled ? 'ON' : 'OFF'}`;
  syncPlayer2State();
});

btnMute.addEventListener('click', () => {
  audio.setMuted(!audio.muted);
  if (!audio.muted) audio.unlock();
  btnMute.textContent = `SFX: ${audio.muted ? 'OFF' : 'ON'}`;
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

function syncPlayer2State() {
  const hasPhoneP2 = Array.from(controllers.values()).some((c) => c.slot === 2);
  engine.setPlayerEnabled(2, localCoopEnabled || hasPhoneP2);
  renderSlotBadges();
}

function renderSlotBadges() {
  const p1Pad = Array.from(controllers.values()).find((c) => c.slot === 1);
  const p2Pad = Array.from(controllers.values()).find((c) => c.slot === 2);

  if (p1Pad) {
    slot1El.className = 'slot-card connected';
    slot1El.querySelector('.slot-info').innerHTML = `<strong>${escapeHtml(p1Pad.name)}</strong><small>Mode: ${p1Pad.mode.toUpperCase()} + Keyboard</small>`;
  } else {
    slot1El.className = 'slot-card empty';
    slot1El.querySelector('.slot-info').innerHTML = `<strong>Keyboard Ready</strong><small>Pair Phone #1 to control P1</small>`;
  }

  if (p2Pad) {
    slot2El.className = 'slot-card connected';
    slot2El.querySelector('.slot-info').innerHTML = `<strong>${escapeHtml(p2Pad.name)}</strong><small>Mode: ${p2Pad.mode.toUpperCase()}</small>`;
  } else if (localCoopEnabled) {
    slot2El.className = 'slot-card connected';
    slot2El.querySelector('.slot-info').innerHTML = `<strong>Local Keyboard P2</strong><small>Arrows + M Shoot + N Dash</small>`;
  } else {
    slot2El.className = 'slot-card empty';
    slot2El.querySelector('.slot-info').innerHTML = `<strong>Open Co-op Slot</strong><small>Pair Phone #2 or toggle 2P Co-op</small>`;
  }
}

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

// Fetch LAN info so the QR code points to the real Wi-Fi IP reachable by phones!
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

// WebRTC canvas.captureStream() — True PS Remote Play video feed for controllers in STREAM mode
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
        const activeSlots = new Set(Array.from(controllers.values()).map((c) => c.slot));
        if (!activeSlots.has(1)) phoneInputs[1] = createEmptyInput();
        if (!activeSlots.has(2)) phoneInputs[2] = createEmptyInput();
        syncPlayer2State();
        break;
      }

      case 'input':
        if (msg.slot === 1 || msg.slot === 2) {
          phoneInputs[msg.slot] = { ...createEmptyInput(), ...msg.state };
        }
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

// Main 60fps simulation & render loop + 60fps lightweight state sync broadcast
let lastFrameTime = performance.now();
let syncAccumulator = 0;

function gameLoop(now) {
  const dt = Math.min(0.05, (now - lastFrameTime) / 1000);
  lastFrameTime = now;

  // Combine Keyboard + Phone Controller inputs seamlessly
  engine.setInput(1, mergeInputs(readKeyboardForSlot(1), phoneInputs[1]));
  engine.setInput(2, mergeInputs(readKeyboardForSlot(2), phoneInputs[2]));

  engine.step(dt);
  const snapshot = engine.getSnapshot();
  renderGame(ctx, snapshot, { compactHud: false });

  // Stream lightweight state snapshots at 60Hz when at least 1 phone is connected
  // (1/62 avoids frame skips on 60Hz displays; bufferedAmount guard prevents Wi-Fi lag buildup)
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
