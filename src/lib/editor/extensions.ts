import StarterKit from "@tiptap/starter-kit";

/**
 * The single editor schema, shared by the browser editor and the server-side importers,
 * so an imported file produces exactly the structure the editor can display and save.
 * StarterKit v3 already includes underline, link, both list types and headings.
 * Keep in sync with ALLOWED_NODES / ALLOWED_MARKS in lib/documents/content.ts.
 */
export const editorExtensions = [
  StarterKit.configure({
    heading: { levels: [1, 2, 3] },
    link: {
      openOnClick: false,
      autolink: true,
      protocols: ["http", "https", "mailto"],
      defaultProtocol: "https",
    },
  }),
];
