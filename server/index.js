import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { WSServer } from './ws-server.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(__dirname, '../public');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.mp3': 'audio/mpeg',
};

const MAX_PLAYERS = 4;

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateRoomCode(rooms) {
  for (let attempt = 0; attempt < 50; attempt++) {
    let code = '';
    for (let i = 0; i < 4; i++) {
      code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    }
    if (!rooms.has(code)) return code;
  }
  return String(Date.now()).slice(-4);
}

export function getLanAddresses() {
  const ifaces = os.networkInterfaces();
  const ips = [];
  for (const [name, addrs] of Object.entries(ifaces)) {
    if (!addrs) continue;
    for (const addr of addrs) {
      if (addr.family === 'IPv4' && !addr.internal) {
        ips.push({ name, address: addr.address });
      }
    }
  }
  // Prefer real Wi-Fi / Ethernet LAN interfaces over Docker/VM virtual bridges
  const isVirtualIface = (name) => /^(docker|br-|veth|virbr|vmnet|vboxnet|tailscale|wg|tun|tap)/i.test(name);
  ips.sort((a, b) => {
    const virtDiff = Number(isVirtualIface(a.name)) - Number(isVirtualIface(b.name));
    if (virtDiff !== 0) return virtDiff;
    const score = (ip) =>
      ip.startsWith('192.168.') ? 0 : ip.startsWith('10.') ? 1 : ip.startsWith('172.') ? 2 : 3;
    return score(a.address) - score(b.address);
  });
  return ips;
}

/** True when running inside Windows Subsystem for Linux. */
export function isWSL() {
  if (process.platform !== 'linux') return false;
  try {
    return /microsoft|wsl/i.test(readFileSync('/proc/version', 'utf8'));
  } catch {
    return false;
  }
}

/**
 * In WSL2 (NAT mode), Linux only sees a private 172.x address that phones cannot reach.
 * Ask Windows for its real Wi-Fi / Ethernet IPv4 so the QR code points somewhere reachable.
 */
export function getWindowsHostLanIp() {
  try {
    const out = execFileSync('/mnt/c/Windows/System32/ipconfig.exe', {
      encoding: 'utf8',
      timeout: 4000,
      stdio: ['ignore', 'pipe', 'ignore'],
    }).replace(/\r/g, '');
    const candidates = [];
    let adapter = '';
    for (const line of out.split('\n')) {
      const header = line.match(/^\S.*adapter (.+):$/);
      if (header) {
        adapter = header[1];
        continue;
      }
      const ip = line.match(/IPv4 Address[ .]*:\s*([\d.]+)/);
      if (ip && !/WSL|vEthernet|VirtualBox|VMware|Hyper-V/i.test(adapter)) {
        candidates.push({ adapter, address: ip[1] });
      }
    }
    candidates.sort((a, b) => Number(!/Wi-?Fi|Wireless/i.test(a.adapter)) - Number(!/Wi-?Fi|Wireless/i.test(b.adapter)));
    return candidates[0]?.address || null;
  } catch {
    return null;
  }
}

/** Decide which host:IP phones should use. PUBLIC_HOST env var always wins. */
export function resolvePhoneHost() {
  if (process.env.PUBLIC_HOST) return { ip: process.env.PUBLIC_HOST, source: 'PUBLIC_HOST' };
  const wsl = isWSL();
  const lan = getLanAddresses();
  // WSL mirrored networking exposes the real LAN IP directly; NAT mode only shows 172.x
  const realLan = lan.find((a) => a.address.startsWith('192.168.') || a.address.startsWith('10.'));
  if (wsl && !realLan) {
    const winIp = getWindowsHostLanIp();
    if (winIp) return { ip: winIp, source: 'windows-host', wslNat: true };
  }
  return { ip: lan[0]?.address || 'localhost', source: 'lan', wslNat: false };
}

