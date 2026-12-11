import test from 'node:test';
import assert from 'node:assert/strict';
import { fillMeasuredGaps, failedGapFills } from '../src/domains/itinerary/services/itinerary-gap-fill.mjs';
import { sunsetMinutes } from '../functions/sunset.mjs';
import { loadScheduleHours, nextVisitStart } from '../src/domains/itinerary/services/itinerary-hours.mjs';
import { fitMeasuredSchedule } from '../src/domains/itinerary/services/itinerary-end-fit.mjs';
import { scheduleFlexibleVisits } from '../src/domains/planner/services/schedule-flexible-visits.mjs';
import { recommendationFields, selectRecommendation } from '../src/domains/map/services/recommendation-place.mjs';

const p = id => ({placeId:id,displayName:id,formattedAddress:'서울',lat:37.5,lng:127});
const s = (id, type, time, endTime = '') => ({title:id,type,time,endTime,location:id,selectedPlace:p(id)});
const hours = (open = 9, close = 18) => ({utcOffsetMinutes:540,regularOpeningHours:{periods:Array.from({length:7},(_,day)=>({open:{day,hour:open,minute:0},close:{day,hour:close,minute:0}}))}});
const options = overrides => ({date:'2030-10-09',endTime:'17:11',travelMinutes:async()=>10,getHours:async()=>hours(),
  findRecommendation:async(item, center, excluded)=>{
    const id = ['extra-a','extra-b','extra-c'].find(id=>!excluded.has(id));
    if (!id) return null;
    const candidate = {...p(id),id,location:{lat:37.5,lng:127},types:[item.placeIntent.category],
      addressComponents:[{types:['country'],shortText:'KR'}]};
    return {...item,...recommendationFields(item,selectRecommendation([candidate],item.placeIntent,center,excluded))};
  },...overrides});

test('legacy map identity and delayed live hours prevent Gyeongbokgung from moving to 07:36', async()=>{
  const items=[s('station','departure','07:11'),{...s('palace','AnchorSchedule','09:30','10:30'),selectedPlace:null,flexible:true},s('hotel','arrival','17:11')];
  const data=await loadScheduleHours(items,[{index:1,resolvedPlace:p('palace')}],async id=>{
    assert.equal(id,'palace');await new Promise(resolve=>setTimeout(resolve,5));return hours();
  });
  const fit=fitMeasuredSchedule(items,[{fromIndex:0,durationMinutes:25},{fromIndex:1,durationMinutes:30}], '17:11','07:11',{compact:true,date:'2030-10-09',hoursByIndex:data});
  assert.equal(fit.items[1].time,'09:00');assert.equal(fit.items[1].endTime,'10:00');
  assert.equal(nextVisitStart(items[1],'2030-10-09',hours(9,10),9*60+1,60,17*60),null);
});

test('long raw gaps do not qualify without measured 60-minute free time', async()=>{
  const items=[s('hotel','departure','09:00'),s('booking','AnchorSchedule','12:00','13:00'),s('airport','arrival','17:11')];
  let searched=0;
  for(const [routes, skipped] of [[[],{}],[[{fromIndex:0,durationMinutes:121}],{short:1}], [[{fromIndex:0,durationMinutes:null}],{leg:1}], [[{fromIndex:0,toIndex:2,durationMinutes:0}],{leg:1}]]) {
    const result=await fillMeasuredGaps(items,routes,options({findRecommendation:async()=>{searched++;return null;}}));
    assert.equal(result.changed,false);
    assert.deepEqual(result.skipped,skipped);
  }
  const unknown=[s('hotel','departure','09:00'),{...s('booking','AnchorSchedule','12:00','13:00'),selectedPlace:null}];
  assert.deepEqual((await fillMeasuredGaps(unknown,[{fromIndex:0,durationMinutes:10}],options())).skipped,{'no-identity':1});
  assert.equal(searched,0);
});

