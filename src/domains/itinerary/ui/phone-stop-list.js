import { t, getLang } from '../../../utils/i18n.js';
import { trackEvent } from '../../../utils/analytics.js';
import { safeHttpUrl } from '../../../utils/html-safety.mjs';
import { localTravelDate, travelRegion } from '../../../../functions/travel-region.mjs';
import { labelBoundaryItem } from '../../planner/services/planner-constraints.mjs';
import { visitedStops, pickNextStop } from '../services/visited-stops.mjs';
import { getTransitStyle, legModeText, transitDurationText } from './itinerary-render-helpers.js';
import { openNavPopup } from './nav-popup.js';
import { cardContext, dayParts, wireScheduleCard } from './itinerary-day-render.js';

// 휴대폰 일정 목록(소프트 미니멀). 데스크톱과 같은 #timeline-container 의 카드를 CSS 가 세로 목록으로 놓고,
// 여기서는 카드 사이 이동 줄, 지금 고른 장소(지도와 지도 위 '다음 장소' 패널이 따라간다), 상세 보기만 맡는다.
export function isPhoneCards(view) {
  return Boolean(view.hasAttribute?.('mobile-summary') && window.matchMedia?.('(max-width: 899px)').matches);
}

const container = view => view.shadowRoot.getElementById('timeline-container');
const cardsOf = view => [...(container(view)?.querySelectorAll?.(':scope > .timeline-item') || [])];
const activeDay = view => view.normalizeData(view.currentItinerary)?.days?.[view.activeDayIndex];
const legFrom = (view, index) => (view.lastTransitRoutes || []).find(route => route?.fromIndex === index);
// 저장하면 /view 가 /view/:id 의 새 화면이 된다. 같은 일정·날짜면 새 화면도 고른 장소를 이어 간다.
let lastShown = null;

export function setupPhoneList(view) {
  const root = view.shadowRoot;
  // 카드를 누르면 지도가 그 장소에서 나가는 구간으로 간다. 카드 안의 버튼·링크·편집 칸은 제 일을 한다.
  container(view)?.addEventListener('click', event => {
    if (!isPhoneCards(view) || event.target.closest?.('button, a, input, select, textarea, summary, label, form')) return;
    const index = cardsOf(view).indexOf(event.target.closest?.('.timeline-item'));
    if (index >= 0) chooseStop(view, index, 'card');
  });
  const dialog = root.getElementById('card-detail');
  dialog?.querySelector('.card-detail-close')?.addEventListener('click', () => dialog.close());
  dialog?.addEventListener('close', () => {
    // close 는 늦게 온다. 그사이 다른 카드의 상세 보기가 열렸으면 그대로 둔다.
    if (dialog.open) return;
    view._detail = null;
    view._detailMirror?.disconnect();
    dialog.querySelector('.card-detail-body').replaceChildren();
    const card = cardsOf(view)[view._cardIndex];
    // 상세 보기에서 저장한 메모를 카드의 표시에도 반영한다(읽은 값이 그대로면 다시 읽지 않는다).
    card?.querySelector('.stop-note-text')?.dispatchEvent(new Event('stop-notes-retry'));
    // 팝업(길찾기·확인 창)이 초점을 가져갔으면 그대로 둔다.
    if (!document.activeElement || document.activeElement === document.body || document.activeElement === view) card?.querySelector('.card-detail-btn')?.focus();
  });
  // 안내 상자들은 여러 모듈이 제각각 켜고 끈다. 휴대폰 목록 위 한 줄은 그 변화를 지켜보고 따라간다.
  const watched = root.getElementById('results-content');
  if (watched && typeof MutationObserver === 'function') {
    // 비 예보·메모 상태처럼 나중에 붙는 안내의 글 변화도 따라가도록 전체를 본다. 하는 일은 안내 몇 개를 읽는 것뿐이다.
    new MutationObserver(() => refreshNoticeLine(view)).observe(watched, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'style'] });
  }
  root.getElementById('notice-line')?.addEventListener('click', () => {
    view.toggleAttribute('notices-open');
    refreshNoticeLine(view);
  });
  window.removeEventListener('map-pin-selected', view._pinSelectHandler);
  view._pinSelectHandler = (event) => {
    const index = event.detail?.index;
    const cards = cardsOf(view);
    if (!Number.isInteger(index) || index < 0 || index >= cards.length) return;
    view._cardIndex = index;
    markCurrent(view);
    lastShown = { plan: view.currentItinerary, day: view.activeDayIndex, index };
    announceStop(view);
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    cards[index]?.scrollIntoView?.({ behavior: reduced ? 'auto' : 'smooth', block: 'nearest' });
  };
  window.addEventListener('map-pin-selected', view._pinSelectHandler);
}

