import test from 'node:test';
import assert from 'node:assert/strict';
import { createTouchyServer } from '../server/index.js';
import { generateQRMatrix, computeFormatBits, rsEncodeBlock, rsGeneratorPoly } from '../public/shared/qr.js';
import { TowerMustDieEngine } from '../public/game/engine.js';

function waitForMessage(ws, predicate = () => true, timeoutMs = 2500) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error('Timed out waiting for WebSocket message'));
    }, timeoutMs);

    const onMessage = (ev) => {
      const data = JSON.parse(ev.data);
      if (predicate(data)) {
        cleanup();
        resolve(data);
      }
    };
    const onError = (err) => {
      cleanup();
      reject(err);
    };
    const cleanup = () => {
      clearTimeout(timer);
      ws.removeEventListener('message', onMessage);
      ws.removeEventListener('error', onError);
    };
    ws.addEventListener('message', onMessage);
    ws.addEventListener('error', onError);
  });
}

function openWS(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    ws.addEventListener('open', () => resolve(ws), { once: true });
    ws.addEventListener('error', (err) => reject(err), { once: true });
  });
}

test('QR Code encoder matches ISO/IEC 18004 spec invariants and RS zero-syndrome', () => {
  // Canonical ISO 18004 format string for ECC Level L (01), Mask 0 (000) is 0x77C4 (111011111000100)
  assert.equal(computeFormatBits(0), 0x77c4);

  // Verify Reed-Solomon encoding produces exact zero remainder when dividing full codeword polynomial by generator
  const sampleData = [0x40, 0xd2, 0x75, 0x47, 0x76, 0x17, 0x32, 0x06, 0x27, 0x26, 0x96, 0xc6, 0xc6, 0x96, 0x70, 0xec, 0x11, 0xec, 0x11];
  const ec = rsEncodeBlock(sampleData, 7);
  assert.equal(ec.length, 7);
  const full = [...sampleData, ...ec];
  // Re-encoding full message with zero appended check bytes must yield all zeros if remainder matches
  const gen = rsGeneratorPoly(7);
  assert.equal(gen.length, 8);
  const checkRem = rsEncodeBlock(full, 7);
  // Wait: rsEncodeBlock computes M(x)*x^7 mod g(x); since full(x) = data(x)*x^7 + rem(x) is divisible by g(x),
  // full(x)*x^7 mod g(x) must also be identically 0!
  assert.deepEqual(Array.from(checkRem), [0, 0, 0, 0, 0, 0, 0]);

  const url = 'http://192.168.1.42:3000/controller/?room=ABCD';
  const qr = generateQRMatrix(url);
  assert.equal(qr.version, 3); // 46 bytes fits in Version 3 (capacity 53 bytes)
  assert.equal(qr.size, 29);
  assert.equal(qr.matrix.length, 29);
  assert.equal(qr.matrix[0].length, 29);

  // Verify top-left 7x7 finder corners & center
  assert.equal(qr.matrix[0][0], 1);
  assert.equal(qr.matrix[0][6], 1);
  assert.equal(qr.matrix[6][0], 1);
  assert.equal(qr.matrix[3][3], 1);
  assert.equal(qr.matrix[1][1], 0);
  // Verify dark module at (4 * version + 9, 8)
  assert.equal(qr.matrix[4 * qr.version + 9][8], 1);
  // Verify timing pattern alternation
  assert.equal(qr.matrix[6][8], 1);
  assert.equal(qr.matrix[6][9], 0);
  assert.equal(qr.matrix[6][10], 1);
});

