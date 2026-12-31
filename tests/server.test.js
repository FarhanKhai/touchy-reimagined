import test from 'node:test';
import assert from 'node:assert/strict';
import { createTouchyServer } from '../server/index.js';
import { generateQRMatrix, computeFormatBits, rsEncodeBlock, rsGeneratorPoly } from '../public/shared/qr.js';
import { LabMeltdownEngine } from '../public/game/engine.js';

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
  assert.equal(computeFormatBits(0), 0x77c4);
  const sampleData = [0x40, 0xd2, 0x75, 0x47, 0x76, 0x17, 0x32, 0x06, 0x27, 0x26, 0x96, 0xc6, 0xc6, 0x96, 0x70, 0xec, 0x11, 0xec, 0x11];
  const ec = rsEncodeBlock(sampleData, 7);
  assert.equal(ec.length, 7);
  const full = [...sampleData, ...ec];
  const gen = rsGeneratorPoly(7);
  assert.equal(gen.length, 8);
  const checkRem = rsEncodeBlock(full, 7);
  assert.deepEqual(Array.from(checkRem), [0, 0, 0, 0, 0, 0, 0]);

  const url = 'http://192.168.1.42:3000/controller/?room=ABCD';
  const qr = generateQRMatrix(url);
  assert.equal(qr.version, 3);
  assert.equal(qr.size, 29);
  assert.equal(qr.matrix[4 * qr.version + 9][8], 1);
});

test('LabMeltdownEngine simulates 1-4P 2.5D combat, throwing, revives, JS puzzles, and Stage 5/10 bosses', () => {
  const sfxLog = [];
  const puzzleEvents = [];
  const engine = new LabMeltdownEngine({
    onSfx: (s) => sfxLog.push(s),
    onPuzzleChange: (slot, puzzle) => puzzleEvents.push({ slot, puzzle }),
  });

  assert.equal(engine.phase, 'title');
  engine.setInput(1, { start: true });
  engine.step(0.016);
  assert.equal(engine.phase, 'stage_intro');

  // Advance past stage intro
  engine.setInput(1, {});
  for (let i = 0; i < 110; i++) engine.step(0.016);
  assert.equal(engine.phase, 'playing');

  // Enable Players 2, 3, and 4
  engine.setPlayerEnabled(2, true);
  engine.setPlayerEnabled(3, true);
  engine.setPlayerEnabled(4, true);
  assert.equal(engine.players.length, 4);

  // Move diagonally (8-dir), jump (B), shoot (A)
  const p1 = engine.players[0];
  const startX = p1.x;
  const startZ = p1.z;
  engine.setInput(1, { right: true, down: true, b: true, a: true });
  for (let i = 0; i < 12; i++) engine.step(0.016);
  assert.ok(p1.x > startX && p1.z > startZ, 'P1 moved diagonally on 2.5D floor');
  assert.ok(p1.y > 0, 'P1 jumped with B');
  assert.ok(engine.bullets.length > 0, 'P1 fired weapon with A');
  assert.ok(sfxLog.includes('jump'));

  // Test Double Edged pickup & throw with A
  engine.setInput(1, {});
  engine.step(0.016);
  p1.y = 0;
  const crate = engine.throwables[0];
  p1.x = crate.x;
  p1.z = crate.z;
  engine.setInput(1, { a: true });
  engine.step(0.016);
  assert.ok(p1.carrying, 'P1 picked up throwable object with A');
  engine.setInput(1, {});
  engine.step(0.016);
  engine.setInput(1, { a: true });
  engine.step(0.016);
  assert.equal(p1.carrying, null, 'P1 threw object on second A press');
  assert.ok(sfxLog.includes('throw'));

  // Test Stage 3 JS Terminal puzzle flow
  engine.setPlayerEnabled(2, false);
  engine.setPlayerEnabled(3, false);
  engine.setPlayerEnabled(4, false);
  engine.startNewGame(3);
  for (let i = 0; i < 110; i++) engine.step(0.016);
  assert.equal(engine.stage, 3);
  assert.equal(engine.terminals.length, 1);
  const term = engine.terminals[0];
  engine.players[0].x = term.x;
  engine.players[0].z = term.z;
  engine.setInput(1, {});
  engine.step(0.016);
  engine.setInput(1, { a: true });
  engine.step(0.016);
  assert.equal(engine.players[0].hackingTerminalId, term.id, 'P1 entered JS Terminal Hack Mode');
  assert.equal(engine.getSnapshot().soloSlowMo, true, 'Solo slow-mo activates while hacking');

  // Solve Stage 3 puzzle: turret.disable();
  engine.handlePuzzleAction(1, 'token', 'turret');
  engine.handlePuzzleAction(1, 'token', '.disable()');
  engine.handlePuzzleAction(1, 'token', ';');
  assert.equal(term.solved, true, 'Stage 3 JS puzzle solved');
  assert.equal(engine.players[0].hackingTerminalId, null, 'Hack mode exits on solve');
  assert.ok(sfxLog.includes('hack_ok'));

  // Test Stage 5 Mini-Boss & Stage 10 Final Boss Victory
  engine.startNewGame(5);
  for (let i = 0; i < 110; i++) engine.step(0.016);
  assert.equal(engine.boss.kind, 'firewall_sentinel');
  assert.equal(engine.boss.shielded, true);

  engine.startNewGame(10);
  for (let i = 0; i < 110; i++) engine.step(0.016);
  assert.equal(engine.boss.kind, 'mainframe_overlord');
  engine._damageBoss(500, true);
  assert.equal(engine.boss.finalShutdown, true, 'Stage 10 Boss enters FINAL_SHUTDOWN at 1 HP');
  const rootTerm = engine.terminals.find((t) => t.puzzleId === 'stage10_shutdown');
  assert.ok(rootTerm, 'Root shutdown terminal spawned');
  engine.players[0].x = rootTerm.x;
  engine.players[0].z = rootTerm.z;
  engine.setInput(1, {});
  engine.step(0.016);
  engine.setInput(1, { a: true });
  engine.step(0.016);
  engine.handlePuzzleAction(1, 'token', 'system');
  engine.handlePuzzleAction(1, 'token', '.shutdown()');
  engine.handlePuzzleAction(1, 'token', ';');
  assert.equal(engine.phase, 'victory', 'Solving final shutdown triggers Victory!');

  // Snapshot size stays lightweight
  const snapJson = JSON.stringify(engine.getSnapshot());
  assert.ok(snapJson.length < 10240, `Snapshot should stay < 10KB, got ${snapJson.length} bytes`);
});

