import test from 'node:test';
import assert from 'node:assert/strict';
import { toPlannerDraft } from '../src/domains/planner/services/planner-draft.mjs';
import { scheduleFlexibleVisits } from '../src/domains/planner/services/schedule-flexible-visits.mjs';
import { findPlannerRequestIssue } from '../functions/planner-request-validation.mjs';
import { destinations } from '../src/domains/planner/services/travel-destinations.mjs';
import { travelRegion } from '../functions/travel-region.mjs';

import {
  enforcePlannerConstraints,
  mergedSameDayVisits,
  normalizePlannerRequest
} from '../src/domains/planner/services/planner-constraints.mjs';

const flatRequest = {
  date: ['2026-06-29'],
  startTime: '09:06',
  endTime: '21:06',
  startLocation: '서울특별시 중구 동호로 신라호텔서울',
  endLocation: '인천광역시 중구 공항로 인천공항 (ICN)',
  anchorSchedules: [{
    day: 1,
    name: '국립중앙박물관 견학',
    time: '11:02',
    endTime: '14:02',
    location: '국립중앙박물관'
  }]
};

test('travel pace survives normalization without changing the fixed schedule', () => {
  const generated = [{ day: 1, date: flatRequest.date[0], scheduleItems: [] }];
  const original = enforcePlannerConstraints(generated, flatRequest);
  for (const pace of ['relaxed', 'balanced', 'packed']) {
    const request = normalizePlannerRequest({ ...flatRequest, pace });
    assert.equal(request.pace, pace);
    assert.equal(findPlannerRequestIssue(request), null);
    assert.deepEqual(enforcePlannerConstraints(generated, request), original);
  }
});

test('overnight places connect each day to the next without changing the trip endpoints', () => {
  const hotelA = {placeId:'hotel-a',displayName:'첫 숙소',formattedAddress:'서울 종로',lat:37.5,lng:127};
  const hotelB = {placeId:'hotel-b',displayName:'둘째 숙소',formattedAddress:'서울 마포',lat:37.6,lng:126.9};
  const request = {date:['2026-10-01','2026-10-02','2026-10-03','2026-10-04'],startTime:'09:00',endTime:'18:00',
    startLocation:'서울역',endLocation:'인천공항',overnightLocations:[hotelA,hotelB,hotelB]};
  const days = normalizePlannerRequest(request).dailyData;
  assert.deepEqual(days.map(day => [day.startLocation,day.endLocation]), [
    ['서울역',hotelA],[hotelA,hotelB],[hotelB,hotelB],[hotelB,'인천공항']
  ]);
  const result = enforcePlannerConstraints(request.date.map((date,index) => ({day:index + 1,date,scheduleItems:[]})),request);
  assert.deepEqual(result.map(day => [day.scheduleItems[0].location,day.scheduleItems.at(-1).location]), [
    ['서울역','첫 숙소'],['첫 숙소','둘째 숙소'],['둘째 숙소','둘째 숙소'],['둘째 숙소','인천공항']
  ]);
});

test('lodging selections and edited trip endpoints override stale derived daily boundaries', () => {
  const request = { date: ['2026-10-01', '2026-10-02'], startTime: '09:00', endTime: '18:00',
    startLocation: '새 출발지', endLocation: '새 도착지', overnightLocations: ['선택한 숙소'],
    dailyData: [
      { day: 1, date: '2026-10-01', startLocation: '옛 출발지', endLocation: '옛 공항' },
      { day: 2, date: '2026-10-02', startLocation: '옛 출발지', endLocation: '옛 공항' },
    ] };
  const normalized = normalizePlannerRequest(request);
  assert.deepEqual(normalized.dailyData.map(day => [day.startLocation, day.endLocation]),
    [['새 출발지', '선택한 숙소'], ['선택한 숙소', '새 도착지']]);
  assert.equal(findPlannerRequestIssue(normalized), null);
  request.startLocation = '';
  assert.equal(findPlannerRequestIssue(normalizePlannerRequest(request)).reason, 'missing-location');
});

test('short generated visits are omitted without changing fixed appointments', () => {
  const request = { date: ['2026-10-09'], startTime: '09:00', endTime: '14:00',
    startLocation: '호텔 포코 성수', endLocation: '서울역',
    anchorSchedules: [{ day: 1, name: '남산서울타워 관람', time: '11:00', endTime: '12:00', location: '남산서울타워' }] };
  const visit = (title, type, category, time, endTime) => ({ title, type, time, endTime,
    location: '남산서울타워', placeIntent: { purpose: title, category, nearLocation: '남산서울타워' } });
  const generated = [{ day: 1, scheduleItems: [
    visit('짧은 카페', 'dining', 'cafe', '09:30', '09:49'),
    visit('점심 식사', 'dining', 'restaurant', '12:10', '13:00'),
    visit('충분한 식사', 'dining', 'restaurant', '12:30', '13:30')
  ] }];
  const result = enforcePlannerConstraints(generated, request);
  assert.deepEqual(result[0].scheduleItems.map(item => item.title), [
    '출발 · 호텔 포코 성수', '남산서울타워 관람', '충분한 식사', '도착 · 서울역'
  ]);
  assert.deepEqual(enforcePlannerConstraints(result, request), result);
});

test('a generated visit overlapping a timed appointment is omitted; touching or flexible ones remain', () => {
  const request = { date: ['2026-10-06'], startTime: '09:00', endTime: '18:00', startLocation: '서울역', endLocation: '서울역',
    anchorSchedules: [{ day: 1, name: '롯데월드타워 약속', time: '11:40', endTime: '12:40', location: '롯데월드타워' },
      { day: 1, name: '창덕궁', time: '15:00', endTime: '16:00', location: '창덕궁', flexible: true }] };
  const visit = (title, time, endTime) => ({ title, type: 'dining', time, endTime, location: '롯데월드타워',
    placeIntent: { purpose: title, category: 'cafe', nearLocation: '롯데월드타워' } });
  const generated = [{ day: 1, scheduleItems: [visit('겹치는 카페', '11:35', '12:40'), visit('붙은 카페', '12:40', '13:10'),
    visit('임시 시간 옆 카페', '15:30', '16:30')] }];
  const result = enforcePlannerConstraints(generated, request);
  assert.deepEqual(result[0].scheduleItems.map(item => item.title),
    ['출발 · 서울역', '롯데월드타워 약속', '붙은 카페', '창덕궁', '임시 시간 옆 카페', '도착 · 서울역']);
});

test('an airport day keeps 150 minutes free before arrival; other destinations keep late visits', () => {
  const visit = (title, time, endTime) => ({ title, type: 'dining', time, endTime, location: '경복궁',
    placeIntent: { purpose: title, category: 'restaurant', nearLocation: '경복궁' } });
  const generated = () => [{ day: 1, scheduleItems: [visit('점심', '12:00', '13:00'), visit('이른 저녁', '17:30', '18:30'), visit('늦은 저녁', '19:30', '20:30')] }];
  const titles = endLocation => enforcePlannerConstraints(generated(), { date: ['2026-10-06'], startTime: '09:00', endTime: '21:00',
    startLocation: '서울역', endLocation, anchorSchedules: [] })[0].scheduleItems.map(item => item.title);
  assert.deepEqual(titles('인천국제공항 제1여객터미널'), ['출발 · 서울역', '점심', '이른 저녁', '도착 · 인천국제공항 제1여객터미널']);
  assert.deepEqual(titles('Aéroport de Paris-Charles de Gaulle').length, 4);
  assert.deepEqual(titles('서울역'), ['출발 · 서울역', '점심', '이른 저녁', '늦은 저녁', '도착 · 서울역']);
});

