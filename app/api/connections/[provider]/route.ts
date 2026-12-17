import { removeConnection, startConnection } from '../../../../lib/server/connections';
export const runtime = 'nodejs';
export async function POST(request: Request, context: { params: Promise<{ provider: string }> }) { return startConnection(request, (await context.params).provider); }
import { requireSession } from '../../../../lib/server/auth';
import { deleteConnectionPreferences } from '../../../../lib/server/calendar-preferences';
import { assertSameOrigin, failure, json } from '../../../../lib/server/config';
export async function DELETE(request: Request, context: { params: Promise<{ provider: string }> }) {
  try { assertSameOrigin(request); const { user } = await requireSession(request); const { provider: id } = await context.params; await removeConnection(user.id, id); await deleteConnectionPreferences(user.id, id); return json({ ok: true }); }
  catch(error) { return failure(error, request); }
}
