import test from 'node:test';
import assert from 'node:assert/strict';
import { verifyGeneratedItinerary } from '../src/domains/planner/services/generated-day-quality.js';
import { recommendationFields, selectRecommendation } from '../src/domains/map/services/recommendation-place.mjs';

// Sapporo 12-19 live runs: the model skipped lunch twice although Jingu ended at 12:40 on a 10:00-19:00 day.
const place = n => ({ placeId: `q${n}`, displayName: `P${n}`, formattedAddress: 'Sapporo', lat: 43.06, lng: 141.35 + n * .002 });
const stop = (n, type, time, endTime = '', extra = {}) => ({ title: `P${n}`, type, time, endTime, selectedPlace: place(n), ...extra });
const hours = (from, to) => ({ utcOffsetMinutes: 540, regularOpeningHours: { periods: Array.from({ length: 7 }, (_, day) =>
  ({ open: { day, hour: from, minute: 0 }, close: { day, hour: to, minute: 0 } })) } });
const sapporoDay = (extra = []) => [stop(0, 'departure', '10:00'),
  stop(1, 'AnchorSchedule', '10:11', '11:11', { flexible: true, stayMinutes: 60 }),
  stop(2, 'AnchorSchedule', '11:40', '12:40', { flexible: true, stayMinutes: 60 }), ...extra, stop(4, 'arrival', '19:00')];

async function run(items, { startTime = '10:00', pace, restaurantHours = hours(11, 22), lunchTravel = 10 } = {}) {
  const searches = [];
  const info = console.info;
  console.info = () => {};
  try {
    const result = await verifyGeneratedItinerary({ request: { startTime, endTime: '19:00', endLocation: 'Hotel', budget: 'flex', pace,
      destination: { id: 'sapporo', country: 'JPN' }, date: ['2030-12-19'] }, days: [{ day: 1, date: '2030-12-19', scheduleItems: items }] }, {
      geocoding: { geocodeSchedule: async () => [] },
      loadHours: async list => list.map(item => item.placeIntent?.category === 'restaurant' ? restaurantHours : ['departure', 'arrival'].includes(item.type) ? null : hours(9, 22)),
      createChecks: () => ({
        travelMinutes: async (from, to) => [from.placeId, to.placeId].includes('q7') ? lunchTravel : 10,
        getHours: async id => id === 'q7' ? restaurantHours : hours(9, 22),
        findRecommendation: async (item, center) => {
          searches.push(item.placeIntent);
          // The dinner safety net has its own tests (generated-dinner.test.mjs).
          if (item.placeIntent.category !== 'restaurant' || /저녁|dinner/.test(item.placeIntent.purpose)) return null;
          const google = { id: 'q7', displayName: 'P7', formattedAddress: 'Sapporo', location: { lat: 43.06, lng: 141.364 }, types: ['restaurant'],
            businessStatus: 'OPERATIONAL', addressComponents: [{ types: ['country'], shortText: 'JP' }] };
          return { ...item, ...recommendationFields(item, selectRecommendation([google], item.placeIntent, center, new Set(), null, 'JP')) };
        },
      }),
    });
    return { items: result.days[0].scheduleItems, lunchSearches: searches.filter(intent => /점심|lunch/.test(intent.purpose)) };
  } finally { console.info = info; }
}

test('a day covering the lunch window without a meal gets a restaurant lunch after the last stop ending by 13:00', async () => {
  const { items, lunchSearches } = await run(sapporoDay());
  assert.equal(lunchSearches.length, 1);
  assert.match(lunchSearches[0].purpose, /고급 점심 식당|premium lunch restaurant/);
  const lunch = items.find(item => item.selectedPlace?.placeId === 'q7' || item.verifiedPlace?.placeId === 'q7');
  assert.ok(lunch, items.map(item => item.title).join());
  assert.equal(items.indexOf(lunch), 3);
  assert.equal(lunch.type, 'dining');
  assert.equal(lunch.placeIntent.category, 'restaurant');
  assert.ok(lunch.time >= '12:00' && lunch.time <= '14:00', lunch.time);
  assert.ok(lunch.endTime > lunch.time);
  assert.equal(lunch.gapFill, undefined);
});

