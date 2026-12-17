import { CALENDAR_TIME_ZONE, type CalendarEvent, minutes } from './calendar.ts';
// Free time is computed in the calendar zone (wall-clock YYYY-MM-DD / HH:MM, like the grid) and converted to UTC only when sent out.
// America/Fortaleza has had no daylight saving since 2000, so its offset is a constant.
export const CALENDAR_UTC_OFFSET = '-03:00';
export const SHARE_DURATIONS = [15, 30, 45, 60] as const;
// A link opens at most this many days, matching the range the calendar sync reads in one go.
export const MAX_SHARE_DAYS = 31;
// Calendly receives each slot as one spot; a bounded list keeps the request small and the page readable.
export const MAX_SPOTS = 200;
export type ShareOptions = { duration: number; dateFrom: string; dateTo: string; workStart: string; workEnd: string; weekdaysOnly: boolean };
export type Slot = { date: string; start: string; end: string };
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const pad = (n: number) => String(n).padStart(2, '0');
const clock = (m: number) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
function addDaysKey(key: string, n: number) { const d = new Date(`${key}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
// Like addDaysKey, but safe for form input: an empty or invalid key gives '' instead of throwing a RangeError.
export const shiftDateKey = (key: string, n: number) => isDateKey(key) ? addDaysKey(key, n) : '';
const weekday = (key: string) => new Date(`${key}T12:00:00Z`).getUTCDay();
const DATE = /^\d{4}-\d{2}-\d{2}$/;
// A real calendar day as YYYY-MM-DD. A cleared date input sends '', which is not one.
export const isDateKey = (key: string) => DATE.test(key) && !Number.isNaN(Date.parse(`${key}T12:00:00Z`)) && new Date(`${key}T12:00:00Z`).toISOString().slice(0, 10) === key;
const validDate = isDateKey;
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000);
// The day window runs from dateFrom to dateTo inclusive, starts today at the earliest and spans at most MAX_SHARE_DAYS days.
export function parseShareOptions(data: Record<string, unknown>, today: string): ShareOptions | null {
  const duration = Number(data.duration);
  const dateFrom = String(data.dateFrom ?? ''); const dateTo = String(data.dateTo ?? '');
  const workStart = String(data.workStart ?? ''); const workEnd = String(data.workEnd ?? '');
  if (!(SHARE_DURATIONS as readonly number[]).includes(duration)) return null;
  if (!validDate(dateFrom) || !validDate(dateTo) || dateFrom < today || dateTo < dateFrom || daysBetween(dateFrom, dateTo) >= MAX_SHARE_DAYS) return null;
  if (!TIME.test(workStart) || !TIME.test(workEnd) || minutes(workEnd) - minutes(workStart) < duration) return null;
  return { duration, dateFrom, dateTo, workStart, workEnd, weekdaysOnly: data.weekdaysOnly === true };
}
// A rolling link has no fixed dates: it keeps the number of days ahead it opens, and its window is worked out from today on every read,
// so it moves one day forward each day with no job behind it. The window runs from today to today + days, inclusive, like the issue asks.
export const ROLLING_DAYS = 15;
// Today plus `days` must fit in MAX_SHARE_DAYS days, the most one calendar read covers.
export const MAX_ROLLING_DAYS = MAX_SHARE_DAYS - 1;
export const rollingWindow = (today: string, days: number) => ({ dateFrom: today, dateTo: addDaysKey(today, days) });
// A whole number of days between 1 and MAX_ROLLING_DAYS; anything else is 0, which means the link is not rolling.
export function parseRollingDays(value: unknown) {
  const days = value === undefined ? ROLLING_DAYS : typeof value === 'number' || typeof value === 'string' ? Number(value) : NaN;
  return Number.isInteger(days) && days >= 1 && days <= MAX_ROLLING_DAYS ? days : 0;
}
// Slots start on the duration grid inside working hours, skip anything that overlaps a timed event from any calendar,
// and never start before `now` plus a short notice. All-day entries (holidays, trips) do not block time, as in the conflict view.
export function freeSlots(events: CalendarEvent[], options: ShareOptions, now: { date: string; minutes: number }, noticeMinutes = 60): Slot[] {
  const slots: Slot[] = []; const open = minutes(options.workStart); const close = minutes(options.workEnd);
  const busy = new Map<string, [number, number][]>();
  for (const e of events) { if (e.allDay) continue; const list = busy.get(e.date) ?? []; list.push([minutes(e.start), minutes(e.end)]); busy.set(e.date, list); }
  for (let date = options.dateFrom; date <= options.dateTo; date = addDaysKey(date, 1)) {
    if (date < now.date) continue;
    const day = weekday(date);
    if (options.weekdaysOnly && (day === 0 || day === 6)) continue;
    const earliest = date === now.date ? now.minutes + noticeMinutes : 0;
    for (let start = open; start + options.duration <= close; start += options.duration) {
      const end = start + options.duration;
      if (start < earliest) continue;
      if ((busy.get(date) ?? []).some(([from, to]) => from < end && start < to)) continue;
      slots.push({ date, start: clock(start), end: clock(end) });
      if (slots.length >= MAX_SPOTS) return slots;
    }
  }
  return slots;
}
// Sync ranges end exclusively, like /api/calendar.
export const slotRange = (options: Pick<ShareOptions, 'dateFrom' | 'dateTo'>, today: string) => ({ from: options.dateFrom < today ? today : options.dateFrom, to: addDaysKey(options.dateTo, 1) });
export const toUtc = (date: string, time: string) => new Date(`${date}T${time}:00${CALENDAR_UTC_OFFSET}`).toISOString();
export { CALENDAR_TIME_ZONE };
