import { getSchema } from "@tiptap/core";
import { describe, expect, it } from "vitest";
import { editorExtensions } from "@/lib/editor/extensions";
import { ALLOWED_MARKS, ALLOWED_NODES, documentContentSchema } from "./content";

const doc = (...content: unknown[]) => ({ type: "doc", content });
const text = (t: string, marks?: unknown[]) => ({ type: "text", text: t, ...(marks ? { marks } : {}) });
const link = (href: string) => doc({ type: "paragraph", content: [text("x", [{ type: "link", attrs: { href } }])] });

describe("documentContentSchema", () => {
  it("accepts everything the editor toolbar can produce", () => {
    const content = doc(
      { type: "heading", attrs: { level: 1 }, content: [text("Title")] },
      { type: "paragraph", content: [text("b", [{ type: "bold" }, { type: "italic" }, { type: "underline" }])] },
      { type: "bulletList", content: [{ type: "listItem", content: [{ type: "paragraph", content: [text("a")] }] }] },
      { type: "orderedList", attrs: { start: 1 }, content: [{ type: "listItem", content: [{ type: "paragraph" }] }] },
      { type: "blockquote", content: [{ type: "paragraph", content: [text("q")] }] },
    );
    expect(documentContentSchema.safeParse(content).success).toBe(true);
    expect(documentContentSchema.safeParse(link("https://ajaia.test/a")).success).toBe(true);
    expect(documentContentSchema.safeParse(link("mailto:bob@ajaia.test")).success).toBe(true);
  });

  it.each(["javascript:alert(1)", "JaVaScRiPt:alert(1)", "data:text/html,<script>alert(1)</script>", "vbscript:x", "not a url"])(
    "rejects unsafe link %s",
    (href) => {
      expect(documentContentSchema.safeParse(link(href)).success).toBe(false);
    },
  );

  it("rejects node and mark types the editor doesn't support", () => {
    expect(documentContentSchema.safeParse(doc({ type: "iframe", attrs: { src: "https://evil.test" } })).success).toBe(false);
    expect(documentContentSchema.safeParse(doc({ type: "paragraph", content: [text("x", [{ type: "script" }])] })).success).toBe(false);
  });

  it("rejects non-documents, nested objects in attrs, oversized and deeply nested content", () => {
    expect(documentContentSchema.safeParse({ type: "paragraph" }).success).toBe(false);
    expect(documentContentSchema.safeParse(doc({ type: "heading", attrs: { level: { evil: true } } })).success).toBe(false);
    expect(documentContentSchema.safeParse(doc({ type: "paragraph", content: [text("x".repeat(100_001))] })).success).toBe(false);

    let deep: Record<string, unknown> = { type: "paragraph" };
    for (let i = 0; i < 50; i++) deep = { type: "blockquote", content: [deep] };
    expect(documentContentSchema.safeParse(doc(deep)).success).toBe(false);
  });

  // The allowlist and the editor schema are maintained side by side; this keeps them honest.
  it("allows exactly the node and mark types the editor schema defines", () => {
    const schema = getSchema(editorExtensions);
    expect(new Set(Object.keys(schema.nodes))).toEqual(ALLOWED_NODES);
    expect(new Set(Object.keys(schema.marks))).toEqual(ALLOWED_MARKS);
  });
});
