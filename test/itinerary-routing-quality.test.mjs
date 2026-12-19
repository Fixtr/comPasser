import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { RoutingService, routeCache } from '../src/domains/map/services/routing-service.js';
import { buildTransitDepartureTime } from '../src/domains/map/services/transit-time.mjs';
import { routeDepartureClock } from '../src/domains/itinerary/services/itinerary-schedule-adjust.mjs';
import { verifyGeneratedItinerary } from '../src/domains/planner/services/generated-day-quality.js';
import { readFileSync } from 'node:fs';
import { travelRegion } from '../functions/travel-region.mjs';
import { normalizeSelectedPlace } from '../src/domains/planner/services/selected-place.mjs';
import { selectRecommendation } from '../src/domains/map/services/recommendation-place.mjs';
import { fitMeasuredSchedule, hasFixedArrivalConflict } from '../src/domains/itinerary/services/itinerary-end-fit.mjs';
import { improveMeasuredRouteOrder, suggestRouteOrder } from '../src/domains/itinerary/services/itinerary-route-order.mjs';

const place = n => ({placeId:`q${n}`,displayName:`P${n}`,formattedAddress:'서울',lat:37.5,lng:127+n*.02});
const stop = (n,type,time,endTime='') => ({title:`P${n}`,type,time,endTime,selectedPlace:place(n)});
const measured = values => values.map((durationMinutes,fromIndex)=>({fromIndex,toIndex:fromIndex+1,durationMinutes}));

test('optional gap search honors pace and companions; non-relaxed single days, airport ends included, are also checked', async () => {
  for (const [pace, dayCount, endLocation, expectedSearches, companion] of [
    ['relaxed', 2, 'Hotel', 0],
    [undefined, 2, 'Hotel', 2],
    ['balanced', 1, 'Hotel', 1],
    [undefined, 1, 'Hotel', 1],
    ['relaxed', 1, 'Hotel', 0],
    ['balanced', 1, 'Hotel', 0, 'family_kids'],
    ['packed', 1, 'Hotel', 1],
    ['packed', 1, 'Incheon Airport', 1],
    ['packed', 1, 'Incheon Airport', 0, 'parents'],
    ['packed', 1, 'Hotel', 0, 'parents'],
    ['packed', 1, 'Hotel', 0, 'family_kids'],
  ]) {
    const days = Array.from({ length: dayCount }, (_, index) => ({
      day: index + 1, date: `2030-10-0${index + 1}`,
      scheduleItems: [stop(0, 'departure', '09:00'), stop(1, 'arrival', '18:00')],
    }));
    let searches = 0;
    await verifyGeneratedItinerary({ request: { startTime: '09:00', endTime: '18:00', endLocation, pace, companion,
      date: days.map(day => day.date) }, days }, {
      geocoding: { geocodeSchedule: async () => [] },
      createChecks: () => ({
        travelMinutes: async () => 10,
        getHours: async () => null,
        // Restaurant searches are the missing-lunch step (generated-lunch.test.mjs); only gap searches count here.
        findRecommendation: async item => { if (item.placeIntent.category !== 'restaurant') searches++; return null; },
      }),
    });
    assert.equal(searches, expectedSearches, `${pace} for ${dayCount} days ending at ${endLocation}`);
  }
});

const twoStopDays = count => Array.from({ length: count }, (_, index) => ({ day: index + 1, date: `2030-10-0${index + 1}`,
  scheduleItems: [stop(0, 'departure', '09:00'), stop(1, 'arrival', '18:00')] }));
const tripOf = (days, extra = {}) => ({ request: { startTime: '09:00', endTime: '18:00', endLocation: 'Hotel',
  date: days.map(day => day.date), ...extra }, days });
const quiet = async run => { const warn = console.warn; console.warn = () => {}; try { return await run(); } finally { console.warn = warn; } };

