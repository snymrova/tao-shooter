/* ==========================================================================
 *  studio/cdp.js — a minimal Chrome DevTools Protocol client.
 *
 *  The studio drives a real Chrome because the renderer IS the game's renderer:
 *  publishing frames that a player would not see is how a pipeline starts
 *  lying. Driving Chrome means speaking CDP, and CDP means WebSocket.
 *
 *  This is ~200 lines instead of a dependency because the repo installs
 *  nothing — `npm test` runs on plain node and the game ships as files. A
 *  hand-rolled client is the price of keeping that true, and the surface we
 *  need is small: connect, send a command, await its reply, subscribe to
 *  events. No extensions, no compression, no server role, no ping/pong beyond
 *  answering one.
 *
 *  Frames can be large (a batch of encoded video chunks is megabytes), so the
 *  reader handles 16-bit and 64-bit lengths and continuation frames.
 * ========================================================================== */
'use strict';
const net = require('net');
const http = require('http');
const crypto = require('crypto');

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

/** GET a JSON endpoint off the DevTools HTTP side (/json/version, /json/list). */
function httpJson(port, path) {
  return new Promise((res, rej) => {
    const req = http.get({ host: '127.0.0.1', port, path, timeout: 4000 }, (r) => {
      let b = '';
      r.setEncoding('utf8');
      r.on('data', (d) => { b += d; });
      r.on('end', () => { try { res(JSON.parse(b)); } catch (e) { rej(e); } });
    });
    req.on('timeout', () => { req.destroy(new Error('timeout')); });
    req.on('error', rej);
  });
}

class WS {
  constructor(sock) {
    this.sock = sock;
    this.buf = Buffer.alloc(0);
    this.frag = [];        // continuation frames of the message in flight
    this.fragOp = 0;
    this.onmessage = null;
    this.onclose = null;
    this.closed = false;
    sock.on('data', (d) => this._feed(d));
    sock.on('close', () => { this.closed = true; if (this.onclose) this.onclose(); });
    sock.on('error', () => { this.closed = true; if (this.onclose) this.onclose(); });
  }

  static connect(url) {
    return new Promise((res, rej) => {
      const u = new URL(url);
      const key = crypto.randomBytes(16).toString('base64');
      const sock = net.connect({ host: u.hostname, port: Number(u.port) || 80 }, () => {
        sock.write(
          `GET ${u.pathname}${u.search} HTTP/1.1\r\n` +
          `Host: ${u.host}\r\n` +
          'Upgrade: websocket\r\nConnection: Upgrade\r\n' +
          `Sec-WebSocket-Key: ${key}\r\nSec-WebSocket-Version: 13\r\n\r\n`);
      });
      sock.setNoDelay(true);
      let head = Buffer.alloc(0);
      const onHead = (d) => {
        head = Buffer.concat([head, d]);
        const i = head.indexOf('\r\n\r\n');
        if (i < 0) return;
        const text = head.slice(0, i).toString('latin1');
        if (!/^HTTP\/1\.1 101/.test(text)) { sock.destroy(); return rej(new Error('ws handshake: ' + text.split('\r\n')[0])); }
        const want = crypto.createHash('sha1').update(key + GUID).digest('base64');
        if (!new RegExp('sec-websocket-accept:\\s*' + want.replace(/[+/=]/g, '\\$&'), 'i').test(text)) {
          sock.destroy(); return rej(new Error('ws handshake: bad accept'));
        }
        sock.removeListener('data', onHead);
        const ws = new WS(sock);
        const rest = head.slice(i + 4);
        if (rest.length) ws._feed(rest);
        res(ws);
      };
      sock.on('data', onHead);
      sock.on('error', rej);
    });
  }

  send(str) {
    const payload = Buffer.from(str, 'utf8');
    const mask = crypto.randomBytes(4);
    const n = payload.length;
    let head;
    if (n < 126) { head = Buffer.alloc(6); head[1] = 0x80 | n; mask.copy(head, 2); }
    else if (n < 65536) { head = Buffer.alloc(8); head[1] = 0x80 | 126; head.writeUInt16BE(n, 2); mask.copy(head, 4); }
    else { head = Buffer.alloc(14); head[1] = 0x80 | 127; head.writeBigUInt64BE(BigInt(n), 2); mask.copy(head, 10); }
    head[0] = 0x81;                                   // FIN + text
    const body = Buffer.allocUnsafe(n);
    for (let i = 0; i < n; i++) body[i] = payload[i] ^ mask[i & 3];
    this.sock.write(Buffer.concat([head, body]));
  }

