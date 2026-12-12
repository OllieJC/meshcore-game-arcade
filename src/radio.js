import { hex, bytes, u16, u32, le16, le32, signingBytes, verify } from './protocol.js';

const utf8 = new TextEncoder();
const string = (a) => new TextDecoder().decode(a).split('\0')[0];
const pack = (...parts) => Uint8Array.from(parts.flatMap((p) => (typeof p === 'number' ? [p] : [...p])));
export function streamEnvelope(a) {
  return pack(60, le16(a.length), a);
}
export function streamParser(onFrame) {
  let buffer = new Uint8Array();
  return (chunk) => {
    buffer = pack(buffer, chunk);
    while (buffer.length) {
      const start = buffer.indexOf(62);
      if (start === -1) {
        buffer = new Uint8Array();
        return;
      }
      buffer = buffer.subarray(start);
      if (buffer.length < 3) return;
      const size = u16(buffer, 1);
      if (!size || size > 176) throw Error('Invalid companion stream frame');
      if (buffer.length < size + 3) return;
      onFrame(buffer.slice(3, size + 3));
      buffer = buffer.subarray(size + 3);
    }
  };
}
const uart = (n) => '6e40000' + n + '-b5a3-f393-e0a9-e50e24dcca9e';

export async function openLink(kind, host, frame, lost) {
  if ((kind === 'ble' || kind === 'usb') && globalThis.isSecureContext === false)
    throw Error(
      'Open Mesh Arcade over trusted HTTPS or localhost to connect a device. Practice games work on this HTTP page.',
    );
  if (kind === 'ble') {
    if (!navigator.bluetooth)
      throw Error('Bluetooth is unavailable here. Open this app in desktop Chrome or Edge.');
    const device = await navigator.bluetooth.requestDevice({ filters: [{ services: [uart(1)] }] });
    const end = () => lost('Bluetooth disconnected');
    device.addEventListener('gattserverdisconnected', end);
    const close = () => {
      device.removeEventListener('gattserverdisconnected', end);
      device.gatt.disconnect();
    };
    try {
      const service = await (await device.gatt.connect()).getPrimaryService(uart(1));
      const rx = await service.getCharacteristic(uart(2)),
        tx = await service.getCharacteristic(uart(3));
      tx.addEventListener('characteristicvaluechanged', (e) => {
        const v = e.target.value;
        frame(new Uint8Array(v.buffer, v.byteOffset, v.byteLength).slice());
      });
      await tx.startNotifications();
      return {
        write: (a) => (rx.properties.write ? rx.writeValueWithResponse(a) : rx.writeValueWithoutResponse(a)),
        close,
      };
    } catch (e) {
      close();
      throw e;
    }
  }
  const parse = streamParser(frame);
  let reader,
    writer,
    port,
    token,
    closed = false;
  const auth = () => ({ Authorization: 'Bearer ' + token });
  const close = async () => {
    if (closed) return;
    closed = true;
    await reader?.cancel().catch(() => {});
    writer?.releaseLock();
    await port?.close().catch(() => {});
    if (token) await fetch('/api/tcp', { method: 'DELETE', headers: auth() }).catch(() => {});
  };
  try {
    if (kind === 'usb') {
      if (!navigator.serial)
        throw Error('USB serial is unavailable here. Open this app in desktop Chrome or Edge.');
      port = await navigator.serial.requestPort();
      await port.open({ baudRate: 115200 });
      reader = port.readable.getReader();
      writer = port.writable.getWriter();
    } else {
      const r = await fetch('/api/tcp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ host }),
      });
      if (!r.ok) throw Error(await r.text());
      token = (await r.json()).token;
      const stream = await fetch('/api/tcp/read', { headers: auth() });
      if (!stream.ok) throw Error(await stream.text());
      reader = stream.body.getReader();
    }
    (async () => {
      let reason = 'Companion disconnected';
      try {
        while (!closed) {
          const { value, done } = await reader.read();
          if (done) break;
          parse(value);
        }
      } catch (e) {
        reason = e.message;
      } finally {
        reader.releaseLock();
        if (!closed) lost(reason);
      }
    })();
    return {
      close,
      write: async (a) => {
        if (writer) return writer.write(streamEnvelope(a));
        const r = await fetch('/api/tcp/write', { method: 'POST', headers: auth(), body: streamEnvelope(a) });
        if (!r.ok) throw Error(await r.text());
      },
    };
  } catch (e) {
    await close();
    throw e;
  }
}