test('one failing day or stage leaves the other days verified, in place-then-route stage order', async () => {
  const days = twoStopDays(2), stages = [], geocoded = [], searched = [];
  const result = await quiet(() => verifyGeneratedItinerary(tripOf(days, { theme: 'food' }), {
    onStage: stage => stages.push(stage),
    geocoding: { geocodeSchedule: async (_items, date) => { geocoded.push(date); if (date === days[0].date) throw new Error('maps'); return []; } },
    createChecks: () => ({
      travelMinutes: async (_from, _to, date) => { if (date === days[0].date) throw new Error('maps'); return 10; },
      getHours: async () => null,
      findRecommendation: async (item, _center, _excluded, date) => { if (item.placeIntent.category !== 'restaurant') searched.push([date, item.placeIntent]); return null; },
    }),
  }));
  assert.deepEqual(stages, ['places', 'routes']);
  assert.deepEqual(geocoded, days.map(day => day.date));
  assert.deepEqual(searched.map(([date]) => date), [days[1].date]);
  // The trip theme reaches gap filling: a food trip fills a gap with a cafe, never a second full meal.
  assert.equal(searched[0][1].category, 'cafe');
  assert.deepEqual(result.days.map(day => day.scheduleItems.map(item => item.title)), [['P0', 'P1'], ['P0', 'P1']]);
});

test('days are fitted concurrently but gap searches stay one at a time', async () => {
  const days = twoStopDays(3), live = { travel: 0, search: 0 }, peak = { travel: 0, search: 0 };
  const track = async (kind, value) => {
    peak[kind] = Math.max(peak[kind], ++live[kind]);
    await new Promise(resolve => setTimeout(resolve, 10));
    live[kind]--;
    return value;
  };
  await verifyGeneratedItinerary(tripOf(days), {
    geocoding: { geocodeSchedule: async () => [] },
    createChecks: () => ({ travelMinutes: () => track('travel', 10), getHours: async () => null,
      findRecommendation: () => track('search', null) }),
  });
  assert.equal(peak.travel, 3);
  assert.equal(peak.search, 1);
});

test('a gap visit whose confirming route lookup fails is not kept', async () => {
  const days = twoStopDays(2);
  const open = { utcOffsetMinutes: 540, regularOpeningHours: { periods: Array.from({ length: 7 }, (_, day) =>
    ({ open: { day, hour: 9, minute: 0 }, close: { day, hour: 18, minute: 0 } })) } };
  let created = 0;
  const result = await quiet(() => verifyGeneratedItinerary(tripOf(days), {
    geocoding: { geocodeSchedule: async () => [] },
    createChecks: () => {
      const gapStage = ++created > days.length;
      let calls = 0;
      return {
        // fillMeasuredGaps measures the two new legs; the third call is the confirmation.
        travelMinutes: async () => { if (gapStage && ++calls > 2) throw new Error('maps'); return 10; },
        getHours: async () => open,
        findRecommendation: async item => item.placeIntent.category === 'restaurant' ? null : ({ ...stop(5, 'attraction', '09:00', '10:00'), placeStatus: 'verified' }),
      };
    },
  }));
  assert.equal(created, 4);
  assert.deepEqual(result.days.map(day => day.scheduleItems.map(item => item.title)), [['P0', 'P1'], ['P0', 'P1']]);
});

test('a failing chained gap visit is dropped alone; after a failing first visit the chained visit is re-measured from the earlier stop', async () => {
  const open = { utcOffsetMinutes: 540, regularOpeningHours: { periods: Array.from({ length: 7 }, (_, day) =>
    ({ open: { day, hour: 9, minute: 0 }, close: { day, hour: 18, minute: 0 } })) } };
  for (const [slowFrom, titles, log] of [['q6', ['P0', 'P5', 'P1'], { added: 1, rolledBack: 1 }],
    ['q0', ['P0', 'P1'], { added: 0, rolledBack: 2 }]]) {
    const days = twoStopDays(2), logs = [], info = console.info;
    console.info = (_tag, dayIndex, detail) => { if (dayIndex === 0) logs.push(detail); };
    let created = 0;
    const result = await verifyGeneratedItinerary(tripOf(days), {
      geocoding: { geocodeSchedule: async () => [] },
      loadHours: async items => items.map(item => ['departure', 'arrival'].includes(item.type) ? null : open),
      createChecks: () => {
        const gapDay = ++created === days.length + 1;
        let searches = 0, calls = 0;
        return {
          // The fill measures four legs for its two visits; the confirming re-measure then finds one leg much slower.
          travelMinutes: async from => ++calls > 4 && gapDay && from.placeId === slowFrom ? 600 : 10,
          getHours: async () => open,
          findRecommendation: async item => item.placeIntent.category !== 'restaurant' && searches < 2 ? { ...stop(5 + searches++, 'attraction', '09:00', '10:00'), placeStatus: 'verified' } : null,
        };
      },
    }).finally(() => { console.info = info; });
    assert.deepEqual(result.days[0].scheduleItems.map(item => item.title), titles, slowFrom);
    assert.deepEqual({ added: logs[0].added, rolledBack: logs[0].rolledBack }, log);
  }
});

