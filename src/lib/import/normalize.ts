import { ALLOWED_MARKS, isSafeHref, type DocNode } from "@/lib/documents/content";

/**
 * Turns whatever a converter produced into a document the editor schema accepts.
 *
 * generateJSON already parses through the ProseMirror schema, but the Markdown parser
 * builds JSON directly from tokens and can emit things the schema would reject: inline
 * text at the top level, an image's alt text where a block belongs, an empty `content: []`,
 * or a `javascript:` link. Rather than trusting either converter, every import goes
 * through this one pass, which keeps only known nodes, marks and attributes, unwraps
 * anything unknown (so its text survives), and drops unsafe links but keeps their text.
 */

type Json = { type?: unknown; attrs?: unknown; content?: unknown; marks?: unknown; text?: unknown };
type Mark = NonNullable<DocNode["marks"]>[number];

/** Comfortably under the 100k-character limit the content schema puts on a single text node. */
const MAX_TEXT_CHUNK = 50_000;

const INLINE_TYPES = new Set(["text", "hardBreak"]);

export function normalizeDocument(input: unknown): DocNode {
  const root = asJson(input);
  const blocks = normalizeBlocks(root?.type === "doc" ? children(root) : [input]);
  return { type: "doc", content: blocks.length ? blocks : [{ type: "paragraph" }] };
}

function normalizeBlocks(nodes: unknown[]): DocNode[] {
  const out: DocNode[] = [];
  let pendingInline: unknown[] = [];

  // Loose inline content between blocks (for example a bare image alt text) is gathered
  // into one paragraph instead of being dropped or making the document invalid.
  const flushInline = () => {
    const inline = normalizeInline(pendingInline);
    if (inline.length) out.push({ type: "paragraph", content: inline });
    pendingInline = [];
  };

  for (const raw of nodes) {
    const node = asJson(raw);
    if (!node) continue;
    if (typeof node.type === "string" && INLINE_TYPES.has(node.type)) {
      pendingInline.push(node);
      continue;
    }
    flushInline();
    out.push(...normalizeBlock(node));
  }
  flushInline();
  return out;
}

function normalizeBlock(node: Json): DocNode[] {
  switch (node.type) {
    case "paragraph":
      return [withContent({ type: "paragraph" }, normalizeInline(children(node)))];
    case "heading": {
      const level = clampLevel(attr(node, "level"));
      return [withContent({ type: "heading", attrs: { level } }, normalizeInline(children(node)))];
    }
    case "bulletList":
    case "orderedList": {
      const items = children(node).flatMap((child) => normalizeListItem(child));
      if (!items.length) return [];
      const start = attr(node, "start");
      const attrs = node.type === "orderedList" && typeof start === "number" && start > 1 ? { start: Math.floor(start) } : undefined;
      return [{ type: node.type, ...(attrs ? { attrs } : {}), content: items }];
    }
    case "listItem":
      // A list item outside a list: keep its text as ordinary blocks.
      return normalizeBlocks(children(node));
    case "blockquote": {
      const inner = normalizeBlocks(children(node));
      return [{ type: "blockquote", content: inner.length ? inner : [{ type: "paragraph" }] }];
    }
    case "codeBlock": {
      const text = plainText(node);
      const language = attr(node, "language");
      const safeLanguage = typeof language === "string" && /^[\w#+.-]{1,32}$/.test(language) ? language : null;
      return [
        withContent(
          { type: "codeBlock", ...(safeLanguage ? { attrs: { language: safeLanguage } } : {}) },
          splitText(text).map((t) => ({ type: "text", text: t })),
        ),
      ];
    }
    case "horizontalRule":
      return [{ type: "horizontalRule" }];
    default:
      // Unknown block (table, image, task list, nested doc...): keep whatever text it holds.
      return normalizeBlocks(children(node));
  }
}

function normalizeListItem(raw: unknown): DocNode[] {
  const node = asJson(raw);
  if (!node) return [];
  const blocks = normalizeBlocks(node.type === "listItem" ? children(node) : [node]);
  // The schema requires a list item to start with a paragraph.
  if (blocks[0]?.type !== "paragraph") blocks.unshift({ type: "paragraph" });
  return [{ type: "listItem", content: blocks }];
}

function normalizeInline(nodes: unknown[]): DocNode[] {
  const out: DocNode[] = [];
  for (const raw of nodes) {
    const node = asJson(raw);
    if (!node) continue;
    if (node.type === "hardBreak") {
      out.push({ type: "hardBreak" });
    } else if (node.type === "text") {
      // A newline inside Markdown paragraph text is a soft break, which renders as a space.
      const text = typeof node.text === "string" ? node.text.replace(/\r?\n/g, " ") : "";
      const marks = normalizeMarks(node.marks);
      for (const chunk of splitText(text)) {
        out.push(marks.length ? { type: "text", text: chunk, marks } : { type: "text", text: chunk });
      }
    } else {
      // Unknown inline node, or a block where only inline content may go: keep its text.
      out.push(...normalizeInline(children(node)));
    }
  }
  return out;
}

function normalizeMarks(raw: unknown): Mark[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const marks: Mark[] = [];
  for (const item of raw) {
    const mark = asJson(item);
    if (!mark || typeof mark.type !== "string" || !ALLOWED_MARKS.has(mark.type) || seen.has(mark.type)) continue;
    if (mark.type === "link") {
      const href = attr(mark, "href");
      // Unsafe or oversized links lose the link, never the words.
      if (!isSafeHref(href) || (href as string).length > 2048) continue;
      marks.push({ type: "link", attrs: { href: href as string } });
    } else {
      marks.push({ type: mark.type });
    }
    seen.add(mark.type);
  }
  return marks;
}

function splitText(text: string): string[] {
  if (!text) return [];
  const chunks: string[] = [];
  let i = 0;
  while (i < text.length) {
    let end = Math.min(i + MAX_TEXT_CHUNK, text.length);
    // Don't cut a surrogate pair (emoji and other astral characters) in half.
    if (end < text.length && /[\uD800-\uDBFF]/.test(text[end - 1])) end -= 1;
    chunks.push(text.slice(i, end));
    i = end;
  }
  return chunks;
}

function plainText(node: Json): string {
  if (node.type === "text") return typeof node.text === "string" ? node.text : "";
  if (node.type === "hardBreak") return "\n";
  return children(node)
    .map((child) => {
      const c = asJson(child);
      return c ? plainText(c) : "";
    })
    .join("");
}

function withContent(node: DocNode, content: DocNode[]): DocNode {
  return content.length ? { ...node, content } : node;
}

function clampLevel(level: unknown): number {
  const n = typeof level === "number" ? Math.floor(level) : 1;
  return Math.min(3, Math.max(1, n));
}

function asJson(value: unknown): Json | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Json) : null;
}

function children(node: Json): unknown[] {
  return Array.isArray(node.content) ? node.content : [];
}

function attr(node: Json, name: string): unknown {
  const attrs = asJson(node.attrs);
  return attrs ? (attrs as Record<string, unknown>)[name] : undefined;
}
