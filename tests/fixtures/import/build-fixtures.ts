/**
 * Builds small, deterministic .docx files for the import tests.
 *
 * A .docx is just a zip of WordprocessingML parts, so instead of committing opaque
 * binaries produced by some editor I can't reproduce, I write the XML by hand here.
 * Only the parts mammoth actually reads are included: content types, relationships,
 * the main document, styles (so "Heading 1" is recognised) and numbering (so list
 * paragraphs become real bullet/ordered lists).
 *
 * Run `node tests/fixtures/import/build-fixtures.ts` to regenerate the committed
 * sample files next to this script (useful for trying the importer by hand in the UI).
 */
import { writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import JSZip from "jszip";

const W_NS =
  'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" ' +
  'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ' +
  'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" ' +
  'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ' +
  'xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';

const escapeXml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

type RunStyle = { b?: boolean; i?: boolean; u?: boolean; strike?: boolean };

export function run(text: string, style: RunStyle = {}) {
  const props = [
    style.b ? "<w:b/>" : "",
    style.i ? "<w:i/>" : "",
    style.u ? '<w:u w:val="single"/>' : "",
    style.strike ? "<w:strike/>" : "",
  ].join("");
  return `<w:r>${props ? `<w:rPr>${props}</w:rPr>` : ""}<w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r>`;
}

export function paragraph(runs: string | string[], opts: { style?: string; list?: { numId: number; level?: number } } = {}) {
  const pPr = [
    opts.style ? `<w:pStyle w:val="${opts.style}"/>` : "",
    opts.list ? `<w:numPr><w:ilvl w:val="${opts.list.level ?? 0}"/><w:numId w:val="${opts.list.numId}"/></w:numPr>` : "",
  ].join("");
  const body = Array.isArray(runs) ? runs.join("") : runs;
  return `<w:p>${pPr ? `<w:pPr>${pPr}</w:pPr>` : ""}${body}</w:p>`;
}

/** A hyperlink run; `relId` must match a link passed to buildDocx. */
export function hyperlink(relId: string, text: string) {
  return `<w:hyperlink r:id="${relId}">${run(text)}</w:hyperlink>`;
}

/** An inline picture referencing the embedded image relationship "rIdImg1". */
export function image() {
  return (
    '<w:r><w:drawing><wp:inline><wp:extent cx="9525" cy="9525"/><wp:docPr id="1" name="Picture 1" descr="a pixel"/>' +
    '<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic>' +
    '<pic:nvPicPr><pic:cNvPr id="1" name="pixel.png"/><pic:cNvPicPr/></pic:nvPicPr>' +
    '<pic:blipFill><a:blip r:embed="rIdImg1"/></pic:blipFill><pic:spPr/></pic:pic></a:graphicData></a:graphic>' +
    "</wp:inline></w:drawing></w:r>"
  );
}

export function table(rows: string[][]) {
  const tr = rows
    .map((cells) => `<w:tr>${cells.map((c) => `<w:tc>${paragraph(run(c))}</w:tc>`).join("")}</w:tr>`)
    .join("");
  return `<w:tbl>${tr}</w:tbl>`;
}

// 1x1 transparent PNG.
const PIXEL_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
  "base64",
);

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles ${W_NS}>${[1, 2, 3, 4]
  .map((n) => `<w:style w:type="paragraph" w:styleId="Heading${n}"><w:name w:val="heading ${n}"/></w:style>`)
  .join("")}</w:styles>`;

// numId 1 = bullets, numId 2 = decimal numbers.
const NUMBERING = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:numbering ${W_NS}>
<w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:numFmt w:val="bullet"/></w:lvl><w:lvl w:ilvl="1"><w:numFmt w:val="bullet"/></w:lvl></w:abstractNum>
<w:abstractNum w:abstractNumId="1"><w:lvl w:ilvl="0"><w:numFmt w:val="decimal"/></w:lvl></w:abstractNum>
<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>
<w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num>
</w:numbering>`;

