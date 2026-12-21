import { PublicKey } from "@solana/web3.js";

/** Minimal Borsh writer/reader for the hack_odds layouts (little endian). */
export class BorshWriter {
  private chunks: Uint8Array[] = [];

  bytes(b: Uint8Array) {
    this.chunks.push(b);
    return this;
  }
  u8(v: number) {
    if (!Number.isInteger(v) || v < 0 || v > 255) throw new RangeError("u8 out of range");
    return this.bytes(Uint8Array.of(v));
  }
  bool(v: boolean) {
    return this.u8(v ? 1 : 0);
  }
  u32(v: number) {
    const b = new Uint8Array(4);
    new DataView(b.buffer).setUint32(0, v, true);
    return this.bytes(b);
  }
  u64(v: bigint) {
    if (v < 0n || v > 0xffff_ffff_ffff_ffffn) throw new RangeError("u64 out of range");
    const b = new Uint8Array(8);
    new DataView(b.buffer).setBigUint64(0, v, true);
    return this.bytes(b);
  }
  i64(v: bigint) {
    const b = new Uint8Array(8);
    new DataView(b.buffer).setBigInt64(0, v, true);
    return this.bytes(b);
  }
  fixed(b: Uint8Array, len: number) {
    if (b.length !== len) throw new RangeError(`expected ${len} bytes`);
    return this.bytes(b);
  }
  string(s: string) {
    const b = new TextEncoder().encode(s);
    this.u32(b.length);
    return this.bytes(b);
  }
  vec<T>(items: readonly T[], write: (w: BorshWriter, item: T) => void) {
    this.u32(items.length);
    for (const item of items) write(this, item);
    return this;
  }
  toBytes(): Uint8Array {
    const len = this.chunks.reduce((a, c) => a + c.length, 0);
    const out = new Uint8Array(len);
    let o = 0;
    for (const c of this.chunks) {
      out.set(c, o);
      o += c.length;
    }
    return out;
  }
}

export class BorshReader {
  private offset = 0;
  private readonly view: DataView;

  constructor(private readonly data: Uint8Array, start = 0) {
    this.view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    this.offset = start;
  }

  private need(n: number) {
    if (this.offset + n > this.data.length) throw new RangeError("borsh: read past end");
  }
  u8() {
    this.need(1);
    return this.data[this.offset++];
  }
  bool() {
    const v = this.u8();
    if (v > 1) throw new RangeError("borsh: invalid bool");
    return v === 1;
  }
  u32() {
    this.need(4);
    const v = this.view.getUint32(this.offset, true);
    this.offset += 4;
    return v;
  }
  u64() {
    this.need(8);
    const v = this.view.getBigUint64(this.offset, true);
    this.offset += 8;
    return v;
  }
  i64() {
    this.need(8);
    const v = this.view.getBigInt64(this.offset, true);
    this.offset += 8;
    return v;
  }
  fixed(n: number) {
    this.need(n);
    const v = this.data.slice(this.offset, this.offset + n);
    this.offset += n;
    return v;
  }
  pubkey() {
    return new PublicKey(this.fixed(32));
  }
  string() {
    const len = this.u32();
    if (len > 10_000) throw new RangeError("borsh: string too long");
    return new TextDecoder().decode(this.fixed(len));
  }
  vec<T>(read: (r: BorshReader) => T): T[] {
    const len = this.u32();
    if (len > 10_000) throw new RangeError("borsh: vec too long");
    const out: T[] = [];
    for (let i = 0; i < len; i++) out.push(read(this));
    return out;
  }
  option<T>(read: (r: BorshReader) => T): T | null {
    const tag = this.u8();
    if (tag === 0) return null;
    if (tag !== 1) throw new RangeError("borsh: invalid option tag");
    return read(this);
  }
  get position() {
    return this.offset;
  }
}
