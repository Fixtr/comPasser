import { t, getLang } from '../../../utils/i18n.js';
import { trackEvent } from '../../../utils/analytics.js';
import { localTravelDate, travelRegion } from '../../../../functions/travel-region.mjs';
import { localizeBoundaryItem } from '../../planner/services/planner-constraints.mjs';
import { departureAdvice } from '../services/departure-advice.mjs';
import { minutesOf } from '../services/itinerary-schedule-adjust.mjs';
import { visitedStops } from '../services/visited-stops.mjs';
import { transitDurationText, legModeText } from './itinerary-render-helpers.js';
import { refreshReplanButton } from './itinerary-replan.js';
import { announceStop, isPhoneCards } from './phone-stop-list.js';
import { todayDayIndex } from '../services/upcoming-trip.mjs';

// The advice follows the clock: run on each minute a card is up and when the screen comes back.
export function tickDepartureCard(view) {
  // 여행지 자정이 지나면 '오늘'이 옮겨 간다. 고른 날은 두고 일차 탭과 지도 날짜 알약의 글자만 다시 쓴다.
  const plan = view._tabsToday !== undefined && view.normalizeData(view.currentItinerary);
  if (plan?.days?.length && todayDayIndex(view.currentItinerary, new Date()) !== view._tabsToday) {
    view.renderDayTabs(plan);
    announceStop(view);
  }
  refreshReplanButton(view);
  refreshDepartureCard(view);
}

// Read-only: shown to the owner on the trip day, from the legs the map already measured (no route request).
// Call it wherever the day, its measured legs, its visited marks or the replan button change.
export function refreshDepartureCard(view) {
  const card = view.shadowRoot.getElementById('departure-card');
  if (!card) return;
  card.hidden = true;
  // 휴대폰 카드에서는 예약으로 떠나는 카드 안에 들어간다(.card-departure). 다시 그릴 때마다 지우고 새로 넣는다.
  view.shadowRoot.querySelectorAll?.('.card-departure').forEach(advice => advice.remove());
  const legButton = view.shadowRoot.getElementById('departure-leg-btn');
  if (legButton) legButton.hidden = true;
  clearTimeout(view._departureTimer);
  const plan = view.currentItinerary;
  const day = view.canEdit() && view.normalizeData(plan)?.days?.[view.activeDayIndex];
  if (!day) return;
  const now = new Date();
  const { timeZone } = travelRegion(plan.request || plan.metadata?.request);
  const isToday = String(day.date).slice(0, 10) === localTravelDate(now, timeZone);
  const clock = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(now);
  const advice = departureAdvice(day.scheduleItems, view.lastTransitRoutes, isToday ? minutesOf(clock) : null,
    { visited: view.visitTripId ? visitedStops.visited(view.visitTripId, view.state.userId) : null });
  if (advice.state === 'hidden') return;
  const fill = (key, ...values) => t(key).replace(/\{(\d)\}/g, (_, n) => values[n]);
  const named = item => `${item.time} ${localizeBoundaryItem(item, getLang()).title}`;
  const { reservation, from, route } = advice;
  const origin = from && localizeBoundaryItem(from, getLang()).title;
  const travel = transitDurationText(route);
  // 지도가 잰 수단을 적는다("도보 18분"). 수단을 모르면 예전처럼 "이동 18분".
  const mode = legModeText(route);
  const replan = view.shadowRoot.getElementById('replan-trip-btn');
  const [label, main, detail] = {
    ok: () => [named(reservation), fill('departLeaveAt', advice.leaveTime),
      [travel && origin ? fill(mode ? 'departFromBy' : 'departFrom', origin, mode ? `${mode} ${travel}` : travel) : origin || travel, fill('departEarly', advice.buffer)].filter(Boolean).join(' · ')],
    go: () => [named(reservation), t('departNow'), fill('departSpare', advice.spare)],
    late: () => [named(reservation), fill('departLate', reservation.time), replan && !replan.hidden ? fill('departLateHint', t('replanBtn')) : ''],
    unknown: () => [named(reservation), t('departUnknown'), ''],
    next: () => [t('departNextVisit'), named(advice.stop), ''],
  }[advice.state]();
  card.dataset.state = advice.state;
  // Once per state of a day's card, not on each minute's refresh; the key stays here and only the state is sent.
  const shown = [view.visitTripId, view.activeDayIndex, advice.state].join();
  if (view._departureShown !== shown) trackEvent('departure_card_shown', { state: advice.state });
  view._departureShown = shown;
  const legIndex = reservation ? day.scheduleItems.indexOf(reservation) - 1 : -1;
  view._departureLeg = legIndex;
  view._departureTimer = setTimeout(() => tickDepartureCard(view), 60000);
  if (isPhoneCards(view)) {
    // 카드 N 다음의 이동 줄이 N → 예약 구간이고, 그 카드를 고르면 지도도 그 구간이다. 다음 방문(next)은 지도 위 '다음 장소' 패널이 보여 준다.
    const from = view.shadowRoot.querySelectorAll('#timeline-container > .timeline-item > .schedule-card')[legIndex];
    if (!from) return;
    const box = document.createElement('p');
    box.className = 'card-departure';
    box.dataset.state = advice.state;
    [main, detail].filter(Boolean).forEach((text, index) => box.append(Object.assign(document.createElement(index ? 'span' : 'strong'), { textContent: text })));
    from.append(box);
    return;
  }
  // 예약으로 가는 구간이 지도에 선으로 있을 때만 누를 수 있다(같은 장소 안 이동은 선이 없다).
  if (legButton && (view.lastTransitRoutes || []).some(leg => leg?.fromIndex === legIndex && !leg.samePlace)) legButton.hidden = false;
  [label, main, detail].forEach((text, index) => { card.children[index].textContent = text; });
  card.hidden = false;
}
