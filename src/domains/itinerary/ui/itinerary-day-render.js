import { visitedStops, stopKeys } from '../services/visited-stops.mjs';
import { t, getLang } from '../../../utils/i18n.js';
import { escapeHtml } from '../../../utils/html-safety.mjs';
import { renderScheduleCard } from './itinerary-schedule-card.js';
import { openNavPopup } from './nav-popup.js';
import { isEditableItem } from '../services/itinerary-edit.mjs';
import { refreshHours } from './itinerary-hours.js';
import { refreshRainBanner } from './rain-banner.js';
import { refreshReplanButton } from './itinerary-replan.js';
import { refreshDepartureCard } from './departure-card.js';
import { syncPhoneList } from './phone-stop-list.js';
import { openVisitTimeEditor } from './visit-time-editor.js';
import { attachStopNoteControl } from './stop-note-editor.js';
import { stopNoteKeys } from '../services/stop-notes.mjs';
import { labelBoundaryItem } from '../../planner/services/planner-constraints.mjs';
import { Capacitor } from '@capacitor/core';
import { tripHeading } from '../services/itinerary-title.mjs';
import { todayDayIndex } from '../services/upcoming-trip.mjs';

// The page's h1 at the top of the schedule: the saved trip's name, else the trip ('도쿄 3박 4일'), large; its dates on the line below.
export function renderPageHeading(view, days) {
  const headerEl = view.shadowRoot.getElementById('day-title-header');
  if (!headerEl) return;
  const plan = view.currentItinerary;
  const { title, dates } = tripHeading({ request: plan?.request || plan?.metadata?.request, days, title: view.state.current?.title }, getLang());
  headerEl.innerHTML = `<span class="trip-title">${escapeHtml(title)}</span>${dates ? `<span class="trip-dates">${escapeHtml(dates)}</span>` : ''}`;
  headerEl.style.display = 'block';
}

export function renderCurrentState(view) {
  try {
    view.invalidateMapRequest();
    view._itineraryVersion += 1;
    view.refreshAccessControls();
    view.setLoading(false);

    // 복원할 때 제약 조건 보정을 다시 적용하면 사용자의 편집·실제 이동시간이
    // 되돌아간다. 상태 모듈이 가진 최신 데이터와 선택 날짜를 그대로 표시한다.
    const safePlan = view.normalizeData(view.currentItinerary);

    if (!safePlan || !Array.isArray(safePlan.days) || safePlan.days.length === 0) {
      view.setError(`<div class="state-block"><p class="state-desc" data-i18n="viewNoItemsDesc">${t('viewNoItemsDesc')}</p></div>`);
      return;
    }

  const primaryBar = view.shadowRoot.getElementById('actions-primary');
  if (primaryBar) primaryBar.hidden = false;

  const shareBtn = view.shadowRoot.getElementById('share-itinerary-btn');
  if (shareBtn) shareBtn.style.display = 'block';

  const downloadBtn = view.shadowRoot.getElementById('download-image-btn');
  if (downloadBtn) downloadBtn.style.display = 'block';

  // shortcut: native web views do not download blob links, so the apps hide this; add a share plugin to offer it there.
  const calendarBtn = view.shadowRoot.getElementById('calendar-export-btn');
  if (calendarBtn) calendarBtn.style.display = Capacitor.isNativePlatform() ? 'none' : 'block';

  view.renderDayTabs(safePlan);

  // Render initial
  view.requestMapRoute();
  } catch (error) {
    console.error('renderCurrentState error:', error);
  }
}

export function renderDayTabs(view, safePlan) {
  const tabsContainer = view.shadowRoot.getElementById('day-tabs-container');
  tabsContainer.innerHTML = '';
  view._tabsToday = todayDayIndex(view.currentItinerary, new Date());
  
  if (safePlan.days.length > 1) {
    tabsContainer.style.display = 'flex';
    safePlan.days.forEach((dayData, idx) => {
      const tabBtn = document.createElement('button');
      tabBtn.className = `day-tab-btn ${idx === view.activeDayIndex ? 'active' : ''}`;
      
      const { label, date, today } = dayParts(view, dayData, idx);
      if (today) tabBtn.dataset.today = '';
      // 모양은 전부 itinerary-style.js 의 .day-tab-btn 이 맡는다. 날짜는 고른 탭과 오늘 탭에만 보이고 나머지는 낭독기만 읽는다.
      tabBtn.innerHTML = `<strong>${escapeHtml(label)}</strong>${date ? `<span class="tab-date">· ${escapeHtml(date)}</span>` : ''}`;
      
      tabBtn.addEventListener('click', () => {
        view.selectDay(idx);
      });
      
      tabsContainer.appendChild(tabBtn);
    });
  } else {
    tabsContainer.style.display = 'none';
  }
  view.renderPageHeading(safePlan.days);
}

