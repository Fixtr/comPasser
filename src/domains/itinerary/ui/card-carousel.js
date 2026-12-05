import { t, getLang } from '../../../utils/i18n.js';
import { trackEvent } from '../../../utils/analytics.js';
import { safeHttpUrl } from '../../../utils/html-safety.mjs';
import { localTravelDate, travelRegion } from '../../../../functions/travel-region.mjs';
import { localizeBoundaryItem } from '../../planner/services/planner-constraints.mjs';
import { visitedStops, pickNextStop } from '../services/visited-stops.mjs';
import { legModeText, transitDurationText } from './itinerary-render-helpers.js';
import { openNavPopup } from './nav-popup.js';
import { cardContext, wireScheduleCard } from './itinerary-day-render.js';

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
  // 카드를 누르면 상세 보기. 카드 안의 버튼·링크·편집 칸은 제 일을 한다.
  row?.addEventListener('click', event => {
    if (!isPhoneCards(view) || view.hasAttribute('sheet-list') || event.target.closest?.('button, a, input, select, textarea, summary, label, form')) return;
    const index = cardsOf(view).indexOf(event.target.closest?.('.timeline-item'));
    if (index >= 0 && cardsOf(view)[index].querySelector('.card-detail-btn')) openCardDetail(view, index);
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
  // 안내 상자들은 여러 모듈이 제각각 켜고 끈다. 휴대폰 카드 위 한 줄은 그 변화를 지켜보고 따라간다.
  const watched = root.getElementById('results-content');
  if (watched && typeof MutationObserver === 'function') {
    // 비 예보·메모 상태처럼 나중에 붙는 안내의 글 변화도 따라가도록 전체를 본다. 하는 일은 안내 몇 개를 읽는 것뿐이다.
    new MutationObserver(() => refreshNoticeLine(view)).observe(watched, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'style'] });
  }
  root.getElementById('notice-line')?.addEventListener('click', () => {
    view.toggleAttribute('notices-open');
    refreshNoticeLine(view);
  });
  // 손으로 넘기면 스크롤이 카드에 붙어 멈춘다. 멈춘 뒤 한 번만 지도를 옮긴다.
  // scrollend 는 부드러운 스크롤이 끝난 뒤에 온다. 120ms 쉼으로 짐작하면 느린 기기에서 넘어가는 도중에 가까운 카드를 골라 버린다.
  // scrollend 가 없는 웹뷰만 쉼으로 짐작한다.
  // 손으로 넘기기 시작하면 버튼으로 가던 목표는 버린다.
  for (const type of ['pointerdown', 'touchstart', 'wheel']) row?.addEventListener(type, () => { view._seekCard = null; }, { passive: true });
  if ('onscrollend' in window) {
    row?.addEventListener('scrollend', () => settle(view), { passive: true });
    return;
  }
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
  // 버튼·키로 고른 카드로 가는 중이면, 이전 스크롤이 늦게 보낸 scrollend 가 고른 카드를 되돌리지 않게 한다.
  // shortcut: 1초만 지킨다. 그보다 오래 걸리는 부드러운 스크롤이 생기면 목표에 닿을 때까지로 바꾼다.
  const seek = view._seekCard;
  if (seek && nearest !== seek.index && performance.now() < seek.until) return;
  view._seekCard = null;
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
  view._seekCard = { index, until: performance.now() + 1000 };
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

// 경고색 상자인 안내(비 소식·메모 불러오기 실패 포함)가 먼저다: 접힌 한 줄은 맨 앞의 것을 보이므로 경고가 '외 N건' 뒤에 숨지 않는다.
const WARNINGS = ['#anchor-time-warning', '#boundary-route-warning', '#end-time-warning', '#rain-banner', '.stop-notes-status'];
const NOTICES = [...WARNINGS, '#shared-notice', '#transit-notice'];

/** 휴대폰 카드 위의 안내 한 줄: 보이는 첫 안내의 글과 나머지 개수. 누르면 안내 전체를 펼친다. */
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

/** 카드를 누르면 여는 상세 보기: 그 카드의 사본에 카드와 같은 버튼 연결(방문 완료·편집·메모·길찾기)을 한다. */
export function openCardDetail(view, index) {
  const dialog = view.shadowRoot.getElementById('card-detail');
  const item = activeDay(view)?.scheduleItems?.[index];
  if (!dialog || !cardsOf(view)[index] || !item) return;
  // 보이는 카드의 상세다. 닫으면 초점이 그 카드로 돌아가니, 다른 카드였다면 먼저 그 카드를 보인다(지도도 따라간다).
  if (index !== view._cardIndex) showCard(view, index, { smooth: false });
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
  card.querySelectorAll('.card-next-leg, .card-departure, .card-detail-btn, .card-row, [class^="stop-note-"], form').forEach(node => node.remove());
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
  dialog.querySelector('#card-detail-title').textContent = localizeBoundaryItem(item, getLang()).title;
  const badge = source.querySelector('.time-badge').cloneNode(true);
  dialog.querySelector('.card-detail-body').replaceChildren(badge, card);
  // 영업시간·지도에서 찾은 곳·실측 시각과 체류·예약까지 여유는 카드에 늦게 채워진다. 열려 있는 동안 사본이 따라가게 한다.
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

// 카드마다 '자세히' 버튼. 카드를 눌러도 열리지만 키보드·낭독기 사용자에게는 버튼이 있어야 한다.
function addDetailButtons(view) {
  const items = activeDay(view)?.scheduleItems || [];
  cardsOf(view).forEach((card, index) => {
    const titleRow = card.querySelector('.schedule-title-row');
    if (!titleRow || !items[index]) return;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'card-detail-btn';
    button.textContent = t('cardDetail');
    button.ariaLabel = `${localizeBoundaryItem(items[index], getLang()).title} ${t('cardDetail')}`;
    button.addEventListener('click', () => openCardDetail(view, index));
    titleRow.after(button);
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
  addDetailButtons(view);
  refreshNoticeLine(view);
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
  // 다시 그려도 상세 보기는 같은 장소를 따라간다(순서를 바꿨으면 그 카드를 보인다). 빠졌으면 닫는다.
  const dialog = view.shadowRoot.getElementById('card-detail');
  if (!dialog?.open) return;
  const moved = (activeDay(view)?.scheduleItems || []).findIndex(item => item.stopId && item.stopId === view._detail?.stopId);
  if (moved < 0 || !cards[moved]) return dialog.close();
  if (moved !== view._cardIndex) showCard(view, moved, { smooth: false });
  view._detail.index = moved;
  fillDetail(view, dialog, moved);
}
