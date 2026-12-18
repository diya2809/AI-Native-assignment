import { z } from "zod";

/**
 * Server-side contract for stored document content (Tiptap/ProseMirror JSON).
 *
 * The browser editor enforces a schema too, but the API never trusts the client. Content is
 * rebuilt from scratch here rather than checked and passed through:
 *  - only node and mark types the editor supports are accepted;
 *  - each type keeps only the attributes it legitimately has (a link keeps only a safe
 *    `href`, so no `style`, `class`, `rel` or `target` games); everything else is dropped;
 *  - size, node count and depth are capped, with depth checked before any recursion so a
 *    deeply nested payload can't exhaust the stack.
 */
export const ALLOWED_NODES = new Set([
  "doc",
  "paragraph",
  "text",
  "heading",
  "bulletList",
  "orderedList",
  "listItem",
  "blockquote",
  "codeBlock",
  "horizontalRule",
  "hardBreak",
]);

export const ALLOWED_MARKS = new Set(["bold", "italic", "underline", "strike", "code", "link"]);

export const MAX_CONTENT_BYTES = 1_000_000;
const MAX_DEPTH = 40;
const MAX_NODES = 50_000;
const MAX_TEXT = 100_000;
const MAX_MARKS = 20;
const MAX_CHILDREN = 10_000;

type Attrs = Record<string, string | number | boolean | null>;

export type DocNode = {
  type: string;
  attrs?: Attrs;
  content?: DocNode[];
  marks?: { type: string; attrs?: Attrs }[];
  text?: string;
};

class InvalidContent extends Error {}

const ORDERED_LIST_TYPES = new Set(["1", "a", "A", "i", "I"]);

/** Per-type attribute allowlist. Returns only the attributes that type may carry. */
function cleanNodeAttrs(type: string, attrs: unknown): Attrs | undefined {
  const a = isRecord(attrs) ? attrs : {};
  switch (type) {
    case "heading": {
      const level = a.level;
      if (level !== 1 && level !== 2 && level !== 3) throw new InvalidContent("Headings must be level 1, 2 or 3.");
      return { level };
    }
    case "orderedList": {
      const start = Number.isInteger(a.start) && (a.start as number) >= 0 && (a.start as number) <= 1_000_000 ? a.start : 1;
      const out: Attrs = { start: start as number };
      if (typeof a.type === "string" && ORDERED_LIST_TYPES.has(a.type)) out.type = a.type;
      return out;
    }
    case "codeBlock":
      return typeof a.language === "string" && /^[\w+#.-]{1,32}$/.test(a.language) ? { language: a.language } : undefined;
    default:
      return undefined;
  }
}

function cleanMarks(marks: unknown): DocNode["marks"] {
  if (marks === undefined) return undefined;
  if (!Array.isArray(marks) || marks.length > MAX_MARKS) throw new InvalidContent("Invalid formatting in document.");
  return marks.map((m) => {
    if (!isRecord(m) || typeof m.type !== "string" || !ALLOWED_MARKS.has(m.type)) {
      throw new InvalidContent("Unsupported formatting in document.");
    }
    if (m.type !== "link") return { type: m.type };
    const href = isRecord(m.attrs) ? m.attrs.href : undefined;
    if (!isSafeHref(href)) throw new InvalidContent("Links must use http, https or mailto.");
    return { type: "link", attrs: { href: href as string } };
  });
}

function cleanNode(value: unknown, counter: { nodes: number }): DocNode {
  if (++counter.nodes > MAX_NODES) throw new InvalidContent("Document is too large.");
  if (!isRecord(value) || typeof value.type !== "string" || !ALLOWED_NODES.has(value.type)) {
    throw new InvalidContent("Unsupported block in document.");
  }
  const type = value.type;
  const out: DocNode = { type };

  if (type === "text") {
    if (typeof value.text !== "string" || value.text.length === 0) throw new InvalidContent("Text must not be empty.");
    if (value.text.length > MAX_TEXT) throw new InvalidContent("A text block is too long.");
    // Postgres can't store NUL in text or jsonb; drop it rather than fail the save.
    out.text = value.text.replaceAll("\u0000", "");
    const marks = cleanMarks(value.marks);
    if (marks?.length) out.marks = marks;
    return out;
  }

  const attrs = cleanNodeAttrs(type, value.attrs);
  if (attrs) out.attrs = attrs;
  if (value.content !== undefined) {
    if (!Array.isArray(value.content)) throw new InvalidContent("Invalid document structure.");
    if (value.content.length > MAX_CHILDREN) throw new InvalidContent("Document is too large (too many blocks).");
    out.content = value.content.map((child) => cleanNode(child, counter));
  }
  return out;
}

/** Depth without recursion, so a hostile 100,000-level payload is rejected cheaply. */
function exceedsDepth(root: unknown, max: number): boolean {
  const stack: [unknown, number][] = [[root, 1]];
  while (stack.length) {
    const [value, d] = stack.pop()!;
    if (d > max) return true;
    if (isRecord(value) && Array.isArray(value.content)) {
      for (const child of value.content) stack.push([child, d + 1]);
    }
  }
  return false;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** Validates and rebuilds document content. Throws a ZodError (→ 400) with a readable message. */
export const documentContentSchema = z.unknown().transform((value, ctx): DocNode => {
  try {
    if (!isRecord(value) || value.type !== "doc") throw new InvalidContent("Content must be a document.");
    if (exceedsDepth(value, MAX_DEPTH)) throw new InvalidContent("Document is nested too deeply.");
    const doc = cleanNode(value, { nodes: 0 });
    if (JSON.stringify(doc).length > MAX_CONTENT_BYTES) throw new InvalidContent("Document is too large (max 1 MB).");
    return doc;
  } catch (error) {
    if (!(error instanceof InvalidContent)) throw error;
    ctx.addIssue({ code: "custom", message: error.message });
    return z.NEVER;
  }
});

export function isSafeHref(href: unknown): boolean {
  if (typeof href !== "string" || href.length > 2048) return false;
  try {
    const url = new URL(href);
    return ["http:", "https:", "mailto:"].includes(url.protocol);
  } catch {
    return false;
  }
}

export const EMPTY_DOCUMENT: DocNode = { type: "doc", content: [{ type: "paragraph" }] };

export const titleSchema = z
  .string()
  .transform((t) => t.replaceAll("\u0000", "").trim())
  .pipe(z.string().min(1, "Title can't be empty.").max(200, "Title must be 200 characters or fewer."));
