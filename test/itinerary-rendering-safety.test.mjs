import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runnableItineraryViewSource } from './helpers/itinerary-view-sources.mjs';
import { escapeHtml, safeHttpUrl } from '../src/utils/html-safety.mjs';
import { normalizeData } from '../src/domains/itinerary/services/itinerary-normalize.mjs';
import { createItineraryState } from '../src/domains/itinerary/services/itinerary-state.mjs';
import { createItineraryActions } from '../src/domains/itinerary/services/itinerary-actions.mjs';
import { isEditableItem } from '../src/domains/itinerary/services/itinerary-edit.mjs';
import { isTransportEstimatedCost } from '../src/domains/itinerary/services/itinerary-cost.mjs';
import { suggestRouteOrder } from '../src/domains/itinerary/services/itinerary-route-order.mjs';
import { isFixedAnchor, minutesOf } from '../src/domains/itinerary/services/itinerary-schedule-adjust.mjs';
import { buildItineraryCalendar } from '../src/domains/itinerary/services/itinerary-calendar.mjs';
import { localizeBoundaryItem, labelBoundaryItem } from '../src/domains/planner/services/planner-constraints.mjs';
import { todayDayIndex } from '../src/domains/itinerary/services/upcoming-trip.mjs';
import { createVisitedStops, stopKeys, isVisitableStop, pickNextStop } from '../src/domains/itinerary/services/visited-stops.mjs';
import { departureAdvice } from '../src/domains/itinerary/services/departure-advice.mjs';
import { travelRegion, localTravelDate } from '../functions/travel-region.mjs';
import { googleDirectionsUrl } from '../src/domains/itinerary/services/directions-target.mjs';
import { tripHeading } from '../src/domains/itinerary/services/itinerary-title.mjs';

const payload = '<img src=x onerror="alert(1)">';
const attributePayload = '" autofocus onfocus="alert(1)';

function element() {
  return {
    style: {}, dataset: {}, children: [], innerHTML: '', textContent: '',
    classList: { toggle() {} },
    toggleAttribute() {},
    appendChild(child) { this.children.push(child); },
    querySelectorAll() { return []; }, querySelector() { return null; },
    addEventListener() {}, setAttribute() {},
  };
}

// 실제 타임라인 렌더러를 실행한다. 외부 SDK와 브라우저의 DOM 저장 부분만 대체한다.
function viewHarness({ user = null } = {}) {
  const controls = new Map();
  const downloads = [];
  const control = id => {
    if (!controls.has(id)) controls.set(id, element());
    return controls.get(id);
  };
  const source = runnableItineraryViewSource();
  const dependencies = {
    HTMLElement: class {
      attachShadow() { this.shadowRoot = { getElementById: control }; }
      setAttribute() {}
      hasAttribute() { return false; }
    },
    customElements: { define() {} },
    document: { createElement: tag => tag === 'a' ? { click() { downloads.push(this.download); } } : element(), getElementById: () => null },
    window: { dispatchEvent() {} }, CustomEvent: class {},
    getCurrentUser: () => user, escapeHtml, safeHttpUrl, normalizeData, isEditableItem, isTransportEstimatedCost, createItineraryState, suggestRouteOrder, minutesOf, isFixedAnchor,
    createItineraryActions, saveItinerary() {}, updateItinerary() {}, offlineTrips: { get: () => null, save() {} }, createSharedItinerary() {}, getSharedItineraryUrl() {},
    getLang: () => 'ko', t: key => `${key} {0}`,
    icons: new Proxy({}, { get: () => '' }),
    setTimeout: callback => callback(), requestAnimationFrame: callback => callback(), refreshHours() {}, refreshRainBanner() {},
    Capacitor: { isNativePlatform: () => false }, buildItineraryCalendar, localizeBoundaryItem, labelBoundaryItem, refreshReplanButton() {},
    visitedStops: createVisitedStops(), stopKeys, isVisitableStop, pickNextStop,
    stopNoteKeys: () => [], attachStopNoteControl() {},
    travelRegion, localTravelDate, departureAdvice, transitDurationText: () => '', legModeText: () => '', tripHeading, todayDayIndex,
    console,
  };
  const View = new Function(...Object.keys(dependencies), `${source}\nreturn ItineraryView;`)(...Object.values(dependencies));
  const view = new View();
  view.refreshEndTimeWarning = () => {};
  view.refreshTransitNotice = () => {};
  view.refreshCostSummary = () => {};
  view.applyResolvedPlaces = () => {};
  view.renderTransitInfo = () => {};
  view.buildInsertSlot = () => element();
  return { view, control, downloads };
}

