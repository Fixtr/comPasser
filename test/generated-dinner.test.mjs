import test from 'node:test';
import assert from 'node:assert/strict';
import { verifyGeneratedItinerary } from '../src/domains/planner/services/generated-day-quality.js';
import { recommendationFields, selectRecommendation } from '../src/domains/map/services/recommendation-place.mjs';

// Da Nang 12-20 live run (09:00-21:00, family_kids single day): the model planned lunch but no dinner, the last
// visit ended 17:36 and the single-day family rule skipped gap filling, leaving the evening empty.
const place = n => ({ placeId: `q${n}`, displayName: `P${n}`, formattedAddress: 'Da Nang', lat: 16.06, lng: 108.22 + n * .002 });
const stop = (n, type, time, endTime = '', extra = {}) => ({ title: `P${n}`, type, time, endTime, selectedPlace: place(n), ...extra });
const visit = (n, time, endTime, category = 'park') => stop(n, 'attraction', time, endTime,
  { placeIntent: { purpose: `p${n}`, category, nearLocation: 'P0' }, placeStatus: 'verified', verifiedPlace: place(n) });
const meal = (n, time, endTime) => stop(n, 'dining', time, endTime,
  { placeIntent: { purpose: '베트남 식당', category: 'restaurant', nearLocation: 'P0' }, placeStatus: 'verified', verifiedPlace: place(n) });
const hours = (from, to) => ({ utcOffsetMinutes: 420, regularOpeningHours: { periods: Array.from({ length: 7 }, (_, day) =>
  ({ open: { day, hour: from, minute: 0 }, close: { day, hour: to, minute: 0 } })) } });
const danangDay = (extra = [visit(3, '16:00', '17:36')], end = '21:00') => [stop(0, 'departure', '09:00'),
  visit(1, '09:10', '10:40', 'museum'), meal(2, '12:30', '13:30'), ...extra, stop(9, 'arrival', end)];

async function run(items, { endTime = '21:00', startTime = items[0].time, restaurantHours = hours(10, 23), companion = 'family_kids',
  endLocation = 'Hotel', startLocation = 'Hotel', destination = { id: 'danang', country: 'VNM' }, travel = async () => 10 } = {}) {
  const searches = [];
  const info = console.info;
  console.info = () => {};
  try {
    const result = await verifyGeneratedItinerary({ request: { startTime, endTime, startLocation, endLocation, budget: 'flex', companion,
      destination, date: ['2030-12-20'] }, days: [{ day: 1, date: '2030-12-20', scheduleItems: items }] }, {
      geocoding: { geocodeSchedule: async () => [] },
      loadHours: async list => list.map(item => item.placeIntent?.category === 'restaurant' ? restaurantHours : ['departure', 'arrival'].includes(item.type) ? null : hours(8, 22)),
      createChecks: () => ({
        travelMinutes: travel,
        getHours: async id => id === 'q8' ? restaurantHours : hours(8, 22),
        findRecommendation: async (item, center, excluded) => {
          searches.push(item.placeIntent);
          if (item.placeIntent.category !== 'restaurant' || excluded.has('q8')) return null;
          const google = { id: 'q8', displayName: 'P8', formattedAddress: 'Da Nang', location: { lat: 16.06, lng: 108.236 }, types: ['restaurant'],
            businessStatus: 'OPERATIONAL', addressComponents: [{ types: ['country'], shortText: 'VN' }] };
          return { ...item, ...recommendationFields(item, selectRecommendation([google], item.placeIntent, center, new Set(), null, 'VN')) };
        },
      }),
    });
    return { items: result.days[0].scheduleItems, dinnerSearches: searches.filter(intent => /저녁|dinner/.test(intent.purpose)) };
  } finally { console.info = info; }
}
const dinnerOf = items => items.find(item => item.verifiedPlace?.placeId === 'q8' || item.selectedPlace?.placeId === 'q8');

test('a long day without dinner gets a restaurant dinner from 18:00 before the arrival, even on a single family day', async () => {
  const { items, dinnerSearches } = await run(danangDay());
  assert.equal(dinnerSearches.length, 1);
  assert.match(dinnerSearches[0].purpose, /고급 저녁 식당|premium dinner restaurant/);
  const dinner = dinnerOf(items);
  assert.ok(dinner, items.map(item => item.title).join());
  assert.equal(items.indexOf(dinner), items.length - 2);
  assert.equal(dinner.type, 'dining');
  assert.equal(dinner.placeIntent.category, 'restaurant');
  assert.equal(dinner.time, '18:00');
  assert.equal(dinner.gapFill, undefined);
});