test('measured gaps get at most two verified visits with hours, travel and 30-minute slack; boundaries/bookings stay exact', async()=>{
  const items=[s('station','departure','07:11'),s('booking','AnchorSchedule','12:00','13:00'),s('hotel','arrival','15:00')];
  const routes=[{fromIndex:0,durationMinutes:27},{fromIndex:1,durationMinutes:27}];
  const result=await fillMeasuredGaps(items,routes,options());
  assert.equal(result.changed,true);assert.equal(result.items.filter(i=>i.gapFill).length,2);
  assert.deepEqual(result.items.filter(i=>!i.gapFill),items);
  assert.deepEqual(result.items.filter(i=>i.gapFill).map(i=>[i.time,i.endTime]),[['09:00','10:00'],['13:10','14:10']]);
  const confirmed = result.items.slice(1).map((_,fromIndex)=>({fromIndex,toIndex:fromIndex+1,durationMinutes:10}));
  const evidence = {date:'2030-10-09',endTime:'17:11',hoursByIndex:result.items.map(()=>hours())};
  assert.deepEqual(failedGapFills(result.items,confirmed,evidence),[]);
  assert.deepEqual(failedGapFills(result.items,confirmed.map(r=>({...r,durationMinutes:r.fromIndex===1?91:10})),evidence),[1]);
  assert.deepEqual(failedGapFills(result.items,confirmed.slice(1),evidence),[1]);
  assert.deepEqual(failedGapFills(result.items,confirmed,{...evidence,hoursByIndex:[]}),[1,3]);
  assert.deepEqual(items.map(i=>i.title),['station','booking','hotel']);
  assert.equal((await fillMeasuredGaps(result.items,routes,options())).changed,false);
});

test('no hours, closed venue, duplicate, missing route or insufficient return slack leaves free time intact', async()=>{
  const items=[s('hotel','departure','09:00'),s('booking','AnchorSchedule','11:00','12:00')];
  const routes=[{fromIndex:0,durationMinutes:10}];
  for (const [overrides, reason] of [[{getHours:async()=>null},'hours-missing'],[{getHours:async()=>hours(12,18)},'hours'],
    [{getHours:async()=>({utcOffsetMinutes:540,businessStatus:'CLOSED_PERMANENTLY'})},'hours'],
    [{travelMinutes:async()=>null},'inbound'],[{travelMinutes:async()=>20},'outbound'],
    [{findRecommendation:async()=>({...s('booking','attraction','09:00','10:00'),placeStatus:'verified'})},'excluded'],
    [{findRecommendation:async()=>null},'no-candidate'],
    [{theme:'food',getHours:async()=>({utcOffsetMinutes:540})},'hours-unknown'],[{travelMinutes:async()=>50},'window'],
    [{findRecommendation:async item=>({...item,placeStatus:'unresolved'})},'unverified']]) {
    const result=await fillMeasuredGaps(items,routes,options(overrides));
    assert.equal(result.changed,false,reason);
    assert.deepEqual(result.skipped,{[reason]:1},reason);
  }
});

test('gaps past the four-search cap and after the daily limit are counted, not silently dropped', async()=>{
  // Seven 2-hour blocks give six measured gaps of 110 free minutes each.
  const items=[s('hotel','departure','08:00'),...[1,2,3,4,5].map(n=>s(`b${n}`,'AnchorSchedule',`${String(8+2*n).padStart(2,'0')}:00`,`${String(8+2*n).padStart(2,'0')}:00`)),s('end','arrival','20:00')];
  const routes=items.slice(1).map((_,fromIndex)=>({fromIndex,toIndex:fromIndex+1,durationMinutes:10}));
  const result=await fillMeasuredGaps(items,routes,options({endTime:'20:00'}));
  assert.equal(result.items.filter(i=>i.gapFill).length,2);
  // The 08:00 gap closes before the 09:00 opening (hours); two fill, the last tried gap is left (not-tried).
  assert.deepEqual(result.skipped,{cap:2,hours:1,'not-tried':1});
});

