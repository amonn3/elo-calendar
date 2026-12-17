import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { zonedClock } from '../lib/calendar.ts';
import { book } from '../lib/server/booking.ts';
import { createEvent } from '../lib/server/event-actions.ts';
import { answerBookingRequest } from '../lib/server/booking-requests.ts';
import { authAction, getSession } from '../lib/server/auth.ts';
import { digest, randomToken, sealToken, tokenContext } from '../lib/server/crypto.ts';
import { query } from '../lib/server/database.ts';
const base='http://127.0.0.1:5173';
const tomorrow=()=>{const d=new Date(`${zonedClock(new Date()).date}T12:00:00Z`);d.setUTCDate(d.getUTCDate()+1);return d.toISOString().slice(0,10);};
type Sent={url:string;body:Record<string,unknown>};
// One owner per provider, with a single writable calendar and no events, so every slot of the link is free.
async function ownerWith(provider:'google'|'microsoft',requireApproval=false){
 let userId:string=randomUUID();let cookie='';const connection=randomUUID();const calendarId=`${provider}-calendar`;
 if(requireApproval){const owner=await authAction(new Request(`${base}/api/auth/register`,{method:'POST',headers:{origin:base,'Content-Type':'application/json'},body:JSON.stringify({email:`${userId}@example.com`,name:'Ana Invites',password:'strong-invite-password'})}),'register');cookie=owner.headers.get('set-cookie')!;userId=(await getSession(cookie))!.user.id;}
 else await query('INSERT INTO users (id,email,name,password_hash,created_at) VALUES ($1,$2,$3,$4,$5)',[userId,`${userId}@example.com`,'Ana Invites','x',0]);
 await query('INSERT INTO calendar_connections (id,user_id,provider,provider_user_id,email,name,color,access_token,refresh_token,expires_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',[connection,userId,provider,`${provider}-${userId}`,'ana@example.com','Ana','blue',sealToken('provider-access',tokenContext('calendar_connections',connection,'access_token')),sealToken('provider-refresh',tokenContext('calendar_connections',connection,'refresh_token')),Date.now()+3600_000]);
 const token=randomToken();const id=randomUUID();const day=tomorrow();
 await query('INSERT INTO booking_links (id,user_id,token_hash,token,title,duration,date_from,date_to,work_start,work_end,weekdays_only,account_id,locale,requires_approval,created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)',
  [id,userId,digest(token),sealToken(token,tokenContext('booking_links',id,'token')),'Entrevista',30,day,day,'09:00','10:00',0,`${connection}:${encodeURIComponent(calendarId)}`,'pt',requireApproval?1:0,Date.now()]);
 return {userId,cookie,token,day,calendarId,accountId:`${connection}:${encodeURIComponent(calendarId)}`};
}
// Answers the calendar list and an empty schedule, and records every event written.
function provider(calendarId:string,sent:Sent[]){
 return (async(input:RequestInfo|URL,init?:RequestInit)=>{
  const url=String(input);
  if(init?.method==='POST'){sent.push({url,body:JSON.parse(String(init.body))});return Response.json({id:'created'},{status:201});}
  if(url.startsWith('https://www.googleapis.com/calendar/v3/users/me/calendarList'))return Response.json({items:[{id:calendarId,summary:'Trabalho',accessRole:'owner'}]});
  if(url.startsWith('https://graph.microsoft.com/v1.0/me/calendars?'))return Response.json({value:[{id:calendarId,name:'Trabalho',canEdit:true}]});
  if(url.includes('/events?')||url.includes('/calendarView?'))return Response.json(url.includes('googleapis')?{items:[]}:{value:[]});
  throw new Error(`Unexpected test request ${url}`);
 }) as typeof fetch;
}
const booking=(token:string,day:string,name='Rita Recruiter')=>book(new Request(`${base}/api/book/${token}`,{method:'POST',headers:{origin:base,'Content-Type':'application/json'},body:JSON.stringify({date:day,start:'09:00',name,email:'rita@example.com',note:'Entrevista técnica'})}),token);
async function withProvider<T>(calendarId:string,sent:Sent[],work:()=>Promise<T>){
 const remoteFetch=globalThis.fetch;globalThis.fetch=provider(calendarId,sent);
 try{await query('DELETE FROM rate_limits');return await work();}finally{globalThis.fetch=remoteFetch;}
}
test('a booking on a Google calendar invites the booker and asks Google to e-mail the invitation',async()=>{
 const owner=await ownerWith('google');const sent:Sent[]=[];
 const response=await withProvider(owner.calendarId,sent,()=>booking(owner.token,owner.day));
 assert.equal(response.status,201);assert.equal((await response.json()).invited,true);
 assert.equal(sent.length,1);const [{url,body}]=sent;
 assert.equal(new URL(url).searchParams.get('sendUpdates'),'all');
 assert.deepEqual(body.attendees,[{email:'rita@example.com',displayName:'Rita Recruiter'}]);
 assert.equal(body.summary,'Entrevista — Rita Recruiter');
});
test('a booking on a Microsoft calendar invites the booker as a required attendee',async()=>{
 const owner=await ownerWith('microsoft');const sent:Sent[]=[];
 const response=await withProvider(owner.calendarId,sent,()=>booking(owner.token,owner.day));
 assert.equal(response.status,201);assert.equal((await response.json()).invited,true);
 assert.equal(sent.length,1);const [{url,body}]=sent;
 assert.equal(new URL(url).search,'');
 assert.deepEqual(body.attendees,[{emailAddress:{address:'rita@example.com',name:'Rita Recruiter'},type:'required'}]);
});
test('the invited name cannot carry a clickable link either',async()=>{
 const owner=await ownerWith('google');const sent:Sent[]=[];
 assert.equal((await withProvider(owner.calendarId,sent,()=>booking(owner.token,owner.day,'Rita https://evil.example'))).status,201);
 assert.deepEqual(sent[0].body.attendees,[{email:'rita@example.com',displayName:'Rita [link]'}]);
});
test('events created without guests invite no one and leave Google silent',async()=>{
 const owner=await ownerWith('google');const sent:Sent[]=[];
 const result=await withProvider(owner.calendarId,sent,()=>createEvent(owner.userId,{id:'',accountId:owner.accountId,title:'Foco',date:owner.day,start:'11:00',end:'12:00',location:'',description:''}));
 assert.deepEqual(result,{invited:false});
 assert.equal(new URL(sent[0].url).search,'');assert.equal('attendees' in sent[0].body,false);
});
test('approving a request on a Google calendar sends the invitation only then',async()=>{
 const owner=await ownerWith('google',true);const sent:Sent[]=[];
 const response=await withProvider(owner.calendarId,sent,()=>booking(owner.token,owner.day));
 assert.equal(response.status,202);assert.equal(sent.length,0,'no event and no invitation before approval');
 const [{id}]=await query<{id:string}>('SELECT id FROM booking_requests WHERE user_id=$1',[owner.userId]);
 const approved=await withProvider(owner.calendarId,sent,()=>answerBookingRequest(new Request(`${base}/api/booking-requests/${id}`,{method:'POST',headers:{origin:base,cookie:owner.cookie,'Content-Type':'application/json'},body:JSON.stringify({decision:'approve'})}),id));
 assert.equal(approved.status,200);assert.equal((await approved.json()).invited,true);
 assert.equal(sent.length,1);assert.equal(new URL(sent[0].url).searchParams.get('sendUpdates'),'all');
 assert.deepEqual(sent[0].body.attendees,[{email:'rita@example.com',displayName:'Rita Recruiter'}]);
});
