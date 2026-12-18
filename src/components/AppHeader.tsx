"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { api } from "@/components/ui";

export function Wordmark() {
  return <span className="font-display text-[26px] leading-none tracking-tight text-ink">DocFlow</span>;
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
    <header className="sticky top-0 z-30 border-b border-line bg-paper/90 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-4 px-5 sm:px-8">
        <Link
          href="/"
          className="shrink-0 rounded-md transition-opacity duration-200 ease-(--ease-smooth) hover:opacity-70"
          aria-label="DocFlow home"
        >
          <Wordmark />
        </Link>
        <div className="flex min-w-0 flex-1 items-center justify-end gap-2">{children}</div>
        <UserMenu user={user} />
      </div>
    </header>
  );
}

const menuItemClass =
  "block w-full rounded-lg px-3 py-2 text-left text-[15px] text-ink transition-colors duration-200 hover:bg-tint disabled:text-faint disabled:hover:bg-transparent";

function UserMenu({ user }: { user: { name: string; email: string } }) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState<"switch" | "signout" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pathname = usePathname();
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  // Escape returns focus to the trigger, like a native menu.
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
        className="flex items-center gap-2.5 rounded-full p-1 text-sm text-ink transition-colors duration-200 ease-(--ease-smooth) hover:bg-tint md:pr-3"
      >
        <span
          aria-hidden="true"
          className="flex h-8 w-8 items-center justify-center rounded-full bg-ink text-xs font-medium tracking-wide text-white"
        >
          {initials(user.name)}
        </span>
        <span className="hidden max-w-40 truncate md:inline">{user.name}</span>
        <span className="sr-only md:hidden">Account menu for {user.name}</span>
      </button>

      {open && (
        <div
          id={menuId}
          role="menu"
          aria-label="Account"
          className="absolute right-0 mt-2 w-64 origin-top-right animate-[rise-in_200ms_var(--ease-smooth)_both] rounded-2xl border border-line bg-surface p-1.5 shadow-[0_16px_48px_-20px_rgba(42,34,43,0.3)]"
        >
          <div className="mb-1 border-b border-line px-3 pb-3 pt-2">
            <p className="truncate text-sm font-medium text-ink">{user.name}</p>
            <p className="truncate text-sm text-muted">{user.email}</p>
          </div>
          <button
            type="button"
            role="menuitem"
            disabled={pending !== null}
            onClick={() => void signOut("switch")}
            className={menuItemClass}
          >
            {pending === "switch" ? "Switching…" : "Switch account"}
          </button>
          <button
            type="button"
            role="menuitem"
            disabled={pending !== null}
            onClick={() => void signOut("signout")}
            className={menuItemClass}
          >
            {pending === "signout" ? "Signing out…" : "Sign out"}
          </button>
          {error && (
            <p role="alert" className="px-3 pb-2 pt-1 text-sm text-danger">
              {error}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
