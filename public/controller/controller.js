// Touchy Reimagined Phone Controller Client:
// - Pairs over WebSocket using a 4-letter Room Code (auto-filled via QR ?room=XXXX)
// - Full multi-touch PointerEvent D-Pad (smooth thumb sliding!) + PlayStation diamond buttons
// - 3 Live Display Modes:
//     1. MIRROR (default) — crisp pixel-art Canvas sync (~30 KB/s, works on plain HTTP LAN!)
//     2. STREAM — true WebRTC live video stream (canvas.captureStream() from PC host!)
//     3. PAD — classic Nitrome Touchy controller-only mode + live HP/Weapon/Floor HUD
// - Haptic feedback & PWA installability

import { renderGame } from '../shared/renderer.js';
import { createEmptyInput, WEAPONS } from '../shared/constants.js';

// Register lightweight PWA service worker when supported
if ('serviceWorker' in navigator && window.isSecureContext) {
  navigator.serviceWorker.register('/controller/sw.js').catch(() => {});
}

const lobbyView = document.getElementById('lobby-view');
const deckView = document.getElementById('deck-view');
const joinForm = document.getElementById('join-form');
const roomInput = document.getElementById('room-input');
const nameInput = document.getElementById('name-input');
const joinStatus = document.getElementById('join-status');

const mirrorCanvas = document.getElementById('mirror-canvas');
const mirrorCtx = mirrorCanvas.getContext('2d');
const rtcVideo = document.getElementById('rtc-video');
const classicHud = document.getElementById('classic-hud');
const deckToast = document.getElementById('deck-toast');

const btnSlot = document.getElementById('btn-slot');
const deckRoomEl = document.getElementById('deck-room');
const deckPingEl = document.getElementById('deck-ping');
const btnOpacity = document.getElementById('btn-opacity');
const btnDeckFs = document.getElementById('btn-deck-fs');
const btnDisconnect = document.getElementById('btn-disconnect');
const modeTabs = Array.from(document.querySelectorAll('.mode-tab'));

const hudFloor = document.getElementById('hud-floor');
const hudScore = document.getElementById('hud-score');
const hudHearts = document.getElementById('hud-hearts');
const hudWeapon = document.getElementById('hud-weapon');
const hudBossWrap = document.getElementById('hud-boss-wrap');
const hudBossName = document.getElementById('hud-boss-name');
const hudBossFill = document.getElementById('hud-boss-fill');

const dpadEl = document.getElementById('dpad');
const dpadThumb = document.getElementById('dpad-thumb');
const dpadArrows = {
  up: dpadEl.querySelector('[data-dir="up"]'),
  down: dpadEl.querySelector('[data-dir="down"]'),
  left: dpadEl.querySelector('[data-dir="left"]'),
  right: dpadEl.querySelector('[data-dir="right"]'),
};

let ws = null;
let mySlot = 1;
let myRoom = '';
let displayMode = 'mirror'; // 'mirror' | 'stream' | 'pad'
let inputSeq = 0;
let pingTimer = null;
let rtcPeer = null;
let rtcFallbackTimer = null;
let toastTimer = null;

const opacityLevels = [0.78, 0.45, 0.95];
let opacityIdx = 0;

// Current logical button state
const inputState = createEmptyInput();
// Track active pointerIds per action button so multi-touch never conflicts!
const actionPointers = new Map(); // action -> Set<pointerId>
let dpadPointerId = null;

function vibrate(pattern) {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate(pattern);
    } catch {
      // Ignore on unsupported browsers
    }
  }
}

function showToast(text, durationMs = 2400) {
  deckToast.textContent = text;
  deckToast.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => deckToast.classList.add('hidden'), durationMs);
}

function sendWS(obj) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(obj));
  }
}

function pushInput() {
  inputSeq += 1;
  sendWS({
    type: 'input',
    seq: inputSeq,
    state: inputState,
  });
}

function updateSlotUI(slot) {
  mySlot = slot;
  btnSlot.textContent = `P${slot}`;
  btnSlot.className = `pill ${slot === 1 ? 'pill-p1' : 'pill-p2'}`;
}

function applyDisplayMode(mode, notifyServer = true) {
  displayMode = mode;
  deckView.dataset.mode = mode;

  for (const tab of modeTabs) {
    tab.classList.toggle('active', tab.dataset.mode === mode);
  }

  mirrorCanvas.classList.toggle('hidden', mode !== 'mirror');
  rtcVideo.classList.toggle('hidden', mode !== 'stream');
  classicHud.classList.toggle('hidden', mode !== 'pad');

  if (notifyServer) {
    sendWS({ type: 'controller_mode', mode });
  }

  if (mode === 'stream') {
    startWebRTCStream();
  } else {
    stopWebRTCStream();
  }
}

