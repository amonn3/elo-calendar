import { deleteBookingLink } from '../../../../lib/server/booking';
export const runtime = 'nodejs';
export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) { return deleteBookingLink(request, (await context.params).id); }
