/**
 * Bangcle envelope codec (white-box AES-128-CBC, zero IV).
 *
 * The outer layer of every BYD overseas app request/response is
 * `{"request": "F<base64>"}` / `{"response": "F<base64>"}`, encrypted with a
 * white-box AES implementation whose lookup tables were extracted from
 * `libencrypt.so`. This is a TypeScript port of the cipher in pyBYD
 * (https://github.com/jkaberg/pyBYD, MIT licence, see data/PYBYD_LICENSE).
 */
import "server-only";
import { readFileSync } from "node:fs";
import path from "node:path";

interface BangcleTables {
  invRound: Uint32Array; // 0x28000 bytes
  invXor: Uint8Array; // 0x3c000 bytes
  invFirst: Uint8Array; // 0x1000 bytes
  round: Uint32Array; // 0x28000 bytes
  xor: Uint8Array; // 0x3c000 bytes
  final: Uint8Array; // 0x1000 bytes
  permDecrypt: Uint8Array; // 8 bytes
  permEncrypt: Uint8Array; // 8 bytes
}

const TABLE_SIZES = [0x28000, 0x3c000, 0x1000, 0x28000, 0x3c000, 0x1000, 8, 8];

let cached: BangcleTables | null = null;

function u32le(bytes: Uint8Array): Uint32Array {
  const out = new Uint32Array(bytes.length / 4);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let i = 0; i < out.length; i++) out[i] = view.getUint32(i * 4, true);
  return out;
}

export function parseTables(data: Uint8Array): BangcleTables {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const magic = String.fromCharCode(data[0], data[1], data[2], data[3]);
  if (magic !== "BGTB") throw new Error(`Bangcle tables: bad magic ${magic}`);
  if (view.getUint16(4, true) !== 1) throw new Error("Bangcle tables: unsupported version");
  const count = view.getUint16(6, true);
  if (count !== 8) throw new Error(`Bangcle tables: expected 8 tables, got ${count}`);
  const tables: Uint8Array[] = [];
  for (let i = 0; i < count; i++) {
    const offset = view.getUint32(8 + i * 8, true);
    const length = view.getUint32(12 + i * 8, true);
    if (length !== TABLE_SIZES[i]) throw new Error(`Bangcle table ${i}: bad length ${length}`);
    if (offset + length > data.length) throw new Error(`Bangcle table ${i}: out of range`);
    tables.push(data.subarray(offset, offset + length));
  }
  return {
    invRound: u32le(tables[0]),
    invXor: tables[1],
    invFirst: tables[2],
    round: u32le(tables[3]),
    xor: tables[4],
    final: tables[5],
    permDecrypt: tables[6],
    permEncrypt: tables[7],
  };
}

function loadTables(): BangcleTables {
  if (cached) return cached;
  // Traced for deployment via outputFileTracingIncludes in next.config.ts.
  const file = path.join(process.cwd(), "data", "bangcle_tables.bin");
  cached = parseTables(new Uint8Array(readFileSync(/*turbopackIgnore: true*/ file)));
  return cached;
}

/** Shared half-round: nibble-wise XOR network driven by `xorTable`. */
function xorNetwork(temp64: Uint8Array, state: Uint8Array, xorTable: Uint8Array, rnd: number): void {
  let iVar = 1;
  for (let col = 0; col < 4; col++) {
    let p = col;
    for (let row = 0; row < 4; row++) {
      const first = temp64[p];
      let lo = first & 0xf;
      let hi = first & 0xf0;
      const f = [temp64[p + 0x10], temp64[p + 0x20], temp64[p + 0x30]];
      const base = row * 0x18 + rnd * 0x60;
      let k = iVar;
      for (let s = 0; s < 3; s++) {
        const b = f[s];
        const lowIdx = lo | ((b << 4) & 0xff);
        hi = ((hi >> 4) | ((b >> 4) << 4)) & 0xff;
        lo = xorTable[(base + (k - 1)) * 0x100 + lowIdx] & 0xf;
        hi = (xorTable[(base + k) * 0x100 + hi] & 0xf) << 4;
        k += 2;
      }
      state[row + col * 8] = (hi | lo) & 0xff;
      p += 4;
    }
    iVar += 6;
  }
}

function toState(block: Uint8Array, state: Uint8Array): void {
  for (let col = 0; col < 4; col++) for (let row = 0; row < 4; row++) state[col * 8 + row] = block[col + row * 4];
}

function fromState(state: Uint8Array, out: Uint8Array, offset: number): void {
  for (let col = 0; col < 4; col++) for (let row = 0; row < 4; row++) out[offset + col + row * 4] = state[col * 8 + row];
}

