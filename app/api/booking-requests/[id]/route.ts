import { answerBookingRequest } from '../../../../lib/server/booking-requests';
export const runtime = 'nodejs';
// Approving re-reads every calendar of the owner before writing the event.
export const maxDuration = 60;
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) { return answerBookingRequest(request, (await context.params).id); }
