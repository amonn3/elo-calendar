import { book, publicSlots } from '../../../../lib/server/booking';
export const runtime = 'nodejs';
// Booking re-reads every calendar of the link owner before writing the event.
export const maxDuration = 60;
export async function POST(request: Request, context: { params: Promise<{ token: string }> }) { return book(request, (await context.params).token); }
// Free slots of the link, for the public page to refresh while it stays open.
export async function GET(request: Request, context: { params: Promise<{ token: string }> }) { return publicSlots(request, (await context.params).token); }