test('a nearby airport keeps the afternoon: the buffer follows the airport\'s distance to the trip city', () => {
  const visit = (title, time, endTime) => ({ title, type: 'attraction', time, endTime, location: '제주시',
    placeIntent: { purpose: title, category: 'museum', nearLocation: '제주국제공항' } });
  const titles = (endLocation, id) => enforcePlannerConstraints([{ day: 1, scheduleItems: [visit('오전', '10:30', '12:00'),
    visit('늦은 오후', '16:30', '18:00')] }], { date: ['2026-11-19'], startTime: '08:00', endTime: '19:00',
    destination: { id, country: 'KOR', name: id }, startLocation: endLocation, endLocation, anchorSchedules: [] })[0].scheduleItems.map(item => item.title);
  const cju = { placeId: 'cju', displayName: '제주국제공항', formattedAddress: '제주특별자치도 제주시 공항로 2', lat: 33.5070772, lng: 126.4934311 };
  const icn = { placeId: 'icn', displayName: '인천국제공항', formattedAddress: '인천광역시 중구 공항로 272', lat: 37.4602, lng: 126.4407 };
  // Jeju: 45 minutes, so an 18:00 finish before a 19:00 airport arrival stays.
  assert.deepEqual(titles(cju, 'jeju'), ['출발 · 제주국제공항', '오전', '늦은 오후', '도착 · 제주국제공항']);
  // Incheon to Seoul still needs well over an hour, so the same finish is removed.
  assert.deepEqual(titles(icn, 'seoul'), ['출발 · 인천국제공항', '오전', '도착 · 인천국제공항']);
  // A day starting at a Seogwipo hotel is about 30 km out: the same finish is removed for a Jeju Airport end.
  const hotel = { placeId: 'hotel', displayName: '서귀포 호텔', formattedAddress: '제주특별자치도 서귀포시', lat: 33.2541, lng: 126.5601 };
  const fromHotel = enforcePlannerConstraints([{ day: 1, scheduleItems: [visit('오전', '10:30', '12:00'), visit('늦은 오후', '16:30', '18:00')] }],
    { date: ['2026-11-19'], startTime: '10:00', endTime: '19:00', destination: { id: 'jeju', country: 'KOR', name: 'jeju' },
      startLocation: hotel, endLocation: cju, anchorSchedules: [] })[0].scheduleItems.map(item => item.title);
  assert.deepEqual(fromHotel, ['출발 · 서귀포 호텔', '오전', '도착 · 제주국제공항']);
});

test('a dinner slightly past the airport end buffer moves earlier instead of being dropped (Jeju live run)', () => {
  const cju = { placeId: 'cju', displayName: '제주국제공항', formattedAddress: '제주특별자치도 제주시 공항로 2', lat: 33.5070772, lng: 126.4934311 };
  const visit = (title, category, time, endTime) => ({ title, type: category === 'tourist_attraction' ? 'attraction' : 'dining', time, endTime,
    location: '제주시', placeIntent: { purpose: title, category, nearLocation: '제주시' } });
  // Jeju keeps 45 minutes before a 19:00 airport arrival, so visits must end by 18:15.
  const plan = (...items) => planWith([], ...items);
  const planWith = (anchorSchedules, ...items) => enforcePlannerConstraints([{ day: 1, scheduleItems: [visit('점심', 'restaurant', '12:00', '13:30'), ...items] }],
    { date: ['2026-11-23'], startTime: '10:00', endTime: '19:00', destination: { id: 'jeju', country: 'KOR', name: 'jeju' },
      startLocation: cju, endLocation: cju, anchorSchedules })[0].scheduleItems.slice(1, -1).map(item => [item.title, item.time, item.endTime]);
  const market = visit('시장', 'tourist_attraction', '14:45', '16:45');
  for (const dinner of [['17:30', '18:30'], ['18:00', '19:00']])
    assert.deepEqual(plan(market, visit('저녁', 'restaurant', ...dinner)), [['점심', '12:00', '13:30'], ['시장', '14:45', '16:45'], ['저녁', '17:15', '18:15']]);
  // A visit running into the moved slot keeps both: the measured fit lays them out in order without the AI padding.
  assert.deepEqual(plan(visit('시장', 'tourist_attraction', '15:30', '17:30'), visit('저녁', 'restaurant', '18:00', '19:00')),
    [['점심', '12:00', '13:30'], ['시장', '15:30', '17:30'], ['저녁', '17:15', '18:15']]);
  // More than an hour past the limit, a cafe, a slot another dinner already holds, or a second late dinner: still dropped.
  assert.deepEqual(plan(market, visit('저녁', 'restaurant', '19:30', '20:30')).map(([title]) => title), ['점심', '시장']);
  assert.deepEqual(plan(market, visit('카페', 'cafe', '17:30', '18:30')).map(([title]) => title), ['점심', '시장']);
  for (const early of [['16:30', '17:30'], ['16:00', '17:00'], ['15:30', '16:45']])
    assert.deepEqual(plan(visit('이른 저녁', 'restaurant', ...early), visit('저녁', 'restaurant', '18:00', '19:00')).map(([title]) => title), ['점심', '이른 저녁']);
  // The user's own fixed dinner also holds the evening.
  assert.deepEqual(planWith([{ day: 1, name: '흑돼지 예약', time: '16:15', endTime: '17:15', location: '제주시' }],
    visit('저녁', 'restaurant', '18:00', '19:00')).map(([title]) => title), ['점심', '흑돼지 예약']);
  assert.deepEqual(plan(market, visit('흑돼지', 'restaurant', '18:15', '19:15'), visit('해물탕', 'restaurant', '18:15', '19:15')),
    [['점심', '12:00', '13:30'], ['시장', '14:45', '16:45'], ['흑돼지', '17:15', '18:15']]);
});

test('an Incheon end moves a 17:00-18:00 dinner to 16:41 instead of dropping it (Seoul day 2 live run)', () => {
  const icn = { placeId: 'icn', displayName: '인천국제공항', formattedAddress: '인천광역시 중구 공항로 272', lat: 37.4602, lng: 126.4407 };
  const hotel = { placeId: 'hotel', displayName: '명동 호텔', formattedAddress: '서울 중구 명동', lat: 37.5636, lng: 126.9827 };
  const visit = (title, category, time, endTime) => ({ title, type: 'dining', time, endTime, location: '명동',
    placeIntent: { purpose: title, category, nearLocation: '명동' } });
  // From a Myeongdong start, Incheon keeps 139 minutes before a 20:00 arrival, so visits end by 17:41.
  const plan = dinner => enforcePlannerConstraints([{ day: 1, scheduleItems: [visit('점심', 'restaurant', '11:30', '13:00'),
    visit('카페', 'cafe', '14:00', '15:00'), ...(dinner ? [visit('저녁', 'restaurant', ...dinner)] : [])] }],
  { date: ['2026-11-25'], startTime: '10:00', endTime: '20:00', destination: { id: 'seoul', country: 'KOR', name: 'seoul' },
    startLocation: hotel, endLocation: icn, anchorSchedules: [] })[0].scheduleItems.slice(1, -1).map(item => [item.title, item.time, item.endTime]);
  const before = [['점심', '11:30', '13:00'], ['카페', '14:00', '15:00']];
  for (const dinner of [['17:00', '18:00'], ['17:30', '18:30'], ['18:00', '19:00']])
    assert.deepEqual(plan(dinner), [...before, ['저녁', '16:41', '17:41']], dinner.join('-'));
  // A 90-minute food-theme dinner that cannot keep its length after 16:30 is shortened, never under an hour.
  for (const dinner of [['17:00', '18:30'], ['18:00', '19:30']])
    assert.deepEqual(plan(dinner), [...before, ['저녁', '16:30', '17:41']], dinner.join('-'));
  // An earlier start is kept and only the end comes in; a start more than 90 minutes later is still dropped.
  assert.deepEqual(plan(['16:00', '18:00']), [...before, ['저녁', '16:00', '17:41']]);
  assert.deepEqual(plan(['18:30', '19:30']), before);
  // A visit already inside the limit after the new start keeps its slot: the dinner does not jump ahead of it.
  const withExhibit = enforcePlannerConstraints([{ day: 1, scheduleItems: [visit('점심', 'restaurant', '11:30', '13:00'),
    { ...visit('전시', 'tourist_attraction', '16:45', '17:40'), type: 'attraction' }, visit('저녁', 'restaurant', '17:40', '18:40')] }],
  { date: ['2026-11-25'], startTime: '10:00', endTime: '20:00', destination: { id: 'seoul', country: 'KOR', name: 'seoul' },
    startLocation: hotel, endLocation: icn, anchorSchedules: [] })[0].scheduleItems.slice(1, -1).map(item => [item.title, item.time, item.endTime]);
  assert.deepEqual(withExhibit, [['점심', '11:30', '13:00'], ['전시', '16:45', '17:40']]);
  // A transit narration or an afternoon night-view item is removed anyway, so it does not block the move.
  for (const blocker of [visit('인천공항으로 이동', 'tourist_attraction', '17:00', '17:40'), visit('야경 명소', 'tourist_attraction', '16:50', '17:40')]) {
    const day = enforcePlannerConstraints([{ day: 1, scheduleItems: [visit('점심', 'restaurant', '11:30', '13:00'),
      { ...blocker, type: 'attraction' }, visit('저녁', 'restaurant', '17:40', '18:40')] }],
    { date: ['2026-11-25'], startTime: '10:00', endTime: '20:00', destination: { id: 'seoul', country: 'KOR', name: 'seoul' },
      startLocation: hotel, endLocation: icn, anchorSchedules: [] })[0].scheduleItems.slice(1, -1).map(item => [item.title, item.time, item.endTime]);
    assert.deepEqual(day, [['점심', '11:30', '13:00'], ['저녁', '16:41', '17:41']], blocker.title);
  }
});

