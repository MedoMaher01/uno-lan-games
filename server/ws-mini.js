'use strict';
/**
 * ws-mini.js — a minimal WebSocket (RFC 6455) server written from scratch on
 * Node's built-in http/net/crypto modules only. Zero npm dependencies.
 *
 * It implements exactly the slice of the `ws` package API that server.js uses:
 *   const { WebSocketServer } = require('./ws-mini.js');
 *   const wss = new WebSocketServer({ server });   // attaches to http.Server
 *   wss.on('connection', ws => { ... });
 *   ws.on('message', dataBuffer => { ... });
 *   ws.on('close', () => { ... });
 *   ws.send(stringOrBuffer);
 *   ws.readyState  (1 === OPEN)
 *
 * Protocol coverage (from RFC 6455):
 *  - HTTP Upgrade handshake with Sec-WebSocket-Accept (SHA-1 + the RFC GUID)
 *  - client frames are required to be masked, and are unmasked here
 *  - text / binary frames, 7-bit, 16-bit and 64-bit payload lengths
 *  - fragmented messages (continuation frames) are reassembled
 *  - ping frames are answered with pong; close frames complete the
 *    close handshake; the TCP connection is then ended
 *  - server frames are sent unmasked, with FIN set, unfragmented
 */

const crypto = require('crypto');
const { EventEmitter } = require('events');

const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const MAX_MESSAGE_BYTES = 16 * 1024 * 1024; // game state JSON is tens of KB at most

const CONNECTING = 0;
const OPEN = 1;
const CLOSING = 2;
const CLOSED = 3;

function computeAcceptKey(key) {
  return crypto.createHash('sha1').update(key + WS_GUID).digest('base64');
}

/** Build one complete (FIN set, unmasked) server frame. */
function encodeFrame(opcode, payload) {
  const len = payload.length;
  let header;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[1] = len;
  } else if (len <= 0xffff) {
    header = Buffer.alloc(4);
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  header[0] = 0x80 | opcode;
  return Buffer.concat([header, payload]);
}

class MiniWebSocket extends EventEmitter {
  constructor(socket) {
    super();
    this._socket = socket;
    this.readyState = OPEN; // handshake already completed by the server below
    this.CONNECTING = CONNECTING;
    this.OPEN = OPEN;
    this.CLOSING = CLOSING;
    this.CLOSED = CLOSED;
    this._recvBuf = Buffer.alloc(0);
    this._fragments = null; // array of Buffers while a fragmented message is open
    this._fragmentOpcode = -1;
    this._fragmentBytes = 0;
    this._closeFrameSent = false;
    this._closeEmitted = false;

    socket.on('data', chunk => this._onData(chunk));
    socket.on('error', () => this._finishClose());
    socket.on('close', () => this._finishClose());
  }

  /** Send a text frame (string) or binary frame (Buffer). No-op unless OPEN. */
  send(data) {
    if (this.readyState !== OPEN) return;
    const isBuffer = Buffer.isBuffer(data);
    const payload = isBuffer ? data : Buffer.from(String(data), 'utf8');
    this._writeFrame(isBuffer ? 0x2 : 0x1, payload);
  }

  /** Start the closing handshake (server.js never calls this; kept for parity). */
  close(code = 1000, reason = '') {
    if (this.readyState !== OPEN) return;
    this.readyState = CLOSING;
    const reasonBuf = Buffer.from(String(reason), 'utf8');
    const payload = Buffer.alloc(2 + reasonBuf.length);
    payload.writeUInt16BE(code, 0);
    reasonBuf.copy(payload, 2);
    this._closeFrameSent = true;
    this._writeFrame(0x8, payload);
    this._socket.end();
    this._armDestroyTimer();
  }

  _writeFrame(opcode, payload) {
    if (this._socket.destroyed) return;
    try {
      this._socket.write(encodeFrame(opcode, payload));
    } catch {
      this._finishClose();
    }
  }

  _armDestroyTimer() {
    const t = setTimeout(() => { try { this._socket.destroy(); } catch { /* already gone */ } }, 1000);
    if (t.unref) t.unref();
  }

  _onData(chunk) {
    this._recvBuf = this._recvBuf.length ? Buffer.concat([this._recvBuf, chunk]) : chunk;
    for (;;) {
      if (this.readyState === CLOSED) return;
      const frame = this._tryParseFrame();
      if (!frame) return; // need more bytes
      if (frame.protocolError) { this._failConnection(frame.protocolError); return; }
      this._handleFrame(frame);
    }
  }

