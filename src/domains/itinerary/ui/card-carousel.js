import { t, getLang } from '../../../utils/i18n.js';
import { trackEvent } from '../../../utils/analytics.js';
import { safeHttpUrl } from '../../../utils/html-safety.mjs';
import { localTravelDate, travelRegion } from '../../../../functions/travel-region.mjs';
import { localizeBoundaryItem } from '../../planner/services/planner-constraints.mjs';
import { visitedStops, pickNextStop } from '../services/visited-stops.mjs';
import { legModeText, transitDurationText } from './itinerary-render-helpers.js';
import { openNavPopup } from './nav-popup.js';

// 휴대폰 일정 카드(디자인 C). 데스크톱과 같은 #timeline-container 의 카드를 CSS 가 한 장씩 가로로 넘기게 하고,
// 여기서는 지금 보이는 카드, 이전·다음 버튼, 다음 구간 한 줄, 지도 따라가기만 맡는다. 카드 순서는 일정 순서와 같다.
export function isPhoneCards(view) {
  return Boolean(view.hasAttribute?.('mobile-summary') && window.matchMedia?.('(max-width: 899px)').matches);
}

const container = view => view.shadowRoot.getElementById('timeline-container');
const cardsOf = view => [...(container(view)?.querySelectorAll?.(':scope > .timeline-item') || [])];
const activeDay = view => view.normalizeData(view.currentItinerary)?.days?.[view.activeDayIndex];
// 저장하면 /view 가 /view/:id 의 새 화면이 된다. 같은 일정·날짜면 새 화면도 보던 카드에서 시작한다.
let lastShown = null;
const smoothly = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';

export function setupCardCarousel(view) {
  const root = view.shadowRoot;
  const row = container(view);
  for (const [id, step] of [['card-prev', -1], ['card-next', 1]]) {
    root.getElementById(id)?.addEventListener('click', event => {
      showCard(view, view._cardIndex + step);
      // 끝 카드에서 눌린 버튼은 꺼진다. 초점을 다른 쪽 버튼으로 옮겨 잃지 않게 한다.
      if (event.currentTarget.disabled) root.getElementById(step < 0 ? 'card-next' : 'card-prev')?.focus();
    });
  }
  row?.addEventListener('keydown', event => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!step || !isPhoneCards(view) || view.hasAttribute('sheet-list') || event.target.closest?.('input, textarea, select')) return;
    event.preventDefault();
    showCard(view, view._cardIndex + step);
    // 카드 안 버튼에 있던 초점이 화면 밖으로 밀려나지 않게 줄로 옮긴다.
    if (root.activeElement !== row) row.focus({ preventScroll: true });
  });
  // 손으로 넘기면 스크롤이 카드에 붙어 멈춘다. 멈춘 뒤 한 번만 지도를 옮긴다(scrollend 가 없는 웹뷰도 있다).
  let timer;
  row?.addEventListener('scroll', () => {
    clearTimeout(timer);
    timer = setTimeout(() => settle(view), 120);
  }, { passive: true });
}

function settle(view) {
  const row = container(view);
  const cards = cardsOf(view);
  // 목록으로 바뀌면 가로 스크롤이 0 으로 돌아간다. 그건 넘긴 것이 아니다.
  if (!isPhoneCards(view) || view.hasAttribute('sheet-list') || !cards.length) return;
  const distance = card => Math.abs(card.offsetLeft - row.scrollLeft);
  const nearest = cards.reduce((best, card, index) => distance(card) < distance(cards[best]) ? index : best, 0);
  if (nearest !== view._cardIndex) select(view, nearest);
}

function select(view, index) {
  view._cardIndex = index;
  lastShown = { plan: view.currentItinerary, day: view.activeDayIndex, index };
  updateNav(view);
  // 이미 그린 선과 핀만 고른다: 경로 요청도, 일정 변경도, 분석 이벤트도 없다.
  window.dispatchEvent(new CustomEvent('show-map-stop', { detail: { index } }));
}

export function showCard(view, index, { smooth = true } = {}) {
  const card = cardsOf(view)[index];
  if (!card) return;
  if (index !== view._cardIndex) select(view, index);
  container(view).scrollTo({ left: card.offsetLeft, behavior: smooth ? smoothly() : 'auto' });
}

