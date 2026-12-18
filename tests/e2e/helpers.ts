import { expect, type Page } from "@playwright/test";

export type DemoUser = "Alice Rivera" | "Bob Chen" | "Carol Okafor";

/** Signs in with the one-click demo button, from /login or from a login redirect already on screen. */
export async function signInAs(page: Page, user: DemoUser, path = "/login") {
  if (!page.url().includes("/login")) await page.goto(path);
  await page.getByRole("button", { name: new RegExp(user) }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

/** Uses the account menu's "Switch account", which returns to the current page after signing in. */
export async function switchAccount(page: Page, from: DemoUser, to: DemoUser) {
  await page.getByRole("button", { name: new RegExp(from) }).click();
  await page.getByRole("menuitem", { name: "Switch account" }).click();
  await expect(page).toHaveURL(/\/login/);
  await signInAs(page, to);
}

/** The rich-text editing surface (ProseMirror), found by its accessible name. */
export const editorOf = (page: Page) => page.getByRole("textbox", { name: "Document content" });
