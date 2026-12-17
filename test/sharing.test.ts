import { test } from 'node:test';
import assert from 'node:assert/strict';
import { type CalendarEvent, zonedClock } from '../lib/calendar.ts';
import { MAX_SPOTS, freeSlots, isDateKey, parseShareOptions, shiftDateKey, slotRange, toUtc } from '../lib/free-slots.ts';
import { authAction, getSession } from '../lib/server/auth.ts';
import { book, createBookingLink, deleteBookingLink, listBookingLinks, publicBooking } from '../lib/server/booking.ts';
import { calendlyAccessToken, disconnectCalendly, finishCalendly, getCalendly, shareFreeTimes, startCalendly } from '../lib/server/calendly.ts';
import { listCustomCalendars } from '../lib/server/custom-calendars.ts';
import { openToken, tokenContext } from '../lib/server/crypto.ts';
const openCalendlyRefresh=(userId:string,value:string)=>openToken(value,tokenContext('calendly_connections',userId,'refresh_token'));
import { query } from '../lib/server/database.ts';
const base='http://127.0.0.1:5173';
const req=(path:string,cookie='',method='POST',data?:unknown,headers:Record<string,string>={})=>new Request(base+path,{method,headers:{origin:base,cookie,'Content-Type':'application/json',...headers},...(data?{body:JSON.stringify(data)}:{})});
const plus=(key:string,n:number)=>{const d=new Date(`${key}T12:00:00Z`);d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);};
const ev=(date:string,start:string,end:string,allDay=false):CalendarEvent=>({id:`${date}${start}`,title:'x',date,start,end,accountId:'a',location:'',description:'',allDay});
const options={duration:30,dateFrom:'2026-12-07',dateTo:'2026-12-13',workStart:'09:00',workEnd:'11:00',weekdaysOnly:true};
test('share options accept only a valid day and time window that starts today or later',()=>{
 const ok={duration:30,dateFrom:'2026-12-07',dateTo:'2026-12-13',workStart:'09:00',workEnd:'18:00',weekdaysOnly:true};
 assert.deepEqual(parseShareOptions(ok,'2026-12-05'),ok);
 assert.equal(parseShareOptions({...ok,duration:20},'2026-12-05'),null);
 assert.equal(parseShareOptions({...ok,dateFrom:'2026-12-04'},'2026-12-05'),null);
 assert.equal(parseShareOptions({...ok,dateTo:'2026-12-06'},'2026-12-05'),null);
 assert.equal(parseShareOptions({...ok,dateTo:'2027-01-07'},'2026-12-05'),null);
 assert.equal(parseShareOptions({...ok,dateFrom:'2026-02-30'},'2026-01-01'),null);
 assert.equal(parseShareOptions({...ok,workStart:'18:00',workEnd:'09:00'},'2026-12-05'),null);
 assert.equal(parseShareOptions({...ok,workStart:'09:00',workEnd:'09:15'},'2026-12-05'),null);
 assert.equal(parseShareOptions({...ok,weekdaysOnly:'yes'},'2026-12-05')?.weekdaysOnly,false);
});
test('free slots skip timed events from any calendar, weekends and the next hour, but not all-day entries',()=>{
 const events=[ev('2026-12-07','09:15','09:45'),ev('2026-12-08','00:00','23:59',true),ev('2026-12-09','10:30','12:00')];
 const slots=freeSlots(events,options,{date:'2026-12-07',minutes:0});
 assert.deepEqual(slots.filter(s=>s.date==='2026-12-07').map(s=>s.start),['10:00','10:30']);
 assert.deepEqual(slots.filter(s=>s.date==='2026-12-08').map(s=>s.start),['09:00','09:30','10:00','10:30']);
 assert.deepEqual(slots.filter(s=>s.date==='2026-12-09').map(s=>s.start),['09:00','09:30','10:00']);
 assert.equal(slots.some(s=>s.date==='2026-12-12'||s.date==='2026-12-13'),false);
 assert.deepEqual(freeSlots([],options,{date:'2026-12-07',minutes:9*60+10}).filter(s=>s.date==='2026-12-07').map(s=>s.start),['10:30']);
 assert.equal(freeSlots([],{...options,dateTo:'2027-01-05',workStart:'00:00',workEnd:'23:45',duration:15,weekdaysOnly:false},{date:'2026-12-07',minutes:0}).length,MAX_SPOTS);
 assert.deepEqual(slotRange(options,'2026-12-09'),{from:'2026-12-09',to:'2026-12-14'});
});
test('slots are sent out in UTC from the fixed GMT−3 calendar zone',()=>{
 assert.equal(toUtc('2026-12-07','09:30'),'2026-12-07T12:30:00.000Z');
 assert.equal(toUtc('2026-12-31','22:00'),'2027-01-01T01:00:00.000Z');
});
let cookie='';let userId='';let otherCookie='';let token='';let linkId='';let accountId='';
const today=()=>zonedClock(new Date()).date;
test('booking links need a writable calendar of the owner and a valid window',async()=>{
 const owner=await authAction(req('/api/auth/register','','POST',{email:'booking-owner@example.com',name:'Ana Booking',password:'strong-booking-password'}),'register');cookie=owner.headers.get('set-cookie')!;userId=(await getSession(cookie))!.user.id;
 const other=await authAction(req('/api/auth/register','','POST',{email:'booking-other@example.com',name:'Other Booking',password:'strong-booking-password'}),'register');otherCookie=other.headers.get('set-cookie')!;
 await query('INSERT INTO custom_calendars (id,user_id,name,color,created_at) VALUES ($1,$2,$3,$4,$5)',['booking-cal',userId,'Reuniões','#7855d7',Date.now()]);accountId='custom:booking-cal';
 const window={title:'Conversa rápida',duration:30,dateFrom:plus(today(),1),dateTo:plus(today(),2),workStart:'09:00',workEnd:'10:00',weekdaysOnly:false};
 assert.equal((await createBookingLink(req('/api/booking-links',cookie,'POST',{...window,accountId:''}))).status,400);
 assert.equal((await createBookingLink(req('/api/booking-links',otherCookie,'POST',{...window,accountId}))).status,404);
 assert.equal((await createBookingLink(req('/api/booking-links',cookie,'POST',{...window,dateFrom:plus(today(),-1),accountId}))).status,400);
 const created=await createBookingLink(req('/api/booking-links',cookie,'POST',{...window,accountId},{'accept-language':'en'}));assert.equal(created.status,201);
 const body=await created.json();linkId=body.id;token=new URL(body.url).pathname.split('/').pop()!;assert.match(body.url,/\/agendar\/[\w-]{43}$/);
 const [row]=await query<{token:string;token_hash:string;locale:string}>('SELECT token,token_hash,locale FROM booking_links WHERE id=$1',[linkId]);assert.notEqual(row.token,token);assert.notEqual(row.token_hash,token);assert.equal(row.locale,'en');
 const listed=await (await listBookingLinks(req('/api/booking-links',cookie,'GET'))).json();assert.equal(listed.links.length,1);assert.equal(listed.links[0].url,body.url);
 assert.equal((await (await listBookingLinks(req('/api/booking-links',otherCookie,'GET'))).json()).links.length,0);
});
test('the public page shows only free slots, and a booking writes the event to the chosen calendar once',async()=>{
 const day=plus(today(),1);
 await query('INSERT INTO custom_events (id,calendar_id,user_id,title,event_date,start_time,end_time,location,description,created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',['busy-1','booking-cal',userId,'Segredo',day,'09:00','09:30','','',Date.now()]);
 const page=await publicBooking(token);assert.equal(page.status,'ok');
 if(page.status!=='ok')return;
 assert.equal(page.owner,'Ana Booking');assert.equal(JSON.stringify(page).includes('Segredo'),false);
 assert.deepEqual(page.slots.filter(s=>s.date===day).map(s=>s.start),['09:30']);
 assert.equal((await publicBooking('x'.repeat(43))).status,'gone');
 assert.equal((await book(req(`/api/book/${token}`,'','POST',{date:day,start:'09:30',name:'B',email:'nope'}),token)).status,400);
 assert.equal((await book(req(`/api/book/${token}`,'','POST',{date:day,start:'09:00',name:'Bia Guest',email:'bia@example.com'}),token)).status,409);
 const booked=await book(req(`/api/book/${token}`,'','POST',{date:day,start:'09:30',name:'Bia Guest',email:'bia@example.com',note:'Sobre o projeto'}),token);assert.equal(booked.status,201);
 const {events}=await listCustomCalendars(userId,day,plus(day,1));const created=events.find(e=>e.start==='09:30')!;
 assert.equal(created.title,'Conversa rápida — Bia Guest');assert.match(created.description,/Booked through an elo link[\s\S]*bia@example.com[\s\S]*Sobre o projeto/);
 assert.equal((await book(req(`/api/book/${token}`,'','POST',{date:day,start:'09:30',name:'Caio Guest',email:'caio@example.com'}),token)).status,409);
 const after=await publicBooking(token);assert.equal(after.status==='ok'&&after.slots.some(s=>s.date===day),false);
});
test('only the owner can turn a link off, and then it stops working',async()=>{
 assert.equal((await deleteBookingLink(req(`/api/booking-links/${linkId}`,otherCookie,'DELETE'),linkId)).status,404);
 assert.equal((await deleteBookingLink(req(`/api/booking-links/${linkId}`,cookie,'DELETE'),linkId)).status,200);
 assert.equal((await publicBooking(token)).status,'gone');
 assert.equal((await book(req(`/api/book/${token}`,'','POST',{date:plus(today(),2),start:'09:00',name:'Bia Guest',email:'bia@example.com'}),token)).status,404);
});
test('Calendly connection uses PKCE, stores encrypted tokens and creates a link offering only elo free slots',async()=>{
 const remoteFetch=globalThis.fetch;
 delete process.env.CALENDLY_CLIENT_ID;delete process.env.CALENDLY_CLIENT_SECRET;
 assert.equal((await startCalendly(req('/api/calendly',cookie))).status,503);
 process.env.CALENDLY_CLIENT_ID='calendly-client';process.env.CALENDLY_CLIENT_SECRET='calendly-secret';
 const started=await startCalendly(req('/api/calendly',cookie));assert.equal(started.status,200);
 const auth=new URL((await started.json()).url);assert.equal(auth.origin,'https://auth.calendly.com');assert.equal(auth.searchParams.get('code_challenge_method'),'S256');assert.equal(auth.searchParams.get('scope'),'users:read event_types:write');
 const state=auth.searchParams.get('state')!;const browser=started.headers.get('set-cookie')!.split(';')[0];const callback=`/api/calendly/callback?state=${state}&code=calendly-code`;
 let sent:Record<string,unknown>|null=null;let tokenCalls=0;
 globalThis.fetch=(async(input:RequestInfo|URL,init?:RequestInit)=>{
  const url=String(input);
  if(url==='https://auth.calendly.com/oauth/token'){tokenCalls++;const params=new URLSearchParams(String(init?.body));assert.match(new Headers(init?.headers).get('authorization')!,/^Basic /);
   if(params.get('grant_type')==='authorization_code'){assert.ok(params.get('code_verifier'));return Response.json({access_token:'cal-access',refresh_token:'cal-refresh-1',expires_in:7200});}
   assert.equal(params.get('refresh_token'),'cal-refresh-1');return Response.json({access_token:'cal-access-2',refresh_token:'cal-refresh-2',expires_in:7200});}
  if(url==='https://api.calendly.com/users/me')return Response.json({resource:{uri:'https://api.calendly.com/users/U1',name:'Ana C',email:'ana@calendly.test',scheduling_url:'https://calendly.com/ana'}});
  if(url==='https://api.calendly.com/one_off_event_types'){assert.equal(new Headers(init?.headers).get('authorization'),'Bearer cal-access-2');sent=JSON.parse(String(init?.body));return Response.json({resource:{scheduling_url:'https://calendly.com/d/abc/conversa'}},{status:201});}
  throw new Error(`Unexpected test request ${url}`);
 }) as typeof fetch;
 try{
  assert.match((await finishCalendly(req(callback,cookie,'GET'))).headers.get('location')!,/calendly_error/);
  assert.match((await finishCalendly(req(callback,`${cookie}; ${browser}`,'GET'))).headers.get('location')!,/calendly=connected/);
  assert.match((await finishCalendly(req(callback,`${cookie}; ${browser}`,'GET'))).headers.get('location')!,/calendly_error/);
  const row=(await getCalendly(userId))!;assert.notEqual(row.access_token,'cal-access');assert.match(row.refresh_token,/^v1\./);assert.equal(openCalendlyRefresh(userId,row.refresh_token),'cal-refresh-1');
  // Expired token: the single-use refresh token is replaced by the new one before the link is created.
  await query('UPDATE calendly_connections SET expires_at=0 WHERE user_id=$1',[userId]);
  const day=plus(today(),1);
  const response=await shareFreeTimes(req('/api/calendly/share',cookie,'POST',{title:'Papo',duration:30,dateFrom:day,dateTo:day,workStart:'09:00',workEnd:'11:00',weekdaysOnly:false}));
  assert.equal(response.status,201);assert.equal((await response.json()).url,'https://calendly.com/d/abc/conversa');
  assert.equal(openCalendlyRefresh(userId,(await getCalendly(userId))!.refresh_token),'cal-refresh-2');assert.equal(tokenCalls,2);
  const body=sent as unknown as {host:string;duration:number;date_setting:{type:string;spots:{start_time:string;end_time:string}[]}};
  assert.equal(body.host,'https://api.calendly.com/users/U1');assert.equal(body.duration,30);assert.equal(body.date_setting.type,'spots');
  // 09:00–09:30 is taken by the event booked earlier through the native link (09:30) and the busy event (09:00).
  assert.deepEqual(body.date_setting.spots.map(s=>s.start_time),[toUtc(day,'10:00'),toUtc(day,'10:30')]);
  assert.equal((await calendlyAccessToken((await getCalendly(userId))!)),'cal-access-2');
  assert.equal((await shareFreeTimes(req('/api/calendly/share',otherCookie,'POST',{title:'Papo',duration:30,dateFrom:day,dateTo:day,workStart:'09:00',workEnd:'11:00'}))).status,409);
 }finally{globalThis.fetch=remoteFetch;}
});

