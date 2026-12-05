import type { Metadata } from 'next';
import { BookingPage } from '../../../components/booking-page';
import { publicBooking } from '../../../lib/server/booking';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
// Public and unauthenticated: the page shows only the link's free slots and the owner's name, never event details.
export const metadata: Metadata = { robots: { index: false, follow: false }, referrer: 'no-referrer' };
export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <BookingPage token={token} data={await publicBooking(token)}/>;
}
