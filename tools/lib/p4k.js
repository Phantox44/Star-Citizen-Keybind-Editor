'use strict';

const fs = require('node:fs/promises');
const zlib = require('node:zlib');

// Data.p4k is a ZIP64 archive. Star Citizen marks its local file headers with
// a different signature and compresses most entries with Zstandard (method 100).
const END = 0x06054b50;
const ZIP64_LOCATOR = 0x07064b50;
const ZIP64_END = 0x06064b50;
const CENTRAL = 0x02014b50;
const LOCAL_HEADERS = [0x04034b50, 0x14034b50];
const ZSTD_MAGIC = 0xfd2fb528;
const CHUNK = 16 * 1024 * 1024;
const MAX_FILE = 512 * 1024 * 1024;

async function readAt(handle, position, length) {
  const buffer = Buffer.alloc(length);
  let done = 0;
  while (done < length) {
    const { bytesRead } = await handle.read(buffer, done, length - done, position + done);
    if (!bytesRead) throw new Error('The game archive ends unexpectedly. Verify the game files in the RSI Launcher.');
    done += bytesRead;
  }
  return buffer;
}

/** Locate the archive's file index. */
async function findIndex(handle) {
  const { size } = await handle.stat();
  const start = Math.max(0, size - 0xffff - 22 - 20);
  const tail = await readAt(handle, start, size - start);
  for (let at = tail.length - 22; at >= 0; at -= 1) {
    if (tail.readUInt32LE(at) !== END) continue;
    if (at >= 20 && tail.readUInt32LE(at - 20) === ZIP64_LOCATOR) {
      const end = await readAt(handle, Number(tail.readBigUInt64LE(at - 12)), 56);
      if (end.readUInt32LE(0) !== ZIP64_END) break;
      return { size: Number(end.readBigUInt64LE(40)), offset: Number(end.readBigUInt64LE(48)) };
    }
    return { size: tail.readUInt32LE(at + 12), offset: tail.readUInt32LE(at + 16) };
  }
  throw new Error('This is not a readable Data.p4k archive.');
}

/** Replace the 32-bit placeholders with the 64-bit values of the extra field. */
function applyZip64(entry, extra) {
  let at = 0;
  while (at + 4 <= extra.length) {
    const length = extra.readUInt16LE(at + 2);
    if (extra.readUInt16LE(at) === 1) {
      let value = at + 4;
      for (const field of ['size', 'compressedSize', 'offset']) {
        if (entry[field] !== 0xffffffff) continue;
        entry[field] = Number(extra.readBigUInt64LE(value));
        value += 8;
      }
      return;
    }
    at += 4 + length;
  }
}

const normalize = (name) => name.replace(/\\/g, '/').toLowerCase();

/** Walk the index in chunks and return the requested entries. */
async function findEntries(handle, names) {
  const wanted = new Map(names.map((name) => [normalize(name), name]));
  const found = new Map();
  const index = await findIndex(handle);
  let buffer = Buffer.alloc(0);
  let at = 0;
  let loaded = 0;
  const ensure = async (length) => {
    if (buffer.length - at >= length) return;
    const amount = Math.min(Math.max(CHUNK, length), index.size - loaded);
    buffer = Buffer.concat([buffer.subarray(at), await readAt(handle, index.offset + loaded, amount)]);
    loaded += amount;
    at = 0;
    if (buffer.length < length) throw new Error('The index of the game archive is incomplete.');
  };

  while (found.size < wanted.size && (at < buffer.length || loaded < index.size)) {
    await ensure(46);
    if (buffer.readUInt32LE(at) !== CENTRAL) throw new Error('The index of the game archive has an unknown format.');
    const nameLength = buffer.readUInt16LE(at + 28);
    const extraLength = buffer.readUInt16LE(at + 30);
    const total = 46 + nameLength + extraLength + buffer.readUInt16LE(at + 32);
    await ensure(total);
    const name = wanted.get(normalize(buffer.toString('utf8', at + 46, at + 46 + nameLength)));
    if (name) {
      const entry = {
        flags: buffer.readUInt16LE(at + 8),
        method: buffer.readUInt16LE(at + 10),
        compressedSize: buffer.readUInt32LE(at + 20),
        size: buffer.readUInt32LE(at + 24),
        offset: buffer.readUInt32LE(at + 42),
      };
      applyZip64(entry, buffer.subarray(at + 46 + nameLength, at + 46 + nameLength + extraLength));
      found.set(name, entry);
    }
    at += total;
  }
  return found;
}

async function readEntry(handle, name, entry) {
  if (entry.size > MAX_FILE || entry.compressedSize > MAX_FILE) throw new Error(`${name} is unexpectedly large, so it was not read.`);
  const header = await readAt(handle, entry.offset, 30);
  if (!LOCAL_HEADERS.includes(header.readUInt32LE(0))) throw new Error(`${name} could not be located inside the game archive.`);
  const start = entry.offset + 30 + header.readUInt16LE(26) + header.readUInt16LE(28);
  const data = await readAt(handle, start, entry.compressedSize);
  const unreadable = `${name} is encrypted or uses an unknown format, so this script cannot read it. Extract the files with another tool and pass that folder instead.`;
  if (entry.flags & 1) throw new Error(unreadable);

  let output;
  if (entry.method === 0) output = data;
  else if (entry.method === 8) output = zlib.inflateRawSync(data, { maxOutputLength: MAX_FILE });
  else if (entry.method === 100) {
    if (data.length < 4 || data.readUInt32LE(0) !== ZSTD_MAGIC) throw new Error(unreadable);
    if (!zlib.zstdDecompressSync) throw new Error(`Node.js 22.15 or newer is needed to read the game archive. You have ${process.version}.`);
    output = zlib.zstdDecompressSync(data, { maxOutputLength: MAX_FILE });
  } else throw new Error(unreadable);
  if (output.length !== entry.size) throw new Error(unreadable);
  return output;
}

/** Read only the named files. The archive is opened read-only. */
async function readFilesFromP4k(archivePath, names) {
  const handle = await fs.open(archivePath, 'r');
  try {
    const entries = await findEntries(handle, names);
    const missing = names.filter((name) => !entries.has(name));
    if (missing.length) throw new Error(`The game archive does not contain: ${missing.join(', ')}`);
    const files = new Map();
    for (const name of names) files.set(name, await readEntry(handle, name, entries.get(name)));
    return files;
  } finally {
    await handle.close();
  }
}

module.exports = { readFilesFromP4k };
