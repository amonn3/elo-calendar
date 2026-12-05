import { type CalendarEvent } from '../calendar.ts';
import { listPreferences } from './calendar-preferences.ts';
import { syncConnection } from './calendar-sync.ts';
import { AppError } from './config.ts';
import { listConnections } from './connections.ts';
import { listCustomCalendars } from './custom-calendars.ts';
// Reads every calendar elo shows (hidden ones excluded, as on the grid). If any calendar fails to load, no link is created:
// a link built on partial data could offer a time that is actually taken.
export async function busyEvents(userId: string, from: string, to: string): Promise<CalendarEvent[]> {
  const [connections, custom, preferences] = await Promise.all([listConnections(userId), listCustomCalendars(userId, from, to), listPreferences(userId)]);
  const hidden = new Set([...preferences].filter(([, p]) => p.hidden).map(([key]) => key));
  const results = await Promise.all(connections.map(c => syncConnection(c, from, to, hidden).catch(() => null)));
  if (results.some(r => !r || r.errors.length)) throw new AppError('Não foi possível ler todas as suas agendas. Atualize o elo e tente de novo antes de compartilhar horários.', 502);
  const hiddenCustom = new Set(custom.accounts.filter(a => hidden.has(a.id)).map(a => a.id));
  return [...results.flatMap(r => r!.events), ...custom.events.filter(e => !hiddenCustom.has(e.accountId))];
}