export function createTouchyServer({ port = Number(process.env.PORT) || 3000, host = '0.0.0.0' } = {}) {
  /**
   * rooms: Map<roomCode, {
   *   code: string,
   *   host: WSClient,
   *   controllers: Map<controllerId, { ws: WSClient, slot: 1|2, name: string, mode: string }>
   * }>
   */
  const rooms = new Map();
  let nextControllerSeq = 1;
  const phoneHost = resolvePhoneHost();
  const runningInWSL = isWSL();

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      const pathname = decodeURIComponent(url.pathname);

      // Server discovery endpoint (helps the web host show a scannable LAN QR code)
      if (pathname === '/api/info') {
        const lan = getLanAddresses();
        const address = server.address();
        const activePort = typeof address === 'object' && address ? address.port : port;
        const body = JSON.stringify({
          port: activePort,
          primaryHost: `${phoneHost.ip}:${activePort}`,
          hostSource: phoneHost.source,
          wsl: runningInWSL,
          wslNat: Boolean(phoneHost.wslNat),
          lanAddresses: lan,
          activeRooms: rooms.size,
        });
        res.writeHead(200, {
          'Content-Type': 'application/json; charset=utf-8',
          'Access-Control-Allow-Origin': '*',
          'Cache-Control': 'no-store',
        });
        res.end(body);
        return;
      }

      // Room availability check for phone apps
      if (pathname.startsWith('/api/room/')) {
        const code = pathname.slice('/api/room/'.length).toUpperCase().trim();
        const room = rooms.get(code);
        res.writeHead(200, {
          'Content-Type': 'application/json; charset=utf-8',
          'Access-Control-Allow-Origin': '*',
          'Cache-Control': 'no-store',
        });
        res.end(
          JSON.stringify(
            room
              ? {
                  exists: true,
                  code: room.code,
                  playersConnected: room.controllers.size,
                  maxPlayers: MAX_PLAYERS,
                }
              : { exists: false, code }
          )
        );
        return;
      }

      // Friendly route aliases (supports /touchy-sdk/ too!)
      if (pathname === '/touchy-sdk/touchy-host-sdk.js') {
        const sdkPath = path.resolve(__dirname, '../touchy-sdk/touchy-host-sdk.js');
        const sdkData = await fs.readFile(sdkPath);
        res.writeHead(200, {
          'Content-Type': 'text/javascript; charset=utf-8',
          'Access-Control-Allow-Origin': '*',
          'Cache-Control': 'no-cache',
        });
        res.end(sdkData);
        return;
      }

      let relPath = pathname;
      if (relPath === '/' || relPath === '/controller' || relPath === '/controller/' || relPath === '/pad') {
        relPath = '/controller/index.html';
      }

      const safePath = path.normalize(relPath).replace(/^(\.\.[/\\])+/, '');
      const filePath = path.join(PUBLIC_DIR, safePath);
      if (!filePath.startsWith(PUBLIC_DIR)) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
      }

      let data;
      try {
        data = await fs.readFile(filePath);
      } catch {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not Found');
        return;
      }

      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, {
        'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
        'Cache-Control': 'no-cache',
      });
      res.end(data);
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(`Server error: ${err.message}`);
    }
  });

  const wss = new WSServer({ server, path: '/ws' });

  function getRoomControllersList(room) {
    return Array.from(room.controllers.entries()).map(([id, c]) => ({
      controllerId: id,
      slot: c.slot,
      name: c.name,
      mode: c.mode,
    }));
  }

  function findOpenSlot(room, preferredSlot) {
    const used = new Set(Array.from(room.controllers.values()).map((c) => c.slot));
    const pref = Number(preferredSlot);
    if (pref >= 1 && pref <= MAX_PLAYERS && !used.has(pref)) {
      return pref;
    }
    for (let s = 1; s <= MAX_PLAYERS; s++) {
      if (!used.has(s)) return s;
    }
    return null;
  }

  wss.on('connection', (ws) => {
    const meta = {
      role: null, // 'host' | 'controller'
      roomCode: null,
      controllerId: null,
    };

    ws.on('message', (raw) => {
      if (typeof raw !== 'string') return;
      let msg;
      try {
        msg = JSON.parse(raw);
      } catch {
        return;
      }
      if (!msg || typeof msg.type !== 'string') return;

      switch (msg.type) {
        case 'host_create': {
          // Clean up prior room if host reconnects
          if (meta.role === 'host' && meta.roomCode && rooms.has(meta.roomCode)) {
            rooms.delete(meta.roomCode);
          }
          const requested =
            typeof msg.preferredCode === 'string' && /^[A-Z0-9]{4}$/.test(msg.preferredCode.toUpperCase())
              ? msg.preferredCode.toUpperCase()
              : null;
          const code = requested && !rooms.has(requested) ? requested : generateRoomCode(rooms);
          const room = {
            code,
            host: ws,
            gameId: msg.gameId || 'lab-meltdown',
            gameTitle: msg.gameTitle || 'LAB MELTDOWN',
            schema: msg.schema || null,
            controllers: new Map(),
          };
          rooms.set(code, room);
          meta.role = 'host';
          meta.roomCode = code;
          ws.sendJSON({ type: 'room_created', code });
          break;
        }

        case 'game_schema': {
          if (meta.role !== 'host') return;
          const room = rooms.get(meta.roomCode);
          if (!room) return;
          room.gameId = msg.gameId || room.gameId;
          room.gameTitle = msg.gameTitle || room.gameTitle;
          room.schema = msg.schema || room.schema;
          const payload = {
            type: 'game_schema',
            gameId: room.gameId,
            gameTitle: room.gameTitle,
            schema: room.schema,
          };
          if (msg.controllerId) {
            const target = room.controllers.get(msg.controllerId);
            if (target) target.ws.sendJSON(payload);
          } else {
            for (const entry of room.controllers.values()) {
              entry.ws.sendJSON(payload);
            }
          }
          break;
        }

        case 'controller_join': {
          const code = String(msg.code || '').toUpperCase().trim();
          const room = rooms.get(code);
          if (!room) {
            ws.sendJSON({ type: 'join_error', reason: 'Room not found. Check the 4-letter code on your game screen.' });
            return;
          }
          const slot = findOpenSlot(room, msg.preferredSlot);
          if (!slot) {
            ws.sendJSON({ type: 'join_error', reason: `Room is full (${MAX_PLAYERS}/${MAX_PLAYERS} controllers already paired).` });
            return;
          }
          const controllerId = `pad-${nextControllerSeq++}`;
          const name = String(msg.name || `Touchy Pad ${slot}`).slice(0, 24);
          const mode = msg.mode || 'mirror';

          room.controllers.set(controllerId, { ws, slot, name, mode });
          meta.role = 'controller';
          meta.roomCode = code;
          meta.controllerId = controllerId;

          ws.sendJSON({
            type: 'joined',
            code,
            controllerId,
            slot,
            gameId: room.gameId,
            gameTitle: room.gameTitle,
            schema: room.schema,
            controllers: getRoomControllersList(room),
          });
          room.host.sendJSON({
            type: 'controller_connected',
            controllerId,
            slot,
            name,
            mode,
            controllers: getRoomControllersList(room),
          });
          break;
        }

        case 'controller_switch_slot': {
          if (meta.role !== 'controller') return;
          const room = rooms.get(meta.roomCode);
          if (!room) return;
          const entry = room.controllers.get(meta.controllerId);
          if (!entry) return;
          const used = new Set(Array.from(room.controllers.values()).map((c) => c.slot));
          let targetSlot = null;
          for (let offset = 1; offset < MAX_PLAYERS; offset++) {
            const candidate = ((entry.slot - 1 + offset) % MAX_PLAYERS) + 1;
            if (!used.has(candidate)) {
              targetSlot = candidate;
              break;
            }
          }
          if (!targetSlot) {
            ws.sendJSON({ type: 'slot_rejected', slot: entry.slot, reason: 'All other player slots are claimed.' });
            return;
          }
          entry.slot = targetSlot;
          ws.sendJSON({ type: 'slot_assigned', slot: targetSlot });
          room.host.sendJSON({
            type: 'controller_updated',
            controllerId: meta.controllerId,
            slot: targetSlot,
            mode: entry.mode,
            controllers: getRoomControllersList(room),
          });
          break;
        }

        case 'controller_mode': {
          if (meta.role !== 'controller') return;
          const room = rooms.get(meta.roomCode);
          if (!room) return;
          const entry = room.controllers.get(meta.controllerId);
          if (!entry) return;
          entry.mode = msg.mode || 'mirror';
          room.host.sendJSON({
            type: 'controller_updated',
            controllerId: meta.controllerId,
            slot: entry.slot,
            mode: entry.mode,
            controllers: getRoomControllersList(room),
          });
          break;
        }

        case 'input': {
          if (meta.role !== 'controller') return;
          const room = rooms.get(meta.roomCode);
          if (!room) return;
          const entry = room.controllers.get(meta.controllerId);
          if (!entry) return;
          room.host.sendJSON({
            type: 'input',
            controllerId: meta.controllerId,
            slot: entry.slot,
            state: msg.state,
            seq: msg.seq,
          });
          break;
        }

        case 'puzzle_token':
        case 'puzzle_backspace':
        case 'puzzle_cancel': {
          if (meta.role !== 'controller') return;
          const room = rooms.get(meta.roomCode);
          if (!room) return;
          const entry = room.controllers.get(meta.controllerId);
          if (!entry) return;
          room.host.sendJSON({
            type: msg.type,
            controllerId: meta.controllerId,
            slot: entry.slot,
            token: msg.token,
          });
          break;
        }

        case 'puzzle_state': {
          if (meta.role !== 'host') return;
          const room = rooms.get(meta.roomCode);
          if (!room) return;
          for (const entry of room.controllers.values()) {
            if (!msg.slot || entry.slot === msg.slot) {
              entry.ws.sendJSON({
                type: 'puzzle_state',
                slot: entry.slot,
                puzzle: msg.puzzle || null,
              });
            }
          }
          break;
        }

        case 'state_snapshot': {
          if (meta.role !== 'host') return;
          const room = rooms.get(meta.roomCode);
          if (!room) return;
          // Broadcast lightweight state snapshot to controllers (mirror mode needs full frame, pad mode uses HUD!)
          const serialized = JSON.stringify({ type: 'state_snapshot', state: msg.state });
          for (const entry of room.controllers.values()) {
            if (entry.mode === 'mirror') {
              entry.ws.send(serialized);
            } else {
              // Lightweight HUD-only packet for Touchy Pad & WebRTC Stream modes
              entry.ws.sendJSON({
                type: 'hud_update',
                hud: {
                  stage: msg.state.stage,
                  stageName: msg.state.stageName,
                  score: msg.state.score,
                  phase: msg.state.phase,
                  enemiesLeft: msg.state.enemiesLeft,
                  boss: msg.state.boss
                    ? {
                        name: msg.state.boss.name,
                        hp: msg.state.boss.hp,
                        maxHp: msg.state.boss.maxHp,
                        shielded: Boolean(msg.state.boss.shielded),
                      }
                    : null,
                  players: msg.state.players.map((p) => ({
                    slot: p.slot,
                    hp: p.hp,
                    maxHp: p.maxHp,
                    alive: p.alive,
                    downed: Boolean(p.downed),
                    weapon: p.weapon,
                    ammo: p.ammo,
                    carrying: p.carrying || null,
                    hacking: Boolean(p.hacking),
                  })),
                },
              });
            }
          }
          break;
        }

        case 'haptic': {
          if (meta.role !== 'host') return;
          const room = rooms.get(meta.roomCode);
          if (!room) return;
          for (const entry of room.controllers.values()) {
            if (!msg.slot || entry.slot === msg.slot) {
              entry.ws.sendJSON({ type: 'haptic', pattern: msg.pattern });
            }
          }
          break;
        }

        // WebRTC signaling relay (for PS Remote Play style canvas.captureStream() video!)
        case 'webrtc_request':
        case 'webrtc_answer':
        case 'webrtc_ice':
        case 'webrtc_stop': {
          const room = rooms.get(meta.roomCode);
          if (!room) return;
          if (meta.role === 'controller') {
            room.host.sendJSON({
              ...msg,
              controllerId: meta.controllerId,
            });
          } else if (meta.role === 'host' && msg.controllerId) {
            const target = room.controllers.get(msg.controllerId);
            if (target) {
              target.ws.sendJSON(msg);
            }
          }
          break;
        }

        case 'webrtc_offer': {
          if (meta.role !== 'host' || !msg.controllerId) return;
          const room = rooms.get(meta.roomCode);
          if (!room) return;
          const target = room.controllers.get(msg.controllerId);
          if (target) {
            target.ws.sendJSON(msg);
          }
          break;
        }

        case 'ping_req': {
          ws.sendJSON({ type: 'ping_res', t: msg.t });
          break;
        }

        default:
          break;
      }
    });

    ws.on('close', () => {
      if (!meta.roomCode) return;
      const room = rooms.get(meta.roomCode);
      if (!room) return;

      if (meta.role === 'host') {
        for (const entry of room.controllers.values()) {
          entry.ws.sendJSON({ type: 'host_disconnected' });
        }
        rooms.delete(meta.roomCode);
      } else if (meta.role === 'controller' && meta.controllerId) {
        const removed = room.controllers.get(meta.controllerId);
        room.controllers.delete(meta.controllerId);
        room.host.sendJSON({
          type: 'controller_disconnected',
          controllerId: meta.controllerId,
          slot: removed?.slot,
          controllers: getRoomControllersList(room),
        });
      }
    });
  });

  function start() {
    return new Promise((resolve) => {
      server.listen(port, host, () => {
        const addr = server.address();
        resolve({
          port: typeof addr === 'object' && addr ? addr.port : port,
          host,
          lanAddresses: getLanAddresses(),
          phoneHost,
          wsl: runningInWSL,
        });
      });
    });
  }

  function stop() {
    return new Promise((resolve) => {
      wss.close();
      server.close(() => resolve());
    });
  }

  return { server, wss, rooms, start, stop };
}

