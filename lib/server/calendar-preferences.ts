import { hueClass, isChromaticHue, type Account } from '../calendar.ts';
import { AppError } from './config.ts';
import { ownedConnection } from './connections.ts';
import { validateName } from './custom-calendars.ts';
import { query } from './database.ts';
// Overrides live in elo only: renaming or recoloring here never touches the calendar at Google or Microsoft.
export type Preference = { calendar_key: string; name: string | null; hue: number | null; hidden: number };
export type PreferenceUpdate = { calendarKey: string; name: string | null; hue: number | null; hidden: boolean };
const MAX_KEY_LENGTH = 1200;
export async function listPreferences(userId: string) {
  const rows = await query<Preference>('SELECT calendar_key, name, hue, hidden FROM calendar_preferences WHERE user_id=$1', [userId]);
  return new Map(rows.map(r => [r.calendar_key, { ...r, hue: r.hue === null ? null : Number(r.hue), hidden: Number(r.hidden) }]));
}
// The key is the account id of a connected calendar: "<connection id>:<encoded provider calendar id>". Only the owner of that connection may set it.
async function assertOwnedKey(userId: string, value: unknown) {
  const key = typeof value === 'string' ? value : '';
  const split = key.indexOf(':');
  if (split < 1 || split === key.length - 1 || key.length > MAX_KEY_LENGTH) throw new AppError('Agenda inválida.');
  await ownedConnection(userId, key.slice(0, split));
  return key;
}
export async function savePreference(userId: string, data: Record<string, unknown>): Promise<PreferenceUpdate> {
  const key = await assertOwnedKey(userId, data.calendarKey);
  const current = (await listPreferences(userId)).get(key);
  const name = data.name === undefined ? current?.name ?? null : data.name === null ? null : validateName(data.name);
  if (data.hue !== undefined && data.hue !== null && !isChromaticHue(data.hue)) throw new AppError('Escolha uma das cores da roda cromática.');
  const hue = data.hue === undefined ? current?.hue ?? null : data.hue as number | null;
  if (data.hidden !== undefined && typeof data.hidden !== 'boolean') throw new AppError('Visibilidade inválida.');
  const hidden = data.hidden === undefined ? Boolean(current?.hidden) : data.hidden as boolean;
  await query('INSERT INTO calendar_preferences (user_id,calendar_key,name,hue,hidden,updated_at) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT(user_id,calendar_key) DO UPDATE SET name=excluded.name, hue=excluded.hue, hidden=excluded.hidden, updated_at=excluded.updated_at', [userId, key, name, hue, hidden ? 1 : 0, Date.now()]);
  return { calendarKey: key, name, hue, hidden };
}
export function applyPreferences(accounts: Account[], preferences: Map<string, Preference>): Account[] {
  return accounts.map(account => {
    const p = preferences.get(account.id);
    if (!p) return { ...account, sourceName: account.name, hue: null, hidden: false };
    return { ...account, sourceName: account.name, name: p.name || account.name, color: p.hue === null ? account.color : hueClass(p.hue), hue: p.hue, hidden: Boolean(p.hidden) };
  });
}
export async function deleteConnectionPreferences(userId: string, connectionId: string) {
  // LIKE treats "_" and "%" as wildcards; connection ids are UUIDs, so a plain prefix match is exact.
  await query('DELETE FROM calendar_preferences WHERE user_id=$1 AND calendar_key LIKE $2', [userId, `${connectionId}:%`]);
}