test('a long remaining gap after the first fill gets a chained second visit (Seoul day 2 shape)', async()=>{
  // tower 13:40 -> airport 20:00 with a 123-minute airport leg is one large gap; the daily limit of two is not reached.
  const items=[s('hotel','departure','10:00'),s('tower','AnchorSchedule','12:10','13:40'),s('airport','arrival','20:00')];
  const routes=[{fromIndex:0,durationMinutes:130},{fromIndex:1,durationMinutes:123}];
  const searched=[];
  const findRecommendation=async(item,center,excluded)=>{
    searched.push(item.placeIntent.category);
    const id=['extra-a','extra-b'].find(id=>!excluded.has(id));if(!id)return null;
    const candidate={...p(id),id,location:{lat:37.5,lng:127},types:['tourist_attraction','cafe'],addressComponents:[{types:['country'],shortText:'KR'}]};
    return {...item,...recommendationFields(item,selectRecommendation([candidate],item.placeIntent,center,excluded))};
  };
  const base=options({endTime:'20:00',theme:'food',findRecommendation,travelMinutes:async(_from,to)=>to.placeId==='airport'?123:20});
  const result=await fillMeasuredGaps(items,routes,base);
  assert.deepEqual(result.items.map(i=>[i.title,i.time,i.endTime]),[['hotel','10:00',''],['tower','12:10','13:40'],
    ['extra-a','14:00','15:00'],['extra-b','15:50','16:50'],['airport','20:00','']]);
  // The chained visit is a general attraction, never a second cafe/park in a row; 30 minutes separate the two visits.
  assert.deepEqual(searched,['cafe','tourist_attraction']);
  assert.deepEqual(result.skipped,{short:1});
  const confirmed=result.items.slice(1).map((item,fromIndex)=>({fromIndex,toIndex:fromIndex+1,
    durationMinutes:fromIndex===0?130:result.items[fromIndex+1].title==='airport'?123:20}));
  assert.deepEqual(failedGapFills(result.items,confirmed,{date:'2030-10-09',endTime:'20:00',hoursByIndex:result.items.map(()=>hours())}),[]);
  // Under 120 minutes left after the first visit: no chained search.
  searched.length=0;
  const tight=await fillMeasuredGaps([s('hotel','departure','10:00'),s('tower','AnchorSchedule','12:10','13:40'),s('airport','arrival','18:00')],routes,
    {...base,endTime:'18:00'});
  assert.equal(tight.items.filter(i=>i.gapFill).length,1);
  assert.equal(searched.length,1);
});

test('automatic required visits choose an earlier-open venue first and remeasure return travel after waiting', async()=>{
  const request={date:['2030-10-09'],startTime:'09:00',endTime:'12:30',startLocation:'hotel',endLocation:'end',anchorSchedules:[
    {day:1,name:'late',location:'late',flexible:true,stayMinutes:60},
    {day:1,name:'early',location:'early',flexible:true,stayMinutes:60}]};
  const departures=[];
  const result=await scheduleFlexibleVisits(request,{travelMinutes:async(from,to,_date,time)=>{if(to==='end')departures.push(time);return 0;},
    hoursStatus:async(anchor,_date,time)=>anchor.name==='late'&&time<'11:00'?'conflict':'regular'});
  assert.equal(result.issue,null);
  assert.deepEqual(result.request.anchorSchedules.map(a=>a.time),['11:00','09:00']);
  assert.ok(departures.includes('12:00'));
  const blocked=await scheduleFlexibleVisits({...request,anchorSchedules:request.anchorSchedules.slice(0,1),endTime:'12:15'},
    {travelMinutes:async(from,to,_date,time)=>to==='end'&&time>='12:00'?30:0,
      hoursStatus:async(_anchor,_date,time)=>time<'11:00'?'conflict':'regular'});
  assert.equal(blocked.request.anchorSchedules[0].time,undefined);assert.ok(blocked.issue);
});

