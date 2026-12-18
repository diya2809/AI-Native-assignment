/**
 * A small read-only check of a zip archive, done before handing a .docx to mammoth.
 * mammoth (through JSZip) inflates every part fully into memory, so a 4 MB upload that
 * expands to gigabytes (a zip bomb) could take the server down.
 *
 * The sizes an archive declares can't be trusted: a hand-crafted file can claim each
 * part is 1 KB and still inflate to gigabytes. So the declared sizes are only a cheap
 * first filter, and every entry is then actually inflated, with node:zlib's
 * `maxOutputLength` capping the output at whatever is left of the budget. The check
 * never allocates more than the budget, however the archive lies.
 *
 * Entries are located the same way JSZip locates them (central directory, then the
 * local header at the recorded offset, with sizes from the central directory), so the
 * bytes checked here are the bytes mammoth will read. Taking sizes from the central
 * directory also covers entries written with a data descriptor (flag bit 3), whose
 * local header sizes are zero.
 */
import { inflateRawSync } from "node:zlib";

const ZIP_LOCAL_HEADER = 0x04034b50; // "PK\x03\x04"
const END_OF_CENTRAL_DIR = 0x06054b50;
const CENTRAL_DIR_ENTRY = 0x02014b50;
const ZIP64_MARKER = 0xffffffff;

const METHOD_STORED = 0;
const METHOD_DEFLATE = 8;
const FLAG_ENCRYPTED = 0x0001;
const FLAG_STRONG_ENCRYPTION = 0x0040;

/** Real Word documents expand to a few MB; anything far beyond that isn't a document I want to parse. */
export const MAX_UNCOMPRESSED_BYTES = 64 * 1024 * 1024;
export const MAX_ZIP_ENTRIES = 2_000;

export type ZipLimits = { maxUncompressedBytes: number; maxEntries: number };
const DEFAULT_LIMITS: ZipLimits = { maxUncompressedBytes: MAX_UNCOMPRESSED_BYTES, maxEntries: MAX_ZIP_ENTRIES };

export function hasZipSignature(bytes: Uint8Array): boolean {
  return bytes.length >= 4 && readUint32(bytes, 0) === ZIP_LOCAL_HEADER;
}

export type ZipInspection =
  | { ok: true; entries: number; uncompressedBytes: number; names: string[] }
  | { ok: false; reason: "not_zip" | "corrupt" | "too_large" | "too_many_entries" | "unsupported" };

type Entry = { name: string; flags: number; method: number; compressed: number; uncompressed: number; localOffset: number };

/**
 * `limits` exists so tests can use a small budget; production code uses the defaults.
 * "unsupported" covers encrypted entries and compression methods other than stored or
 * deflate, neither of which mammoth can read.
 */
