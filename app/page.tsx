import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { getSession } from '../lib/server/auth';
import CalendarApp from '../components/calendar-app';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export default async function Home({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
 const session=await getSession((await headers()).get('cookie'));
 if(!session)redirect('/login');
 const params=await searchParams;
 return <CalendarApp user={session.user} notice={params.connected!==undefined?'connected':params.connection_error!==undefined?'error':params.calendly!==undefined?'calendly':params.calendly_error!==undefined?'calendly-error':null}/>;
}
