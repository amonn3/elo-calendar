import { createHash } from 'node:crypto';
import { zonedClock } from '../calendar.ts';
import { CALENDAR_TIME_ZONE, freeSlots, parseShareOptions, slotRange, toUtc } from '../free-slots.ts';
import { cookieValue, requireSession } from './auth.ts';
import { busyEvents } from './busy.ts';
import { AppError, appOrigin, assertSameOrigin, body, failure, json } from './config.ts';
import { digest, openToken, randomToken, sealToken, tokenContext } from './crypto.ts';
import { query } from './database.ts';
// Calendly does not accept busy times from other apps: it only checks calendars connected inside Calendly.
// So elo computes the free slots across every calendar it can read and creates a one-off Calendly event type offering only those slots.
// https://developer.calendly.com/api-docs/calendly-api/event-types/create-one-off-event-type
const AUTHORIZE = 'https://auth.calendly.com/oauth/authorize';
const TOKEN = 'https://auth.calendly.com/oauth/token';
const REVOKE = 'https://auth.calendly.com/oauth/revoke';
const API = 'https://api.calendly.com';
const SCOPE = 'users:read event_types:write';
export type CalendlyRow = { user_id: string; calendly_user_uri: string; name: string; email: string; scheduling_url: string; access_token: string; refresh_token: string; expires_at: number };
export function calendlyConfigured() { return Boolean(process.env.CALENDLY_CLIENT_ID && process.env.CALENDLY_CLIENT_SECRET); }
function calendlyConfig() {
  const id = process.env.CALENDLY_CLIENT_ID; const secret = process.env.CALENDLY_CLIENT_SECRET;
  if (!id || !secret) throw new AppError('A integração com Calendly ainda não foi configurada.', 503);
  return { id, secret, redirect: `${appOrigin()}/api/calendly/callback` };
}
export async function getCalendly(userId: string) { const [row] = await query<CalendlyRow>('SELECT * FROM calendly_connections WHERE user_id=$1', [userId]); return row ?? null; }
export const publicCalendly = (row: CalendlyRow | null) => ({ configured: calendlyConfigured(), connected: Boolean(row), name: row?.name ?? '', email: row?.email ?? '' });
type Tokens = { access_token: string; refresh_token?: string; expires_in: number };
async function exchange(params: Record<string, string>): Promise<Tokens> {
  const config = calendlyConfig();
  const response = await fetch(TOKEN, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: `Basic ${Buffer.from(`${config.id}:${config.secret}`).toString('base64')}` }, body: new URLSearchParams({ client_id: config.id, ...params }), cache: 'no-store', signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw new AppError('A autorização expirou ou foi recusada. Conecte a conta novamente.', 409);
  const tokens = await response.json();
  if (typeof tokens.access_token !== 'string' || !Number.isFinite(Number(tokens.expires_in))) throw new AppError('Resposta de autorização inválida.', 502);
  return tokens;
}
async function calendlyFetch<T>(token: string, path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers); headers.set('Authorization', `Bearer ${token}`); if (init.body) headers.set('Content-Type', 'application/json');
  const response = await fetch(`${API}${path}`, { ...init, headers, cache: 'no-store', signal: AbortSignal.timeout(20_000) });
  if (!response.ok) {
    const status = response.status;
    throw new AppError(status === 401 || status === 403 ? 'A conta Calendly precisa de autorização. Conecte-a novamente.' : status === 429 ? 'O provedor está limitando as consultas. Tente novamente em instantes.' : 'O Calendly não aceitou criar o link. Tente novamente em instantes.', status === 401 || status === 403 ? 409 : 502);
  }
  return response.json();
}
// Calendly refresh tokens are single-use: every refresh returns a new one that must replace the old one before anything else uses it.
// Calendly tokens are sealed to their owner's row (one Calendly connection per user) and column.
const sealCalendly = (userId: string, column: 'access_token' | 'refresh_token', value: string) => sealToken(value, tokenContext('calendly_connections', userId, column));
const openCalendly = (userId: string, column: 'access_token' | 'refresh_token', value: string) => openToken(value, tokenContext('calendly_connections', userId, column));
const refreshing = new Map<string, Promise<string>>();
export async function calendlyAccessToken(row: CalendlyRow) {
  if (Number(row.expires_at) > Date.now() + 60_000) return openCalendly(row.user_id, 'access_token', row.access_token);
  const existing = refreshing.get(row.user_id); if (existing) return existing;
  const work = (async () => {
    const current = await getCalendly(row.user_id);
    if (!current) throw new AppError('Conecte sua conta Calendly para compartilhar horários.', 409);
    if (Number(current.expires_at) > Date.now() + 60_000) return openCalendly(current.user_id, 'access_token', current.access_token);
    const tokens = await exchange({ grant_type: 'refresh_token', refresh_token: openCalendly(current.user_id, 'refresh_token', current.refresh_token) });
    if (!tokens.refresh_token) throw new AppError('Resposta de autorização inválida.', 502);
    await query('UPDATE calendly_connections SET access_token=$1, refresh_token=$2, expires_at=$3 WHERE user_id=$4', [sealCalendly(current.user_id, 'access_token', tokens.access_token), sealCalendly(current.user_id, 'refresh_token', tokens.refresh_token as string), Date.now() + Number(tokens.expires_in) * 1000, current.user_id]);
    return tokens.access_token;
  })().finally(() => refreshing.delete(row.user_id));
  refreshing.set(row.user_id, work); return work;
}
const FLOW_COOKIE = 'elo-oauth-calendly';
function flowCookie(token: string, maxAge = 600) { return `${FLOW_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`; }
// Same PKCE flow as Google and Microsoft: the transaction is bound to the session and the browser, and the callback can only use it once.
export async function startCalendly(request: Request) {
  try {
    assertSameOrigin(request); const session = await requireSession(request); const config = calendlyConfig();
    const state = randomToken(); const verifier = randomToken(); const browser = randomToken(); const protectedVerifier = sealToken(verifier, tokenContext('oauth_transactions', session.user.id, 'calendly'));
    await query('DELETE FROM oauth_transactions WHERE expires_at <= $1', [Date.now()]);
    await query('INSERT INTO oauth_transactions (state_hash,user_id,session_hash,provider,verifier,browser_hash,expires_at) VALUES ($1,$2,$3,$4,$5,$6,$7)', [digest(state), session.user.id, session.sessionHash, 'calendly', protectedVerifier, digest(browser), Date.now() + 600_000]);
    const url = new URL(AUTHORIZE);
    url.search = new URLSearchParams({ client_id: config.id, redirect_uri: config.redirect, response_type: 'code', scope: SCOPE, state, code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256' }).toString();
    const response = json({ url: url.toString() }); response.headers.set('Set-Cookie', flowCookie(browser)); return response;
  } catch (error) { return failure(error, request); }
}
export async function finishCalendly(request: Request) {
  let destination = '/?calendly_error=1';
  try {
    const session = await requireSession(request); const config = calendlyConfig(); const url = new URL(request.url);
    const state = url.searchParams.get('state') || ''; const browser = cookieValue(request.headers.get('cookie'), FLOW_COOKIE);
    if (!/^[\w-]{43}$/.test(state) || !browser) throw new AppError('Autorização inválida.');
    const [transaction] = await query<{ verifier: string }>('DELETE FROM oauth_transactions WHERE state_hash=$1 AND user_id=$2 AND session_hash=$3 AND provider=$4 AND browser_hash=$5 AND expires_at>$6 RETURNING verifier', [digest(state), session.user.id, session.sessionHash, 'calendly', digest(browser), Date.now()]);
    if (!transaction || url.searchParams.has('error')) throw new AppError('Autorização cancelada.');
    const code = url.searchParams.get('code'); if (!code || code.length > 4096) throw new AppError('Código de autorização inválido.');
    const tokens = await exchange({ grant_type: 'authorization_code', code, redirect_uri: config.redirect, code_verifier: openToken(transaction.verifier, tokenContext('oauth_transactions', session.user.id, 'calendly')) });
    if (!tokens.refresh_token) throw new AppError('O provedor não concedeu acesso offline. Revogue o acesso ao elo e conecte novamente.');
    const { resource: me } = await calendlyFetch<{ resource: { uri: string; name: string; email: string; scheduling_url: string } }>(tokens.access_token, '/users/me');
    if (!me?.uri || !me.email) throw new AppError('Não foi possível identificar a conta.');
    await query(`INSERT INTO calendly_connections (user_id,calendly_user_uri,name,email,scheduling_url,access_token,refresh_token,expires_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(user_id) DO UPDATE SET calendly_user_uri=excluded.calendly_user_uri, name=excluded.name, email=excluded.email, scheduling_url=excluded.scheduling_url, access_token=excluded.access_token, refresh_token=excluded.refresh_token, expires_at=excluded.expires_at`, [session.user.id, me.uri, me.name || me.email, me.email, me.scheduling_url || '', sealCalendly(session.user.id, 'access_token', tokens.access_token), sealCalendly(session.user.id, 'refresh_token', tokens.refresh_token as string), Date.now() + Number(tokens.expires_in) * 1000]);
    destination = '/?calendly=connected';
  } catch { /* Tokens and provider responses never go into the URL or logs. */ }
  return new Response(null, { status: 303, headers: { Location: `${appOrigin()}${destination}`, 'Set-Cookie': flowCookie('', 0), 'Cache-Control': 'no-store' } });
}
// Ends the grant at Calendly after the row is gone. Best effort, like the Google revocation:
// https://developer.calendly.com/api-docs/calendly-api/oauth/revoke-access-token
async function revokeCalendly(row: CalendlyRow) {
  try {
    const config = calendlyConfig();
    const token = openCalendly(row.user_id, 'refresh_token', row.refresh_token);
    await fetch(REVOKE, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: config.id, client_secret: config.secret, token }), cache: 'no-store', signal: AbortSignal.timeout(5_000) });
  } catch { /* Already revoked, unconfigured or unreachable: the tokens are gone from elo either way. */ }
}
export async function disconnectCalendly(request: Request) {
  try {
    assertSameOrigin(request); const { user } = await requireSession(request);
    const [removed] = await query<CalendlyRow>('DELETE FROM calendly_connections WHERE user_id=$1 RETURNING *', [user.id]);
    if (removed) await revokeCalendly(removed);
    return json({ ok: true });
  } catch (error) { return failure(error, request); }
}
export function validateTitle(value: unknown) {
  const title = typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
  if (title.length < 1 || title.length > 60) throw new AppError('Dê ao link um nome de até 60 caracteres.');
  return title;
}
export async function shareFreeTimes(request: Request) {
  try {
    assertSameOrigin(request); const { user } = await requireSession(request); const data = await body(request);
    const now = zonedClock(new Date());
    const options = parseShareOptions(data, now.date); if (!options) throw new AppError('Escolha duração, período e horário de trabalho válidos.');
    const title = validateTitle(data.title);
    const row = await getCalendly(user.id); if (!row) throw new AppError('Conecte sua conta Calendly para compartilhar horários.', 409);
    const { from, to } = slotRange(options, now.date);
    const slots = freeSlots(await busyEvents(user.id, from, to), options, now);
    if (!slots.length) throw new AppError('Nenhum horário livre com essas opções. Aumente o período ou o horário de trabalho.', 422);
    const token = await calendlyAccessToken(row);
    const { resource } = await calendlyFetch<{ resource: { scheduling_url?: string } }>(token, '/one_off_event_types', { method: 'POST', body: JSON.stringify({
      name: title, host: row.calendly_user_uri, duration: options.duration, timezone: CALENDAR_TIME_ZONE,
      date_setting: { type: 'spots', spots: slots.map(s => ({ start_time: toUtc(s.date, s.start), end_time: toUtc(s.date, s.end) })) },
    }) });
    if (!resource?.scheduling_url?.startsWith('https://')) throw new AppError('O Calendly não aceitou criar o link. Tente novamente em instantes.', 502);
    return json({ url: resource.scheduling_url, slots: slots.length, from: slots[0].date, to: slots[slots.length - 1].date }, 201);
  } catch (error) { return failure(error, request); }
}
