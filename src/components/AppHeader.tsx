"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { api } from "@/components/ui";

export function LogoMark({ className = "h-7 w-7" }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className={className}>
      <path d="M6 2h8l5 5v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2Z" className="fill-blue-600" />
      <path d="M14 2v5h5" className="fill-blue-300" />
      <path d="M8 12h8M8 15.5h8M8 19h5" className="stroke-white" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join("");

export default function AppHeader({ user, children }: { user: { name: string; email: string }; children?: ReactNode }) {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/80">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-3 px-4 sm:px-6">
        <Link href="/" className="flex shrink-0 items-center gap-2 rounded-md text-slate-900" aria-label="Ajaia Docs home">
          <LogoMark />
          <span className="hidden text-base font-semibold tracking-tight sm:inline">Ajaia Docs</span>
        </Link>
        <div className="flex min-w-0 flex-1 items-center justify-end gap-2">{children}</div>
        <UserMenu user={user} />
      </div>
    </header>
  );
}

function UserMenu({ user }: { user: { name: string; email: string } }) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState<"switch" | "signout" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pathname = usePathname();
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  // Close on outside click and on Escape, returning focus to the trigger like a native menu would.
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  async function signOut(kind: "switch" | "signout") {
    setPending(kind);
    setError(null);
    try {
      await api("/api/auth/logout", { method: "POST" });
    } catch {
      setError("Couldn’t sign out. Try again.");
      setPending(null);
      return;
    }
    // "Switch account" brings you back to the page you were on, so a reviewer can share a doc as
    // Alice and immediately open the same URL as Bob. A full page load drops any client state
    // (open editors, cached router payloads) that belonged to the previous user.
    const target = kind === "switch" && pathname !== "/" ? `/login?next=${encodeURIComponent(pathname)}` : "/login";
    window.location.assign(target);
  }

  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-2 rounded-full py-1 pl-1 pr-2 text-sm text-slate-700 hover:bg-slate-100"
      >
        <span
          aria-hidden="true"
          className="flex h-8 w-8 items-center justify-center rounded-full bg-blue-600 text-xs font-semibold text-white"
        >
          {initials(user.name)}
        </span>
        <span className="hidden max-w-40 truncate font-medium md:inline">{user.name}</span>
        <span className="sr-only md:hidden">Account menu for {user.name}</span>
        <svg aria-hidden="true" viewBox="0 0 20 20" className="hidden h-4 w-4 text-slate-500 md:block">
          <path d="m5 7.5 5 5 5-5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      </button>

      {open && (
        <div
          id={menuId}
          role="menu"
          aria-label="Account"
          className="absolute right-0 mt-2 w-64 overflow-hidden rounded-lg border border-slate-200 bg-white py-1 shadow-lg"
        >
          <div className="border-b border-slate-100 px-4 py-3">
            <p className="truncate text-sm font-medium text-slate-900">{user.name}</p>
            <p className="truncate text-xs text-slate-500">{user.email}</p>
          </div>
          <button
            type="button"
            role="menuitem"
            disabled={pending !== null}
            onClick={() => void signOut("switch")}
            className="block w-full px-4 py-2 text-left text-sm text-slate-700 hover:bg-slate-50 disabled:text-slate-400"
          >
            {pending === "switch" ? "Switching…" : "Switch account"}
          </button>
          <button
            type="button"
            role="menuitem"
            disabled={pending !== null}
            onClick={() => void signOut("signout")}
            className="block w-full px-4 py-2 text-left text-sm text-slate-700 hover:bg-slate-50 disabled:text-slate-400"
          >
            {pending === "signout" ? "Signing out…" : "Sign out"}
          </button>
          {error && (
            <p role="alert" className="px-4 pb-2 pt-1 text-xs text-red-700">
              {error}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
