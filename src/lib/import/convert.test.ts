import { readFileSync } from "node:fs";
import path from "node:path";
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { ALLOWED_MARKS, ALLOWED_NODES, documentContentSchema, type DocNode } from "@/lib/documents/content";
import { HttpError } from "@/lib/http";
import {
  HOSTILE_MARKDOWN,
  SAMPLE_MARKDOWN,
  SAMPLE_TEXT,
  buildDocx,
  buildRawZip,
  hostileDocx,
  paragraph,
  run,
  sampleDocx,
} from "../../../tests/fixtures/import/build-fixtures";
import { convertImport, sanitizeImportedHtml } from "./convert";
import { MAX_IMPORT_BYTES } from "./limits";
import { normalizeDocument } from "./normalize";

const FIXTURES = path.resolve(import.meta.dirname, "../../../tests/fixtures/import");
const utf8 = (s: string) => new TextEncoder().encode(s);

function walk(node: DocNode, visit: (n: DocNode) => void) {
  visit(node);
  node.content?.forEach((c) => walk(c, visit));
}
const nodesOf = (doc: DocNode, type: string) => {
  const found: DocNode[] = [];
  walk(doc, (n) => n.type === type && found.push(n));
  return found;
};
const marksOf = (doc: DocNode) => {
  const found: { type: string; attrs?: Record<string, unknown> }[] = [];
  walk(doc, (n) => n.marks?.forEach((m) => found.push(m)));
  return found;
};
const textOf = (node: DocNode): string =>
  node.type === "text" ? (node.text ?? "") : (node.content ?? []).map(textOf).join("");
const textWithMark = (doc: DocNode, mark: string) =>
  nodesOf(doc, "text")
    .filter((t) => t.marks?.some((m) => m.type === mark))
    .map((t) => t.text);

async function expectHttpError(promise: Promise<unknown>, status: number, message?: RegExp) {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(HttpError);
  expect((error as HttpError).status).toBe(status);
  if (message) expect((error as HttpError).message).toMatch(message);
}

/** Everything an imported document must satisfy, whatever the source format. */
function expectSafeDocument(doc: DocNode) {
  expect(documentContentSchema.safeParse(doc).success).toBe(true);
  walk(doc, (n) => {
    expect(ALLOWED_NODES.has(n.type)).toBe(true);
    for (const value of Object.values(n.attrs ?? {})) {
      expect(String(value)).not.toMatch(/javascript:|data:|onerror|<script/i);
    }
    n.marks?.forEach((m) => expect(ALLOWED_MARKS.has(m.type)).toBe(true));
  });
  for (const link of marksOf(doc).filter((m) => m.type === "link")) {
    expect(String(link.attrs?.href)).toMatch(/^(https?:|mailto:)/);
  }
}

describe("plain text import", () => {
  it("splits paragraphs on blank lines and keeps single line breaks", async () => {
    const { title, content, warnings } = await convertImport("Shopping notes.txt", utf8(SAMPLE_TEXT));
    expect(title).toBe("Shopping notes");
    expect(warnings).toEqual([]);
    expect(content).toEqual({
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "Shopping list" },
            { type: "hardBreak" },
            { type: "text", text: "milk" },
            { type: "hardBreak" },
            { type: "text", text: "eggs" },
          ],
        },
        { type: "paragraph", content: [{ type: "text", text: "Second paragraph after a blank line." }] },
      ],
    });
  });

  it("never interprets markup in a .txt file", async () => {
    const { content } = await convertImport("x.txt", utf8("# not a heading\n\n<b>not bold</b> **nor this**"));
    expect(nodesOf(content, "heading")).toHaveLength(0);
    expect(marksOf(content)).toHaveLength(0);
    expect(textOf(content)).toContain("<b>not bold</b> **nor this**");
  });

  it("handles Windows line endings and a byte-order mark", async () => {
    const bytes = new Uint8Array([0xef, 0xbb, 0xbf, ...utf8("one\r\ntwo\r\n\r\nthree")]);
    const { content } = await convertImport("w.txt", bytes);
    expect(content.content).toHaveLength(2);
    expect(textOf(content.content![0])).toBe("onetwo");
    expect(textOf(content)).not.toContain("\uFEFF");
  });

  it("rejects binary content renamed to .txt", async () => {
    const binary = new Uint8Array([0x7f, 0x45, 0x4c, 0x46, 0x02, 0x01, 0x00, 0x00, 0x00]);
    await expectHttpError(convertImport("program.txt", binary), 415, /text file/);
  });

  it("rejects text that isn't valid UTF-8", async () => {
    await expectHttpError(convertImport("latin1.md", new Uint8Array([0x63, 0x61, 0x66, 0xe9])), 415, /UTF-8/);
  });
});

