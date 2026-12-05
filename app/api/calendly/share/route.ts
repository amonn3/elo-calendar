import { shareFreeTimes } from '../../../../lib/server/calendly';
export const runtime = 'nodejs';
// Reading every connected calendar before creating the link can take a while, as on /api/calendar.
export const maxDuration = 60;
export async function POST(request: Request) { return shareFreeTimes(request); }
