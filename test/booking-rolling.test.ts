import { test } from 'node:test';
import assert from 'node:assert/strict';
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