// 목록에서 지도가 따라가는 카드를 알린다(aria-current, 잉크 테두리). 다시 그린 카드에도 다시 붙인다.
function markCurrent(view) {
  cardsOf(view).forEach((card, at) => {
    if (at === view._cardIndex) card.setAttribute('aria-current', 'true');
    else card.removeAttribute('aria-current');
  });
}

function select(view, index) {
  view._cardIndex = index;
  markCurrent(view);
  lastShown = { plan: view.currentItinerary, day: view.activeDayIndex, index };
  // 이미 그린 선과 핀만 고른다: 경로 요청도, 일정 변경도, 분석 이벤트도 없다.
  window.dispatchEvent(new CustomEvent('show-map-stop', { detail: { index } }));
  announceStop(view);
}

// 카드나 이동 줄을 눌러 고른 장소: 명시적으로 고른 것이라 그 장소에서 나가는 구간이 있으면 '구간 열기'로 센다.
// card-chosen 을 받은 셸은 끝까지 올린 시트를 내려 지도를 보인다.
function chooseStop(view, index, openedFrom) {
  // 같은 장소를 다시 눌러도 지도를 그리로 돌린다(그사이 지도에서 다른 곳을 봤을 수 있다).
  select(view, index);
  if (legFrom(view, index) && !legFrom(view, index).samePlace) trackEvent('leg_focus_open', { opened_from: openedFrom });
  view.dispatchEvent(new CustomEvent('card-chosen', { detail: { card: cardsOf(view)[index] } }));
}

/**
 * 지도 위 날짜 알약과 '다음 장소' 패널의 내용. 셸이 stop-focus 를 받아 그린다(지도 위는 셸의 자리다).
 * 고른 장소 N 의 다음 장소 N+1 과, 지도가 잰 N → N+1 구간의 수단·시간. 마지막 장소면 next 가 없다.
 */
export function announceStop(view) {
  const day = isPhoneCards(view) && view.currentItinerary ? activeDay(view) : null;
  const items = day?.scheduleItems || [];
  const to = items[view._cardIndex + 1];
  const leg = legFrom(view, view._cardIndex);
  const measured = leg && Number.isFinite(leg.durationMinutes);
  const parts = day && dayParts(view, day, view.activeDayIndex);
  const detail = !day ? null : {
    index: view._cardIndex,
    day: [parts.label, parts.date].filter(Boolean).join(' · '),
    next: to && !to.stayUnsetLabel ? {
      title: labelBoundaryItem(to, getLang()).title,
      travel: !measured ? '' : leg.samePlace ? t('samePlaceLabel') : [legModeText(leg), transitDurationText(leg)].filter(Boolean).join(' '),
      // 우리 코드의 상수 SVG 다(itinerary-render-helpers.js ICON). 일정 데이터가 들어가지 않는다.
      icon: getTransitStyle(measured ? leg.mode : 'TRANSIT', leg?.vehicleType).icon,
    } : null,
  };
  // 같은 내용이면 다시 알리지 않는다(언어 전환·실측 시각 보정이 여러 번 부른다).
  const key = JSON.stringify(detail);
  if (view._stopFocusKey === key) return;
  view._stopFocusKey = key;
  view.dispatchEvent(new CustomEvent('stop-focus', { detail }));
}

