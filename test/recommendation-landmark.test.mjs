import test from 'node:test';
import assert from 'node:assert/strict';
import { GeocodingService } from '../src/domains/map/services/geocoding-service.js';
import { intentKey, namesLandmark, normalizePlaceIntent } from '../src/domains/map/services/recommendation-place.mjs';

// Production Da Nang 12-20: the model wrote "오행산 동굴 탐험" with purpose "동굴 탐험"; the purpose-only search, 5 km around
// the My Khe departure, returned the riverside street "박당 거리". Marble Mountains sits about 6.5 km south of My Khe.
const myKhe = { placeId:'mykhe', displayName:'미케해변', formattedAddress:'다낭 미케해변', lat:16.047, lng:108.25 };
const airport = { placeId:'dad', displayName:'Danang International Airport', formattedAddress:'Hoa Cuong, Da Nang', lat:16.057, lng:108.2025 };
const departure = { type:'departure', time:'09:00', title:'출발 · 미케해변', location:'미케해변', selectedPlace:myKhe };
const arrival = { type:'arrival', time:'21:00', title:'도착 · 공항', location:airport.displayName, selectedPlace:airport };
const place = (id, displayName, lat, lng, types = ['tourist_attraction']) => ({ id, displayName, formattedAddress:`${id}, Đà Nẵng`,
  location:{ lat, lng }, types, businessStatus:'OPERATIONAL', addressComponents:[{ types:['country'], shortText:'VN' }] });
const marble = place('marble', '오행산', 16.0036, 108.2627);
const street = place('bachdang', '박당 거리', 16.0734, 108.2247);
const cave = (landmark, extra = {}) => ({ type:'leisure', time:'15:00', endTime:'17:00', title:'오행산 동굴 탐험', location:'Da Nang, Vietnam',
  placeIntent:{ purpose:'동굴 탐험', category:'tourist_attraction', nearLocation:'Da Nang, Vietnam', landmark, ...extra } });
function geocoder(byQuery) {
  const queries = [], languages = [];
  const service = new GeocodingService({ importLibrary:async () => ({ Place:{ searchByText:async ({ textQuery, language }) => {
    queries.push(textQuery);
    languages.push(language);
    return { places:byQuery[textQuery] || [] };
  } } }) }, { countryCode:'VN' });
  return { service, queries, languages };
}

test('a named sight is searched by its name first and may lie anywhere in the trip city', async () => {
  const { service, queries } = geocoder({ '오행산':[marble], '동굴 탐험':[street] });
  const [, result] = await service.geocodeSchedule([departure, cave('오행산'), arrival], '', [], null, 'VN', 'danang');
  assert.equal(result.verifiedPlace.placeId, 'marble');
  assert.equal(result.title, '오행산');
  assert.equal(result.placeStatus, 'verified');
  assert.deepEqual(queries, ['오행산']);
  // Saved and reopened, the identity is reused beyond the 5 km purpose radius without searching again.
  const again = geocoder({});
  const [, reused] = await again.service.geocodeSchedule([departure, { ...cave('오행산'), verifiedPlace:result.verifiedPlace }, arrival], '', [], null, 'VN', 'danang');
  assert.equal(reused.verifiedPlace.placeId, 'marble');
  assert.deepEqual(again.queries, []);
});

test('a named sight Google does not confirm falls back to the purpose search', async () => {
  // A different name, the right name outside the city (Huế, about 85 km), and a trip city the app does not know.
  for (const [found, cityId] of [[place('pagoda', 'Linh Ung Pagoda', 16.1003, 108.2779), 'danang'],
    [place('hue', '오행산', 16.4637, 107.5909), 'danang'], [marble, '']]) {
    const { service, queries } = geocoder({ '오행산':[found], '동굴 탐험':[street] });
    const [, result] = await service.geocodeSchedule([departure, cave('오행산'), arrival], '', [], null, 'VN', cityId);
    assert.equal(result.verifiedPlace.placeId, 'bachdang', found.id);
    assert.deepEqual(queries, ['오행산', '동굴 탐험'], found.id);
  }
});