  close() { if (!this.closed) { try { this.sock.end(); } catch (e) {} this.closed = true; } }

  _feed(d) {
    this.buf = this.buf.length ? Buffer.concat([this.buf, d]) : d;
    for (;;) {
      const b = this.buf;
      if (b.length < 2) return;
      const fin = (b[0] & 0x80) !== 0, op = b[0] & 0x0f;
      const masked = (b[1] & 0x80) !== 0;
      let len = b[1] & 0x7f, off = 2;
      if (len === 126) { if (b.length < 4) return; len = b.readUInt16BE(2); off = 4; }
      else if (len === 127) { if (b.length < 10) return; len = Number(b.readBigUInt64BE(2)); off = 10; }
      const maskOff = off;
      if (masked) off += 4;                           // servers never mask, but be correct
      if (b.length < off + len) return;
      let payload = b.slice(off, off + len);
      if (masked) {
        const m = b.slice(maskOff, maskOff + 4);
        const u = Buffer.allocUnsafe(len);
        for (let i = 0; i < len; i++) u[i] = payload[i] ^ m[i & 3];
        payload = u;
      }
      this.buf = b.slice(off + len);
      if (op === 0x8) { this.close(); return; }        // close
      if (op === 0x9) { continue; }                    // ping: Chrome never sends one
      if (op === 0x0 || op === 0x1 || op === 0x2) {
        if (op !== 0x0) { this.frag = []; this.fragOp = op; }
        this.frag.push(payload);
        if (!fin) continue;
        const full = this.frag.length === 1 ? this.frag[0] : Buffer.concat(this.frag);
        this.frag = [];
        if (this.onmessage) this.onmessage(full.toString('utf8'));
      }
    }
  }
}

/**
 * A CDP session on one target. `send(method, params)` resolves with the result
 * or rejects with the protocol error — a silent failure inside a render is a
 * corrupt video that looks fine until someone watches it.
 */
class CDP {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    this.handlers = new Map();
    ws.onmessage = (text) => {
      let msg; try { msg = JSON.parse(text); } catch (e) { return; }
      if (msg.id != null && this.pending.has(msg.id)) {
        const { res, rej, method } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) rej(new Error(`${method}: ${msg.error.message}`));
        else res(msg.result);
        return;
      }
      const hs = this.handlers.get(msg.method);
      if (hs) for (const h of hs.slice()) h(msg.params || {});
    };
    ws.onclose = () => {
      for (const { rej, method } of this.pending.values()) rej(new Error(method + ': socket closed'));
      this.pending.clear();
    };
  }

  static async attach(port, match) {
    const deadline = Date.now() + 20000;
    for (;;) {
      try {
        const list = await httpJson(port, '/json/list');
        const t = list.find((x) => x.type === 'page' && (!match || (x.url || '').includes(match)));
        if (t && t.webSocketDebuggerUrl) return new CDP(await WS.connect(t.webSocketDebuggerUrl));
      } catch (e) { /* not up yet */ }
      if (Date.now() > deadline) throw new Error('CDP: no page target on port ' + port);
      await new Promise((r) => setTimeout(r, 150));
    }
  }

  send(method, params) {
    return new Promise((res, rej) => {
      const id = ++this.id;
      this.pending.set(id, { res, rej, method });
      this.ws.send(JSON.stringify({ id, method, params: params || {} }));
    });
  }

  on(method, fn) {
    if (!this.handlers.has(method)) this.handlers.set(method, []);
    this.handlers.get(method).push(fn);
    return () => {
      const hs = this.handlers.get(method) || [];
      const i = hs.indexOf(fn); if (i >= 0) hs.splice(i, 1);
    };
  }

  /** Evaluate in the page and return the value, throwing page exceptions here. */
  async eval(expression, opts) {
    const r = await this.send('Runtime.evaluate', Object.assign({
      expression, returnByValue: true, awaitPromise: true,
    }, opts || {}));
    if (r.exceptionDetails) {
      const d = r.exceptionDetails;
      throw new Error('page: ' + (d.exception && (d.exception.description || d.exception.value) || d.text));
    }
    return r.result && r.result.value;
  }

  close() { this.ws.close(); }
}

module.exports = { CDP, WS, httpJson };
