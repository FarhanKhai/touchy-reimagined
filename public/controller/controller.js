// Touchy Reimagined Phone Controller Client for LAB MELTDOWN:
// - Pairs over WebSocket using a 4-letter Room Code (1–4 players)
// - Classic Nitrome Touchy layout: Smooth 8-dir D-Pad + A (Shoot/Throw/Hack/Revive) + B (Jump)
// - Dynamic Touchy JS Keypad: auto-flips into tappable JavaScript code tiles when hacking Terminals!
// - 3 Live Display Modes: MIRROR, STREAM (WebRTC), PAD

import { renderGame } from '../shared/renderer.js';
import { createEmptyInput, WEAPONS } from '../shared/constants.js';

if ('serviceWorker' in navigator && window.isSecureContext) {
  navigator.serviceWorker.register('/controller/sw.js').catch(() => {});
}

const lobbyView = document.getElementById('lobby-view');
const deckView = document.getElementById('deck-view');
const joinForm = document.getElementById('join-form');
const relayInput = document.getElementById('relay-input');
const btnScanQr = document.getElementById('btn-scan-qr');
const roomInput = document.getElementById('room-input');
const nameInput = document.getElementById('name-input');
const joinStatus = document.getElementById('join-status');
const labelA = document.getElementById('label-a');
const labelB = document.getElementById('label-b');

const mirrorCanvas = document.getElementById('mirror-canvas');
const mirrorCtx = mirrorCanvas.getContext('2d');
const rtcVideo = document.getElementById('rtc-video');
const classicHud = document.getElementById('classic-hud');
const deckToast = document.getElementById('deck-toast');
const controlsLayer = document.getElementById('controls-layer');

// Touchy JS Keypad elements
const jsKeypad = document.getElementById('js-keypad');
const jkTitle = document.getElementById('jk-title');
const jkPrompt = document.getElementById('jk-prompt');
const jkCode = document.getElementById('jk-code');
const jkFeedback = document.getElementById('jk-feedback');
const jkTokens = document.getElementById('jk-tokens');
const jkBack = document.getElementById('jk-back');
const jkExit = document.getElementById('jk-exit');

const btnSlot = document.getElementById('btn-slot');
const deckRoomEl = document.getElementById('deck-room');
const deckPingEl = document.getElementById('deck-ping');
const btnOpacity = document.getElementById('btn-opacity');
const btnDeckFs = document.getElementById('btn-deck-fs');
const btnDisconnect = document.getElementById('btn-disconnect');
const modeTabs = Array.from(document.querySelectorAll('.mode-tab'));

const hudStage = document.getElementById('hud-stage');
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
let currentGameId = 'lab-meltdown';
let displayMode = 'mirror'; // 'mirror' | 'stream' | 'pad'
let inputSeq = 0;
let pingTimer = null;
let rtcPeer = null;
let rtcFallbackTimer = null;
let toastTimer = null;
let activePuzzle = null;

const opacityLevels = [0.78, 0.45, 0.95];
let opacityIdx = 0;

const inputState = createEmptyInput();
const actionPointers = new Map();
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
  btnSlot.className = `pill pill-p${slot}`;
}

function saveGamePrefs() {
  try {
    localStorage.setItem(
      `touchy_prefs_${currentGameId}`,
      JSON.stringify({ displayMode, opacityIdx })
    );
  } catch {
    // Ignore storage errors
  }
}

function loadGamePrefs(gameId) {
  currentGameId = gameId || 'default';
  try {
    const raw = localStorage.getItem(`touchy_prefs_${currentGameId}`);
    if (!raw) return;
    const saved = JSON.parse(raw);
    if (typeof saved.opacityIdx === 'number' && opacityLevels[saved.opacityIdx] !== undefined) {
      opacityIdx = saved.opacityIdx;
      document.documentElement.style.setProperty('--ctrl-opacity', String(opacityLevels[opacityIdx]));
    }
    if (saved.displayMode && ['mirror', 'stream', 'pad'].includes(saved.displayMode)) {
      displayMode = saved.displayMode;
    }
  } catch {
    // Ignore
  }
}