describe("Markdown import", () => {
  it("keeps headings, inline formatting, lists, quotes, code and links", async () => {
    const { title, content, warnings } = await convertImport("notes.md", utf8(SAMPLE_MARKDOWN));
    expectSafeDocument(content);
    expect(title).toBe("Release notes");
    expect(warnings).toEqual([]);

    const headings = nodesOf(content, "heading").map((h) => [h.attrs?.level, textOf(h)]);
    expect(headings).toEqual([
      [1, "Release notes"],
      [2, "Changes"],
      // Deeper headings than the editor supports are kept as H3 rather than lost.
      [3, "A level-four heading"],
    ]);
    expect(textWithMark(content, "bold")).toEqual(["bold"]);
    expect(textWithMark(content, "italic")).toEqual(["italic"]);
    expect(textWithMark(content, "underline")).toEqual(["underlined"]);
    expect(textWithMark(content, "strike")).toEqual(["struck"]);
    expect(textWithMark(content, "code")).toEqual(["inline code"]);

    const bullet = nodesOf(content, "bulletList");
    expect(bullet).toHaveLength(2); // outer list + nested list
    expect(textOf(nodesOf(bullet[1], "listItem")[0])).toBe("Nested item");
    expect(nodesOf(content, "orderedList")[0].content).toHaveLength(2);
    expect(textOf(nodesOf(content, "blockquote")[0])).toBe("A quote worth keeping.");
    expect(nodesOf(content, "codeBlock")[0]).toMatchObject({ attrs: { language: "ts" } });
    expect(textOf(nodesOf(content, "codeBlock")[0])).toBe("const answer = 42;");
    expect(nodesOf(content, "horizontalRule")).toHaveLength(1);
    expect(marksOf(content).filter((m) => m.type === "link").map((m) => m.attrs?.href)).toEqual([
      "https://example.com",
      "mailto:team@example.com",
    ]);
  });

  it("neutralises scripts, event handlers and javascript:/data: links", async () => {
    const { content, warnings } = await convertImport("hostile.md", utf8(HOSTILE_MARKDOWN));
    expectSafeDocument(content);
    // No link survives: both Markdown links and the raw <a> used unsafe schemes.
    expect(marksOf(content).filter((m) => m.type === "link")).toEqual([]);
    // The link text itself is kept so nothing the author wrote silently disappears.
    expect(textOf(content)).toContain("click me");
    // Raw HTML is only ever plain text in a text node, never markup.
    expect(warnings).toContain("HTML tags in the file were imported as plain text, not run.");
    expect(warnings).toContain("1 image was not imported; any alt text was kept as plain text.");
  });

  it("turns tables into readable paragraphs and says so", async () => {
    const md = "| Name | Role |\n|---|---|\n| Alice | Owner |\n";
    const { content, warnings } = await convertImport("t.md", utf8(md));
    expectSafeDocument(content);
    expect(content.content?.map(textOf)).toEqual(["Name | Role", "Alice | Owner"]);
    expect(warnings).toEqual(["1 table was converted to plain paragraphs."]);
  });

  it("accepts the .markdown extension", async () => {
    const { content } = await convertImport("readme.markdown", utf8("**hi**"));
    expect(textWithMark(content, "bold")).toEqual(["hi"]);
  });
});

