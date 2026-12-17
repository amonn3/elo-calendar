import { requireSession } from './auth.ts';
import { bookedEvent } from './booking.ts';
import { forgetExpired, hold, slotTaken, withOwnerLock } from './booking-lock.ts';
import { busyEvents } from './busy.ts';
import { AppError, assertSameOrigin, body, failure, json } from './config.ts';
import { query } from './database.ts';
import { createEvent } from './event-actions.ts';
import { forgetSlots } from './slot-cache.ts';
// Bookings on links that require approval wait here until their owner answers them in elo.
type RequestRow = { id: string; link_id: string; user_id: string; name: string; email: string; note: string; event_date: string; start_time: string; end_time: string; status: string; title: string; account_id: string; locale: string };
const ANSWERED = 'Este pedido já foi respondido.';
const nextDay = (key: string) => { const d = new Date(`${key}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); };
export async function listBookingRequests(request: Request) {
  try {
    const { user } = await requireSession(request); await forgetExpired();
    const rows = await query<RequestRow>("SELECT r.*, l.title FROM booking_requests r JOIN booking_links l ON l.id=r.link_id WHERE r.user_id=$1 AND r.status='pending' ORDER BY r.event_date, r.start_time", [user.id]);
    return json({ requests: rows.map(r => ({ id: r.id, title: r.title, name: r.name, email: r.email, note: r.note, date: r.event_date, start: r.start_time, end: r.end_time })) });
  } catch (error) { return failure(error, request); }
}
// Each request is answered once: the first answer claims it, and a second one finds nothing left to answer.
export async function answerBookingRequest(request: Request, id: string) {
  try {
    assertSameOrigin(request); const { user } = await requireSession(request); const data = await body(request);
    if (data.decision !== 'approve' && data.decision !== 'reject') throw new AppError('Responda com aprovar ou recusar.');
    await forgetExpired();
    const [found] = await query<{ user_id: string }>('SELECT user_id FROM booking_requests WHERE id=$1', [id]);
    if (!found) throw new AppError('Este pedido não existe mais.', 404);
    if (found.user_id !== user.id) throw new AppError('Este pedido pertence a outra pessoa.', 403);
    if (data.decision === 'reject') {
      const [gone] = await query<{ link_id: string }>("DELETE FROM booking_requests WHERE id=$1 AND user_id=$2 AND status='pending' RETURNING link_id", [id, user.id]);
      if (!gone) throw new AppError(ANSWERED, 409);
      forgetSlots(gone.link_id);
      return json({ ok: true });
    }
    const [claimed] = await query<RequestRow>("UPDATE booking_requests SET status='approving' WHERE id=$1 AND user_id=$2 AND status='pending' AND expires_at > $3 RETURNING *", [id, user.id, Date.now()]);
    if (!claimed) throw new AppError(ANSWERED, 409);
    const [link] = await query<{ title: string; account_id: string; locale: string }>('SELECT title, account_id, locale FROM booking_links WHERE id=$1', [claimed.link_id]);
    if (!link) throw new AppError('Este pedido não existe mais.', 404);
    const slot = { date: claimed.event_date, start: claimed.start_time, end: claimed.end_time };
    try {
      const invited = await withOwnerLock(user.id, async () => {
        // The calendars may have changed since the request was made: approving never writes over another commitment.
        const busy = (await busyEvents(user.id, slot.date, nextDay(slot.date))).some(e => !e.allDay && e.date === slot.date && e.start < slot.end && e.end > slot.start);
        if (busy || await slotTaken(user.id, slot.date, slot.start, slot.end, claimed.id)) {
          await query('DELETE FROM booking_requests WHERE id=$1', [claimed.id]);
          throw new AppError('Este horário não está mais livre na sua agenda. O pedido foi descartado.', 409);
        }
        const { invited } = await createEvent(user.id, bookedEvent(link, slot, claimed.name, claimed.email, claimed.note), [{ name: claimed.name, email: claimed.email }]);
        await query('DELETE FROM booking_requests WHERE id=$1', [claimed.id]);
        await hold(user.id, slot.date, slot.start, slot.end);
        return invited;
      });
      forgetSlots(claimed.link_id);
      return json({ ok: true, invited });
    } catch (error) {
      // A provider failure leaves the request pending, so the owner can try again.
      await query("UPDATE booking_requests SET status='pending' WHERE id=$1 AND status='approving'", [claimed.id]);
      throw error;
    }
  } catch (error) { return failure(error, request); }
}
