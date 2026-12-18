import { describe, expect, it } from "vitest";
import { buildRawZip, sampleDocx } from "../../../tests/fixtures/import/build-fixtures";
import { MAX_UNCOMPRESSED_BYTES, inspectZip } from "./zip";

const MB = 1024 * 1024;
const small = { maxUncompressedBytes: 1 * MB, maxEntries: 2_000 };
const zeros = (n: number) => new Uint8Array(n);
const text = (s: string) => new TextEncoder().encode(s);

describe("inspectZip", () => {
  it("accepts a real .docx and reports its actual inflated size", async () => {
    const result = inspectZip(await sampleDocx());
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.names).toContain("word/document.xml");
      expect(result.uncompressedBytes).toBeGreaterThan(0);
      expect(result.uncompressedBytes).toBeLessThan(MAX_UNCOMPRESSED_BYTES);
    }
  });

  it("refuses an entry whose central directory lies about a tiny size but inflates past the budget", () => {
    // 2 MB of zeros deflates to a couple of KB; both headers claim it is 1000 bytes.
    const bytes = buildRawZip([{ name: "word/document.xml", data: zeros(2 * MB), declaredSize: 1000 }]);
    expect(bytes.length).toBeLessThan(10_000);
    expect(inspectZip(bytes, small)).toEqual({ ok: false, reason: "too_large" });
  });

  it("counts real bytes across entries, not just per entry", () => {
    const entries = [0, 1, 2].map((i) => ({ name: `part${i}.xml`, data: zeros(400 * 1024), declaredSize: 10 }));
    expect(inspectZip(buildRawZip(entries), small)).toEqual({ ok: false, reason: "too_large" });
  });

  it("counts entries that share the same compressed data (overlapping-file bomb)", () => {
    // Point two central-directory entries at the same local data: each one inflates.
    const one = buildRawZip([{ name: "a.xml", data: zeros(600 * 1024), declaredSize: 600 * 1024 }]);
    const eocd = one.length - 22;
    const dirOffset = one.readUInt32LE(eocd + 16);
    const central = one.subarray(dirOffset, eocd);
    const doubled = Buffer.concat([one.subarray(0, dirOffset), central, central, Buffer.from(one.subarray(eocd))]);
    const newEocd = doubled.length - 22;
    doubled.writeUInt16LE(2, newEocd + 8);
    doubled.writeUInt16LE(2, newEocd + 10);
    doubled.writeUInt32LE(central.length * 2, newEocd + 12);
    expect(inspectZip(doubled, small)).toEqual({ ok: false, reason: "too_large" });
  });

  it("still rejects cheaply on honestly declared oversized entries", () => {
    const bytes = buildRawZip([{ name: "big.xml", data: zeros(2 * MB) }]);
    expect(inspectZip(bytes, small)).toEqual({ ok: false, reason: "too_large" });
  });

  it("caps the number of entries", () => {
    const entries = Array.from({ length: 5 }, (_, i) => ({ name: `f${i}`, data: text("x") }));
    expect(inspectZip(buildRawZip(entries), { maxUncompressedBytes: MB, maxEntries: 4 })).toEqual({
      ok: false,
      reason: "too_many_entries",
    });
  });

  it("uses central-directory sizes for entries written with a data descriptor", () => {
    const ok = buildRawZip([{ name: "doc.xml", data: text("<w:document/>".repeat(100)), flags: 0x8 }]);
    expect(inspectZip(ok, small)).toMatchObject({ ok: true, uncompressedBytes: 1300 });
    const bomb = buildRawZip([{ name: "doc.xml", data: zeros(2 * MB), flags: 0x8, declaredSize: 5 }]);
    expect(inspectZip(bomb, small)).toEqual({ ok: false, reason: "too_large" });
  });

  it("counts stored entries by their size", () => {
    expect(inspectZip(buildRawZip([{ name: "a", data: text("hello"), method: 0 }]), small)).toMatchObject({
      ok: true,
      uncompressedBytes: 5,
    });
  });

  it("rejects encrypted entries and unknown compression methods", () => {
    expect(inspectZip(buildRawZip([{ name: "a", data: text("x"), flags: 0x1 }]), small)).toEqual({ ok: false, reason: "unsupported" });
    expect(inspectZip(buildRawZip([{ name: "a", data: text("x"), method: 12 }]), small)).toEqual({ ok: false, reason: "unsupported" });
  });

  it("rejects an entry that inflates to less than it declares, or carries broken deflate data", () => {
    expect(inspectZip(buildRawZip([{ name: "a", data: text("hello"), declaredSize: 4 }]), small)).toEqual({ ok: false, reason: "corrupt" });
    const garbage = buildRawZip([{ name: "a", data: Uint8Array.from([0xff, 0xff, 0xff, 0xff]), method: 8 }]);
    // Overwrite the deflate stream with invalid bytes of the same length.
    garbage.fill(0xff, 30 + 1, 30 + 1 + garbage.readUInt32LE(18));
    expect(inspectZip(garbage, small)).toEqual({ ok: false, reason: "corrupt" });
  });
});