test('gap search follows the trip theme and keeps tourist attractions without one', async()=>{
  const items=[s('station','departure','07:11'),s('hotel','arrival','15:00')];
  for (const [theme, language, category, purpose] of [[undefined,'ko','tourist_attraction','관광 명소'],
    ['food','ko','cafe','디저트 카페'],['healing','en','park','quiet park'],['unknown','en','tourist_attraction','tourist attraction'],['toString','en','tourist_attraction','tourist attraction']]) {
    const intents=[];
    await fillMeasuredGaps(items,[{fromIndex:0,durationMinutes:10}],options({theme,language,
      findRecommendation:async item=>{intents.push(item.placeIntent);return null;}}));
    assert.deepEqual(intents.map(i=>[i.category,i.purpose]),[[category,purpose]],String(theme));
  }
});

test('food-theme gap fill keeps the day at two cafe stops', async()=>{
  const cafe={...s('cafe-1','dining','10:00','11:00'),placeIntent:{category:'cafe'}};
  const items=[s('station','departure','07:11'),cafe,s('hotel','arrival','17:11')];
  const routes=[{fromIndex:0,durationMinutes:10},{fromIndex:1,durationMinutes:10}];
  const searchAs=intents=>async(item,center,excluded,...rest)=>{
    intents.push(item.placeIntent.category);
    return options().findRecommendation({...item,placeIntent:{...item.placeIntent,category:'tourist_attraction'}},center,excluded,...rest);
  };
  const one=[];
  assert.equal((await fillMeasuredGaps(items,routes,options({theme:'food',findRecommendation:searchAs(one)}))).changed,true);
  // The big afternoon gap gets the cafe; its chained remainder (larger than the early gap) searches an attraction.
  assert.deepEqual(one,['cafe','tourist_attraction']);
  const two=[];
  await fillMeasuredGaps([items[0],cafe,{...cafe,time:'12:00',endTime:'13:00'},items[2]],
    [...routes,{fromIndex:2,durationMinutes:10}],options({theme:'food',findRecommendation:searchAs(two)}));
  assert.ok(two.length&&two.every(category=>category==='tourist_attraction'),two.join());
});

test('open-air gap visits accept a looked-up place without listed hours; cafes still need hours', async()=>{
  const items=[s('hotel','departure','09:00'),s('booking','AnchorSchedule','11:00','12:00')];
  const noHours=async()=>({utcOffsetMinutes:540,businessStatus:'OPERATIONAL'});
  for (const theme of [undefined,'healing']) {
    const result=await fillMeasuredGaps(items,[{fromIndex:0,durationMinutes:10}],options({theme,getHours:noHours}));
    assert.equal(result.items.filter(i=>i.gapFill).length,1,String(theme));
    const confirmed=result.items.slice(1).map((_,fromIndex)=>({fromIndex,toIndex:fromIndex+1,durationMinutes:10}));
    const evidence={date:'2030-10-09',endTime:'17:11'};
    assert.deepEqual(failedGapFills(result.items,confirmed,{...evidence,hoursByIndex:result.items.map(()=>({utcOffsetMinutes:540}))}),[],String(theme));
    assert.deepEqual(failedGapFills(result.items,confirmed,{...evidence,hoursByIndex:[]}),[1],String(theme));
  }
  // A failed lookup is still no evidence the place is open.
  assert.deepEqual((await fillMeasuredGaps(items,[{fromIndex:0,durationMinutes:10}],options({getHours:async()=>null}))).skipped,{'hours-missing':1});
  assert.deepEqual((await fillMeasuredGaps(items,[{fromIndex:0,durationMinutes:10}],options({theme:'food',getHours:noHours}))).skipped,{'hours-unknown':1});
});

test('a 60-89 minute gap is tried and fills when the candidate is near (Tokyo 10:00-12:00 shape)', async()=>{
  // 120 raw minutes with a 31-minute direct leg leaves 89 free; a place 10 minutes away still fits 10+60+10+30.
  const items=[s('station','departure','10:00'),s('lunch','AnchorSchedule','12:00','13:30'),s('station-end','arrival','13:40')];
  const routes=[{fromIndex:0,durationMinutes:31},{fromIndex:1,durationMinutes:5}];
  const result=await fillMeasuredGaps(items,routes,options({endTime:'13:40'}));
  assert.deepEqual(result.items.filter(i=>i.gapFill).map(i=>[i.time,i.endTime]),[['10:10','11:10']]);
  // A far candidate is measured and rejected, never squeezed in.
  assert.deepEqual((await fillMeasuredGaps(items,routes,options({endTime:'13:40',travelMinutes:async()=>31}))).skipped,{short:1,window:1});
});

