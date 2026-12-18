import { randomUUID } from "node:crypto";
import type { Queryable } from "@/lib/db";
import { HttpError, forbidden, notFound } from "@/lib/http";
import { EMPTY_DOCUMENT, type DocNode } from "./content";

/**
 * Every document read and write goes through this module, and every function takes the
 * acting user. Access is decided here, on the server, in one place, never in the UI.
 * A document the user can't access is reported as "not found" so ids can't be probed.
 */

export type Role = "owner" | "editor" | "viewer";

export type DocumentSummary = {
  id: string;
  title: string;
  updatedAt: Date;
  ownerId: string;
  ownerName: string;
  role: Role;
};

export type DocumentRecord = DocumentSummary & {
  content: DocNode;
  version: number;
  createdAt: Date;
};

export type Share = { userId: string; email: string; name: string; role: "viewer" | "editor" };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const canEdit = (role: Role) => role === "owner" || role === "editor";
export const canManageSharing = (role: Role) => role === "owner";

type Row = {
  id: string;
  title: string;
  updated_at: Date;
  created_at: Date;
  owner_id: string;
  owner_name: string;
  role: Role;
  content: DocNode;
  version: number;
};

function toSummary(r: Row): DocumentSummary {
  return { id: r.id, title: r.title, updatedAt: r.updated_at, ownerId: r.owner_id, ownerName: r.owner_name, role: r.role };
}

export async function listDocuments(db: Queryable, userId: string) {
  const { rows } = await db.query<Row>(
    `select d.id, d.title, d.updated_at, d.owner_id, u.name as owner_name,
            case when d.owner_id = $1 then 'owner' else s.role end as role
       from documents d
       join users u on u.id = d.owner_id
       left join document_shares s on s.document_id = d.id and s.user_id = $1
      where d.owner_id = $1 or s.user_id = $1
      order by d.updated_at desc`,
    [userId],
  );
  const all = rows.map(toSummary);
  return { owned: all.filter((d) => d.role === "owner"), shared: all.filter((d) => d.role !== "owner") };
}

/** Returns the document with the caller's role, or throws 404 if they have no access. */
export async function getDocument(db: Queryable, userId: string, documentId: string): Promise<DocumentRecord> {
  if (!UUID_RE.test(documentId)) throw notFound();
  const { rows } = await db.query<Row>(
    `select d.id, d.title, d.content, d.version, d.created_at, d.updated_at, d.owner_id, u.name as owner_name,
            case when d.owner_id = $1 then 'owner' else s.role end as role
       from documents d
       join users u on u.id = d.owner_id
       left join document_shares s on s.document_id = d.id and s.user_id = $1
      where d.id = $2 and (d.owner_id = $1 or s.user_id = $1)`,
    [userId, documentId],
  );
  const r = rows[0];
  if (!r) throw notFound();
  return { ...toSummary(r), content: r.content, version: r.version, createdAt: r.created_at };
}

export async function createDocument(
  db: Queryable,
  userId: string,
  input: { title?: string; content?: DocNode } = {},
): Promise<{ id: string }> {
  const id = randomUUID();
  await db.query(`insert into documents (id, owner_id, title, content) values ($1, $2, $3, $4)`, [
    id,
    userId,
    input.title ?? "Untitled document",
    JSON.stringify(input.content ?? EMPTY_DOCUMENT),
  ]);
  return { id };
}

/** Title changes are last-write-wins; they don't touch the content version. */
export async function renameDocument(db: Queryable, userId: string, documentId: string, title: string) {
  const doc = await getDocument(db, userId, documentId);
  if (!canEdit(doc.role)) throw forbidden("You have view-only access to this document.");
  const { rows } = await db.query<{ updated_at: Date }>(
    `update documents set title = $2, updated_at = now() where id = $1 returning updated_at`,
    [documentId, title],
  );
  return { title, updatedAt: rows[0].updated_at };
}

/**
 * Saves content with optimistic concurrency: the write only lands if the caller saw the
 * latest version. Otherwise 409, so two editors never silently overwrite each other.
 */
export async function saveContent(
  db: Queryable,
  userId: string,
  documentId: string,
  content: DocNode,
  baseVersion: number,
) {
  const doc = await getDocument(db, userId, documentId);
  if (!canEdit(doc.role)) throw forbidden("You have view-only access to this document.");
  const { rows } = await db.query<{ version: number; updated_at: Date }>(
    `update documents set content = $2, version = version + 1, updated_at = now()
      where id = $1 and version = $3
      returning version, updated_at`,
    [documentId, JSON.stringify(content), baseVersion],
  );
  if (!rows[0]) {
    throw new HttpError(409, "version_conflict", "This document was changed somewhere else. Reload to get the latest version.", {
      currentVersion: doc.version,
    });
  }
  return { version: rows[0].version, updatedAt: rows[0].updated_at };
}

export async function deleteDocument(db: Queryable, userId: string, documentId: string) {
  const doc = await getDocument(db, userId, documentId);
  if (!canManageSharing(doc.role)) throw forbidden("Only the owner can delete this document.");
  await db.query(`delete from documents where id = $1`, [documentId]);
}

export async function listShares(db: Queryable, userId: string, documentId: string): Promise<Share[]> {
  await getDocument(db, userId, documentId); // anyone with access can see who else has access
  const { rows } = await db.query<{ user_id: string; email: string; name: string; role: "viewer" | "editor" }>(
    `select s.user_id, u.email, u.name, s.role
       from document_shares s join users u on u.id = s.user_id
      where s.document_id = $1
      order by u.name`,
    [documentId],
  );
  return rows.map((r) => ({ userId: r.user_id, email: r.email, name: r.name, role: r.role }));
}

/** Grants or updates access by email. Owner only. */
export async function shareDocument(
  db: Queryable,
  userId: string,
  documentId: string,
  email: string,
  role: "viewer" | "editor",
): Promise<Share> {
  const doc = await getDocument(db, userId, documentId);
  if (!canManageSharing(doc.role)) throw forbidden("Only the owner can share this document.");
  const { rows } = await db.query<{ id: string; email: string; name: string }>(
    `select id, email, name from users where email = $1`,
    [email.trim().toLowerCase()],
  );
  const target = rows[0];
  if (!target) throw new HttpError(404, "user_not_found", `No user with the email ${email}.`);
  if (target.id === doc.ownerId) throw new HttpError(400, "already_owner", "You already own this document.");
  await db.query(
    `insert into document_shares (document_id, user_id, role) values ($1, $2, $3)
     on conflict (document_id, user_id) do update set role = excluded.role`,
    [documentId, target.id, role],
  );
  return { userId: target.id, email: target.email, name: target.name, role };
}

export async function unshareDocument(db: Queryable, userId: string, documentId: string, targetUserId: string) {
  const doc = await getDocument(db, userId, documentId);
  if (!canManageSharing(doc.role)) throw forbidden("Only the owner can change sharing.");
  if (!UUID_RE.test(targetUserId)) throw new HttpError(404, "user_not_found", "That person doesn't have access.");
  await db.query(`delete from document_shares where document_id = $1 and user_id = $2`, [documentId, targetUserId]);
}

export async function listOtherUsers(db: Queryable, userId: string) {
  const { rows } = await db.query<{ id: string; email: string; name: string }>(
    `select id, email, name from users where id <> $1 order by name`,
    [userId],
  );
  return rows;
}