function planWith(item) {
  return { days: [{ day: 1, date: '2026-09-06', scheduleItems: [item] }] };
}

test('빈 날짜의 안내 카드가 투명한 상태에 남지 않는다', () => {
  const { view, control } = viewHarness();
  view.renderActiveDay({ days: [{ scheduleItems: [] }] });
  const timeline = control('timeline-container');
  assert.match(timeline.children[0].innerHTML, /viewNoItemsTitle/);
  assert.equal(timeline.style.opacity, '1');
});

test('HTML 텍스트·속성 문자를 이스케이프하고 기존 문자 자체는 저장된 값대로 유지한다', () => {
  assert.equal(escapeHtml('&<>"\''), '&amp;&lt;&gt;&quot;&#39;');
  assert.equal(escapeHtml('&lt;img&gt;'), '&amp;lt;img&amp;gt;');
  assert.equal(escapeHtml(null), '');
});

test('일정 링크는 절대 HTTP(S)만 허용하고 스크립트·데이터·상대 주소는 거절한다', () => {
  for (const value of ['javascript:alert(1)', 'data:text/html,<img>', '//example.com', '/path', 'java\nscript:alert(1)', {}, null]) {
    assert.equal(safeHttpUrl(value), '', String(value));
  }
  assert.equal(safeHttpUrl('https://example.com/?a=1&b=2'), 'https://example.com/?a=1&b=2');
  assert.equal(safeHttpUrl('http://example.com/path'), 'http://example.com/path');
});

test('공유 제목·시각·장소·팁·추천 이름은 실행 가능한 마크업이 되지 않는다', () => {
  const { view, control } = viewHarness();
  const item = {
    type: attributePayload, title: payload, time: payload, endTime: payload,
    location: payload + attributePayload, duration: payload, transitInfo: payload, description: payload,
    officialWebsiteUrl: 'javascript:alert(1)', googleMapsUrl: 'data:text/html,test',
    practicalInfo: {
      estimatedCost: payload, operatingHours: payload, localTip: payload,
      top3Recommendations: [{ name: payload, rating: payload, reviewUrl: 'javascript:alert(1)', directionUrl: 'data:text/html,test' }],
    },
  };
  const before = structuredClone(item);
  view.showResults(planWith(item), { access: 'shared', id: 'public123' });
  const html = control('timeline-container').children[0].innerHTML;
  assert.doesNotMatch(html, /<img|href="(?:javascript:|data:)|" autofocus/);
  assert.ok(html.includes(escapeHtml(payload)));
  assert.ok(html.includes(`data-type="${escapeHtml(attributePayload)}"`));
  assert.ok(html.includes('href="https://www.google.com/maps/search/?api=1&amp;query='));
  // Opening adds only the client-only stop id, which is never rendered.
  const { stopId, ...content } = item;
  assert.equal(typeof stopId, 'string');
  assert.deepEqual(content, before, '표시할 때만 escape하고 저장된 일정 내용을 바꾸지 않는다');
});

test('정상 웹 링크는 유지하고 속성 밖으로 빠져나올 수 없게 인코딩한다', () => {
  const { view, control } = viewHarness();
  view.showResults(planWith({
    type: 'attraction', title: 'A & B', time: '09:00',
    officialWebsiteUrl: 'https://example.com/?a=1&b=2',
    googleMapsUrl: 'https://example.com/" onclick="alert(1)',
    practicalInfo: payload,
  }), { access: 'shared', id: 'public123' });
  const html = control('timeline-container').children[0].innerHTML;
  assert.ok(html.includes('href="https://example.com/?a=1&amp;b=2"'));
  assert.ok(html.includes('A &amp; B'));
  assert.ok(html.includes(escapeHtml(payload)));
  assert.doesNotMatch(html, /<img|href="[^"\n]*" onclick=/);
});