/** '다음 장소' 패널의 길찾기: 카드의 길찾기와 같은 이름으로 찾는다(좌표뿐이거나 없는 위치는 제목). */
export function openNextDirections(view, anchor) {
  const to = activeDay(view)?.scheduleItems?.[view._cardIndex + 1];
  if (!to) return;
  const request = view.currentItinerary?.request || view.currentItinerary?.metadata?.request;
  openNavPopup(typeof to.location === 'string' && to.location ? to.location : to.title, safeHttpUrl(to.googleMapsUrl), anchor, view.shadowRoot, request);
}

// 경고색 상자인 안내(비 소식·메모 불러오기 실패 포함)가 먼저다: 접힌 한 줄은 맨 앞의 것을 보이므로 경고가 '외 N건' 뒤에 숨지 않는다.
const WARNINGS = ['#anchor-time-warning', '#boundary-route-warning', '#end-time-warning', '#rain-banner', '.stop-notes-status'];
const NOTICES = [...WARNINGS, '#shared-notice', '#transit-notice'];

/** 휴대폰 목록 위의 안내 한 줄: 보이는 첫 안내의 글과 나머지 개수. 누르면 안내 전체를 펼친다. */
export function refreshNoticeLine(view) {
  const root = view.shadowRoot;
  const line = root.getElementById?.('notice-line');
  if (!line) return;
  const shown = NOTICES.map(selector => root.querySelector(selector))
    .filter(node => node && !node.hidden && node.style.display !== 'none' && node.textContent.trim());
  // 안내 안의 버튼 이름('다시 시도', '실내 대안 찾기')은 빼고 문장만 적는다.
  const words = node => { const copy = node.cloneNode(true); copy.querySelectorAll('button').forEach(button => button.remove()); return copy.textContent.replace(/\s+/g, ' ').trim(); };
  const first = shown[0] ? words(shown[0]) : '';
  const more = shown.length > 1 ? t('noticeMore').replace('{0}', shown.length - 1) : '';
  // 글이 같으면 쓰지 않는다(지켜보는 쪽이 다시 부르지 않게, 낭독도 한 번만).
  if (line.dataset.text !== first + more) {
    line.dataset.text = first + more;
    line.querySelector('.notice-line-text').textContent = first;
    line.querySelector('.notice-line-more').textContent = more;
    line.dataset.tone = shown[0]?.matches(WARNINGS.join()) ? 'warn' : '';
    // 접힌 안내는 화면에서 빠져 낭독되지 않는다. 휴대폰에서는 늘 있는 상태 영역이 대신 읽는다.
    const live = root.getElementById('notice-live');
    if (live) live.textContent = isPhoneCards(view) ? [first, more].filter(Boolean).join(' · ') : '';
  }
  // 지켜보는 쪽이 hidden 을 보므로 바뀔 때만 쓴다(같은 값을 다시 써도 변화로 잡혀 끝없이 돈다).
  const hide = !isPhoneCards(view) || !shown.length;
  if (line.hidden !== hide) line.hidden = hide;
  if (hide) view.removeAttribute('notices-open');
  line.setAttribute('aria-expanded', String(view.hasAttribute('notices-open')));
}

/** '자세히'로 여는 상세 보기: 그 카드의 사본에 카드와 같은 버튼 연결(방문 완료·편집·메모·길찾기)을 한다. */
export function openCardDetail(view, index) {
  const dialog = view.shadowRoot.getElementById('card-detail');
  const item = activeDay(view)?.scheduleItems?.[index];
  if (!dialog || !cardsOf(view)[index] || !item) return;
  // 닫으면 초점이 그 카드로 돌아간다. 다른 카드였다면 그 카드를 고른다(지도도 따라간다).
  if (index !== view._cardIndex) select(view, index);
  view._detail = { index, stopId: item.stopId };
  const card = fillDetail(view, dialog, index);
  if (!dialog.open) dialog.showModal();
  return card;
}