test('a chained search needs 120 raw minutes after the first visit and 90 after its return leg', async()=>{
  const searched=[];
  const findRecommendation=async(...args)=>{searched.push(args[0].placeIntent.category);return options().findRecommendation(...args);};
  const run=endTime=>fillMeasuredGaps([s('hotel','departure','09:00'),s('end','arrival',endTime)],[{fromIndex:0,durationMinutes:20}],
    options({endTime,findRecommendation,travelMinutes:async()=>20}));
  // First visit 09:20-10:20; 12:30 leaves 130 raw and 110 after the 20-minute return: tried (and measured too short).
  assert.deepEqual((await run('12:30')).skipped,{window:1});
  assert.equal(searched.length,2);
  // 12:15 leaves 115 raw minutes: 30 + 60 + 30 can never fit, so no paid search.
  searched.length=0;
  assert.deepEqual((await run('12:15')).skipped,{});
  assert.equal(searched.length,1);
});

test('a gap under 90 raw minutes is skipped even when its direct leg is short', async()=>{
  // 80 raw minutes with a 10-minute leg is 70 free, but 60 + 30 slack cannot fit: no search is spent.
  const result=await fillMeasuredGaps([s('hotel','departure','09:00'),s('end','arrival','10:20')],[{fromIndex:0,durationMinutes:10}],
    options({endTime:'10:20',findRecommendation:async()=>assert.fail('searched')}));
  assert.deepEqual(result.skipped,{short:1});
});

test('a larger untried gap gets the second visit before a chained remainder of the first gap', async()=>{
  // Morning 09:00-11:40 (150 free) beats the afternoon remainder after 14:10-15:10 (170 - 30 slack = 140).
  const items=[s('hotel','departure','09:00'),s('a','AnchorSchedule','11:40','14:00'),s('end','arrival','18:00')];
  const routes=[{fromIndex:0,durationMinutes:10},{fromIndex:1,durationMinutes:10}];
  const result=await fillMeasuredGaps(items,routes,options({endTime:'18:00',getHours:async()=>hours(6,23)}));
  assert.deepEqual(result.items.filter(i=>i.gapFill).map(i=>[i.time,i.endTime]),[['09:10','10:10'],['14:10','15:10']]);
});

test('short gaps do not take the four-search cap from a chained visit in a long gap', async()=>{
  // Three 95-minute gaps with 30-minute legs (65 free) sort after the 14:00-18:00 gap and fill the cap of four.
  const items=[s('hotel','departure','08:00'),s('a','AnchorSchedule','09:35','10:00'),s('b','AnchorSchedule','11:35','12:00'),
    s('c','AnchorSchedule','13:35','14:00'),s('end','arrival','18:00')];
  const routes=[30,30,30,10].map((durationMinutes,fromIndex)=>({fromIndex,toIndex:fromIndex+1,durationMinutes}));
  const result=await fillMeasuredGaps(items,routes,options({endTime:'18:00',getHours:async()=>hours(6,23)}));
  assert.deepEqual(result.items.filter(i=>i.gapFill).map(i=>[i.time,i.endTime]),[['14:10','15:10'],['15:50','16:50']]);
  assert.deepEqual(result.skipped,{cap:1,'not-tried':2});
});

