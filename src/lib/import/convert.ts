import "server-only";
import { generateJSON } from "@tiptap/html/server";
import { MarkdownManager } from "@tiptap/markdown";
import mammoth from "mammoth";
import sanitizeHtml from "sanitize-html";
import { documentContentSchema, type DocNode } from "@/lib/documents/content";
import { editorExtensions } from "@/lib/editor/extensions";
import { HttpError } from "@/lib/http";
import { MAX_IMPORT_BYTES, formatBytes, formatForFileName, type ImportFormat } from "./limits";
import { normalizeDocument } from "./normalize";
import { hasZipSignature, inspectZip } from "./zip";

/**
 * Converts an uploaded file into editor JSON. The output is always built with the same
 * Tiptap extensions the editor uses, then normalised and validated against the stored
 * content schema, so an import can never produce something the editor (or another
 * user opening a shared document) would choke on or execute.
 */

export type ImportResult = { title: string; content: DocNode; warnings: string[] };

export async function convertImport(fileName: string, bytes: Uint8Array): Promise<ImportResult> {
  const format = formatForFileName(fileName);
  if (!format) {
    throw new HttpError(415, "unsupported_file_type", "That file type isn't supported. Import a .docx, .md or .txt file.");
  }
  if (bytes.length === 0) throw new HttpError(400, "empty_file", "That file is empty.");
  if (bytes.length > MAX_IMPORT_BYTES) throw fileTooLarge(bytes.length);

  const converted = format === "docx" ? await convertDocx(bytes) : convertTextual(format, decodeText(bytes));

  const parsed = documentContentSchema.safeParse(converted.content);
  if (!parsed.success) {
    const tooBig = parsed.error.issues.some((i) => i.code === "too_big" || /too large/i.test(i.message));
    throw tooBig
      ? new HttpError(413, "content_too_large", "This file has more content than one document can hold (about 1 MB of text).")
      : new HttpError(422, "unconvertible_file", parsed.error.issues[0]?.message ?? "This file couldn't be turned into a document.");
  }

  return {
    title: pickTitle(fileName, format, parsed.data),
    content: parsed.data,
    warnings: converted.warnings,
  };
}

// ---------------------------------------------------------------------------
// Plain text and Markdown

function decodeText(bytes: Uint8Array): string {
  // Real text files never contain NUL bytes; binaries (and UTF-16 files) almost always do.
  if (bytes.includes(0)) {
    throw new HttpError(415, "invalid_file", "This doesn't look like a text file. Only UTF-8 .txt and .md files can be imported.");
  }
  try {
    // `fatal` makes invalid UTF-8 an error instead of silently inserting U+FFFD, and the
    // decoder strips a leading byte-order mark by default.
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new HttpError(415, "invalid_file", "This file isn't UTF-8 text. Save it as UTF-8 and try again.");
  }
}

function convertTextual(format: Exclude<ImportFormat, "docx">, text: string): { content: DocNode; warnings: string[] } {
  return format === "text" ? { content: textToDocument(text), warnings: [] } : markdownToDocument(text);
}

/**
 * Plain text is never interpreted: blank lines separate paragraphs and single line
 * breaks stay as line breaks, which is how the file looked in a text editor.
 */
export function textToDocument(text: string): DocNode {
  const paragraphs = text
    .replace(/\r\n?/g, "\n")
    .split(/\n[ \t]*\n/)
    .map((p) => p.replace(/^\n+|\n+$/g, ""))
    .filter((p) => p.trim().length > 0)
    .map((p): DocNode => {
      const content: DocNode[] = [];
      p.split("\n").forEach((line, i) => {
        if (i > 0) content.push({ type: "hardBreak" });
        if (line) content.push({ type: "text", text: line });
      });
      return { type: "paragraph", content };
    });
  return normalizeDocument({ type: "doc", content: paragraphs });
}

// Built lazily and reused: the manager registers its tokenizers on its marked instance,
// so creating one per request would be wasted work.
let markdownManager: MarkdownManager | null = null;
const getMarkdownManager = () => (markdownManager ??= new MarkdownManager({ extensions: editorExtensions }));

type MdToken = { type: string; raw: string; text?: string; depth?: number; header?: { text: string }[]; rows?: { text: string }[][] };

/**
 * Markdown goes through @tiptap/markdown so it maps onto exactly the editor's nodes and
 * marks. On the server that parser keeps embedded HTML as literal text (there is no DOM
 * to interpret it with), which is the safe outcome; I only add a warning so it isn't a
 * surprise. Two things the editor can't represent are rewritten before parsing so their
 * content isn't silently lost: headings deeper than H3 become H3, and tables become one
 * paragraph per row.
 */