test('after the checks deadline, a chained visit whose first visit is rolled back stays unless its new leg actually failed', async () => {
  const open = { utcOffsetMinutes: 540, regularOpeningHours: { periods: Array.from({ length: 7 }, (_, day) =>
    ({ open: { day, hour: 9, minute: 0 }, close: { day, hour: 18, minute: 0 } })) } };
  // undefined: the deadline passed before P0 -> P6 was measured; null: it was measured and has no route.
  for (const [lateLeg, titles, log] of [[undefined, ['P0', 'P6', 'P1'], { added: 1, rolledBack: 1 }],
    [null, ['P0', 'P1'], { added: 0, rolledBack: 2 }]]) {
    const days = twoStopDays(2), logs = [], info = console.info;
    console.info = (_tag, dayIndex, detail) => { if (dayIndex === 0) logs.push(detail); };
    let searches = 0;
    const result = await verifyGeneratedItinerary(tripOf(days), {
      geocoding: { geocodeSchedule: async () => [] },
      // The first visit P5 loses its hours on the confirming check, so only it is rolled back.
      loadHours: async items => items.map(item => ['departure', 'arrival'].includes(item.type) ||
        item.selectedPlace?.placeId === 'q5' ? null : open),
      createChecks: () => ({
        // The fill never measures P0 -> P6; it is first needed after P5 is rolled back.
        travelMinutes: async (from, to) => from.placeId === 'q0' && to.placeId === 'q6' ? lateLeg : 10,
        getHours: async () => open,
        findRecommendation: async item => item.placeIntent.category !== 'restaurant' && searches < 2 ? { ...stop(5 + searches++, 'attraction', '09:00', '10:00'), placeStatus: 'verified' } : null,
      }),
    }).finally(() => { console.info = info; });
    assert.deepEqual(result.days[0].scheduleItems.map(item => item.title), titles, String(lateLeg));
    assert.deepEqual({ added: logs[0].added, rolledBack: logs[0].rolledBack }, log);
  }
});

test('route checks return undefined for a leg the deadline cut off and null for a failed one', async () => {
  // The real checks with the Maps loader stubbed out (import.meta.env is Vite-only).
  const source = readFileSync(new URL('../src/domains/planner/services/flexible-visit-checks.js', import.meta.url), 'utf8')
    .replace(/^import[\s\S]*?;\n/gm, '').replace('export function', 'function');
  const Routing = class { getTransitRoute(_from, to) { return to.lng === 129 ? Promise.reject(new Error('no route')) : new Promise(() => {}); } };
  const createChecks = new Function('deps', `const { travelRegion, getMapsLoader, RoutingService, GeocodingService, buildTransitDepartureTime,
    normalizeSelectedPlace, formatLocationForPrompt, getLang } = deps; ${source}; return createFlexibleVisitChecks;`)({ travelRegion,
    getMapsLoader: () => ({}), RoutingService: Routing, GeocodingService: class {}, buildTransitDepartureTime,
    normalizeSelectedPlace, formatLocationForPrompt: () => null, getLang: () => "ko" });
  mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  try {
    const checks = createChecks(1), leg = lng => checks.travelMinutes({ lat: 37.5, lng: 127 }, { lat: 37.5, lng }, '2026-05-01', '10:00');
    assert.equal(await leg(129), null);
    mock.timers.tick(11950);
    const started = leg(128); // started 50 ms before the 12 s deadline, still pending when it passes
    mock.timers.tick(50);
    assert.equal(await started, undefined);
    assert.equal(await leg(130), undefined); // first requested after the deadline
    assert.equal(await leg(129), null); // a failure measured before the deadline stays a failure
  } finally { mock.timers.reset(); }
});

