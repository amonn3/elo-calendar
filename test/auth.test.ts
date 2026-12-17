import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const directory = mkdtempSync(join(tmpdir(), 'elo-auth-'));
process.env.DATABASE_PATH = join(directory, 'test.sqlite');
process.env.APP_URL = 'http://127.0.0.1:5173';
process.env.TOKEN_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
const { authAction, clientIp, getSession } = await import('../lib/server/auth.ts');
const { query } = await import('../lib/server/database.ts');
const { hashPassword, openToken, sealToken, verifyPassword } = await import('../lib/server/crypto.ts');
const request = (payload: unknown, cookie = '', origin = process.env.APP_URL!) => new Request(`${process.env.APP_URL}/api/auth/login`, { method: 'POST', headers: { origin, 'Content-Type': 'application/json', cookie }, body: JSON.stringify(payload) });
const payload = { email: 'person@example.com', name: 'Pessoa de teste', password: 'a-strong-test-password' };
after(() => rmSync(directory, { recursive: true, force: true }));
test('registration creates a real session, stores only password hashes, and logout revokes it', async () => {
  const response = await authAction(request(payload), 'register'); assert.equal(response.status, 201);
  const cookie = response.headers.get('set-cookie')!; assert.match(cookie, /HttpOnly/); assert.match(cookie, /SameSite=Lax/);
  const session = await getSession(cookie); assert.equal(session?.user.email, payload.email);
  const [row] = await query<{password_hash:string}>('SELECT password_hash FROM users WHERE email=$1', [payload.email]);
  assert.notEqual(row.password_hash, payload.password); assert.equal(await verifyPassword(payload.password, row.password_hash), true);
  const logout = await authAction(request({}, cookie), 'logout'); assert.equal(logout.status, 200);
  assert.equal(await getSession(cookie), null);
});
test('login rejects bad credentials and normalizes email, without creating another account', async () => {
  assert.equal((await authAction(request({ ...payload, password: 'the-wrong-password' }), 'login')).status, 401);
  const response = await authAction(request({ ...payload, email: ' PERSON@EXAMPLE.COM ' }), 'login'); assert.equal(response.status, 200);
  assert.ok(await getSession(response.headers.get('set-cookie')));
  // Signing up again with the right password just signs in; it never creates a second account.
  assert.equal((await authAction(request(payload), 'register')).status, 200);
  assert.equal((await query('SELECT id FROM users')).length, 1);
});
test('CSRF, weak passwords, forged cookies, and expired sessions are rejected', async () => {
  assert.equal((await authAction(request(payload, '', 'https://attacker.example'), 'login')).status, 403);
  assert.equal((await authAction(request({ ...payload, password: 'short' }), 'register')).status, 400);
  assert.equal(await getSession('elo-session=forged'), null);
  const response = await authAction(request(payload), 'login');
  const cookie = response.headers.get('set-cookie'); assert.ok(cookie);
  await query('UPDATE sessions SET expires_at=$1', [0]); assert.equal(await getSession(cookie), null);
});
test('password salts differ and encrypted provider credentials reject tampering', async () => {
  assert.notEqual(await hashPassword(payload.password), await hashPassword(payload.password));
  const value = sealToken('private-provider-token', 'table:row:column'); assert.equal(openToken(value, 'table:row:column'), 'private-provider-token');
  const parts=value.split('.');parts[3]=Buffer.from('tampered').toString('base64url');assert.throws(()=>openToken(parts.join('.'), 'table:row:column'));
});
test('repeated credential failures are rate limited', async () => {
  const data={email:'nonexistent@example.com',password:'incorrect-password'};
  for(let i=0;i<8;i++)assert.equal((await authAction(request(data),'login')).status,401);
  assert.equal((await authAction(request(data),'login')).status,429);
});
test('wrong passwords from another IP cannot lock the owner out', async () => {
  const from = (ip: string, data: unknown) => new Request(`${process.env.APP_URL}/api/auth/login`, { method: 'POST', headers: { origin: process.env.APP_URL!, 'Content-Type': 'application/json', 'x-vercel-forwarded-for': ip }, body: JSON.stringify(data) });
  process.env.VERCEL = '1';
  try {
    const wrong = { email: payload.email, password: 'an-attackers-guess' };
    for (let i = 0; i < 8; i++) assert.equal((await authAction(from('203.0.113.7', wrong), 'login')).status, 401);
    assert.equal((await authAction(from('203.0.113.7', wrong), 'login')).status, 429);
    assert.equal((await authAction(from('198.51.100.20', payload), 'login')).status, 200);
  } finally { delete process.env.VERCEL; }
});
test('a successful login resets the failure count, and successes never count', async () => {
  const data = { email: payload.email, password: payload.password };
  for (let i = 0; i < 10; i++) assert.equal((await authAction(request(data), 'login')).status, 200);
  await query('DELETE FROM rate_limits');
  for (let i = 0; i < 7; i++) assert.equal((await authAction(request({ ...data, password: 'the-wrong-password' }), 'login')).status, 401);
  assert.equal((await authAction(request(data), 'login')).status, 200);
  for (let i = 0; i < 7; i++) assert.equal((await authAction(request({ ...data, password: 'the-wrong-password' }), 'login')).status, 401);
  assert.equal((await authAction(request(data), 'login')).status, 200);
});
test('sign-up does not reveal whether an email has an account', async () => {
  await query('DELETE FROM rate_limits');
  const taken = await authAction(request({ ...payload, password: 'some-other-password' }), 'register');
  const invalid = await authAction(request({ ...payload, email: 'not-an-email' }), 'register');
  assert.equal(taken.status, 400); assert.equal(invalid.status, 400);
  assert.equal(taken.headers.get('set-cookie'), null);
  assert.doesNotMatch((await taken.json()).error, /exists|existe|this email|este e-mail/i);
  assert.equal((await query('SELECT id FROM users')).length, 1);
});
test('sign-up attempts on an existing email count as failed logins', async () => {
  await query('DELETE FROM rate_limits');
  for (let i = 0; i < 8; i++) assert.equal((await authAction(request({ ...payload, password: `guess-number-${i}-x` }), 'register')).status, 400);
  assert.equal((await authAction(request({ ...payload, password: 'one-more-guess-x' }), 'register')).status, 429);
  assert.equal((await authAction(request({ email: payload.email, password: 'one-more-guess-x' }), 'login')).status, 429);
});
test('sign-ups are capped per IP per hour', async () => {
  const from = (data: unknown) => new Request(`${process.env.APP_URL}/api/auth/register`, { method: 'POST', headers: { origin: process.env.APP_URL!, 'Content-Type': 'application/json', 'x-vercel-forwarded-for': '192.0.2.44' }, body: JSON.stringify(data) });
  process.env.VERCEL = '1';
  try {
    for (let i = 0; i < 10; i++) assert.equal((await authAction(from({ ...payload, email: `new-${i}@example.com` }), 'register')).status, 201);
    const blocked = await authAction(from({ ...payload, email: 'new-11@example.com' }), 'register');
    assert.equal(blocked.status, 429); assert.doesNotMatch((await blocked.json()).error, /15/);
  } finally { delete process.env.VERCEL; }
});
test('request bodies are limited in bytes, before and while reading', async () => {
  const { body } = await import('../lib/server/config.ts');
  const make = (text: string, headers: Record<string, string> = {}) => new Request(`${process.env.APP_URL}/api/x`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: text });
  await assert.rejects(body(make('{}', { 'content-length': '999999' }), 100), (e: { status?: number }) => e.status === 413);
  // 60 characters, 120 bytes: the limit counts bytes, not characters.
  await assert.rejects(body(make(JSON.stringify({ v: 'é'.repeat(60) })), 100), (e: { status?: number }) => e.status === 413);
  const stream = new ReadableStream({ start(c) { for (let i = 0; i < 50; i++) c.enqueue(new TextEncoder().encode('x'.repeat(1000))); c.close(); } });
  await assert.rejects(body(new Request(`${process.env.APP_URL}/api/x`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: stream, duplex: 'half' } as RequestInit), 1000), (e: { status?: number }) => e.status === 413);
  assert.deepEqual(await body(make(JSON.stringify({ ok: 'sim' })), 100), { ok: 'sim' });
});
test('new password hashes use scrypt N=2^17 and store their cost', async () => {
  const { needsRehash } = await import('../lib/server/crypto.ts');
  const encoded = await hashPassword(payload.password);
  assert.match(encoded, /^scrypt\$ln=17,r=8,p=1\$[a-f\d]{32}\$[a-f\d]{128}$/);
  assert.equal(await verifyPassword(payload.password, encoded), true);
  assert.equal(needsRehash(encoded), false);
  assert.equal(await verifyPassword(payload.password, encoded.replace('ln=17', 'ln=99')), false);
});
test('old hashes still verify and are upgraded at the next successful login', async () => {
  const { needsRehash } = await import('../lib/server/crypto.ts');
  const { scryptSync, randomBytes } = await import('node:crypto');
  const salt = randomBytes(16).toString('hex');
  const legacy = `scrypt$${salt}$${scryptSync(payload.password, salt, 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }).toString('hex')}`;
  assert.equal(await verifyPassword(payload.password, legacy), true); assert.equal(needsRehash(legacy), true);
  await query('DELETE FROM rate_limits');
  await query('UPDATE users SET password_hash = $1 WHERE email = $2', [legacy, payload.email]);
  assert.equal((await authAction(request({ email: payload.email, password: 'the-wrong-password' }), 'login')).status, 401);
  assert.equal((await query<{ password_hash: string }>('SELECT password_hash FROM users WHERE email = $1', [payload.email]))[0].password_hash, legacy);
  assert.equal((await authAction(request({ email: payload.email, password: payload.password }), 'login')).status, 200);
  const [row] = await query<{ password_hash: string }>('SELECT password_hash FROM users WHERE email = $1', [payload.email]);
  assert.match(row.password_hash, /^scrypt\$ln=17,/); assert.equal(await verifyPassword(payload.password, row.password_hash), true);
});
test('a sealed token copied to another row or column no longer opens', async () => {
  const sealed = sealToken('refresh-of-connection-a', 'calendar_connections:a:refresh_token');
  assert.match(sealed, /^v1\.[\w-]{16}\.[\w-]{22}\.[\w-]+$/);
  assert.throws(() => openToken(sealed, 'calendar_connections:b:refresh_token'));
  assert.throws(() => openToken(sealed, 'calendar_connections:a:access_token'));
  assert.equal(openToken(sealed, 'calendar_connections:a:refresh_token'), 'refresh-of-connection-a');
});
test('values written before versioning still open, so nothing breaks on deploy', async () => {
  const { createCipheriv, randomBytes } = await import('node:crypto');
  const iv = randomBytes(12); const cipher = createCipheriv('aes-256-gcm', Buffer.from(process.env.TOKEN_ENCRYPTION_KEY!, 'base64'), iv);
  const data = Buffer.concat([cipher.update('old-provider-token', 'utf8'), cipher.final()]);
  const legacy = [iv.toString('base64url'), cipher.getAuthTag().toString('base64url'), data.toString('base64url')].join('.');
  assert.equal(openToken(legacy, 'any:context:here'), 'old-provider-token');
});
test('the encryption key can be rotated while older values keep opening', async () => {
  const before = sealToken('sealed-with-v1', 'table:row:column');
  process.env.TOKEN_ENCRYPTION_KEY_V2 = Buffer.alloc(32, 9).toString('base64'); process.env.TOKEN_ENCRYPTION_KEY_VERSION = '2';
  try {
    const after = sealToken('sealed-with-v2', 'table:row:column');
    assert.match(after, /^v2\./);
    assert.equal(openToken(after, 'table:row:column'), 'sealed-with-v2');
    assert.equal(openToken(before, 'table:row:column'), 'sealed-with-v1');
    delete process.env.TOKEN_ENCRYPTION_KEY_V2;
    assert.throws(() => openToken(after, 'table:row:column'));
  } finally { delete process.env.TOKEN_ENCRYPTION_KEY_V2; delete process.env.TOKEN_ENCRYPTION_KEY_VERSION; }
});
const signIn = async (email: string, password: string) => { const response = await authAction(request({ email, password }), 'login'); assert.equal(response.status, 200); return response.headers.get('set-cookie')!.split(';')[0]; };
test('signing out of every session ends them all and clears the cookie', async () => {
  const account = { email: 'many-sessions@example.com', name: 'Várias sessões', password: 'many-sessions-password' };
  assert.equal((await authAction(request(account), 'register')).status, 201);
  const laptop = await signIn(account.email, account.password); const phone = await signIn(account.email, account.password);
  assert.equal((await authAction(request({}), 'logout-all')).status, 401);
  const response = await authAction(request({}, laptop), 'logout-all'); assert.equal(response.status, 200);
  assert.match(response.headers.get('set-cookie')!, /Max-Age=0/);
  assert.equal(await getSession(laptop), null); assert.equal(await getSession(phone), null);
});
test('changing the password needs the current one, keeps this session and ends the others', async () => {
  await query('DELETE FROM rate_limits');
  const account = { email: 'new-password@example.com', name: 'Nova senha', password: 'the-first-password' };
  assert.equal((await authAction(request(account), 'register')).status, 201);
  const mine = await signIn(account.email, account.password); const stolen = await signIn(account.email, account.password);
  assert.equal((await authAction(request({ currentPassword: account.password, newPassword: 'short' }, mine), 'password')).status, 400);
  assert.equal((await authAction(request({ currentPassword: account.password, newPassword: account.password }, mine), 'password')).status, 400);
  const wrong = await authAction(request({ currentPassword: 'not-the-password', newPassword: 'the-second-password' }, mine), 'password');
  assert.equal(wrong.status, 400); assert.notEqual(await getSession(stolen), null);
  assert.equal((await authAction(request({ currentPassword: account.password, newPassword: 'the-second-password' }, mine), 'password')).status, 200);
  assert.notEqual(await getSession(mine), null); assert.equal(await getSession(stolen), null);
  assert.equal((await authAction(request({ email: account.email, password: account.password }), 'login')).status, 401);
  await signIn(account.email, 'the-second-password');
});
test('wrong current passwords are limited per account', async () => {
  await query('DELETE FROM rate_limits');
  const account = { email: 'guess-password@example.com', name: 'Chute', password: 'guess-me-if-you-can' };
  const cookie = (await authAction(request(account), 'register')).headers.get('set-cookie')!.split(';')[0];
  for (let i = 0; i < 8; i++) assert.equal((await authAction(request({ currentPassword: `wrong-${i}`, newPassword: 'another-password' }, cookie), 'password')).status, 400);
  assert.equal((await authAction(request({ currentPassword: account.password, newPassword: 'another-password' }, cookie), 'password')).status, 429);
});
test('on Vercel the client IP is read from a request, plain headers, or the headers a page receives', () => {
  const previous = process.env.VERCEL; process.env.VERCEL = '1';
  try {
    const header = { 'x-vercel-forwarded-for': '203.0.113.7' };
    assert.equal(clientIp(new Request('https://elo.example/', { headers: header })), '203.0.113.7');
    assert.equal(clientIp(new Headers(header)), '203.0.113.7');
    // next/headers hands pages an object that answers get() but is not a Request, even if it carries a 'headers' key.
    assert.equal(clientIp(Object.assign(new Headers(header), { headers: undefined })), '203.0.113.7');
    assert.equal(clientIp(new Headers()), 'unknown');
  } finally { if (previous === undefined) delete process.env.VERCEL; else process.env.VERCEL = previous; }
});
