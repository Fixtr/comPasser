import test from 'node:test';
import assert from 'node:assert/strict';
import { GeocodingService } from '../src/domains/map/services/geocoding-service.js';
import { selectRecommendation } from '../src/domains/map/services/recommendation-place.mjs';

// Production Da Nang trip: must-visit "오행산" resolved to "The Marble Mountains"; Google also lists "다낭 오행산" 483 m away.
const marble = { placeId:'marble', displayName:'The Marble Mountains', formattedAddress:'81 Huyền Trân Công Chúa, Đà Nẵng', lat:16.0036, lng:108.2635 };
const anchor = { type:'AnchorSchedule', time:'10:00', endTime:'12:00', title:'오행산', location:'The Marble Mountains', selectedPlace:marble };
const intent = { purpose:'아름다운 자연 경관 사진', category:'tourist_attraction', nearLocation:'The Marble Mountains' };
const recommendation = { type:'attraction', time:'13:00', endTime:'14:00', title:intent.purpose, location:intent.nearLocation, placeIntent:intent };
const candidate = (id, displayName, lat = 16.0036 + 0.00435, lng = 108.2635) => ({ id, displayName,
  formattedAddress:`${id} Huyền Trân Công Chúa, Đà Nẵng`, location:{ lat, lng }, types:['tourist_attraction'],
  businessStatus:'OPERATIONAL', addressComponents:[{ types:['country'], shortText:'VN' }] });
const stop = names => [{ lat:marble.lat, lng:marble.lng, names }];
const geocoder = places => new GeocodingService({ importLibrary:async () => ({ Place:{ searchByText:async () => ({ places }) } }) }, { countryCode:'VN' });

test('the same landmark under another place ID near a fixed stop falls through to the next candidate', () => {
  const places = [candidate('dup', '다낭 오행산'), candidate('beach', 'My Khe Beach')];
  for (const names of [['오행산'], ['오행산', 'The Marble Mountains'], ['The Marble Mountains', '오행산']]) {
    const rejected = {};
    assert.equal(selectRecommendation(places, intent, marble, new Set(['marble']), rejected, 'VN', stop(names)).placeId, 'beach', names.join());
    assert.equal(rejected.duplicate, 1);
  }
  assert.equal(selectRecommendation([candidate('dup', 'Marble Mountains')], intent, marble, new Set(), null, 'VN', stop(['The Marble Mountains'])), null);
});

test('a differently named place beside a stop, or a same-named place far away, is kept', () => {
  assert.equal(selectRecommendation([candidate('cafe', 'Non Nuoc Stone Village')], intent, marble, new Set(), null, 'VN', stop(['오행산', 'The Marble Mountains'])).placeId, 'cafe');
  // About 2.2 km away: a separate site, still inside the 5 km recommendation radius.
  assert.equal(selectRecommendation([candidate('far', '오행산 전망대', 16.0236)], intent, marble, new Set(), null, 'VN', stop(['오행산'])).placeId, 'far');
});

test('place ID duplicates are still rejected without stops', () => {
  const rejected = {};
  assert.equal(selectRecommendation([candidate('marble', 'Anything')], intent, marble, new Set(['marble']), rejected, 'VN'), null);
  assert.deepEqual(rejected, { duplicate:1 });
});

test('geocodeSchedule drops a recommendation whose own phrase finds a second listing of a fixed landmark first', async () => {
  // Google ranks the anchor first for the AI's phrase: a paraphrase of the fixed stop, not a new visit (was My Khe Beach).
  const item = { ...recommendation, placeIntent: { ...intent } };
  const [, result] = await geocoder([candidate('dup', '다낭 오행산'), candidate('beach', 'My Khe Beach')]).geocodeSchedule([anchor, item], '', [], null, 'VN');
  assert.equal(result?.verifiedPlace, undefined);
  assert.equal(item.unresolvedReason, 'filtered');
});

