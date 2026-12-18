# Submission: DocFlow

**Candidate:** Diya Shah · [github.com/diya2809](https://github.com/diya2809)

| | |
|---|---|
| Live app | https://ajaia-docs.amplify.app |
| Walkthrough video | See [`VIDEO_URL.txt`](VIDEO_URL.txt) |
| Time spent | About 1.5 hours to build and deploy |
| Source code | This folder, also at [github.com/diya2809/AI-Native-assignment](https://github.com/diya2809/AI-Native-assignment) |

## Test accounts

All three use the password **`demo1234`**. The sign-in page also has one-click buttons for each.

| Name | Email | What's set up |
|---|---|---|
| Alice Rivera | `alice@ajaia.test` | Owns "Q1 launch plan" (Bob is an editor); can view Bob's "Design review notes" |
| Bob Chen | `bob@ajaia.test` | Owns "Design review notes" (Alice is a viewer); can edit "Q1 launch plan" |
| Carol Okafor | `carol@ajaia.test` | No documents, so you can share one with her and see it arrive |

To test sharing: sign in as Alice and share a document with Carol. Then use **Switch account** in the account menu to sign in as Carol.

## What's included

| Item | Where |
|---|---|
| Source code | `src/`, `migrations/`, `tests/` and config files in the root |
| README with local setup and run instructions | [`README.md`](README.md) |
| Architecture note | [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) |
| AI workflow note | [`docs/AI_WORKFLOW.md`](docs/AI_WORKFLOW.md) |
| Decision log (every choice and its trade-off) | [`docs/DECISIONS.md`](docs/DECISIONS.md) |
| This list | `SUBMISSION.md` |
| Walkthrough video link | [`VIDEO_URL.txt`](VIDEO_URL.txt) |
| Screenshots | [`docs/screenshots/`](docs/screenshots) |
| Automated tests | Unit and integration tests next to the code (`*.test.ts`), browser tests in `tests/e2e/`, sample import files in `tests/fixtures/import/` |
| Deployment config | `amplify.jsonc` (AWS Amplify Gen 3), `.github/workflows/keep-warm.yml` |

Local setup needs only Node.js 22.12+: `npm install`, then `npm run dev`. No database, Docker or paid service is required.

## What works end to end

- **Documents:** create, rename, edit, autosave, reopen after refresh with formatting intact, and delete (owner only).
- **Rich text:** headings H1 to H3, bold, italic, underline, strikethrough, bulleted and numbered lists, quotes, links, undo and redo.
- **File import:** `.docx`, `.md` and `.txt` up to 4 MB (about 1 MB of text per document), each becoming a new editable document. Anything that couldn't be imported is listed.
- **Sharing:**
  - Owner, editor and viewer roles, with the owner able to add, change and remove people.
  - **My documents** and **Shared with me** are separate on the dashboard.
  - Access is enforced on the server: viewers are read-only, and strangers get "not found".
- **Persistence:** Postgres, with formatting stored as structured JSON, so documents survive refresh and redeploys.
- **Quality:**
  - Validation and clear error messages throughout.
  - Conflict detection when two people save over each other.
  - 99 unit and integration tests, plus 3 Playwright browser tests.
  - One `./check` gate.

**Stretch item:** role-based sharing (editor vs viewer) beyond basic access.

## What's incomplete or deliberately left out

- **No real-time co-editing or live cursors.** Simultaneous edits are detected (the later save gets a conflict notice) rather than merged.
- **No sign-up or password reset.** Accounts are seeded.
- **Import doesn't bring in images or tables.** Images are skipped and tables become plain paragraphs, and the app says so.
- **On the live site, AWS's managed firewall blocks uploads containing `<script>` text.** The app shows a clear message when this happens. Locally, such files import with the markup kept as plain text.
- **No version history, comments or export.** I chose roles as the one stretch item.

The reasoning for each cut is in [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md#what-i-deliberately-left-out).

## What I'd build next

1. **Version history** with restore (about 30 minutes), built on the existing `version` column.
2. **Presence:** who else has this document open, using a lightweight heartbeat (about 20 minutes).
3. **Export to Markdown and PDF** (about 15 minutes).
4. **Security polish:** a Content Security Policy with nonces, and access checks folded into the write queries (about 20 minutes).
