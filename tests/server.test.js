import test from 'node:test';
import assert from 'node:assert/strict';
import { createTouchyServer } from '../server/index.js';
import { generateQRMatrix, computeFormatBits, rsEncodeBlock, rsGeneratorPoly } from '../public/shared/qr.js';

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

test('Touchy relay server handles CORS /api/info, 4P pairing, game_schema, puzzle relay, and SDK serving', async () => {
  const app = createTouchyServer({ port: 0, host: '127.0.0.1' });
  const { port } = await app.start();
  const baseUrl = `http://127.0.0.1:${port}`;
  const wsUrl = `ws://127.0.0.1:${port}/ws`;

  const sockets = [];
  try {
    const infoRes = await fetch(`${baseUrl}/api/info`);
    assert.equal(infoRes.status, 200);
    assert.equal(infoRes.headers.get('access-control-allow-origin'), '*');

    const sdkRes = await fetch(`${baseUrl}/touchy-sdk/touchy-host-sdk.js`);
    assert.equal(sdkRes.status, 200);

    const hostWs = await openWS(wsUrl);
    sockets.push(hostWs);
    const createdPromise = waitForMessage(hostWs, (m) => m.type === 'room_created');
    hostWs.send(
      JSON.stringify({
        type: 'host_create',
        gameId: 'lab-meltdown',
        gameTitle: 'LAB MELTDOWN',
        schema: { layout: '8dir-ab', buttons: { a: 'ATTACK / ACT', b: 'JUMP' } },
      })
    );
    const { code } = await createdPromise;

    const pads = [];
    for (let i = 1; i <= 4; i++) {
      const pws = await openWS(wsUrl);
      sockets.push(pws);
      const joinedP = waitForMessage(pws, (m) => m.type === 'joined');
      pws.send(JSON.stringify({ type: 'controller_join', code, name: `Phone ${i}`, mode: i === 1 ? 'mirror' : 'pad' }));
      const joined = await joinedP;
      assert.equal(joined.slot, i);
      assert.equal(joined.gameId, 'lab-meltdown');
      assert.equal(joined.schema.buttons.a, 'ATTACK / ACT');
      pads.push(pws);
    }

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