describe("Word (.docx) import", () => {
  it("keeps headings, bold, italic, underline, strikethrough, lists and links", async () => {
    const { title, content, warnings } = await convertImport("plan.docx", await sampleDocx());
    expectSafeDocument(content);
    expect(title).toBe("Quarterly planning");

    expect(nodesOf(content, "heading").map((h) => [h.attrs?.level, textOf(h)])).toEqual([
      [1, "Quarterly planning"],
      [2, "Goals"],
      [3, "Steps"],
      [3, "Minor heading"], // Word's Heading 4 maps to the editor's deepest level
    ]);
    expect(textWithMark(content, "bold")).toEqual(["bold"]);
    expect(textWithMark(content, "italic")).toEqual(["italic"]);
    expect(textWithMark(content, "underline")).toEqual(["underlined"]);
    expect(textWithMark(content, "strike")).toEqual(["struck"]);

    const bullets = nodesOf(content, "bulletList");
    expect(bullets).toHaveLength(2);
    expect(textOf(bullets[1])).toBe("Nested detail");
    expect(nodesOf(content, "orderedList")[0].content?.map(textOf)).toEqual(["First", "Second"]);
    expect(marksOf(content).filter((m) => m.type === "link")).toEqual([
      { type: "link", attrs: { href: "https://example.com/" } },
    ]);

    // Unsupported content is reported, and table text is kept.
    expect(warnings).toEqual(["1 image was not imported.", "1 table was converted to plain paragraphs."]);
    expect(textOf(content)).toContain("Alice");
  });

  it("drops javascript: and data: hyperlinks and keeps typed markup as inert text", async () => {
    const { content } = await convertImport("hostile.docx", await hostileDocx());
    expectSafeDocument(content);
    expect(marksOf(content).filter((m) => m.type === "link")).toEqual([]);
    expect(textOf(content)).toContain("Click me");
    // Markup the author typed as text stays text; it is never parsed as HTML.
    expect(nodesOf(content, "text").some((t) => t.text === '<script>alert("docx")</script>')).toBe(true);
  });

  it("matches the committed sample fixtures", async () => {
    const sample = await convertImport("sample.docx", readFileSync(path.join(FIXTURES, "sample.docx")));
    expect(sample.title).toBe("Quarterly planning");
    const hostile = await convertImport("hostile.docx", readFileSync(path.join(FIXTURES, "hostile.docx")));
    expectSafeDocument(hostile.content);
  });

  it("rejects a non-zip file renamed to .docx", async () => {
    await expectHttpError(convertImport("evil.docx", utf8("MZ this is really an exe")), 415, /valid \.docx/);
  });

  it("explains that legacy .doc files need re-saving", async () => {
    const ole = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0, 0]);
    await expectHttpError(convertImport("old.docx", ole), 415, /older \.doc/);
  });

  it("rejects a truncated archive", async () => {
    const full = await sampleDocx();
    await expectHttpError(convertImport("cut.docx", full.subarray(0, 200)), 400, /damaged/);
  });

  it("rejects a zip that isn't a Word document", async () => {
    const zip = new JSZip();
    zip.file("hello.txt", "not word");
    const bytes = await zip.generateAsync({ type: "uint8array" });
    await expectHttpError(convertImport("fake.docx", bytes), 400, /couldn't be read/);
  });

  it("refuses archives that expand far beyond a real document (zip bomb)", async () => {
    const zip = new JSZip();
    zip.file("word/document.xml", "0".repeat(70 * 1024 * 1024));
    const bytes = await zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
    expect(bytes.length).toBeLessThan(MAX_IMPORT_BYTES); // small on the wire
    await expectHttpError(convertImport("bomb.docx", bytes), 413, /expands/);
  });

  it("refuses a zip bomb whose headers lie about its size, before mammoth inflates it", async () => {
    // Both headers claim 1000 bytes; the data really inflates to 65 MB (RT-7 in redteam.md).
    const bytes = buildRawZip([{ name: "word/document.xml", data: new Uint8Array(65 * 1024 * 1024), declaredSize: 1000 }]);
    expect(bytes.length).toBeLessThan(MAX_IMPORT_BYTES);
    await expectHttpError(convertImport("lying.docx", bytes), 413, /expands/);
  });

  it("rejects password-protected or oddly compressed archives as unreadable", async () => {
    const bytes = buildRawZip([{ name: "word/document.xml", data: utf8("<w:document/>"), flags: 0x1 }]);
    await expectHttpError(convertImport("locked.docx", bytes), 400, /password-protected/);
  });

  it("imports an empty Word document as an empty page", async () => {
    const { content, title } = await convertImport("Blank.docx", await buildDocx(paragraph(run(""))));
    expect(title).toBe("Blank");
    expect(content).toEqual({ type: "doc", content: [{ type: "paragraph" }] });
  });
});