function applyGameSchema(gameId, schema) {
  if (gameId) loadGamePrefs(gameId);
  if (schema?.buttons) {
    if (schema.buttons.a && labelA) labelA.textContent = schema.buttons.a;
    if (schema.buttons.b && labelB) labelB.textContent = schema.buttons.b;
  }
}

function applyDisplayMode(mode, notifyServer = true) {
  displayMode = mode;
  deckView.dataset.mode = mode;
  saveGamePrefs();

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

// ==================== DYNAMIC TOUCHY JS KEYPAD ====================
function renderPuzzleOverlay(puzzle) {
  activePuzzle = puzzle && puzzle.active ? puzzle : null;
  if (!activePuzzle) {
    jsKeypad.classList.add('hidden');
    controlsLayer.classList.remove('hidden');
    return;
  }

  // Release any held pad inputs cleanly when flipping to JS Keypad
  resetDpad();
  for (const k of Object.keys(inputState)) inputState[k] = false;
  pushInput();

  controlsLayer.classList.add('hidden');
  jsKeypad.classList.remove('hidden');

  jkTitle.textContent = `⚡ ${activePuzzle.title || 'JS TERMINAL'}`;
  jkPrompt.textContent = `${activePuzzle.prompt}  (Hint: ${activePuzzle.hint})`;
  jkCode.textContent = activePuzzle.entered.length ? activePuzzle.entered.join('') : '_';
  jkFeedback.textContent = activePuzzle.feedback || '';

  jkTokens.innerHTML = '';
  for (const tok of activePuzzle.tokens) {
    const btn = document.createElement('button');
    btn.className = 'jk-tok';
    btn.textContent = tok;
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      vibrate(14);
      sendWS({ type: 'puzzle_token', token: tok });
    });
    jkTokens.appendChild(btn);
  }
}

jkBack.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  vibrate(10);
  sendWS({ type: 'puzzle_backspace' });
});

jkExit.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  vibrate(12);
  sendWS({ type: 'puzzle_cancel' });
});

// ==================== WEBRTC VIDEO STREAM ====================
function startWebRTCStream() {
  stopWebRTCStream();
  if (typeof RTCPeerConnection === 'undefined') {
    showToast('WebRTC unavailable here — switching to Mirror Mode');
    applyDisplayMode('mirror');
    return;
  }

  showToast('Starting live WebRTC video stream...');
  sendWS({ type: 'webrtc_request' });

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
  hudStage.textContent = `STAGE ${String(hud.stage || 1).padStart(2, '0')} · ${hud.stageName || ''}`;
  hudScore.textContent = `SCORE ${String(hud.score || 0).padStart(6, '0')}`;

  const me = (hud.players || []).find((p) => p.slot === mySlot) || hud.players?.[0];
  if (me) {
    let heartsHtml = '';
    for (let i = 0; i < me.maxHp; i++) {
      heartsHtml += `<span class="heart-pip ${i < me.hp ? 'filled' : ''}"></span>`;
    }
    hudHearts.innerHTML = heartsHtml;
    if (me.downed) {
      hudWeapon.textContent = 'DOWNED! NEED REVIVE';
    } else if (me.carrying) {
      hudWeapon.textContent = `HOLDING ${me.carrying.toUpperCase()} [A] THROW`;
    } else {
      const w = WEAPONS[me.weapon] || WEAPONS.melee;
      const ammoStr = me.ammo === -1 || me.ammo === null || me.ammo === undefined ? '∞' : me.ammo;
      hudWeapon.textContent = `${w.label} ${ammoStr}`;
    }
  }

  if (hud.boss) {
    hudBossWrap.classList.remove('hidden');
    hudBossName.textContent = hud.boss.shielded ? `${hud.boss.name} [SHIELD]` : hud.boss.name;
    hudBossFill.style.width = `${Math.max(0, (hud.boss.hp / hud.boss.maxHp) * 100)}%`;
  } else {
    hudBossWrap.classList.add('hidden');
  }
}

// ==================== MULTI-TOUCH 8-DIR D-PAD ====================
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
  const nextUp = dy < -deadzone;
  const nextDown = dy > deadzone;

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