test('a relaxed day gets the missing lunch too; gap filling stays off', async () => {
  const { items, lunchSearches } = await run(sapporoDay(), { pace: 'relaxed' });
  assert.equal(lunchSearches.length, 1);
  assert.equal(items.length, 5);
});

test('no lunch search when the model has a lunch, the day starts after the window opens, or the venue is closed at lunch', async () => {
  const modelLunch = stop(3, 'dining', '12:55', '13:55', { placeIntent: { purpose: '스시', category: 'restaurant', nearLocation: 'P2' },
    placeStatus: 'verified', verifiedPlace: place(3) });
  assert.equal((await run(sapporoDay([modelLunch]))).lunchSearches.length, 0);
  assert.equal((await run([stop(0, 'departure', '14:00'), stop(4, 'arrival', '19:00')], { startTime: '14:00' })).lunchSearches.length, 0);
  const closed = await run(sapporoDay(), { restaurantHours: hours(17, 22) });
  assert.equal(closed.lunchSearches.length, 1);
  assert.deepEqual(closed.items.map(item => item.title), ['P0', 'P1', 'P2', 'P4']);
});

test('the lunch is withdrawn when the measured refit would push it past the lunch window or drop another stop', async () => {
  // Japan's split hours (11-14, 17-22) and a 70-minute leg: the refit would move "lunch" to 17:00 (review probe).
  const split = { utcOffsetMinutes: 540, regularOpeningHours: { periods: Array.from({ length: 7 }, (_, day) => [
    { open: { day, hour: 11, minute: 0 }, close: { day, hour: 14, minute: 0 } }, { open: { day, hour: 17, minute: 0 }, close: { day, hour: 22, minute: 0 } }]).flat() } };
  const { items, lunchSearches } = await run(sapporoDay(), { restaurantHours: split, lunchTravel: 70 });
  assert.equal(lunchSearches.length, 1);
  assert.deepEqual(items.map(item => item.title), ['P0', 'P1', 'P2', 'P4']);
});

test('no lunch search before a visit already under way at noon, or when a booking right after leaves no room from 12:00', async () => {
  const long = stop(3, 'attraction', '10:15', '15:00', { placeIntent: { purpose: '온천', category: 'tourist_attraction', nearLocation: 'P0' },
    placeStatus: 'verified', verifiedPlace: place(3) });
  assert.equal((await run([stop(0, 'departure', '10:00'), long, stop(4, 'arrival', '19:00')])).lunchSearches.length, 0);
  // The departure ends at 10:00, but lunch cannot start before 12:00: a 12:45 booking leaves no 60-minute lunch.
  assert.equal((await run([stop(0, 'departure', '10:00'), stop(5, 'AnchorSchedule', '12:45', '14:00'), stop(4, 'arrival', '19:00')])).lunchSearches.length, 0);
});

test('the lunch follows the last stop ending by 13:00, not a later one, and a 14:00 restaurant booking counts as lunch', async () => {
  // Review probe: following a stop ending 13:45 planned lunch at 13:55, and a longer leg then lost it.
  const { items } = await run([stop(0, 'departure', '10:00'), stop(1, 'AnchorSchedule', '10:15', '12:30', { flexible: true, stayMinutes: 135 }),
    stop(2, 'AnchorSchedule', '13:00', '13:45', { flexible: true, stayMinutes: 45 }), stop(4, 'arrival', '19:00')]);
  const lunch = items.find(item => item.verifiedPlace?.placeId === 'q7');
  assert.equal(items.indexOf(lunch), 2, items.map(item => `${item.title} ${item.time}`).join());
  assert.ok(lunch.time < '13:00', lunch.time);
  const booked = [stop(0, 'departure', '10:00'), stop(1, 'AnchorSchedule', '10:15', '11:45', { flexible: true, stayMinutes: 90 }),
    stop(5, 'AnchorSchedule', '14:00', '15:30', { title: '레스토랑 예약' }), stop(4, 'arrival', '19:00')];
  assert.equal((await run(booked)).lunchSearches.length, 0);
});