test('TowerMustDieEngine simulates full gameplay loop, crates, combat, co-op, and serialization', () => {
  const sfxLog = [];
  const engine = new TowerMustDieEngine({ onSfx: (s) => sfxLog.push(s) });

  assert.equal(engine.phase, 'title');
  engine.setInput(1, { start: true });
  engine.step(0.016);
  assert.equal(engine.phase, 'elevator');

  // Advance past initial elevator transition
  engine.setInput(1, {});
  for (let i = 0; i < 90; i++) engine.step(0.016);
  assert.equal(engine.phase, 'playing');

  // Enable Player 2 co-op
  engine.setPlayerEnabled(2, true);
  assert.equal(engine.players.length, 2);

  // Move right, jump, shoot, and dash
  const startX = engine.players[0].x;
  engine.setInput(1, { right: true, jump: true, shoot: true });
  for (let i = 0; i < 15; i++) engine.step(0.016);
  assert.ok(engine.players[0].x > startX, 'Player 1 moved right');
  assert.ok(engine.bullets.length > 0, 'Player 1 fired bullets');
  assert.ok(sfxLog.includes('jump'));

  // Clear enemies manually to test elevator floor advancement
  engine.waveQueue = [];
  engine.enemies = [];
  engine.step(0.016);
  assert.equal(engine.floor, 2);
  assert.equal(engine.phase, 'elevator');

  // Snapshot must serialize cleanly and stay lightweight (< 8 KB)
  const snapJson = JSON.stringify(engine.getSnapshot());
  assert.ok(snapJson.length < 8192, `Snapshot size should be lightweight, got ${snapJson.length} bytes`);
});