test('a themed gap visit that misses its hours is retried once as an attraction (Seoul day 2 shape)', async()=>{
  // Live run: cafe 12:46-13:46 -> Incheon 20:00, and the only cafe candidate was closed all afternoon.
  const items=[s('hotel','departure','10:00'),{...s('lunch','dining','11:00','12:30'),placeIntent:{category:'restaurant'}},
    {...s('cafe-0','dining','12:46','13:46'),placeIntent:{category:'cafe'}},s('icn','arrival','20:00')];
  const routes=[30,16,75].map((durationMinutes,fromIndex)=>({fromIndex,durationMinutes}));
  const searched=[];
  const base=options({endTime:'20:00',theme:'food',travelMinutes:async(_from,to)=>to.placeId==='icn'?75:20,
    getHours:async id=>id==='extra-a'?hours(9,12):hours(),
    findRecommendation:async(...args)=>{searched.push(args[0].placeIntent.category);return options().findRecommendation(...args);}});
  const result=await fillMeasuredGaps(items,routes,base);
  // The closed cafe stays out of the retry; the remainder still gets its chained visit (3 of 4 searches).
  assert.deepEqual(result.items.filter(i=>i.gapFill).map(i=>[i.title,i.time,i.endTime]),[['extra-b','14:06','15:06'],['extra-c','15:56','16:56']]);
  assert.deepEqual(searched,['cafe','tourist_attraction','tourist_attraction']);
  assert.deepEqual(result.skipped,{short:2,hours:1});
  const confirmed=result.items.slice(1).map((item,fromIndex)=>({fromIndex,toIndex:fromIndex+1,durationMinutes:result.items[fromIndex+1].title==='icn'?75:20}));
  assert.deepEqual(failedGapFills(result.items,confirmed,{date:'2030-10-09',endTime:'20:00',hoursByIndex:result.items.map(()=>hours())}),[]);
  // The general attraction search is never retried.
  searched.length=0;
  assert.deepEqual((await fillMeasuredGaps(items,routes,{...base,theme:undefined,getHours:async()=>hours(9,12)})).skipped,{short:2,hours:1});
  assert.deepEqual(searched,['tourist_attraction']);
});

test('gap retries stay inside the four-search cap', async()=>{
  // Five 110-minute gaps on a food day where every venue is closed: four searches, no fifth for a retry.
  const items=[s('hotel','departure','08:00'),...[1,2,3,4,5].map(n=>s(`b${n}`,'AnchorSchedule',`${String(8+2*n).padStart(2,'0')}:00`,`${String(8+2*n).padStart(2,'0')}:00`)),s('end','arrival','20:00')];
  const routes=items.slice(1).map((_,fromIndex)=>({fromIndex,toIndex:fromIndex+1,durationMinutes:10}));
  const searched=[];
  const result=await fillMeasuredGaps(items,routes,options({endTime:'20:00',theme:'food',getHours:async()=>hours(6,7),
    findRecommendation:async(...args)=>{searched.push(args[0].placeIntent.category);return options().findRecommendation(...args);}}));
  assert.equal(result.changed,false);
  assert.equal(searched.length,4);
  assert.deepEqual(searched,['cafe','cafe','cafe','cafe']);
});

test('a themed venue rejected in one gap can still fill another gap', async()=>{
  // The 13:00-16:00 gap is tried first; cafeX opens 09-11 only, so it misses there but fits the morning gap.
  const items=[s('hotel','departure','09:00'),s('booking','AnchorSchedule','11:50','13:00'),s('end','arrival','16:00')];
  const routes=[{fromIndex:0,durationMinutes:10},{fromIndex:1,durationMinutes:10}];
  const pools={cafe:['cafeX','cafeY'],tourist_attraction:['attr1','attr2']};
  const result=await fillMeasuredGaps(items,routes,options({endTime:'16:00',theme:'food',
    getHours:async id=>id==='cafeX'?hours(9,11):id==='cafeY'?hours(6,7):hours(),
    findRecommendation:async(item,center,excluded)=>{
      const id=pools[item.placeIntent.category].find(id=>!excluded.has(id));if(!id)return null;
      const candidate={...p(id),id,location:{lat:37.5,lng:127},types:[item.placeIntent.category],addressComponents:[{types:['country'],shortText:'KR'}]};
      return {...item,...recommendationFields(item,selectRecommendation([candidate],item.placeIntent,center,excluded))};
    }}));
  assert.deepEqual(result.items.filter(i=>i.gapFill).map(i=>[i.title,i.time]),[['cafeX','09:10'],['attr1','13:10']]);
});

