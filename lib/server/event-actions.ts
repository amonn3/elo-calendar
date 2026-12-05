import { CALENDAR_TIME_ZONE, type CalendarEvent } from '../calendar.ts';
import { requireSession } from './auth.ts';
import { AppError, assertSameOrigin, body, failure, json } from './config.ts';
import { accessToken, ownedConnection } from './connections.ts';
import { listCalendars } from './calendar-sync.ts';
import { providerFetch } from './providers.ts';
import { CUSTOM_PREFIX, deleteCustomEvent, ownedCustomCalendar, saveCustomEvent } from './custom-calendars.ts';
export function validateEvent(data:Record<string,unknown>){
 const text=(key:string,max:number)=>{const v=data[key];if(typeof v!=='string'||v.length>max)throw new AppError('Dados do evento inválidos.');return v;};
 const event:CalendarEvent={id:typeof data.id==='string'?data.id:'',accountId:text('accountId',4096),title:text('title',150).trim(),date:text('date',10),start:text('start',5),end:text('end',5),description:text('description',8000),location:text('location',2000)};
 const parsedDate=new Date(`${event.date}T12:00:00Z`);
 if(!event.title||!Number.isFinite(parsedDate.getTime())||!/^\d{4}-\d{2}-\d{2}$/.test(event.date)||parsedDate.toISOString().slice(0,10)!==event.date||!/^([01]\d|2[0-3]):[0-5]\d$/.test(event.start)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(event.end)||event.end<=event.start)throw new AppError('Informe título, data e horários válidos. O término deve ser após o início.');
 return event;
}
// Writable target for a connected calendar: the account must belong to the user and allow writes.
async function writableTarget(userId:string,accountId:string){
 const connection=await ownedConnection(userId,accountId.split(':')[0]);const token=await accessToken(connection);
 const account=(await listCalendars(connection,token)).find(a=>a.id===accountId);
 if(!account||!account.writable)throw new AppError('Esta agenda não permite alterações.',403);
 const base=connection.provider==='google'?`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(account.calendarId!)}/events`:`https://graph.microsoft.com/v1.0/me/calendars/${encodeURIComponent(account.calendarId!)}/events`;
 return {connection,token,account,base};
}
function providerPayload(provider:'google'|'microsoft',e:CalendarEvent){
 const start=`${e.date}T${e.start}:00`;const end=`${e.date}T${e.end}:00`;
 return provider==='google'?{summary:e.title,description:e.description,location:e.location,start:{dateTime:`${start}-03:00`,timeZone:CALENDAR_TIME_ZONE},end:{dateTime:`${end}-03:00`,timeZone:CALENDAR_TIME_ZONE}}:{subject:e.title,body:{contentType:'text',content:e.description},location:{displayName:e.location},start:{dateTime:new Date(`${start}-03:00`).toISOString().slice(0,19),timeZone:'UTC'},end:{dateTime:new Date(`${end}-03:00`).toISOString().slice(0,19),timeZone:'UTC'}};
}
// Checks that the user can write to the calendar without writing anything (used when a booking link is created).
export async function assertWritable(userId:string,accountId:string){
 if(accountId.startsWith(CUSTOM_PREFIX)){await ownedCustomCalendar(userId,accountId.slice(CUSTOM_PREFIX.length));return;}
 await writableTarget(userId,accountId);
}
// Creates an event in one of the user's writable calendars, in elo or at the provider. Used by the editor and by booking links.
type Target=Awaited<ReturnType<typeof writableTarget>>;
const postEvent=({connection,token,base}:Target,e:CalendarEvent)=>providerFetch(connection.provider,token,base,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(providerPayload(connection.provider,e))});
export async function createEvent(userId:string,e:CalendarEvent){
 if(e.accountId.startsWith(CUSTOM_PREFIX)){await saveCustomEvent(userId,e.accountId.slice(CUSTOM_PREFIX.length),{...e,id:''});return;}
 await postEvent(await writableTarget(userId,e.accountId),e);
}
export async function eventAction(request:Request){
 try{
  assertSameOrigin(request);const {user}=await requireSession(request);const data=await body(request);
  const accountId=typeof data.accountId==='string'?data.accountId:'';
  // Custom calendars are stored in elo itself: no provider round trip.
  if(accountId.startsWith(CUSTOM_PREFIX)){
   const calendarId=accountId.slice(CUSTOM_PREFIX.length);const id=typeof data.id==='string'?data.id:'';
   if(request.method==='DELETE'){await deleteCustomEvent(user.id,calendarId,id);return json({ok:true});}
   if(request.method==='PATCH'&&!id)throw new AppError('Evento inválido.');
   await saveCustomEvent(user.id,calendarId,{...validateEvent(data),id:request.method==='POST'?'':id});
   return json({ok:true},request.method==='POST'?201:200);
  }
  // Ownership is checked before the event data, so another user's calendar answers 404 whatever the payload.
  const target=await writableTarget(user.id,accountId);const {connection,token,base}=target;
  if(request.method==='POST'){await postEvent(target,validateEvent(data));return json({ok:true},201);}
  const id=typeof data.id==='string'?data.id:'';const prefix=`${accountId}::`;
  if(request.method!=='POST'&&(!id.startsWith(prefix)||!id.slice(prefix.length)))throw new AppError('Evento inválido.');
  let remoteId='';if(id){try{remoteId=decodeURIComponent(id.slice(prefix.length));}catch{throw new AppError('Evento inválido.');}}
  const url=`${base}/${encodeURIComponent(remoteId)}`;
  if(request.method==='DELETE'){await providerFetch(connection.provider,token,url,{method:'DELETE'});return json({ok:true});}
  await providerFetch(connection.provider,token,url,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify(providerPayload(connection.provider,validateEvent(data)))});
  return json({ok:true});
 }catch(error){return failure(error, request);}
}
