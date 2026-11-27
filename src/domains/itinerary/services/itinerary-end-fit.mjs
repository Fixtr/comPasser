import { nextVisitStart } from './itinerary-hours.mjs';
import { applyTransitDelays, getEndTimeOverflowMinutes, isFixedAnchor, minimumStayMinutes, routeDepartureClock, minutesOf as minutes } from './itinerary-schedule-adjust.mjs';
import { GAP_FILL } from '../../../../functions/route-rules/absolute.mjs';
import { MEAL_TIMES } from '../../../../functions/route-rules/regions/default.mjs';

const EARLIEST_LUNCH = minutes(MEAL_TIMES.earliestLunch);
const LUNCH = minutes(MEAL_TIMES.lunch.from);
const DINNER_FROM = minutes(MEAL_TIMES.dinnerFrom);
const DINNER_FLOOR = minutes(MEAL_TIMES.dinnerFloor);
const DINNER = minutes(MEAL_TIMES.dinner.from);

const time = value => `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`;

export function hasUnavoidableFixedArrivalConflict(items, routes) {
  if (!Array.isArray(items)) return false;
  return items.some((target, index) => {
    if (target.type !== 'AnchorSchedule' || index === 0 ||
        !['departure', 'AnchorSchedule'].includes(items[index - 1].type)) return false;
    const departure = minutes(routeDepartureClock(items[index - 1])) ?? minutes(items[index - 1].time);
    const deadline = minutes(target.time);
    if (departure === null || deadline === null) return false;
    if (departure > deadline) return true;
    return (routes || []).some(route => route.fromIndex === index - 1 &&
      (route.toIndex ?? route.fromIndex + 1) === index &&
      Number.isFinite(route.durationMinutes) && route.durationMinutes >= 0 &&
      departure + route.durationMinutes > deadline);
  });
}

export function hasFixedArrivalConflict(items, routes) {
  if (!Array.isArray(items)) return false;
  // Known overlapping visits are impossible even when a missing place means
  // Google cannot return the intervening route. Do not require a route to warn.
  if (items.some((item, index) => {
    if (item.type !== 'AnchorSchedule') return false;
    const deadline = minutes(item.time);
    return deadline !== null && items.slice(0, index).some(previous => {
      const end = minutes(previous.endTime) ?? minutes(previous.time);
      return end !== null && end > deadline;
    });
  })) return true;
  return (routes || []).some(route => {
    const to = route.toIndex ?? route.fromIndex + 1;
    const origin = items[route.fromIndex], target = items[to];
    const departure = minutes(routeDepartureClock(origin)) ?? minutes(origin?.time);
    const deadline = minutes(target?.time);
    return target?.type === 'AnchorSchedule' && departure !== null && deadline !== null &&
      Number.isFinite(route.durationMinutes) && route.durationMinutes >= 0 &&
      departure + route.durationMinutes > deadline;
  });
}

// Minutes to spare (or late) before each fixed reservation, from the stop right before it.
// measured:false means no route was measured, so travel counts as 0: free time is only an upper bound
// and must not be shown as an on-time arrival; lateness is then a lower bound.
export function fixedArrivalSlack(items, routes) {
  if (!Array.isArray(items)) return [];
  return items.flatMap((item, index) => {
    const start = minutes(item?.time), prevEnd = index > 0 ? minutes(routeDepartureClock(items[index - 1])) ?? minutes(items[index - 1].time) : null;
    if (!isFixedAnchor(item) || start === null || prevEnd === null) return [];
    const route = (routes || []).find(leg => leg?.fromIndex === index - 1 && (leg.toIndex ?? leg.fromIndex + 1) === index &&
      Number.isFinite(leg.durationMinutes) && leg.durationMinutes >= 0);
    const spare = start - prevEnd - (route ? Math.ceil(route.durationMinutes) : 0);
    return [{ index, freeMinutes: Math.max(0, spare), lateMinutes: Math.max(0, -spare), measured: Boolean(route) }];
  });
}