function roundLookup(
  state: Uint8Array,
  temp64: Uint8Array,
  roundTable: Uint32Array,
  perm: Uint8Array,
  rnd: number,
): void {
  const tv = new DataView(temp64.buffer, temp64.byteOffset, 64);
  const r4 = rnd * 4;
  for (let i = 0; i < 4; i++) {
    const shift = perm[i * 2];
    for (let j = 0; j < 4; j++) {
      const u = (shift + j) & 3;
      const idx = state[i * 8 + u] + (i + (r4 + u) * 4) * 256;
      tv.setUint32(i * 16 + j * 4, roundTable[idx], true);
    }
  }
}

function decryptBlock(t: BangcleTables, block: Uint8Array, out: Uint8Array, offset: number): void {
  const state = new Uint8Array(32);
  const temp64 = new Uint8Array(64);
  toState(block, state);
  for (let rnd = 9; rnd > 0; rnd--) {
    roundLookup(state, temp64, t.invRound, t.permDecrypt, rnd);
    xorNetwork(temp64, state, t.invXor, rnd);
  }
  const tmp = state.slice();
  for (let row = 0; row < 4; row++) {
    state[row] = t.invFirst[tmp[row] + row * 0x400];
    const r1 = (3 + row) & 3;
    state[8 + row] = t.invFirst[tmp[8 + r1] + r1 * 0x400 + 0x100];
    const r2 = (2 + row) & 3;
    state[0x10 + row] = t.invFirst[tmp[0x10 + r2] + r2 * 0x400 + 0x200];
    const r3 = (1 + row) & 3;
    state[0x18 + row] = t.invFirst[tmp[0x18 + r3] + r3 * 0x400 + 0x300];
  }
  fromState(state, out, offset);
}

function encryptBlock(t: BangcleTables, block: Uint8Array, out: Uint8Array, offset: number): void {
  const state = new Uint8Array(32);
  const temp64 = new Uint8Array(64);
  toState(block, state);
  for (let rnd = 0; rnd < 9; rnd++) {
    roundLookup(state, temp64, t.round, t.permEncrypt, rnd);
    xorNetwork(temp64, state, t.xor, rnd);
  }
  const tmp = state.slice();
  for (let row = 0; row < 4; row++) {
    const r0 = row & 3;
    state[row] = t.final[tmp[r0] + r0 * 0x400];
    const r1 = (1 + row) & 3;
    state[8 + row] = t.final[tmp[8 + r1] + r1 * 0x400 + 0x100];
    const r2 = (2 + row) & 3;
    state[0x10 + row] = t.final[tmp[0x10 + r2] + r2 * 0x400 + 0x200];
    const r3 = (3 + row) & 3;
    state[0x18 + row] = t.final[tmp[0x18 + r3] + r3 * 0x400 + 0x300];
  }
  fromState(state, out, offset);
}

function addPkcs7(data: Uint8Array): Uint8Array {
  const pad = 16 - (data.length % 16);
  const out = new Uint8Array(data.length + pad);
  out.set(data);
  out.fill(pad, data.length);
  return out;
}

function stripPkcs7(data: Uint8Array): Uint8Array {
  if (!data.length) return data;
  const pad = data[data.length - 1];
  if (pad === 0 || pad > 16 || data.length < pad) return data;
  for (let i = data.length - pad; i < data.length; i++) if (data[i] !== pad) return data;
  return data.subarray(0, data.length - pad);
}

export function encodeEnvelope(plaintext: string): string {
  const t = loadTables();
  const padded = addPkcs7(new TextEncoder().encode(plaintext));
  const out = new Uint8Array(padded.length);
  const prev = new Uint8Array(16);
  const block = new Uint8Array(16);
  for (let off = 0; off < padded.length; off += 16) {
    for (let i = 0; i < 16; i++) block[i] = padded[off + i] ^ prev[i];
    encryptBlock(t, block, out, off);
    prev.set(out.subarray(off, off + 16));
  }
  return "F" + Buffer.from(out).toString("base64");
}

export function decodeEnvelope(envelope: string): string {
  const t = loadTables();
  let cleaned = envelope.replace(/\s+/g, "").replace(/-/g, "+").replace(/_/g, "/");
  if (!cleaned.startsWith("F")) throw new Error('Bangcle envelope must start with "F"');
  cleaned = cleaned.slice(1);
  const ct = new Uint8Array(Buffer.from(cleaned, "base64"));
  if (!ct.length || ct.length % 16 !== 0) throw new Error(`Bangcle ciphertext length ${ct.length} is invalid`);
  const out = new Uint8Array(ct.length);
  let prev = new Uint8Array(16);
  for (let off = 0; off < ct.length; off += 16) {
    const block = ct.subarray(off, off + 16);
    decryptBlock(t, block, out, off);
    for (let i = 0; i < 16; i++) out[off + i] ^= prev[i];
    prev = block.slice();
  }
  return new TextDecoder().decode(stripPkcs7(out));
}
