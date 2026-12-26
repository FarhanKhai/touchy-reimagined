import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';

const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const MAX_MESSAGE_BYTES = 1024 * 1024; // 1 MB safety cap

/**
 * Minimal, standards-compliant RFC-6455 WebSocket connection wrapper
 * built directly on Node's raw TCP socket (zero external dependencies).
 */
export class WSClient extends EventEmitter {
  constructor(socket, req) {
    super();
    this.socket = socket;
    this.req = req;
    this.readyState = 1; // OPEN
    this.buffer = Buffer.alloc(0);
    this.fragments = [];
    this.fragmentOpcode = null;
    this.isAlive = true;

    socket.setNoDelay(true);

    socket.on('data', (chunk) => this._onData(chunk));
    socket.on('close', () => this._cleanup(1006, ''));
    socket.on('error', (err) => {
      this.emit('error', err);
      this._cleanup(1006, err.message);
    });
  }

  send(data) {
    if (this.readyState !== 1) return false;
    const payload = typeof data === 'string' ? Buffer.from(data, 'utf8') : Buffer.from(data);
    const opcode = typeof data === 'string' ? 0x1 : 0x2;
    return this._writeFrame(opcode, payload);
  }

  sendJSON(obj) {
    return this.send(JSON.stringify(obj));
  }

  ping(payload = Buffer.alloc(0)) {
    if (this.readyState !== 1) return false;
    return this._writeFrame(0x9, Buffer.isBuffer(payload) ? payload : Buffer.from(payload));
  }

  close(code = 1000, reason = '') {
    if (this.readyState !== 1) return;
    this.readyState = 2; // CLOSING
    const reasonBuf = Buffer.from(reason, 'utf8').subarray(0, 123);
    const payload = Buffer.alloc(2 + reasonBuf.length);
    payload.writeUInt16BE(code, 0);
    reasonBuf.copy(payload, 2);
    this._writeFrame(0x8, payload);
    this.socket.end();
    this._cleanup(code, reason);
  }

  _writeFrame(opcode, payload) {
    if (this.socket.destroyed) return false;
    const len = payload.length;
    let header;
    if (len < 126) {
      header = Buffer.alloc(2);
      header[0] = 0x80 | (opcode & 0x0f);
      header[1] = len;
    } else if (len < 65536) {
      header = Buffer.alloc(4);
      header[0] = 0x80 | (opcode & 0x0f);
      header[1] = 126;
      header.writeUInt16BE(len, 2);
    } else {
      header = Buffer.alloc(10);
      header[0] = 0x80 | (opcode & 0x0f);
      header[1] = 127;
      header.writeBigUInt64BE(BigInt(len), 2);
    }
    try {
      this.socket.write(Buffer.concat([header, payload]));
      return true;
    } catch {
      return false;
    }
  }

  _onData(chunk) {
    this.buffer = this.buffer.length ? Buffer.concat([this.buffer, chunk]) : chunk;

    while (this.buffer.length >= 2) {
      const b0 = this.buffer[0];
      const b1 = this.buffer[1];
      const fin = (b0 & 0x80) !== 0;
      const opcode = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let payloadLen = b1 & 0x7f;
      let offset = 2;

      if (payloadLen === 126) {
        if (this.buffer.length < offset + 2) return;
        payloadLen = this.buffer.readUInt16BE(offset);
        offset += 2;
      } else if (payloadLen === 127) {
        if (this.buffer.length < offset + 8) return;
        const bigLen = this.buffer.readBigUInt64BE(offset);
        if (bigLen > BigInt(MAX_MESSAGE_BYTES)) {
          this.close(1009, 'Message too large');
          return;
        }
        payloadLen = Number(bigLen);
        offset += 8;
      }

      if (payloadLen > MAX_MESSAGE_BYTES) {
        this.close(1009, 'Message too large');
        return;
      }

      const maskLen = masked ? 4 : 0;
      if (this.buffer.length < offset + maskLen + payloadLen) return;

      let maskKey = null;
      if (masked) {
        maskKey = this.buffer.subarray(offset, offset + 4);
        offset += 4;
      }

      const payload = Buffer.allocUnsafe(payloadLen);
      this.buffer.copy(payload, 0, offset, offset + payloadLen);
      this.buffer = this.buffer.subarray(offset + payloadLen);

      if (masked && maskKey) {
        for (let i = 0; i < payloadLen; i++) {
          payload[i] ^= maskKey[i & 3];
        }
      }

      this._handleFrame(fin, opcode, payload);
      if (this.readyState === 3) return;
    }
  }

