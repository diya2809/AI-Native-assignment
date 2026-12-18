"use client";

import { useRouter } from "next/navigation";
import { useEffect, useEffectEvent, useRef, useState, type FormEvent } from "react";
import { api, ApiError, Button, inputClass } from "@/components/ui";

const DEMO_PASSWORD = "demo1234";

// These match the seeded users in migrations/; they exist so a reviewer can try sharing in seconds.
const DEMO_ACCOUNTS = [
  { key: "a", name: "Alice Rivera", email: "alice@ajaia.test", hint: "Owns “Q1 launch plan”, shared with Bob" },
  { key: "b", name: "Bob Chen", email: "bob@ajaia.test", hint: "Can edit Alice’s doc; shares one with Alice" },
  { key: "c", name: "Carol Okafor", email: "carol@ajaia.test", hint: "Nothing shared yet" },
] as const;

export default function LoginForm({ next }: { next: string }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<{ source: string; message: string } | null>(null);
  // Which button is busy: "form" or a demo email. One request at a time keeps the state honest.
  const [pending, setPending] = useState<string | null>(null);
  const [emailOpen, setEmailOpen] = useState(false);
  const emailRef = useRef<HTMLInputElement>(null);
  const busy = pending !== null;

  async function signIn(credentials: { email: string; password: string }, source: string) {
    setPending(source);
    setError(null);
    try {
      await api("/api/auth/login", { method: "POST", body: JSON.stringify(credentials) });
      // refresh() so server components re-read the new session cookie instead of a cached signed-out render.
      router.replace(next);
      router.refresh();
    } catch (err) {
      const message = err instanceof ApiError ? err.message : "Couldn’t reach the server. Check your connection and try again.";
      setError({ source, message });
      setPending(null);
    }
  }

  // A, B and C pick a demo account, except while typing in a field. Chrome autofill fires
  // keydown events with no `key`, hence the fallback.
  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (busy || event.metaKey || event.ctrlKey || event.altKey || event.repeat) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest("input, textarea, select, [contenteditable='true']")) return;
    const account = DEMO_ACCOUNTS.find((a) => a.key === (event.key ?? "").toLowerCase());
    if (!account) return;
    event.preventDefault();
    void signIn({ email: account.email, password: DEMO_PASSWORD }, account.email);
  });

  useEffect(() => {
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (emailOpen) emailRef.current?.focus();
  }, [emailOpen]);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void signIn({ email, password }, "form");
  }

  const demoError = error && error.source !== "form" ? error.message : null;
  const formError = error?.source === "form" ? error.message : null;

  return (
    <div className="rise-in">
      <h1 className="font-display text-5xl leading-tight tracking-tight sm:text-6xl">Who’s writing today?</h1>

      <ul className="mt-10 space-y-3" aria-label="Demo accounts">
        {DEMO_ACCOUNTS.map((account) => {
          const isPending = pending === account.email;
          return (
            <li key={account.email}>
              <button
                type="button"
                disabled={busy}
                aria-keyshortcuts={account.key.toUpperCase()}
                onClick={() => void signIn({ email: account.email, password: DEMO_PASSWORD }, account.email)}
                className={`group flex w-full items-center gap-4 rounded-xl border bg-surface px-4 py-3.5 text-left transition-[background-color,border-color,opacity] duration-200 ease-(--ease-smooth) enabled:hover:border-ink enabled:hover:bg-tint disabled:cursor-not-allowed ${
                  isPending ? "border-ink bg-tint" : "border-line-strong disabled:opacity-50"
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md border text-xs font-semibold transition-colors duration-200 ${
                    isPending
                      ? "border-ink bg-ink text-white"
                      : "border-line-strong bg-surface text-muted group-enabled:group-hover:border-ink group-enabled:group-hover:bg-ink group-enabled:group-hover:text-white"
                  }`}
                >
                  {isPending ? <Spinner /> : account.key.toUpperCase()}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[17px] font-medium text-ink">{account.name}</span>
                  <span className="block truncate text-sm text-muted">{account.hint}</span>
                </span>
                {isPending && <span className="shrink-0 text-sm text-muted">Signing in…</span>}
              </button>
            </li>
          );
        })}
      </ul>

      <p className="mt-4 text-sm text-faint">
        Password for all three: <span className="font-mono text-muted">{DEMO_PASSWORD}</span>
      </p>

      {demoError && (
        <p role="alert" className="mt-4 text-sm text-danger">
          {demoError}
        </p>
      )}

      <div className="mt-12 border-t border-line pt-8">
        {!emailOpen ? (
          <button
            type="button"
            onClick={() => setEmailOpen(true)}
            className="text-[15px] text-muted underline decoration-line-strong underline-offset-4 transition-colors duration-200 hover:text-ink hover:decoration-ink"
          >
            Sign in with email
          </button>
        ) : (
          <form onSubmit={onSubmit} className="rise-in space-y-5" noValidate aria-label="Sign in with email">
            <div>
              <label htmlFor="email" className="mb-2 block text-sm font-medium text-ink">
                Email
              </label>
              <input
                ref={emailRef}
                id="email"
                type="email"
                autoComplete="username"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                aria-invalid={formError ? true : undefined}
                aria-describedby={formError ? "login-error" : undefined}
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="password" className="mb-2 block text-sm font-medium text-ink">
                Password
              </label>
              <input
                id="password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                aria-invalid={formError ? true : undefined}
                aria-describedby={formError ? "login-error" : undefined}
                className={inputClass}
              />
            </div>
            {formError && (
              <p id="login-error" role="alert" className="text-sm text-danger">
                {formError}
              </p>
            )}
            <Button type="submit" variant="primary" disabled={busy} className="w-full">
              {pending === "form" && <Spinner />}
              {pending === "form" ? "Signing in…" : "Sign in"}
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}

function Spinner() {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" className="h-3.5 w-3.5 animate-spin">
      <circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" strokeOpacity="0.3" strokeWidth="2" />
      <path d="M14 8a6 6 0 0 0-6-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