function fillDetail(view, dialog, index) {
  const day = activeDay(view);
  const item = day.scheduleItems[index];
  const source = cardsOf(view)[index];
  // 사본이라 지도·영업시간이 채운 글은 그대로 남는다. 카드에만 있는 줄과, 사본에서 움직이지 않는 메모 조작은 빼고 다시 붙인다.
  const card = source.querySelector('.schedule-card').cloneNode(true);
  card.querySelectorAll('.card-departure, .card-detail-btn, [class^="stop-note-"], form').forEach(node => node.remove());
  // 값이 없는 줄은 그리지 않는다(시각이 하나뿐인 출발지의 '체류 시간' 등).
  card.querySelectorAll('.meta-item').forEach(meta => { if (!meta.textContent.trim()) meta.remove(); });
  card.querySelectorAll('.schedule-meta').forEach(meta => { if (!meta.children.length) meta.remove(); });
  card.removeAttribute('data-note-open');
  wireScheduleCard(view, cardContext(view, day), card, item, index);
  // 메모 이름표의 id 가 일정 카드의 것과 겹치지 않게 한다(aria 참조도 함께).
  card.querySelectorAll('[id]').forEach(node => {
    const id = node.id;
    node.id = `${id}-detail`;
    card.querySelectorAll(`[aria-labelledby="${id}"], [aria-describedby="${id}"]`).forEach(ref => ['aria-labelledby', 'aria-describedby']
      .forEach(name => { if (ref.getAttribute(name) === id) ref.setAttribute(name, node.id); }));
  });
  dialog.querySelector('#card-detail-title').textContent = labelBoundaryItem(item, getLang()).title;
  const badge = source.querySelector('.time-badge').cloneNode(true);
  dialog.querySelector('.card-detail-body').replaceChildren(badge, card);
  // 영업시간·지도에서 찾은 곳·실측 시각·예약까지 여유는 카드에 늦게 채워진다. 열려 있는 동안 사본이 따라가게 한다.
  view._detailMirror?.disconnect();
  const pairs = [[source.querySelector('.time-badge'), badge], ...['.visit-hours', '.resolved-place', '.fixed-slack', '.stop-chip-stay'].map(part => [source.querySelector(`.schedule-card ${part}`), card.querySelector(part)])].filter(([from, to]) => from && to);
  view._detailMirror = new MutationObserver(() => pairs.forEach(([from, to]) => {
    if (to.innerHTML !== from.innerHTML) to.innerHTML = from.innerHTML;
    for (const name of ['hidden', 'data-status', 'class']) {
      if (from.hasAttribute(name)) to.setAttribute(name, from.getAttribute(name));
      else to.removeAttribute(name);
    }
  }));
  pairs.forEach(([from]) => view._detailMirror.observe(from, { childList: true, characterData: true, subtree: true, attributes: true }));
  return card;
}

// 카드마다 '자세히' 버튼: 카드 오른쪽 끝의 › 띠다(itinerary-style.js). 상세 보기는 이 버튼으로 열고, 카드를 누르면 지도가 따라간다.
function addDetailButtons(view) {
  const items = activeDay(view)?.scheduleItems || [];
  cardsOf(view).forEach((card, index) => {
    const titleRow = card.querySelector('.schedule-title-row');
    if (!titleRow || !items[index]) return;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'card-detail-btn';
    // 보이는 것은 › 하나이고, 이름('해변 자세히')이 낭독된다.
    button.textContent = '›';
    button.ariaLabel = `${labelBoundaryItem(items[index], getLang()).title} ${t('cardDetail')}`;
    button.addEventListener('click', () => openCardDetail(view, index));
    // 카드 끝에 둔다: 낭독기도 이름 → 설명 → 칩 → 자세히 순서로 읽는다(보이는 순서와 같다).
    titleRow.parentElement.append(button);
  });
}

