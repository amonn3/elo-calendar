import { mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { zonedClock } from '../lib/calendar.ts';
import { authAction, getSession } from '../lib/server/auth.ts';
import { book, createBookingLink, listBookingLinks, publicBooking, publicSlots } from '../lib/server/booking.ts';
import { query } from '../lib/server/database.ts';
import { forgetSlots } from '../lib/server/slot-cache.ts';
import { MAX_ROLLING_DAYS, ROLLING_DAYS, freeSlots, parseRollingDays, rollingWindow } from '../lib/free-slots.ts';
// The rolling window is worked out from the day it is read; every test here passes that day in, so no test depends on the real clock.
const hours={duration:60,workStart:'09:00',workEnd:'18:00',weekdaysOnly:true};
const slotsOn=(today:string,minutes=0)=>freeSlots([],{...hours,...rollingWindow(today,ROLLING_DAYS)},{date:today,minutes});
test('a rolling window runs from today to today + 15 days',()=>{
 assert.equal(ROLLING_DAYS,15);
 assert.deepEqual(rollingWindow('2026-12-17',15),{dateFrom:'2026-12-17',dateTo:'2027-01-01'});
 assert.deepEqual(rollingWindow('2027-02-20',15),{dateFrom:'2027-02-20',dateTo:'2027-03-07'},'across the end of February');
});
test('the window moves one day forward each day, with nothing run in between',()=>{
 // Thursday 2026-12-17 and the day after.
 const today=slotsOn('2026-12-17');const tomorrow=slotsOn('2026-12-18');
 assert.equal(today[0].date,'2026-12-17');assert.equal(today.at(-1)!.date,'2027-01-01');
 assert.equal(tomorrow[0].date,'2026-12-18');assert.equal(tomorrow.at(-1)!.date,'2027-01-01','2027-01-02 is a Saturday');
 assert.equal(slotsOn('2026-12-21').at(-1)!.date,'2027-01-05','on Monday the window reaches the Tuesday two weeks later');
 assert.equal(tomorrow.some(s=>s.date==='2026-12-17'),false,'yesterday leaves the page');
});
test('weekends and hours outside working hours never show up',()=>{
 const slots=slotsOn('2026-12-17');
 assert.equal(slots.some(s=>[0,6].includes(new Date(`${s.date}T12:00:00Z`).getUTCDay())),false);
 assert.equal(slots.every(s=>s.start>='09:00'&&s.end<='18:00'),true);
 assert.deepEqual([...new Set(slots.map(s=>s.start))],['09:00','10:00','11:00','12:00','13:00','14:00','15:00','16:00','17:00']);
});
test('later the same day, times that already passed leave the window',()=>{
 assert.equal(slotsOn('2026-12-17',14*60).filter(s=>s.date==='2026-12-17').map(s=>s.start).join(),'15:00,16:00,17:00');
});
test('the days ahead of a rolling link are a whole number between 1 and 30',()=>{
 assert.equal(parseRollingDays(undefined),ROLLING_DAYS);assert.equal(parseRollingDays(15),15);assert.equal(parseRollingDays('7'),7);
 assert.equal(parseRollingDays(MAX_ROLLING_DAYS),30);
 for(const bad of [0,-1,31,1.5,'x',null,true])assert.equal(parseRollingDays(bad),0,String(bad));
});
// The same window end to end: a link created today, read today and again tomorrow, with the clock moved by node:test.
const base='http://127.0.0.1:5173';
const req=(path:string,cookie='',method='POST',data?:unknown)=>new Request(base+path,{method,headers:{origin:base,cookie,'Content-Type':'application/json'},...(data?{body:JSON.stringify(data)}:{})});
const DAY=24*60*60_000;
const later=(key:string,n:number)=>{const d=new Date(`${key}T12:00:00Z`);d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);};
async function owner(){
 const tag=randomUUID();
 const created=await authAction(req('/api/auth/register','','POST',{email:`rolling-${tag}@example.com`,name:'Rosa Rolling',password:'strong-rolling-password'}),'register');const cookie=created.headers.get('set-cookie')!;const userId=(await getSession(cookie))!.user.id;
 const calendar=`rolling-${tag}`;await query('INSERT INTO custom_calendars (id,user_id,name,color,created_at) VALUES ($1,$2,$3,$4,$5)',[calendar,userId,'Reuniões','#7855d7',Date.now()]);
 return {cookie,accountId:`custom:${calendar}`};
}
const rollingLink=(o:{cookie:string;accountId:string},extra:Record<string,unknown>={})=>createBookingLink(req('/api/booking-links',o.cookie,'POST',{title:'Agende comigo',duration:60,rolling:true,workStart:'09:00',workEnd:'18:00',weekdaysOnly:false,accountId:o.accountId,...extra}));
const tokenOf=(url:string)=>new URL(url).pathname.split('/').pop()!;
const lastDay=async(token:string,id:string)=>{forgetSlots(id);const page=await publicBooking(token);assert.equal(page.status,'ok');return page.status==='ok'?page.slots.at(-1)!.date:'';};
test('a rolling link shows today + 15 days, and tomorrow + 15 days the next day, with no action from the owner',async()=>{
 await query('DELETE FROM rate_limits');const o=await owner();
 const response=await rollingLink(o);assert.equal(response.status,201);const {id,url}=await response.json();
 const today=zonedClock(new Date()).date;
 assert.equal(await lastDay(tokenOf(url),id),later(today,15));
 const listed=(await (await listBookingLinks(req('/api/booking-links',o.cookie,'GET'))).json()).links[0];
 assert.deepEqual({rollingDays:listed.rollingDays,dateFrom:listed.dateFrom,dateTo:listed.dateTo},{rollingDays:15,dateFrom:today,dateTo:later(today,15)});
 mock.timers.enable({apis:['Date'],now:Date.now()+DAY});
 try{
  assert.equal(zonedClock(new Date()).date,later(today,1));
  assert.equal(await lastDay(tokenOf(url),id),later(today,16));
  assert.equal((await (await listBookingLinks(req('/api/booking-links',o.cookie,'GET'))).json()).links[0].dateFrom,later(today,1),'the list shows the window of the day');
  // Past any fixed link's last possible day (the session has expired by then, so only the public page is read).
  mock.timers.setTime(Date.now()+40*DAY);
  assert.equal(await lastDay(tokenOf(url),id),later(today,56),'a rolling link never ends');
 }finally{mock.timers.reset();}
});
test('a rolling link takes its own number of days, between 1 and 30',async()=>{
 await query('DELETE FROM rate_limits');const o=await owner();const today=zonedClock(new Date()).date;
 const week=await rollingLink(o,{rollingDays:7});assert.equal(week.status,201);const {id,url}=await week.json();
 assert.equal(await lastDay(tokenOf(url),id),later(today,7));
 for(const rollingDays of [0,31,'x'])assert.equal((await rollingLink(o,{rollingDays})).status,400,String(rollingDays));
 assert.equal((await rollingLink(o,{workStart:'18:00',workEnd:'09:00'})).status,400,'working hours are checked like any link');
});
test('a link with fixed dates still ends on its last day',async()=>{
 const o=await owner();const today=zonedClock(new Date()).date;
 const fixed=await createBookingLink(req('/api/booking-links',o.cookie,'POST',{title:'Período fixo',duration:60,dateFrom:today,dateTo:today,workStart:'09:00',workEnd:'18:00',weekdaysOnly:false,accountId:o.accountId}));
 const {url}=await fixed.json();
 assert.equal((await (await listBookingLinks(req('/api/booking-links',o.cookie,'GET'))).json()).links[0].rollingDays,0);
 mock.timers.enable({apis:['Date'],now:Date.now()+DAY});
 try{assert.equal((await publicBooking(tokenOf(url))).status,'gone');}finally{mock.timers.reset();}
});
test('a rolling link asks for approval unless the owner turns it off, and its bookings follow that choice',async()=>{
 await query('DELETE FROM rate_limits');const o=await owner();const today=zonedClock(new Date()).date;const day=later(today,2);
 const approval=await (await rollingLink(o)).json();
 const direct=await (await rollingLink(o,{requireApproval:false})).json();
 const links=(await (await listBookingLinks(req('/api/booking-links',o.cookie,'GET'))).json()).links as {id:string;requireApproval:boolean}[];
 assert.equal(links.find(l=>l.id===approval.id)!.requireApproval,true);assert.equal(links.find(l=>l.id===direct.id)!.requireApproval,false);
 const bookOn=(url:string,start:string,email:string)=>book(req(`/api/book/${tokenOf(url)}`,'','POST',{date:day,start,name:'Paula Portfolio',email,note:''}),tokenOf(url));
 const pending=await bookOn(approval.url,'09:00','paula@example.com');assert.equal(pending.status,202);assert.equal((await pending.json()).pending,true);
 const booked=await bookOn(direct.url,'10:00','pedro@example.com');assert.equal(booked.status,201);
 assert.equal((await bookOn(direct.url,'09:00','outra@example.com')).status,409,'the pending request holds its slot on the other link too');
});
test('an open page can ask for the slots again, and they move to the next day',async()=>{
 await query('DELETE FROM rate_limits');const o=await owner();const today=zonedClock(new Date()).date;
 const {id,url}=await (await rollingLink(o)).json();const token=tokenOf(url);
 const read=async()=>{forgetSlots(id);const response=await publicSlots(req(`/api/book/${token}`,'','GET'),token);return {status:response.status,body:await response.json()};};
 const now=await read();assert.equal(now.status,200);assert.equal(now.body.slots.at(-1).date,later(today,15));
 assert.equal(JSON.stringify(now.body).includes(o.accountId),false,'only what the public page already shows');
 mock.timers.enable({apis:['Date'],now:Date.now()+DAY});
 try{assert.equal((await read()).body.slots.at(-1).date,later(today,16));}finally{mock.timers.reset();}
 const missing='x'.repeat(43);assert.equal((await publicSlots(req(`/api/book/${missing}`,'','GET'),missing)).status,404);
});
