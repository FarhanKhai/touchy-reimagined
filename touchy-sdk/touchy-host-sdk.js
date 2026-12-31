// Drop-in Browser SDK for ANY Web Game to connect to the Touchy Reimagined Ecosystem.
// Works whether the game is hosted on GitHub Pages, itch.io, Netlify, or localhost!

export class TouchyHostSDK {
  constructor({
    relayUrl,
    gameId = 'custom-game',
    gameTitle = 'Touchy Web Game',
    schema = {
      layout: '8dir-ab',
      buttons: { a: 'ACT', b: 'JUMP' },
      modes: ['pad', 'stream', 'mirror'],
    },
    canvas = null,
    onRoomCreated = () => {},
    onControllersChange = () => {},
    onInput = () => {},
    onPuzzleAction = () => {},
    onStatusChange = () => {},
  } = {}) {
    this.relayUrl = relayUrl;
    this.gameId = gameId;
    this.gameTitle = gameTitle;
    this.schema = schema;
    this.canvas = canvas;

    this.onRoomCreated = onRoomCreated;
    this.onControllersChange = onControllersChange;
    this.onInput = onInput;
    this.onPuzzleAction = onPuzzleAction;
    this.onStatusChange = onStatusChange;

    this.ws = null;
    this.roomCode = null;
    this.controllers = new Map();
    this.rtcPeers = new Map();
    this.capturedStream = null;
    this._closed = false;
  }

  connect() {
    this._closed = false;
    const url =
      this.relayUrl ||
      `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.host}/ws`;
    this.ws = new WebSocket(url);

    this.ws.addEventListener('open', () => {
      this.onStatusChange(true);
      this.ws.send(
        JSON.stringify({
          type: 'host_create',
          preferredCode: this.roomCode || undefined,
          gameId: this.gameId,
          gameTitle: this.gameTitle,
          schema: this.schema,
        })
      );
    });

    this.ws.addEventListener('close', () => {
      this.onStatusChange(false);
      if (!this._closed) {
        setTimeout(() => this.connect(), 1800);
      }
    });

    this.ws.addEventListener('message', async (ev) => {
      let msg;
      try {
        msg = JSON.parse(ev.data);
      } catch {
        return;
      }
      await this._handleMessage(msg);
    });
  }

  disconnect() {
    this._closed = true;
    for (const id of this.rtcPeers.keys()) this._stopWebRTC(id);
    this.ws?.close();
    this.ws = null;
  }

  sendSnapshot(state) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN && this.controllers.size > 0 && this.ws.bufferedAmount < 32768) {
      this.ws.send(JSON.stringify({ type: 'state_snapshot', state }));
    }
  }

  sendHaptic(slot, pattern) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN && this.controllers.size > 0) {
      this.ws.send(JSON.stringify({ type: 'haptic', slot, pattern }));
    }
  }

  sendPuzzleState(slot, puzzle) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN && this.controllers.size > 0) {
      this.ws.send(JSON.stringify({ type: 'puzzle_state', slot, puzzle }));
    }
  }

  /**
   * Builds a universal pairing URL that works for BOTH:
   * - The installed Touchy Android APK (camera QR scanner parses relay + room + game)
   * - iPhone / mobile web fallback (opens Web PWA controller directly!)
   */
  buildPairingUrl(controllerBaseUrl, relayWsUrl) {
    const u = new URL(controllerBaseUrl);
    u.searchParams.set('room', this.roomCode || '');
    if (relayWsUrl) {
      try {
        const r = new URL(relayWsUrl);
        // Only include &relay= if the relay server is on a different host than the controller URL
        if (r.host !== u.host) {
          u.searchParams.set('relay', relayWsUrl);
        }
      } catch {
        u.searchParams.set('relay', relayWsUrl);
      }
    }
    return u.toString();
  }

  async _handleMessage(msg) {
    switch (msg.type) {
      case 'room_created':
        this.roomCode = msg.code;
        this.onRoomCreated(msg.code);
        break;

      case 'controller_connected':
      case 'controller_updated':
      case 'controller_disconnected': {
        this.controllers.clear();
        for (const c of msg.controllers || []) {
          this.controllers.set(c.controllerId, c);
        }
        if (msg.type === 'controller_disconnected') {
          this._stopWebRTC(msg.controllerId);
        }
        if (msg.type === 'controller_connected' && this.ws?.readyState === WebSocket.OPEN) {
          // Immediately push game schema so the standalone phone app adapts to this game!
          this.ws.send(
            JSON.stringify({
              type: 'game_schema',
              controllerId: msg.controllerId,
              gameId: this.gameId,
              gameTitle: this.gameTitle,
              schema: this.schema,
            })
          );
        }
        this.onControllersChange(Array.from(this.controllers.values()));
        break;
      }

      case 'input':
        this.onInput(msg.slot, msg.state);
        break;

      case 'puzzle_token':
        this.onPuzzleAction(msg.slot, 'token', msg.token);
        break;
      case 'puzzle_backspace':
        this.onPuzzleAction(msg.slot, 'backspace');
        break;
      case 'puzzle_cancel':
        this.onPuzzleAction(msg.slot, 'cancel');
        break;

      case 'webrtc_request':
        this._startWebRTC(msg.controllerId);
        break;
      case 'webrtc_stop':
        this._stopWebRTC(msg.controllerId);
        break;
      case 'webrtc_answer': {
        const pc = this.rtcPeers.get(msg.controllerId);
        if (pc && msg.sdp) {
          await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp)).catch(() => {});
        }
        break;
      }
      case 'webrtc_ice': {
        const pc = this.rtcPeers.get(msg.controllerId);
        if (pc && msg.candidate) {
          await pc.addIceCandidate(new RTCIceCandidate(msg.candidate)).catch(() => {});
        }
        break;
      }
      default:
        break;
    }
  }

  async _startWebRTC(controllerId) {
    this._stopWebRTC(controllerId);
    if (!this.canvas || typeof RTCPeerConnection === 'undefined' || typeof this.canvas.captureStream !== 'function') {
      return;
    }
    if (!this.capturedStream) {
      this.capturedStream = this.canvas.captureStream(60);
    }
    const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
    this.rtcPeers.set(controllerId, pc);
    for (const track of this.capturedStream.getTracks()) {
      pc.addTrack(track, this.capturedStream);
    }
    pc.onicecandidate = (ev) => {
      if (ev.candidate && this.ws?.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({ type: 'webrtc_ice', controllerId, candidate: ev.candidate }));
      }
    };
    pc.onconnectionstatechange = () => {
      if (['failed', 'closed', 'disconnected'].includes(pc.connectionState)) {
        this._stopWebRTC(controllerId);
      }
    };
    try {
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      if (this.ws?.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({ type: 'webrtc_offer', controllerId, sdp: offer }));
      }
    } catch {
      this._stopWebRTC(controllerId);
    }
  }

  _stopWebRTC(controllerId) {
    const pc = this.rtcPeers.get(controllerId);
    if (pc) {
      pc.close();
      this.rtcPeers.delete(controllerId);
    }
  }
}
