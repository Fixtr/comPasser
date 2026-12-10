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

test('geocodeSchedule skips a second listing of a fixed landmark (Korean title, English resolved name)', async () => {
  const [, result] = await geocoder([candidate('dup', '다낭 오행산'), candidate('beach', 'My Khe Beach')]).geocodeSchedule([anchor, recommendation], '', [], null, 'VN');
  assert.equal(result.verifiedPlace.placeId, 'beach');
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