test('compacting visits keeps the arrival at the requested end time; the leftover shows as free time', () => {
  const visit = (n,time,endTime) => ({...stop(n,'attraction',time,endTime),placeIntent:{purpose:'museum',category:'museum',nearLocation:'P0'},placeStatus:'verified'});
  // Jeju airport day: the AI left padding; measured legs are short.
  const plan = [stop(0,'departure','10:00'),visit(1,'10:40','12:00'),visit(2,'12:30','13:30'),visit(3,'14:30','16:00'),stop(0,'arrival','19:00')];
  const fitted = fitMeasuredSchedule(plan,measured([20,10,15,20]),'19:00','10:00',{compact:true});
  assert.equal(fitted.adjusted,true);
  assert.equal(fitted.items[1].time,'10:20');
  assert.equal(fitted.items.at(-1).time,'19:00');
  // Fitting the fitted day again changes nothing, so the result screen does not refit in a loop.
  assert.equal(fitMeasuredSchedule(fitted.items,measured([20,10,15,20]),'19:00','10:00',{compact:true}).adjusted,false);
});

test('reported Day 3: 07:11 + 48 minutes moves an untimed required visit to 07:59; bookings never move', () => {
  const plan = [stop(0,'departure','07:11'), {...stop(1,'AnchorSchedule','07:56','08:41'),flexible:true},
    stop(2,'AnchorSchedule','10:00','11:00'),stop(0,'arrival','17:11')];
  const fitted = fitMeasuredSchedule(plan,measured([48,24,30]),'17:11','07:11',{compact:true});
  assert.equal(fitted.items[1].time,'07:59');
  assert.equal(fitted.items[1].endTime,'08:44');
  assert.deepEqual(fitted.items[2],plan[2]);
  assert.equal(hasFixedArrivalConflict(fitted.items,measured([48,24,30])),false);
  assert.equal(fitted.items[1].flexible,true);
  assert.deepEqual(fitMeasuredSchedule(fitted.items,measured([48,24,30]),'17:11','07:11',{compact:true}).items,fitted.items);
});

test('reported Day 2: measured gaps compact lunch to noon, preserving openings and user earliest starts', () => {
  const plan = [stop(0,'departure','09:00'),stop(1,'attraction','09:30','10:32'),
    {...stop(2,'dining','13:00','14:00'),placeIntent:{category:'restaurant'}},
    {...stop(3,'attraction','15:00','16:00'),visitNotBefore:'15:00'},stop(4,'arrival','17:11')];
  const hours = {utcOffsetMinutes:540,regularOpeningHours:{periods:[{open:{day:3,hour:10,minute:0},close:{day:3,hour:17,minute:0}}]}};
  const fitted = fitMeasuredSchedule(plan,measured([10,10,20,20]),'17:11','09:00',
    {compact:true,date:'2030-10-02',hoursByIndex:[null,hours]});
  assert.equal(fitted.items[1].time,'10:00');
  assert.equal(fitted.items[2].time,'12:00');
  assert.equal(fitted.items[2].endTime,'13:00');
  assert.equal(fitted.items[3].time,'15:00');
  // An unknown first leg keeps the first visit where it is; only the measured run after it compacts.
  const partial = fitMeasuredSchedule(plan,measured([null,10,20,20]),'17:11','09:00',{compact:true});
  assert.deepEqual(partial.items[1],plan[1]);
  assert.equal(partial.items[2].time,'12:00');
});

const zigzag = () => [stop(0,'departure','09:00'),stop(3,'attraction','09:10','09:40'),
  stop(1,'attraction','09:50','10:20'),stop(2,'leisure','10:30','11:00'),stop(4,'arrival','15:00')];
test('automatic reordering is accepted only when actual journeys improve; incomplete/slower candidates keep the original', async () => {
  const plan = zigzag(), snapshot=structuredClone(plan), routes=measured([30,30,30,30]);
  const options = {startTime:'09:00',endTime:'15:00',date:'2030-10-02',travelMinutes:async()=>10};
  const better = await improveMeasuredRouteOrder(plan,[],routes,options);
  assert.equal(better.changed,true);
  assert.deepEqual(better.items.map(i=>i.title),['P0','P1','P2','P3','P4']);
  assert.equal(better.savedMinutes,80);
  assert.deepEqual(plan,snapshot);
  for (const duration of [null,40]) assert.equal((await improveMeasuredRouteOrder(plan,[],routes,
    {...options,travelMinutes:async()=>duration})).changed,false);
  assert.equal((await improveMeasuredRouteOrder(plan,[],routes.slice(1),options)).changed,false);
  const invalid = [...routes.slice(1),{fromIndex:8,toIndex:9,durationMinutes:30}];
  assert.equal((await improveMeasuredRouteOrder(plan,[],invalid,options)).changed,false);
});

