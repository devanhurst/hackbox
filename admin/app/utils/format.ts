import type { AdminRoom } from "~/types";

export function fmt(ts: number | null | undefined): string {
  return ts ? new Date(ts).toLocaleString() : "—";
}

// The activity log wants every distinguishing digit: the full date plus a
// millisecond-precise time, so closely-spaced frames stay orderable by eye.
export function fmtTimestamp(ts: number | null | undefined): string {
  if (!ts) return "—";
  return new Date(ts).toLocaleString(undefined, {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    fractionalSecondDigits: 3,
    hour12: false,
  });
}

export function statusInfo(r: AdminRoom): {
  label: string;
  color: "success" | "warning" | "neutral";
} {
  if (r.endedAt != null) return { label: "ended", color: "warning" };
  if (r.live === false) return { label: "gone", color: "neutral" };
  return r.hasHost
    ? { label: "host connected", color: "success" }
    : { label: "no host", color: "neutral" };
}

export function endLabel(r: AdminRoom): string {
  if (r.endedAt != null) return `${fmt(r.endedAt)} (${r.endReason || "ended"})`;
  return r.persistent ? "never" : fmt(r.expiresAt);
}

export function alarmLabel(r: AdminRoom): string {
  if (r.endedAt != null) return "—";
  return r.expiresAt ? `${fmt(r.expiresAt)} (scheduled)` : "none scheduled";
}

export function isLive(r: AdminRoom): boolean {
  return r.endedAt == null && r.live !== false;
}

// "3h 12m", "45s", "2d 4h": the two largest units, for spans and durations.
export function fmtDuration(ms: number | null | undefined): string {
  if (ms == null || !Number.isFinite(ms) || ms < 0) return "—";
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s}s`;
  const units: [number, string][] = [
    [86400, "d"],
    [3600, "h"],
    [60, "m"],
    [1, "s"],
  ];
  const parts: string[] = [];
  let rest = s;
  for (const [size, unit] of units) {
    const n = Math.floor(rest / size);
    if (n > 0 || parts.length) {
      if (n > 0) parts.push(`${n}${unit}`);
      rest -= n * size;
    }
    if (parts.length === 2) break;
  }
  return parts.join(" ");
}

// "5 minutes ago"-style, for last-activity columns.
export function fmtAgo(ts: number | null | undefined, now = Date.now()): string {
  if (!ts) return "—";
  const d = now - ts;
  if (d < 45_000) return "just now";
  return `${fmtDuration(d).split(" ")[0]} ago`;
}

export function fmtNumber(n: number | null | undefined): string {
  return n == null ? "—" : n.toLocaleString();
}

export function fmtPercent(part: number, whole: number): string {
  if (!whole) return "—";
  return `${Math.round((part / whole) * 100)}%`;
}

// Short axis/tooltip labels for a time bucket.
export function fmtBucket(ts: number, size: number, withDate = true): string {
  const d = new Date(ts);
  if (size >= 86_400_000)
    return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  const time = d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  return withDate
    ? `${d.toLocaleDateString(undefined, { month: "short", day: "numeric" })} ${time}`
    : time;
}
