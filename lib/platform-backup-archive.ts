const encoder = new TextEncoder();
const decoder = new TextDecoder();
const crcTable = new Uint32Array(256);
for (let index = 0; index < 256; index++) {
  let value = index;
  for (let bit = 0; bit < 8; bit++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  crcTable[index] = value >>> 0;
}
function crcUpdate(crc:number,bytes:Uint8Array){
 for(const byte of bytes)crc=crcTable[(crc^byte)&0xff]^(crc>>>8);
 return crc;
}
function crc32(bytes: Uint8Array) { return (crcUpdate(0xffffffff,bytes)^0xffffffff)>>>0; }
async function crc32Blob(blob:Blob){
 let crc=0xffffffff;
 const reader=blob.stream().getReader();
 while(true){
  const {done,value}=await reader.read();
  if(done)break;
  crc=crcUpdate(crc,value);
 }
 return (crc^0xffffffff)>>>0;
}
function dateParts(date: Date) {
  const year = Math.max(1980, date.getFullYear());
  const time = (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2);
  const day = ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  return { time, day };
}
function u16(view: DataView, offset: number, value: number) { view.setUint16(offset, value, true); }
function u32(view: DataView, offset: number, value: number) { view.setUint32(offset, value, true); }

export type ZipInput = { name: string; data: Uint8Array | Blob };

export async function createZip(entries: ZipInput[]) {
  const chunks: BlobPart[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  const stamp = dateParts(new Date());
  for (const entry of entries) {
    const name = encoder.encode(entry.name);
    if (name.length > 0xffff) throw new Error("A backup entry name is too long.");
    const size = entry.data instanceof Blob ? entry.data.size : entry.data.byteLength;
    if (size > 0xffffffff || offset > 0xffffffff) throw new Error("This ZIP would exceed the supported 4 GB archive limit.");
    const checksum = entry.data instanceof Blob ? await crc32Blob(entry.data) : crc32(entry.data);
    const local = new Uint8Array(30);
    const localView = new DataView(local.buffer);
    u32(localView, 0, 0x04034b50); u16(localView, 4, 20); u16(localView, 6, 0x0800); u16(localView, 8, 0);
    u16(localView, 10, stamp.time); u16(localView, 12, stamp.day); u32(localView, 14, checksum);
    u32(localView, 18, size); u32(localView, 22, size); u16(localView, 26, name.length); u16(localView, 28, 0);
    chunks.push(local as BlobPart, name as BlobPart, entry.data as BlobPart);
    const record = new Uint8Array(46 + name.length);
    const recordView = new DataView(record.buffer);
    u32(recordView, 0, 0x02014b50); u16(recordView, 4, 20); u16(recordView, 6, 20); u16(recordView, 8, 0x0800); u16(recordView, 10, 0);
    u16(recordView, 12, stamp.time); u16(recordView, 14, stamp.day); u32(recordView, 16, checksum);
    u32(recordView, 20, size); u32(recordView, 24, size); u16(recordView, 28, name.length);
    u16(recordView, 30, 0); u16(recordView, 32, 0); u16(recordView, 34, 0); u16(recordView, 36, 0); u32(recordView, 38, 0); u32(recordView, 42, offset);
    record.set(name, 46); central.push(record);
    offset += local.byteLength + name.length + size;
  }
  const centralOffset = offset;
  for (const record of central) { chunks.push(record as BlobPart); offset += record.byteLength; }
  const centralSize = offset - centralOffset;
  if (central.length > 0xffff || offset > 0xffffffff || centralSize > 0xffffffff) throw new Error("This backup exceeds the supported ZIP format limits.");
  const end = new Uint8Array(22);
  const endView = new DataView(end.buffer);
  u32(endView, 0, 0x06054b50); u16(endView, 4, 0); u16(endView, 6, 0); u16(endView, 8, central.length); u16(endView, 10, central.length);
  u32(endView, 12, centralSize); u32(endView, 16, centralOffset); u16(endView, 20, 0); chunks.push(end as BlobPart);
  return new Blob(chunks, { type: "application/zip" });
}

export async function readZip(file: Blob): Promise<Map<string, Blob>> {
  const tailStart = Math.max(0, file.size - 65_557);
  const tail = new Uint8Array(await file.slice(tailStart).arrayBuffer());
  const tailView = new DataView(tail.buffer, tail.byteOffset, tail.byteLength);
  let endOffset = -1;
  for (let offset = tail.byteLength - 22; offset >= 0; offset--) {
    if (tailView.getUint32(offset, true) === 0x06054b50) { endOffset = offset; break; }
  }
  if (endOffset < 0) throw new Error("This file is not a supported ZIP backup.");
  const entryCount = tailView.getUint16(endOffset + 10, true);
  let centralOffset = tailView.getUint32(endOffset + 16, true);
  const centralSize = tailView.getUint32(endOffset + 12, true);
  if (centralOffset + centralSize > file.size) throw new Error("The ZIP directory is damaged.");
  const central = new Uint8Array(await file.slice(centralOffset, centralOffset + centralSize).arrayBuffer());
  const view = new DataView(central.buffer, central.byteOffset, central.byteLength);
  const entries = new Map<string, Blob>();
  let cursor = 0;
  for (let index = 0; index < entryCount; index++) {
    if (view.getUint32(cursor, true) !== 0x02014b50) throw new Error("The ZIP directory is damaged.");
    const flags = view.getUint16(cursor + 8, true);
    const method = view.getUint16(cursor + 10, true);
    const expectedCrc = view.getUint32(cursor + 16, true);
    const compressedSize = view.getUint32(cursor + 20, true);
    const uncompressedSize = view.getUint32(cursor + 24, true);
    const nameLength = view.getUint16(cursor + 28, true);
    const extraLength = view.getUint16(cursor + 30, true);
    const commentLength = view.getUint16(cursor + 32, true);
    const localOffset = view.getUint32(cursor + 42, true);
    const name = decoder.decode(central.subarray(cursor + 46, cursor + 46 + nameLength));
    if (flags & 1) throw new Error("Encrypted ZIP backups are not supported.");
    if (method !== 0 || compressedSize !== uncompressedSize) throw new Error("This ZIP uses a compression method this backup reader does not support.");
    const localHeader = new DataView(await file.slice(localOffset, localOffset + 30).arrayBuffer());
    if (localHeader.getUint32(0, true) !== 0x04034b50) throw new Error("The ZIP file data is damaged.");
    const localNameLength = localHeader.getUint16(26, true);
    const localExtraLength = localHeader.getUint16(28, true);
    const dataStart = localOffset + 30 + localNameLength + localExtraLength;
    const dataEnd = dataStart + uncompressedSize;
    if (dataEnd > file.size) throw new Error("The ZIP file is incomplete.");
    const data = file.slice(dataStart, dataEnd);
    if (await crc32Blob(data) !== expectedCrc) throw new Error(`Backup entry is corrupted: ${name}`);
    if (entries.has(name)) throw new Error("The ZIP contains duplicate file names.");
    entries.set(name, data);
    cursor += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}