test('a named sight that is a same-day must-visit is a paraphrase and is dropped', async () => {
  const anchorPlace = { placeId:'marble', displayName:'The Marble Mountains', formattedAddress:'Đà Nẵng', lat:16.0036, lng:108.2627 };
  const anchor = { type:'AnchorSchedule', time:'10:00', endTime:'12:00', title:'오행산', location:'The Marble Mountains', selectedPlace:anchorPlace };
  const item = cave('오행산');
  const { service, queries } = geocoder({ '오행산':[place('marble2', '다낭 오행산', 16.0046, 108.2627)], '동굴 탐험':[street] });
  const [, , result] = await service.geocodeSchedule([departure, anchor, item, arrival], '', [], null, 'VN', 'danang');
  assert.equal(result?.verifiedPlace, undefined);
  assert.equal(item.unresolvedReason, 'filtered');
  assert.deepEqual(queries, ['오행산']);
});

test('only sights keep a landmark; intents without one keep their old key', () => {
  assert.equal(normalizePlaceIntent({ purpose:'공원 산책', category:'park', nearLocation:'X', landmark:'  APEC Park ' }).landmark, 'APEC Park');
  for (const category of ['restaurant', 'cafe', 'shopping_mall']) {
    assert.equal(Object.hasOwn(normalizePlaceIntent({ purpose:'식사', category, nearLocation:'X', landmark:'Madame Lan' }), 'landmark'), false, category);
  }
  const old = { purpose:'동굴 탐험', category:'tourist_attraction', nearLocation:'Da Nang, Vietnam' };
  assert.equal(intentKey({ ...old, landmark:'' }), JSON.stringify(old));
  assert.notEqual(intentKey({ ...old, landmark:'오행산' }), intentKey(old));
});

test('the found name must be the landmark plus at most a short prefix or suffix', () => {
  const named = (displayName, landmark) => namesLandmark({ displayName }, landmark);
  assert.equal(named('다낭 오행산', '오행산'), true);
  assert.equal(named('The Marble Mountains', 'Marble Mountains'), true);
  // A different sight that only shares the name's start or end, or a shorter place inside the landmark's name.
  assert.equal(named('남산골한옥마을', '남산'), false);
  assert.equal(named('오행산 석조 마을', '오행산'), false);
  assert.equal(named('롯데월드', '롯데월드타워'), false);
});

test('a generic name is searched around the day center, so Google ranks the nearest same-named place first', async () => {
  const biases = [];
  const service = new GeocodingService({ importLibrary:async () => ({ Place:{ searchByText:async ({ textQuery, locationBias }) => {
    biases.push([textQuery, locationBias.center]);
    return { places:textQuery === '오행산' ? [marble] : [] };
  } } }) }, { countryCode:'VN' });
  await service.geocodeSchedule([departure, cave('오행산'), arrival], '', [], null, 'VN', 'danang');
  assert.deepEqual(biases[0], ['오행산', { lat:myKhe.lat, lng:myKhe.lng }]);
});

test('a purpose-search pick saved on a landmark visit is reused by the 5 km rule, even past the city radius', async () => {
  // A Hoi An hotel about 28 km from downtown Da Nang; the fallback park 3.6 km further south lies outside the 30 km city circle.
  const hoiAn = { placeId:'hoian', displayName:'Hoi An Hotel', formattedAddress:'Hội An', lat:15.83, lng:108.33 };
  const park = place('park', 'An Bang Park', 15.80, 108.31, ['park']);
  const item = { type:'leisure', time:'15:00', endTime:'16:00', title:'공원', location:'Hoi An Hotel',
    placeIntent:{ purpose:'공원 산책', category:'park', nearLocation:'Hoi An Hotel', landmark:'Nowhere Garden' } };
  const first = geocoder({ '공원 산책':[park] });
  const start = { ...departure, location:hoiAn.displayName, selectedPlace:hoiAn };
  const [, result] = await first.service.geocodeSchedule([start, item], '', [], null, 'VN', 'danang');
  assert.equal(result.verifiedPlace.placeId, 'park');
  const again = geocoder({});
  const [, reused] = await again.service.geocodeSchedule([start, { ...item, verifiedPlace:result.verifiedPlace }], '', [], null, 'VN', 'danang');
  assert.equal(reused.verifiedPlace.placeId, 'park');
  assert.deepEqual(again.queries, []);
});

