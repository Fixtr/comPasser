import test from 'node:test';
import assert from 'node:assert/strict';
import { assessVisitHours as assess, assessVisit, createHoursLookup, hoursPlaceId } from '../src/domains/itinerary/services/itinerary-hours.mjs';
const p = (day, hour, minute=0) => ({day,hour,minute});
const data = periods => ({utcOffsetMinutes:540,regularOpeningHours:{periods}});
const check = (time,endTime,periods,date='2026-09-17') => assess({time,endTime},date,data(periods));
test('hours compare entire visit, breaks, boundaries and closed weekdays',()=>{
  const periods=[{open:p(4,11),close:p(4,15)},{open:p(4,17,30),close:p(4,21)}];
  assert.equal(check('10:54','11:24',periods),'conflict');
  assert.equal(check('19:50','21:20',periods),'conflict');
  assert.equal(check('14:50','17:40',periods),'conflict');
  assert.equal(check('11:00','15:00',periods),'regular');
  assert.equal(check('11:00','12:00',periods,'2026-09-18'),'conflict');
});
test('overnight and week wrap, 24 hours, adjacent periods',()=>{
  assert.equal(check('23:00','01:00',[{open:p(4,22),close:p(5,2)}]),'regular');
  assert.equal(check('00:30','01:30',[{open:p(6,22),close:p(0,2)}],'2026-09-20'),'regular');
  assert.equal(check('23:00','01:00',[{open:p(0,0)}]),'regular');
  assert.equal(check('11:00','13:00',[{open:p(4,10),close:p(4,12)},{open:p(4,12),close:p(4,14)}]),'regular');
});
test('closing time: when the hours covering the visit end, and whether that is within 60 minutes of its end',()=>{
  const closing=(time,endTime,periods)=>{const {closesAt,closesSoon}=assessVisit({time,endTime},'2026-09-17',data(periods));return [closesAt,closesSoon];};
  const day=[{open:p(4,11),close:p(4,21)}];
  assert.deepEqual(closing('19:00','20:30',day),[21*60,true]);
  assert.deepEqual(closing('19:00','20:00',day),[21*60,true],'exactly 60 minutes is tight');
  assert.deepEqual(closing('18:59','19:59',day),[21*60,false],'61 minutes is not');
  assert.deepEqual(closing('11:00','15:00',day),[21*60,false]);
  // Past midnight counts as the next day: a bar open until 02:00 does not warn an evening visit.
  const bar=[{open:p(4,18),close:p(5,2)}];
  assert.deepEqual(closing('19:00','20:00',bar),[26*60,false]);
  assert.deepEqual(closing('23:30','01:30',bar),[26*60,true]);
  // Back-to-back periods are one opening: it closes at the end of the last one.
  assert.deepEqual(closing('10:30','11:30',[{open:p(4,10),close:p(4,12)},{open:p(4,12),close:p(4,14)}]),[14*60,false]);
  // Open around the clock, outside the hours, or unknown: no closing time.
  assert.deepEqual(closing('23:00','23:30',[{open:p(0,0)}]),[null,false]);
  assert.deepEqual(closing('20:30','21:30',day),[null,false]);
  assert.deepEqual(closing('11:00','12:00',[]),[null,false]);
  assert.equal(assessVisit({time:'19:00',endTime:'20:30'},'2026-09-17',data(day)).status,'regular');
  // Open around the clock written as periods, or closing a day or more after the visit: no closing time to show as today's.
  assert.deepEqual(closing('12:00','13:00',[0,1,2,3,4,5,6].map(d=>({open:p(d,0),close:p((d+1)%7,0)}))),[null,false]);
  assert.deepEqual(closing('22:30','23:30',[0,1,2,3,4,5,6].map(d=>({open:p(d,0),close:p(d,23,59)}))),[null,false],'a 23:59 close runs into the next 00:00');
  assert.deepEqual(closing('10:00','11:00',[{open:p(1,0),close:p(5,22)}]),[null,false],'closes on Friday, not Thursday night');
  // Current hours cut at the 7-day window's edge (close 23:59, truncated) do not say when the place closes.
  const now=Date.parse('2026-09-17T03:00:00Z'), cut=(d,h,m)=>({...p(d,h,m),truncated:true});
  const current=periods=>({utcOffsetMinutes:540,currentOpeningHours:{periods}});
  const around=current([{open:cut(4,0,0),close:cut(3,23,59)}]);
  for(const date of ['2026-09-17','2026-09-20','2026-09-23'])
    assert.deepEqual(assessVisit({time:'22:00',endTime:'23:30'},date,around,now),{status:'current',closesAt:null,closesSoon:false},date);
  const cutBar=current([{open:p(4,18),close:p(5,2)},{open:p(3,18),close:cut(3,23,59)}]);
  assert.deepEqual(assessVisit({time:'20:00',endTime:'23:00'},'2026-09-23',cutBar,now),{status:'current',closesAt:null,closesSoon:false});
  assert.deepEqual(assessVisit({time:'20:00',endTime:'23:00'},'2026-09-17',cutBar,now),{status:'current',closesAt:26*60,closesSoon:false});
  // A cut close stays unknown even when last week's early-morning tail would seem to continue it.
  const nightly=current([{open:cut(4,0,0),close:p(4,0,30)},...[4,5,6,0,1,2].map(d=>({open:p(d,18),close:p((d+1)%7,2)})),{open:p(3,18),close:cut(3,23,59)}]);
  assert.deepEqual(assessVisit({time:'23:00',endTime:'23:45'},'2026-09-23',nightly,now),{status:'current',closesAt:null,closesSoon:false});
  // A next-day close counts only until 06:00, so it never reads as an hour earlier than the visit on the same evening.
  assert.deepEqual(closing('23:00','23:30',[{open:p(1,0),close:p(5,22)}]),[null,false]);
  assert.deepEqual(closing('20:00','21:00',[{open:p(4,18),close:p(5,5,59)}]),[30*60-1,false]);
  assert.deepEqual(closing('20:00','21:00',[{open:p(4,18),close:p(5,6)}]),[null,false]);
});
test('unknown or malformed data never certifies opening',()=>{
  for(const periods of [[],[{open:p(4,11)}],[{open:p(4,25),close:p(4,26)}]])
    assert.equal(check('11:00','12:00',periods),'unknown');
  assert.equal(check('11:00','12:00',[],'2026-02-30'),'unknown');
  assert.equal(assess({time:'11:00',endTime:'12:00'},'2026-09-17',{utcOffsetMinutes:0}),'unknown');
  assert.equal(assess({},'2026-09-17',{utcOffsetMinutes:540,businessStatus:'CLOSED_TEMPORARILY'},
    Date.parse('2026-09-17T00:00:00Z')),'closed');
  assert.equal(assess({time:'11:00',endTime:'12:00'},'2026-09-18',
    {utcOffsetMinutes:540,businessStatus:'CLOSED_TEMPORARILY'},Date.parse('2026-09-17T00:00:00Z')),'unknown');
  assert.equal(hoursPlaceId({practicalInfo:{operatingHours:'24시간'}}),null);
});
test('near-term exceptional hours take precedence over regular hours',()=>{
  const regular=[{open:p(4,9),close:p(4,18)}];
  const exceptional=[{open:p(4,13),close:p(4,17)}];
  const hours={...data(regular),currentOpeningHours:{periods:exceptional}};
  const now=Date.parse('2026-09-16T15:00:00Z'); // Sep 17 in Korea
  assert.equal(assess({time:'10:00',endTime:'11:00'},'2026-09-17',hours,now),'conflict');
  assert.equal(assess({time:'14:00',endTime:'15:00'},'2026-09-17',hours,now),'current');
  assert.equal(assess({time:'10:00',endTime:'11:00'},'2026-09-24',hours,now),'regular');
  assert.equal(assess({time:'14:00',endTime:'15:00'},'2026-09-17',
    {...hours,currentOpeningHours:{periods:[]}},now),'conflict');
});
test('lookup coalesces, expires and safely handles denial and timeout',async()=>{
  let calls=0, now=0;
  const lookup=createHoursLookup(async()=>({Place:class {async fetchFields(){calls++;this.utcOffsetMinutes=540;}}}),{now:()=>now});
  await Promise.all([lookup('id'),lookup('id')]); assert.equal(calls,1);
  now=300001;await lookup('id');assert.equal(calls,2);
  assert.equal(await createHoursLookup(async()=>{throw Error('denied');})('id'),null);
  assert.equal(await createHoursLookup(()=>new Promise(()=>{}),{timeoutMs:5})('id'),null);
});
test('existing place details lookup includes the relative price level',async()=>{
  let fields;
  const lookup=createHoursLookup(async()=>({Place:class {
    async fetchFields(request){fields=request.fields;this.priceLevel='INEXPENSIVE';}
  }}));
  assert.equal((await lookup('restaurant')).priceLevel,'INEXPENSIVE');
  assert.ok(fields.includes('priceLevel'));
});
test('identity is required and unresolved recommendations cannot reuse a stale ID',()=>{
  const selectedPlace={placeId:'id',displayName:'식당',formattedAddress:'서울',lat:37,lng:127};
  assert.equal(hoursPlaceId({selectedPlace}),'id');
  assert.equal(hoursPlaceId({resolvedPlace:selectedPlace}),'id');
  assert.equal(hoursPlaceId({selectedPlace,placeIntent:{},placeStatus:'unresolved'}),null);
  assert.equal(hoursPlaceId({selectedPlace:{placeId:'id'}}),null);
  const item=Object.freeze({time:'19:50',endTime:'21:20'});
  assert.equal(assess(item,'2026-09-17',data([{open:p(4,11),close:p(4,21)}])),'conflict');
  assert.equal(item.endTime,'21:20');
});
