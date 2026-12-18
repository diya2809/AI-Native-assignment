# AI workflow note

I built DocFlow AI-first, but I kept the decisions and the definition of "done" for myself. My rule: **an AI agent can write code, but only tests, a real deploy and an independent check can tell me it works.**

## Tools I used

| Tool | What I used it for |
|---|---|
| **Claude Code** (Claude Opus) | My main coding agent. I ran it as an orchestrator with specialised **subagents**, each with a narrow brief and its own files. |
| **Context7 MCP** | Up-to-date library documentation (Next.js 16, Tiptap 3, jose, zod, Playwright, Node zlib) before writing code against an API, instead of trusting the model's memory. |
| **AWS Amplify skill** (official AWS agent skill) and **AWS MCP server** | Deployment: the Amplify Gen 3 CLI, managed Postgres, secrets, logs and custom domain. |
| **gstack** `/plan-eng-review` | An engineering-manager style review of my plan before any UI was built. |
| **gstack** `/cso` | A security audit alongside a hands-on red-team pass against the running app. |
| **Playwright** and the in-app browser | Real-browser checks of the flows the AI built. |

## How I structured the work

1. **Outcome first.** Three agents ran in parallel:
   - one turned the brief into a numbered, testable requirements list;
   - one researched how editors like this are built and checked library facts;
   - one wrote a **pre-mortem**: the ways this submission could score badly.

   I made the scope cuts from those, and logged each one in [DECISIONS.md](DECISIONS.md).
2. **Contracts before code.** I wrote the database schema, the access-rule module and the API shape myself with the agent, plus their integration tests. That fixed the parts that are expensive to get wrong.
3. **Parallel builders.** Four builder agents worked at the same time on separate folders against that contract: editor and autosave, file import, sharing dialog, and app shell. Each had to leave lint, types and tests green.
4. **Independent judges.** Agents that didn't write the code reviewed it:
   - a plan review;
   - a red-team that attacked the running app;
   - a verifier that cloned the repo fresh and proved each requirement with real commands.

   One command, `./check`, is the gate for everything, and a pre-push hook runs it.

## Where AI materially sped me up

- **Parallel build.** Four features developed at once against a stable contract is how the whole project, from brief to live deploy, took me about 1.5 hours.
- **Breadth of testing.** The agents wrote 99 unit and integration tests and 3 browser tests. That includes the tedious adversarial cases I'd likely have skipped by hand: hostile `.docx`/Markdown, zip bombs that lie about their size, autosave timing races.
- **Fast diagnosis.** When something failed on AWS only, the agent read the CloudWatch runtime logs and found the cause in minutes.

## What I changed or rejected

- **Rejected a much heavier stack.** One AI suggestion was to rebuild on ECS Fargate + RDS + a Hocuspocus WebSocket server + CDK, for real-time co-editing. I said no:
  - It means an always-on load balancer, container service and database, versus a free serverless setup.
  - Co-editing is an optional stretch item in the brief.
  - The brief explicitly rewards focus over an overextended build.
- **Rejected the first hosting suggestion** (Vercel + Neon). I wanted one platform for hosting, database and secrets, with no database password to manage, so I chose AWS Amplify.
- **Removed dependencies the agents reached for by default:** an ORM (six queries don't need one), a second Markdown library (Tiptap's own serializer was enough), and HTML-to-Markdown conversion I didn't need.
- **Turned off Next.js Cache Components.** The scaffold enabled them, but every page here is per-user, so it was complexity for no benefit.
- **Fixed what the plan review found.** Autosave could drop edits typed during an in-flight save, or when closing the tab. API responses could have been cached by the CDN. I sent autosave back before accepting it. The result is a small state machine with its own timing tests (`autosave.ts`), and every API response is now marked `private, no-store`.
- **Fixed what the red-team found:**
  - Most important: the content validator accepted *any* attributes on a link. An editor could store a full-screen invisible link that hijacked a viewer's clicks. I replaced "validate and pass through" with "rebuild from a per-type allowlist".
  - It also found an uncapped request body, a hardcoded development session secret, a zip-bomb check that trusted declared sizes, and login timing that revealed which emails exist. All of these are fixed, with tests.
- **Didn't trust a green test suite.** The import worked in every local test but crashed on AWS:
  - First, the deploy bundler couldn't load a nested copy of `postcss`.
  - Then, an ESM/CommonJS mismatch in `sanitize-html`'s parser.

  I only caught these because I deployed early and read the runtime logs. I fixed them by deduplicating the dependency and keeping the native-heavy libraries external to the bundle.
- **Handled the firewall.** The managed AWS firewall blocks uploads containing `<script>`. It returns a bare 403 page before the request reaches my code. Rather than weaken the firewall, I made the app explain that block in plain language.

## How I verified correctness, UX and reliability

- **Tests decide "done":**
  - Vitest runs integration tests against real Postgres (PGlite) for every access rule: viewer can't write, stranger gets 404, revocation is immediate, stale save gets 409. It also covers content validation, import conversion and autosave timing.
  - Playwright runs the full user flows in Chromium against a production build.
- **The editor and server can't drift.** A test asserts that the server's content allowlist matches the editor's schema exactly.
- **Attacked, not just tested.** The red-team ran every attack against a live server, and I re-ran each one after the fixes:
  - a 50 MB body → 413;
  - cross-site POST → 403;
  - hostile link → stored with only its `href`;
  - 11th bad password → 429;
  - unknown-email login timing matches a real one.
- **Verified on the real platform.** After each deploy I checked the AWS URL with `curl`: sign-in, save, a stale save returning 409, imports of all three formats, security headers, `Cache-Control: private, no-store` on the API, and a Secure, HTTP-only cookie. I also clicked through the main flows in a browser.
- **UX checked by hand.** I watched each flow in a real browser as each user: autosave states, the conflict notice, read-only viewer mode, import warnings, switching accounts. I fixed what felt wrong, such as import warnings that weren't shown and missing tab titles.
- **A design pass with a clear reference.** I wanted the calm, one-question-at-a-time feel of Typeform, so I measured its real fonts, colours and spacing in a browser instead of letting the agents guess. The rules I gave them: fewest words, one solid button per screen, no placeholder text, errors only after an action fails. I then reviewed every screen as a screenshot and sent back what wasn't right, such as a doubled focus ring and a stray dropdown arrow in the share dialog.
- **No unverified claims in docs.** Every number in these notes (test counts, limits, platform behaviour) comes from a command I ran or documentation I checked.