test('automatic ordering keeps meals at their positions, bookings and user-added stops at their boundaries', () => {
  const plan = zigzag();plan[2].type='dining';
  assert.equal(suggestRouteOrder(plan,[],{automatic:true}).items[2].title,plan[2].title);
  plan[2].type='AnchorSchedule';
  assert.equal(suggestRouteOrder(plan,[],{automatic:true}).changed,false);
  plan[2].type='attraction';plan[2].addedByUser=true;
  assert.equal(suggestRouteOrder(plan,[],{automatic:true}).changed,false);
});

test('untimed required visits can improve order while retaining their full stays', async () => {
  const plan=zigzag();
  for (const item of plan.slice(1,4)) { item.type='AnchorSchedule';item.flexible=true; }
  const better=await improveMeasuredRouteOrder(plan,[],measured([30,30,30,30]),{
    startTime:'09:00',endTime:'15:00',date:'2030-10-02',travelMinutes:async()=>10
  });
  assert.equal(better.changed,true);
  assert.deepEqual(better.items.map(item=>item.title),['P0','P1','P2','P3','P4']);
  const minutes=value=>Number(value.slice(0,2))*60+Number(value.slice(3));
  assert.ok(better.items.slice(1,4).every(item=>item.flexible &&
    minutes(item.endTime)-minutes(item.time)===30));
});

test('reordered legacy stops retain their resolved coordinates and their own opening-hours evidence', async () => {
  const plan = zigzag();
  const resolved = plan.map((item, index) => ({index, name:item.title, address:'서울', coordinates:item.selectedPlace}));
  for (const item of plan) delete item.selectedPlace;
  const calls = [];
  const options = {startTime:'09:00',endTime:'15:00',date:'2030-10-02',travelMinutes:async (from, to) => {
    calls.push([from.placeId, to.placeId]);
    return 10;
  }};
  assert.equal((await improveMeasuredRouteOrder(plan,resolved,measured([30,30,30,30]),options)).changed,true);
  assert.deepEqual(calls,[['q0','q1'],['q1','q2'],['q2','q3'],['q3','q4']]);
  options.hoursByIndex = [null,null,{utcOffsetMinutes:540,businessStatus:'CLOSED_PERMANENTLY'}];
  assert.equal((await improveMeasuredRouteOrder(plan,resolved,measured([30,30,30,30]),options)).changed,false);
});

test('automatic airport-internal attractions require verified access and are excluded from generic candidates', () => {
  const airport = {...place(0),displayName:'인천국제공항 제2여객터미널 한국전통문화센터 동관',
    types:['tourist_attraction'],addressComponents:[{types:['country'],shortText:'KR'}]};
  const rejected={};
  assert.equal(selectRecommendation([airport],{category:'tourist_attraction',purpose:'문화체험'},place(0),new Set(),rejected),null);
  assert.equal(rejected['restricted-access'],1);
});

test('short legs choose a real walking route when faster; unavailable walking keeps transit; long failures with no driving route never become estimates', async () => {
  const prior=globalThis.google;
  globalThis.google={maps:{TravelMode:{TRANSIT:'TRANSIT'}}};
  try {
    for (const [walk,bus,expected] of [[600,840,600],[null,840,840],[1200,600,600],[600,null,600]]) {
      routeCache.clear();
      const calls=[];
      const routing=new RoutingService({importLibrary:async()=>({DirectionsService:class {
        async route(request) {
          calls.push(request);const seconds=request.travelMode==='WALKING'?walk:bus;
          if(seconds===null) throw Error('ZERO_RESULTS');
          return {routes:[{legs:[{duration:{value:seconds}}]}]};
        }
      }})});
      const result=await routing.getTransitRoute({lat:37.5,lng:127},{lat:37.5,lng:127.005},new Date());
      assert.equal(result.routes[0].legs[0].duration.value,expected);
      assert.equal(calls.length,2);
      assert.equal(calls[1].transitOptions,undefined);
      calls.length=0;
      if(bus===null) await assert.rejects(routing.getTransitRoute(place(0),place(4)));
      else await routing.getTransitRoute(place(0),place(4));
      assert.equal(calls.length,bus===null?2:1); // a failed long leg also asks for driving
    }
  } finally {globalThis.google=prior;}
});