export function inspectZip(bytes: Uint8Array, limits: ZipLimits = DEFAULT_LIMITS): ZipInspection {
  if (!hasZipSignature(bytes)) return { ok: false, reason: "not_zip" };

  // The end-of-central-directory record sits at the very end, followed by an optional
  // comment of up to 65535 bytes, so scan backwards over at most that window.
  const minEocd = 22;
  let eocd = -1;
  for (let i = bytes.length - minEocd; i >= Math.max(0, bytes.length - minEocd - 0xffff); i--) {
    if (readUint32(bytes, i) === END_OF_CENTRAL_DIR) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) return { ok: false, reason: "corrupt" };

  const entryCount = readUint16(bytes, eocd + 10);
  const dirOffset = readUint32(bytes, eocd + 16);
  if (entryCount > limits.maxEntries) return { ok: false, reason: "too_many_entries" };
  // ZIP64 only makes sense for multi-gigabyte archives, which no .docx under 4 MB needs.
  if (dirOffset === ZIP64_MARKER) return { ok: false, reason: "too_large" };

  // Pass 1: read the central directory. Declared sizes are a cheap early "no", never a "yes".
  const entries: Entry[] = [];
  let offset = dirOffset;
  let declaredTotal = 0;
  for (let n = 0; n < entryCount; n++) {
    if (offset + 46 > bytes.length || readUint32(bytes, offset) !== CENTRAL_DIR_ENTRY) {
      return { ok: false, reason: "corrupt" };
    }
    const flags = readUint16(bytes, offset + 8);
    const method = readUint16(bytes, offset + 10);
    const compressed = readUint32(bytes, offset + 20);
    const uncompressed = readUint32(bytes, offset + 24);
    const nameLength = readUint16(bytes, offset + 28);
    const extraLength = readUint16(bytes, offset + 30);
    const commentLength = readUint16(bytes, offset + 32);
    const localOffset = readUint32(bytes, offset + 42);
    if (uncompressed === ZIP64_MARKER || compressed === ZIP64_MARKER || localOffset === ZIP64_MARKER) {
      return { ok: false, reason: "too_large" };
    }
    declaredTotal += uncompressed;
    if (declaredTotal > limits.maxUncompressedBytes) return { ok: false, reason: "too_large" };
    const nameEnd = offset + 46 + nameLength;
    if (nameEnd > bytes.length) return { ok: false, reason: "corrupt" };
    const name = new TextDecoder().decode(bytes.subarray(offset + 46, nameEnd));
    entries.push({ name, flags, method, compressed, uncompressed, localOffset });
    offset = nameEnd + extraLength + commentLength;
  }

  // Pass 2: inflate every entry for real and count what comes out.
  let actualTotal = 0;
  let sizeMismatch = false;
  for (const entry of entries) {
    if (entry.flags & (FLAG_ENCRYPTED | FLAG_STRONG_ENCRYPTION)) return { ok: false, reason: "unsupported" };
    if (entry.method !== METHOD_STORED && entry.method !== METHOD_DEFLATE) return { ok: false, reason: "unsupported" };

    const local = entry.localOffset;
    if (local + 30 > bytes.length || readUint32(bytes, local) !== ZIP_LOCAL_HEADER) return { ok: false, reason: "corrupt" };
    const dataStart = local + 30 + readUint16(bytes, local + 26) + readUint16(bytes, local + 28);
    const dataEnd = dataStart + entry.compressed;
    if (dataEnd > bytes.length) return { ok: false, reason: "corrupt" };
    const data = bytes.subarray(dataStart, dataEnd);
    const remaining = limits.maxUncompressedBytes - actualTotal;

    let produced: number;
    if (entry.method === METHOD_STORED) {
      produced = data.length;
    } else if (data.length === 0) {
      produced = 0; // an empty member; JSZip treats it as empty content too
    } else {
      try {
        // maxOutputLength must be at least 1; with nothing left, any output at all overflows below.
        produced = inflateRawSync(data, { maxOutputLength: Math.max(1, remaining) }).length;
      } catch (error) {
        if (error instanceof RangeError || (error as { code?: string }).code === "ERR_BUFFER_TOO_LARGE") {
          return { ok: false, reason: "too_large" };
        }
        return { ok: false, reason: "corrupt" }; // truncated or invalid deflate data
      }
    }
    actualTotal += produced;
    if (actualTotal > limits.maxUncompressedBytes) return { ok: false, reason: "too_large" };
    // A size that disagrees with the directory means a damaged (or doctored) archive. Keep
    // counting first, so a doctored bomb is reported as too large rather than as damaged.
    if (produced !== entry.uncompressed) sizeMismatch = true;
  }
  if (sizeMismatch) return { ok: false, reason: "corrupt" };

  return { ok: true, entries: entryCount, uncompressedBytes: actualTotal, names: entries.map((e) => e.name) };
}

function readUint16(bytes: Uint8Array, at: number): number {
  if (at < 0 || at + 2 > bytes.length) return -1;
  return bytes[at] | (bytes[at + 1] << 8);
}

function readUint32(bytes: Uint8Array, at: number): number {
  if (at < 0 || at + 4 > bytes.length) return -1;
  return (bytes[at] | (bytes[at + 1] << 8) | (bytes[at + 2] << 16) | (bytes[at + 3] << 24)) >>> 0;
}