// Production Da Nang 12-21: the model wrote landmark "Son Tra Peninsula"; Google answered in other languages ("선짜산",
// "Bán đảo Sơn Trà", "Ban Dao Son Tra"), typed natural_feature, so the purpose search put APEC Park there instead.
test('a named sight also matches by its local name, without tone marks, and as any sight type', async () => {
  const peninsula = place('sontra', 'Ban Dao Son Tra', 16.119, 108.276, ['natural_feature', 'establishment']);
  const apec = place('apec', 'APEC Park', 16.0597, 108.2238, ['park']);
  const visit = { type:'attraction', time:'10:00', endTime:'12:00', title:'Son Tra Peninsula Nature Reserve', location:'Da Nang, Vietnam',
    placeIntent:{ purpose:'자연 보호 구역 산책', category:'park', nearLocation:'Da Nang, Vietnam', landmark:'Son Tra Peninsula', landmarkLocal:'Bán đảo Sơn Trà' } };
  const { service, queries } = geocoder({ 'Son Tra Peninsula':[place('peak', '선짜산', 16.12, 108.287, ['mountain_peak']), peninsula], '자연 보호 구역 산책':[apec] });
  const [, result] = await service.geocodeSchedule([departure, visit, arrival], '', [], null, 'VN', 'danang');
  assert.equal(result.verifiedPlace.placeId, 'sontra');
  assert.equal(result.verifiedPlace.category, 'park');
  assert.deepEqual(queries, ['Son Tra Peninsula']);
  // Reopened, the local-name pick is reused with the city radius like a pick by the main name.
  const again = geocoder({});
  const [, reused] = await again.service.geocodeSchedule([departure, { ...visit, verifiedPlace:result.verifiedPlace }, arrival], '', [], null, 'VN', 'danang');
  assert.equal(reused.verifiedPlace.placeId, 'sontra');
  assert.deepEqual(again.queries, []);
  // A business that carries the name is still not a sight.
  const hotel = geocoder({ 'Son Tra Peninsula':[place('hotel', 'Son Tra Peninsula', 16.11, 108.27, ['lodging'])], '자연 보호 구역 산책':[apec] });
  const [, notSight] = await hotel.service.geocodeSchedule([departure, visit, arrival], '', [], null, 'VN', 'danang');
  assert.equal(notSight.verifiedPlace.placeId, 'apec');
});

test('the local name is kept only beside a landmark', () => {
  const base = { purpose:'산책', category:'park', nearLocation:'X' };
  assert.equal(normalizePlaceIntent({ ...base, landmark:'Son Tra Peninsula', landmarkLocal:' Bán đảo Sơn Trà ' }).landmarkLocal, 'Bán đảo Sơn Trà');
  assert.equal(Object.hasOwn(normalizePlaceIntent({ ...base, landmark:'', landmarkLocal:'Bán đảo Sơn Trà' }), 'landmarkLocal'), false);
  assert.equal(Object.hasOwn(normalizePlaceIntent({ ...base, landmark:'오행산', landmarkLocal:'' }), 'landmarkLocal'), false);
  assert.equal(namesLandmark({ displayName:'Bán đảo Sơn Trà' }, 'Ban Dao Son Tra'), true);
  // Only Latin tone marks fold: kana voicing still tells パリ from バリ, and half-width kana still equal full-width.
  assert.equal(namesLandmark({ displayName:'バリ' }, 'パリ'), false);
  assert.equal(namesLandmark({ displayName:'ｶﾞﾝﾀﾞﾑ' }, 'ガンダム'), true);
});

