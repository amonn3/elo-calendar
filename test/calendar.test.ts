import { test } from 'node:test';
import assert from 'node:assert/strict';
import { eventPositions, overlaps, weekStart, addDays, dateKey, zonedClock, dateFromKey, calendarToday, CHROMATIC_HUES, hueClass, isChromaticHue } from '../lib/calendar.ts';
const event={id:'a',title:'A',date:'2026-11-07',start:'10:00',end:'11:00',accountId:'one',description:'',location:''};
test('conflicts are detected across accounts, but adjacent events do not conflict',()=>{
 assert.equal(overlaps(event,{...event,id:'b',accountId:'two',start:'10:30',end:'11:15'}),true);
 assert.equal(overlaps(event,{...event,id:'b',start:'11:00',end:'12:00'}),false);
 assert.equal(overlaps(event,{...event,id:'b',date:'2026-11-08'}),false);
 assert.equal(overlaps(event,event),false);
});
test('enclosing events conflict in both directions',()=>{
 const outer={...event,id:'b',start:'09:00',end:'12:00'};
 assert.equal(overlaps(event,outer),true);assert.equal(overlaps(outer,event),true);
});
test('all-day holidays do not conflict with each other or timed meetings',()=>{
 const holiday={...event,id:'holiday',title:'Proclamação da República',start:'00:00',end:'24:00',allDay:true};
 const otherHoliday={...holiday,id:'other-holiday',accountId:'two'};
 assert.equal(overlaps(holiday,otherHoliday),false);
 assert.equal(overlaps(holiday,event),false);
 assert.equal(overlaps(event,holiday),false);
});
test('all-day events do not take columns away from timed meetings',()=>{
 const holiday={...event,id:'holiday',start:'00:00',end:'24:00',allDay:true};
 const positions=eventPositions([holiday,event]);
 assert.deepEqual(positions.get(event.id),{column:0,columns:1});
 assert.equal(positions.has(holiday.id),false);
 assert.equal(eventPositions([holiday]).size,0);
});
test('week starts on Monday including Sunday and year boundaries',()=>{
 assert.equal(dateKey(weekStart(new Date(2026,10,8))),'2026-11-02');
 assert.equal(dateKey(weekStart(new Date(2027,0,1))),'2026-12-28');
 assert.equal(dateKey(addDays(new Date(2026,11,31),1)),'2027-01-01');
});

test('three overlaps use three columns and subsequent events reclaim the full width',()=>{
 const es=[event,{...event,id:'b',start:'10:15',end:'11:30'},{...event,id:'c',start:'10:30',end:'10:45'},{...event,id:'d',start:'12:00',end:'13:00'}];
 const positions=eventPositions(es);
 assert.deepEqual(positions.get('a'),{column:0,columns:3});
 assert.deepEqual(positions.get('c'),{column:2,columns:3});
 assert.deepEqual(positions.get('d'),{column:0,columns:1});
});

test('the current time is read in the calendar zone regardless of the runtime zone',()=>{
 // 14:05 UTC is 11:05 in Brazil (GMT−3): the now indicator must land on 11:05, not on the server's UTC hour.
 assert.deepEqual(zonedClock(new Date('2026-11-12T14:05:00Z')),{date:'2026-11-12',minutes:11*60+5});
 // Late evening in Brazil is already the next day in UTC.
 assert.deepEqual(zonedClock(new Date('2026-11-13T01:30:00Z')),{date:'2026-11-12',minutes:22*60+30});
 assert.deepEqual(zonedClock(new Date('2026-11-12T03:00:00Z')),{date:'2026-11-12',minutes:0});
});

test('today is the calendar-zone date, even when the runtime zone is already on the next day',()=>{
 assert.equal(dateKey(dateFromKey('2026-11-12')),'2026-11-12');
 assert.equal(dateKey(dateFromKey('2027-01-01')),'2027-01-01');
 // 22:30 on the 12th in Brazil is 01:30 on the 13th in UTC.
 assert.equal(dateKey(calendarToday(new Date('2026-11-13T01:30:00Z'))),'2026-11-12');
 assert.equal(dateKey(calendarToday(new Date('2026-11-13T03:00:00Z'))),'2026-11-13');
});
test('the chromatic wheel has 12 hues 30° apart and only accepts those hues',()=>{
 assert.equal(CHROMATIC_HUES.length,12);
 assert.ok(CHROMATIC_HUES.every((h,i)=>h===i*30));
 assert.equal(hueClass(210),'hue-210');
 assert.ok(isChromaticHue(0)&&isChromaticHue(330));
 for(const bad of [15,360,-30,'30',null,undefined,NaN])assert.equal(isChromaticHue(bad),false);
});