// ==================== MULTI-TOUCH A / B / START BUTTONS ====================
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
  KeyJ: 'a', KeyZ: 'a',
  Space: 'b', KeyK: 'b', KeyX: 'b',
  Enter: 'start',
};
window.addEventListener('keydown', (e) => {
  if (deckView.classList.contains('hidden') || activePuzzle) return;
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
  saveGamePrefs();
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
  renderPuzzleOverlay(null);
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

function connectToRoom(code, name, customRelayUrl = '') {
  const cleanCode = String(code || '').toUpperCase().trim();
  if (cleanCode.length !== 4) {
    joinStatus.textContent = 'Enter a 4-letter Room Code shown on the PC game.';
    return;
  }

  const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const isCapacitorNative = Boolean(window.Capacitor?.isNativePlatform?.());
  const defaultRelay = isCapacitorNative
    ? 'wss://touchy-reimagined-relay.touchy-reimagined.workers.dev/ws'
    : `${wsProto}//${window.location.host}/ws`;
  const relayTarget = String(customRelayUrl || relayInput?.value || '').trim() || defaultRelay;
  joinStatus.textContent = `Pairing with room ${cleanCode}...`;
  ws = new WebSocket(relayTarget);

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
        deckRoomEl.textContent = msg.code;
        if (msg.gameId || msg.schema) applyGameSchema(msg.gameId, msg.schema);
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

      case 'game_schema':
        applyGameSchema(msg.gameId, msg.schema);
        break;

      case 'slot_assigned':
        updateSlotUI(msg.slot);
        showToast(`Switched to Player ${msg.slot}`, 1400);
        break;

      case 'slot_rejected':
        showToast(msg.reason || 'Slot unavailable', 1600);
        break;

      case 'puzzle_state':
        renderPuzzleOverlay(msg.puzzle);
        if (msg.puzzle?.active) {
          vibrate([25, 20, 35]);
        }
        break;

      case 'state_snapshot':
        if (displayMode === 'mirror') {
          renderGame(mirrorCtx, msg.state, Date.now());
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

// Native Capacitor QR Scanner (Android APK) with friendly Web/iPhone fallback
btnScanQr?.addEventListener('click', async () => {
  const capScanner = window.Capacitor?.Plugins?.BarcodeScanner;
  if (capScanner && typeof capScanner.scan === 'function') {
    try {
      const result = await capScanner.scan();
      const raw = result?.barcodes?.[0]?.rawValue || result?.content || '';
      if (raw) {
        const parsed = new URL(raw);
        const rCode = parsed.searchParams.get('room');
        const derivedRelay = `${parsed.protocol === 'https:' ? 'wss:' : 'ws:'}//${parsed.host}/ws`;
        const rRelay = parsed.searchParams.get('relay') || derivedRelay;
        const rGame = parsed.searchParams.get('game') || '';
        if (rGame) loadGamePrefs(rGame);
        if (rRelay && relayInput) relayInput.value = rRelay;
        if (rCode) {
          roomInput.value = rCode.toUpperCase();
          connectToRoom(rCode, nameInput.value, rRelay);
          return;
        }
      }
      joinStatus.textContent = 'QR code did not contain a Touchy room ticket.';
    } catch {
      joinStatus.textContent = 'QR scan cancelled.';
    }
  } else {
    joinStatus.textContent = 'On Web/iPhone, scan the QR with your phone camera app — or type the 4-letter Room Code below!';
  }
});

joinForm.addEventListener('submit', (e) => {
  e.preventDefault();
  connectToRoom(roomInput.value, nameInput.value, relayInput?.value || '');
});

const params = new URLSearchParams(window.location.search);
const presetRoom = params.get('room');
const presetRelay = params.get('relay') || '';
const presetGame = params.get('game') || '';
if (presetGame) loadGamePrefs(presetGame);
if (presetRelay && relayInput) relayInput.value = presetRelay;
if (presetRoom && /^[A-Za-z0-9]{4}$/.test(presetRoom)) {
  roomInput.value = presetRoom.toUpperCase();
  connectToRoom(presetRoom, nameInput.value, presetRelay);
}