export function markdownToDocument(markdown: string): { content: DocNode; warnings: string[] } {
  const manager = getMarkdownManager();
  const marked = manager.instance;
  const tokens = marked.lexer(markdown) as unknown as MdToken[];

  let images = 0;
  let tables = 0;
  let html = 0;
  marked.walkTokens(tokens as never, (token) => {
    const t = token as unknown as MdToken;
    if (t.type === "image") images++;
    else if (t.type === "table") tables++;
    else if (t.type === "html" && t.raw.trim()) html++;
  });

  let source = markdown;
  // Rewriting from tokens is only safe when they reproduce the source exactly.
  if (tokens.map((t) => t.raw).join("") === markdown) {
    source = tokens
      .map((t) => {
        if (t.type === "heading" && (t.depth ?? 0) > 3) return t.raw.replace(/^( {0,3})#{4,6}/, "$1###");
        if (t.type === "table") {
          const rows = [t.header ?? [], ...(t.rows ?? [])];
          // Keep the table's own trailing newlines so spacing around it doesn't change.
          return rows.map((cells) => cells.map((c) => c.text).join(" | ")).join("\n\n") + (t.raw.match(/\n*$/)?.[0] ?? "");
        }
        return t.raw;
      })
      .join("");
  }

  const content = normalizeDocument(manager.parse(source));
  const warnings: string[] = [];
  if (images) warnings.push(`${plural(images, "image was", "images were")} not imported; any alt text was kept as plain text.`);
  if (tables) warnings.push(`${plural(tables, "table was", "tables were")} converted to plain paragraphs.`);
  if (html) warnings.push("HTML tags in the file were imported as plain text, not run.");
  return { content, warnings };
}

// ---------------------------------------------------------------------------
// Word (.docx)

const OLE_SIGNATURE = [0xd0, 0xcf, 0x11, 0xe0]; // legacy .doc / other Office binary formats

async function convertDocx(bytes: Uint8Array): Promise<{ content: DocNode; warnings: string[] }> {
  if (!hasZipSignature(bytes)) {
    const isLegacyDoc = OLE_SIGNATURE.every((b, i) => bytes[i] === b);
    throw new HttpError(
      415,
      "invalid_file",
      isLegacyDoc
        ? "This looks like an older .doc file. Open it in Word or Google Docs, save it as .docx, then import it."
        : "This file isn't a valid .docx document.",
    );
  }
  const zip = inspectZip(bytes);
  if (!zip.ok) {
    if (zip.reason === "too_large" || zip.reason === "too_many_entries") {
      throw new HttpError(413, "file_too_large", "This document expands to far more data than a normal Word file, so it wasn't imported.");
    }
    if (zip.reason === "unsupported") {
      throw new HttpError(400, "unreadable_file", "This .docx file is password-protected or uses a compression format that can't be read.");
    }
    throw new HttpError(400, "unreadable_file", "This .docx file is damaged and couldn't be read.");
  }

  let images = 0;
  let html: string;
  try {
    const result = await mammoth.convertToHtml(
      { buffer: Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength) },
      {
        // mammoth ignores underline by default; the editor supports it, so keep it.
        styleMap: ["u => u"],
        // Never follow links to files outside the upload (mammoth's default, stated explicitly).
        externalFileAccess: false,
        // Images aren't supported in the editor; count them without decoding the bytes.
        convertImage: mammoth.images.imgElement(async () => {
          images++;
          return { src: "" };
        }),
      },
    );
    html = result.value;
  } catch {
    throw new HttpError(400, "unreadable_file", "This Word document couldn't be read. It may be damaged or password-protected.");
  }

  const { html: clean, tables } = sanitizeImportedHtml(html);
  const content = normalizeDocument(generateJSON(clean, editorExtensions));
  const warnings: string[] = [];
  if (images) warnings.push(`${plural(images, "image was", "images were")} not imported.`);
  if (tables) warnings.push(`${plural(tables, "table was", "tables were")} converted to plain paragraphs.`);
  return { content, warnings };
}

/**
 * Strict allowlist applied to converter HTML before it reaches the editor schema. The
 * schema would already ignore unknown tags, but sanitizing first means event handlers,
 * scripts and dangerous URLs never even reach the HTML parser.
 */
export function sanitizeImportedHtml(html: string): { html: string; tables: number } {
  let tables = 0;
  const clean = sanitizeHtml(html, {
    allowedTags: ["p", "h1", "h2", "h3", "strong", "b", "em", "i", "u", "s", "del", "strike", "ul", "ol", "li", "blockquote", "pre", "code", "a", "br", "hr"],
    allowedAttributes: { a: ["href"], ol: ["start"] },
    allowedSchemes: ["http", "https", "mailto"],
    allowedSchemesByTag: {},
    allowProtocolRelative: false,
    // The editor has three heading levels; deeper headings keep their emphasis as H3.
    transformTags: { h4: "h3", h5: "h3", h6: "h3" },
    // Dropped tags keep their text (so table cells survive), except these, whose
    // content is code or markup rather than prose.
    disallowedTagsMode: "discard",
    nonTextTags: ["script", "style", "textarea", "option", "noscript", "title", "svg", "math", "iframe", "object"],
    onOpenTag: (name) => {
      if (name === "table") tables++;
    },
  });
  return { html: clean, tables };
}

// ---------------------------------------------------------------------------

function pickTitle(fileName: string, format: ImportFormat, content: DocNode): string {
  // A document that opens with a top-level heading is almost always titled by it.
  const first = content.content?.[0];
  if (format !== "text" && first?.type === "heading" && first.attrs?.level === 1) {
    const heading = cleanTitle(textOf(first));
    if (heading) return heading;
  }
  const base = (fileName.split(/[\\/]/).pop() ?? "").replace(/\.[^.]+$/, "");
  return cleanTitle(base) || "Imported document";
}

function cleanTitle(value: string): string {
  return value.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 200).trim();
}

function textOf(node: DocNode): string {
  if (node.type === "text") return node.text ?? "";
  if (node.type === "hardBreak") return " ";
  return (node.content ?? []).map(textOf).join("");
}

function plural(count: number, one: string, many: string) {
  return `${count} ${count === 1 ? one : many}`;
}

/** `size` is omitted when the upload was cut off mid-stream and its real size is unknown. */
export function fileTooLarge(size?: number) {
  const limit = `Files up to ${formatBytes(MAX_IMPORT_BYTES)} can be imported.`;
  return new HttpError(413, "file_too_large", size ? `That file is ${formatBytes(size)}. ${limit}` : `That file is too large. ${limit}`);
}