// Run directly when executed via `node server/index.js`
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const app = createTouchyServer();
  app.start().then(({ port, phoneHost, wsl }) => {
    const line = (s) => console.log(`║  ${s}`.padEnd(63) + '║');
    console.log('\n╔══════════════════════════════════════════════════════════════╗');
    line('TOUCHY REIMAGINED — RELAY & CONTROLLER SERVER');
    console.log('╠══════════════════════════════════════════════════════════════╣');
    line(`Relay WebSocket:   ws://localhost:${port}/ws`);
    line(`Phone Controller:  http://${phoneHost.ip}:${port}/controller/`);
    line(`Host SDK:          http://localhost:${port}/touchy-sdk/touchy-host-sdk.js`);
    console.log('╚══════════════════════════════════════════════════════════════╝');
    if (wsl && phoneHost.wslNat) {
      console.log(`
⚠  WSL2 detected (NAT networking). Your phone can't reach WSL directly.
   One-time fix — run this in an *Administrator* PowerShell on Windows:

     powershell -ExecutionPolicy Bypass -File "\\\\wsl.localhost\\${process.env.WSL_DISTRO_NAME || '<Distro>'}${path.resolve(__dirname, '..', 'scripts', 'wsl-expose.ps1').replace(/\//g, '\\')}" -Port ${port}

   (Or enable WSL mirrored networking — see README "Phone can't connect".)
`);
    }
  });
}
