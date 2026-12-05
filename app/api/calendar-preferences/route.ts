import { requireSession } from '../../../lib/server/auth';
import { savePreference } from '../../../lib/server/calendar-preferences';
import { assertSameOrigin, body, failure, json } from '../../../lib/server/config';
export const runtime = 'nodejs';
export async function PUT(request: Request) {
  try { assertSameOrigin(request); const { user } = await requireSession(request); return json(await savePreference(user.id, await body(request))); }
  catch (error) { return failure(error, request); }
}
