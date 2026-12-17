import { randomUUID } from 'node:crypto';
import { AppError, assertSameOrigin, body, failure, json } from './config.ts';
import { digest, hashPassword, needsRehash, randomToken, verifyPassword } from './crypto.ts';
import { query } from './database.ts';
const SESSION_AGE = 7 * 24 * 60 * 60 * 1000;
const LOGIN_FAILURES = 8;
const REGISTRATIONS_PER_HOUR = 10;
const PASSWORD_INVALID = 'Informe a senha atual e uma nova senha com 12 a 128 caracteres.';
const REGISTER_FAILED = 'Não foi possível criar a conta com esses dados. Confira as informações ou, se você já tem conta, use Entrar.';
export const SESSION_COOKIE = process.env.NODE_ENV === 'production' ? '__Host-elo-session' : 'elo-session';
export type User = { id: string; email: string; name: string };
export function cookieValue(header: string | null, name: string) { return (header || '').split(';').map(v => v.trim()).find(v => v.startsWith(`${name}=`))?.slice(name.length + 1) || ''; }
export function sessionCookie(token: string, maxAge = SESSION_AGE / 1000) { return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`; }
export async function getSession(cookie: string | null) {
  const token = cookieValue(cookie, SESSION_COOKIE);
  if (!/^[\w-]{43}$/.test(token)) return null;
  const [row] = await query<User & { token_hash: string }>(`SELECT u.id, u.email, u.name, s.token_hash FROM users u JOIN sessions s ON s.user_id = u.id WHERE s.token_hash = $1 AND s.expires_at > $2`, [digest(token), Date.now()]);
  return row ? { user: { id: row.id, name: row.name, email: row.email }, sessionHash: row.token_hash } : null;
}
export async function requireSession(request: Request) {
  const session = await getSession(request.headers.get('cookie'));
  if (!session) throw new AppError('Entre na sua conta para continuar.', 401);
  return session;
}
const LIMIT_WINDOW = 15 * 60_000;
const tooMany = (windowMs = LIMIT_WINDOW) => new AppError(windowMs === LIMIT_WINDOW ? 'Muitas tentativas. Aguarde 15 minutos antes de tentar novamente.' : 'Muitas tentativas. Aguarde um pouco antes de tentar novamente.', 429);
// Counters live in rate_limits under a hashed key and reset when their window ends.
export async function recordAttempt(key: string, windowMs = LIMIT_WINDOW) {
  const now = Date.now(); const hashed = digest(key);
  // Sweep every expired counter, not only this key, so one-off IPs and emails do not pile up.
  await query('DELETE FROM rate_limits WHERE expires_at <= $1', [now]);
  const [row] = await query<{ attempts: number }>('INSERT INTO rate_limits (key, attempts, expires_at) VALUES ($1, 1, $2) ON CONFLICT(key) DO UPDATE SET attempts = rate_limits.attempts + 1 RETURNING attempts', [hashed, now + windowMs]);
  return Number(row.attempts);
}
export async function attemptsOf(key: string) {
  const [row] = await query<{ attempts: number }>('SELECT attempts FROM rate_limits WHERE key = $1 AND expires_at > $2', [digest(key), Date.now()]);
  return row ? Number(row.attempts) : 0;
}
export async function clearAttempts(key: string) { await query('DELETE FROM rate_limits WHERE key = $1', [digest(key)]); }
// Checks a counter without adding to it, for limits that only count failures.
export async function assertBelow(key: string, maximum: number) {
  if (await attemptsOf(key) >= maximum) throw tooMany();
}
// Counts every call, successful or not: use it for volume limits such as requests per IP.
export async function limit(key: string, maximum: number, windowMs = LIMIT_WINDOW) {
  if (await recordAttempt(key, windowMs) > maximum) throw tooMany(windowMs);
}
// Vercel overwrites x-vercel-forwarded-for; never trust a client-supplied x-forwarded-for.
// Pages pass the result of next/headers, which is not a plain Headers: telling the two apart by a 'headers' key picked the wrong one in production.
export function clientIp(source: Pick<Request, 'headers'> | Pick<Headers, 'get'>) { const headers = 'get' in source && typeof source.get === 'function' ? source : (source as Pick<Request, 'headers'>).headers; return process.env.VERCEL ? headers.get('x-vercel-forwarded-for') || 'unknown' : 'local'; }
export async function authAction(request: Request, action: string) {
  try {
    assertSameOrigin(request);
    if (action === 'logout') {
      const token = cookieValue(request.headers.get('cookie'), SESSION_COOKIE);
      if (token) await query('DELETE FROM sessions WHERE token_hash = $1', [digest(token)]);
      const response = json({ ok: true }); response.headers.set('Set-Cookie', sessionCookie('', 0)); return response;
    }
    if (action === 'logout-all') {
      // Ends every session of the account, this one included: the way out after a lost device or a shared computer.
      const { user } = await requireSession(request);
      await query('DELETE FROM sessions WHERE user_id = $1', [user.id]);
      const response = json({ ok: true }); response.headers.set('Set-Cookie', sessionCookie('', 0)); return response;
    }
    if (action === 'password') {
      const { user, sessionHash } = await requireSession(request);
      const data = await body(request);
      const current = typeof data.currentPassword === 'string' ? data.currentPassword : '';
      const next = typeof data.newPassword === 'string' ? data.newPassword : '';
      if (!current || current.length > 128 || next.length < 12 || next.length > 128) throw new AppError(PASSWORD_INVALID);
      if (current === next) throw new AppError('A nova senha precisa ser diferente da atual.');
      // A stolen session must not be enough to guess the password, so failures count per account like logins do.
      const failures = `password-failure:${user.id}`;
      await assertBelow(failures, LOGIN_FAILURES);
      const [row] = await query<{ password_hash: string }>('SELECT password_hash FROM users WHERE id = $1', [user.id]);
      // 400, not 401: the session is still valid, and the app reads 401 as an expired session.
      if (!row || !await verifyPassword(current, row.password_hash)) { await recordAttempt(failures); throw new AppError('A senha atual está incorreta.'); }
      await clearAttempts(failures);
      await query('UPDATE users SET password_hash = $1 WHERE id = $2', [await hashPassword(next), user.id]);
      // Whoever knew the old password may hold another session: keep only the one that made the change.
      await query('DELETE FROM sessions WHERE user_id = $1 AND token_hash <> $2', [user.id, sessionHash]);
      return json({ ok: true });
    }
    if (!['login', 'register'].includes(action)) throw new AppError('Ação desconhecida.', 404);
    const data = await body(request);
    const email = typeof data.email === 'string' ? data.email.trim().toLowerCase() : '';
    const password = typeof data.password === 'string' ? data.password : '';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 || password.length < 12 || password.length > 128) throw new AppError('Informe um e-mail válido e uma senha com 12 a 128 caracteres.');
    const ip = clientIp(request);
    await limit(`ip:${ip}`, 30);
    let user: User; let created = false;
    if (action === 'register') {
      // Accounts are created rarely; a low hourly cap per IP keeps scripted sign-ups and email probing slow.
      // Without a platform-verified IP every request shares the 'local' key, so the cap would block every sign-up there.
      if (ip !== 'local') await limit(`register:${ip}`, REGISTRATIONS_PER_HOUR, 60 * 60_000);
      const name = typeof data.name === 'string' ? data.name.trim() : '';
      if (name.length < 2 || name.length > 80) throw new AppError('Informe seu nome (2 a 80 caracteres).');
      const passwordHash = await hashPassword(password);
      const rows = await query<User>('INSERT INTO users (id,email,name,password_hash,created_at) VALUES ($1,$2,$3,$4,$5) ON CONFLICT(email) DO NOTHING RETURNING id,email,name', [randomUUID(), email, name, passwordHash, Date.now()]);
      // A new account also runs a second scrypt, matching the existing-email path, so response time does not tell them apart.
      if (rows[0]) { await verifyPassword(password, passwordHash); user = rows[0]; created = true; }
      else {
        // The email already has an account: with its password this is just a sign-in, so nothing new is revealed.
        // Otherwise answer like any invalid sign-up (400, no hint that the email exists), and count it as a failed login so this path cannot be used to guess passwords.
        const failures = `login-failure:${email}:${ip}`;
        await assertBelow(failures, LOGIN_FAILURES);
        const [row] = await query<User & { password_hash: string }>('SELECT id,email,name,password_hash FROM users WHERE email = $1', [email]);
        if (!row || !await verifyPassword(password, row.password_hash)) { await recordAttempt(failures); throw new AppError(REGISTER_FAILED); }
        await clearAttempts(failures);
        user = { id: row.id, email: row.email, name: row.name };
      }
    } else {
      // Only failures count, and per email and IP: someone else's wrong passwords cannot lock the owner out.
      const failures = `login-failure:${email}:${ip}`;
      await assertBelow(failures, LOGIN_FAILURES);
      const [row] = await query<User & { password_hash: string }>('SELECT id,email,name,password_hash FROM users WHERE email = $1', [email]);
      // Run scrypt even for unknown emails to avoid a fast account-existence signal.
      const valid = row ? await verifyPassword(password, row.password_hash) : (await hashPassword(password), false);
      if (!row || !valid) { await recordAttempt(failures); throw new AppError('E-mail ou senha incorretos.', 401); }
      await clearAttempts(failures);
      // The password is known only now, so this is the moment to move an old hash to the current cost.
      if (needsRehash(row.password_hash)) await query('UPDATE users SET password_hash = $1 WHERE id = $2', [await hashPassword(password), row.id]);
      user = { id: row.id, email: row.email, name: row.name };
    }
    const token = randomToken();
    await query('INSERT INTO sessions (token_hash,user_id,expires_at) VALUES ($1,$2,$3)', [digest(token), user.id, Date.now() + SESSION_AGE]);
    await query('DELETE FROM sessions WHERE expires_at <= $1', [Date.now()]);
    const response = json({ user }, created ? 201 : 200); response.headers.set('Set-Cookie', sessionCookie(token)); return response;
  } catch (error) { return failure(error, request); }
}