// Fit each measured run between fixed anchors and unmeasured legs independently.
// Recheck routes after removing an optional stop; old route indexes no longer
// describe the new neighbors.
export function fitMeasuredSchedule(items, routes, endTime, startTime, { compact = false, date = '', hoursByIndex = [] } = {}) {
  if (Array.isArray(items)) {
    const resolved = items.filter(item => item.type === 'AnchorSchedule' ||
      item.type === 'departure' || item.type === 'arrival' ||
      item.addedByUser === true || !item.placeIntent || item.placeStatus !== 'unresolved' ||
      !['filtered', 'no-results'].includes(item.unresolvedReason));
    if (resolved.length !== items.length) return { items: resolved, adjusted: true };
  }
  const delayed = applyTransitDelays(items, routes, startTime);
  const unchanged = { items: delayed, adjusted: false };
  const ceiling = minutes(endTime);
  if (!Array.isArray(items) || items.length < 2 || ceiling === null ||
      items[0].type !== 'departure' || items.at(-1).type !== 'arrival') return unchanged;
  const travel = new Map();
  for (const route of routes || []) {
    const to = route.toIndex ?? route.fromIndex + 1;
    if (Number.isInteger(route.fromIndex) && to === route.fromIndex + 1 &&
        Number.isFinite(route.durationMinutes) && route.durationMinutes >= 0) {
      travel.set(to, Math.ceil(route.durationMinutes));
    }
  }
  const starts = items.map((item, i) => minutes(item.type === 'departure' ? delayed[i].time : item.time));
  const ends = items.map((item, i) => ['departure', 'arrival'].includes(item.type) ? starts[i] : minutes(item.endTime) ?? starts[i]);
  const result = delayed.map(item => ({ ...item }));
  let adjusted = false;
  const stays = ends.map((end, i) => end - starts[i]);
  const fixed = [0, ...items.flatMap((item, i) => i > 0 && i < items.length - 1 && item.type === 'AnchorSchedule' && item.flexible !== true ? [i] : []), items.length - 1];
  // An unknown afternoon route must not prevent repairing the measured morning,
  // so split blocks at unmeasured legs. A missing route is never a zero-minute
  // journey: the item after one keeps its shown time, the item before it may only
  // move earlier, and only fully measured blocks may shorten or remove visits.
  const runs = [];
  for (let block = 1; block < fixed.length; block++) {
    let left = fixed[block - 1];
    const right = fixed[block];
    for (let i = left + 1; i <= right; i++) {
      if (travel.has(i)) continue;
      if (i - 1 > left) runs.push([left, i - 1, true, true]);
      left = i;
    }
    if (right > left) runs.push([left, right, false, left !== fixed[block - 1]]);
  }
  const shownEnd = i => minutes(delayed[i].endTime) ?? minutes(delayed[i].time);
  for (const [left, right, soft, partial] of runs) {
    const last = soft ? right : right - 1; // last movable item
    const deadline = soft ? shownEnd(right) : right === items.length - 1 ? ceiling : starts[right];
    if (deadline === null || shownEnd(left) === null || Array.from({length:right-left}, (_, n) => left+n+1)
      .some(i => starts[i] === null || ends[i] < starts[i])) continue;
    const conflict = !partial && (right === items.length - 1
      ? getEndTimeOverflowMinutes(delayed, endTime) > 0
      : shownEnd(right-1) + travel.get(right) > deadline);
    if (!conflict && !compact && !items.slice(left + 1, last + 1).some(item => item.flexible === true)) continue;
    const visitStart = (i, cursor) => {
      // Preserve requested lower bounds and meal windows while removing AI padding. Compaction never moves a meal
      // below 11:00 (or below its own earlier brunch time), a late lunch below 12:00, or a 15:00+ dinner below 17:00.
      const meal = items[i].type === 'dining' && items[i].placeIntent?.category !== 'cafe'
        ? (starts[i] >= DINNER ? DINNER : !compact ? cursor : starts[i] >= DINNER_FROM ? DINNER_FLOOR : starts[i] >= LUNCH ? LUNCH : EARLIEST_LUNCH) : cursor;
      cursor = Math.max(cursor, minutes(items[i].visitNotBefore) ?? cursor, Math.min(starts[i], meal),
        items[i].addedByUser === true ? starts[i] : cursor);
      return nextVisitStart(items[i], date, hoursByIndex[i], cursor, stays[i], Math.max(deadline, cursor + stays[i])) ?? deadline + 1;
    };
    const projectedEnd = () => {
      let cursor=shownEnd(left);
      for(let i=left+1;i<=right;i++) {
        cursor+=travel.get(i) + (items[i-1].gapFill ? GAP_FILL.slack : 0);
        if(i<=last) cursor=visitStart(i, cursor)+stays[i];
      }
      return cursor;
    };
    let excess = Math.max(0, projectedEnd() - deadline);
    for (let i = right - 1; !partial && i > left && excess > 0; i--) {
      if (items[i].type === 'AnchorSchedule' || items[i].addedByUser === true) continue;
      const reduction = Math.min(excess, Math.max(0, stays[i] - minimumStayMinutes(items[i])));
      stays[i] -= reduction;
      excess = Math.max(0, projectedEnd() - deadline);
    }
    if (excess > 0) {
      const removable = partial ? undefined : Array.from({ length: right - left - 1 }, (_, n) => right - 1 - n)
        .find(i => items[i].type !== 'AnchorSchedule' && items[i].placeIntent && items[i].addedByUser !== true);
      if (removable !== undefined) return {
        items: items.filter((_, i) => i !== removable).map((item, i) => i === 0 ? delayed[0] : item),
        adjusted: true
      };
      continue;
    }
    let cursor = shownEnd(left);
    for (let i = left + 1; i <= right; i++) {
      cursor += travel.get(i) + (items[i-1].gapFill ? GAP_FILL.slack : 0);
      if (i > last && i !== items.length - 1) break; // fixed anchor may include waiting
      if (i <= last) cursor = visitStart(i, cursor);
      // The day's arrival stays at the requested end; time saved by compacting shows as free time on the last leg.
      result[i].time = time(i === items.length - 1 ? Math.max(cursor, deadline) : cursor);
      if (i <= last) {
        cursor += stays[i];
        result[i].endTime = time(cursor);
        if (stays[i] !== ends[i] - starts[i]) delete result[i].duration;
      } else result[i].endTime = '';
    }
  }
  adjusted = result.some((item, i) => item.time !== delayed[i].time || item.endTime !== delayed[i].endTime);
  return { items: result, adjusted };
}
