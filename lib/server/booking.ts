import { randomUUID } from 'node:crypto';
import { defangLinks } from '../booking-text.ts';
import { type CalendarEvent, zonedClock } from '../calendar.ts';
import { freeSlots, parseRollingDays, parseShareOptions, rollingWindow, slotRange, toUtc, type ShareOptions, type Slot } from '../free-slots.ts';
import { DEFAULT_LOCALE, type Locale, requestLocale } from '../i18n.ts';
import { messages } from '../messages/index.ts';
import { attemptsOf, clientIp, limit, recordAttempt, requireSession } from './auth.ts';
import { busyEvents } from './busy.ts';
import { validateTitle } from './calendly.ts';
import { AppError, appOrigin, assertSameOrigin, body, failure, json } from './config.ts';
import { digest, openToken, randomToken, sealToken, tokenContext } from './crypto.ts';
import { query } from './database.ts';
import { cacheSlots, cachedSlots, forgetSlots } from './slot-cache.ts';
import { assertWritable, createEvent } from './event-actions.ts';
import { hold, requestedSlots, slotTaken, withOwnerLock } from './booking-lock.ts';
// Native booking links: the owner opens a day and time window, picks the calendar that receives the bookings, and shares /agendar/<token>.
// A rolling link opens the next `rolling_days` days instead of fixed dates; its window is worked out from today on every read, so it never ends.
// The public page shows only free slots (never event titles); each booking re-checks every calendar before writing.
type LinkRow = { id: string; user_id: string; token: string; title: string; duration: number; date_from: string; date_to: string; work_start: string; work_end: string; weekdays_only: number; account_id: string; locale: string; requires_approval: number; rolling_days: number; created_at: number };
const TOKEN = /^[\w-]{43}$/;
const bookingUrl = (token: string) => `${appOrigin()}/agendar/${token}`;
const rollingDays = (row: LinkRow) => Number(row.rolling_days ?? 0);
const windowOf = (row: LinkRow, today: string) => rollingDays(row) ? rollingWindow(today, rollingDays(row)) : { dateFrom: row.date_from, dateTo: row.date_to };
const optionsOf = (row: LinkRow, today: string): ShareOptions => ({ duration: Number(row.duration), ...windowOf(row, today), workStart: row.work_start, workEnd: row.work_end, weekdaysOnly: Boolean(Number(row.weekdays_only)) });
const publicLink = (row: LinkRow, today: string) => ({ id: row.id, url: bookingUrl(openToken(row.token, tokenContext('booking_links', row.id, 'token'))), title: row.title, duration: Number(row.duration), ...windowOf(row, today), rollingDays: rollingDays(row), workStart: row.work_start, workEnd: row.work_end, weekdaysOnly: Boolean(Number(row.weekdays_only)), accountId: row.account_id, requireApproval: Boolean(Number(row.requires_approval)) });
export async function createBookingLink(request: Request) {
  try {
    assertSameOrigin(request); const { user } = await requireSession(request); const data = await body(request);
    const today = zonedClock(new Date()).date;
    // A rolling link sends no dates: today's window stands in for them, so the rest of the options are checked the same way.
    const rolling = data.rolling === true ? parseRollingDays(data.rollingDays) : 0;
    const options = data.rolling === true && !rolling ? null : parseShareOptions(rolling ? { ...data, ...rollingWindow(today, rolling) } : data, today);
    if (!options) throw new AppError('Escolha duração, período e horário de trabalho válidos.');
    const title = validateTitle(data.title);
    const accountId = typeof data.accountId === 'string' ? data.accountId : '';
    if (!accountId || accountId.length > 4096) throw new AppError('Escolha a agenda que vai receber os agendamentos.');
    await assertWritable(user.id, accountId);
    // With approval, a booking waits for the owner instead of going straight into the calendar.
    // A rolling link is usually public (a portfolio button), so it asks for approval unless the owner turns it off.
    const requireApproval = data.requireApproval === true || (rolling > 0 && data.requireApproval === undefined);
    const token = randomToken(); const id = randomUUID();
    await query('INSERT INTO booking_links (id,user_id,token_hash,token,title,duration,date_from,date_to,work_start,work_end,weekdays_only,account_id,locale,requires_approval,rolling_days,created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)',
      [id, user.id, digest(token), sealToken(token, tokenContext('booking_links', id, 'token')), title, options.duration, options.dateFrom, options.dateTo, options.workStart, options.workEnd, options.weekdaysOnly ? 1 : 0, accountId, requestLocale(request), requireApproval ? 1 : 0, rolling, Date.now()]);
    return json({ id, url: bookingUrl(token) }, 201);
  } catch (error) { return failure(error, request); }
}
// Links whose last day has passed are left out; they stop accepting bookings on their own. Rolling links have no last day.
export async function listBookingLinks(request: Request) {
  try {
    const { user } = await requireSession(request); const today = zonedClock(new Date()).date;
    const rows = await query<LinkRow>('SELECT * FROM booking_links WHERE user_id=$1 AND (rolling_days>0 OR date_to>=$2) ORDER BY created_at DESC', [user.id, today]);
    return json({ links: rows.map(row => publicLink(row, today)) });
  } catch (error) { return failure(error, request); }
}
export async function deleteBookingLink(request: Request, id: string) {
  try {
    assertSameOrigin(request); const { user } = await requireSession(request);
    const deleted = await query('DELETE FROM booking_links WHERE id=$1 AND user_id=$2 RETURNING id', [id, user.id]);
    if (!deleted.length) throw new AppError('Link de agendamento não encontrado.', 404);
    forgetSlots(id);
    return json({ ok: true });
  } catch (error) { return failure(error, request); }
}
async function linkByToken(token: string) {
  if (!TOKEN.test(token)) return null;
  const [row] = await query<LinkRow & { owner_name: string }>('SELECT l.*, u.name AS owner_name FROM booking_links l JOIN users u ON u.id=l.user_id WHERE l.token_hash=$1', [digest(token)]);
  return row && (rollingDays(row) > 0 || row.date_to >= zonedClock(new Date()).date) ? row : null;
}
async function openSlots(row: LinkRow): Promise<Slot[]> {
  const now = zonedClock(new Date()); const options = optionsOf(row, now.date); const { from, to } = slotRange(options, now.date);
  let events;
  try { events = [...await busyEvents(row.user_id, from, to), ...await requestedSlots(row.user_id, from, to)]; }
  catch { throw new AppError('Os horários deste link estão indisponíveis no momento. Tente novamente em instantes.', 503); }
  return freeSlots(events, options, now);
}
export type PublicBooking = { status: 'ok'; title: string; owner: string; duration: number; slots: Slot[] } | { status: 'gone' } | { status: 'error' } | { status: 'limited' };
export const PAGE_VIEWS_PER_IP = 60;
// Used by the server-rendered public page.
// Visits read the slots from the short cache; only a miss reads the owner's calendars.
export async function publicBooking(token: string, ip = 'local'): Promise<PublicBooking> {
  // Unauthenticated visits are limited per IP, like bookings, so the page cannot be hammered.
  try { await limit(`booking-page:${ip}`, PAGE_VIEWS_PER_IP); } catch { return { status: 'limited' }; }
  const row = await linkByToken(token); if (!row) return { status: 'gone' };
  try {
    let slots = cachedSlots(row.id);
    if (!slots) { slots = await openSlots(row); cacheSlots(row.id, slots); }
    return { status: 'ok', title: row.title, owner: row.owner_name, duration: Number(row.duration), slots };
  } catch { return { status: 'error' }; }
}
// The same data for a page that stays open: it asks again from time to time, so a rolling link moves to the next day without a reload.
// It goes through the same per-IP limit and slot cache as a visit.
const PAGE_STATUS = { ok: 200, gone: 404, limited: 429, error: 503 } as const;
export async function publicSlots(request: Request, token: string) {
  const page = await publicBooking(token, clientIp(request));
  return json(page, PAGE_STATUS[page.status]);
}
// The event is written in the owner's language, chosen when the link was created.
export function bookedEvent(link: { title: string; account_id: string; locale: string }, slot: { date: string; start: string; end: string }, name: string, email: string, note: string): CalendarEvent {
  const t = messages[(link.locale as Locale) in messages ? link.locale as Locale : DEFAULT_LOCALE].booking;
  return { id: '', accountId: link.account_id, title: t.eventTitle(link.title, name), date: slot.date, start: slot.start, end: slot.end, location: '', description: t.eventDescription(name, email, note) };
}
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/;
// Daily caps count only bookings that were written, so failed or rejected attempts never use them up.
const DAY_MS = 24 * 60 * 60_000;
export const BOOKINGS_PER_LINK_PER_DAY = 20;
export const BOOKINGS_PER_EMAIL_PER_DAY = 2;
const LINK_FULL = 'Este link atingiu o limite de agendamentos de hoje. Tente novamente amanhã.';
const EMAIL_FULL = 'Você já fez o máximo de agendamentos permitido neste link hoje.';
// A request waits for the owner, at most until the slot starts or for 48 h, and nothing is written to the calendar yet.
const REQUEST_MS = 48 * 60 * 60_000;
async function requestApproval(row: LinkRow, slot: Slot, name: string, email: string, note: string, linkKey: string, emailKey: string) {
  const expires = Math.min(Date.parse(toUtc(slot.date, slot.start)), Date.now() + REQUEST_MS);
  const requested = await withOwnerLock(row.user_id, async () => {
    if (await slotTaken(row.user_id, slot.date, slot.start, slot.end)) return false;
    await query('INSERT INTO booking_requests (id,link_id,user_id,name,email,note,event_date,start_time,end_time,status,expires_at,created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)',
      [randomUUID(), row.id, row.user_id, name, email, note, slot.date, slot.start, slot.end, 'pending', expires, Date.now()]);
    return true;
  });
  if (!requested) throw new AppError('Este horário não está mais livre. Escolha outro.', 409);
  // A request counts towards the daily caps like a written booking.
  await recordAttempt(linkKey, DAY_MS); await recordAttempt(emailKey, DAY_MS);
  forgetSlots(row.id);
  return { date: slot.date, start: slot.start, end: slot.end, pending: true };
}
export async function book(request: Request, token: string) {
  try {
    assertSameOrigin(request);
    await limit(`booking:${clientIp(request)}`, 20);
    const row = await linkByToken(token); if (!row) throw new AppError('Link de agendamento não encontrado.', 404);
    const data = await body(request);
    const rawName = typeof data.name === 'string' ? data.name.replace(/\s+/g, ' ').trim() : ''; const email = typeof data.email === 'string' ? data.email.trim() : '';
    const rawNote = typeof data.note === 'string' ? data.note.trim() : '';
    if (rawName.length < 2 || rawName.length > 80 || email.length > 254 || !EMAIL.test(email) || rawNote.length > 1000) throw new AppError('Informe seu nome e um e-mail válido.');
    // Limits apply to what the booker typed; defanging only runs afterwards and may add a few characters.
    const name = defangLinks(rawName); const note = defangLinks(rawNote);
    const linkKey = `booking-link:${row.id}`;
    if (await attemptsOf(linkKey) >= BOOKINGS_PER_LINK_PER_DAY) throw new AppError(LINK_FULL, 429);
    const emailKey = `booking-email:${row.id}:${email.toLowerCase()}`;
    if (await attemptsOf(emailKey) >= BOOKINGS_PER_EMAIL_PER_DAY) throw new AppError(EMAIL_FULL, 429);
    const slot = (await openSlots(row)).find(s => s.date === data.date && s.start === data.start);
    if (!slot) throw new AppError('Este horário não está mais livre. Escolha outro.', 409);
    if (Number(row.requires_approval)) return json(await requestApproval(row, slot, name, email, note, linkKey, emailKey), 202);
    const held = await withOwnerLock(row.user_id, async () => {
      if (await slotTaken(row.user_id, slot.date, slot.start, slot.end)) return false;
      await hold(row.user_id, slot.date, slot.start, slot.end);
      return true;
    });
    if (!held) throw new AppError('Este horário não está mais livre. Escolha outro.', 409);
    // The booker is invited, so the meeting lands on both sides; the owner organizes it from the link's calendar.
    let invited: boolean;
    try {
      ({ invited } = await createEvent(row.user_id, bookedEvent(row, slot, name, email, note), [{ name, email }]));
    } catch (error) {
      await query('DELETE FROM booking_holds WHERE user_id=$1 AND event_date=$2 AND start_time=$3 AND end_time=$4', [row.user_id, slot.date, slot.start, slot.end]);
      throw error instanceof AppError && error.status === 403 ? new AppError('Os horários deste link estão indisponíveis no momento. Tente novamente em instantes.', 503) : error;
    }
    await recordAttempt(linkKey, DAY_MS); await recordAttempt(emailKey, DAY_MS);
    forgetSlots(row.id);
    return json({ date: slot.date, start: slot.start, end: slot.end, invited }, 201);
  } catch (error) { return failure(error, request); }
}
