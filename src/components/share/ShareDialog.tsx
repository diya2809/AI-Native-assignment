"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { ApiError, Badge, Button, Dialog, api } from "@/components/ui";
import { suggestablePeople, upsertShare, type Person, type ShareEntry, type ShareRole } from "./people";

type Props = { documentId: string; documentTitle: string; canManage: boolean };

const ROLE_LABEL: Record<ShareRole, string> = { editor: "Editor", viewer: "Viewer" };

function messageOf(error: unknown) {
  return error instanceof ApiError ? error.message : "Something went wrong. Please try again.";
}

/**
 * The "Share" button and the dialog behind it. The server decides who may change access
 * (see src/lib/documents/service.ts); `canManage` only decides which controls we show, so a
 * stale or tampered flag can never grant anything.
 */
export default function ShareDialog({ documentId, documentTitle, canManage }: Props) {
  const [open, setOpen] = useState(false);
  const [owner, setOwner] = useState<{ id: string; name: string } | null>(null);
  const [shares, setShares] = useState<ShareEntry[]>([]);
  const [users, setUsers] = useState<Person[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [rowError, setRowError] = useState<string | null>(null);
  const [pendingRows, setPendingRows] = useState<ReadonlySet<string>>(new Set());
  const [confirmingRemove, setConfirmingRemove] = useState<string | null>(null);

  const [email, setEmail] = useState("");
  const [role, setRole] = useState<ShareRole>("editor");
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);

  const emailRef = useRef<HTMLInputElement>(null);
  // Only the newest load may write state, so a slow response can't overwrite a fresher one.
  const loadSeq = useRef(0);
  const ids = useId();
  const sharesUrl = `/api/documents/${documentId}/shares`;

  // This effect runs after the child <Dialog> has called showModal(), which moves focus to
  // the first focusable element (the close button). Typing an email is the likely next step.
  useEffect(() => {
    if (open && canManage) emailRef.current?.focus();
  }, [open, canManage]);

  async function load({ quiet = false } = {}) {
    const seq = ++loadSeq.current;
    if (!quiet) setLoading(true);
    setLoadError(null);
    try {
      const [doc, shareList, userList] = await Promise.all([
        api<{ ownerId: string; ownerName: string }>(`/api/documents/${documentId}`),
        api<{ shares: ShareEntry[] }>(sharesUrl),
        api<{ users: Person[] }>("/api/users"),
      ]);
      if (seq !== loadSeq.current) return;
      setOwner({ id: doc.ownerId, name: doc.ownerName });
      setShares(shareList.shares);
      setUsers(userList.users);
    } catch (error) {
      if (seq === loadSeq.current) setLoadError(messageOf(error));
    } finally {
      if (seq === loadSeq.current) setLoading(false);
    }
  }

  function openDialog() {
    setOpen(true);
    setRowError(null);
    setAddError(null);
    setConfirmingRemove(null);
    void load();
  }

  function setRowPending(userId: string, pending: boolean) {
    setPendingRows((current) => {
      const next = new Set(current);
      if (pending) next.add(userId);
      else next.delete(userId);
      return next;
    });
  }

  // Role changes are applied immediately and undone if the server refuses, because a
  // dropdown that lags behind the click feels broken. Rollback touches only this person,
  // so it can't undo a different change made in the meantime.
  async function changeRole(entry: ShareEntry, nextRole: ShareRole) {
    if (nextRole === entry.role) return;
    setRowError(null);
    setShares((current) => upsertShare(current, { ...entry, role: nextRole }));
    setRowPending(entry.userId, true);
    try {
      await api(sharesUrl, { method: "POST", body: JSON.stringify({ email: entry.email, role: nextRole }) });
    } catch (error) {
      setShares((current) => upsertShare(current, entry));
      setRowError(`Couldn't change ${entry.name}'s access: ${messageOf(error)}`);
    } finally {
      setRowPending(entry.userId, false);
    }
  }

  // Removal is not optimistic: losing access is the one change worth waiting to confirm.
  async function removeShare(entry: ShareEntry) {
    setRowError(null);
    setRowPending(entry.userId, true);
    try {
      await api(`${sharesUrl}/${entry.userId}`, { method: "DELETE" });
      setShares((current) => current.filter((s) => s.userId !== entry.userId));
      setConfirmingRemove(null);
    } catch (error) {
      setRowError(`Couldn't remove ${entry.name}: ${messageOf(error)}`);
    } finally {
      setRowPending(entry.userId, false);
    }
  }

  async function addPerson(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = email.trim();
    if (!value) {
      setAddError("Enter the email of the person you want to share with.");
      emailRef.current?.focus();
      return;
    }
    const existing = shares.find((s) => s.email.toLowerCase() === value.toLowerCase());
    if (existing) {
      setAddError(`${existing.name} already has access. Change their role in the list above.`);
      return;
    }
    setAdding(true);
    setAddError(null);
    try {
      const { share } = await api<{ share: ShareEntry }>(sharesUrl, {
        method: "POST",
        body: JSON.stringify({ email: value, role }),
      });
      setShares((current) => upsertShare(current, share));
      setEmail("");
      emailRef.current?.focus();
      void load({ quiet: true });
    } catch (error) {
      setAddError(messageOf(error));
      emailRef.current?.focus();
    } finally {
      setAdding(false);
    }
  }

  // /api/users lists everyone except the caller, so whoever is missing from it is "you".
  const isMe = (userId: string) => users.length > 0 && !users.some((u) => u.id === userId);
  const ownerEmail = owner ? users.find((u) => u.id === owner.id)?.email : undefined;
  const suggestions = suggestablePeople(users, shares, owner?.id ?? null);

  return (
    <>
      <Button variant={canManage ? "primary" : "secondary"} onClick={openDialog} aria-haspopup="dialog">
        Share
      </Button>
      <Dialog open={open} onClose={() => setOpen(false)} title={`Share "${documentTitle}"`}>
        <div className="space-y-5">
          {canManage && (
            <form onSubmit={addPerson} noValidate className="space-y-2" aria-labelledby={`${ids}-add`}>
              <h3 id={`${ids}-add`} className="text-sm font-medium text-slate-900">
                Add people
              </h3>
              <div className="flex flex-col gap-2 sm:flex-row">
                <div className="min-w-0 flex-1">
                  <label htmlFor={`${ids}-email`} className="sr-only">
                    Email address
                  </label>
                  <input
                    ref={emailRef}
                    id={`${ids}-email`}
                    type="email"
                    inputMode="email"
                    autoComplete="off"
                    list={`${ids}-people`}
                    placeholder="name@ajaia.test"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (addError) setAddError(null);
                    }}
                    aria-invalid={addError ? true : undefined}
                    aria-describedby={addError ? `${ids}-add-error` : undefined}
                    className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-2 focus:outline-blue-600/30"
                  />
                  <datalist id={`${ids}-people`}>
                    {suggestions.map((u) => (
                      <option key={u.id} value={u.email} label={`${u.name} (${u.email})`}>
                        {u.name}
                      </option>
                    ))}
                  </datalist>
                </div>
                <div className="flex gap-2">
                  <label htmlFor={`${ids}-role`} className="sr-only">
                    Role for the new person
                  </label>
                  <select
                    id={`${ids}-role`}
                    value={role}
                    onChange={(e) => setRole(e.target.value as ShareRole)}
                    className="flex-1 rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-800 sm:flex-none"
                  >
                    <option value="editor">Editor</option>
                    <option value="viewer">Viewer</option>
                  </select>
                  <Button type="submit" variant="primary" disabled={adding} aria-busy={adding}>
                    {adding ? "Sharing…" : "Share"}
                  </Button>
                </div>
              </div>
              {addError && (
                <p id={`${ids}-add-error`} role="alert" className="text-sm text-red-700">
                  {addError}
                </p>
              )}
            </form>
          )}

          <section aria-labelledby={`${ids}-people-heading`} aria-busy={loading}>
            <h3 id={`${ids}-people-heading`} className="mb-2 text-sm font-medium text-slate-900">
              People with access
            </h3>
            {loading && <p className="text-sm text-slate-500">Loading…</p>}
            {loadError && (
              <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-red-700">
                <span>{loadError}</span>
                <Button variant="ghost" onClick={() => void load()}>
                  Try again
                </Button>
              </div>
            )}
            {!loading && !loadError && owner && (
              <ul className="divide-y divide-slate-100">
                <li className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <PersonLabel name={owner.name} email={ownerEmail} you={isMe(owner.id)} />
                  <Badge tone="owner">Owner</Badge>
                </li>
                {shares.map((entry) => {
                  const pending = pendingRows.has(entry.userId);
                  const confirming = confirmingRemove === entry.userId;
                  return (
                    <li key={entry.userId} className="flex flex-wrap items-center justify-between gap-2 py-2">
                      <PersonLabel name={entry.name} email={entry.email} you={isMe(entry.userId)} />
                      {!canManage ? (
                        <Badge tone={entry.role}>{ROLE_LABEL[entry.role]}</Badge>
                      ) : confirming ? (
                        <div className="flex items-center gap-1" role="group" aria-label={`Confirm removing ${entry.name}`}>
                          <span className="text-sm text-slate-700">Remove access?</span>
                          <Button variant="danger" disabled={pending} onClick={() => void removeShare(entry)}>
                            {pending ? "Removing…" : "Remove"}
                          </Button>
                          <Button variant="ghost" disabled={pending} onClick={() => setConfirmingRemove(null)}>
                            Cancel
                          </Button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1">
                          <label htmlFor={`${ids}-role-${entry.userId}`} className="sr-only">
                            Role for {entry.name}
                          </label>
                          <select
                            id={`${ids}-role-${entry.userId}`}
                            value={entry.role}
                            disabled={pending}
                            onChange={(e) => void changeRole(entry, e.target.value as ShareRole)}
                            className="rounded-md border border-slate-300 bg-white px-2 py-1 text-sm text-slate-800 disabled:text-slate-400"
                          >
                            <option value="editor">Editor</option>
                            <option value="viewer">Viewer</option>
                          </select>
                          <Button
                            variant="danger"
                            disabled={pending}
                            onClick={() => setConfirmingRemove(entry.userId)}
                            aria-label={`Remove ${entry.name}`}
                          >
                            Remove
                          </Button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            {!loading && !loadError && owner && shares.length === 0 && (
              <p className="pt-1 text-sm text-slate-500">Not shared with anyone yet.</p>
            )}
            {rowError && (
              <p role="alert" className="mt-2 text-sm text-red-700">
                {rowError}
              </p>
            )}
          </section>

          <div className="space-y-1 border-t border-slate-100 pt-3 text-xs text-slate-500">
            {!canManage && <p>Only the owner can change who has access.</p>}
            <p>Shared people find this under &lsquo;Shared with me&rsquo;.</p>
          </div>
        </div>
      </Dialog>
    </>
  );
}

function PersonLabel({ name, email, you }: { name: string; email?: string; you: boolean }) {
  return (
    <div className="min-w-0">
      <p className="truncate text-sm font-medium text-slate-900">
        {name}
        {you && <span className="font-normal text-slate-500"> (you)</span>}
      </p>
      {email && <p className="truncate text-xs text-slate-500">{email}</p>}
    </div>
  );
}