function updateNav(view) {
  const root = view.shadowRoot;
  const cards = cardsOf(view);
  const index = view._cardIndex;
  const nav = root.getElementById('card-nav');
  if (!nav) return;
  markCurrentRow(view);
  nav.hidden = !isPhoneCards(view) || cards.length < 2;
  if (nav.hidden) return;
  root.getElementById('card-prev').disabled = index <= 0;
  root.getElementById('card-next').disabled = index >= cards.length - 1;
  root.getElementById('card-prev').ariaLabel = t('cardPrev');
  root.getElementById('card-next').ariaLabel = t('cardNext');
  const item = activeDay(view)?.scheduleItems?.[index];
  const name = document.createElement('span');
  name.className = 'visually-hidden';
  name.textContent = item ? ` · ${localizeBoundaryItem(item, getLang()).title}` : '';
  root.getElementById('card-count').replaceChildren(`${index + 1} / ${cards.length}`, name);
}

function markCurrentRow(view) {
  cardsOf(view).forEach((card, i) => {
    const row = card.querySelector('.card-row');
    if (i === view._cardIndex) row?.setAttribute('aria-current', 'true');
    else row?.removeAttribute('aria-current');
  });
}

/** 시트를 끝까지 올리면(셸이 sheet-list 를 붙인다) 같은 카드가 목록 줄이 된다. 내리면 보던 카드로 바로 돌린다. */
export function sheetListChanged(view) {
  const list = view.hasAttribute('sheet-list');
  const row = container(view);
  const active = view.shadowRoot.activeElement;
  const card = cardsOf(view)[view._cardIndex];
  // 목록에서는 줄 자체가 버튼들이라 가로 넘기기 초점 자리가 필요 없다.
  if (isPhoneCards(view)) row.tabIndex = list ? -1 : 0;
  if (list) {
    // 지도 결과로 바뀐 시각·이름이 목록에도 보이게 열 때 다시 만든다. 숨은 버튼에 있던 초점은 지금 카드의 줄로.
    buildRows(view);
    const current = card?.querySelector('.card-row');
    if (current && active && active !== current && (row.contains(active) || active.closest?.('#card-nav'))) current.focus();
    return;
  }
  if (card) row.scrollTo({ left: card.offsetLeft });
  // 누른 줄은 목록과 함께 숨는다. 초점을 그 카드가 있는 줄로 옮겨 잃지 않게 한다.
  if (active?.classList?.contains('card-row')) row.focus({ preventScroll: true });
}

// 목록에서 고른 카드: 명시적으로 고른 것이라 그 카드에서 나가는 구간이 있으면 '구간 열기'로 센다(넘기기는 세지 않는다).
function chooseCard(view, index) {
  // 같은 줄을 다시 눌러도 지도를 그 카드로 돌린다(그사이 지도에서 다른 곳을 봤을 수 있다).
  select(view, index);
  if ((view.lastTransitRoutes || []).some(leg => leg?.fromIndex === index && !leg.samePlace)) trackEvent('leg_focus_open', { opened_from: 'card' });
  view.dispatchEvent(new CustomEvent('card-chosen'));
}

// 목록 줄: 시각, 이름, 예약 배지. 카드 맨 앞에 두고 목록일 때만 보인다(카드 순서 = 일정 순서 그대로).
function buildRows(view) {
  const items = activeDay(view)?.scheduleItems || [];
  cardsOf(view).forEach((card, index) => {
    card.querySelector('.card-row')?.remove();
    const item = items[index];
    if (!item) return;
    const row = document.createElement('button');
    row.type = 'button';
    row.className = 'card-row';
    const time = Object.assign(document.createElement('span'), { className: 'card-row-time', textContent: item.time || '' });
    const name = Object.assign(document.createElement('span'), { className: 'card-row-title', textContent: localizeBoundaryItem(item, getLang()).title });
    row.append(time, ' ', name);
    // 카드의 '확정' 배지와 같은 기준(시각을 맡긴 꼭 갈 곳은 예약이 아니다).
    if (item.type === 'AnchorSchedule' && item.flexible !== true) row.append(' ', Object.assign(document.createElement('span'), { className: 'anchor-badge', textContent: t('anchorBadge') }));
    row.addEventListener('click', () => chooseCard(view, index));
    card.prepend(row);
    card.classList.add('card-listed');
  });
  markCurrentRow(view);
}