const directions = (calls, seconds) => ({importLibrary:async()=>({DirectionsService:class {
  async route(request) {
    calls.push(request);const value=seconds(request);
    if(value===null) throw Object.assign(Error('ZERO_RESULTS'),{code:'ZERO_RESULTS'});
    return {routes:[{legs:[{duration:{value}}]}]};
  }
}})});

test('generation checks and the result map share one route request for the same final leg', async () => {
  const prior=globalThis.google;
  globalThis.google={maps:{TravelMode:{TRANSIT:'TRANSIT'}}};
  routeCache.clear();
  try {
    const calls=[];
    const item={time:'10:00',endTime:'11:30'};
    // Generation (flexible-visit-checks) uses endTime || time; the map uses routeDepartureClock(item).
    const generation=buildTransitDepartureTime('2030-10-02',item.endTime||item.time,new Date('2030-01-01T00:00:00Z'));
    const mapDeparture=buildTransitDepartureTime('2030-10-02',routeDepartureClock(item),new Date('2030-01-01T00:00:00Z'));
    const first=await new RoutingService(directions(calls,()=>1800)).getTransitRoute(place(0),place(1),generation);
    const latLng={lat:()=>place(0).lat,lng:()=>place(0).lng}, to={lat:()=>place(1).lat,lng:()=>place(1).lng};
    assert.equal(await new RoutingService(directions(calls,()=>1800)).getTransitRoute(latLng,to,mapDeparture),first);
    assert.equal(calls.length,1);
    await new RoutingService(directions(calls,()=>1800)).getTransitRoute(place(0),place(1),new Date(generation.getTime()+60000));
    assert.equal(calls.length,2);
  } finally {globalThis.google=prior;routeCache.clear();}
});

test('failed route lookups are not shared, so the next caller asks again', async () => {
  const prior=globalThis.google;
  globalThis.google={maps:{TravelMode:{TRANSIT:'TRANSIT'}}};
  routeCache.clear();
  try {
    const calls=[];let fail=true;
    const routing=new RoutingService(directions(calls,()=>fail?null:900));
    await assert.rejects(routing.getTransitRoute(place(0),place(4)));
    fail=false;
    assert.equal((await routing.getTransitRoute(place(0),place(4))).routes[0].legs[0].duration.value,900);
    assert.equal(calls.length,3); // transit + driving fallback, then transit
  } finally {globalThis.google=prior;routeCache.clear();}
});

test('a short leg Google cannot route gets a flagged straight-line walking estimate up to 1.5 km only', async () => {
  const prior=globalThis.google;
  globalThis.google={maps:{TravelMode:{TRANSIT:'TRANSIT'}}};
  routeCache.clear();
  try {
    const calls=[];
    const routing=new RoutingService(directions(calls,()=>null));
    const near={lat:37.5,lng:127.01}; // about 884 m east of {37.5,127}
    const estimate=await routing.getTransitRoute({lat:37.5,lng:127},near,new Date());
    assert.equal(estimate.estimated,true);
    const seconds=estimate.routes[0].legs[0].duration.value;
    assert.ok(seconds>=1000&&seconds<=1100,`${seconds}`); // 884 m x 1.3 at 4 km/h ~ 17-18 min
    assert.equal(calls.length,2);
    await routing.getTransitRoute({lat:37.5,lng:127},near,new Date());
    assert.equal(calls.length,4,'estimates are not cached as measured routes');
    await assert.rejects(routing.getTransitRoute({lat:37.5,lng:127},{lat:37.5,lng:127.02},new Date()));
    await assert.rejects(routing.getTransitRoute('서울역','남대문시장',new Date()));
  } finally {globalThis.google=prior;routeCache.clear();}
});

