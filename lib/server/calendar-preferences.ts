import type { Account } from '../calendar.ts';
import { normalizeHex, oklchToHex } from '../color.ts';
import { AppError } from './config.ts';
import { ownedConnection } from './connections.ts';
import { validateName } from './custom-calendars.ts';
import { query } from './database.ts';
// Overrides live in elo only: renaming or recoloring here never touches the calendar at Google or Microsoft.
export type Preference = { calendar_key: string; name: string | null; color: string | null; hidden: number };
export type PreferenceUpdate = { calendarKey: string; name: string | null; color: string | null; hidden: boolean };
type Row = Preference & { hue: number | null };
const MAX_KEY_LENGTH = 1200;
// Preferences saved before hex colors kept a wheel hue, drawn at OKLCH 55% / 0.15; read them back as that same color.
const legacyHueColor = (hue: number | null) => hue === null ? null : oklchToHex(0.55, 0.15, Number(hue));
export async function listPreferences(userId: string) {
  const rows = await query<Row>('SELECT calendar_key, name, hue, color, hidden FROM calendar_preferences WHERE user_id=$1', [userId]);
  return new Map(rows.map(r => [r.calendar_key, { calendar_key: r.calendar_key, name: r.name, color: r.color ?? legacyHueColor(r.hue), hidden: Number(r.hidden) }]));
}
// The key is the account id of a connected calendar: "<connection id>:<encoded provider calendar id>". Only the owner of that connection may set it.
async function assertOwnedKey(userId: string, value: unknown) {
  const key = typeof value === 'string' ? value : '';
  const split = key.indexOf(':');
  if (split < 1 || split === key.length - 1 || key.length > MAX_KEY_LENGTH) throw new AppError('Agenda inválida.');
  await ownedConnection(userId, key.slice(0, split));
  return key;
}
export function validateHexColor(value: unknown) {
  const color = typeof value === 'string' ? normalizeHex(value) : null;
  if (!color) throw new AppError('Use uma cor no formato #rrggbb.');
  return color;
}
export async function savePreference(userId: string, data: Record<string, unknown>): Promise<PreferenceUpdate> {
  const key = await assertOwnedKey(userId, data.calendarKey);
  const current = (await listPreferences(userId)).get(key);
  const name = data.name === undefined ? current?.name ?? null : data.name === null ? null : validateName(data.name);
  const color = data.color === undefined ? current?.color ?? null : data.color === null ? null : validateHexColor(data.color);
  if (data.hidden !== undefined && typeof data.hidden !== 'boolean') throw new AppError('Visibilidade inválida.');
  const hidden = data.hidden === undefined ? Boolean(current?.hidden) : data.hidden as boolean;
  // Writing a color retires the legacy hue for this row.
  await query('INSERT INTO calendar_preferences (user_id,calendar_key,name,hue,color,hidden,updated_at) VALUES ($1,$2,$3,NULL,$4,$5,$6) ON CONFLICT(user_id,calendar_key) DO UPDATE SET name=excluded.name, hue=NULL, color=excluded.color, hidden=excluded.hidden, updated_at=excluded.updated_at', [userId, key, name, color, hidden ? 1 : 0, Date.now()]);
  return { calendarKey: key, name, color, hidden };
}
export function applyPreferences(accounts: Account[], preferences: Map<string, Preference>): Account[] {
  return accounts.map(account => {
    const p = preferences.get(account.id);
    if (!p) return { ...account, sourceName: account.name, hidden: false };
    return { ...account, sourceName: account.name, name: p.name || account.name, color: p.color ?? account.color, hidden: Boolean(p.hidden) };
  });
}
export async function deleteConnectionPreferences(userId: string, connectionId: string) {
  // LIKE treats "_" and "%" as wildcards; connection ids are UUIDs, so a plain prefix match is exact.
  await query('DELETE FROM calendar_preferences WHERE user_id=$1 AND calendar_key LIKE $2', [userId, `${connectionId}:%`]);
}