test('a day starting at an airport keeps the travel buffer free after its start', () => {
  const icn = { placeId: 'icn', displayName: '인천국제공항', formattedAddress: '인천광역시 중구 공항로 272', lat: 37.4602, lng: 126.4407 };
  const hotel = { placeId: 'hotel', displayName: '명동 호텔', formattedAddress: '서울 중구 명동', lat: 37.5636, lng: 126.9827 };
  const visit = (title, time, endTime) => ({ title, type: 'dining', time, endTime, location: '명동',
    placeIntent: { purpose: title, category: 'restaurant', nearLocation: '명동 호텔' } });
  const titles = startLocation => enforcePlannerConstraints([{ day: 1, scheduleItems: [visit('점심', '11:30', '12:30'),
    visit('늦은 점심', '13:30', '14:30')] }], { date: ['2026-11-19'], startTime: '11:00', endTime: '20:00',
    destination: { id: 'seoul', country: 'KOR', name: 'seoul' }, startLocation, endLocation: hotel,
    anchorSchedules: [{ day: 1, name: '공항 라운지', time: '11:00', endTime: '11:20', location: '인천국제공항' }] })[0].scheduleItems.map(item => item.title);
  // Incheon to Myeongdong needs over two hours: the 11:30 lunch goes, the fixed appointment stays.
  assert.deepEqual(titles(icn), ['출발 · 인천국제공항', '공항 라운지', '늦은 점심', '도착 · 명동 호텔']);
  assert.deepEqual(titles('서울역'), ['출발 · 서울역', '공항 라운지', '점심', '늦은 점심', '도착 · 명동 호텔']);
});

test('an Incheon start moves a lunch inside the start buffer to its end instead of dropping it (Seoul day 1 live run)', () => {
  const icn = { placeId: 'icn', displayName: '인천국제공항', formattedAddress: '인천광역시 중구 공항로 272', lat: 37.4602, lng: 126.4407 };
  const visit = (title, category, time, endTime) => ({ title, type: 'dining', time, endTime, location: '명동',
    placeIntent: { purpose: title, category, nearLocation: '명동' } });
  // From Incheon at 10:00, visits start from 12:18 (138 minutes).
  const plan = (startTime, ...items) => enforcePlannerConstraints([{ day: 1, scheduleItems: items }],
    { date: ['2026-11-24'], startTime, endTime: '20:00', destination: { id: 'seoul', country: 'KOR', name: 'seoul' },
      startLocation: icn, endLocation: '서울역', anchorSchedules: [] })[0].scheduleItems.slice(1, -1).map(item => [item.title, item.time, item.endTime]);
  const cafe = visit('카페', 'cafe', '13:30', '15:30');
  // The live 10:00-13:00 lunch keeps its 13:00 end, extended to the one-hour minimum.
  assert.deepEqual(plan('10:00', visit('점심', 'restaurant', '10:00', '13:00'), cafe), [['점심', '12:18', '13:18'], ['카페', '13:30', '15:30']]);
  assert.deepEqual(plan('10:00', visit('점심', 'restaurant', '11:30', '13:30'), cafe), [['점심', '12:18', '13:30'], ['카페', '13:30', '15:30']]);
  // Only the latest meal in the buffer moves (the lunch, not a breakfast), and not when the day already has a lunch after it.
  assert.deepEqual(plan('10:00', visit('아침', 'restaurant', '10:00', '11:00'), visit('점심', 'restaurant', '11:00', '12:00')),
    [['점심', '12:18', '13:18']]);
  assert.deepEqual(plan('10:00', visit('점심', 'restaurant', '11:00', '12:00'), visit('늦은 점심', 'restaurant', '12:30', '13:30')),
    [['늦은 점심', '12:30', '13:30']]);
  // A later lunch that is removed anyway (past a Gimpo end buffer, or over the user's fixed slot) does not count.
  const icnTo = (endLocation, anchorSchedules, ...items) => enforcePlannerConstraints([{ day: 1, scheduleItems: items }],
    { date: ['2026-11-24'], startTime: '10:00', endTime: endLocation === '서울역' ? '20:00' : '15:30',
      destination: { id: 'seoul', country: 'KOR', name: 'seoul' }, startLocation: icn, endLocation, anchorSchedules })[0]
    .scheduleItems.slice(1, -1).map(item => [item.title, item.time, item.endTime]);
  const late = visit('늦은 점심', 'restaurant', '13:00', '14:00');
  assert.deepEqual(icnTo('서울역', [{ day: 1, name: '공연', time: '13:30', endTime: '15:00', location: '명동' }], visit('점심', 'restaurant', '11:00', '12:00'), late),
    [['점심', '12:18', '13:18'], ['공연', '13:30', '15:00']]);
  const gimpo = { placeId: 'gmp', displayName: '김포국제공항', formattedAddress: '서울 강서구 하늘길 112', lat: 37.5587, lng: 126.7945 };
  assert.deepEqual(icnTo(gimpo, [], visit('점심', 'restaurant', '10:30', '11:30'), late).map(([title]) => title), ['점심']);
  // A cafe is not moved, and a buffer ending after 14:00 is too late for lunch.
  assert.deepEqual(plan('10:00', visit('카페', 'cafe', '10:30', '11:30')), []);
  assert.deepEqual(plan('13:00', visit('점심', 'restaurant', '13:30', '14:30')), []);
});

test('untimed required visits get valid slots while reservation times remain fixed', async () => {
  const request = { ...flatRequest, date: ['2030-10-01'], startTime: '09:00', endTime: '18:00',
    anchorSchedules: [
      { day: 1, name: '공연', location: '공연장', time: '15:00', endTime: '16:00' },
      { day: 1, name: '서울숲', location: '서울숲', flexible: true, stayMinutes: 60 },
      { day: 1, name: '경복궁', location: '경복궁', flexible: true, stayMinutes: 90 }
    ] };
  const { request: placed, issue } = await scheduleFlexibleVisits(request, {
    travelMinutes: async () => 30,
    hoursStatus: async () => 'unknown'
  });
  assert.equal(issue, null);
  assert.deepEqual(placed.anchorSchedules.map(anchor => [anchor.name, anchor.time, anchor.endTime]), [
    ['공연', '15:00', '16:00'], ['서울숲', '09:30', '10:30'], ['경복궁', '11:00', '12:30']
  ]);
  assert.equal(request.anchorSchedules[1].time, undefined);
  assert.equal(placed.anchorSchedules[1].flexible, true);
  assert.equal(toPlannerDraft(normalizePlannerRequest(placed)).anchorSchedules[1].flexible, true);
  assert.equal(findPlannerRequestIssue(normalizePlannerRequest(placed)), null);
  const [day] = enforcePlannerConstraints([{ day: 1, scheduleItems: [] }], placed);
  assert.deepEqual(day.scheduleItems.filter(item => item.type === 'AnchorSchedule').map(item => item.title),
    ['서울숲', '경복궁', '공연']);
  assert.deepEqual(day.scheduleItems.filter(item => item.type === 'AnchorSchedule').map(item => item.flexible === true), [true, true, false]);
  assert.deepEqual(day.scheduleItems.filter(item => item.type === 'AnchorSchedule').map(item => item.duration),
    ['필수 방문지', '필수 방문지', '고정 일정']);
});