test('a gap fill skips a second Google entry for the same landmark as an anchor', async()=>{
  const marble = {placeId:'marble-81',displayName:'The Marble Mountains',formattedAddress:'Da Nang',lat:16.0036,lng:108.2637};
  const items=[s('hotel','departure','09:00'),{...s('오행산','AnchorSchedule','10:00','11:00'),selectedPlace:marble},s('market','arrival','17:00')];
  const near = (id, displayName) => ({placeId:id,id,displayName,formattedAddress:'Da Nang',lat:16.0068,lng:108.2602,location:{lat:16.0068,lng:108.2602},
    types:['tourist_attraction'],addressComponents:[{types:['country'],shortText:'VN'}]});
  const result=await fillMeasuredGaps(items,[{fromIndex:0,durationMinutes:10},{fromIndex:1,durationMinutes:10}],options({theme:'photo',endTime:'17:00',
    findRecommendation:async(item, center, excluded, _date, _budget, stops)=>{
      const pick = selectRecommendation([near('marble-145','다낭 오행산'),near('view-1','Son Tra Viewpoint')].filter(c=>!excluded.has(c.placeId)),item.placeIntent,center,excluded,null,'VN',stops);
      return pick && {...item,...recommendationFields(item,pick)};
    }}));
  assert.equal(result.changed,true);
  assert.deepEqual(result.items.filter(i=>i.gapFill).map(i=>i.verifiedPlace.placeId).includes('marble-145'),false);
});

test('sunset is computed for the stop and local clock (Sapporo and Seoul in December, Seoul in June)', ()=>{
  const near=(value, expected)=>assert.ok(Math.abs(value-expected)<=5,`${value} vs ${expected}`);
  near(sunsetMinutes('2026-12-12',{lat:43.0687,lng:141.3508},'Asia/Tokyo'),15*60+59);
  near(sunsetMinutes('2030-12-12',{lat:37.5,lng:127},'Asia/Seoul'),17*60+14);
  near(sunsetMinutes('2030-06-21',{lat:37.5,lng:127},'Asia/Seoul'),19*60+57);
  assert.equal(sunsetMinutes('2030-12-12',{lat:37.5,lng:127},undefined),null);
  assert.equal(sunsetMinutes('2030-12-21',{lat:78.2,lng:15.6},'Arctic/Longyearbyen'),null);
});

test('an open-air gap after sunset searches a cafe instead (Sapporo Dec: quiet park at 17:07)', async()=>{
  const items=[s('station','departure','10:00'),s('park','AnchorSchedule','15:00','17:00'),s('end','arrival','20:00')];
  const routes=[{fromIndex:0,durationMinutes:10},{fromIndex:1,durationMinutes:10}];
  const winter={date:'2030-12-12',endTime:'20:00',timeZone:'Asia/Seoul',getHours:async()=>hours(9,22)};
  for (const theme of ['healing','activity']) {
    const intents=[];
    const result=await fillMeasuredGaps([{...items[1],type:'departure'},items[2]],[{fromIndex:0,durationMinutes:10}],
      options({...winter,theme,findRecommendation:async(item,...rest)=>{intents.push(item.placeIntent.category);return options().findRecommendation(item,...rest);}}));
    assert.deepEqual(intents,['cafe'],String(theme));
    assert.equal(result.items.find(i=>i.gapFill)?.placeIntent.category,'cafe',String(theme));
  }
  // Sights and viewpoints keep their search after dark (night views).
  for (const [theme, category] of [[undefined,'tourist_attraction'],['photo','tourist_attraction']]) {
    const intents=[];
    await fillMeasuredGaps([{...items[1],type:'departure'},items[2]],[{fromIndex:0,durationMinutes:10}],
      options({...winter,theme,findRecommendation:async item=>{intents.push(item.placeIntent.category);return null;}}));
    assert.deepEqual(intents,[category],String(theme));
  }
  // The same morning gap still gets the park, and without a time zone nothing changes.
  const morning=[];
  await fillMeasuredGaps(items,routes,options({...winter,theme:'healing',findRecommendation:async item=>{morning.push(item.placeIntent.category);return null;}}));
  assert.equal(morning[0],'park');
  const unknownZone=[];
  await fillMeasuredGaps([{...items[1],type:'departure'},items[2]],[{fromIndex:0,durationMinutes:10}],
    options({...winter,timeZone:undefined,theme:'healing',findRecommendation:async item=>{unknownZone.push(item.placeIntent.category);return null;}}));
  assert.deepEqual(unknownZone,['park']);
});