/** '2일차' 와 '12.13'(그날이 여행지의 오늘이면 '오늘'). 일차 탭과 지도 위 날짜 알약이 같은 글자를 쓴다. */
export function dayParts(view, dayData, idx) {
  const date = /^\d{4}-(\d{2})-(\d{2})/.exec(String(dayData?.date || ''));
  const today = idx === todayDayIndex(view.currentItinerary, new Date());
  return {
    label: (t('day_n') || '{0}일차').replace('{0}', dayData?.day || idx + 1),
    date: today ? t('date_today') : date ? `${date[1]}.${date[2]}` : '',
    today,
  };
}

// 최후의 방어벽: 구버전 데이터 파손으로 인해 scheduleItems가 없을 때
function emptyDayItem() {
  const fallbackItem = document.createElement('div');
  fallbackItem.className = 'timeline-item';
  fallbackItem.innerHTML = `
    <div class="time-badge">--:--</div>
    <div class="schedule-card" style="border-color: var(--cp-danger); border-left-color: var(--cp-danger); background: var(--cp-danger-bg);">
      <div class="schedule-title" style="color: var(--cp-danger);" data-i18n="viewNoItemsTitle">${t('viewNoItemsTitle')}</div>
      <div class="schedule-desc" style="color: var(--cp-danger);" data-i18n="viewNoItemsDesc">${t('viewNoItemsDesc')}</div>
    </div>
  `;
  return fallbackItem;
}

/** 그날 카드의 버튼을 잇는 데 필요한 값. 휴대폰 상세 보기(phone-stop-list.js)도 같은 값을 쓴다. */
export function cardContext(view, dayData) {
  const tripId = view.visitTripId;
  const userId = view.state.userId;
  return { dayData, tripId, userId, visited: tripId ? visitedStops.visited(tripId, userId) : null, keys: stopKeys(dayData),
    noteKeys: view.state.current?.source.kind === 'private' && view.canEdit() ? stopNoteKeys(dayData) : [] };
}

/** 카드 하나를 만들고 그 안의 버튼을 연결한다. */
function buildTimelineItem(view, ctx, scheduleItem, idx) {
  const item = document.createElement('div');
  item.className = 'timeline-item';
  item.innerHTML = renderScheduleCard(labelBoundaryItem(scheduleItem, getLang()), idx, view.canEdit(), ctx.visited?.has(ctx.keys[idx]));
  const card = item.querySelector('.schedule-card');
  if (card) wireScheduleCard(view, ctx, card, scheduleItem, idx);
  return item;
}

/** 카드 안의 버튼을 잇는다. 휴대폰 상세 보기는 같은 카드의 사본에 같은 연결을 한다. */
export function wireScheduleCard(view, ctx, card, scheduleItem, idx) {
  const { dayData, tripId, userId, noteKeys } = ctx;
  if (noteKeys[idx]) attachStopNoteControl(view, card, idx, noteKeys[idx]);
  card.querySelector('.visited-btn')?.addEventListener('click', () => {
    // Place lookups and measured times change the day after render without rebuilding the cards.
    const day = view.normalizeData(view.currentItinerary)?.days?.[view.activeDayIndex] || dayData;
    const on = visitedStops.toggle(tripId, stopKeys(day)[idx], userId);
    // 상세 보기에서 눌러도 일정의 카드가 함께 바뀐다(같은 번호의 카드가 둘일 수 있다).
    (view.shadowRoot.querySelectorAll?.(`.schedule-card[data-index="${idx + 1}"]`) || [card]).forEach(each => {
      if (on) each.setAttribute('data-visited', 'true');
      else each.removeAttribute('data-visited');
      each.querySelector('.visited-btn')?.setAttribute('aria-pressed', String(on));
    });
    refreshReplanButton(view);
    refreshDepartureCard(view);
    refreshRainBanner(view);
  });

  card.querySelectorAll('.item-edit-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      // 휴대폰 상세 보기(모달) 안에서는 body 에 붙는 확인 창이 눌리지 않는다. 빼기는 확인을 묻으니 먼저 닫는다.
      if (btn.dataset.edit === 'remove') btn.closest('dialog')?.close();
      view.handleItemEdit(btn.dataset.edit, Number(btn.dataset.idx));
    });
  });

  // 길찾기 버튼 — anchorEl(버튼 자체)을 넘겨 뷰포트 좌표 계산
  const navBtn = card.querySelector('.nav-btn');
  card.querySelector('.visit-time-btn')?.addEventListener('click', () => openVisitTimeEditor(view, card, idx));
  card.querySelector('.replace-place-btn')?.addEventListener('click', () => view.openReplacement(card, idx));
  card.querySelector('.indoor-alternatives-btn')?.addEventListener('click', () => view.openReplacement(card, idx, true));
  if (navBtn) {
    navBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      // A missing or coordinate-only location falls back to the title (the map's next-place panel, openNextDirections, does the same).
      const loc = typeof scheduleItem.location === 'string' && scheduleItem.location ? scheduleItem.location : scheduleItem.title;
      const gmaps = navBtn.getAttribute('data-gmaps');
      // 상세 보기(모달)에서는 팝업이 막히므로 닫고, 보이는 카드의 '자세히'에 붙여 연다(닫으면 초점도 그리로 간다).
      const dialog = navBtn.closest('dialog');
      dialog?.close();
      const anchor = dialog ? view.shadowRoot.querySelectorAll('#timeline-container > .timeline-item')[idx]?.querySelector('.card-detail-btn') : navBtn;
      openNavPopup(loc, gmaps, anchor || null, view.shadowRoot, view.currentItinerary?.request || view.currentItinerary?.metadata?.request);
    });
  }
}

