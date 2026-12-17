import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { zonedClock } from '../lib/calendar.ts';
import { authAction, getSession } from '../lib/server/auth.ts';
import { book, createBookingLink, listBookingLinks, publicBooking } from '../lib/server/booking.ts';
import { answerBookingRequest, listBookingRequests } from '../lib/server/booking-requests.ts';
import { listCustomCalendars } from '../lib/server/custom-calendars.ts';
import { query } from '../lib/server/database.ts';
import { forgetSlots } from '../lib/server/slot-cache.ts';
const base='http://127.0.0.1:5173';
const req=(path:string,cookie='',method='POST',data?:unknown)=>new Request(base+path,{method,headers:{origin:base,cookie,'Content-Type':'application/json'},...(data?{body:JSON.stringify(data)}:{})});
const plus=(n:number)=>{const d=new Date(`${zonedClock(new Date()).date}T12:00:00Z`);d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);};
type Owner={cookie:string;userId:string;otherCookie:string;token:string;linkId:string;day:string};
// An owner with an elo calendar and a link that requires approval, one day, 09:00–10:00 in 30-minute slots.
async function approvalLink():Promise<Owner>{
 const tag=randomUUID();
 const owner=await authAction(req('/api/auth/register','','POST',{email:`approval-${tag}@example.com`,name:'Ana Approval',password:'strong-approval-password'}),'register');const cookie=owner.headers.get('set-cookie')!;const userId=(await getSession(cookie))!.user.id;
 const other=await authAction(req('/api/auth/register','','POST',{email:`approval-other-${tag}@example.com`,name:'Other Approval',password:'strong-approval-password'}),'register');const otherCookie=other.headers.get('set-cookie')!;
 const calendar=`approval-${tag}`;await query('INSERT INTO custom_calendars (id,user_id,name,color,created_at) VALUES ($1,$2,$3,$4,$5)',[calendar,userId,'Reuniões','#7855d7',Date.now()]);
 const day=plus(1);
 const created=await createBookingLink(req('/api/booking-links',cookie,'POST',{title:'Entrevista',duration:30,dateFrom:day,dateTo:day,workStart:'09:00',workEnd:'10:00',weekdaysOnly:false,accountId:`custom:${calendar}`,requireApproval:true}));
 const body=await created.json();return {cookie,userId,otherCookie,token:new URL(body.url).pathname.split('/').pop()!,linkId:body.id,day};
}
const booking=(o:Owner,start:string,email='rita@example.com')=>book(req(`/api/book/${o.token}`,'','POST',{date:o.day,start,name:'Rita Recruiter',email,note:'Entrevista técnica'}),o.token);
const requests=async(cookie:string)=>(await (await listBookingRequests(req('/api/booking-requests',cookie,'GET'))).json()).requests as {id:string;title:string;name:string;email:string;date:string;start:string}[];
const answer=(cookie:string,id:string,decision:string)=>answerBookingRequest(req(`/api/booking-requests/${id}`,cookie,'POST',{decision}),id);
const starts=async(o:Owner)=>{forgetSlots(o.linkId);const page=await publicBooking(o.token);return page.status==='ok'?page.slots.map(s=>s.start):[];};
const calendarStarts=async(o:Owner)=>(await listCustomCalendars(o.userId,o.day,plus(2))).events.map(e=>e.start);
test('a link remembers that it requires approval',async()=>{
 const o=await approvalLink();
 assert.equal((await (await listBookingLinks(req('/api/booking-links',o.cookie,'GET'))).json()).links[0].requireApproval,true);
});
test('a booking on an approval link waits for the owner and holds its slot',async()=>{
 await query('DELETE FROM rate_limits');const o=await approvalLink();
 const response=await booking(o,'09:00');assert.equal(response.status,202);assert.equal((await response.json()).pending,true);
 assert.deepEqual(await calendarStarts(o),[],'nothing is written to the calendar before approval');
 assert.deepEqual(await starts(o),['09:30'],'the requested slot leaves the public page');
 assert.equal((await booking(o,'09:00','caio@example.com')).status,409,'a second request for the same time is refused at once');
 const listed=await requests(o.cookie);assert.equal(listed.length,1);
 assert.deepEqual({title:listed[0].title,name:listed[0].name,email:listed[0].email,date:listed[0].date,start:listed[0].start},{title:'Entrevista',name:'Rita Recruiter',email:'rita@example.com',date:o.day,start:'09:00'});
 assert.deepEqual(await requests(o.otherCookie),[]);
});
test('only the owner answers a request, and only once',async()=>{
 await query('DELETE FROM rate_limits');const o=await approvalLink();
 assert.equal((await booking(o,'09:00')).status,202);const [{id}]=await requests(o.cookie);
 assert.equal((await answer(o.otherCookie,id,'approve')).status,403);
 assert.equal((await answer(o.otherCookie,id,'reject')).status,403);
 assert.equal((await answer(o.cookie,id,'maybe')).status,400);
 const approved=await answer(o.cookie,id,'approve');assert.equal(approved.status,200);assert.equal((await approved.json()).invited,false,'elo calendars cannot e-mail the booker');
 const events=(await listCustomCalendars(o.userId,o.day,plus(2))).events;assert.equal(events.length,1);assert.equal(events[0].title,'Entrevista — Rita Recruiter');assert.equal(events[0].start,'09:00');
 assert.equal((await answer(o.cookie,id,'approve')).status,404);assert.equal((await answer(o.cookie,id,'reject')).status,404);
 assert.deepEqual(await requests(o.cookie),[]);
});
test('rejecting frees the slot and writes nothing',async()=>{
 await query('DELETE FROM rate_limits');const o=await approvalLink();
 assert.equal((await booking(o,'09:30')).status,202);const [{id}]=await requests(o.cookie);
 assert.equal((await answer(o.cookie,id,'reject')).status,200);
 assert.deepEqual(await calendarStarts(o),[]);assert.deepEqual(await starts(o),['09:00','09:30']);
 assert.equal((await booking(o,'09:30','caio@example.com')).status,202);
});
test('expired requests disappear and free their slot',async()=>{
 await query('DELETE FROM rate_limits');const o=await approvalLink();
 assert.equal((await booking(o,'09:00')).status,202);const [{id}]=await requests(o.cookie);
 await query('UPDATE booking_requests SET expires_at=$1 WHERE id=$2',[Date.now()-1,id]);
 assert.deepEqual(await starts(o),['09:00','09:30']);assert.deepEqual(await requests(o.cookie),[]);
 assert.equal((await answer(o.cookie,id,'approve')).status,404);
});
test('approving a time that was taken meanwhile writes nothing and discards the request',async()=>{
 await query('DELETE FROM rate_limits');const o=await approvalLink();
 assert.equal((await booking(o,'09:00')).status,202);const [{id}]=await requests(o.cookie);
 const [{calendar}]=await query<{calendar:string}>('SELECT id AS calendar FROM custom_calendars WHERE user_id=$1',[o.userId]);
 await query('INSERT INTO custom_events (id,calendar_id,user_id,title,event_date,start_time,end_time,location,description,created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',[randomUUID(),calendar,o.userId,'Outra reunião',o.day,'09:15','09:45','','',Date.now()]);
 const refused=await answer(o.cookie,id,'approve');assert.equal(refused.status,409);assert.match((await refused.json()).error,/no longer free|não está mais livre/);
 assert.deepEqual(await calendarStarts(o),['09:15']);assert.deepEqual(await requests(o.cookie),[]);
});