test('an untimed visit that cannot fit is rejected rather than silently dropped', async () => {
  const request = { ...flatRequest, date: ['2030-10-01'], startTime: '09:00', endTime: '10:00',
    anchorSchedules: [{ day: 1, name: '서울숲', location: '서울숲', flexible: true, stayMinutes: 60 }] };
  const result = await scheduleFlexibleVisits(request, { travelMinutes: async () => 30 });
  assert.deepEqual(result.issue, { reason: 'flexible-visit-space', day: 1, anchorIndex: 0 });
  assert.equal(result.request, request);
});

test('measured journeys and known opening hours place a visit after a closed slot', async () => {
  const request = { ...flatRequest, date: ['2030-10-01'], startTime: '09:00', endTime: '18:00',
    startLocation: '출발지', endLocation: '도착지', anchorSchedules: [
      { day: 1, name: '공연', location: '공연장', time: '13:00', endTime: '14:00' },
      { day: 1, name: '박물관', location: '박물관', flexible: true, stayMinutes: 60 }
    ] };
  const routes = { '출발지:박물관': 90, '박물관:공연장': 45, '박물관:도착지': 30 };
  const checked = [];
  const result = await scheduleFlexibleVisits(request, {
    travelMinutes: async (from, to) => routes[`${from}:${to}`] ?? 30,
    hoursStatus: async (_anchor, _date, start) => { checked.push(start); return start < '11:00' ? 'conflict' : 'regular'; }
  });
  assert.equal(result.issue, null);
  assert.deepEqual(checked, ['10:30', '10:45', '11:00']);
  assert.deepEqual(result.request.anchorSchedules.map(anchor => [anchor.time, anchor.endTime]),
    [['13:00', '14:00'], ['11:00', '12:00']]);
});

test('verified closure blocks generation instead of pretending the venue is open', async () => {
  const request = { ...flatRequest, date: ['2030-10-01'], startTime: '09:00', endTime: '18:00',
    anchorSchedules: [{ day: 1, name: '박물관', location: '박물관', flexible: true, stayMinutes: 60 }] };
  const result = await scheduleFlexibleVisits(request, {
    travelMinutes: async () => 0, hoursStatus: async () => 'closed'
  });
  assert.equal(result.issue.reason, 'flexible-visit-hours');
  assert.equal(result.request, request);
});

test('a failed map lookup cannot turn an unmeasured journey into a feasible visit', async () => {
  const request = { ...flatRequest, date: ['2030-10-01'], startTime: '09:00', endTime: '18:00',
    anchorSchedules: [{ day: 1, name: '박물관', location: '박물관', flexible: true, stayMinutes: 60 }] };
  const result = await scheduleFlexibleVisits(request, {
    travelMinutes: async () => null, hoursStatus: async () => 'regular'
  });
  assert.deepEqual(result.issue, { reason: 'flexible-visit-route', day: 1, anchorIndex: 0 });
  assert.equal(result.request, request);
});

test('recommendation-only empty days get authoritative boundaries and anchors exactly once', () => {
  const result = enforcePlannerConstraints([{ day: 1, date: flatRequest.date[0], scheduleItems: [] }], flatRequest);
  assert.deepEqual(result[0].scheduleItems.map(i => i.type), ['departure', 'AnchorSchedule', 'arrival']);
  assert.equal(result[0].scheduleItems[1].time, '11:02');
  assert.equal(result[0].scheduleItems[1].location, '국립중앙박물관');
  assert.deepEqual(enforcePlannerConstraints(result, flatRequest), result);
});

test('inserted anchors are sorted into the day, while genuine model overflow past midnight is removed', () => {
  const visits = [
    {type:'leisure',time:'10:00',endTime:'11:00',title:'산책',location:'서울역',placeIntent:{purpose:'산책'}},
    {type:'leisure',time:'15:00',endTime:'16:00',title:'카페',location:'서울역',placeIntent:{purpose:'카페'}},
    {type:'leisure',time:'01:00',endTime:'02:00',title:'다음날 방문',location:'서울역',placeIntent:{purpose:'야식'}}
  ];
  const [day] = enforcePlannerConstraints([{day:1,scheduleItems:visits}],flatRequest);
  assert.deepEqual(day.scheduleItems.map(i=>i.time),['09:06','10:00','11:02','15:00','21:06']);
});

test('daytime night-only suggestions are removed while an ordinary visit remains', () => {
  const request={date:['2026-09-29'],startTime:'09:00',endTime:'21:00',
    startLocation:'서울역',endLocation:'서울역',anchorSchedules:[]};
  const [day]=enforcePlannerConstraints([{scheduleItems:[
    {type:'attraction',title:'경복궁 야간 특별 관람',time:'16:17',endTime:'17:47',location:'경복궁',
      placeIntent:{purpose:'경복궁 야간 특별 관람',category:'tourist_attraction'}},
    {type:'attraction',title:'경복궁 야간 특별 관람',time:'19:00',endTime:'20:00',location:'경복궁',
      placeIntent:{purpose:'경복궁 야간 특별 관람',category:'tourist_attraction'}},
    {type:'attraction',title:'북촌 산책',time:'18:30',endTime:'19:30',location:'북촌'}
  ]}],request);
  assert.equal(day.scheduleItems.some(item=>item.title==='경복궁 야간 특별 관람'),false);
  assert.equal(day.scheduleItems.some(item=>item.title==='북촌 산책'),true);
});

test('near-location intents remain visits, not departure/arrival or anchor identities', () => {
  const request={date:['2026-10-20'],startTime:'09:00',endTime:'18:00',startLocation:'서울역',endLocation:'서울역',
    anchorSchedules:[{day:1,name:'박물관 예약',location:'박물관',time:'13:00',endTime:'14:00'}]};
  const visit=(purpose,nearLocation,time,endTime)=>({type:'dining',title:purpose,location:nearLocation,time,endTime,
    placeIntent:{purpose,nearLocation,category:'restaurant'}});
  const [day]=enforcePlannerConstraints([{scheduleItems:[visit('아침','서울역','09:30','10:30'),
    visit('점심','박물관','14:00','15:00'),visit('저녁','서울역','16:00','17:00')]}],request);
  assert.equal(day.scheduleItems.filter(i=>i.type==='dining').length,3);
  assert.equal(day.scheduleItems.filter(i=>i.type==='AnchorSchedule').length,1);
  assert.equal(day.scheduleItems[0].type,'departure');
  assert.equal(day.scheduleItems.at(-1).type,'arrival');
});

test('actual map routes own transit facts even when the model invents KTX text and fare', () => {
  const request={date:['2026-10-20'],startTime:'10:00',endTime:'11:00',startLocation:'서울역',endLocation:'인천국제공항',anchorSchedules:[]};
  const modelItems=[
    {type:'attraction',title:'서울역 출발',location:'서울역',time:'10:00',endTime:'',transitInfo:'KTX로 공항 이동',practicalInfo:{estimatedCost:'KTX 요금 ₩59,800'}},
    {type:'attraction',title:'공항 도착',location:'인천국제공항',time:'11:00',endTime:'',transitInfo:'KTX 약 1시간',practicalInfo:{estimatedCost:'KTX 요금 ₩59,800'}},
  ];
  const [day]=enforcePlannerConstraints([{day:1,scheduleItems:modelItems}],request);
  assert.deepEqual(day.scheduleItems.map(item=>item.type),['departure','arrival']);
  assert.deepEqual(day.scheduleItems.map(item=>item.transitInfo),['','']);
  assert.deepEqual(day.scheduleItems.map(item=>item.practicalInfo?.estimatedCost || ''),['','']);
});

test('editing a previously normalized request rebuilds daily constraints from the current draft', () => {
  const draft = toPlannerDraft(normalizePlannerRequest(flatRequest));
  draft.date = ['2026-10-01'];
  draft.startTime = '10:00';
  draft.anchorSchedules = [];
  const request = normalizePlannerRequest(draft);
  assert.equal(request.dailyData[0].date, '2026-10-01');
  assert.equal(request.dailyData[0].startTime, '10:00');
  assert.deepEqual(request.dailyData[0].anchors, []);
});