// Production Da Nang 12-21 (gemini-3.8-flash): the model named 린응사 and 미케비치 correctly, but both became other places.
// Google typed 린응사 place_of_worship, and answered 미케비치 in a third language, "My Khe Beach".
const temple = (types = ['place_of_worship', 'point_of_interest', 'establishment']) => place('linhung', 'Linh Ung Pagoda', 16.1003, 108.2779, types);
const pagoda = { type:'attraction', time:'10:00', endTime:'12:00', title:'린응사', location:'Da Nang, Vietnam',
  placeIntent:{ purpose:'조용한 사찰 산책', category:'tourist_attraction', nearLocation:'Da Nang, Vietnam', landmark:'린응사', landmarkLocal:'Chùa Linh Ứng' } };

test('a temple is a sight, though Google types it a place of worship', async () => {
  const { service, queries } = geocoder({ '린응사':[place('linhung', '린응사', 16.1003, 108.2779, ['place_of_worship', 'establishment'])], '조용한 사찰 산책':[street] });
  const [, result] = await service.geocodeSchedule([departure, pagoda, arrival], '', [], null, 'VN', 'danang');
  assert.equal(result.verifiedPlace.placeId, 'linhung');
  assert.deepEqual(queries, ['린응사']);
});

// Google answered 용다리 as "Dragon Bridge"; "Cầu Rồng" asked in Korean found a road, asked in Vietnamese the same bridge.
test('a sight Google names in a third language is confirmed when both names find it first', async () => {
  const { service, queries, languages } = geocoder({ '린응사':[temple()], 'Chùa Linh Ứng':[temple()], '조용한 사찰 산책':[street] });
  const [, result] = await service.geocodeSchedule([departure, pagoda, arrival], '', [], null, 'VN', 'danang');
  assert.equal(result.verifiedPlace.placeId, 'linhung');
  assert.deepEqual(queries, ['린응사', 'Chùa Linh Ứng']);
  assert.deepEqual(languages, ['ko', 'vi']);
  // About 6.6 km from the My Khe departure: reopened, it keeps the city radius instead of the 5 km purpose rule.
  const again = geocoder({});
  const [, reused] = await again.service.geocodeSchedule([departure, { ...pagoda, verifiedPlace:result.verifiedPlace }, arrival], '', [], null, 'VN', 'danang');
  assert.equal(reused.verifiedPlace.placeId, 'linhung');
  assert.equal(reused.verifiedPlace.namedSight, true);
  assert.deepEqual(again.queries, []);
});

test('two names that lead to different places confirm neither', async () => {
  const other = place('other', 'Some Pagoda', 16.08, 108.22, ['place_of_worship']);
  const { service, queries } = geocoder({ '린응사':[temple()], 'Chùa Linh Ứng':[other, temple()], '조용한 사찰 산책':[street] });
  const [, result] = await service.geocodeSchedule([departure, pagoda, arrival], '', [], null, 'VN', 'danang');
  assert.equal(result.verifiedPlace.placeId, 'bachdang');
  assert.deepEqual(queries, ['린응사', 'Chùa Linh Ứng', '조용한 사찰 산책']);
  // A Korean trip repeats the Korean name as the local one: no second search.
  const same = geocoder({ '오행산':[temple()], '동굴 탐험':[street] });
  await same.service.geocodeSchedule([departure, cave('오행산', { landmarkLocal:'오행산' }), arrival], '', [], null, 'VN', 'danang');
  assert.deepEqual(same.queries, ['오행산', '동굴 탐험']);
});
