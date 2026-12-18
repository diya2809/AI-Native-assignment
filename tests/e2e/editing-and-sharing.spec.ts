import { expect, test } from "@playwright/test";
import { editorOf, signInAs, switchAccount } from "./helpers";

// The sharing test shares the document the editing test creates, so they run in order.
test.describe.configure({ mode: "serial" });

const TITLE = "E2E launch notes";
let docPath = "";

test("edit, format, autosave, reload", async ({ page }) => {
  await signInAs(page, "Alice Rivera");
  await page.getByRole("button", { name: "New document", exact: true }).click();
  await expect(page).toHaveURL(/\/docs\/[^/?]+$/);
  docPath = new URL(page.url()).pathname;

  // Rename: the title saves on Enter.
  const title = page.getByLabel("Document title");
  const renamed = page.waitForResponse((r) => r.url().endsWith(docPath.replace("/docs/", "/api/documents/")) && r.request().method() === "PATCH");
  await title.fill(TITLE);
  await title.press("Enter");
  expect((await renamed).ok()).toBe(true);

  const editor = editorOf(page);
  await editor.click();

  // Heading 2 from the "Text style" select.
  await page.getByLabel("Text style").selectOption("h2");
  await page.keyboard.type("Agenda");
  await page.keyboard.press("Enter");

  // Bold via the toolbar button, then off again before the next line.
  const bold = page.getByRole("button", { name: "Bold" });
  await bold.click();
  await expect(bold).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.type("Important");
  await bold.click();
  await page.keyboard.type(" plain text");
  await page.keyboard.press("Enter");

  // Bulleted list via the toolbar button. Wait for the save that carries the last words.
  const lastSave = page.waitForResponse(
    (r) => r.request().method() === "PATCH" && (r.request().postData() ?? "").includes("Second bullet"),
  );
  await page.getByRole("button", { name: "Bulleted list" }).click();
  await page.keyboard.type("First bullet");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Second bullet");
  expect((await lastSave).ok()).toBe(true);
  await expect(page.getByRole("banner").getByRole("status")).toHaveText("Saved");

  await page.reload();

  await expect(page.getByLabel("Document title")).toHaveValue(TITLE);
  await expect(page).toHaveTitle(new RegExp(TITLE));
  await expect(editor.locator("h2")).toHaveText("Agenda");
  await expect(editor.locator("strong")).toHaveText("Important");
  await expect(editor.locator("p", { hasText: "Important plain text" })).toBeVisible();
  await expect(editor.locator("ul > li")).toHaveText(["First bullet", "Second bullet"]);
});

test("sharing: viewer is read-only, a stranger gets not-found", async ({ page }) => {
  test.skip(!docPath, "needs the document created by the editing test");

  // Visiting the doc signed out goes to login and comes back after signing in.
  await page.goto(docPath);
  await expect(page).toHaveURL(/\/login\?next=/);
  await signInAs(page, "Alice Rivera");
  await expect(page).toHaveURL(docPath);

  await page.getByRole("button", { name: "Share", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: `Share "${TITLE}"` });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Email address").fill("carol@ajaia.test");
  await dialog.getByLabel("Role for the new person").selectOption("viewer");
  await dialog.getByRole("button", { name: "Share", exact: true }).click();
  await expect(dialog.getByText("carol@ajaia.test")).toBeVisible();
  await expect(dialog.getByLabel("Role for Carol Okafor")).toHaveValue("viewer");
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toBeHidden();

  // Carol: switch account lands back on the same document.
  await switchAccount(page, "Alice Rivera", "Carol Okafor");
  await expect(page).toHaveURL(docPath);
  await expect(page.getByRole("note")).toContainText("You have view-only access. Ask Alice Rivera for edit access.");
  await expect(page.getByRole("heading", { level: 1, name: TITLE })).toBeVisible();
  const editor = editorOf(page);
  await expect(editor).toHaveAttribute("contenteditable", "false");
  await expect(editor).toHaveAttribute("aria-readonly", "true");
  await expect(editor.locator("h2")).toHaveText("Agenda");
  await expect(page.getByRole("toolbar", { name: "Formatting" })).toHaveCount(0);

  // Carol's dashboard lists it under "Shared with me" with the owner and her role.
  await page.getByRole("link", { name: "Ajaia Docs home" }).click();
  const sharedRow = page.getByRole("list", { name: "Shared with me" }).getByRole("listitem").filter({ hasText: TITLE });
  await expect(sharedRow).toContainText("Owned by Alice Rivera");
  await expect(sharedRow).toContainText("Viewer");
  await expect(page.getByRole("list", { name: "My documents" })).toHaveCount(0);

  // Bob has no access: the same URL is indistinguishable from a missing document.
  await page.goto(docPath);
  await switchAccount(page, "Carol Okafor", "Bob Chen");
  await expect(page).toHaveURL(docPath);
  await expect(page.getByRole("heading", { name: "Document not found" })).toBeVisible();
  await expect(editorOf(page)).toHaveCount(0);
  const direct = await page.request.get(docPath.replace("/docs/", "/api/documents/"));
  expect(direct.status()).toBe(404);
});
