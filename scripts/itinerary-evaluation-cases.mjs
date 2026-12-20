import { normalizePlannerRequest } from '../src/domains/planner/services/planner-constraints.mjs';

const anchor = (name, time, endTime, location, day = 1) => ({ name, time, endTime, location, day });
const make = (id, description, overrides = {}) => ({ id, description, request: normalizePlannerRequest({
  date: ['2026-10-06'], startTime: '09:00', endTime: '18:00',
  startLocation: '서울역', endLocation: '서울역', theme: 'photo', budget: 'standard',
  anchorSchedules: [], ...overrides
}) });

// Fixed dates/inputs keep runs comparable. Change the version when changing cases.
export const CASE_VERSION = 1;
export const cases = [
  make('day-anchor', '당일치기: 박물관 필수 일정과 점심 배치', {
    anchorSchedules: [anchor('국립중앙박물관 관람', '13:00', '14:00', '국립중앙박물관')]
  }),
  make('day-airport', '당일치기: 도심에서 인천공항까지, 종료 시각과 도착 여유', {
    endTime: '21:00', endLocation: '인천국제공항 제1여객터미널', budget: 'flex',
    anchorSchedules: [anchor('경복궁 관람', '15:00', '16:00', '경복궁')]
  }),
  make('day-short', '당일치기: 3시간 안에 휴식과 식사가 과밀하게 들어가는지', {
    startTime: '11:00', endTime: '14:00', startLocation: '서울숲', endLocation: '서울숲',
    theme: 'healing', budget: 'budget'
  }),
  make('day-tight-anchors', '당일치기: 서로 먼 필수 일정 사이 10분, 불가능한 이동 탐지', {
    anchorSchedules: [anchor('국립중앙박물관 관람', '10:00', '11:30', '국립중앙박물관'),
      anchor('롯데월드타워 약속', '11:40', '12:40', '롯데월드타워')]
  }),
  make('four-day-food', '3박 4일: 동일 출발·도착 조건에서 식사 체류시간과 일자 누락', {
    date: ['2026-10-06', '2026-10-07', '2026-10-08', '2026-10-09'], theme: 'food'
  }),
  make('four-day-anchors', '3박 4일: 매일 필수 일정, 첫날·마지막 날 시간 축소', {
    date: ['2026-10-06', '2026-10-07', '2026-10-08', '2026-10-09'], theme: 'activity',
    dailyTimes: [{ day: 1, startTime: '14:00', endTime: '19:00' },
      { day: 2, startTime: '09:00', endTime: '18:00' },
      { day: 3, startTime: '09:00', endTime: '18:00' },
      { day: 4, startTime: '09:00', endTime: '14:00' }],
    anchorSchedules: [anchor('경복궁 관람', '15:00', '16:00', '경복궁'),
      anchor('국립중앙박물관 관람', '13:00', '14:00', '국립중앙박물관', 2),
      anchor('서울숲 산책', '14:00', '15:00', '서울숲', 3),
      anchor('남산서울타워 관람', '11:00', '12:00', '남산서울타워', 4)]
  })
];

export const MULTIDAY_CASE_VERSION = 2;
export const multidayCases = [
  { id: 'four-day-food-overnights', description: '3박 4일: 같은 숙소를 잇는 식도락 일정',
    request: normalizePlannerRequest({ ...cases[4].request,
      overnightLocations: ['롯데호텔 서울', '롯데호텔 서울', '롯데호텔 서울'] }) },
  { id: 'four-day-anchors-overnights', description: '3박 4일: 필수 일정과 세 숙소를 잇는 일정',
    request: normalizePlannerRequest({ ...cases[5].request,
      overnightLocations: ['나인트리 프리미어 호텔 인사동', '노보텔 앰배서더 서울 용산', '호텔 포코 성수'] }) }
];