export function parseInbox(f) {
  if (f[0] === 0x1b) {
    if (f.length !== 9 + f[8]) return null;
    return { kind: 'data', slot: f[4], outer: u16(f, 6), data: f.slice(9) };
  }
  const dm = [7, 16].includes(f[0]);
  if (!dm && ![8, 17].includes(f[0])) return null;
  const off = f[0] >= 16 ? 4 : 1;
  const head = off + (dm ? 6 : 1);
  const type = f[head + 1];
  if (type !== 0 && !(dm && type === 2)) return null;
  const bodyAt = head + 6 + (type === 2 ? 4 : 0);
  if (f.length < bodyAt) return null;
  return {
    kind: dm ? 'dm' : 'channel',
    peer: dm ? hex(f.slice(off, off + 6)) : null,
    slot: dm ? null : f[off],
    at: u32(f, head + 2) * 1000,
    text: string(f.slice(bodyAt)),
    type,
  };
}

export class Radio {
  constructor(onLost, onInbox) {
    this.onLost = onLost;
    this.onInbox = onInbox;
    this.channels = [];
    this.contacts = [];
    this.tail = Promise.resolve();
  }
  async connect(kind, host) {
    this.kind = kind;
    this.link = await openLink(
      kind,
      host,
      (f) => this.frame(f),
      (reason) => this.close(reason),
    );
    try {
      const self = await this.request(pack(1, new Uint8Array(7), utf8.encode('Mesh Arcade')), [5]);
      if (self.length < 36 || !self.slice(4, 36).some(Boolean))
        throw Error('Companion returned an invalid identity');
      this.key = hex(self.slice(4, 36));
      this.name = string(self.slice(58)) || 'Companion';
      const info = await this.request([22, 3], [13]);
      await this.request([4], [4], (packet) => {
        if (packet[0] === 3) this.contact(packet);
        return packet[0] === 2 || packet[0] === 3;
      });
      for (let slot = 0; slot < (info[3] || 8); slot++) {
        let ch;
        try {
          ch = await this.request([31, slot], [18]);
        } catch (e) {
          if (e.code === 2 || e.code === 6) continue;
          throw e;
        }
        if (ch.length < 50 || ch[1] !== slot || !ch.slice(34, 50).some(Boolean)) continue;
        const hash = await crypto.subtle.digest('SHA-256', ch.slice(34, 50));
        this.channels.push({
          slot,
          name: string(ch.slice(2, 34)) || 'Channel ' + slot,
          key: hex(new Uint8Array(hash)),
        });
      }
    } catch (e) {
      await this.close();
      throw e;
    }
  }
  start(syncInbox = true) {
    this.syncInbox = syncInbox;
    this.ready = true;
    this.timer = setInterval(() => this.drain(), 12000);
    this.drain();
  }
  setInboxSync(enabled) {
    this.syncInbox = enabled;
    if (enabled) this.drain();
  }
  contact(f) {
    if (f.length < 132 || f[33] !== 1) return;
    const key = hex(f.slice(1, 33)),
      name = string(f.slice(100, 132)) || key.slice(0, 8);
    const old = this.contacts.find((c) => c.key === key);
    if (old) old.name = name;
    else this.contacts.push({ key, name });
  }
  frame(f) {
    if (f[0] === 0x83) {
      this.drain();
      return;
    }
    if (f[0] === 0x8a) {
      this.contact(f);
      return;
    }
    if (f[0] >= 128) return;
    const p = this.current;
    if (p && p.expected.includes(f[0])) {
      p.finish(null, f);
      return;
    }
    if (p && f[0] === 1) {
      const error = Error('Companion rejected command 0x' + p.op.toString(16) + ' (code ' + f[1] + ').');
      error.code = f[1];
      p.finish(error);
      return;
    }
    if (p?.more?.(f)) {
      p.reset();
      return;
    }
    // Firmware normally queues these for SYNC_NEXT_MESSAGE. Some bridges push directly.
    const msg = parseInbox(f);
    if (msg && this.ready) this.onInbox(msg);
  }
  request(cmd, expected, more) {
    return this.enqueue(() => this.exchange(cmd, expected, more));
  }
  enqueue(op) {
    const result = this.tail.then(op);
    this.tail = result.catch(() => {});
    return result;
  }
  exchange(cmd, expected, more) {
    return new Promise((resolve, reject) => {
      if (this.closed || !this.link) {
        reject(Error('Companion is disconnected'));
        return;
      }
      if (cmd[0] === 10 && this.syncInbox === false) {
        resolve(Uint8Array.of(10));
        return;
      }
      let timeout;
      const p = {
        op: cmd[0],
        expected,
        more,
        reset: () => {
          clearTimeout(timeout);
          timeout = setTimeout(
            () => this.close('Companion response timed out. Reconnect to continue.'),
            8000,
          );
        },
        finish: (err, data) => {
          if (this.current !== p) return;
          clearTimeout(timeout);
          this.current = null;
          err ? reject(err) : resolve(data);
        },
      };
      this.current = p;
      p.reset();
      this.link.write(Uint8Array.from(cmd)).catch((e) => this.close(e.message));
    });
  }
  async drain() {
    if (this.draining || !this.ready || !this.syncInbox || this.closed) return;
    this.draining = true;
    try {
      for (let i = 0; i < 32 && this.syncInbox && !this.closed; i++) {
        const f = await this.request([10], [7, 8, 10, 16, 17, 27]);
        if (f[0] === 10) break;
        const msg = parseInbox(f);
        if (msg) await this.onInbox(msg);
      }
    } catch (e) {
      if (!this.closed) await this.close(e.message);
    } finally {
      this.draining = false;
    }
  }
  signFrame(frame) {
    // The companion has one signing buffer. Reserve the command queue for all three exchanges.
    return this.enqueue(async () => {
      const payload = signingBytes(frame);
      const start = await this.exchange([33], [19]);
      if (start.length !== 6 || u32(start, 2) < payload.length)
        throw Error('Companion signing buffer is too small.');
      await this.exchange(pack(34, payload), [0]);
      const response = await this.exchange([35], [20]);
      if (response.length !== 65) throw Error('Companion returned an invalid signature length.');
      const signed = { ...frame, signature: hex(response.slice(1)) };
      if (!(await verify(signed, this.key)))
        throw Error('Could not verify the companion signature. Check Ed25519 support in this browser.');
      return signed;
    });
  }
  async sendText(route, text) {
    const body = utf8.encode(text);
    const max = route.kind === 'dm' ? 160 : 158 - utf8.encode(this.name).length;
    if (!body.length || body.length > max || text.includes('\0'))
      throw Error('Message limit is ' + max + ' UTF-8 bytes.');
    const stamp = le32(Math.floor(Date.now() / 1000));
    if (route.kind === 'dm')
      return this.request(pack(2, 0, 0, stamp, bytes(route.key.slice(0, 12)), body), [6]);
    return this.request(pack(3, 0, route.slot, stamp, body), [0]);
  }
  sendGame(route, outer, data) {
    if (route.kind === 'dm') {
      const payload = btoa(String.fromCharCode(...data));
      return this.sendText(route, '~MCGP0/' + outer.toString(16).padStart(4, '0') + '/' + payload);
    }
    return this.request(pack(62, route.slot, 255, le16(outer), data), [0]);
  }
  async close(reason) {
    if (this.closed) return;
    this.closed = true;
    this.ready = false;
    clearInterval(this.timer);
    this.current?.finish(Error(reason || 'Disconnected'));
    if (reason) this.onLost(reason);
    await this.link?.close();
  }
}