// ==================== WEBRTC VIDEO STREAM (PS REMOTE PLAY MODE) ====================
function startWebRTCStream() {
  stopWebRTCStream();
  if (typeof RTCPeerConnection === 'undefined') {
    showToast('WebRTC unavailable here — switching to Mirror Mode');
    applyDisplayMode('mirror');
    return;
  }

  showToast('Starting live WebRTC video stream...');
  sendWS({ type: 'webrtc_request' });

  // Automatic friendly fallback if LAN firewall / HTTP policy blocks WebRTC
  rtcFallbackTimer = setTimeout(() => {
    if (displayMode === 'stream' && (!rtcVideo.srcObject || rtcVideo.readyState < 2)) {
      showToast('Stream timed out — using crisp Mirror Mode');
      applyDisplayMode('mirror');
    }
  }, 6000);
}

function stopWebRTCStream() {
  clearTimeout(rtcFallbackTimer);
  if (rtcPeer) {
    rtcPeer.close();
    rtcPeer = null;
    sendWS({ type: 'webrtc_stop' });
  }
  rtcVideo.srcObject = null;
}

async function handleWebRTCOffer(sdp) {
  if (displayMode !== 'stream') return;
  if (rtcPeer) rtcPeer.close();

  rtcPeer = new RTCPeerConnection({
    iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
  });

  rtcPeer.ontrack = (ev) => {
    clearTimeout(rtcFallbackTimer);
    rtcVideo.srcObject = ev.streams[0];
    rtcVideo.play().catch(() => {});
    showToast('WebRTC Video Stream Live!', 1600);
  };

  rtcPeer.onicecandidate = (ev) => {
    if (ev.candidate) {
      sendWS({ type: 'webrtc_ice', candidate: ev.candidate });
    }
  };

  rtcPeer.onconnectionstatechange = () => {
    if (rtcPeer && ['failed', 'disconnected'].includes(rtcPeer.connectionState) && displayMode === 'stream') {
      showToast('WebRTC interrupted — switching to Mirror Mode');
      applyDisplayMode('mirror');
    }
  };

  try {
    await rtcPeer.setRemoteDescription(new RTCSessionDescription(sdp));
    const answer = await rtcPeer.createAnswer();
    await rtcPeer.setLocalDescription(answer);
    sendWS({ type: 'webrtc_answer', sdp: answer });
  } catch {
    showToast('WebRTC handshake failed — using Mirror Mode');
    applyDisplayMode('mirror');
  }
}

// ==================== CLASSIC TOUCHY HUD UPDATER ====================
function updateClassicHud(hud) {
  if (!hud) return;
  hudFloor.textContent = `FLOOR ${String(hud.floor).padStart(2, '0')}`;
  hudScore.textContent = `SCORE ${String(hud.score).padStart(6, '0')}`;

  const me = (hud.players || []).find((p) => p.slot === mySlot) || hud.players?.[0];
  if (me) {
    let heartsHtml = '';
    for (let i = 0; i < me.maxHp; i++) {
      heartsHtml += `<span class="heart-pip ${i < me.hp ? 'filled' : ''}"></span>`;
    }
    hudHearts.innerHTML = heartsHtml;
    const w = WEAPONS[me.weapon] || WEAPONS.blaster;
    const ammoStr = me.ammo === null || me.ammo === undefined ? '∞' : me.ammo;
    hudWeapon.textContent = `${w.label} ${ammoStr}`;
  }

  if (hud.boss) {
    hudBossWrap.classList.remove('hidden');
    hudBossName.textContent = hud.boss.name;
    hudBossFill.style.width = `${Math.max(0, (hud.boss.hp / hud.boss.maxHp) * 100)}%`;
  } else {
    hudBossWrap.classList.add('hidden');
  }
}

// ==================== MULTI-TOUCH D-PAD (SMOOTH SLIDING) ====================
function updateDpadFromPoint(clientX, clientY) {
  const rect = dpadEl.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const dx = clientX - cx;
  const dy = clientY - cy;
  const deadzone = rect.width * 0.13;
  const maxR = rect.width * 0.28;

  const dist = Math.hypot(dx, dy);
  const clamped = Math.min(maxR, dist);
  const angle = Math.atan2(dy, dx);
  const tx = dist > 2 ? Math.cos(angle) * clamped : 0;
  const ty = dist > 2 ? Math.sin(angle) * clamped : 0;
  dpadThumb.style.transform = `translate(${tx}px, ${ty}px)`;

  const nextLeft = dx < -deadzone;
  const nextRight = dx > deadzone;
  const nextUp = dy < -deadzone * 1.15;
  const nextDown = dy > deadzone * 1.15;

  const changed =
    inputState.left !== nextLeft ||
    inputState.right !== nextRight ||
    inputState.up !== nextUp ||
    inputState.down !== nextDown;

  inputState.left = nextLeft;
  inputState.right = nextRight;
  inputState.up = nextUp;
  inputState.down = nextDown;

  dpadArrows.left.classList.toggle('active', nextLeft);
  dpadArrows.right.classList.toggle('active', nextRight);
  dpadArrows.up.classList.toggle('active', nextUp);
  dpadArrows.down.classList.toggle('active', nextDown);

  if (changed) pushInput();
}

