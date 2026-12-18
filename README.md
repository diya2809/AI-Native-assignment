# DocFlow

A lightweight collaborative document editor: create and format documents, share them with teammates as editors or viewers, and import existing `.docx`, `.md` and `.txt` files as editable documents.

Built by **Diya Shah** · [github.com/diya2809](https://github.com/diya2809)

**Live app:** https://ajaia-docs.amplify.app

**Walkthrough video:** https://youtu.be/I9fbM6fPBfs

## Try it in one minute

Sign in with one of the seeded accounts. The sign-in page has one-click buttons for each of them.

| Account | Email | Password | Starts with |
|---|---|---|---|
| Alice Rivera | `alice@ajaia.test` | `demo1234` | Owns "Q1 launch plan" (shared with Bob as editor); can view Bob's "Design review notes" |
| Bob Chen | `bob@ajaia.test` | `demo1234` | Owns "Design review notes" (shared with Alice as viewer); can edit Alice's "Q1 launch plan" |
| Carol Okafor | `carol@ajaia.test` | `demo1234` | Nothing yet, so you can share something with her and watch it appear |

A quick tour:

1. Sign in as **Alice** (or just press **A** on the sign-in page) and create a document. Rename it, then format it with headings, bold, italic, underline and lists. It saves on its own.
2. Click **Share** and add `carol@ajaia.test` as a **Viewer**.
3. Open the account menu, choose **Switch account**, and sign in as **Carol**. The document is under **Shared with me**, and it opens read-only.
4. On the dashboard, click **Import file** and pick a `.docx`, `.md` or `.txt` file (up to 4 MB). Sample files are in [`tests/fixtures/import/`](tests/fixtures/import).

## Screenshots

| Sign in | Dashboard |
|---|---|
| ![Sign-in page with one-click demo accounts](docs/screenshots/1-sign-in.png) | ![Dashboard with My documents and Shared with me](docs/screenshots/2-dashboard.png) |
| **Editor** | **Sharing** |
| ![Editor with formatting toolbar](docs/screenshots/3-editor.png) | ![Share dialog with roles](docs/screenshots/4-share-dialog.png) |
| **Viewer (read-only)** | |
| ![Viewer sees a read-only document](docs/screenshots/5-viewer-read-only.png) | |

## What it does

- **Documents:** create, rename, edit, delete (owner only), and reopen. Content autosaves about a second after you stop typing, and the status shows *Saving…*, *Saved*, or *Retrying* if the network drops.
- **Rich text:** headings (H1 to H3), bold, italic, underline, strikethrough, inline code, bulleted and numbered lists, block quotes, links, with the usual keyboard shortcuts.
- **Sharing:** the owner grants access by email as **editor** or **viewer**, changes roles, or removes people. The dashboard separates **My documents** from **Shared with me**, showing who owns each document and your role.
- **Permissions enforced on the server:**
  - Viewers can read but not write.
  - Editors can edit but not share or delete.
  - Anyone without access gets a 404, so document links can't be probed.
- **Import:** `.docx`, `.md`/`.markdown` and `.txt` files up to 4 MB, each becomes a new document. A single document holds about 1 MB of text, so a larger text file is refused with a clear message.
  - Formatting, lists and links come across.
  - Images are skipped and tables become plain paragraphs, and the app tells you what it changed.
- **Safe concurrent edits:** if two people save over each other, the later save is rejected with a clear notice instead of silently overwriting.

## Run it locally

Requires **Node.js 22.12 or newer** (developed and tested on Node 26). There's no Docker, database server or account to set up: locally the app uses PGlite, an embedded Postgres, stored in `.data/`.

```bash
npm install
```

```bash
npm run dev
```

Open http://localhost:3000. On first start the database schema and the demo accounts are created automatically.

To run the production build instead:

```bash
npm run build && npm start
```

Locally, sessions are signed with a random secret generated when the server starts, so restarting the server signs everyone out. Set `SESSION_SECRET` (32+ characters) in `.env.local` to keep sessions across restarts. See [`.env.example`](.env.example).

To start again with a clean database, stop the server and delete `.data/`.

## Tests

```bash
./check
```

`./check` runs ESLint, the TypeScript check and the unit and integration tests (Vitest, against a real Postgres via PGlite). `npm install` points git at the repo's hooks, so a pre-push hook runs the same command.

```bash
./check --full
```

`./check --full` adds the production build and the Playwright browser tests:
1. Edit, format, autosave and reload.
2. Share as viewer; the viewer is read-only; a stranger gets "not found".
3. Import a `.docx`; an unsupported file is refused.

The first time, install the browser for Playwright:

```bash
npx playwright install chromium
```

## How it's built

| Layer | Choice |
|---|---|
| App and API | Next.js 16 (App Router, route handlers), React 19, TypeScript |
| Editor | Tiptap 3 (ProseMirror); one extension list shared by the editor and the server-side importer |
| Data | Postgres. In production, AWS Amplify's managed Postgres; locally and in tests, PGlite. Plain SQL migrations in [`migrations/`](migrations) |
| Auth | Seeded accounts, scrypt password hashes (`node:crypto`), signed HTTP-only session cookie (`jose`) |
| Import | mammoth (`.docx` → HTML) → sanitize-html allowlist → Tiptap schema → server validation |
| Hosting | AWS Amplify Gen 3: HTTPS, managed firewall, Postgres; GitHub Actions pings `/api/health` daily so the free-plan backend doesn't pause |

More detail:
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): what I prioritized, how it fits together, and what I left out.
- [docs/DECISIONS.md](docs/DECISIONS.md): every decision with its trade-off.
- [docs/AI_WORKFLOW.md](docs/AI_WORKFLOW.md): how I used AI tools and how I checked their work.

## Project layout

```
migrations/            SQL schema and demo seed (applied by Amplify on deploy, and locally on start)
src/app/               pages (login, dashboard, editor) and API route handlers (src/app/api)
src/components/        editor, toolbar, autosave, share dialog, import button, UI primitives
src/lib/documents/     content validation and every access rule (service.ts)
src/lib/import/        file conversion, zip checks, upload limits
src/lib/auth/          sessions and password hashing
src/lib/db/            Postgres driver seam (Amplify vs PGlite) and the local migrator
tests/e2e/             Playwright browser tests
docs/                  architecture note, decision log, AI workflow note
```

## Deploying your own copy

Deployment uses the AWS CLI's Amplify Gen 3 commands and [`amplify.jsonc`](amplify.jsonc):

```bash
aws amplifygen3 var set SESSION_SECRET --secret -e production
```

```bash
aws amplifygen3 deploy -e production
```

Amplify builds the app, applies the SQL migrations to the managed Postgres, and returns the URL.
