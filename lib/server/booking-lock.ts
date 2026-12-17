import type { CalendarEvent } from '../calendar.ts';
import { AppError } from './config.ts';
import { query } from './database.ts';
// Only one booking per owner runs its check-and-hold step at a time; the lock expires on its own if a request dies midway.
const OWNER_LOCK_MS = 15_000;
// Holds expire quickly: they only cover the moments before the new event shows up when the calendars are read again.
export const HOLD_MS = 2 * 60_000;
export async function hold(userId: string, date: string, start: string, end: string) {
  await query('INSERT INTO booking_holds (user_id,event_date,start_time,end_time,expires_at) VALUES ($1,$2,$3,$4,$5)', [userId, date, start, end, Date.now() + HOLD_MS]);
}
export async function withOwnerLock<T>(userId: string, work: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    await query('DELETE FROM booking_owner_locks WHERE expires_at <= $1', [Date.now()]);
    const taken = await query('INSERT INTO booking_owner_locks (user_id, expires_at) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING user_id', [userId, Date.now() + OWNER_LOCK_MS]);
    if (taken.length) break;
    if (attempt >= 20) throw new AppError('Este horário não está mais livre. Escolha outro.', 409);
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  try { return await work(); }
  finally { await query('DELETE FROM booking_owner_locks WHERE user_id = $1', [userId]); }
}
// A hold covers the whole slot, so any overlapping booking is refused, even from another link with a different duration.
// Requests waiting for the owner's approval hold their slot the same way, until they are answered or expire. Call it inside withOwnerLock.
// A request being approved leaves itself out of the check.
export async function slotTaken(userId: string, date: string, start: string, end: string, exceptRequest = '') {
  await forgetExpired();
  const overlap = 'user_id=$1 AND event_date=$2 AND start_time < $3 AND end_time > $4';
  return (await query(`SELECT 1 FROM booking_holds WHERE ${overlap} UNION ALL SELECT 1 FROM booking_requests WHERE ${overlap} AND id <> $5`, [userId, date, end, start, exceptRequest])).length > 0;
}
export async function forgetExpired() {
  await query('DELETE FROM booking_holds WHERE expires_at <= $1', [Date.now()]);
  await query("DELETE FROM booking_requests WHERE expires_at <= $1 AND status='pending'", [Date.now()]);
}
// Pending requests, shaped like calendar events so the public page leaves their slots out.
export async function requestedSlots(userId: string, from: string, to: string): Promise<CalendarEvent[]> {
  const rows = await query<{ id: string; event_date: string; start_time: string; end_time: string }>('SELECT id,event_date,start_time,end_time FROM booking_requests WHERE user_id=$1 AND event_date >= $2 AND event_date < $3 AND expires_at > $4', [userId, from, to, Date.now()]);
  return rows.map(r => ({ id: `request:${r.id}`, title: '', date: r.event_date, start: r.start_time, end: r.end_time, accountId: '', location: '', description: '' }));
}
