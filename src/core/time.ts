const DAY = 86_400_000;

export const days = (n: number) => n * DAY;

export function addDays(iso: string, n: number): string {
  return new Date(Date.parse(iso) + n * DAY).toISOString();
}

export function daysBetween(fromIso: string, toIso: string): number {
  return (Date.parse(toIso) - Date.parse(fromIso)) / DAY;
}

/** ISO 8601 week label, for example 2026-W50. The weekly float is paid once per label. */
export function isoWeek(iso: string): string {
  const d = new Date(iso);
  const date = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dayNum = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - dayNum);
  const yearStart = Date.UTC(date.getUTCFullYear(), 0, 1);
  const week = Math.ceil(((date.getTime() - yearStart) / DAY + 1) / 7);
  return `${date.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

/** Minutes the time zone is ahead of UTC at a given instant. */
export function zoneOffsetMinutes(atMs: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(atMs));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const asUtc = Date.UTC(
    get("year"),
    get("month") - 1,
    get("day"),
    get("hour"),
    get("minute"),
    get("second"),
  );
  return Math.round((asUtc - Math.floor(atMs / 1000) * 1000) / 60000);
}

/** The last second of a calendar day (YYYY-MM-DD) in a time zone, as an ISO instant. */
export function endOfDay(day: string, timeZone = "UTC"): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error("A due date is a calendar day, YYYY-MM-DD");
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  const local = Date.UTC(y, m - 1, d, 23, 59, 59);
  let guess = local;
  for (let i = 0; i < 3; i++) guess = local - zoneOffsetMinutes(guess, timeZone) * 60000;
  return new Date(guess).toISOString();
}

/** Calendar day (YYYY-MM-DD) of an instant in a time zone. */
export function dayIn(iso: string, timeZone = "UTC"): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(iso));
}