// 카드 사이 이동 정보 슬롯: 지도(map-view)가 계산한 실제 경로가 채워진다
function appendGapSlots(view, container, items, idx) {
  const transitSlot = document.createElement('div');
  transitSlot.className = 'transit-info hidden';
  transitSlot.id = `transit-info-${idx}`;
  container.appendChild(transitSlot);

  // 여기에 장소를 끼워 넣을 수 있다는 걸 자리로 보여준다. 도착 뒤에는
  // 넣을 수 없으므로 마지막 카드 다음에는 만들지 않는다.
  const nextItem = items[idx + 1];
  if (view.canEdit() && (isEditableItem(items[idx]) || isEditableItem(nextItem))) {
    container.appendChild(view.buildInsertSlot(idx + 1));
  }
}

export function renderActiveDay(view, safePlan) {
  const source = view.currentItinerary;
  const dayIndex = view.activeDayIndex;
  const request = view._mapRequest;
  const container = view.shadowRoot.getElementById('timeline-container');
  if (!container) return;

  // 날짜를 바꾸면 경고/안내/비용도 그 날짜 기준으로 다시 계산해야 한다.
  view.refreshEndTimeWarning();
  view.refreshTransitNotice();
  view.refreshCostSummary();
  refreshRainBanner(view);
  refreshReplanButton(view); // the late card's hint names this button
  refreshDepartureCard(view);
  
  // Update Tabs UI
  const tabsContainer = view.shadowRoot.getElementById('day-tabs-container');
  const tabs = tabsContainer.querySelectorAll('.day-tab-btn');
  // 모양은 .day-tab-btn / .active 가 맡는다. 여기서 인라인으로 다시
  // 칠하던 코드가 있었는데, 최초 렌더만 고쳐 놓고 "탭 색을 고쳤다"고
  // 믿게 만들었다. 클릭하면 곧바로 보라로 돌아왔다.
  tabs.forEach((tab, idx) => {
    tab.classList.toggle('active', idx === view.activeDayIndex);
  });
  // 탭이 넘치면 고른 탭을 가운데로 가로로만 굴린다(scrollIntoView 는 시트·페이지까지 세로로 움직인다).
  const chosen = tabs[view.activeDayIndex]?.getBoundingClientRect();
  if (chosen) {
    const box = tabsContainer.getBoundingClientRect();
    tabsContainer.scrollLeft += chosen.left - box.left - (box.width - chosen.width) / 2;
  }

  // Fade Out
  container.style.opacity = '0';
  // 계산이 빠르게 끝나도 이전 날짜의 카드에 결과를 붙이지 않는다.
  container.innerHTML = '';
  
  setTimeout(() => {
    if (source !== view.currentItinerary || dayIndex !== view.activeDayIndex
      || request !== view._mapRequest) return;
    container.innerHTML = ''; // Clear old
    
    const dayData = safePlan.days[view.activeDayIndex];
    if (!dayData) {
      syncPhoneList(view);
      container.style.opacity = '1';
      return;
    }

    const items = dayData.scheduleItems || [];
    const ctx = cardContext(view, dayData);
    const noteKeys = ctx.noteKeys;
    if (!noteKeys.some(Boolean)) view.shadowRoot.querySelector?.('.stop-notes-status')?.remove();
    refreshDepartureCard(view);
    
    if (items.length === 0) {
      container.appendChild(emptyDayItem());
      syncPhoneList(view);
      container.style.opacity = '1';
      return;
    }

    items.forEach((scheduleItem, idx) => {
      container.appendChild(buildTimelineItem(view, ctx, scheduleItem, idx));
      if (idx < items.length - 1) appendGapSlots(view, container, items, idx);
    });

    // 지도 응답이 카드의 전환 애니메이션보다 빨랐어도 새 카드에 표시한다.
    view.applyResolvedPlaces(view.lastResolvedPlaces);
    view.renderTransitInfo(view.lastTransitRoutes);
    view.refreshEndTimeWarning(); // reservation slack is written into the cards just built
    refreshHours(view);
    // 휴대폰 목록: 이동 줄과 고른 장소를 맞추고, 출발 안내를 그 카드 안에 넣는다(카드가 있어야 들어간다).
    syncPhoneList(view);
    refreshDepartureCard(view);

    // Fade In
    requestAnimationFrame(() => {
      if (source === view.currentItinerary && request === view._mapRequest) container.style.opacity = '1';
    });
    
  }, 150); // wait for fade out
}