test('flat form fields are converted to optimizer dailyData', () => {
  const normalized = normalizePlannerRequest(flatRequest);

  assert.equal(normalized.dailyData.length, 1);
  assert.equal(normalized.dailyData[0].startLocation, flatRequest.startLocation);
  assert.equal(normalized.dailyData[0].endLocation, flatRequest.endLocation);
  assert.deepEqual(normalized.dailyData[0].anchors, flatRequest.anchorSchedules);
});

test('daily custom times are assigned to their matching day', () => {
  const normalized = normalizePlannerRequest({
    ...flatRequest,
    date: ['2026-06-29', '2026-06-30'],
    dailyTimes: [
      { day: 1, startTime: '08:00', endTime: '18:00' },
      { day: 2, startTime: '10:00', endTime: '22:00' }
    ]
  });

  assert.equal(normalized.dailyData[0].startTime, '08:00');
  assert.equal(normalized.dailyData[1].startTime, '10:00');
  assert.equal(normalized.dailyData[1].endTime, '22:00');
});

test('cleared custom times remain empty so client/server validation cannot accept hidden global defaults', () => {
  const normalized = normalizePlannerRequest({ ...flatRequest,
    dailyTimes: [{ day: 1, startTime: '', endTime: '', isCustom: true }] });
  assert.equal(normalized.dailyData[0].startTime, '');
  assert.equal(normalized.dailyData[0].endTime, '');
});

test('AI output is bounded by the exact selected locations and includes anchors', () => {
  const generatedDays = [{
    day: 1,
    date: '2026-06-29',
    theme: '휴식',
    scheduleItems: [
      { time: '10:00', endTime: '12:30', type: 'attraction', title: '서울숲', location: '서울숲' },
      { time: '19:00', endTime: '20:30', type: 'dining', title: '상암동 맛집', location: '상암동' }
    ]
  }];

  const [day] = enforcePlannerConstraints(generatedDays, flatRequest, 'ko');

  assert.equal(day.scheduleItems[0].type, 'departure');
  assert.equal(day.scheduleItems[0].time, '09:06');
  assert.equal(day.scheduleItems[0].location, flatRequest.startLocation);
  assert.equal(day.scheduleItems.at(-1).type, 'arrival');
  assert.equal(day.scheduleItems.at(-1).time, '21:06');
  assert.equal(day.scheduleItems.at(-1).location, flatRequest.endLocation);

  const anchor = day.scheduleItems.find(item => item.type === 'AnchorSchedule');
  assert.equal(anchor.title, '국립중앙박물관 견학');
  assert.equal(anchor.time, '11:02');
  assert.equal(anchor.endTime, '14:02');
  assert.equal(anchor.location, '국립중앙박물관');
});

test('an AI anchor with a rephrased title is merged, not duplicated', () => {
  const generatedDays = [{
    day: 1,
    scheduleItems: [
      { time: '09:30', type: 'attraction', title: '남산 산책', location: '남산공원' },
      // Gemini kept the time/location but rewrote the title
      {
        time: '11:02',
        endTime: '14:02',
        type: 'AnchorSchedule',
        title: '국립중앙박물관 상설전 관람',
        description: '한국 대표 유물을 관람합니다.',
        location: '서울특별시 용산구 서빙고로 137 국립중앙박물관'
      }
    ]
  }];

  const [day] = enforcePlannerConstraints(generatedDays, flatRequest, 'ko');

  const anchorItems = day.scheduleItems.filter(item => item.type === 'AnchorSchedule');
  assert.equal(anchorItems.length, 1);
  assert.equal(anchorItems[0].title, '국립중앙박물관 견학');
  assert.equal(anchorItems[0].time, '11:02');
  // The AI's richer description survives the merge
  assert.equal(anchorItems[0].description, '한국 대표 유물을 관람합니다.');
});

test('two user anchors never produce more than two anchor items', () => {
  const request = {
    ...flatRequest,
    anchorSchedules: [
      { day: 1, name: '박물관 견학', time: '11:00', endTime: '13:00', location: '국립중앙박물관' },
      { day: 1, name: '한강 유람선', time: '17:00', endTime: '18:30', location: '여의도 한강공원' }
    ]
  };
  const generatedDays = [{
    day: 1,
    scheduleItems: [
      { time: '11:00', endTime: '13:00', type: 'AnchorSchedule', title: '국립중앙박물관 관람', location: '국립중앙박물관' },
      { time: '14:00', type: 'dining', title: '용산 맛집', location: '용산역' },
      { time: '17:00', endTime: '18:30', type: 'AnchorSchedule', title: '한강 크루즈 탑승', location: '여의도 한강공원 유람선 선착장' }
    ]
  }];

  const [day] = enforcePlannerConstraints(generatedDays, request, 'ko');

  const anchorItems = day.scheduleItems.filter(item => item.type === 'AnchorSchedule');
  assert.equal(anchorItems.length, 2);
  assert.deepEqual(anchorItems.map(item => item.title), ['박물관 견학', '한강 유람선']);
});

test('an anchor the AI scheduled at the wrong time is corrected in place', () => {
  const generatedDays = [{
    day: 1,
    scheduleItems: [
      { time: '13:00', type: 'attraction', title: '국립중앙박물관 견학', location: '국립중앙박물관' }
    ]
  }];

  const [day] = enforcePlannerConstraints(generatedDays, flatRequest, 'ko');

  const anchorItems = day.scheduleItems.filter(item => item.type === 'AnchorSchedule');
  assert.equal(anchorItems.length, 1);
  assert.equal(anchorItems[0].time, '11:02');
  const museumItems = day.scheduleItems.filter(item => isMuseum(item.location));
  assert.equal(museumItems.length, 1);
});

test('AnchorSchedule items the user never selected are demoted to attractions', () => {
  const generatedDays = [{
    day: 1,
    scheduleItems: [
      { time: '11:02', endTime: '14:02', type: 'AnchorSchedule', title: '국립중앙박물관 견학', location: '국립중앙박물관' },
      { time: '16:00', type: 'AnchorSchedule', title: '광장시장 먹거리 투어', location: '광장시장' }
    ]
  }];

  const [day] = enforcePlannerConstraints(generatedDays, flatRequest, 'ko');

  const anchorItems = day.scheduleItems.filter(item => item.type === 'AnchorSchedule');
  assert.equal(anchorItems.length, 1);
  assert.equal(anchorItems[0].title, '국립중앙박물관 견학');
  const demoted = day.scheduleItems.find(item => item.title === '광장시장 먹거리 투어');
  assert.equal(demoted.type, 'attraction');
});

function isMuseum(location) {
  return typeof location === 'string' && location.includes('국립중앙박물관');
}

test('an AI endpoint that already matches is corrected instead of duplicated', () => {
  const generatedDays = [{
    day: 1,
    scheduleItems: [
      { time: '09:30', type: 'attraction', title: '호텔 출발', location: flatRequest.startLocation },
      { time: '20:00', endTime: '20:30', type: 'attraction', title: '공항 도착', location: flatRequest.endLocation }
    ]
  }];

  const [day] = enforcePlannerConstraints(generatedDays, { ...flatRequest, anchorSchedules: [] }, 'ko');

  assert.equal(day.scheduleItems.length, 2);
  assert.equal(day.scheduleItems[0].time, '09:06');
  assert.equal(day.scheduleItems[1].time, '21:06');
  assert.equal(day.scheduleItems[1].endTime, '');
});

