import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createPgliteDb, type Db } from "@/lib/db";
import { getDocument } from "@/lib/documents/service";
import { HttpError, unauthorized } from "@/lib/http";
import { sampleDocx } from "../../../tests/fixtures/import/build-fixtures";
import { MAX_IMPORT_BYTES } from "./limits";
import { readImportUpload } from "./upload";

// The route reads the session from cookies and the shared database; both are swapped for
// test doubles here so the handler itself (auth check, upload parsing, conversion and the
// insert) runs end to end against real Postgres (PGlite) with the real migrations.
const session = vi.hoisted(() => ({ user: null as null | { id: string; email: string; name: string } }));
const database = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("@/lib/auth/session", () => ({
  requireUser: async () => {
    if (!session.user) throw unauthorized();
    return session.user;
  },
}));
vi.mock("@/lib/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/db")>()),
  getDb: async () => database.db,
}));

const { POST } = await import("@/app/api/import/route");

// Seeded by migrations/20261218100100_seed_demo.sql
const ALICE = { id: "76252165-1976-433d-8632-552c1ea16fe3", email: "alice@ajaia.test", name: "Alice Rivera" };
const BOB = "0b519dfb-533e-4e54-94cd-e4024cb338e5";

const URL_ = "http://localhost/api/import";

function uploadRequest(file: Blob | null, name = "notes.md") {
  const form = new FormData();
  if (file) form.set("file", file, name);
  return new Request(URL_, { method: "POST", body: form });
}

async function expectHttpError(promise: Promise<unknown>, status: number) {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(HttpError);
  expect((error as HttpError).status).toBe(status);
}

describe("readImportUpload", () => {
  it("returns the file name and bytes from a multipart upload", async () => {
    const upload = await readImportUpload(uploadRequest(new Blob(["# Hi"]), "hello.md"));
    expect(upload.fileName).toBe("hello.md");
    expect(new TextDecoder().decode(upload.bytes)).toBe("# Hi");
  });

  it("requires multipart form data", async () => {
    const request = new Request(URL_, { method: "POST", body: "{}", headers: { "content-type": "application/json" } });
    await expectHttpError(readImportUpload(request), 415);
  });

  it("requires a file field", async () => {
    await expectHttpError(readImportUpload(uploadRequest(null)), 400);
  });

  it("refuses an oversized declared Content-Length before reading the body", async () => {
    const request = new Request(URL_, {
      method: "POST",
      body: "tiny",
      headers: { "content-type": "multipart/form-data; boundary=x", "content-length": String(50 * 1024 * 1024) },
    });
    await expectHttpError(readImportUpload(request), 413);
  });

  it("stops reading a streamed body once it passes the limit", async () => {
    const chunk = new Uint8Array(1024 * 1024);
    let sent = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        sent++;
        controller.enqueue(chunk);
        if (sent > 50) controller.close();
      },
    });
    const request = new Request(URL_, {
      method: "POST",
      body,
      duplex: "half",
      headers: { "content-type": "multipart/form-data; boundary=x" },
    } as RequestInit);
    await expectHttpError(readImportUpload(request), 413);
    expect(sent).toBeLessThan(10); // gave up after ~4 MB, not after 50 MB
  });

  it("rejects a file just over the limit", async () => {
    const file = new Blob([new Uint8Array(MAX_IMPORT_BYTES + 1)]);
    await expectHttpError(readImportUpload(uploadRequest(file, "big.txt")), 413);
  });
});

describe("POST /api/import", () => {
  let db: Db;
  beforeAll(async () => {
    db = await createPgliteDb("memory://");
    database.db = db;
  });
  beforeEach(() => {
    session.user = ALICE;
  });

  it("requires a signed-in user", async () => {
    session.user = null;
    const response = await POST(uploadRequest(new Blob(["hi"]), "a.txt"));
    expect(response.status).toBe(401);
  });

  it("creates a document owned by the caller and reports dropped content", async () => {
    const response = await POST(uploadRequest(new Blob([new Uint8Array(await sampleDocx())]), "plan.docx"));
    expect(response.status).toBe(201);
    const body = await response.json();
    expect(body).toMatchObject({ title: "Quarterly planning", warnings: ["1 image was not imported.", "1 table was converted to plain paragraphs."] });

    const doc = await getDocument(db, ALICE.id, body.id);
    expect(doc.role).toBe("owner");
    expect(doc.title).toBe("Quarterly planning");
    expect(doc.content.content?.[0]).toMatchObject({ type: "heading", attrs: { level: 1 } });
    // Imported documents are private until shared, like any other new document.
    await expect(getDocument(db, BOB, body.id)).rejects.toMatchObject({ status: 404 });
  });

  it("returns a readable JSON error for an unsupported file", async () => {
    const response = await POST(uploadRequest(new Blob(["<svg onload=alert(1)>"]), "x.svg"));
    expect(response.status).toBe(415);
    expect(await response.json()).toEqual({
      error: { code: "unsupported_file_type", message: "That file type isn't supported. Import a .docx, .md or .txt file." },
    });
  });
});
