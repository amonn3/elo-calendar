import { AppError } from './config.ts';
import { query } from './database.ts';
// Only one booking per owner runs its check-and-hold step at a time; the lock expires on its own if a request dies midway.
const OWNER_LOCK_MS = 15_000;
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
// Call it inside withOwnerLock.
export async function slotTaken(userId: string, date: string, start: string, end: string) {
  await query('DELETE FROM booking_holds WHERE expires_at <= $1', [Date.now()]);
  return (await query('SELECT 1 FROM booking_holds WHERE user_id=$1 AND event_date=$2 AND start_time < $3 AND end_time > $4', [userId, date, end, start])).length > 0;
}
