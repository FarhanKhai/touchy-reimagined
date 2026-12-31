// Touchy Reimagined — Forever-Free Cloudflare Workers + Durable Objects Relay
// Hosts BOTH:
//   1. /ws WebSocket Room Relay (1–4P, game_schema, JS Keypad, WebRTC signaling)
//   2. /controller/ iPhone Web PWA fallback (via Cloudflare Workers Static Assets)

const MAX_PLAYERS = 4;
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const CORS_JSON = {
  'Content-Type': 'application/json; charset=utf-8',
  'Access-Control-Allow-Origin': '*',
  'Cache-Control': 'no-store',
};

export class TouchyRelayHub {
  constructor(state, env) {
    this.state = state;
    this.env = env;
    this.rooms = new Map();
    this.nextControllerSeq = 1;
  }

  _sendJSON(ws, obj) {
    try {
      ws.send(JSON.stringify(obj));
    } catch {
      // Ignore closed socket
    }
  }

  _generateCode() {
    for (let attempt = 0; attempt < 50; attempt++) {
      let code = '';
      for (let i = 0; i < 4; i++) {
        code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
      }
      if (!this.rooms.has(code)) return code;
    }
    return String(Date.now()).slice(-4);
  }

  _getControllersList(room) {
    return Array.from(room.controllers.entries()).map(([id, c]) => ({
      controllerId: id,
      slot: c.slot,
      name: c.name,
      mode: c.mode,
    }));
  }

  _findOpenSlot(room, preferred) {
    const used = new Set(Array.from(room.controllers.values()).map((c) => c.slot));
    const pref = Number(preferred);
    if (pref >= 1 && pref <= MAX_PLAYERS && !used.has(pref)) return pref;
    for (let s = 1; s <= MAX_PLAYERS; s++) {
      if (!used.has(s)) return s;
    }
    return null;
  }

  async fetch(request) {
    const url = new URL(request.url);
    const pathname = decodeURIComponent(url.pathname);

    if (pathname === '/api/info') {
      return new Response(
        JSON.stringify({
          primaryHost: url.host,
          hostSource: 'cloudflare-workers',
          activeRooms: this.rooms.size,
        }),
        { headers: CORS_JSON }
      );
    }

    if (pathname.startsWith('/api/room/')) {
      const code = pathname.slice('/api/room/'.length).toUpperCase().trim();
      const room = this.rooms.get(code);
      return new Response(
        JSON.stringify(
          room
            ? { exists: true, code: room.code, playersConnected: room.controllers.size, maxPlayers: MAX_PLAYERS }
            : { exists: false, code }
        ),
        { headers: CORS_JSON }
      );
    }

    if (pathname === '/ws' && request.headers.get('Upgrade')?.toLowerCase() === 'websocket') {
      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);
      server.accept();
      this._attachSocket(server);
      return new Response(null, { status: 101, webSocket: client });
    }

