# Architecture note

## What I prioritized, and why

The brief asks for the strongest working slice in a short timebox and says plainly that deliberate scope cuts count. So I asked one question of every feature: *would a team actually trust this tool with their work?* That gave me a priority order:

1. **Never lose someone's writing.** Autosave with honest status, server-side validation, and optimistic concurrency, so two editors can't silently overwrite each other. A docs tool that loses text is worse than no tool.
2. **Sharing that is enforced, not just displayed.** One access module on the server decides everything; the UI only reflects it. Roles (owner / editor / viewer) cost very little once the model was right, so they're my one stretch item.
3. **A useful upload.** Turning a file you already have into an editable document is the upload that matters most for a docs product. I put the effort into making it *safe* (uploaded files are hostile until proven otherwise) and *honest* (it tells you what it couldn't import).
4. **Reviewable in a minute.** Seeded accounts with one-click sign-in, a live URL, and local setup that needs nothing but Node.

What I built first followed the same order. The data model, the access rules and their tests came before any UI. They are the part that's expensive to get wrong and cheap to verify. With those fixed, the editor, sharing dialog, import and app shell could be built in parallel against a stable contract.

## How it fits together

```
Browser                                   Server (Next.js route handlers)                  Postgres
───────                                   ───────────────────────────────                  ────────
Editor (Tiptap) ──autosave PATCH──────▶  /api/documents/[id]  ─┐                          users
Share dialog   ──POST/DELETE──────────▶  /api/.../shares       ├─▶ documents/service.ts ─▶ documents (content jsonb, version)
Import button  ──multipart POST───────▶  /api/import ─▶ convert├─▶ (every access rule)    document_shares (role)
Dashboard (server component) ────────────────────────────────── ┘
```

- **One codebase, one deployable.** Next.js App Router renders the pages as server components that read the database directly, and serves the JSON API from route handlers. There's no separate backend to deploy or keep in sync.
- **One place for permissions.** Every read and write goes through [`src/lib/documents/service.ts`](../src/lib/documents/service.ts), and every function takes the acting user.
  - No access returns **404**, not 403, so ids can't be probed.
  - Viewers get 403 on writes. Editors can save and rename but not share or delete.
  - The rules are covered by integration tests against a real Postgres.
- **Content is structured JSON, never HTML.** Documents are stored as ProseMirror JSON in a `jsonb` column, so formatting round-trips exactly. The server doesn't trust the browser: [`content.ts`](../src/lib/documents/content.ts) rebuilds every saved document from an allowlist.
  - It keeps only known node and mark types, and only the attributes each type legitimately has. A link keeps only an `http(s)`/`mailto` `href`.
  - Size, node count and depth are capped.
  - A test fails if the allowlist and the editor's schema ever drift apart.
- **Concurrency.** Each document has a `version`. A save sends the version it started from; a stale save gets **409**, and the editor shows a conflict notice instead of overwriting. Titles are last-write-wins, because checking them would create false conflicts with autosave.
- **Autosave.** Saves are debounced, at most one request is in flight, and edits made during a save are queued. Leaving the tab flushes pending edits with a `keepalive` request. Network failures retry with backoff, and the status line always says what's happening.
- **Import pipeline.** Size and type checks run first: 4 MB, and `.docx` is checked as a real zip. The archive is inflated against a 64 MB budget before any parser sees it, so a zip bomb can't exhaust memory. Then each format is converted:
  - `.docx`: mammoth → sanitize-html allowlist → Tiptap's schema via `@tiptap/html` → the same server validation as a normal save.
  - Markdown: `@tiptap/markdown`. Raw HTML in a Markdown file is kept as text, never rendered.
  - `.txt`: split into paragraphs.

  Anything dropped or changed is reported back to the user: images, tables flattened to paragraphs, and HTML kept as text. H4 to H6 headings become H3, since the editor has three levels.
- **Auth.** The accounts are seeded; real sign-up wouldn't tell a reviewer anything new.
  - Passwords are scrypt hashes from `node:crypto`. The session is a signed, HTTP-only, SameSite=Lax cookie (`jose`), and the user row is re-read on every request.
  - Login takes the same time for unknown emails and limits repeated failures per email.
  - Writes refuse cross-site requests (`Sec-Fetch-Site`), and JSON bodies must be `application/json` and under about 1 MB.
- **Data layer.** Postgres everywhere: AWS Amplify's managed Postgres in production, and PGlite (Postgres in WASM) locally and in tests. Anyone can run the app with `npm install && npm run dev`, and tests exercise the same SQL that ships. The schema is plain SQL migrations, applied by Amplify on deploy and by a small migrator locally. Tables have row-level security on with no policies, so the platform's Data API exposes nothing; only the server reaches the data.
- **Deployment.** AWS Amplify Gen 3 provides the managed firewall, Postgres with short-lived IAM credentials (no database password anywhere) and secrets for the session key. Amplify's free plan pauses a backend that hasn't been used for 7 days, so a daily GitHub Actions ping keeps it awake.

## What I deliberately left out

| Left out | Why | What happens instead |
|---|---|---|
| Real-time co-editing, live cursors, presence | CRDT sync plus a WebSocket service would take most of the timebox and needs always-on infrastructure. | Optimistic concurrency: the second writer gets a clear conflict notice, never silent data loss. |
| Sign-up, password reset, email | Adds nothing a reviewer can evaluate in a few minutes. | Three seeded accounts with one-click sign-in. |
| Server-side session revocation | Stateless signed cookies are simpler and enough here. | Sign-out clears the cookie; deleting a user cuts access on the next request. |
| Version history, comments, export | Optional stretch items; I chose roles instead. | First on my "next" list below. |
| Images and tables in imports | They need storage and new editor nodes. | Images are skipped and tables become plain paragraphs; the user is told about both. |
| Content Security Policy | Next.js inline scripts need per-request nonces; doing it properly is its own task. | The other security headers are set: X-Frame-Options, nosniff, Referrer-Policy, HSTS. Stored content can't contain markup anyway. |
| Link sharing, ownership transfer, editors re-sharing | Not needed to show the access model. | Owner-only sharing with editor/viewer roles. |
| Pagination, multi-region, scale work | Sized for a team, not thousands of users. | Simple queries with indexes on the access paths. |

## What I'd build next

1. **Version history (about 30 minutes):** a `document_versions` table written on each save (throttled), with a "restore" action. The `version` column already gives a clean place to hook it.
2. **Presence indicators (about 20 minutes):** show who else has the document open, polling a lightweight heartbeat endpoint. Most of the collaboration value without the CRDT cost.
3. **Export to Markdown and PDF (about 15 minutes):** the Markdown serializer is already a dependency.
4. **Tighter security (about 20 minutes):** a CSP with nonces, folding the access check into the `UPDATE ... WHERE` clause to close the check-then-write gap, and moving tables to a private schema.