test('a paraphrased must-visit is dropped instead of becoming a nearby sight (Sapporo 12-19: 시계탑 보기 -> TV Tower)', async () => {
  const clock = { placeId:'clock', displayName:'Sapporo Clock Tower', formattedAddress:'Kita 1 Jonishi, Sapporo', lat:43.0626, lng:141.3535 };
  const sapporoAnchor = { type:'AnchorSchedule', time:'10:11', endTime:'11:11', title:'삿포로 시계탑', location:'Sapporo Clock Tower', selectedPlace:clock };
  const jp = (id, displayName, types = ['tourist_attraction'], lat = 43.0626, lng = 141.3535) => ({ id, displayName, formattedAddress:`${id}, Sapporo`,
    location:{ lat, lng }, types, businessStatus:'OPERATIONAL', addressComponents:[{ types:['country'], shortText:'JP' }] });
  const queries = [];
  const sapporo = places => new GeocodingService({ importLibrary:async () => ({ Place:{ searchByText:async ({ textQuery }) => (queries.push(textQuery), { places }) } }) }, { countryCode:'JP' });
  const item = (purpose, category = 'tourist_attraction') => ({ type:'attraction', time:'11:11', endTime:'11:40', title:purpose, location:'Sapporo Clock Tower',
    placeIntent:{ purpose, category, nearLocation:'Sapporo Clock Tower' } });
  const tv = jp('tv', 'Sapporo TV Tower', ['tourist_attraction'], 43.0611, 141.3564);
  const paraphrase = item('시계탑 보기');
  const [, dropped] = await sapporo([jp('clock', 'Sapporo Clock Tower'), tv]).geocodeSchedule([sapporoAnchor, paraphrase], '', [], null, 'JP');
  assert.equal(dropped?.verifiedPlace, undefined);
  assert.equal(paraphrase.unresolvedReason, 'filtered');
  assert.deepEqual(queries, ['시계탑 보기'], 'no generic fallback search once the anchor ranks first');
  // A real sight nearby whose own phrase finds itself first is kept, as is a meal even when the anchor tops the list.
  const [, park] = await sapporo([jp('odori', 'Odori Park', ['park']), jp('clock', 'Sapporo Clock Tower', ['park'])]).geocodeSchedule([sapporoAnchor, item('오도리 공원 산책', 'park')], '', [], null, 'JP');
  assert.equal(park.verifiedPlace.placeId, 'odori');
  const [, meal] = await sapporo([jp('clock', 'Sapporo Clock Tower', ['restaurant']), jp('sushi', 'Sushi Bar', ['restaurant'])]).geocodeSchedule([sapporoAnchor, item('스시', 'restaurant')], '', [], null, 'JP');
  assert.equal(meal.verifiedPlace.placeId, 'sushi');
});

test('geocodeSchedule does not pick the same landmark twice for two recommendations', async () => {
  const other = { ...recommendation, time:'15:00', endTime:'16:00' };
  const results = await geocoder([candidate('beach', 'My Khe Beach'), candidate('beach2', 'My Khe Beach Park'), candidate('pagoda', 'Linh Ung Pagoda')])
    .geocodeSchedule([anchor, recommendation, other], '', [], null, 'VN');
  assert.deepEqual(results.slice(1).map(r => r.verifiedPlace.placeId), ['beach', 'pagoda']);
});

test('a branch named after a nearby stop is kept for a cafe intent', () => {
  const cafe = { purpose:'커피', category:'cafe', nearLocation:'' };
  const branch = { ...candidate('starbucks', '스타벅스 서울역점'), types:['cafe'] };
  const seoul = { placeId:'seoul', lat:37.5547, lng:126.9707 };
  const stops = [{ lat:seoul.lat, lng:seoul.lng, names:['서울역', 'Seoul Station'] }];
  const place = { ...branch, location:{ lat:37.5563, lng:126.9710 }, addressComponents:[{ types:['country'], shortText:'KR' }] };
  assert.equal(selectRecommendation([place], cafe, seoul, new Set(), null, 'KR', stops).placeId, 'starbucks');
});

test('departure and arrival stops do not count as landmarks', async () => {
  const departure = { ...anchor, type:'departure', time:'09:00', endTime:'09:00' };
  const [, result] = await geocoder([candidate('dup', '다낭 오행산')]).geocodeSchedule([departure, recommendation], '', [], null, 'VN');
  assert.equal(result.verifiedPlace.placeId, 'dup');
});