test('an AI item scheduled past the day end time is dropped instead of leaving the arrival out of order', () => {
  // Reproduces a real report: the AI appended a bogus "moving to the
  // airport" leisure stop after dinner, running past midnight, instead of
  // ending the day at endLocation/endTime. Because its location text never
  // matched endLocation, the old code just pushed the forced arrival after
  // it — putting a 21:56 item after a 23:40 one.
  const request = {
    ...flatRequest,
    endTime: '21:56',
    anchorSchedules: []
  };
  const generatedDays = [{
    day: 1,
    scheduleItems: [
      { time: '20:27', endTime: '21:57', type: 'dining', title: '이태원 저녁 식사', location: '서울 이태원' },
      { time: '23:40', endTime: '02:36', type: 'leisure', title: '인천국제공항 이동', location: '인천공항 이동경로' }
    ]
  }];

  const [day] = enforcePlannerConstraints(generatedDays, request, 'ko');

  const bogus = day.scheduleItems.find(item => item.title === '인천국제공항 이동');
  assert.equal(bogus, undefined, 'the overflow item should be dropped, not just pushed past');

  const last = day.scheduleItems.at(-1);
  assert.equal(last.type, 'arrival');
  assert.equal(last.time, '21:56');
  assert.equal(last.location, request.endLocation);

  // Chronological order holds for every remaining item.
  for (let i = 1; i < day.scheduleItems.length; i++) {
    const prevTime = day.scheduleItems[i - 1].time;
    const currTime = day.scheduleItems[i].time;
    assert.ok(prevTime <= currTime, `expected ${prevTime} <= ${currTime} at index ${i}`);
  }
});

test('an overflow item whose time wrapped past midnight is still dropped (not mistaken for early morning)', () => {
  // Real report: the AI's bogus "moving to the airport" item landed at
  // "01:33" (past midnight) instead of a time like "23:40". Compared as
  // raw HH:MM minutes, "01:33" (93) looks earlier than "21:56" (1316), so
  // a naive filter/sort would treat it as an early-morning item instead of
  // recognizing it rolled into the next day — leaving it in place ahead of
  // the forced arrival, or sorting it to the very front of the day.
  const request = {
    ...flatRequest,
    endTime: '21:56',
    anchorSchedules: []
  };
  const generatedDays = [{
    day: 1,
    scheduleItems: [
      { time: '20:48', endTime: '21:18', type: 'leisure', title: '광화문 이동', location: '광화문' },
      { time: '21:33', endTime: '23:03', type: 'dining', title: '광화문 맛집 저녁 식사', location: '광화문' },
      { time: '01:33', endTime: '02:59', type: 'leisure', title: '인천국제공항 (ICN) 이동', location: '인천공항 이동경로' }
    ]
  }];

  const [day] = enforcePlannerConstraints(generatedDays, request, 'ko');

  const bogus = day.scheduleItems.find(item => item.title === '인천국제공항 (ICN) 이동');
  assert.equal(bogus, undefined, 'the post-midnight overflow item should be dropped');

  const last = day.scheduleItems.at(-1);
  assert.equal(last.type, 'arrival');
  assert.equal(last.time, '21:56');

  // "광화문 이동" (20:48) must not have been sorted after "01:33" as if the
  // wrapped time were legitimately earlier in the day — full chronological
  // order must hold for every remaining item.
  assert.equal(day.scheduleItems[0].time, flatRequest.startTime);
  for (let i = 1; i < day.scheduleItems.length; i++) {
    const prevTime = day.scheduleItems[i - 1].time;
    const currTime = day.scheduleItems[i].time;
    assert.ok(prevTime <= currTime, `expected ${prevTime} <= ${currTime} at index ${i}`);
  }
});

test('an anchor scheduled at/after the day end time survives the overflow trim', () => {
  const request = {
    ...flatRequest,
    endTime: '21:56',
    anchorSchedules: [
      { day: 1, name: '심야 이벤트', time: '22:30', endTime: '23:30', location: '서울 어딘가' }
    ]
  };
  const generatedDays = [{
    day: 1,
    scheduleItems: [
      { time: '22:30', endTime: '23:30', type: 'AnchorSchedule', title: '심야 이벤트', location: '서울 어딘가' }
    ]
  }];

  const [day] = enforcePlannerConstraints(generatedDays, request, 'ko');

  const anchor = day.scheduleItems.find(item => item.type === 'AnchorSchedule');
  assert.ok(anchor, 'user-selected anchors must never be dropped by the overflow trim');
  assert.equal(anchor.time, '22:30');
});

test('trailing "moving to X" narration items are dropped so arrival follows the last real visit directly', () => {
  // 실제 재현: 저녁 식사 다음 "서울역으로 이동" -> "인천국제공항으로 이동"
  // 두 개의 가짜 이동 항목이 붙어 있었다. 둘 다 목적지(인천공항) 자체가
  // 아니고, 실제 다구간 여정을 항목으로 쪼갠 것뿐이라 전부 제거하고
  // 도착 항목이 마지막 실제 방문 바로 다음에 오게 한다.
  const request = {
    ...flatRequest,
    endTime: '21:56',
    anchorSchedules: []
  };
  const generatedDays = [{
    day: 1,
    scheduleItems: [
      { time: '19:56', endTime: '21:26', type: 'dining', title: '광화문 근처에서 저녁 식사', location: '광화문' },
      { time: '21:43', endTime: '22:13', type: 'leisure', title: '서울역으로 이동', location: '서울역' },
      { time: '23:31', endTime: '03:27', type: 'leisure', title: '인천국제공항으로 이동', location: '인천국' }
    ]
  }];

  const [day] = enforcePlannerConstraints(generatedDays, request, 'ko');

  const narrationItems = day.scheduleItems.filter(item => /이동/.test(item.title) && item.type !== 'departure' && item.type !== 'arrival');
  assert.deepEqual(narrationItems, [], 'no leftover "이동" narration items should remain');

  const last = day.scheduleItems.at(-1);
  assert.equal(last.type, 'arrival');
  assert.equal(last.time, '21:56');

  const dinnerIndex = day.scheduleItems.findIndex(item => item.title === '광화문 근처에서 저녁 식사');
  assert.equal(dinnerIndex, day.scheduleItems.length - 2, 'arrival must sit immediately after the last real visit');
});

test('a genuine trailing leisure visit that is not transit narration survives', () => {
  const request = {
    ...flatRequest,
    endTime: '21:56',
    anchorSchedules: []
  };
  const generatedDays = [{
    day: 1,
    scheduleItems: [
      { time: '19:56', endTime: '20:26', type: 'dining', title: '저녁 식사', location: '광화문' },
      { time: '20:40', endTime: '21:10', type: 'leisure', title: '광화문 야경 감상', location: '광화문' }
    ]
  }];

  const [day] = enforcePlannerConstraints(generatedDays, request, 'ko');

  const nightView = day.scheduleItems.find(item => item.title === '광화문 야경 감상');
  assert.ok(nightView, 'a real leisure stop without "이동" wording must not be stripped');
});

test('each day of a multi-day trip is capped by its own end time, independent of the others', () => {
  const request = {
    date: ['2026-08-18', '2026-08-19'],
    dailyData: [
      { day: 1, date: '2026-08-18', startTime: '09:00', endTime: '22:00', startLocation: '서울역 근처 호텔', endLocation: '서울역 근처 호텔' },
      { day: 2, date: '2026-08-19', startTime: '09:00', endTime: '15:00', startLocation: '서울역 근처 호텔', endLocation: '인천국제공항' }
    ],
    anchorSchedules: []
  };
  const generatedDays = [
    {
      day: 1,
      scheduleItems: [
        { time: '09:00', endTime: '20:00', type: 'attraction', title: '1일차 관광', location: '경복궁' },
        { time: '23:50', endTime: '01:00', type: 'leisure', title: '1일차 심야 이동', location: '어딘가' }
      ]
    },
    {
      day: 2,
      scheduleItems: [
        { time: '09:00', endTime: '13:00', type: 'attraction', title: '2일차 관광', location: '경복궁' }
      ]
    }
  ];

  const days = enforcePlannerConstraints(generatedDays, request, 'ko');

  const day1Last = days[0].scheduleItems.at(-1);
  assert.equal(day1Last.type, 'arrival');
  assert.equal(day1Last.time, '22:00'); // 1일차 종료 시각 — 2일차(15:00)와 섞이지 않는다

  const day2Last = days[1].scheduleItems.at(-1);
  assert.equal(day2Last.type, 'arrival');
  assert.equal(day2Last.time, '15:00'); // 2일차는 자기 자신의 종료 시각을 쓴다
});