    return new Response('Not Found', { status: 404 });
  }

  _attachSocket(ws) {
    const meta = { role: null, roomCode: null, controllerId: null };

    ws.addEventListener('message', (ev) => {
      if (typeof ev.data !== 'string') return;
      let msg;
      try {
        msg = JSON.parse(ev.data);
      } catch {
        return;
      }
      if (!msg || typeof msg.type !== 'string') return;

      switch (msg.type) {
        case 'host_create': {
          if (meta.role === 'host' && meta.roomCode) this.rooms.delete(meta.roomCode);
          const requested =
            typeof msg.preferredCode === 'string' && /^[A-Z0-9]{4}$/.test(msg.preferredCode.toUpperCase())
              ? msg.preferredCode.toUpperCase()
              : null;
          const code = requested && !this.rooms.has(requested) ? requested : this._generateCode();
          this.rooms.set(code, {
            code,
            host: ws,
            gameId: msg.gameId || 'lab-meltdown',
            gameTitle: msg.gameTitle || 'LAB MELTDOWN',
            schema: msg.schema || null,
            controllers: new Map(),
          });
          meta.role = 'host';
          meta.roomCode = code;
          this._sendJSON(ws, { type: 'room_created', code });
          break;
        }

        case 'game_schema': {
          if (meta.role !== 'host' || !meta.roomCode) return;
          const room = this.rooms.get(meta.roomCode);
          if (!room) return;
          room.gameId = msg.gameId || room.gameId;
          room.gameTitle = msg.gameTitle || room.gameTitle;
          room.schema = msg.schema || room.schema;
          const payload = { type: 'game_schema', gameId: room.gameId, gameTitle: room.gameTitle, schema: room.schema };
          if (msg.controllerId) {
            const target = room.controllers.get(msg.controllerId);
            if (target) this._sendJSON(target.ws, payload);
          } else {
            for (const entry of room.controllers.values()) this._sendJSON(entry.ws, payload);
          }
          break;
        }

        case 'controller_join': {
          const code = String(msg.code || '').toUpperCase().trim();
          const room = this.rooms.get(code);
          if (!room) {
            this._sendJSON(ws, { type: 'join_error', reason: 'Room not found. Check the 4-letter code on your game screen.' });
            return;
          }
          const slot = this._findOpenSlot(room, msg.preferredSlot);
          if (!slot) {
            this._sendJSON(ws, { type: 'join_error', reason: `Room is full (${MAX_PLAYERS}/${MAX_PLAYERS} controllers paired).` });
            return;
          }
          const controllerId = `pad-${this.nextControllerSeq++}`;
          const name = String(msg.name || `Touchy Pad ${slot}`).slice(0, 24);
          const mode = msg.mode || 'mirror';
          room.controllers.set(controllerId, { ws, slot, name, mode });
          meta.role = 'controller';
          meta.roomCode = code;
          meta.controllerId = controllerId;

          const list = this._getControllersList(room);
          this._sendJSON(ws, {
            type: 'joined',
            code,
            controllerId,
            slot,
            gameId: room.gameId,
            gameTitle: room.gameTitle,
            schema: room.schema,
            controllers: list,
          });
          this._sendJSON(room.host, {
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
          if (meta.role !== 'controller' || !meta.roomCode) return;
          const room = this.rooms.get(meta.roomCode);
          const entry = room?.controllers.get(meta.controllerId);
          if (!room || !entry) return;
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
            this._sendJSON(ws, { type: 'slot_rejected', slot: entry.slot, reason: 'All other player slots are claimed.' });
            return;
          }
          entry.slot = targetSlot;
          this._sendJSON(ws, { type: 'slot_assigned', slot: targetSlot });
          this._sendJSON(room.host, {
            type: 'controller_updated',
            controllerId: meta.controllerId,
            slot: targetSlot,
            mode: entry.mode,
            controllers: this._getControllersList(room),
          });
          break;
        }

        case 'controller_mode': {
          if (meta.role !== 'controller' || !meta.roomCode) return;
          const room = this.rooms.get(meta.roomCode);
          const entry = room?.controllers.get(meta.controllerId);
          if (!room || !entry) return;
          entry.mode = msg.mode || 'mirror';
          this._sendJSON(room.host, {
            type: 'controller_updated',
            controllerId: meta.controllerId,
            slot: entry.slot,
            mode: entry.mode,
            controllers: this._getControllersList(room),
          });
          break;
        }

        case 'input': {
          if (meta.role !== 'controller' || !meta.roomCode) return;
          const room = this.rooms.get(meta.roomCode);
          const entry = room?.controllers.get(meta.controllerId);
          if (!room || !entry) return;
          this._sendJSON(room.host, { type: 'input', controllerId: meta.controllerId, slot: entry.slot, state: msg.state, seq: msg.seq });
          break;
        }

        case 'puzzle_token':
        case 'puzzle_backspace':
        case 'puzzle_cancel': {
          if (meta.role !== 'controller' || !meta.roomCode) return;
          const room = this.rooms.get(meta.roomCode);
          const entry = room?.controllers.get(meta.controllerId);
          if (!room || !entry) return;
          this._sendJSON(room.host, { type: msg.type, controllerId: meta.controllerId, slot: entry.slot, token: msg.token });
          break;
        }

        case 'puzzle_state': {
          if (meta.role !== 'host' || !meta.roomCode) return;
          const room = this.rooms.get(meta.roomCode);
          if (!room) return;
          for (const entry of room.controllers.values()) {
            if (!msg.slot || entry.slot === msg.slot) {
              this._sendJSON(entry.ws, { type: 'puzzle_state', slot: entry.slot, puzzle: msg.puzzle || null });
            }
          }
          break;
        }

        case 'state_snapshot': {
          if (meta.role !== 'host' || !meta.roomCode) return;
          const room = this.rooms.get(meta.roomCode);
          if (!room) return;
          const serialized = JSON.stringify({ type: 'state_snapshot', state: msg.state });
          for (const entry of room.controllers.values()) {
            if (entry.mode === 'mirror') {
              try {
                entry.ws.send(serialized);
              } catch {
                // Ignore
              }
            } else {
              this._sendJSON(entry.ws, {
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
                  players: (msg.state.players || []).map((p) => ({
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
          const room = this.rooms.get(meta.roomCode);
          if (!room) return;
          for (const entry of room.controllers.values()) {
            if (!msg.slot || entry.slot === msg.slot) {
              this._sendJSON(entry.ws, { type: 'haptic', pattern: msg.pattern });
            }
          }
          break;
        }

        case 'webrtc_request':
        case 'webrtc_answer':
        case 'webrtc_ice':
        case 'webrtc_stop': {
          if (!meta.roomCode) return;
          const room = this.rooms.get(meta.roomCode);
          if (!room) return;
          if (meta.role === 'controller') {
            this._sendJSON(room.host, { ...msg, controllerId: meta.controllerId });
          } else if (meta.role === 'host' && msg.controllerId) {
            const target = room.controllers.get(msg.controllerId);
            if (target) this._sendJSON(target.ws, msg);
          }
          break;
        }

        case 'webrtc_offer': {
          if (meta.role !== 'host' || !meta.roomCode || !msg.controllerId) return;
          const room = this.rooms.get(meta.roomCode);
          const target = room?.controllers.get(msg.controllerId);
          if (target) this._sendJSON(target.ws, msg);
          break;
        }

        case 'ping_req':
          this._sendJSON(ws, { type: 'ping_res', t: msg.t });
          break;
      }
    });

    const cleanup = () => {
      if (!meta.roomCode) return;
      const room = this.rooms.get(meta.roomCode);
      if (!room) return;
      if (meta.role === 'host') {
        for (const entry of room.controllers.values()) this._sendJSON(entry.ws, { type: 'host_disconnected' });
        this.rooms.delete(meta.roomCode);
      } else if (meta.role === 'controller' && meta.controllerId) {
        const removed = room.controllers.get(meta.controllerId);
        room.controllers.delete(meta.controllerId);
        this._sendJSON(room.host, {
          type: 'controller_disconnected',
          controllerId: meta.controllerId,
          slot: removed?.slot,
          controllers: this._getControllersList(room),
        });
      }
    };

    ws.addEventListener('close', cleanup);
    ws.addEventListener('error', cleanup);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const pathname = decodeURIComponent(url.pathname);

    if (pathname === '/ws' || pathname === '/api/info' || pathname.startsWith('/api/room/')) {
      const id = env.TOUCHY_HUB.idFromName('global-hub');
      return env.TOUCHY_HUB.get(id).fetch(request);
    }

    if (pathname === '/' || pathname === '/controller' || pathname === '/controller/' || pathname === '/pad') {
      const ctrlUrl = new URL('/controller/index.html', url.origin);
      return env.ASSETS.fetch(new Request(ctrlUrl, request));
    }

    return env.ASSETS.fetch(request);
  },
};