test('공유본을 복사해 편집하는 화면에서도 제목이 접근성 속성을 벗어나지 않는다', () => {
  const { view, control } = viewHarness({ user: { uid: 'reader' } });
  view.showResults(planWith({ type: 'attraction', title: attributePayload, time: '09:00' }));
  const html = control('timeline-container').children[0].innerHTML;
  assert.ok(html.includes(`aria-label="moveUpAria ${escapeHtml(attributePayload)}"`));
  assert.doesNotMatch(html, /" autofocus/);
});

test('여러 날짜의 탭과 구버전 추천 문자열도 텍스트로만 표시한다', () => {
  const { view, control } = viewHarness();
  const plan = planWith({ type: 'attraction', title: '장소', time: '09:00', practicalInfo: { top3Recommendations: payload } });
  plan.days[0].day = payload;
  plan.days[0].date = payload;
  plan.days.push({ day: 2, date: '2026-09-07', scheduleItems: [] });
  view.showResults(plan, { access: 'shared', id: 'public123' });
  const tabHtml = control('day-tabs-container').children[0].innerHTML;
  const cardHtml = control('timeline-container').children[0].innerHTML;
  assert.doesNotMatch(tabHtml + cardHtml, /<img/);
  assert.ok(tabHtml.includes(escapeHtml(payload)));
  assert.ok(cardHtml.includes(escapeHtml(payload)));
});

test('길찾기 팝업에서 장소 이름으로 HTML과 속성을 주입할 수 없다', () => {
  const source = readFileSync(new URL('../src/domains/itinerary/ui/nav-popup.js', import.meta.url), 'utf8')
    .replace(/^import .*;\n/gm, '').replace('export function', 'function');
  const popup = element();
  popup.querySelector = () => ({ addEventListener() {}, focus() {} });
  const document = {
    createElement: () => popup, getElementById: () => null,
    body: { appendChild() {} }, addEventListener() {},
  };
  const window = { innerWidth: 800, innerHeight: 600, addEventListener() {} };
  const open = new Function('escapeHtml', 'document', 'window', 'requestAnimationFrame', 't', 'googleDirectionsUrl', `${source}\nreturn openNavPopup;`)(
    escapeHtml, document, window, callback => callback(), key => key, googleDirectionsUrl,
  );
  open(payload + attributePayload, 'javascript:alert(1)', null, { getElementById: () => null });
  assert.doesNotMatch(popup.innerHTML, /<img|" autofocus|href="javascript:/);
  assert.ok(popup.innerHTML.includes(`title="${escapeHtml(payload + attributePayload)}"`));
});

test('an unset-stay endpoint shows its label without reviews or directions to a whole city', () => {
  const { view, control } = viewHarness();
  view.showResults(planWith({ type: 'arrival', title: '도착 · 숙소 미정 (서울 중심)', time: '18:00', location: 'Seoul, South Korea',
    stayUnsetLabel: '숙소 미정 (서울 중심)', googleMapsUrl: '' }), { access: 'shared', id: 'public123' });
  const html = control('timeline-container').children[0].innerHTML;
  assert.doesNotMatch(html, /nav-btn|reviewsBtn|Seoul, South Korea/);
  assert.ok(html.includes('숙소 미정 (서울 중심)'));
  const { view: other, control: otherControl } = viewHarness();
  other.showResults(planWith({ type: 'departure', title: '출발 · 서울역', time: '09:00', location: '서울역', googleMapsUrl: '' }), { access: 'shared', id: 'public123' });
  assert.match(otherControl('timeline-container').children[0].innerHTML, /nav-btn/);
});

test('a stop card shows one start time, a one-line description from existing fields, and chips', () => {
  const { view, control } = viewHarness();
  view.showResults({ request: { destination: { id: 'tokyo' } }, days: [{ day: 1, date: '2026-09-06', scheduleItems: [
    { type: 'departure', title: '호텔', location: '호텔', time: '09:00', description: '지정한 출발지에서 일정을 시작합니다.' },
    { type: 'attraction', title: '센소지', location: '센소지', time: '09:30', endTime: '10:30', description: '  천수각 전망대  ', placeIntent: { purpose: '절 구경' } },
    { type: 'dining', title: '점심', location: '라멘 골목', time: '11:00', endTime: '12:30', description: '', placeIntent: { purpose: '라멘 식당' } },
    { type: 'AnchorSchedule', title: '예약', time: '13:00', endTime: '14:00', description: '사용자가 지정한 필수 일정입니다.' },
    { type: 'cafe', title: '카페', time: '15:00' },
  ] }] }, { access: 'shared', id: 'public123' });
  const cards = control('timeline-container').children.filter(child => child.className === 'timeline-item').map(child => child.innerHTML);
  const desc = html => html.match(/<p class="stop-desc">([^<]*)<\/p>/)?.[1] ?? null;
  const time = html => html.match(/<div class="time-badge">([^<]*)<\/div>/)[1];
  assert.deepEqual(cards.map(time), ['09:00', '09:30', '11:00', '13:00', '15:00'], '끝 시각은 시각 칸에 없다');
  // 앱이 넣은 출발·예약 문구는 설명이 아니다. 값이 없으면 줄도 없다.
  assert.deepEqual(cards.map(desc), [null, '천수각 전망대', '라멘 식당', null, null]);
  const stay = html => html.match(/<span class="stop-chip stop-chip-stay"( hidden)?>([^<]*)<\/span>/);
  assert.equal(stay(cards[1])[2], 'stayChip durationHours 1');
  assert.equal(stay(cards[2])[2], 'stayChip durationHoursMinutes 1');
  assert.equal(stay(cards[4])[1], ' hidden', '끝 시각이 없으면 체류 칩도 없다');
  // 영업 칩은 숨긴 채 그려지고, 영업시간을 확인한 뒤에만 켜진다(refreshHours). 낭독은 영업시간 문장이 맡는다.
  assert.ok(cards.every(html => html.includes('class="stop-chip stop-chip-open" aria-hidden="true" hidden')));
  // 영업 종료 칩도 빈 채로 숨겨 그려지고, 방문이 끝나고 60분 안에 닫을 때만 refreshHours 가 시각을 채워 켠다(itinerary-hours-smoke).
  assert.ok(cards.every(html => html.includes('class="stop-chip stop-chip-closing" aria-hidden="true" hidden></span>')));
  // '영업시간 미확인' 칩도 숨긴 채 그려지고, 찾을 장소가 없거나 조회가 아무것도 못 찾았을 때만 켜진다(itinerary-hours-smoke).
  assert.ok(cards.every(html => html.includes('class="stop-chip stop-chip-hours-unknown" aria-hidden="true" hidden')));
  // 위치가 이름과 같으면 핀 줄은 이름을 되풀이하므로 없다. 다르면 남는다.
  assert.doesNotMatch(cards[1], /schedule-meta/);
  // 경계로 바뀐 AI 항목('호텔')은 출발 카드라고 말하고, '출발 · 호텔'의 위치 '호텔'도 되풀이로 본다.
  assert.match(cards[0], /<span class="schedule-title">출발 · 호텔<\/span>/);
  assert.doesNotMatch(cards[0], /schedule-meta/);
  assert.match(cards[2], /class="meta-item">[^<]* 라멘 골목<\/span>/);
  // 체류는 칩이 맡으므로 시계 줄은 저장된 문구가 있을 때만 남는다.
  assert.doesNotMatch(cards[1], /meta-item">[^<]*<\/span>\s*<span class="meta-item">/);
});

test('visited toggles appear only for a trip with a stable id and only on titled visits', () => {
  const plan = { days: [{ day: 1, date: '2026-09-06', scheduleItems: [
    { type: 'departure', title: '출발', time: '09:00' },
    { type: 'cafe', title: payload + attributePayload, time: '10:00' },
    { type: 'cafe', title: '', time: '11:00' },
    { type: 'arrival', title: '도착', time: '18:00' }] }] };
  const cards = (open) => {
    const { view, control } = viewHarness({ user: { uid: 'owner' } });
    view.state.setUser('owner');
    open(view, structuredClone(plan));
    return control('timeline-container').children.filter(child => child.className === 'timeline-item').map(child => child.innerHTML);
  };
  assert.equal(cards((view, data) => view.showResults(data)).filter(html => html.includes('visited-btn')).length, 0);
  const shared = cards((view, data) => view.showResults(data, { access: 'shared', id: 'public123' }));
  assert.deepEqual(shared.map(html => html.includes('visited-btn')), [false, true, false, false]);
  assert.match(shared[1], /aria-pressed="false"/);
  assert.doesNotMatch(shared[1], /<img|" autofocus/);
});

test('an async calendar export cannot download after the active account changes', async () => {
  const user = { uid: 'owner' };
  const { view, downloads } = viewHarness({ user });
  view.state.setUser('owner');
  view.state.open(planWith({ type: 'cafe', title: '경복궁', time: '10:00' }), { kind: 'private', id: 'trip123' });
  view.showToast = () => {};
  await view.downloadCalendar();
  assert.deepEqual(downloads, ['compasser-trip.ics']);
  const pending = view.downloadCalendar();
  user.uid = 'other';
  await pending;
  assert.deepEqual(downloads, ['compasser-trip.ics']);
});