function resetDpad() {
  dpadPointerId = null;
  dpadThumb.style.transform = 'translate(0px, 0px)';
  const hadAny = inputState.left || inputState.right || inputState.up || inputState.down;
  inputState.left = false;
  inputState.right = false;
  inputState.up = false;
  inputState.down = false;
  for (const el of Object.values(dpadArrows)) el.classList.remove('active');
  if (hadAny) pushInput();
}

dpadEl.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  if (dpadPointerId !== null) return;
  dpadPointerId = e.pointerId;
  dpadEl.setPointerCapture?.(e.pointerId);
  vibrate(8);
  updateDpadFromPoint(e.clientX, e.clientY);
});

dpadEl.addEventListener('pointermove', (e) => {
  if (e.pointerId !== dpadPointerId) return;
  e.preventDefault();
  updateDpadFromPoint(e.clientX, e.clientY);
});

dpadEl.addEventListener('pointerup', (e) => {
  if (e.pointerId === dpadPointerId) resetDpad();
});

dpadEl.addEventListener('pointercancel', (e) => {
  if (e.pointerId === dpadPointerId) resetDpad();
});

dpadEl.addEventListener('lostpointercapture', (e) => {
  if (e.pointerId === dpadPointerId) resetDpad();
});

// ==================== MULTI-TOUCH PLAYSTATION ACTION BUTTONS ====================
function bindActionButtons() {
  const buttons = document.querySelectorAll('[data-action]');
  for (const btn of buttons) {
    const action = btn.dataset.action;
    if (!actionPointers.has(action)) actionPointers.set(action, new Set());

    const press = (e) => {
      e.preventDefault();
      btn.setPointerCapture?.(e.pointerId);
      const set = actionPointers.get(action);
      const wasDown = set.size > 0;
      set.add(e.pointerId);
      btn.classList.add('pressed');
      if (!wasDown) {
        inputState[action] = true;
        vibrate(10);
        pushInput();
      }
    };

    const release = (e) => {
      const set = actionPointers.get(action);
      if (!set.has(e.pointerId)) return;
      set.delete(e.pointerId);
      btn.classList.remove('pressed');
      if (set.size === 0 && inputState[action]) {
        inputState[action] = false;
        pushInput();
      }
    };

    btn.addEventListener('pointerdown', press);
    btn.addEventListener('pointerup', release);
    btn.addEventListener('pointercancel', release);
    btn.addEventListener('lostpointercapture', release);
  }
}
bindActionButtons();

// Allow keyboard testing when opened in a second desktop browser tab!
const keyMap = {
  ArrowLeft: 'left', KeyA: 'left',
  ArrowRight: 'right', KeyD: 'right',
  ArrowUp: 'up', KeyW: 'up',
  ArrowDown: 'down', KeyS: 'down',
  Space: 'jump', KeyZ: 'jump',
  KeyJ: 'shoot', KeyX: 'shoot',
  ShiftLeft: 'dash', KeyK: 'dash',
  Enter: 'start',
};
window.addEventListener('keydown', (e) => {
  if (deckView.classList.contains('hidden')) return;
  const act = keyMap[e.code];
  if (!act || inputState[act]) return;
  e.preventDefault();
  inputState[act] = true;
  pushInput();
});
window.addEventListener('keyup', (e) => {
  if (deckView.classList.contains('hidden')) return;
  const act = keyMap[e.code];
  if (!act || !inputState[act]) return;
  inputState[act] = false;
  pushInput();
});

window.addEventListener('blur', () => {
  if (deckView.classList.contains('hidden')) return;
  resetDpad();
  let changed = false;
  for (const [act, set] of actionPointers.entries()) {
    set.clear();
    if (inputState[act]) {
      inputState[act] = false;
      changed = true;
    }
  }
  document.querySelectorAll('.pressed').forEach((el) => el.classList.remove('pressed'));
  if (changed) pushInput();
});

// ==================== TOP BAR CONTROLS ====================
for (const tab of modeTabs) {
  tab.addEventListener('click', () => applyDisplayMode(tab.dataset.mode));
}

btnSlot.addEventListener('click', () => {
  sendWS({ type: 'controller_switch_slot' });
});

