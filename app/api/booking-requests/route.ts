import { listBookingRequests } from '../../../lib/server/booking-requests';
export const runtime = 'nodejs';
export async function GET(request: Request) { return listBookingRequests(request); }
