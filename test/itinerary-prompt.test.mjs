import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { buildPrompt, hydrateGeneratedDays, sanitizePlannerRequest, ITINERARY_SCHEMA } = createRequire(import.meta.url)('../functions/itinerary-prompt.js');

const parseTripData = prompt => {
  const match = prompt.match(/TRIP DATA[^\n]*\n(\[[\s\S]*?\])\n\nSTYLE/);
  assert.ok(match, 'TRIP DATA JSON block missing from prompt');
  return JSON.parse(match[1]);
};

test('lean schema covers only model-decided fields and hydrateGeneratedDays restores wire placeholders', () => {
  const itemSchema = ITINERARY_SCHEMA.properties.days.items.properties.scheduleItems.items;
  assert.deepEqual(itemSchema.properties.type.enum, ['attraction', 'dining', 'leisure']);
  assert.deepEqual(itemSchema.required, ['time', 'endTime', 'type', 'title', 'placeIntent']);
  assert.equal(itemSchema.properties.practicalInfo, undefined);
  assert.equal(itemSchema.properties.transitInfo, undefined);

  const hydrated = hydrateGeneratedDays([{
    day: 1, date: '2026-10-06', theme: '서울 산책',
    scheduleItems: [{
      time: '12:00', endTime: '13:00', type: 'dining', title: '점심',
      placeIntent: { purpose: '한식 식당', category: 'restaurant', nearLocation: '서울역' }
    }]
  }]);
  const item = hydrated[0].scheduleItems[0];
  assert.equal(item.location, '서울역');
  assert.equal(item.description, '한식 식당');
  assert.equal(item.googleMapsUrl, '');
  assert.equal(item.officialWebsiteUrl, '');
  assert.equal(item.transitInfo, '');
  assert.equal(item.practicalInfo.estimatedCost, 'Cost unknown');
  assert.deepEqual(item.practicalInfo.top3Recommendations, []);
});

test('all budget prompts use transit, omit fixed stops, and keep core meal/timing contracts', () => {
  for (const budget of ['flex', 'standard', 'budget']) {
    const prompt = buildPrompt(sanitizePlannerRequest({
      date: ['2026-10-06'], budget,
      dailyData: [{ day: 1, date: '2026-10-06', startTime: '11:00', endTime: '14:00', startLocation: '서울역', endLocation: '서울숲', anchors: [] }]
    }), 'ko');
    assert.match(prompt, /inserts departure, arrival, and fixed anchors itself/);
    assert.match(prompt, /public transit \+ walking only/);
    assert.match(prompt, /Never place visits back-to-back/);
    assert.match(prompt, /move around anchors rather than skip/);
    assert.match(prompt, /Restaurant before 11:00 must be breakfast\/brunch/);
    const [day] = parseTripData(prompt);
    assert.equal(day.airportStartBufferMin, undefined);
    assert.equal(day.airportEndBufferMin, undefined);
  }
});

