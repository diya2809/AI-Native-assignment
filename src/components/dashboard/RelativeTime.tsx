"use client";

import { useSyncExternalStore } from "react";

/**
 * "Edited 5 minutes ago". Server and browser clocks (and time zones) differ, so the server
 * renders a fixed UTC date and the browser swaps in the relative phrase after hydration.
 * useSyncExternalStore does that swap without a hydration mismatch, and the shared ticker
 * keeps every row on the page up to date with a single timer.
 */

const TICK_MS = 30_000;
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | undefined;

function subscribe(listener: () => void) {
  listeners.add(listener);
  timer ??= setInterval(() => listeners.forEach((l) => l()), TICK_MS);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && timer) {
      clearInterval(timer);
      timer = undefined;
    }
  };
}

// Rounded so repeated reads within one render return the same value, as React requires.
const getNow = () => Math.floor(Date.now() / TICK_MS) * TICK_MS;
const getServerNow = () => null;

const relative = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["year", 365 * 24 * 3600],
  ["month", 30 * 24 * 3600],
  ["week", 7 * 24 * 3600],
  ["day", 24 * 3600],
  ["hour", 3600],
  ["minute", 60],
];

export function formatRelative(date: Date, now: number): string {
  const seconds = Math.round((date.getTime() - now) / 1000);
  if (Math.abs(seconds) < 60) return "just now";
  for (const [unit, size] of UNITS) {
    if (Math.abs(seconds) >= size) return relative.format(Math.round(seconds / size), unit);
  }
  return "just now";
}

const absolute = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" });
const fullLocal = new Intl.DateTimeFormat("en", { dateStyle: "full", timeStyle: "short" });

export default function RelativeTime({ iso, prefix = "" }: { iso: string; prefix?: string }) {
  const now = useSyncExternalStore(subscribe, getNow, getServerNow);
  const date = new Date(iso);
  return (
    <time dateTime={iso} title={now === null ? undefined : fullLocal.format(date)}>
      {prefix}
      {now === null ? `on ${absolute.format(date)}` : formatRelative(date, now)}
    </time>
  );
}
