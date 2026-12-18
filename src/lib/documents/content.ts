import { z } from "zod";

/**
 * Server-side contract for stored document content (Tiptap/ProseMirror JSON).
 * The browser editor already enforces a schema, but the API never trusts the client:
 * only the node and mark types the editor supports are accepted, links must be
 * http(s)/mailto, and size and depth are capped.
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

const primitive = z.union([z.string().max(2048), z.number(), z.boolean(), z.null()]);
const attrs = z.record(z.string(), primitive).optional();

const mark = z
  .object({ type: z.string(), attrs })
  .refine((m) => ALLOWED_MARKS.has(m.type), { message: "Unsupported formatting in document." })
  .refine((m) => m.type !== "link" || isSafeHref(m.attrs?.href), { message: "Links must use http, https or mailto." });

export type DocNode = {
  type: string;
  attrs?: Record<string, string | number | boolean | null>;
  content?: DocNode[];
  marks?: { type: string; attrs?: Record<string, string | number | boolean | null> }[];
  text?: string;
};

const node: z.ZodType<DocNode> = z.lazy(() =>
  z
    .object({
      type: z.string(),
      attrs,
      content: z.array(node).max(10_000).optional(),
      marks: z.array(mark).max(20).optional(),
      text: z.string().max(100_000).optional(),
    })
    .refine((n) => ALLOWED_NODES.has(n.type), { message: "Unsupported block in document." }),
);

export const documentContentSchema = node
  .refine((n) => n.type === "doc", { message: "Content must be a document." })
  .refine((n) => depth(n) <= MAX_DEPTH, { message: "Document is nested too deeply." })
  .refine((n) => JSON.stringify(n).length <= MAX_CONTENT_BYTES, { message: "Document is too large (max 1 MB)." });

export function isSafeHref(href: unknown): boolean {
  if (typeof href !== "string") return false;
  try {
    const url = new URL(href);
    return ["http:", "https:", "mailto:"].includes(url.protocol);
  } catch {
    return false;
  }
}

function depth(n: DocNode): number {
  return 1 + Math.max(0, ...(n.content ?? []).map(depth));
}

export const EMPTY_DOCUMENT: DocNode = { type: "doc", content: [{ type: "paragraph" }] };

export const titleSchema = z
  .string()
  .trim()
  .min(1, "Title can't be empty.")
  .max(200, "Title must be 200 characters or fewer.");