// 카드 N 다음의 이동 줄은 N → N+1 구간이다('지하철 12분'). 지도가 잰 구간만 적고(같은 장소·못 잰 구간·마지막 카드는 줄이 없다),
// 누르면 지도가 그 구간을 연다. 요금은 지도 결과에 없으므로 적지 않는다.
export function refreshLegRows(view) {
  view.shadowRoot.querySelectorAll?.('.leg-row').forEach(row => row.remove());
  if (!isPhoneCards(view)) return;
  const items = activeDay(view)?.scheduleItems || [];
  cardsOf(view).forEach((card, index) => {
    const leg = legFrom(view, index);
    const to = items[index + 1];
    if (!to || to.stayUnsetLabel || !leg || leg.samePlace || !Number.isFinite(leg.durationMinutes)) return;
    const travel = [legModeText(leg), transitDurationText(leg)].filter(Boolean).join(' ');
    const row = document.createElement('button');
    row.type = 'button';
    row.className = 'leg-row';
    row.innerHTML = getTransitStyle(leg.mode, leg.vehicleType).icon;
    row.append(Object.assign(document.createElement('span'), { textContent: travel }));
    row.ariaLabel = `${travel} · ${labelBoundaryItem(to, getLang()).title} · ${t('mapLegShow')}`;
    row.addEventListener('click', () => chooseStop(view, index, 'timeline'));
    card.after(row);
  });
  // 실측으로 바뀐 시각·구간은 지도 위 패널에도 바로 적는다.
  announceStop(view);
}

// 여행 당일에는 다음 방문지로 가는 장소(지금 있는 곳: 출발 안내·지도 구간·'다음 장소' 패널이 다음 방문지로 간다),
// 다 지났으면 마지막 장소, 다른 날은 첫 장소에서 시작한다. 같은 날을 다시 그리면(편집·실측 보정) 고른 장소를 지킨다.
function startIndex(view, day) {
  const plan = view.currentItinerary;
  const timeZone = travelRegion(plan?.request || plan?.metadata?.request).timeZone;
  const now = new Date();
  if (String(day?.date).slice(0, 10) !== localTravelDate(now, timeZone)) return 0;
  const clock = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(now);
  const tripId = view.visitTripId;
  const stop = pickNextStop(day, { visited: tripId ? visitedStops.visited(tripId, view.state.userId) : null, currentTime: clock });
  const next = day.scheduleItems.indexOf(stop);
  return next < 0 ? day.scheduleItems.length - 1 : Math.max(0, next - 1);
}

/** renderActiveDay 가 카드를 다 그린 뒤 부른다. 데스크톱에서는 휴대폰 줄을 걷어 내기만 한다. */
export function syncPhoneList(view) {
  const cards = cardsOf(view);
  if (!container(view)) return;
  refreshLegRows(view);
  if (!isPhoneCards(view)) return;
  addDetailButtons(view);
  refreshNoticeLine(view);
  // 편집은 같은 계획 객체를 고친다(itinerary-state). 다른 일정을 열 때만 계획이 바뀐다.
  const shown = { plan: view.currentItinerary, day: view.activeDayIndex };
  const before = view._cardIndex;
  const reset = view._cardShown?.plan !== shown.plan || view._cardShown?.day !== shown.day;
  const remembered = !view._cardShown && lastShown?.plan === shown.plan && lastShown.day === shown.day ? lastShown.index : null;
  view._cardShown = shown;
  const index = Math.min(Math.max(remembered ?? (reset ? startIndex(view, activeDay(view)) : before || 0), 0), Math.max(cards.length - 1, 0));
  // 지도는 고른 자리를 다시 그려도 지킨다. 바뀐 때만 알린다.
  if (reset || index !== before) select(view, index);
  else { markCurrent(view); announceStop(view); }
  // 여행 당일에 첫 카드가 아닌 곳에서 열면 그 카드를 목록 맨 위로 굴린다(지난 카드는 위로 올려 보면 있다).
  if (reset && index > 0) cards[index]?.scrollIntoView?.({ block: 'start' });
  // 다시 그려도 상세 보기는 같은 장소를 따라간다. 빠졌으면 닫는다.
  const dialog = view.shadowRoot.getElementById('card-detail');
  if (!dialog?.open) return;
  const moved = (activeDay(view)?.scheduleItems || []).findIndex(item => item.stopId && item.stopId === view._detail?.stopId);
  if (moved < 0 || !cards[moved]) return dialog.close();
  if (moved !== view._cardIndex) select(view, moved);
  view._detail.index = moved;
  fillDetail(view, dialog, moved);
}