// Trips with a trip city, so the city-only rules run: sunset, airport distance, local names and the dinner hints.
// Each case is an incident named in functions/itinerary-prompt.js, plus a concert day for trips built around a booking.
const city = (id, country, name) => ({ id, country, name });
// With a trip city the app accepts only picked places as boundaries, so these mirror Google picks (ids are stand-ins).
const spot = (displayName, formattedAddress, lat, lng) => ({ placeId: `eval-${lat},${lng}`, displayName, formattedAddress, lat, lng });
const HAN = spot('한시장', '119 Trần Phú, Hải Châu, Đà Nẵng', 16.0683, 108.2241);
const DAD = spot('Danang International Airport', 'Hoa Cuong, Da Nang', 16.0544, 108.2026);
const SAPPORO = spot('삿포로역', '北海道札幌市北区北6条西4丁目', 43.0687, 141.3508);
const SHINJUKU = spot('신주쿠역', '東京都新宿区新宿3丁目38', 35.6896, 139.7006);
const DOME = spot('도쿄돔', '東京都文京区後楽1丁目3-61', 35.7056, 139.7519);
const SEOUL = spot('서울역', '서울특별시 용산구 한강대로 405', 37.5547, 126.9707);
const LOTTE = spot('롯데호텔 서울', '서울특별시 중구 을지로 30', 37.5652, 126.981);
const ICN = spot('인천국제공항 제1여객터미널', '인천광역시 중구 공항로 272', 37.4495, 126.4513);
const SIAM = spot('Siam Paragon', '991 Rama I Rd, Pathum Wan, Bangkok', 13.7462, 100.5347);
export const OVERSEAS_CASE_VERSION = 1;
export const overseasCases = [
  { id: 'danang-long', description: '다낭 09:00-21:00 공항 도착: 긴 날의 저녁, 명소 이름, 현지 음식 검색어',
    request: normalizePlannerRequest({ date: ['2026-12-29'], startTime: '09:00', endTime: '21:00',
      startLocation: HAN, endLocation: DAD, theme: 'healing', budget: 'standard',
      anchorSchedules: [], destination: city('danang', 'VNM', 'Da Nang, Vietnam') }) },
  { id: 'sapporo-winter', description: '삿포로 12월 10:00-19:00: 일몰(16시 전) 뒤 야외 산책 금지, 이른 저녁',
    request: normalizePlannerRequest({ date: ['2026-12-29'], startTime: '10:00', endTime: '19:00',
      startLocation: SAPPORO, endLocation: SAPPORO, theme: 'photo', budget: 'standard',
      anchorSchedules: [], destination: city('sapporo', 'JPN', 'Sapporo, Japan') }) },
  { id: 'tokyo-concert', description: '도쿄 공연일: 18-21시 도쿄돔 공연 앞뒤로 점심·이른 저녁',
    request: normalizePlannerRequest({ date: ['2026-12-29'], startTime: '10:00', endTime: '22:00',
      startLocation: SHINJUKU, endLocation: SHINJUKU, theme: 'food', budget: 'standard',
      anchorSchedules: [anchor('도쿄돔 콘서트', '18:00', '21:00', DOME)], destination: city('tokyo', 'JPN', 'Tokyo, Japan') }) },
  { id: 'seoul-airport-day2', description: '서울 1박 2일: 둘째 날 17:30 인천공항, 공항 여유 안의 저녁',
    request: normalizePlannerRequest({ date: ['2026-12-29', '2026-12-30'], startTime: '10:00', endTime: '20:00',
      startLocation: SEOUL, endLocation: ICN, theme: 'food', budget: 'standard',
      dailyTimes: [{ day: 1, startTime: '10:00', endTime: '20:00' }, { day: 2, startTime: '09:00', endTime: '17:30' }],
      overnightLocations: [LOTTE], anchorSchedules: [], destination: city('seoul', 'KOR', 'Seoul, South Korea') }) },
  { id: 'bangkok-family', description: '방콕 아이 동반 여유 일정: 짧은 방문, 실내·휴식, 20시 전 종료',
    request: normalizePlannerRequest({ date: ['2026-12-29'], startTime: '09:00', endTime: '20:00',
      startLocation: SIAM, endLocation: SIAM, theme: 'activity', budget: 'standard', companion: 'family_kids',
      pace: 'relaxed', anchorSchedules: [], destination: city('bangkok', 'THA', 'Bangkok, Thailand') }) }
];