btnOpacity.addEventListener('click', () => {
  opacityIdx = (opacityIdx + 1) % opacityLevels.length;
  const val = opacityLevels[opacityIdx];
  document.documentElement.style.setProperty('--ctrl-opacity', String(val));
  showToast(`Controls Opacity: ${Math.round(val * 100)}%`, 1100);
});

btnDeckFs.addEventListener('click', async () => {
  try {
    if (!document.fullscreenElement) {
      await document.documentElement.requestFullscreen?.();
      await screen.orientation?.lock?.('landscape').catch(() => {});
    } else {
      await document.exitFullscreen?.();
    }
  } catch {
    showToast('Rotate phone sideways for fullscreen feel', 1500);
  }
});

btnDisconnect.addEventListener('click', () => {
  disconnectToLobby('Disconnected from room.');
});

// ==================== WEBSOCKET PAIRING ====================
function disconnectToLobby(message = '') {
  clearInterval(pingTimer);
  stopWebRTCStream();
  if (ws) {
    ws.close();
    ws = null;
  }
  resetDpad();
  for (const k of Object.keys(inputState)) inputState[k] = false;
  deckView.classList.add('hidden');
  lobbyView.classList.remove('hidden');
  joinStatus.textContent = message;
}

function connectToRoom(code, name) {
  const cleanCode = String(code || '').toUpperCase().trim();
  if (cleanCode.length !== 4) {
    joinStatus.textContent = 'Enter a 4-letter Room Code shown on the PC game.';
    return;
  }

  joinStatus.textContent = `Pairing with room ${cleanCode}...`;
  const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  ws = new WebSocket(`${wsProto}//${window.location.host}/ws`);

  ws.addEventListener('open', () => {
    sendWS({
      type: 'controller_join',
      code: cleanCode,
      name: name || 'Touchy Phone',
      mode: displayMode,
    });
  });

  ws.addEventListener('error', () => {
    joinStatus.textContent = 'Could not reach game server. Ensure both devices are on the same Wi-Fi.';
  });

  ws.addEventListener('close', () => {
    clearInterval(pingTimer);
    if (!deckView.classList.contains('hidden')) {
      disconnectToLobby('Connection closed. Enter code to reconnect.');
    }
  });

  ws.addEventListener('message', (ev) => {
    let msg;
    try {
      msg = JSON.parse(ev.data);
    } catch {
      return;
    }

    switch (msg.type) {
      case 'join_error':
        joinStatus.textContent = msg.reason || 'Failed to join room.';
        ws?.close();
        break;

      case 'joined':
        myRoom = msg.code;
        deckRoomEl.textContent = msg.code;
        updateSlotUI(msg.slot);
        lobbyView.classList.add('hidden');
        deckView.classList.remove('hidden');
        applyDisplayMode(displayMode, false);
        showToast(`Paired as Player ${msg.slot}!`, 1800);
        vibrate([20, 20, 30]);

        clearInterval(pingTimer);
        pingTimer = setInterval(() => {
          sendWS({ type: 'ping_req', t: Date.now() });
        }, 2500);
        break;

      case 'slot_assigned':
        updateSlotUI(msg.slot);
        showToast(`Switched to Player ${msg.slot}`, 1400);
        break;

      case 'slot_rejected':
        showToast(msg.reason || 'Slot unavailable', 1600);
        break;

      case 'state_snapshot':
        if (displayMode === 'mirror') {
          renderGame(mirrorCtx, msg.state, { compactHud: true });
        }
        break;

      case 'hud_update':
        updateClassicHud(msg.hud);
        break;

      case 'haptic':
        if (msg.pattern) vibrate(msg.pattern);
        break;

      case 'ping_res':
        if (typeof msg.t === 'number') {
          deckPingEl.textContent = `${Math.max(1, Date.now() - msg.t)}ms`;
        }
        break;

      case 'webrtc_offer':
        handleWebRTCOffer(msg.sdp);
        break;

      case 'webrtc_ice':
        if (rtcPeer && msg.candidate) {
          rtcPeer.addIceCandidate(new RTCIceCandidate(msg.candidate)).catch(() => {});
        }
        break;

      case 'host_disconnected':
        disconnectToLobby('The PC game host closed the room.');
        break;

      default:
        break;
    }
  });
}

joinForm.addEventListener('submit', (e) => {
  e.preventDefault();
  connectToRoom(roomInput.value, nameInput.value);
});

// Auto-fill and auto-join when opened by scanning the game's QR code (?room=XXXX)
const params = new URLSearchParams(window.location.search);
const presetRoom = params.get('room');
if (presetRoom && /^[A-Za-z0-9]{4}$/.test(presetRoom)) {
  roomInput.value = presetRoom.toUpperCase();
  connectToRoom(presetRoom, nameInput.value);
}
