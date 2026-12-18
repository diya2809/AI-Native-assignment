import { beforeAll, describe, expect, it } from "vitest";
import { createPgliteDb, type Db } from "@/lib/db";
import { HttpError } from "@/lib/http";
import {
  createDocument,
  deleteDocument,
  getDocument,
  listDocuments,
  listShares,
  renameDocument,
  saveContent,
  shareDocument,
  unshareDocument,
} from "./service";

// Seeded by migrations/20261218100100_seed_demo.sql
const ALICE = "76252165-1976-433d-8632-552c1ea16fe3";
const BOB = "0b519dfb-533e-4e54-94cd-e4024cb338e5";
const CAROL = "80a4e6c6-7924-4864-a555-3ec5afbd73c9";

const para = (text: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });

async function expectHttpError(promise: Promise<unknown>, status: number) {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(HttpError);
  expect((error as HttpError).status).toBe(status);
}

// Real Postgres (PGlite) with the real migrations: the SQL under test is the SQL that ships.
let db: Db;
beforeAll(async () => {
  db = await createPgliteDb("memory://");
});

describe("document access control", () => {
  it("separates owned and shared documents, with the right roles", async () => {
    const alice = await listDocuments(db, ALICE);
    expect(alice.owned.map((d) => d.title)).toContain("Q1 launch plan");
    expect(alice.shared).toEqual([expect.objectContaining({ title: "Design review notes", role: "viewer", ownerName: "Bob Chen" })]);

    const carol = await listDocuments(db, CAROL);
    expect(carol.owned).toEqual([]);
    expect(carol.shared).toEqual([]);
  });

  it("hides documents from users without access (404, not 403, so ids can't be probed)", async () => {
    const { id } = await createDocument(db, ALICE, { title: "Private" });
    await expectHttpError(getDocument(db, CAROL, id), 404);
    await expectHttpError(saveContent(db, CAROL, id, para("x"), 1), 404);
    await expectHttpError(getDocument(db, ALICE, "not-a-uuid"), 404);
  });

  it("lets an editor save but not share or delete; lets a viewer only read", async () => {
    const { id } = await createDocument(db, ALICE, { title: "Team doc" });
    await shareDocument(db, ALICE, id, "bob@ajaia.test", "editor");
    await shareDocument(db, ALICE, id, "CAROL@ajaia.test ", "viewer"); // email is normalised

    const saved = await saveContent(db, BOB, id, para("Bob was here"), 1);
    expect(saved.version).toBe(2);
    await expectHttpError(shareDocument(db, BOB, id, "carol@ajaia.test", "editor"), 403);
    await expectHttpError(deleteDocument(db, BOB, id), 403);

    expect((await getDocument(db, CAROL, id)).role).toBe("viewer");
    await expectHttpError(saveContent(db, CAROL, id, para("nope"), 2), 403);
    await expectHttpError(renameDocument(db, CAROL, id, "nope"), 403);
  });

  it("revoking access removes the document from the user's list immediately", async () => {
    const { id } = await createDocument(db, ALICE, { title: "Temporary share" });
    await shareDocument(db, ALICE, id, "carol@ajaia.test", "viewer");
    expect((await listDocuments(db, CAROL)).shared.map((d) => d.id)).toContain(id);

    await unshareDocument(db, ALICE, id, CAROL);
    expect((await listDocuments(db, CAROL)).shared.map((d) => d.id)).not.toContain(id);
    await expectHttpError(getDocument(db, CAROL, id), 404);
    expect(await listShares(db, ALICE, id)).toEqual([]);
  });

  it("rejects sharing with unknown users or with the owner", async () => {
    const { id } = await createDocument(db, ALICE);
    await expectHttpError(shareDocument(db, ALICE, id, "nobody@ajaia.test", "viewer"), 404);
    await expectHttpError(shareDocument(db, ALICE, id, "alice@ajaia.test", "viewer"), 400);
  });
});

describe("saving", () => {
  it("round-trips formatted content exactly", async () => {
    const content = {
      type: "doc",
      content: [
        { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Title" }] },
        {
          type: "bulletList",
          content: [
            {
              type: "listItem",
              content: [{ type: "paragraph", content: [{ type: "text", marks: [{ type: "bold" }, { type: "underline" }], text: "Item" }] }],
            },
          ],
        },
      ],
    };
    const { id } = await createDocument(db, ALICE);
    await saveContent(db, ALICE, id, content, 1);
    expect((await getDocument(db, ALICE, id)).content).toEqual(content);
  });

  it("rejects a stale write with 409 instead of overwriting someone else's changes", async () => {
    const { id } = await createDocument(db, ALICE);
    await shareDocument(db, ALICE, id, "bob@ajaia.test", "editor");
    await saveContent(db, ALICE, id, para("Alice v2"), 1);
    await expectHttpError(saveContent(db, BOB, id, para("Bob from v1"), 1), 409);
    expect((await getDocument(db, BOB, id)).content).toEqual(para("Alice v2"));
  });
});
