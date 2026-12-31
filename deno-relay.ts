// Touchy Reimagined — Deno Deploy Edge Relay Server + iPhone Web Controller
// Zero credit card required on https://dash.deno.com (free tier, native wss://, no sleep!)

const MAX_PLAYERS = 4;
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

interface ControllerEntry {
  ws: WebSocket;
  slot: number;
  name: string;
  mode: string;
}

interface Room {
  code: string;
  host: WebSocket;
  gameId: string;
  gameTitle: string;
  schema: unknown;
  controllers: Map<string, ControllerEntry>;
}

const rooms = new Map<string, Room>();
let nextControllerSeq = 1;

function sendJSON(ws: WebSocket, obj: unknown) {
  if (ws.readyState === WebSocket.OPEN) {
    try {
      ws.send(JSON.stringify(obj));
    } catch {
      // Ignore closed socket
    }
  }
}

function generateRoomCode(): string {
  for (let attempt = 0; attempt < 50; attempt++) {
    let code = '';
    for (let i = 0; i < 4; i++) {
      code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    }
    if (!rooms.has(code)) return code;
  }
  return String(Date.now()).slice(-4);
}

function getControllersList(room: Room) {
  return Array.from(room.controllers.entries()).map(([id, c]) => ({
    controllerId: id,
    slot: c.slot,
    name: c.name,
    mode: c.mode,
  }));
}

function findOpenSlot(room: Room, preferred?: number): number | null {
  const used = new Set(Array.from(room.controllers.values()).map((c) => c.slot));
  if (preferred && preferred >= 1 && preferred <= MAX_PLAYERS && !used.has(preferred)) {
    return preferred;
  }
  for (let s = 1; s <= MAX_PLAYERS; s++) {
    if (!used.has(s)) return s;
  }
  return null;
}