describe("shared upload rules", () => {
  it("rejects unsupported extensions, including ones that could carry markup", async () => {
    for (const name of ["page.html", "image.svg", "setup.exe", "report.pdf", "noextension"]) {
      await expectHttpError(convertImport(name, utf8("hello")), 415, /\.docx, \.md or \.txt/);
    }
  });

  it("rejects empty files", async () => {
    await expectHttpError(convertImport("empty.txt", new Uint8Array()), 400, /empty/);
  });

  it("rejects files over the size limit", async () => {
    await expectHttpError(convertImport("big.txt", new Uint8Array(MAX_IMPORT_BYTES + 1).fill(0x61)), 413, /up to 4 MB/);
  });

  it("refuses text that won't fit in one document with a clear message", async () => {
    const text = Array.from({ length: 12_000 }, (_, i) => `Paragraph ${i}`).join("\n\n");
    await expectHttpError(convertImport("long.txt", utf8(text)), 413, /more content than one document/);
  });

  it("derives a safe title from the file name", async () => {
    const { title } = await convertImport("../../etc/My\u0007 notes.final.txt", utf8("x"));
    expect(title).toBe("My notes.final");
    const long = await convertImport(`${"a".repeat(300)}.txt`, utf8("x"));
    expect(long.title).toHaveLength(200);
  });
});

describe("sanitizeImportedHtml", () => {
  it("keeps only the allowlisted tags, attributes and URL schemes", () => {
    const { html, tables } = sanitizeImportedHtml(
      '<p onclick="x()" style="color:red">hi</p><img src=x onerror=alert(1)><script>alert(1)</script>' +
        '<a href="javascript:alert(1)">js</a><a href="//evil.example">rel</a><a href="https://ok.example">ok</a>' +
        '<iframe src="https://evil.example"></iframe><h5>deep</h5><table><tr><td>cell</td></tr></table>',
    );
    expect(html).toBe('<p>hi</p><a>js</a><a>rel</a><a href="https://ok.example">ok</a><h3>deep</h3>cell');
    expect(tables).toBe(1);
  });
});

describe("normalizeDocument", () => {
  it("repairs structure the schema would reject and drops unsafe links", () => {
    const doc = normalizeDocument({
      type: "doc",
      content: [
        { type: "text", text: "stray" },
        { type: "paragraph", content: [] },
        { type: "heading", attrs: { level: 6 }, content: [{ type: "text", text: "deep" }] },
        { type: "table", content: [{ type: "paragraph", content: [{ type: "text", text: "cell" }] }] },
        {
          type: "paragraph",
          content: [
            { type: "text", text: "x", marks: [{ type: "link", attrs: { href: "javascript:alert(1)" } }, { type: "bold" }] },
            { type: "image", attrs: { src: "x", onerror: "alert(1)" } },
          ],
        },
        { type: "bulletList", content: [{ type: "listItem", content: [{ type: "bulletList", content: [] }] }] },
      ],
    });
    expect(doc).toEqual({
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "stray" }] },
        { type: "paragraph" },
        { type: "heading", attrs: { level: 3 }, content: [{ type: "text", text: "deep" }] },
        { type: "paragraph", content: [{ type: "text", text: "cell" }] },
        { type: "paragraph", content: [{ type: "text", text: "x", marks: [{ type: "bold" }] }] },
        { type: "bulletList", content: [{ type: "listItem", content: [{ type: "paragraph" }] }] },
      ],
    });
  });
});