test('a longer leg Google cannot route by transit gets a flagged transit estimate from its driving time', async () => {
  const prior=globalThis.google;
  globalThis.google={maps:{TravelMode:{TRANSIT:'TRANSIT'}}};
  routeCache.clear();
  try {
    const calls=[];let drive=1620; // Haneda → Shinjuku by car, 27 min
    const routing=new RoutingService(directions(calls,request=>request.travelMode==='DRIVING'?drive:null));
    const estimate=await routing.getTransitRoute(place(0),place(4),new Date());
    assert.equal(estimate.estimated,true);
    assert.equal(estimate.mode,'TRANSIT');
    assert.equal(estimate.routes[0].legs[0].duration.value,Math.ceil(1620*1.3)+600); // ~46 min
    assert.deepEqual(calls.map(request=>request.travelMode),['TRANSIT','DRIVING']);
    assert.equal(calls[1].transitOptions,undefined);
    await routing.getTransitRoute(place(0),place(4),new Date());
    assert.equal(calls.length,4,'estimates are not cached as measured routes');
    // Beyond a 90-minute drive the leg is intercity rail, so no estimate.
    // That is unmeasured, not Google's ZERO_RESULTS, so it must not read as "no route exists".
    drive=5401;
    await assert.rejects(routing.getTransitRoute(place(0),place(4),new Date()),error=>error.code===undefined);
    // No drive either (e.g. Korea, where Google has no driving): the transit ZERO_RESULTS stands.
    drive=null;
    await assert.rejects(routing.getTransitRoute(place(0),place(4),new Date()),{code:'ZERO_RESULTS'});
    // A short leg keeps the straight-line walking estimate and never asks for driving.
    calls.length=0;
    const walk=await routing.getTransitRoute({lat:37.5,lng:127},{lat:37.5,lng:127.01},new Date());
    assert.equal(walk.mode,undefined);
    assert.ok(!calls.some(request=>request.travelMode==='DRIVING'));
  } finally {globalThis.google=prior;routeCache.clear();}
});

test('in Japan a transit answer that is only a long walk becomes the driving-based transit estimate; elsewhere it stands', async () => {
  const prior=globalThis.google;
  globalThis.google={maps:{TravelMode:{TRANSIT:'TRANSIT'}}};
  routeCache.clear();
  try {
    // Dotonbori → Osaka Castle, 2026-12-10: Google answered TRANSIT with one 58-minute WALKING step.
    const steps=mode=>[{travel_mode:mode}];
    const route=(value,mode)=>({routes:[{legs:[{duration:{value},steps:steps(mode)}]}]});
    const calls=[];let transit=route(3480,'WALKING');
    const routing=new RoutingService({importLibrary:async()=>({DirectionsService:class {
      async route(request) { calls.push(request.travelMode); return request.travelMode==='DRIVING'?route(900,'DRIVING'):transit; }
    }})});
    const estimate=await routing.getTransitRoute(place(0),place(4),new Date(),{countryCode:'JP'});
    assert.equal(estimate.estimated,true);
    assert.equal(estimate.mode,'TRANSIT');
    assert.equal(estimate.routes[0].legs[0].duration.value,Math.ceil(900*1.3)+600);
    assert.deepEqual(calls,['TRANSIT','DRIVING']);
    // A failed drive (quota, network) keeps Google's measured walk rather than reporting a missing route.
    routeCache.clear();
    const failing=new RoutingService({importLibrary:async()=>({DirectionsService:class {
      async route(request) { if(request.travelMode==='DRIVING') throw Error('OVER_QUERY_LIMIT'); return transit; }
    }})});
    assert.equal(await failing.getTransitRoute(place(0),place(4),new Date(),{countryCode:'JP'}),transit);
    // Elsewhere Google has rail data, so a walk it chose stands; a real Japanese transit step or a short walk stands too.
    for (const [countryCode,answer] of [['VN',route(3480,'WALKING')],['JP',route(3480,'TRANSIT')],['JP',route(1200,'WALKING')]]) {
      routeCache.clear();transit=answer;
      assert.equal(await routing.getTransitRoute(place(0),place(4),new Date(),{countryCode}),answer,countryCode);
    }
  } finally {globalThis.google=prior;routeCache.clear();}
});

