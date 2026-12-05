import { finishCalendly } from '../../../../lib/server/calendly';
export const runtime = 'nodejs';
export async function GET(request: Request) { return finishCalendly(request); }