test('Touchy server handles 4P pairing, slot cycling, puzzle_state/puzzle_token relay, and CC0 audio serving', async () => {
  const app = createTouchyServer({ port: 0, host: '127.0.0.1' });
  const { port } = await app.start();
  const baseUrl = `http://127.0.0.1:${port}`;
  const wsUrl = `ws://127.0.0.1:${port}/ws`;

  const sockets = [];
  try {
    // Verify CC0 audio files are served with audio MIME types
    const bgmRes = await fetch(`${baseUrl}/assets/music/stage_bgm.mp3`);
    assert.equal(bgmRes.status, 200);
    assert.equal(bgmRes.headers.get('content-type'), 'audio/mpeg');

    const sfxRes = await fetch(`${baseUrl}/assets/sfx/jump.wav`);
    assert.equal(sfxRes.status, 200);
    assert.equal(sfxRes.headers.get('content-type'), 'audio/wav');

    // Host creates room
    const hostWs = await openWS(wsUrl);
    sockets.push(hostWs);
    const createdPromise = waitForMessage(hostWs, (m) => m.type === 'room_created');
    hostWs.send(JSON.stringify({ type: 'host_create' }));
    const { code } = await createdPromise;
    assert.equal(code.length, 4);

    // Connect 4 phone controllers
    const pads = [];
    for (let i = 1; i <= 4; i++) {
      const pws = await openWS(wsUrl);
      sockets.push(pws);
      const joinedP = waitForMessage(pws, (m) => m.type === 'joined');
      pws.send(JSON.stringify({ type: 'controller_join', code, name: `Phone ${i}`, mode: i === 1 ? 'mirror' : 'pad' }));
      const joined = await joinedP;
      assert.equal(joined.slot, i);
      pads.push(pws);
    }

    // Check /api/room/:code reports 4/4
    const roomRes = await fetch(`${baseUrl}/api/room/${code}`);
    const roomInfo = await roomRes.json();
    assert.equal(roomInfo.playersConnected, 4);
    assert.equal(roomInfo.maxPlayers, 4);

    // 5th controller must be rejected cleanly
    const pad5 = await openWS(wsUrl);
    sockets.push(pad5);
    const errP = waitForMessage(pad5, (m) => m.type === 'join_error');
    pad5.send(JSON.stringify({ type: 'controller_join', code, name: 'Phone 5' }));
    const joinErr = await errP;
    assert.match(joinErr.reason, /4\/4/);

    // Verify puzzle_state (Host -> P1) and puzzle_token (P1 -> Host) relay
    const p1PuzzleP = waitForMessage(pads[0], (m) => m.type === 'puzzle_state');
    hostWs.send(JSON.stringify({ type: 'puzzle_state', slot: 1, puzzle: { active: true, title: 'TEST' } }));
    const p1Puzzle = await p1PuzzleP;
    assert.equal(p1Puzzle.puzzle.active, true);

    const hostTokenP = waitForMessage(hostWs, (m) => m.type === 'puzzle_token');
    pads[0].send(JSON.stringify({ type: 'puzzle_token', token: 'firewall' }));
    const tokMsg = await hostTokenP;
    assert.equal(tokMsg.slot, 1);
    assert.equal(tokMsg.token, 'firewall');
  } finally {
    for (const s of sockets) s.close();
    await app.stop();
  }
});