test('a transit-narration item is removed even when it is not the last item', () => {
  // 실제 제보 재현: AI 가 "인천국제공항 이동" 뒤에 "인천 도착"을 하나 더
  // 붙이는 바람에 가짜 이동 항목이 마지막이 아니게 됐고, 배열 끝에서부터만
  // 제거하던 기존 로직이 이를 놓쳤다.
  const request = {
    ...flatRequest,
    startTime: '15:48',
    endTime: '21:48',
    startLocation: '서울특별시 용산구 한강대로23길 아이파크몰 용산점',
    endLocation: '인천광역시 구 공항로 인천공항 (ICN)',
    anchorSchedules: []
  };
  const generatedDays = [{
    day: 1,
    scheduleItems: [
      { time: '16:14', endTime: '18:26', type: 'attraction', title: '국립중앙박물관', location: '서울특별시 용산구 서빙고로 137' },
      { time: '18:50', endTime: '20:20', type: 'dining', title: '용산역 맛집 탐방', location: '서울특별시 용산구 한강대로23길' },
      { time: '20:30', endTime: '21:18', type: 'leisure', title: '인천국제공항 이동', location: '인천광역시 중구 공항로 271' },
      { time: '21:20', endTime: '21:40', type: 'leisure', title: '인천 도착', location: '인천' }
    ]
  }];

  const [day] = enforcePlannerConstraints(generatedDays, request, 'ko');

  assert.equal(
    day.scheduleItems.some(item => item.title === '인천국제공항 이동'),
    false,
    '마지막이 아니어도 이동 서술 항목은 제거돼야 한다'
  );

  const last = day.scheduleItems.at(-1);
  assert.equal(last.type, 'arrival', '목적지에 붙은 AI 항목은 도착 지점으로 승격돼야 한다');
  assert.equal(last.time, '21:48');
  assert.equal(last.endTime, '');
  assert.equal(last.location, request.endLocation);
});

test('a matched departure item is promoted to the departure type', () => {
  const request = { ...flatRequest, anchorSchedules: [] };
  const generatedDays = [{
    day: 1,
    scheduleItems: [
      { time: '09:30', endTime: '10:00', type: 'attraction', title: '호텔에서 출발', location: flatRequest.startLocation },
      { time: '20:00', endTime: '20:30', type: 'attraction', title: '공항 도착', location: flatRequest.endLocation }
    ]
  }];

  const [day] = enforcePlannerConstraints(generatedDays, request, 'ko');

  assert.equal(day.scheduleItems.length, 2);
  assert.equal(day.scheduleItems[0].type, 'departure');
  assert.equal(day.scheduleItems[0].time, flatRequest.startTime);
  assert.equal(day.scheduleItems.at(-1).type, 'arrival');
});

test('a genuine stop whose name merely contains 이동 is not stripped', () => {
  const request = { ...flatRequest, anchorSchedules: [] };
  const generatedDays = [{
    day: 1,
    scheduleItems: [
      { time: '12:00', endTime: '13:00', type: 'dining', title: '이동갈비 맛집', location: '경기도 포천시' },
      { time: '15:00', endTime: '16:00', type: 'attraction', title: '이동면 자연휴양림', location: '경기도 포천시 이동면' }
    ]
  }];

  const [day] = enforcePlannerConstraints(generatedDays, request, 'ko');

  assert.ok(day.scheduleItems.some(i => i.title === '이동갈비 맛집'));
  assert.ok(day.scheduleItems.some(i => i.title === '이동면 자연휴양림'));
});

test('explicit daily locations override lodging and stale dailyData without changing adjacent days', () => {
  const station = { placeId: 'station', displayName: '부산역', formattedAddress: '부산', lat: 35.1, lng: 129.0 };
  const request = {
    date: ['2026-10-07', '2026-10-08', '2026-10-09'],
    startTime: '09:00', endTime: '18:00', startLocation: '서울역', endLocation: '공항',
    overnightLocations: ['숙소 A', '숙소 B'],
    dailyLocations: [{ day: 2, startLocation: station, endLocation: '' }],
    dailyData: [{ day: 2, startLocation: '오래된 출발지', endLocation: '오래된 도착지' }],
  };
  const normalized = normalizePlannerRequest(request);
  assert.deepEqual(normalized.dailyData.map(day => [day.startLocation, day.endLocation]), [
    ['서울역', '숙소 A'], [station, '숙소 B'], ['숙소 B', '공항'],
  ]);
  assert.deepEqual(normalizePlannerRequest(normalized), normalized);
  const generated = enforcePlannerConstraints([{day: 2, scheduleItems: []}], request);
  assert.equal(generated[0].scheduleItems[0].selectedPlace.placeId, 'station');
  assert.equal(generated[0].scheduleItems.at(-1).location, '숙소 B');
  assert.equal(normalizePlannerRequest({...request, dailyLocations: null}).dailyData[1].startLocation, '숙소 A');
  assert.equal(normalizePlannerRequest({...request, date: ['2026-10-07'], dailyData: [],
    dailyLocations: [{day: 1, startLocation: station}]}).dailyData[0].startLocation, '서울역');
});

test('every offered destination survives normalization with its local timezone and passes the canonical boundary', () => {
  const hotel = {placeId: 'hotel', displayName: 'Hotel', formattedAddress: 'Hotel address', lat: 40.7, lng: -74};
  for (const city of destinations) {
    const request = normalizePlannerRequest({destination: {id: city.id, country: city.country, name: city.id}, date: ['2030-10-17'], startTime: '09:00', endTime: '18:00', startLocation: hotel, endLocation: hotel, anchorSchedules: []});
    assert.equal(request.dailyData[0].timeZone, travelRegion(request).timeZone);
    assert.equal(request.destination.id, city.id);
    assert.equal(findPlannerRequestIssue(request), null);
    assert.equal(findPlannerRequestIssue({...request, destination: {...request.destination, id: 'unknown'}}).reason, 'travel-region');
  }
});

test('a night without a chosen stay shows a localized city-center label but keeps the destination string for routing', () => {
  const station = { placeId: 'seoul-station', displayName: '서울역', formattedAddress: '서울 중구', lat: 37.55, lng: 126.97 };
  const dates = ['2030-10-17', '2030-10-18', '2030-10-19'];
  const request = { destination: { id: 'seoul', country: 'KOR', name: 'Seoul, South Korea' }, date: dates, startTime: '09:00', endTime: '18:00',
    startLocation: station, endLocation: station, overnightLocations: ['', ''], anchorSchedules: [] };
  const generated = () => dates.map((date, i) => ({ day: i + 1, date, scheduleItems: [{ type: 'attraction', title: '경복궁', time: '11:00', endTime: '12:00', location: '경복궁' }] }));
  const days = enforcePlannerConstraints(generated(), request, 'ko');
  const end = days[0].scheduleItems.at(-1);
  assert.equal(end.title, '도착 · 숙소 미정 (서울 중심)');
  assert.equal(end.location, 'Seoul, South Korea', 'routing and Places still use the destination string');
  assert.equal(end.stayUnsetLabel, '숙소 미정 (서울 중심)');
  assert.equal(end.googleMapsUrl, '');
  assert.equal(days[1].scheduleItems[0].title, '출발 · 숙소 미정 (서울 중심)');
  assert.equal(days[0].scheduleItems[0].stayUnsetLabel, undefined);
  assert.ok(days[0].scheduleItems[0].googleMapsUrl);
  assert.equal(enforcePlannerConstraints(generated(), request, 'en')[0].scheduleItems.at(-1).title,
    'Arrive · Stay not set (central Seoul)');
  // Enforcing an existing result again (a language switch on an unsaved result) relabels instead of adding items.
  const again = enforcePlannerConstraints(days, request, 'en');
  assert.equal(again[0].scheduleItems.length, days[0].scheduleItems.length);
  assert.equal(again[0].scheduleItems.at(-1).title, 'Arrive · Stay not set (central Seoul)');
  assert.equal(findPlannerRequestIssue(normalizePlannerRequest(request)), null);
});

