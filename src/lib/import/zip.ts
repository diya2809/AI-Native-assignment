/**
 * A tiny read-only look at a zip's central directory, done before handing a .docx to
 * mammoth. mammoth inflates parts fully into memory, so a 4 MB upload that claims to
 * expand to gigabytes (a zip bomb) could take the server down. Reading the directory
 * costs nothing and lets me refuse those files up front.
 *
 * This only trusts the sizes the archive declares; a hand-crafted archive can lie about
 * them. That residual risk is accepted here: the upload itself is capped at 4 MB and the
 * function's memory limit still bounds the damage to a single failed request.
 */

const ZIP_LOCAL_HEADER = 0x04034b50; // "PK\x03\x04"
const END_OF_CENTRAL_DIR = 0x06054b50;
const CENTRAL_DIR_ENTRY = 0x02014b50;
const ZIP64_MARKER = 0xffffffff;

/** Real Word documents expand to a few MB; anything far beyond that isn't a document I want to parse. */
export const MAX_UNCOMPRESSED_BYTES = 64 * 1024 * 1024;
export const MAX_ZIP_ENTRIES = 2_000;

export function hasZipSignature(bytes: Uint8Array): boolean {
  return bytes.length >= 4 && readUint32(bytes, 0) === ZIP_LOCAL_HEADER;
}

export type ZipInspection =
  | { ok: true; entries: number; uncompressedBytes: number; names: string[] }
  | { ok: false; reason: "not_zip" | "corrupt" | "too_large" | "too_many_entries" };

export function inspectZip(bytes: Uint8Array): ZipInspection {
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
  if (entryCount > MAX_ZIP_ENTRIES) return { ok: false, reason: "too_many_entries" };
  if (dirOffset === ZIP64_MARKER) return { ok: false, reason: "too_large" };

  let offset = dirOffset;
  let total = 0;
  const names: string[] = [];
  for (let n = 0; n < entryCount; n++) {
    if (offset + 46 > bytes.length || readUint32(bytes, offset) !== CENTRAL_DIR_ENTRY) {
      return { ok: false, reason: "corrupt" };
    }
    const uncompressed = readUint32(bytes, offset + 24);
    const nameLength = readUint16(bytes, offset + 28);
    const extraLength = readUint16(bytes, offset + 30);
    const commentLength = readUint16(bytes, offset + 32);
    // ZIP64 sizes only make sense for multi-gigabyte members, which no .docx under 4 MB needs.
    if (uncompressed === ZIP64_MARKER) return { ok: false, reason: "too_large" };
    total += uncompressed;
    if (total > MAX_UNCOMPRESSED_BYTES) return { ok: false, reason: "too_large" };
    names.push(new TextDecoder().decode(bytes.subarray(offset + 46, offset + 46 + nameLength)));
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return { ok: true, entries: entryCount, uncompressedBytes: total, names };
}

function readUint16(bytes: Uint8Array, at: number): number {
  if (at + 2 > bytes.length) return -1;
  return bytes[at] | (bytes[at + 1] << 8);
}

function readUint32(bytes: Uint8Array, at: number): number {
  if (at < 0 || at + 4 > bytes.length) return -1;
  return (bytes[at] | (bytes[at + 1] << 8) | (bytes[at + 2] << 16) | (bytes[at + 3] << 24)) >>> 0;
}