export async function buildDocx(bodyXml: string, links: Record<string, string> = {}): Promise<Buffer> {
  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Default Extension="png" ContentType="image/png"/>
<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
<Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>
</Types>`,
  );
  zip.file(
    "_rels/.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`,
  );
  const linkRels = Object.entries(links)
    .map(
      ([id, target]) =>
        `<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${escapeXml(target)}" TargetMode="External"/>`,
    )
    .join("");
  zip.file(
    "word/_rels/document.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
<Relationship Id="rIdNumbering" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/>
<Relationship Id="rIdImg1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image1.png"/>
${linkRels}
</Relationships>`,
  );
  zip.file("word/styles.xml", STYLES);
  zip.file("word/numbering.xml", NUMBERING);
  zip.file("word/media/image1.png", PIXEL_PNG);
  zip.file(
    "word/document.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document ${W_NS}><w:body>${bodyXml}</w:body></w:document>`,
  );
  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}

/** A realistic "meeting notes" document exercising every formatting feature the editor keeps. */
export function sampleDocx() {
  return buildDocx(
    [
      paragraph(run("Quarterly planning"), { style: "Heading1" }),
      paragraph([run("This is "), run("bold", { b: true }), run(", "), run("italic", { i: true }), run(", "), run("underlined", { u: true }), run(" and "), run("struck", { strike: true }), run(" text.")]),
      paragraph(run("Goals"), { style: "Heading2" }),
      paragraph(run("Ship the editor"), { list: { numId: 1 } }),
      paragraph(run("Nested detail"), { list: { numId: 1, level: 1 } }),
      paragraph(run("Write the docs"), { list: { numId: 1 } }),
      paragraph(run("Steps"), { style: "Heading3" }),
      paragraph(run("First"), { list: { numId: 2 } }),
      paragraph(run("Second"), { list: { numId: 2 } }),
      paragraph(run("Minor heading"), { style: "Heading4" }),
      paragraph([run("See "), hyperlink("rIdL1", "the site"), run(" for more.")]),
      paragraph([run("A picture: "), image()]),
      table([
        ["Owner", "Task"],
        ["Alice", "Editor"],
      ]),
    ].join(""),
    { rIdL1: "https://example.com/" },
  );
}

/** Hostile content: markup typed as text, a javascript: hyperlink and a data: link. */
export function hostileDocx() {
  return buildDocx(
    [
      paragraph(run('<script>alert("docx")</script>')),
      paragraph(run('<img src=x onerror="alert(1)">')),
      paragraph([run("Click "), hyperlink("rIdBad", "me")]),
      paragraph([run("Or "), hyperlink("rIdData", "this")]),
    ].join(""),
    { rIdBad: "javascript:alert(document.cookie)", rIdData: "data:text/html,<script>alert(1)</script>" },
  );
}

export const SAMPLE_MARKDOWN = `# Release notes

Some **bold**, *italic*, <u>underlined</u>, ~~struck~~ and \`inline code\`.

## Changes

- First item
- Second item
  - Nested item

1. One
2. Two

> A quote worth keeping.

\`\`\`ts
const answer = 42;
\`\`\`

---

#### A level-four heading

Visit [the site](https://example.com) or [email us](mailto:team@example.com).
`;

export const HOSTILE_MARKDOWN = `# Hostile

<script>alert("md")</script>

Inline <img src=x onerror="alert(1)"> image tag.

[click me](javascript:alert(1)) and [data](data:text/html;base64,PHNjcmlwdD4=)

<a href="javascript:alert(2)">raw anchor</a>

![tracker](https://evil.example/pixel.png)
`;

export const SAMPLE_TEXT = `Shopping list
milk
eggs

Second paragraph after a blank line.
`;

// Write the sample files when run directly (not when imported by the tests).
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dir = path.dirname(fileURLToPath(import.meta.url));
  writeFileSync(path.join(dir, "sample.docx"), await sampleDocx());
  writeFileSync(path.join(dir, "hostile.docx"), await hostileDocx());
  writeFileSync(path.join(dir, "sample.md"), SAMPLE_MARKDOWN);
  writeFileSync(path.join(dir, "hostile.md"), HOSTILE_MARKDOWN);
  writeFileSync(path.join(dir, "sample.txt"), SAMPLE_TEXT);
  console.log(`Wrote fixtures to ${dir}`);
}