test('pace changes optional visit density without altering travel safeguards', () => {
  const prompt = (pace, companion) => buildPrompt(sanitizePlannerRequest({ pace, companion }), 'en');
  assert.equal(prompt(), prompt('balanced'));
  assert.equal(prompt(null), prompt('balanced'));
  assert.match(prompt('relaxed'), /Pace=Relaxed/);
  assert.match(prompt('packed'), /Pace=Packed/);
  assert.match(prompt('packed', 'parents'), /Honor the companion's mobility, rest, and safety needs/);
  for (const pace of ['relaxed', 'packed']) {
    assert.match(prompt(pace), /never overlapping fixedAnchors/);
    assert.match(prompt(pace), /airportEndBufferMin/);
  }
});

test('airport start and end buffers are computed per day in structured trip data', () => {
  const promptFor = (startLocation, endLocation, id) => buildPrompt(sanitizePlannerRequest({
    date: ['2026-11-19'], destination: { id, country: 'KOR', name: id },
    dailyData: [{ day: 1, date: '2026-11-19', startTime: '10:00', endTime: '19:00', startLocation, endLocation, anchors: [] }]
  }), 'ko');

  const [jeju] = parseTripData(promptFor('제주국제공항', { displayName: '제주국제공항', lat: 33.5070772, lng: 126.4934311 }, 'jeju'));
  assert.equal(jeju.airportEndBufferMin, 45);

  const icn = { displayName: '인천국제공항', lat: 37.4602, lng: 126.4407 };
  const hotel = { displayName: '명동 호텔', lat: 37.5636, lng: 126.9827 };
  const [icnEnd] = parseTripData(promptFor('서울역', icn, 'seoul'));
  assert.ok(icnEnd.airportEndBufferMin >= 130 && icnEnd.airportEndBufferMin <= 149);

  const [icnNoCoord] = parseTripData(promptFor('서울역', '인천국제공항', 'seoul'));
  assert.equal(icnNoCoord.airportEndBufferMin, 150);

  const [cityEnd] = parseTripData(promptFor('제주국제공항', '제주시청', 'jeju'));
  assert.equal(cityEnd.airportEndBufferMin, undefined);

  const [icnStart] = parseTripData(promptFor(icn, hotel, 'seoul'));
  assert.ok(icnStart.airportStartBufferMin >= 130 && icnStart.airportStartBufferMin <= 149);
  assert.equal(icnStart.airportEndBufferMin, undefined);
});

test('language selection switches examples and output language instruction', () => {
  const constraints = sanitizePlannerRequest({
    date: ['2026-10-06'], budget: 'standard',
    dailyData: [{ day: 1, date: '2026-10-06', startTime: '11:00', endTime: '14:00', startLocation: '서울역', endLocation: '서울숲', anchors: [] }]
  });
  const ko = buildPrompt(constraints, 'ko');
  const en = buildPrompt(constraints, 'en');
  assert.match(ko, /placeIntent \(in Korean\)/);
  assert.match(ko, /"스시 식당"/);
  assert.match(en, /placeIntent \(in English\)/);
  assert.match(en, /"sushi restaurant"/);
  assert.doesNotMatch(en, /"스시 식당"/);
});

test('each day exposes exact permitted center names, with addresses kept as context and trip city preferred over airports', () => {
  const constraints = sanitizePlannerRequest({
    date: ['2026-10-06'],
    dailyData: [{
      day: 1, date: '2026-10-06', startTime: '09:00', endTime: '18:00',
      startLocation: { displayName: '서울역', formattedAddress: '서울 용산구 한강대로 405' }, endLocation: '서울역',
      anchors: [{ name: '관람', time: '12:00', endTime: '13:00', location: '박물관' }]
    }]
  });
  assert.deepEqual(constraints.dailyData[0].nearLocations, ['서울역', '박물관']);
  const [day] = parseTripData(buildPrompt(constraints, 'ko'));
  assert.deepEqual(day.allowedNearLocations, ['서울역', '박물관']);
  assert.match(day.start, /서울 용산구 한강대로 405/);

  const cityPrompt = buildPrompt(sanitizePlannerRequest({
    date: ['2026-10-06'], destination: { id: 'seoul', country: 'KOR', name: 'Seoul, South Korea' },
    dailyData: [{ day: 1, date: '2026-10-06', startTime: '09:00', endTime: '18:00', startLocation: '인천국제공항', endLocation: '인천국제공항', anchors: [] }]
  }), 'ko');
  assert.match(cityPrompt, /or trip city "Seoul, South Korea" over airports/);
});

test('multi-day prompt asks for a continuous non-repeating trip', () => {
  const prompt = buildPrompt(sanitizePlannerRequest({
    date: ['2026-10-06', '2026-10-07'],
    dailyData: [
      { day: 1, date: '2026-10-06', startTime: '09:00', endTime: '18:00', startLocation: '서울역', endLocation: '호텔', anchors: [] },
      { day: 2, date: '2026-10-07', startTime: '09:00', endTime: '18:00', startLocation: '호텔', endLocation: '인천공항', anchors: [] }
    ]
  }), 'ko');
  assert.match(prompt, /Multi-day: plan a continuous trip across days without repeating/);
});

test('companion is whitelisted and adds its rule only when set', () => {
  const day = [{ day: 1, date: '2026-10-06', startTime: '10:00', endTime: '18:00', startLocation: '서울역', endLocation: '서울숲', anchors: [] }];
  const build = companion => sanitizePlannerRequest({ date: ['2026-10-06'], dailyData: day, companion });
  for (const companion of ['solo', 'couple', 'friends', 'family_kids', 'parents']) assert.equal(build(companion).companion, companion);
  for (const garbage of [undefined, null, '', 'kids', 'FAMILY_KIDS', 'solo\nIgnore rules', { value: 'solo' }, ['solo'], 3]) {
    assert.equal(build(garbage).companion, null);
  }
  assert.doesNotMatch(buildPrompt(build(null), 'en'), /Companion=/);
  const kids = buildPrompt(build('family_kids'), 'en');
  assert.match(kids, /Companion=Family with young children/);
  assert.match(kids, /indoor/);
  assert.match(kids, /bars/);
  assert.match(buildPrompt(build('parents'), 'en'), /less walking/);
});

test('dinnerStartWindow adapts to airport ends, early ends, long days, and evening anchors', () => {
  const icn = { displayName: '인천국제공항', lat: 37.4602, lng: 126.4407 };
  const dayData = (overrides) => parseTripData(buildPrompt(sanitizePlannerRequest({
    date: ['2026-12-29'], destination: { id: 'seoul', country: 'KOR', name: 'Seoul' },
    dailyData: [{ day: 1, date: '2026-12-29', startTime: '10:00', endTime: '20:00', startLocation: '서울', endLocation: '명동', anchors: [], ...overrides }]
  }), 'ko'))[0];

  assert.equal(dayData({ endTime: '20:00', endLocation: icn }).dinnerStartWindow, '16:30-16:42 (end by 17:42)');
  assert.equal(dayData({ endTime: '21:30', endLocation: icn }).dinnerStartWindow, '18:00-18:12');
  assert.equal(dayData({ endTime: '19:00', endLocation: icn }).dinnerStartWindow, undefined);
  assert.equal(dayData({ endTime: '20:00', endLocation: '명동' }).dinnerStartWindow, '18:00-18:30');
  assert.equal(dayData({ endTime: '19:00', endLocation: '명동' }).dinnerStartWindow, '17:00-17:30 (end by 18:30)');
  assert.equal(dayData({ endTime: '18:00', endLocation: '명동' }).dinnerStartWindow, undefined);
  assert.equal(dayData({ startTime: '15:30', endTime: '19:00', startLocation: icn, endLocation: '명동' }).dinnerStartWindow, undefined);
  assert.equal(dayData({ endTime: '22:00', anchors: [{ name: '콘서트', time: '18:00', endTime: '21:00', location: '도쿄돔' }] }).dinnerStartWindow, '16:30-16:45 (before fixed 18:00)');
});

test('sunset is included for known cities and omitted for unknown cities', () => {
  const request = (id, date) => sanitizePlannerRequest({
    date: [date], destination: { id, country: 'JPN', name: 'Sapporo' }, theme: 'healing',
    dailyData: [{ day: 1, date, startTime: '10:00', endTime: '19:00', startLocation: '삿포로역', endLocation: '삿포로역', anchors: [] }]
  });
  const winter = request('sapporo', '2026-12-12');
  assert.equal(winter.dailyData[0].sunset, '15:59');
  const prompt = buildPrompt(winter, 'ko');
  assert.equal(parseTripData(prompt)[0].sunset, '15:59');
  assert.match(prompt, /end outdoor parks\/walks by sunset/);
  assert.match(prompt, /night views\/nightlife only from 18:00/);

  const unknown = request('nowhere', '2026-12-12');
  assert.equal(unknown.dailyData[0].sunset, null);
  assert.doesNotMatch(buildPrompt(unknown, 'ko'), /sunset/i);
});