  /**
   * Parse one frame out of the receive buffer.
   * Returns null when more bytes are needed, { protocolError: code } on a
   * framing violation, or { fin, opcode, payload }.
   */
  _tryParseFrame() {
    const buf = this._recvBuf;
    if (buf.length < 2) return null;
    const b0 = buf[0];
    const b1 = buf[1];
    const fin = (b0 & 0x80) !== 0;
    const opcode = b0 & 0x0f;
    const masked = (b1 & 0x80) !== 0;
    let length = b1 & 0x7f;
    let offset = 2;

    if (length === 126) {
      if (buf.length < offset + 2) return null;
      length = buf.readUInt16BE(offset);
      offset += 2;
    } else if (length === 127) {
      if (buf.length < offset + 8) return null;
      const big = buf.readBigUInt64BE(offset);
      offset += 8;
      if (big > BigInt(MAX_MESSAGE_BYTES)) return { protocolError: 1009 };
      length = Number(big);
    }
    if (length > MAX_MESSAGE_BYTES) return { protocolError: 1009 };
    // RFC 6455 §5.1: a server MUST close on an unmasked client frame.
    if (!masked) return { protocolError: 1002 };

    if (buf.length < offset + 4) return null;
    const maskKey = buf.subarray(offset, offset + 4);
    offset += 4;
    if (buf.length < offset + length) return null;

    const raw = buf.subarray(offset, offset + length);
    const payload = Buffer.allocUnsafe(length);
    for (let i = 0; i < length; i++) payload[i] = raw[i] ^ maskKey[i & 3];
    this._recvBuf = buf.subarray(offset + length);
    return { fin, opcode, payload };
  }

  _handleFrame({ fin, opcode, payload }) {
    switch (opcode) {
      case 0x9: // ping -> pong with the identical payload
        if (this.readyState === OPEN) this._writeFrame(0xa, payload);
        return;
      case 0xa: // pong: nothing to do
        return;
      case 0x8: { // close: complete the handshake, then end the connection
        if (this.readyState === OPEN) {
          this.readyState = CLOSING;
          if (!this._closeFrameSent) {
            this._closeFrameSent = true;
            this._writeFrame(0x8, payload); // echo code/reason back
          }
        }
        this._socket.end();
        this._armDestroyTimer();
        return;
      }
      case 0x1: // text
      case 0x2: // binary
        if (this._fragments) { this._failConnection(1002); return; } // new message mid-fragment
        if (fin) {
          this.emit('message', payload);
        } else {
          this._fragments = [payload];
          this._fragmentOpcode = opcode;
          this._fragmentBytes = payload.length;
        }
        return;
      case 0x0: { // continuation
        if (!this._fragments) { this._failConnection(1002); return; }
        this._fragments.push(payload);
        this._fragmentBytes += payload.length;
        if (this._fragmentBytes > MAX_MESSAGE_BYTES) { this._failConnection(1009); return; }
        if (fin) {
          const full = Buffer.concat(this._fragments, this._fragmentBytes);
          this._fragments = null;
          this._fragmentOpcode = -1;
          this._fragmentBytes = 0;
          this.emit('message', full);
        }
        return;
      }
      default:
        this._failConnection(1002);
    }
  }

  _failConnection(code) {
    if (this.readyState === OPEN) {
      this.readyState = CLOSING;
      if (!this._closeFrameSent) {
        this._closeFrameSent = true;
        const payload = Buffer.alloc(2);
        payload.writeUInt16BE(code, 0);
        this._writeFrame(0x8, payload);
      }
    }
    this._socket.end();
    this._armDestroyTimer();
  }

  _finishClose() {
    if (this._closeEmitted) return;
    this._closeEmitted = true;
    this.readyState = CLOSED;
    if (!this._socket.destroyed) { try { this._socket.destroy(); } catch { /* ignore */ } }
    this.emit('close');
  }
}

MiniWebSocket.CONNECTING = CONNECTING;
MiniWebSocket.OPEN = OPEN;
MiniWebSocket.CLOSING = CLOSING;
MiniWebSocket.CLOSED = CLOSED;

class WebSocketServer extends EventEmitter {
  constructor({ server } = {}) {
    super();
    if (server) server.on('upgrade', (req, socket, head) => this._handleUpgrade(req, socket, head));
  }

  _handleUpgrade(req, socket, head) {
    const upgrade = String(req.headers.upgrade || '').toLowerCase();
    const key = req.headers['sec-websocket-key'];
    if (upgrade !== 'websocket' || !key) {
      socket.destroy();
      return;
    }
    socket.setNoDelay(true);
    socket.write(
      'HTTP/1.1 101 Switching Protocols\r\n' +
      'Upgrade: websocket\r\n' +
      'Connection: Upgrade\r\n' +
      'Sec-WebSocket-Accept: ' + computeAcceptKey(key) + '\r\n' +
      '\r\n'
    );
    const ws = new MiniWebSocket(socket);
    this.emit('connection', ws, req);
    // Any bytes the HTTP parser already read past the headers belong to the
    // frame stream.
    if (head && head.length) ws._onData(head);
  }
}

module.exports = { WebSocketServer, MiniWebSocket };