test('after sunset a day already at two cafes keeps the gap free', async()=>{
  const cafe=(time,endTime)=>({...s(`cafe-${time}`,'dining',time,endTime),placeIntent:{category:'cafe'}});
  const items=[s('station','departure','10:00'),cafe('11:00','12:00'),cafe('13:00','17:00'),s('end','arrival','20:00')];
  let searched=0;
  const result=await fillMeasuredGaps(items,[{fromIndex:2,durationMinutes:10}],
    options({date:'2030-12-12',endTime:'20:00',timeZone:'Asia/Seoul',theme:'healing',findRecommendation:async()=>{searched++;return null;}}));
  assert.equal(searched,0);
  assert.deepEqual(result.skipped,{dark:1});
});

test('a park whose measured visit would end after sunset is retried as a cafe', async()=>{
  const items=[s('booking','departure','15:50'),s('end','arrival','20:00')];
  const intents=[];
  const result=await fillMeasuredGaps(items,[{fromIndex:0,durationMinutes:10}],options({date:'2030-12-12',endTime:'20:00',
    timeZone:'Asia/Seoul',theme:'healing',getHours:async()=>hours(0,23),travelMinutes:async()=>40,
    findRecommendation:async(item,...rest)=>{intents.push(item.placeIntent.category);return options().findRecommendation(item,...rest);}}));
  // The chained visit after the cafe is a general attraction, which may be a night view.
  assert.deepEqual(intents,['park','cafe','tourist_attraction']);
  assert.deepEqual(result.items.find(i=>i.gapFill).placeIntent.category,'cafe');
  assert.equal(result.items.find(i=>i.gapFill).time,'16:30');
});

test('an evening cafe that misses its hours is not retried again (one fallback, no repeat searches)', async()=>{
  const searched=[];
  const result=await fillMeasuredGaps([s('park','departure','15:00','17:00'),s('end','arrival','21:00')],[{fromIndex:0,durationMinutes:10}],
    options({date:'2030-12-12',endTime:'21:00',timeZone:'Asia/Seoul',theme:'healing',getHours:async()=>hours(9,17),
      findRecommendation:async(item,center,excluded,...rest)=>{searched.push(item.placeIntent.category);return options().findRecommendation(item,center,excluded,...rest);}}));
  assert.deepEqual(searched,['cafe']);
  assert.deepEqual(result.skipped,{hours:1});
});

test('a park pushed past sunset with no cafe left keeps the gap free without a dead retry', async()=>{
  const cafe=(time,endTime)=>({...s(`cafe-${time}`,'dining',time,endTime),placeIntent:{category:'cafe'}});
  const items=[cafe('11:00','12:00'),cafe('13:00','15:50'),s('end','arrival','20:00')];
  const searched=[];
  const result=await fillMeasuredGaps(items,[{fromIndex:1,durationMinutes:10}],
    options({date:'2030-12-12',endTime:'20:00',timeZone:'Asia/Seoul',theme:'healing',getHours:async()=>hours(0,23),travelMinutes:async()=>40,
      findRecommendation:async(item,...rest)=>{searched.push(item.placeIntent.category);return options().findRecommendation(item,...rest);}}));
  assert.deepEqual(searched,['park']);
  assert.deepEqual(result.skipped,{dark:1});
});
