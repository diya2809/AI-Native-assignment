"use client";

import { forwardRef, useEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from "react";

type Variant = "primary" | "secondary" | "ghost" | "danger";

const variants: Record<Variant, string> = {
  primary: "bg-ink text-white hover:bg-ink-hover disabled:bg-faint",
  secondary: "border border-line-strong bg-surface text-ink hover:border-ink disabled:text-faint",
  ghost: "text-ink hover:bg-tint disabled:text-faint",
  danger: "text-danger hover:bg-red-50 disabled:text-red-300",
};

const sizes = {
  md: "h-10 px-5 text-[15px]",
  sm: "h-8 px-3 text-sm",
} as const;

export const Button = forwardRef<
  HTMLButtonElement,
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: keyof typeof sizes }
>(function Button({ variant = "secondary", size = "md", className = "", type = "button", ...props }, ref) {
  return (
    <button
      ref={ref}
      type={type}
      className={`inline-flex items-center justify-center gap-1.5 rounded-xl font-medium transition-[background-color,border-color,color,transform] duration-200 ease-(--ease-smooth) active:scale-[0.98] disabled:cursor-not-allowed disabled:active:scale-100 ${sizes[size]} ${variants[variant]} ${className}`}
      {...props}
    />
  );
});

const badgeTones = {
  owner: "bg-ink text-white",
  editor: "bg-tint text-ink",
  viewer: "bg-surface text-muted ring-1 ring-inset ring-line-strong",
  neutral: "bg-tint text-muted",
} as const;

export function Badge({ tone = "neutral", children }: { tone?: keyof typeof badgeTones; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${badgeTones[tone]}`}>
      {children}
    </span>
  );
}

/** Text input in the app's one input style. */
export const inputClass =
  "h-11 w-full rounded-xl border border-line-strong bg-surface px-4 text-[15px] text-ink transition-colors duration-200 placeholder:text-faint hover:border-muted focus:border-ink focus:shadow-[0_0_0_1px_var(--color-ink)] focus:outline-none";

export function Dialog({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      className="rise-in m-auto w-full max-w-lg rounded-2xl border border-line bg-surface p-0 text-ink shadow-[0_24px_64px_-24px_rgba(42,34,43,0.35)] backdrop:bg-ink/30 backdrop:backdrop-blur-[2px]"
      aria-label={title}
    >
      <div className="p-7">
        <div className="mb-6 flex items-start justify-between gap-4">
          <h2 className="font-display text-3xl leading-tight">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            className="-mr-2 -mt-1 rounded-lg p-2 text-muted transition-colors hover:bg-tint hover:text-ink"
            aria-label="Close"
          >
            <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
              <path d="M3.5 3.5l9 9m0-9l-9 9" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

/** Fetch wrapper for our JSON API: throws an Error carrying the server's user-facing message. */
export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

export async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: init?.body instanceof FormData ? init?.headers : { "content-type": "application/json", ...init?.headers },
  });
  if (response.status === 204) return undefined as T;
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    // A 403 without our JSON body comes from the CDN's managed firewall, not the app:
    // it blocks request bodies that look like script injection (e.g. "<script>" in a file).
    if (!body && response.status === 403) {
      throw new ApiError(
        403,
        "blocked_by_firewall",
        "This was blocked by the site's security firewall because it contains code that looks like a script. Remove it and try again.",
      );
    }
    const error = body?.error;
    throw new ApiError(response.status, error?.code ?? "unknown", error?.message ?? `Request failed (${response.status})`, error?.details);
  }
  return body as T;
}