// 카드 N 의 한 줄은 N → N+1 구간이다. 지도가 잰 구간만 적고(같은 장소·못 잰 구간·마지막 카드는 줄이 없다), 누르면 N+1 로 길찾기.
export function refreshNextLegs(view) {
  view.shadowRoot.querySelectorAll?.('.card-next-leg').forEach(line => line.remove());
  if (!isPhoneCards(view)) return;
  const items = activeDay(view)?.scheduleItems || [];
  const request = view.currentItinerary?.request || view.currentItinerary?.metadata?.request;
  cardsOf(view).forEach((card, index) => {
    const leg = (view.lastTransitRoutes || []).find(route => route?.fromIndex === index);
    const to = items[index + 1];
    const body = card.querySelector('.schedule-card');
    if (!body || !to || to.stayUnsetLabel || !leg || leg.samePlace || !Number.isFinite(leg.durationMinutes)) return;
    const travel = [legModeText(leg), transitDurationText(leg)].filter(Boolean).join(' ');
    const line = document.createElement('button');
    line.type = 'button';
    line.className = 'card-next-leg';
    line.textContent = t('cardNextLeg').replace('{0}', travel).replace('{1}', localizeBoundaryItem(to, getLang()).title);
    line.ariaLabel = `${line.textContent} · ${t('directionsBtn')}`;
    line.addEventListener('click', event => {
      event.stopPropagation();
      // 카드의 길찾기와 같은 이름: 좌표뿐이거나 없는 위치는 제목으로 찾는다.
      openNavPopup(typeof to.location === 'string' && to.location ? to.location : to.title, safeHttpUrl(to.googleMapsUrl), line, view.shadowRoot, request);
    });
    // 출발 안내가 이미 있으면 그 위에 둔다(구간 → 언제 나설지 순서).
    const advice = body.querySelector('.card-departure');
    if (advice) advice.before(line);
    else body.append(line);
  });
  // 실측으로 바뀐 시각은 카드 배지만 고쳐 쓰고 다시 그리지 않는다. 목록 줄도 같이 맞춘다.
  buildRows(view);
}

// 여행 당일에는 다음 방문지로 가는 카드(지금 있는 곳: 그 카드의 줄·출발 안내·지도 구간이 다음 방문지로 간다),
// 다 지났으면 마지막 카드, 다른 날은 첫 카드에서 시작한다. 같은 날을 다시 그리면(편집·실측 보정) 보던 카드를 지킨다.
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

/** renderActiveDay 가 카드를 다 그린 뒤 부른다. 데스크톱에서는 역할 표시를 걷어 내기만 한다. */
export function syncCardCarousel(view) {
  const row = container(view);
  const cards = cardsOf(view);
  if (!row) return;
  refreshNextLegs(view);
  // 휴대폰과 데스크톱은 셸이 따로 세운 화면이라, 데스크톱 화면에는 카드 역할을 붙인 적이 없다.
  if (!isPhoneCards(view)) return updateNav(view);
  const label = (element, attributes) => Object.entries(attributes).forEach(([name, value]) => element.setAttribute(name, value));
  label(row, { role: 'region', 'aria-roledescription': t('cardCarousel'), 'aria-label': t('cardCarouselLabel') });
  // 화살표 키로 넘기려면 줄에 초점이 와야 한다(목록일 때는 줄 버튼들이 대신한다).
  row.tabIndex = view.hasAttribute('sheet-list') ? -1 : 0;
  cards.forEach((card, index) => label(card, { role: 'group', 'aria-roledescription': t('cardSlide'), 'aria-label': `${index + 1} / ${cards.length}` }));
  // 편집은 같은 계획 객체를 고친다(itinerary-state). 다른 일정을 열 때만 계획이 바뀐다.
  const shown = { plan: view.currentItinerary, day: view.activeDayIndex };
  const before = view._cardIndex;
  const reset = view._cardShown?.plan !== shown.plan || view._cardShown?.day !== shown.day;
  const remembered = !view._cardShown && lastShown?.plan === shown.plan && lastShown.day === shown.day ? lastShown.index : null;
  view._cardShown = shown;
  const index = Math.min(Math.max(remembered ?? (reset ? startIndex(view, activeDay(view)) : before || 0), 0), Math.max(cards.length - 1, 0));
  // 카드를 새로 그리면 줄이 처음으로 돌아간다. 보던 카드로 바로 돌린다.
  row.scrollTo({ left: cards[index]?.offsetLeft || 0 });
  // 지도는 고른 자리를 다시 그려도 지킨다. 바뀐 때만 알린다.
  if (reset || index !== before) select(view, index);
  else updateNav(view);
}