test('a day ending before the usual window fits gets an earlier dinner that still reaches the arrival', async () => {
  const { items } = await run(danangDay([visit(3, '14:00', '15:30')], '19:00'), { endTime: '19:00' });
  const dinner = dinnerOf(items);
  assert.ok(dinner, items.map(item => item.title).join());
  assert.ok(dinner.time >= '17:00' && dinner.time < '18:00', dinner.time);
});

test('no dinner search when the model or a booking already has dinner, or the day leaves no dinner slot', async () => {
  assert.equal((await run(danangDay([visit(3, '16:00', '17:36'), meal(4, '18:00', '19:00')]))).dinnerSearches.length, 0);
  assert.equal((await run(danangDay([stop(5, 'AnchorSchedule', '18:30', '20:00', { title: '저녁 예약' })]))).dinnerSearches.length, 0);
  // A lunch booking is not dinner.
  assert.equal((await run([stop(0, 'departure', '09:00'), stop(5, 'AnchorSchedule', '12:00', '13:00', { title: '점심 식당' }),
    visit(3, '16:00', '17:36'), stop(9, 'arrival', '21:00')])).dinnerSearches.length, 1);
  assert.equal((await run(danangDay([visit(3, '14:00', '15:30')], '18:00'), { endTime: '18:00' })).dinnerSearches.length, 0);
  assert.equal((await run([stop(0, 'departure', '19:45'), stop(9, 'arrival', '23:00')], { endTime: '23:00' })).dinnerSearches.length, 0);
  // A fixed booking right after leaves no 60-minute dinner from 18:00.
  assert.equal((await run(danangDay([visit(3, '16:00', '17:36'), stop(5, 'AnchorSchedule', '18:30', '20:30', { title: '공연' })]))).dinnerSearches.length, 0);
});

test('the dinner is withdrawn when the venue is closed in the evening', async () => {
  const { items, dinnerSearches } = await run(danangDay(), { restaurantHours: hours(10, 15) });
  assert.equal(dinnerSearches.length, 1);
  assert.equal(dinnerOf(items), undefined);
  assert.equal(items.length, 5);
});

test('an airport end keeps its buffer: the dinner ends by the limit even when the airport leg is unmeasured', async () => {
  // Seoul to Incheon keeps 138 minutes, so a 20:00 airport end leaves visits until 17:42 (review probe: a 19:00 dinner).
  const icn = { displayName: '인천국제공항', lat: 37.4602, lng: 126.4407 };
  const day = () => [stop(0, 'departure', '09:00'), visit(1, '09:10', '10:40', 'museum'), meal(2, '12:00', '13:00'),
    visit(3, '13:10', '15:10'), stop(9, 'arrival', '20:00', { selectedPlace: { placeId: 'icn', displayName: '인천국제공항', lat: 37.4602, lng: 126.4407 } })];
  const seoul = { endTime: '20:00', endLocation: icn, destination: { id: 'seoul', country: 'KOR' }, companion: null };
  for (const leg of [130, undefined]) {
    const { items } = await run(day(), { ...seoul, travel: async (from, to) => to.placeId === 'icn' ? leg : 10 });
    const dinner = dinnerOf(items);
    assert.ok(dinner, `${leg}: ${items.map(item => `${item.title} ${item.time}`).join()}`);
    assert.ok(dinner.time >= '16:30' && dinner.endTime <= '17:42', `${leg}: ${dinner.time}-${dinner.endTime}`);
  }
});

test('the dinner is withdrawn when the refit would cut a later visit short, and starts after an airport start buffer', async () => {
  // Review probe: an amusement park 15:10-19:40 was pushed behind an 18:00 dinner and cut to 20 minutes.
  const park = visit(4, '15:10', '19:40', 'tourist_attraction');
  const { items } = await run([stop(0, 'departure', '09:00'), visit(1, '09:10', '12:00', 'museum'), meal(2, '12:10', '13:10'),
    visit(3, '13:20', '15:00', 'museum'), park, stop(9, 'arrival', '21:30')], { endTime: '21:30', companion: null });
  assert.equal(dinnerOf(items), undefined, items.map(item => `${item.title} ${item.time}-${item.endTime}`).join());
  // Landing at Incheon at 16:30 keeps 150 minutes free (no coordinates), even when the airport leg is unmeasured.
  const landed = await run([stop(0, 'departure', '16:30', '', { selectedPlace: { placeId: 'icn', displayName: '인천국제공항' } }), stop(9, 'arrival', '22:30')],
    { endTime: '22:30', startLocation: '인천국제공항', destination: { id: 'seoul', country: 'KOR' }, companion: null, travel: async from => from.placeId === 'icn' ? undefined : 10 });
  const dinner = dinnerOf(landed.items);
  assert.ok(dinner && dinner.time >= '19:00', landed.items.map(item => `${item.title} ${item.time}`).join());
});