test('a transit answer many times longer than the straight line becomes the driving-based estimate, except in Korea', async () => {
  const prior=globalThis.google;
  globalThis.google={maps:{TravelMode:{TRANSIT:'TRANSIT'}}};
  routeCache.clear();
  try {
    // Da Nang restaurant → airport, 2026-12-20 19:00: about 6 km apart, Google answered two tour shuttles, 53.3 km in 3 h 5 min.
    const route=(value,meters)=>({routes:[{legs:[{duration:{value},distance:{value:meters},steps:[{travel_mode:'TRANSIT'}]}]}]});
    const calls=[];let transit=route(11100,53300),drive=route(900,8000);
    const routing=new RoutingService({importLibrary:async()=>({DirectionsService:class {
      async route(request) { calls.push(request.travelMode); return request.travelMode==='DRIVING'?drive:transit; }
    }})});
    const when=new Date('2026-12-20T12:00:00Z');
    const estimate=await routing.getTransitRoute(place(0),place(4),when,{countryCode:'VN'});
    assert.equal(estimate.estimated,true);
    assert.equal(estimate.mode,'TRANSIT');
    assert.equal(estimate.routes[0].legs[0].duration.value,Math.ceil(900*1.3)+600);
    assert.deepEqual(calls,['TRANSIT','DRIVING']);
    // Unlike a failure, the detour is shared for five minutes: asking again spends no request.
    assert.equal(await routing.getTransitRoute(place(0),place(4),when,{countryCode:'VN'}),estimate);
    assert.equal(calls.length,2);
    // A failed or capped drive keeps Google's answer; a winding but plausible bus (about 1.7x the 7 km line) stands without a drive.
    routeCache.clear();drive=null;
    assert.equal(await routing.getTransitRoute(place(0),place(4),new Date(),{countryCode:'VN'}),transit);
    routeCache.clear();drive=route(6000,90000); // past the 90-minute drive cap
    assert.equal(await routing.getTransitRoute(place(0),place(4),new Date(),{countryCode:'VN'}),transit);
    calls.length=0;
    for (const [countryCode,answer] of [['VN',route(2400,12000)],['KR',route(11100,53300)]]) {
      routeCache.clear();transit=answer;
      assert.equal(await routing.getTransitRoute(place(0),place(4),new Date(),{countryCode}),answer,countryCode);
    }
    assert.ok(!calls.includes('DRIVING'));
  } finally {globalThis.google=prior;routeCache.clear();}
});

test('a measured walk beats the estimate at any duration when transit fails, up to 1.5 km', async () => {
  const prior=globalThis.google;
  globalThis.google={maps:{TravelMode:{TRANSIT:'TRANSIT'}}};
  routeCache.clear();
  try {
    const calls=[];
    const routing=new RoutingService(directions(calls,request=>request.travelMode==='WALKING'?1500:null));
    const detour=await routing.getTransitRoute({lat:37.5,lng:127},{lat:37.5,lng:127.01},new Date());
    assert.equal(detour.estimated,undefined);
    assert.equal(detour.routes[0].legs[0].duration.value,1500);
    // About 1.33 km: past the old 1 km walking limit but still estimable, so walking is asked first.
    const farther=await routing.getTransitRoute({lat:37.5,lng:127},{lat:37.5,lng:127.015},new Date());
    assert.equal(farther.routes[0].legs[0].duration.value,1500);
    assert.equal(calls.filter(request=>request.travelMode==='WALKING').length,2);
  } finally {globalThis.google=prior;routeCache.clear();}
});

test('in Korea only transit is asked: walking and driving never answer there and would spend the daily quota', async () => {
  const prior=globalThis.google;
  globalThis.google={maps:{TravelMode:{TRANSIT:'TRANSIT'}}};
  routeCache.clear();
  try {
    const calls=[];
    const routing=new RoutingService(directions(calls,request=>request.travelMode==='TRANSIT'?null:600));
    const short=await routing.getTransitRoute({lat:37.5,lng:127},{lat:37.5,lng:127.01},new Date(),{countryCode:'KR'});
    assert.equal(short.estimated,true); // straight-line walk, no WALKING request
    await assert.rejects(routing.getTransitRoute(place(0),place(4),new Date(),{countryCode:'KR'}),{code:'ZERO_RESULTS'});
    assert.deepEqual(calls.map(request=>request.travelMode),['TRANSIT','TRANSIT']);
    // Elsewhere (e.g. Japan) walking and the driving estimate are still asked.
    calls.length=0;
    await routing.getTransitRoute(place(0),place(4),new Date(),{countryCode:'JP'});
    assert.deepEqual(calls.map(request=>request.travelMode),['TRANSIT','DRIVING']);
  } finally {globalThis.google=prior;routeCache.clear();}
});
