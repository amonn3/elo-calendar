import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Account } from '../lib/calendar.ts';
const directory = mkdtempSync(join(tmpdir(), 'elo-preferences-'));
process.env.DATABASE_PATH = join(directory, 'test.sqlite');
const { query } = await import('../lib/server/database.ts');
const prefs = await import('../lib/server/calendar-preferences.ts');
after(() => rmSync(directory, { recursive: true, force: true }));
const connection = '11111111-1111-4111-8111-111111111111';
const holidays = `${connection}:${encodeURIComponent('pt-br.brazilian#holiday@group.v.calendar.google.com')}`;
let users: Promise<unknown> | undefined;
const ready = () => users ??= (async () => {
  for (const [id, email] of [['pref-owner', 'pref-owner@example.com'], ['pref-other', 'pref-other@example.com']]) await query('INSERT INTO users (id,email,name,password_hash,created_at) VALUES ($1,$2,$3,$4,$5)', [id, email, id, 'x', 0]);
  await query('INSERT INTO calendar_connections (id,user_id,provider,provider_user_id,email,name,color,access_token,refresh_token,expires_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)', [connection, 'pref-owner', 'google', 'g-1', 'a@example.com', 'A', 'blue', 'x', 'x', 0]);
})();
const account: Account = { id: holidays, connectionId: connection, calendarId: 'pt-br.brazilian#holiday@group.v.calendar.google.com', name: 'Holidays in Brazil', email: 'a@example.com', provider: 'Google', color: 'blue', visible: true };
test('without a saved preference a calendar keeps its provider name and color and stays listed', async () => {
  await ready();
  const [applied] = prefs.applyPreferences([account], await prefs.listPreferences('pref-owner'));
  assert.deepEqual({ name: applied.name, sourceName: applied.sourceName, color: applied.color, hue: applied.hue, hidden: applied.hidden }, { name: 'Holidays in Brazil', sourceName: 'Holidays in Brazil', color: 'blue', hue: null, hidden: false });
});
test('rename, recolor and hide are saved per user and applied to the account', async () => {
  await ready();
  assert.deepEqual(await prefs.savePreference('pref-owner', { calendarKey: holidays, name: '  Feriados   (vamo) ', hue: 210 }), { calendarKey: holidays, name: 'Feriados (vamo)', hue: 210, hidden: false });
  assert.equal((await prefs.savePreference('pref-owner', { calendarKey: holidays, hidden: true })).name, 'Feriados (vamo)', 'fields left out keep their saved value');
  const [applied] = prefs.applyPreferences([account], await prefs.listPreferences('pref-owner'));
  assert.equal(applied.name, 'Feriados (vamo)'); assert.equal(applied.sourceName, 'Holidays in Brazil'); assert.equal(applied.color, 'hue-210'); assert.equal(applied.hue, 210); assert.equal(applied.hidden, true);
  assert.equal((await prefs.listPreferences('pref-other')).size, 0);
});
test('null restores the provider name and connection color', async () => {
  await ready();
  await prefs.savePreference('pref-owner', { calendarKey: holidays, name: null, hue: null, hidden: false });
  const [applied] = prefs.applyPreferences([account], await prefs.listPreferences('pref-owner'));
  assert.equal(applied.name, 'Holidays in Brazil'); assert.equal(applied.color, 'blue'); assert.equal(applied.hidden, false);
});
test('only the owner of the connection can save, and values are validated', async () => {
  await ready();
  await assert.rejects(prefs.savePreference('pref-other', { calendarKey: holidays, hidden: true }), /não encontrada/);
  for (const calendarKey of ['', 'no-separator', `${connection}:`, ':x', 42]) await assert.rejects(prefs.savePreference('pref-owner', { calendarKey, hidden: true }), /Agenda inválida/);
  await assert.rejects(prefs.savePreference('pref-owner', { calendarKey: holidays, hue: 15 }), /roda cromática/);
  await assert.rejects(prefs.savePreference('pref-owner', { calendarKey: holidays, name: ' ' }), /nome/);
  await assert.rejects(prefs.savePreference('pref-owner', { calendarKey: holidays, hidden: 'yes' }), /Visibilidade/);
});
test('disconnecting drops only that connection\'s preferences', async () => {
  await ready();
  await prefs.savePreference('pref-owner', { calendarKey: holidays, hidden: true });
  await prefs.deleteConnectionPreferences('pref-owner', '22222222-2222-4222-8222-222222222222');
  assert.equal((await prefs.listPreferences('pref-owner')).size, 1);
  await prefs.deleteConnectionPreferences('pref-owner', connection);
  assert.equal((await prefs.listPreferences('pref-owner')).size, 0);
});
test('schema alterations can run again on a database that already has them', async () => {
  const { applySchema } = await import('../lib/server/schema.ts');
  await applySchema(sql => query(sql)); await applySchema(sql => query(sql));
  const columns = await query<{ name: string }>('PRAGMA table_info(calendar_preferences)');
  assert.ok(columns.some(c => c.name === 'color'));
});
