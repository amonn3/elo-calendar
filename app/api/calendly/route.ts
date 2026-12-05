import { disconnectCalendly, startCalendly } from '../../../lib/server/calendly';
export const runtime = 'nodejs';
export async function POST(request: Request) { return startCalendly(request); }
export async function DELETE(request: Request) { return disconnectCalendly(request); }