test('disconnecting Calendly revokes the refresh token with the client credentials',async()=>{
 const remoteFetch=globalThis.fetch;let sent:URLSearchParams|null=null;
 globalThis.fetch=(async(input:RequestInfo|URL,init?:RequestInit)=>{assert.equal(String(input),'https://auth.calendly.com/oauth/revoke');sent=new URLSearchParams(String(init?.body));return Response.json({});}) as typeof fetch;
 try{
  assert.equal((await disconnectCalendly(req('/api/calendly',cookie,'DELETE'))).status,200);
  assert.equal(await getCalendly(userId),null);
  const params=sent as unknown as URLSearchParams;
  assert.equal(params.get('token'),'cal-refresh-2');assert.equal(params.get('client_id'),'calendly-client');assert.equal(params.get('client_secret'),'calendly-secret');
 }finally{globalThis.fetch=remoteFetch;}
});
test('a cleared or impossible date is not a date key',()=>{
 assert.equal(isDateKey('2026-12-16'),true);assert.equal(isDateKey('2028-02-29'),true);
 assert.equal(isDateKey(''),false);assert.equal(isDateKey('2026-02-30'),false);assert.equal(isDateKey('2026-13-01'),false);assert.equal(isDateKey('0000-00-00'),false);assert.equal(isDateKey('16/12/2026'),false);
});
test('shifting a cleared date does not throw, so the share form survives Backspace',()=>{
 assert.equal(shiftDateKey('2026-12-16',30),'2027-01-15');assert.equal(shiftDateKey('2026-12-31',1),'2027-01-01');assert.equal(shiftDateKey('2026-03-01',-1),'2026-02-28');
 assert.doesNotThrow(()=>shiftDateKey('',30));assert.equal(shiftDateKey('',30),'');assert.equal(shiftDateKey('2026-02-30',1),'');
});
test('booking text cannot carry clickable links into the owner calendar',async()=>{
 const { defangLinks } = await import('../lib/booking-text.ts');
 assert.equal(defangLinks('veja https://evil.example/login?x=1 agora'),'veja [link] agora');
 assert.equal(defangLinks('acesse www.evil.example/pagamento'),'acesse [link]');
 assert.equal(defangLinks('ou evil.example ou sub.evil.co.uk'),'ou evil[.]example ou sub[.]evil[.]co[.]uk');
 assert.equal(defangLinks('javascript://alert(1)'),'[link]');
 assert.equal(defangLinks('Reunião às 10h, 3.5 horas, sobre o projeto.'),'Reunião às 10h, 3.5 horas, sobre o projeto.');
});
test('public bookings are capped per booker email and per link, and only written bookings count',async()=>{
 const { BOOKINGS_PER_EMAIL_PER_DAY, BOOKINGS_PER_LINK_PER_DAY } = await import('../lib/server/booking.ts');
 await query('DELETE FROM rate_limits');
 const window={title:'Limites',duration:15,dateFrom:plus(today(),1),dateTo:plus(today(),1),workStart:'08:00',workEnd:'18:00',weekdaysOnly:false,accountId};
 const created=await (await createBookingLink(req('/api/booking-links',cookie,'POST',window))).json();const capToken=new URL(created.url).pathname.split('/').pop()!;
 const page=await publicBooking(capToken);assert.equal(page.status,'ok');if(page.status!=='ok')return;
 const free=[...page.slots];const day=free[0].date;
 // The per-IP limit (20 per 15 minutes) is not what this test is about, so its counter is cleared between bookings.
 const attempt=async(email:string,start=free.shift()!.start,note='')=>{await query('DELETE FROM rate_limits WHERE expires_at<$1',[Date.now()+60*60_000]);return book(req(`/api/book/${capToken}`,'','POST',{date:day,start,name:'Guest Person',email,note}),capToken);};
 // A rejected attempt (slot outside the window) does not use up the email allowance.
 assert.equal((await attempt('repeat@example.com','07:00')).status,409);
 for(let i=0;i<BOOKINGS_PER_EMAIL_PER_DAY;i++)assert.equal((await attempt('repeat@example.com',undefined,'veja https://evil.example')).status,201);
 assert.equal((await attempt('REPEAT@example.com')).status,429);
 const {events}=await listCustomCalendars(userId,day,plus(day,1));
 assert.equal(events.some(e=>e.description.includes('https://')),false);assert.equal(events.some(e=>e.description.includes('[link]')),true);
 for(let i=BOOKINGS_PER_EMAIL_PER_DAY;i<BOOKINGS_PER_LINK_PER_DAY;i++)assert.equal((await attempt(`guest-${i}@example.com`)).status,201);
 const blocked=await attempt('one-too-many@example.com');assert.equal(blocked.status,429);assert.match((await blocked.json()).error,/limite|limit/);
});
test('repeated visits reuse the cached free slots, and a booking refreshes them',async()=>{
 await query('DELETE FROM rate_limits');
 const window={title:'Cache',duration:30,dateFrom:plus(today(),3),dateTo:plus(today(),3),workStart:'14:00',workEnd:'15:00',weekdaysOnly:false,accountId};
 const created=await (await createBookingLink(req('/api/booking-links',cookie,'POST',window))).json();const cacheToken=new URL(created.url).pathname.split('/').pop()!;
 const day=plus(today(),3);const starts=async()=>{const page=await publicBooking(cacheToken);return page.status==='ok'?page.slots.map(s=>s.start):[];};
 assert.deepEqual(await starts(),['14:00','14:30']);
 // An event added straight to the calendar is not visible until the cache expires: the visit did not read the calendars again.
 await query('INSERT INTO custom_events (id,calendar_id,user_id,title,event_date,start_time,end_time,location,description,created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',['cache-busy',`booking-cal`,userId,'Novo',day,'14:00','14:30','','',Date.now()]);
 assert.deepEqual(await starts(),['14:00','14:30']);
 // Booking re-reads the calendars (so 14:00 is refused) and then refreshes the cache.
 assert.equal((await book(req(`/api/book/${cacheToken}`,'','POST',{date:day,start:'14:00',name:'Cache Guest',email:'cache@example.com'}),cacheToken)).status,409);
 assert.equal((await book(req(`/api/book/${cacheToken}`,'','POST',{date:day,start:'14:30',name:'Cache Guest',email:'cache@example.com'}),cacheToken)).status,201);
 assert.deepEqual(await starts(),[]);
});
test('public booking page views are limited per IP',async()=>{
 const { PAGE_VIEWS_PER_IP } = await import('../lib/server/booking.ts');
 await query('DELETE FROM rate_limits');
 for(let i=0;i<PAGE_VIEWS_PER_IP;i++)assert.notEqual((await publicBooking('x'.repeat(43),'192.0.2.9')).status,'limited');
 assert.equal((await publicBooking('x'.repeat(43),'192.0.2.9')).status,'limited');
 assert.equal((await publicBooking('x'.repeat(43),'192.0.2.10')).status,'gone');
});
test('simultaneous bookings on links with different durations cannot overlap',async()=>{
 await query('DELETE FROM rate_limits');
 const day=plus(today(),5);const make=async(duration:number)=>{const created=await (await createBookingLink(req('/api/booking-links',cookie,'POST',{title:`Dur ${duration}`,duration,dateFrom:day,dateTo:day,workStart:'10:00',workEnd:'12:00',weekdaysOnly:false,accountId}))).json();return new URL(created.url).pathname.split('/').pop()!;};
 const hour=await make(60);const half=await make(30);
 const [a,b]=await Promise.all([
  book(req(`/api/book/${hour}`,'','POST',{date:day,start:'10:00',name:'Long Guest',email:'long@example.com'}),hour),
  book(req(`/api/book/${half}`,'','POST',{date:day,start:'10:30',name:'Short Guest',email:'short@example.com'}),half),
 ]);
 assert.deepEqual([a.status,b.status].sort(),[201,409]);
 const {events}=await listCustomCalendars(userId,day,plus(day,1));assert.equal(events.filter(e=>e.start<'11:00'&&e.end>'10:00').length,1);
 // A slot that does not overlap is still accepted right away.
 assert.equal((await book(req(`/api/book/${half}`,'','POST',{date:day,start:'11:30',name:'Later Guest',email:'later@example.com'}),half)).status,201);
 assert.equal((await query('SELECT user_id FROM booking_owner_locks')).length,0);
});