function handleWebSocket(req: Request): Response {
  const { socket: ws, response } = Deno.upgradeWebSocket(req);
  const meta: { role: 'host' | 'controller' | null; roomCode: string | null; controllerId: string | null } = {
    role: null,
    roomCode: null,
    controllerId: null,
  };

  ws.onmessage = (ev) => {
    if (typeof ev.data !== 'string') return;
    let msg: Record<string, any>;
    try {
      msg = JSON.parse(ev.data);
    } catch {
      return;
    }
    if (!msg || typeof msg.type !== 'string') return;

    switch (msg.type) {
      case 'host_create': {
        if (meta.role === 'host' && meta.roomCode) rooms.delete(meta.roomCode);
        const requested =
          typeof msg.preferredCode === 'string' && /^[A-Z0-9]{4}$/.test(msg.preferredCode.toUpperCase())
            ? msg.preferredCode.toUpperCase()
            : null;
        const code = requested && !rooms.has(requested) ? requested : generateRoomCode();
        rooms.set(code, {
          code,
          host: ws,
          gameId: msg.gameId || 'lab-meltdown',
          gameTitle: msg.gameTitle || 'LAB MELTDOWN',
          schema: msg.schema || null,
          controllers: new Map(),
        });
        meta.role = 'host';
        meta.roomCode = code;
        sendJSON(ws, { type: 'room_created', code });
        break;
      }

      case 'game_schema': {
        if (meta.role !== 'host' || !meta.roomCode) return;
        const room = rooms.get(meta.roomCode);
        if (!room) return;
        room.gameId = msg.gameId || room.gameId;
        room.gameTitle = msg.gameTitle || room.gameTitle;
        room.schema = msg.schema || room.schema;
        const payload = { type: 'game_schema', gameId: room.gameId, gameTitle: room.gameTitle, schema: room.schema };
        if (msg.controllerId) {
          const target = room.controllers.get(msg.controllerId);
          if (target) sendJSON(target.ws, payload);
        } else {
          for (const entry of room.controllers.values()) sendJSON(entry.ws, payload);
        }
        break;
      }

      case 'controller_join': {
        const code = String(msg.code || '').toUpperCase().trim();
        const room = rooms.get(code);
        if (!room) {
          sendJSON(ws, { type: 'join_error', reason: 'Room not found. Check the 4-letter code on your game screen.' });
          return;
        }
        const slot = findOpenSlot(room, Number(msg.preferredSlot));
        if (!slot) {
          sendJSON(ws, { type: 'join_error', reason: `Room is full (${MAX_PLAYERS}/${MAX_PLAYERS} controllers paired).` });
          return;
        }
        const controllerId = `pad-${nextControllerSeq++}`;
        const name = String(msg.name || `Touchy Pad ${slot}`).slice(0, 24);
        const mode = msg.mode || 'mirror';
        room.controllers.set(controllerId, { ws, slot, name, mode });
        meta.role = 'controller';
        meta.roomCode = code;
        meta.controllerId = controllerId;

        const list = getControllersList(room);
        sendJSON(ws, {
          type: 'joined',
          code,
          controllerId,
          slot,
          gameId: room.gameId,
          gameTitle: room.gameTitle,
          schema: room.schema,
          controllers: list,
        });
        sendJSON(room.host, {
          type: 'controller_connected',
          controllerId,
          slot,
          name,
          mode,
          controllers: list,
        });
        break;
      }

      case 'controller_switch_slot': {
        if (meta.role !== 'controller' || !meta.roomCode || !meta.controllerId) return;
        const room = rooms.get(meta.roomCode);
        const entry = room?.controllers.get(meta.controllerId);
        if (!room || !entry) return;
        const used = new Set(Array.from(room.controllers.values()).map((c) => c.slot));
        let targetSlot: number | null = null;
        for (let offset = 1; offset < MAX_PLAYERS; offset++) {
          const candidate = ((entry.slot - 1 + offset) % MAX_PLAYERS) + 1;
          if (!used.has(candidate)) {
            targetSlot = candidate;
            break;
          }
        }
        if (!targetSlot) {
          sendJSON(ws, { type: 'slot_rejected', slot: entry.slot, reason: 'All other player slots are claimed.' });
          return;
        }
        entry.slot = targetSlot;
        sendJSON(ws, { type: 'slot_assigned', slot: targetSlot });
        sendJSON(room.host, {
          type: 'controller_updated',
          controllerId: meta.controllerId,
          slot: targetSlot,
          mode: entry.mode,
          controllers: getControllersList(room),
        });
        break;
      }

      case 'controller_mode': {
        if (meta.role !== 'controller' || !meta.roomCode || !meta.controllerId) return;
        const room = rooms.get(meta.roomCode);
        const entry = room?.controllers.get(meta.controllerId);
        if (!room || !entry) return;
        entry.mode = msg.mode || 'mirror';
        sendJSON(room.host, {
          type: 'controller_updated',
          controllerId: meta.controllerId,
          slot: entry.slot,
          mode: entry.mode,
          controllers: getControllersList(room),
        });
        break;
      }

      case 'input': {
        if (meta.role !== 'controller' || !meta.roomCode || !meta.controllerId) return;
        const room = rooms.get(meta.roomCode);
        const entry = room?.controllers.get(meta.controllerId);
        if (!room || !entry) return;
        sendJSON(room.host, { type: 'input', controllerId: meta.controllerId, slot: entry.slot, state: msg.state, seq: msg.seq });
        break;
      }

      case 'puzzle_token':
      case 'puzzle_backspace':
      case 'puzzle_cancel': {
        if (meta.role !== 'controller' || !meta.roomCode || !meta.controllerId) return;
        const room = rooms.get(meta.roomCode);
        const entry = room?.controllers.get(meta.controllerId);
        if (!room || !entry) return;
        sendJSON(room.host, { type: msg.type, controllerId: meta.controllerId, slot: entry.slot, token: msg.token });
        break;
      }

      case 'puzzle_state': {
        if (meta.role !== 'host' || !meta.roomCode) return;
        const room = rooms.get(meta.roomCode);
        if (!room) return;
        for (const entry of room.controllers.values()) {
          if (!msg.slot || entry.slot === msg.slot) {
            sendJSON(entry.ws, { type: 'puzzle_state', slot: entry.slot, puzzle: msg.puzzle || null });
          }
        }
        break;
      }

      case 'state_snapshot': {
        if (meta.role !== 'host' || !meta.roomCode) return;
        const room = rooms.get(meta.roomCode);
        if (!room) return;
        const serialized = JSON.stringify({ type: 'state_snapshot', state: msg.state });
        for (const entry of room.controllers.values()) {
          if (entry.mode === 'mirror') {
            if (entry.ws.readyState === WebSocket.OPEN) entry.ws.send(serialized);
          } else {
            sendJSON(entry.ws, {
              type: 'hud_update',
              hud: {
                stage: msg.state.stage,
                stageName: msg.state.stageName,
                score: msg.state.score,
                phase: msg.state.phase,
                enemiesLeft: msg.state.enemiesLeft,
                boss: msg.state.boss
                  ? { name: msg.state.boss.name, hp: msg.state.boss.hp, maxHp: msg.state.boss.maxHp, shielded: Boolean(msg.state.boss.shielded) }
                  : null,
                players: (msg.state.players || []).map((p: any) => ({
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
        if (meta.role !== 'host' || !meta.roomCode) return;
        const room = rooms.get(meta.roomCode);
        if (!room) return;
        for (const entry of room.controllers.values()) {
          if (!msg.slot || entry.slot === msg.slot) {
            sendJSON(entry.ws, { type: 'haptic', pattern: msg.pattern });
          }
        }
        break;
      }

      case 'webrtc_request':
      case 'webrtc_answer':
      case 'webrtc_ice':
      case 'webrtc_stop': {
        if (!meta.roomCode) return;
        const room = rooms.get(meta.roomCode);
        if (!room) return;
        if (meta.role === 'controller') {
          sendJSON(room.host, { ...msg, controllerId: meta.controllerId });
        } else if (meta.role === 'host' && msg.controllerId) {
          const target = room.controllers.get(msg.controllerId);
          if (target) sendJSON(target.ws, msg);
        }
        break;
      }

      case 'webrtc_offer': {
        if (meta.role !== 'host' || !meta.roomCode || !msg.controllerId) return;
        const room = rooms.get(meta.roomCode);
        const target = room?.controllers.get(msg.controllerId);
        if (target) sendJSON(target.ws, msg);
        break;
      }

      case 'ping_req':
        sendJSON(ws, { type: 'ping_res', t: msg.t });
        break;
    }
  };

  ws.onclose = () => {
    if (!meta.roomCode) return;
    const room = rooms.get(meta.roomCode);
    if (!room) return;
    if (meta.role === 'host') {
      for (const entry of room.controllers.values()) sendJSON(entry.ws, { type: 'host_disconnected' });
      rooms.delete(meta.roomCode);
    } else if (meta.role === 'controller' && meta.controllerId) {
      const removed = room.controllers.get(meta.controllerId);
      room.controllers.delete(meta.controllerId);
      sendJSON(room.host, {
        type: 'controller_disconnected',
        controllerId: meta.controllerId,
        slot: removed?.slot,
        controllers: getControllersList(room),
      });
    }
  };

  return response;
}

const CORS_JSON = {
  'Content-Type': 'application/json; charset=utf-8',
  'Access-Control-Allow-Origin': '*',
  'Cache-Control': 'no-store',
};

Deno.serve(async (req: Request): Promise<Response> => {
  const url = new URL(req.url);
  const pathname = decodeURIComponent(url.pathname);

  if (pathname === '/ws' && req.headers.get('upgrade')?.toLowerCase() === 'websocket') {
    return handleWebSocket(req);
  }

  if (pathname === '/api/info') {
    return new Response(
      JSON.stringify({
        primaryHost: url.host,
        hostSource: 'deno-deploy',
        activeRooms: rooms.size,
      }),
      { headers: CORS_JSON }
    );
  }

  if (pathname.startsWith('/api/room/')) {
    const code = pathname.slice('/api/room/'.length).toUpperCase().trim();
    const room = rooms.get(code);
    return new Response(
      JSON.stringify(
        room ? { exists: true, code: room.code, playersConnected: room.controllers.size, maxPlayers: MAX_PLAYERS } : { exists: false, code }
      ),
      { headers: CORS_JSON }
    );
  }

  if (pathname === '/touchy-sdk/touchy-host-sdk.js') {
    try {
      const data = await Deno.readFile(new URL('./touchy-sdk/touchy-host-sdk.js', import.meta.url));
      return new Response(data, {
        headers: { 'Content-Type': 'text/javascript; charset=utf-8', 'Access-Control-Allow-Origin': '*' },
      });
    } catch {
      return new Response('Not Found', { status: 404 });
    }
  }

  let rel = pathname;
  if (rel === '/' || rel === '/controller' || rel === '/controller/' || rel === '/pad') {
    rel = '/controller/index.html';
  }
  if (rel.includes('..')) return new Response('Forbidden', { status: 403 });

  try {
    const data = await Deno.readFile(new URL(`./public${rel}`, import.meta.url));
    const ext = rel.slice(rel.lastIndexOf('.')).toLowerCase();
    return new Response(data, {
      headers: { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream', 'Cache-Control': 'no-cache' },
    });
  } catch {
    return new Response('Not Found', { status: 404 });
  }
});