  _handleFrame(fin, opcode, payload) {
    // Control frames
    if (opcode === 0x8) {
      let code = 1005;
      let reason = '';
      if (payload.length >= 2) {
        code = payload.readUInt16BE(0);
        reason = payload.subarray(2).toString('utf8');
      }
      if (this.readyState === 1) {
        this.readyState = 2;
        this._writeFrame(0x8, payload.subarray(0, 2));
        this.socket.end();
      }
      this._cleanup(code, reason);
      return;
    }

    if (opcode === 0x9) {
      // Ping -> reply with Pong
      this._writeFrame(0xa, payload);
      return;
    }

    if (opcode === 0xa) {
      // Pong
      this.isAlive = true;
      this.emit('pong', payload);
      return;
    }

    // Data frames (text=1, binary=2, continuation=0)
    if (opcode === 0x1 || opcode === 0x2) {
      if (fin) {
        this.emit('message', opcode === 0x1 ? payload.toString('utf8') : payload, opcode === 0x2);
      } else {
        this.fragmentOpcode = opcode;
        this.fragments = [payload];
      }
    } else if (opcode === 0x0 && this.fragmentOpcode !== null) {
      this.fragments.push(payload);
      const totalLen = this.fragments.reduce((sum, b) => sum + b.length, 0);
      if (totalLen > MAX_MESSAGE_BYTES) {
        this.close(1009, 'Fragmented message too large');
        return;
      }
      if (fin) {
        const full = Buffer.concat(this.fragments);
        const origOpcode = this.fragmentOpcode;
        this.fragments = [];
        this.fragmentOpcode = null;
        this.emit('message', origOpcode === 0x1 ? full.toString('utf8') : full, origOpcode === 0x2);
      }
    }
  }

  _cleanup(code, reason) {
    if (this.readyState === 3) return;
    this.readyState = 3; // CLOSED
    this.emit('close', code, reason);
  }
}

/**
 * Attaches RFC-6455 WebSocket upgrade handling to an existing Node http.Server.
 */
export class WSServer extends EventEmitter {
  constructor({ server, path = '/ws' }) {
    super();
    this.path = path;
    this.clients = new Set();

    server.on('upgrade', (req, socket, head) => {
      const url = new URL(req.url || '/', 'http://localhost');
      if (url.pathname !== this.path) {
        socket.write('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');
        socket.destroy();
        return;
      }

      const key = req.headers['sec-websocket-key'];
      const upgrade = (req.headers.upgrade || '').toLowerCase();
      if (!key || upgrade !== 'websocket') {
        socket.write('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
        socket.destroy();
        return;
      }

      const accept = crypto
        .createHash('sha1')
        .update(key + WS_GUID)
        .digest('base64');

      const headers = [
        'HTTP/1.1 101 Switching Protocols',
        'Upgrade: websocket',
        'Connection: Upgrade',
        `Sec-WebSocket-Accept: ${accept}`,
        '\r\n',
      ];
      socket.write(headers.join('\r\n'));

      const client = new WSClient(socket, req);
      this.clients.add(client);
      client.on('close', () => this.clients.delete(client));

      if (head && head.length > 0) {
        client._onData(head);
      }

      this.emit('connection', client, req);
    });

    // Heartbeat to reap dead mobile connections cleanly
    this._heartbeat = setInterval(() => {
      for (const client of this.clients) {
        if (!client.isAlive) {
          client.socket.destroy();
          continue;
        }
        client.isAlive = false;
        client.ping();
      }
    }, 25000);
    this._heartbeat.unref();
  }

  close() {
    clearInterval(this._heartbeat);
    for (const client of this.clients) {
      client.close(1001, 'Server shutting down');
    }
    this.clients.clear();
  }
}
