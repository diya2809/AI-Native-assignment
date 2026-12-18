"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { api, ApiError, Button } from "@/components/ui";

const DEMO_PASSWORD = "demo1234";

// These match the seeded users in migrations/; they exist so a reviewer can try sharing in seconds.
const DEMO_ACCOUNTS = [
  { name: "Alice Rivera", email: "alice@ajaia.test", hint: "Owns “Q1 launch plan”, shared with Bob" },
  { name: "Bob Chen", email: "bob@ajaia.test", hint: "Can edit Alice’s doc; shares one with Alice" },
  { name: "Carol Okafor", email: "carol@ajaia.test", hint: "Nothing shared yet" },
] as const;

export default function LoginForm({ next }: { next: string }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  // Which button is busy: "form" or a demo email. One request at a time keeps the state honest.
  const [pending, setPending] = useState<string | null>(null);

  async function signIn(credentials: { email: string; password: string }, source: string) {
    setPending(source);
    setError(null);
    try {
      await api("/api/auth/login", { method: "POST", body: JSON.stringify(credentials) });
      // refresh() so server components re-read the new session cookie instead of a cached signed-out render.
      router.replace(next);
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn’t reach the server. Check your connection and try again.");
      setPending(null);
    }
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void signIn({ email, password }, "form");
  }

  const busy = pending !== null;

  return (
    <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
      <section aria-labelledby="demo-heading" className="border-b border-slate-200 p-6">
        <h1 id="demo-heading" className="text-lg font-semibold text-slate-900">
          Sign in with a demo account
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Alice shares a doc with Bob; Carol has nothing shared — use them to test sharing.
        </p>
        <ul className="mt-4 space-y-2">
          {DEMO_ACCOUNTS.map((account) => (
            <li key={account.email}>
              <button
                type="button"
                disabled={busy}
                onClick={() => void signIn({ email: account.email, password: DEMO_PASSWORD }, account.email)}
                className="flex w-full items-center gap-3 rounded-lg border border-slate-200 px-3 py-2.5 text-left transition-colors hover:border-blue-300 hover:bg-blue-50/50 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <span
                  aria-hidden="true"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-blue-100 text-sm font-semibold text-blue-700"
                >
                  {account.name
                    .split(" ")
                    .map((part) => part[0])
                    .join("")}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-slate-900">{account.name}</span>
                  <span className="block truncate text-xs text-slate-500">
                    {account.email} · {account.hint}
                  </span>
                </span>
                <span className="shrink-0 text-sm font-medium text-blue-700">
                  {pending === account.email ? "Signing in…" : "Sign in"}
                </span>
              </button>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-slate-500">
          Every demo account uses the password <code className="rounded bg-slate-100 px-1 py-0.5 font-mono">{DEMO_PASSWORD}</code>.
        </p>
      </section>

      <form onSubmit={onSubmit} className="space-y-4 p-6" noValidate>
        <h2 className="text-sm font-semibold text-slate-900">Or sign in with email</h2>
        <div>
          <label htmlFor="email" className="block text-sm font-medium text-slate-700">
            Email
          </label>
          <input
            id="email"
            type="email"
            autoComplete="username"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? "login-error" : undefined}
            className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm shadow-xs focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
          />
        </div>
        <div>
          <label htmlFor="password" className="block text-sm font-medium text-slate-700">
            Password
          </label>
          <input
            id="password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? "login-error" : undefined}
            className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm shadow-xs focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
          />
        </div>
        {error && (
          <p id="login-error" role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </p>
        )}
        <Button type="submit" variant="primary" disabled={busy} className="w-full py-2">
          {pending === "form" ? "Signing in…" : "Sign in"}
        </Button>
      </form>
    </div>
  );
}
