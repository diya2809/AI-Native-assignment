import path from "node:path";
import { expect, test } from "@playwright/test";
import { editorOf, signInAs } from "./helpers";

// Playwright loads specs as CommonJS here (no "type": "module"), so __dirname rather than import.meta.
const SAMPLE_DOCX = path.join(__dirname, "..", "fixtures", "import", "sample.docx");

test("import: a .docx becomes an editable document; other types are refused inline", async ({ page }) => {
  await signInAs(page, "Bob Chen");

  // The input is visually hidden behind the "Import file" button; Playwright can still feed it a file.
  const fileInput = page.locator('input[type="file"]');
  await fileInput.setInputFiles(SAMPLE_DOCX);

  await expect(page).toHaveURL(/\/docs\/[^/?]+/);
  await expect(page.getByRole("status").filter({ hasText: "File imported." })).toContainText(
    "It's now an editable document.",
  );
  const editor = editorOf(page);
  await expect(editor).toHaveAttribute("contenteditable", "true");
  await expect(editor.locator("h1")).toHaveText("Quarterly planning");
  await expect(editor.locator("h2")).toHaveText("Goals");
  await expect(editor.locator("strong")).toHaveText("bold");
  await expect(editor.locator("ul li").first()).toContainText("Ship the editor");
  // The one-time notice clears its query string so a refresh doesn't show it again.
  await expect(page).toHaveURL(/\/docs\/[^/?]+$/);

  // An unsupported type is rejected before upload, next to the button.
  await page.getByRole("link", { name: "Ajaia Docs home" }).click();
  await expect(page.getByRole("heading", { name: "Documents", level: 1 })).toBeVisible();
  await page.locator('input[type="file"]').setInputFiles({
    name: "slides.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.4\n%fake\n"),
  });
  await expect(page.getByRole("alert").filter({ hasText: "slides.pdf" })).toContainText(
    "can’t be imported. Choose a .docx, .md or .txt file.",
  );
  await expect(page).toHaveURL(/\/$/);
});
