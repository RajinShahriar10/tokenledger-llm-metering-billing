/** UTC time helpers. Billing periods are calendar months, e.g. "2026-12". */

export function nowIso(): string {
  return new Date().toISOString();
}

export function periodKey(date: Date = new Date()): string {
  return date.toISOString().slice(0, 7);
}

export function periodStart(period: string): Date {
  return new Date(`${period}-01T00:00:00.000Z`);
}

export function periodEnd(period: string): Date {
  const start = periodStart(period);
  return new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1));
}

export function nextPeriod(period: string): string {
  const end = periodEnd(period);
  return end.toISOString().slice(0, 7);
}

export function previousPeriod(period: string): string {
  const start = periodStart(period);
  return new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() - 1, 1))
    .toISOString()
    .slice(0, 7);
}

export function daysInPeriod(period: string): number {
  const start = periodStart(period);
  const end = periodEnd(period);
  return Math.round((end.getTime() - start.getTime()) / 86_400_000);
}

export function daysRemainingInPeriod(period: string, now: Date = new Date()): number {
  const end = periodEnd(period);
  return Math.max(0, Math.ceil((end.getTime() - now.getTime()) / 86_400_000));
}

export function periodLabel(period: string): string {
  return new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(periodStart(period));
}

export function shortDate(iso: string): string {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(iso));
}

export function hourLabel(iso: string): string {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    timeZone: "UTC",
  }).format(new Date(iso));
}

export function relativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const minutes = Math.round(diff / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  return `${days}d ago`;
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 86_400_000);
}
