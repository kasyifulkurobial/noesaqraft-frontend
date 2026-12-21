/** Format an ISO date or date-only string for display, or return '—' when empty. */
export function formatDate(value: string | null | undefined): string {
  if (!value) return '—';
  return new Date(value).toLocaleDateString('en-GB', { year: 'numeric', month: 'short', day: 'numeric' });
}

/** A calendar day the API returns as midnight UTC (`2026-12-31T00:00:00.000Z`): shown as that day in every time zone. */
export function formatCalendarDate(value: string | null | undefined): string {
  if (!value) return '—';
  return new Date(`${value.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', year: 'numeric', month: 'short', day: 'numeric' });
}

/**
 * Calendar dates for form defaults, in the time zone of the user's device (an ISO string would give the UTC day,
 * which is yesterday in Jakarta between 00:00 and 07:00).
 */
export function localIso(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function todayIso(): string {
  return localIso(new Date());
}

/** `days` after a `YYYY-MM-DD` date (today when omitted), as a `YYYY-MM-DD` date. */
export function addDaysIso(days: number, from?: string | null): string {
  const [y, m, d] = (from || todayIso()).split('-').map(Number) as [number, number, number];
  return localIso(new Date(y, m - 1, d + days));
}

export function monthStartIso(): string {
  const d = new Date();
  return localIso(new Date(d.getFullYear(), d.getMonth(), 1));
}

export function monthEndIso(): string {
  const d = new Date();
  return localIso(new Date(d.getFullYear(), d.getMonth() + 1, 0));
}

export function yearStartIso(): string {
  return `${new Date().getFullYear()}-01-01`;
}
