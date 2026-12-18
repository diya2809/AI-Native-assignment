/**
 * Pure list logic for the share dialog, kept out of the component so it can be tested
 * without a browser. Types mirror the API responses (see src/lib/documents/service.ts).
 */

export type ShareRole = "viewer" | "editor";
export type Person = { id: string; email: string; name: string };
export type ShareEntry = { userId: string; email: string; name: string; role: ShareRole };

/**
 * People worth suggesting in the "Add people" box: everyone except the owner and anyone
 * who already has access. Changing an existing person's role happens in their row, so
 * offering them again here would only invite a confusing duplicate.
 */
export function suggestablePeople(users: Person[], shares: ShareEntry[], ownerId: string | null): Person[] {
  const taken = new Set(shares.map((s) => s.userId));
  if (ownerId) taken.add(ownerId);
  return users.filter((u) => !taken.has(u.id));
}

/**
 * Inserts or replaces a share, keeping the list in the same name order the server returns,
 * so an optimistic update doesn't make rows jump around when the real list comes back.
 */
export function upsertShare(shares: ShareEntry[], next: ShareEntry): ShareEntry[] {
  return [...shares.filter((s) => s.userId !== next.userId), next].sort((a, b) => a.name.localeCompare(b.name));
}