test('two timed appointments at one venue on one day stay two events; untimed duplicates still merge', async () => {
  const request = { date: ['2026-10-06'], startTime: '09:00', endTime: '21:00', startLocation: '서울역', endLocation: '서울역',
    anchorSchedules: [
      { day: 1, name: '점심 예약', time: '12:00', endTime: '13:00', location: '광장시장' },
      { day: 1, name: '저녁 예약', time: '18:00', endTime: '19:00', location: '광장시장' },
    ] };
  const anchors = day => day.scheduleItems.filter(item => item.type === 'AnchorSchedule').map(item => [item.time, item.title]);
  // The model often returns one item for the venue; the second appointment is restored, not absorbed.
  const [day] = enforcePlannerConstraints([{ day: 1, scheduleItems: [
    { type: 'AnchorSchedule', time: '12:00', endTime: '13:00', title: '광장시장 점심', location: '광장시장' },
  ] }], request);
  assert.deepEqual(anchors(day), [['12:00', '점심 예약'], ['18:00', '저녁 예약']]);
  assert.deepEqual(enforcePlannerConstraints([day], request), [day]);
  const untimed = { ...request, anchorSchedules: request.anchorSchedules.map(anchor => ({ ...anchor, time: '', endTime: '', flexible: true })) };
  // The real path places untimed visits first (giving each its own time), then enforces: the merge must happen there.
  const generate = async input => {
    const placed = await scheduleFlexibleVisits(input, { travelMinutes: async () => 10, hoursStatus: async () => 'open' });
    assert.equal(placed.issue, null);
    return enforcePlannerConstraints([{ day: 1, scheduleItems: [] }], placed.request)[0];
  };
  assert.equal((await generate(untimed)).scheduleItems.filter(item => item.type === 'AnchorSchedule').length, 1);
  // An untimed visit to a venue with a timed appointment is covered by it, in either order, and never moves the appointment.
  for (const order of [[0, 1], [1, 0]]) {
    const pair = [request.anchorSchedules[0], { ...untimed.anchorSchedules[1] }];
    assert.deepEqual(anchors(await generate({ ...request, anchorSchedules: order.map(i => pair[i]) })), [['12:00', '점심 예약']]);
  }
  assert.equal(mergedSameDayVisits(request.anchorSchedules), false, 'two different times are two appointments');
  assert.equal(mergedSameDayVisits(untimed.anchorSchedules), true);
  assert.equal(mergedSameDayVisits([request.anchorSchedules[0], untimed.anchorSchedules[1]]), true);
  assert.equal(mergedSameDayVisits([request.anchorSchedules[0], { ...untimed.anchorSchedules[1], day: 2 }]), false);
});

test('a visit near the stay-unset city end is kept, not promoted into the arrival boundary', () => {
  const station = { placeId: 'seoul-station', displayName: '서울역', formattedAddress: '서울 중구', lat: 37.55, lng: 126.97 };
  const request = { destination: { id: 'seoul', country: 'KOR', name: 'Seoul, South Korea' }, date: ['2030-10-17'], startTime: '09:00', endTime: '18:00',
    startLocation: station, endLocation: 'Seoul, South Korea', anchorSchedules: [] };
  const visit = { type: 'attraction', title: 'Gyeongbokgung', time: '11:00', endTime: '12:00', location: '161 Sajik-ro, Seoul, South Korea' };
  for (const item of [{ ...visit, addedByUser: true }, visit]) {
    const [day] = enforcePlannerConstraints([{ day: 1, date: '2030-10-17', scheduleItems: [item] }], request, 'en');
    assert.deepEqual(day.scheduleItems.map(entry => entry.type), ['departure', 'attraction', 'arrival']);
    assert.equal(day.scheduleItems[1].title, 'Gyeongbokgung');
    assert.equal(day.scheduleItems[2].title, 'Arrive · Stay not set (central Seoul)');
  }
});

test('a user-added visit matching a named end point is kept, not promoted', () => {
  const request = { ...flatRequest, anchorSchedules: [] };
  const visit = { time: '20:00', endTime: '20:30', type: 'attraction', title: 'My pick', location: flatRequest.endLocation, addedByUser: true };
  const [day] = enforcePlannerConstraints([{ day: 1, scheduleItems: [visit] }], request, 'ko');
  assert.deepEqual(day.scheduleItems.map(entry => entry.type), ['departure', 'attraction', 'arrival']);
  assert.equal(day.scheduleItems[1].title, 'My pick');
});

test('a user-added first visit matching the start point is kept, not promoted into departure', () => {
  const request = { ...flatRequest, anchorSchedules: [] };
  const visit = { time: '09:30', endTime: '10:00', type: 'attraction', title: 'My pick', location: flatRequest.startLocation, addedByUser: true };
  const [day] = enforcePlannerConstraints([{ day: 1, scheduleItems: [visit] }], request, 'ko');
  assert.deepEqual(day.scheduleItems.map(entry => entry.type), ['departure', 'attraction', 'arrival']);
  assert.equal(day.scheduleItems[1].title, 'My pick');
});

test('app-made boundary labels follow the screen language, not the language the plan was saved in', async () => {
  const { localizeBoundaryItem } = await import('../src/domains/planner/services/planner-constraints.mjs');
  const koEnd = { type: 'arrival', title: '도착 · 숙소 미정 (서울 중심)', duration: '도착', location: 'Seoul, South Korea', stayUnsetLabel: '숙소 미정 (서울 중심)' };
  assert.deepEqual(localizeBoundaryItem(koEnd, 'en'), { ...koEnd, title: 'Arrive · Stay not set (central Seoul)', duration: 'Arrival', stayUnsetLabel: 'Stay not set (central Seoul)' });
  const enStart = { type: 'departure', title: 'Depart · Stay not set (central Jeju)', duration: 'Departure', stayUnsetLabel: 'Stay not set (central Jeju)' };
  assert.deepEqual(localizeBoundaryItem(enStart, 'ko'), { ...enStart, title: '출발 · 숙소 미정 (제주 중심)', duration: '출발', stayUnsetLabel: '숙소 미정 (제주 중심)' });
  assert.equal(localizeBoundaryItem({ type: 'departure', title: '출발 · 롯데호텔 서울' }, 'en').title, 'Depart · 롯데호텔 서울', 'a place name stays as the provider gave it');
  assert.equal(localizeBoundaryItem({ type: 'arrival', title: '인천공항 도착' }, 'en').title, '인천공항 도착', 'an AI title is not touched');
  const stop = { type: 'cafe', title: '출발 · x' };
  assert.equal(localizeBoundaryItem(stop, 'en'), stop);
});

test('a boundary card says it is the start or the end, even when an AI item was promoted with its own title', async () => {
  const { labelBoundaryItem } = await import('../src/domains/planner/services/planner-constraints.mjs');
  // A promoted AI item keeps its title ('호텔'): the card alone does not say it is where the day starts.
  assert.equal(labelBoundaryItem({ type: 'departure', title: '호텔' }, 'ko').title, '출발 · 호텔');
  assert.equal(labelBoundaryItem({ type: 'arrival', title: 'Hotel' }, 'en').title, 'Arrive · Hotel');
  // App-made titles already say it, in either language; they are only localized.
  assert.equal(labelBoundaryItem({ type: 'departure', title: '출발 · 롯데호텔 서울' }, 'en').title, 'Depart · 롯데호텔 서울');
  assert.equal(labelBoundaryItem({ type: 'arrival', title: 'Arrive · Shinjuku' }, 'ko').title, '도착 · Shinjuku');
  // A title that already names the arrival is not doubled ('도착 · 인천공항 도착').
  assert.equal(labelBoundaryItem({ type: 'arrival', title: '인천공항 도착' }, 'ko').title, '인천공항 도착');
  assert.equal(labelBoundaryItem({ type: 'arrival', title: 'Arrival at Narita' }, 'en').title, 'Arrival at Narita');
  assert.equal(labelBoundaryItem({ type: 'arrival', title: 'Arrive at Seoul Station' }, 'en').title, 'Arrive at Seoul Station');
  assert.equal(labelBoundaryItem({ type: 'departure', title: 'Hotel departure' }, 'en').title, 'Hotel departure');
  assert.equal(labelBoundaryItem({ type: 'departure', title: 'Departing from Shinjuku' }, 'ko').title, 'Departing from Shinjuku');
  // Visits are untouched, and so is the plan itself.
  const stop = { type: 'cafe', title: '카페' };
  assert.equal(labelBoundaryItem(stop, 'ko'), stop);
  const saved = { type: 'departure', title: '호텔' };
  labelBoundaryItem(saved, 'ko');
  assert.equal(saved.title, '호텔');
  assert.equal(labelBoundaryItem({ type: 'departure' }, 'ko').title, undefined);
});
