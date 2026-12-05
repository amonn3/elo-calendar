import { createBookingLink, listBookingLinks } from '../../../lib/server/booking';
export const runtime = 'nodejs';
export async function GET(request: Request) { return listBookingLinks(request); }
export async function POST(request: Request) { return createBookingLink(request); }