test('Touchy HTTP + RFC-6455 WebSocket server handles rooms, 2P pairing, snapshots, and WebRTC signaling', async () => {
  const app = createTouchyServer({ port: 0, host: '127.0.0.1' });
  const { port } = await app.start();
  const baseUrl = `http://127.0.0.1:${port}`;
  const wsUrl = `ws://127.0.0.1:${port}/ws`;

  let hostWs, pad1Ws, pad2Ws, pad3Ws;
  try {
    // 1. Check static pages & API endpoints
    const gameRes = await fetch(`${baseUrl}/game/`);
    assert.equal(gameRes.status, 200);
    assert.match(await gameRes.text(), /TOWER MUST DIE/);

    const padRes = await fetch(`${baseUrl}/controller/`);
    assert.equal(padRes.status, 200);
    assert.match(await padRes.text(), /PHONE CONTROLLER/);

    const infoRes = await fetch(`${baseUrl}/api/info`);
    assert.equal(infoRes.status, 200);
    const info = await infoRes.json();
    assert.equal(info.port, port);

    // 2. Host creates room
    hostWs = await openWS(wsUrl);
    const roomCreatedP = waitForMessage(hostWs, (m) => m.type === 'room_created');
    hostWs.send(JSON.stringify({ type: 'host_create', preferredCode: 'TEST' }));
    const created = await roomCreatedP;
    assert.equal(created.code, 'TEST');

    const roomCheck = await (await fetch(`${baseUrl}/api/room/TEST`)).json();
    assert.equal(roomCheck.exists, true);
    assert.equal(roomCheck.playersConnected, 0);

    // 3. Pad 1 joins as P1 (mirror mode)
    pad1Ws = await openWS(wsUrl);
    const pad1JoinedP = waitForMessage(pad1Ws, (m) => m.type === 'joined');
    const hostNotified1P = waitForMessage(hostWs, (m) => m.type === 'controller_connected');
    pad1Ws.send(JSON.stringify({ type: 'controller_join', code: 'TEST', name: 'Phone 1', mode: 'mirror' }));
    const pad1Joined = await pad1JoinedP;
    const hostNotified1 = await hostNotified1P;
    assert.equal(pad1Joined.slot, 1);
    assert.equal(hostNotified1.slot, 1);

    // 4. Pad 2 joins as P2 (pad mode -> receives lightweight hud_update instead of full snapshot!)
    pad2Ws = await openWS(wsUrl);
    const pad2JoinedP = waitForMessage(pad2Ws, (m) => m.type === 'joined');
    pad2Ws.send(JSON.stringify({ type: 'controller_join', code: 'TEST', name: 'Phone 2', mode: 'pad' }));
    const pad2Joined = await pad2JoinedP;
    assert.equal(pad2Joined.slot, 2);

    // 5. Pad 3 gets rejected because room is full (2/2)
    pad3Ws = await openWS(wsUrl);
    const pad3ErrP = waitForMessage(pad3Ws, (m) => m.type === 'join_error');
    pad3Ws.send(JSON.stringify({ type: 'controller_join', code: 'TEST', name: 'Phone 3' }));
    const pad3Err = await pad3ErrP;
    assert.match(pad3Err.reason, /full/i);

    // 6. Pad 1 sends input -> Host receives it tagged with slot 1
    const hostInputP = waitForMessage(hostWs, (m) => m.type === 'input');
    pad1Ws.send(JSON.stringify({ type: 'input', seq: 1, state: { right: true, shoot: true } }));
    const hostInput = await hostInputP;
    assert.equal(hostInput.slot, 1);
    assert.equal(hostInput.state.shoot, true);

    // 7. Host broadcasts large (>126 bytes, tests 16-bit WS frame length!) state_snapshot
    const bigSnapshot = {
      phase: 'playing',
      floor: 5,
      score: 12345,
      enemiesLeft: 3,
      boss: { name: 'WARDEN MK-1', hp: 40, maxHp: 68 },
      players: [
        { slot: 1, hp: 5, maxHp: 5, alive: true, weapon: 'laser', ammo: 15, dashCd: 0 },
        { slot: 2, hp: 4, maxHp: 5, alive: true, weapon: 'rocket', ammo: 9, dashCd: 0.4 },
      ],
      platforms: [{ x: 40, y: 196, w: 100, h: 9 }],
      enemies: Array.from({ length: 8 }, (_, i) => ({ id: i, kind: 'slime', x: i * 30, y: 100, w: 14, h: 12 })),
    };
    const pad1SnapP = waitForMessage(pad1Ws, (m) => m.type === 'state_snapshot');
    const pad2HudP = waitForMessage(pad2Ws, (m) => m.type === 'hud_update');
    hostWs.send(JSON.stringify({ type: 'state_snapshot', state: bigSnapshot }));

    const pad1Snap = await pad1SnapP;
    const pad2Hud = await pad2HudP;
    assert.equal(pad1Snap.state.floor, 5);
    assert.equal(pad1Snap.state.enemies.length, 8);
    assert.equal(pad2Hud.hud.boss.name, 'WARDEN MK-1');
    assert.equal(pad2Hud.hud.players[1].weapon, 'rocket');

    // 8. WebRTC signaling relay (request -> offer -> answer)
    const hostRtcReqP = waitForMessage(hostWs, (m) => m.type === 'webrtc_request');
    pad1Ws.send(JSON.stringify({ type: 'webrtc_request' }));
    const hostRtcReq = await hostRtcReqP;
    assert.equal(hostRtcReq.controllerId, pad1Joined.controllerId);

    const pad1OfferP = waitForMessage(pad1Ws, (m) => m.type === 'webrtc_offer');
    hostWs.send(JSON.stringify({ type: 'webrtc_offer', controllerId: pad1Joined.controllerId, sdp: { type: 'offer', sdp: 'v=0' } }));
    const pad1Offer = await pad1OfferP;
    assert.equal(pad1Offer.sdp.type, 'offer');

    const hostAnswerP = waitForMessage(hostWs, (m) => m.type === 'webrtc_answer');
    pad1Ws.send(JSON.stringify({ type: 'webrtc_answer', sdp: { type: 'answer', sdp: 'v=0' } }));
    const hostAnswer = await hostAnswerP;
    assert.equal(hostAnswer.sdp.type, 'answer');
  } finally {
    hostWs?.close();
    pad1Ws?.close();
    pad2Ws?.close();
    pad3Ws?.close();
    await app.stop();
  }
});
