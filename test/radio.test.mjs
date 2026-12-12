import assert from 'node:assert/strict';
import test from 'node:test';
import { Radio } from '../src/radio.js';
import { bytes, hex } from '../src/protocol.js';

const encoder = new TextEncoder();
if (!globalThis.navigator) Object.defineProperty(globalThis, 'navigator', { value: {}, configurable: true });
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const pref = 'a1b2c3d4e5f6';
function emulate(onFrame, commands) {
  return async (f) => {
    commands.push(f);
    const emit = (a) => onFrame(Uint8Array.from(a));
    switch (f[0]) {
      case 1: {
        const self = new Uint8Array(65);
        self[0] = 5;
        self.set(bytes('01020304'), 4);
        self.set(encoder.encode('Station'), 58);
        emit(self);
        break;
      }
      case 22:
        emit([13, 10, 64, 1]);
        break;
      case 4: {
        emit([2, 1, 0, 0, 0]);
        const c = new Uint8Array(148);
        c[0] = 3;
        c[33] = 1;
        c.set(bytes(pref), 1);
        c.set(encoder.encode('Partner'), 100);
        emit(c);
        emit([4, 0, 0, 0, 0]);
        break;
      }
      case 31: {
        const c = new Uint8Array(50);
        c[0] = 18;
        c.set(encoder.encode('Games'), 2);
        c.fill(65, 34);
        emit(c);
        break;
      }
      case 10:
        emit([10]);
        break;
      case 2:
        emit([6, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
        break;
      case 3:
      case 62:
        emit([0]);
        break;
      default:
        emit([1, 1]);
        break;
    }
  };
}
function installBle(t, commands) {
  const tx = new EventTarget();
  tx.startNotifications = async () => tx;
  const command = emulate((f) => {
    tx.value = new DataView(f.buffer, f.byteOffset, f.byteLength);
    tx.dispatchEvent(new Event('characteristicvaluechanged'));
  }, commands);
  const rx = { properties: { write: true }, writeValueWithResponse: command };
  const service = { getCharacteristic: async (uuid) => (uuid.startsWith('6e400002') ? rx : tx) };
  const device = new EventTarget();
  device.gatt = { connect: async () => ({ getPrimaryService: async () => service }), disconnect: () => {} };
  navigator.bluetooth = {
    requestDevice: async (options) => {
      assert.equal(options.filters[0].services[0], '6e400001-b5a3-f393-e0a9-e50e24dcca9e');
      return device;
    },
  };
}
function installUsb(t, commands) {
  let stream,
    closed = false;
  const command = emulate((f) => {
    stream.enqueue(Uint8Array.of(62));
    stream.enqueue(Uint8Array.from([f.length, 0, ...f]));
  }, commands);
  const port = {
    readable: new ReadableStream({
      start: (c) => {
        stream = c;
      },
    }),
    writable: new WritableStream({
      write: (a) => {
        assert.equal(a[0], 60);
        assert.equal(a[1], a.length - 3);
        return command(a.slice(3));
      },
    }),
    open: async (options) => assert.equal(options.baudRate, 115200),
    close: async () => {
      closed = true;
    },
  };
  navigator.serial = { requestPort: async () => port };
  return () => assert.ok(closed);
}
for (const kind of ['ble', 'usb']) {
  test(kind + ' companion setup, channel/DM sends, binary data and disconnect', async (t) => {
    // Use the native Web APIs' surface without requiring pairing permission in CI.
    const commands = [];
    const prop = kind === 'ble' ? 'bluetooth' : 'serial';
    Object.defineProperty(navigator, prop, { value: null, writable: true, configurable: true });
    t.after(() => delete navigator[prop]);
    const checkClose = kind === 'ble' ? installBle(t, commands) : installUsb(t, commands);
    const r = new Radio(
      () => {},
      () => {},
    );
    try {
      await r.connect(kind);
      assert.equal(r.name, 'Station');
      assert.equal(r.contacts[0].name, 'Partner');
      assert.equal(r.channels[0].name, 'Games');
      const ch = { ...r.channels[0], kind: 'channel' },
        dm = { ...r.contacts[0], kind: 'dm' };
      await Promise.all([
        r.sendText(ch, 'Hi!'),
        r.sendText(dm, 'Hello'),
        r.sendGame(ch, 0xff02, bytes('010203')),
      ]);
      assert.deepEqual(
        commands.slice(-3).map((f) => f[0]),
        [3, 2, 62],
      );
      assert.equal(hex(commands.at(-2).slice(7, 13)), pref);
      assert.equal(hex(commands.at(-1)), '3e00ff02ff010203');
      await assert.rejects(r.sendText(dm, 'é'.repeat(81)), /UTF-8/);
      await assert.rejects(r.request([254], [0]), /rejected command/);
      await r.sendText(ch, 'After error');
      r.start();
      await delay(5);
      assert.equal(commands.at(-1)[0], 10);
    } finally {
      await r.close();
    }
    checkClose?.();
  });
}

test('radio signs queued turns, ACKs and retries with its own identity', async () => {
  const { generateKeyPairSync, sign } = await import('node:crypto');
  const { action, verify, signingBytes, encode } = await import('../src/protocol.js');
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  const r = new Radio(
    () => {},
    () => {},
  );
  r.key = publicKey.export({ type: 'spki', format: 'der' }).subarray(-32).toString('hex');
  const commands = [],
    signedInputs = [];
  let current,
    bad = false;
  r.link = {
    write: async (f) => {
      commands.push(f[0]);
      switch (f[0]) {
        case 33:
          r.frame(bytes('130000010000'));
          break;
        case 34:
          current = f.slice(1);
          signedInputs.push(current);
          r.frame(Uint8Array.of(0));
          break;
        case 35:
          r.frame(Uint8Array.from([20, ...(bad ? new Uint8Array(64) : sign(null, current, privateKey))]));
          break;
        default:
          throw Error('Unexpected signing command');
      }
    },
  };
  const turn = action(1, r.key, '12345678', 1, 4),
    ack = { ...turn, ack: true, body: '', digest: 0xd56f2b94 },
    retry = { ...turn, attempt: 1 };
  const frames = await Promise.all([turn, ack, retry].map((f) => r.signFrame(f)));
  assert.deepEqual(commands, [33, 34, 35, 33, 34, 35, 33, 34, 35]);
  for (let i = 0; i < frames.length; i++) {
    assert.deepEqual(signedInputs[i], signingBytes(frames[i]));
    assert.ok(encode(frames[i])[0] & 32);
    assert.ok(await verify(frames[i], r.key));
  }
  assert.notEqual(frames[0].signature, frames[2].signature);
  bad = true;
  await assert.rejects(r.signFrame(turn), /verify/);
});
test('holding the inbox skips initial sync, notifications and a queued fetch', async () => {
  const r = new Radio(
      () => {},
      () => {},
    ),
    commands = [];
  r.link = {
    write: async (f) => {
      commands.push(f[0]);
      r.frame(Uint8Array.of(10));
    },
    close: async () => {},
  };
  try {
    r.start(false);
    r.frame(Uint8Array.of(0x83));
    await r.drain();
    assert.deepEqual(commands, []);
    r.setInboxSync(true);
    r.setInboxSync(false);
    await delay(5);
    assert.deepEqual(commands, []);
    r.setInboxSync(true);
    await delay(5);
    assert.deepEqual(commands, [10]);
  } finally {
    await r.close();
  }
});
