import { normalizeSelectedPlace } from '../../planner/services/selected-place.mjs';
import { assessVisitHours, nextVisitStart } from './itinerary-hours.mjs';
import { minutesOf as minutes } from './itinerary-schedule-adjust.mjs';
import { isFixedPlace, recommendationCenters } from '../../map/services/recommendation-place.mjs';
import { GAP_FILL, MAX_CAFES_PER_DAY } from '../../../../functions/route-rules/absolute.mjs';

const time = value => `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`;
// A 60-minute filler is never a full meal: the generator owns meal windows, so the food theme gets a cafe.
const GAP_INTENTS = {
  food: { category: 'cafe', ko: '디저트 카페', en: 'dessert cafe' },
  activity: { category: 'park', ko: '공원', en: 'park' },
  healing: { category: 'park', ko: '조용한 공원', en: 'quiet park' },
  photo: { category: 'tourist_attraction', ko: '전망 좋은 명소', en: 'scenic viewpoint' }
};
// Google often lists no hours for landmarks and parks, and most are open all day: a looked-up place of these
// types without hours is accepted. A failed lookup (null) is still rejected; cafes and the rest need real hours.
const OPEN_AIR = new Set(['park', 'tourist_attraction']);
const hoursOk = (item, data, status) => ['current','regular'].includes(status) || (!!data && status === 'unknown' && OPEN_AIR.has(item.placeIntent?.category));
const DEFAULT_GAP_INTENT = { category: 'tourist_attraction', ko: '관광 명소', en: 'tourist attraction' };
// Parks are daylight visits (Sapporo in December: a 'quiet park' at 17:07, an hour after sunset). Sights and
// viewpoints stay open-air at night: night views are often the point.
const DAYLIGHT = new Set(['park']);
const NIGHT_GAP_INTENT = { category: 'cafe', ko: '분위기 좋은 카페', en: 'cozy cafe' };
const RAD = Math.PI / 180;

// Local clock minutes of sunset at a stop (NOAA sunrise equation, within a few minutes); null without a time zone
// or on a day the sun does not set.
export function sunsetMinutes(date, { lat, lng } = {}, timeZone) {
  const [y, m, d] = String(date).slice(0, 10).split('-').map(Number);
  if (!timeZone || ![y, m, d, lat, lng].every(Number.isFinite)) return null;
  const solarNoon = Math.ceil(Date.UTC(y, m - 1, d) / 86400000 + 2440587.5 - 2451545 + 0.0008) - lng / 360;
  const anomaly = (357.5291 + 0.98560028 * solarNoon) % 360;
  const centre = 1.9148 * Math.sin(anomaly * RAD) + 0.02 * Math.sin(2 * anomaly * RAD) + 0.0003 * Math.sin(3 * anomaly * RAD);
  const longitude = (anomaly + centre + 282.9372) % 360;
  const transit = 2451545 + solarNoon + 0.0053 * Math.sin(anomaly * RAD) - 0.0069 * Math.sin(2 * longitude * RAD);
  const declination = Math.asin(Math.sin(longitude * RAD) * Math.sin(23.4397 * RAD));
  const cosHour = (Math.sin(-0.833 * RAD) - Math.sin(lat * RAD) * Math.sin(declination)) / (Math.cos(lat * RAD) * Math.cos(declination));
  if (Math.abs(cosHour) > 1) return null;
  const sunset = new Date((transit + Math.acos(cosHour) / RAD / 360 - 2440587.5) * 86400000);
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(sunset).map(part => [part.type, part.value]));
  return Number(parts.hour) * 60 + Number(parts.minute);
}
const place = item => normalizeSelectedPlace(item?.selectedPlace) || normalizeSelectedPlace(item?.verifiedPlace)
  || normalizeSelectedPlace(item?.resolvedPlace);

// An undefined duration is a leg the checks deadline left unmeasured (the earlier stop of a chained visit whose
// first visit was rolled back): the fill already passed its own measured legs, so it is no evidence against it.
const legFits = (route, from, to) => !!route && (route.durationMinutes === undefined ||
  Number.isFinite(route.durationMinutes) && route.durationMinutes >= 0 && from + Math.ceil(route.durationMinutes) <= to);

// Indexes of gapFill visits that no longer fit their measured legs, slack and opening hours.
export function failedGapFills(items, routes, { date, endTime, hoursByIndex = [] } = {}) {
  return items.flatMap((item, index) => {
    if (!item.gapFill) return [];
    const inbound = routes.find(r => r.fromIndex === index-1 && (r.toIndex ?? index) === index);
    const outbound = routes.find(r => r.fromIndex === index && (r.toIndex ?? index+1) === index+1);
    const next = items[index+1], previous = items[index-1];
    const end = next?.type === 'arrival' ? minutes(endTime) : minutes(next?.time);
    const start = minutes(item.time), until = minutes(item.endTime), before = minutes(previous?.endTime || previous?.time);
    return end !== null && start !== null && until !== null && before !== null &&
      legFits(inbound, before, start) && legFits(outbound, until + GAP_FILL.slack, end) &&
      hoursOk(item, hoursByIndex[index], assessVisitHours(item, date, hoursByIndex[index])) ? [] : [index];
  });
}

// ponytail: one candidate per measured gap (a themed one that misses its window retries once as an attraction), plus
// one chained after it when 90+ minutes remain and the daily limit allows; at most four searches/day; leave unsuitable
// gaps as free time.
export async function fillMeasuredGaps(items, routes, { date, endTime, excludedPlaceIds = [], resolvedPlaces = [],
  findRecommendation, travelMinutes, getHours, language = 'ko', budget, cityId, theme, timeZone } = {}) {
  // Why gaps or candidates were dropped: fixed reason strings and counts only, for debugging.
  const skipped = {};
  const skip = reason => { skipped[reason] = (skipped[reason] || 0) + 1; };
  const unchanged = () => ({ items, changed: false, skipped });
  const limit = GAP_FILL.maxVisitsPerDay - items.filter(item => item.gapFill === true).length;
  if (limit <= 0) { skip('limit'); return unchanged(); }
  if (!findRecommendation || !travelMinutes || !getHours) { skip('no-checks'); return unchanged(); }
  const identities = items.map((item, index) => place(item) || normalizeSelectedPlace(resolvedPlaces.find(p => p.index === index)?.resolvedPlace));
  const excluded = new Set([...excludedPlaceIds, ...identities.map(p => p?.placeId).filter(Boolean)]);
  const gaps = (routes || []).flatMap(route => {
    const index = route.fromIndex, next = index + 1;
    if (!Number.isInteger(index) || index < 0 || next >= items.length || (route.toIndex ?? next) !== next ||
        !Number.isFinite(route.durationMinutes) || route.durationMinutes < 0) { skip('leg'); return []; }
    const start = minutes(items[index].endTime || items[index].time);
    const end = minutes(items[next].type === 'arrival' ? endTime : items[next].time);
    if (start === null || end === null) { skip('no-time'); return []; }
    // Pre-filter only: inbound, stay, outbound and 30-minute slack are measured per candidate below, so a near place
    // can fit a gap whose free time over the direct leg is under 90 minutes. No visit fits under 60 + 30 raw minutes.
    if (end - start < GAP_FILL.visit + GAP_FILL.slack || end - start - Math.ceil(route.durationMinutes) < GAP_FILL.visit) { skip('short'); return []; }
    if (!identities[index] || !identities[next]) { skip('no-identity'); return []; }
    return [{ index, start, end, free: end - start - Math.ceil(route.durationMinutes) }];
  }).sort((a, b) => b.free - a.free || a.index - b.index);
  for (let i = GAP_FILL.maxSearchesPerDay; i < gaps.length; i++) skip('cap');
  gaps.length = Math.min(gaps.length, GAP_FILL.maxSearchesPerDay);
  // Same center rule as geocodeSchedule (airports skipped), so the verified ID is reused there.
  const centers = recommendationCenters(identities.flatMap((place, index) =>
    place && isFixedPlace(items[index]) ? [{ index, place }] : []), cityId);
  const themed = Object.hasOwn(GAP_INTENTS, theme ?? '') ? GAP_INTENTS[theme] : DEFAULT_GAP_INTENT;
  // The meal rules allow at most two cafe/snack stops per day.
  let cafes = items.filter(item => item.placeIntent?.category === 'cafe').length;
  const additions = [];
  // Same landmark check as geocodeSchedule: Google can list a visited sight again under another ID.
  const stops = identities.flatMap((place, index) => place && !['departure', 'arrival'].includes(items[index].type)
    ? [{ lat: place.lat, lng: place.lng, names: [items[index].title, place.displayName] }] : []);
  // gaps.entries() rereads the length, so a chained remainder spliced in below is visited in its free-time order.
  for (const [tried, gap] of gaps.entries()) {
    if (additions.length >= limit) { for (let i = tried; i < gaps.length; i++) skip('not-tried'); break; }
    // A chained visit is a general attraction, so a gap never gets two cafes or two parks in a row.
    const daytime = gap.from || gap.retry || (themed.category === 'cafe' && cafes >= MAX_CAFES_PER_DAY) ? DEFAULT_GAP_INTENT : themed;
    const center = [...centers].sort((a, b) => Math.abs(a.index - gap.index - 0.5) - Math.abs(b.index - gap.index - 0.5))[0]?.place;
    if (!center) { skip('no-center'); continue; }
    const sunset = sunsetMinutes(date, center, timeZone);
    const afterSunset = sunset !== null && DAYLIGHT.has(daytime.category) && (gap.afterSunset || gap.start + GAP_FILL.visit > sunset);
    // After dark a gap gets one cafe within the daily cafe limit; a chained visit after it stays free time.
    const intent = !afterSunset ? daytime : !gap.from && cafes < MAX_CAFES_PER_DAY ? NIGHT_GAP_INTENT : null;
    if (!intent) { skip('dark'); continue; }
    // A themed venue that misses the measured window is retried once as a general attraction, within the four-search
    // cap (Seoul day 2: one closed cafe left 13:46-20:00 empty with three searches unused). The rejected ID stays out of
    // this gap (the retry and its chained visit) but may still fit another gap. The evening cafe is itself the fallback.
    const miss = (reason, id) => {
      skip(reason);
      if (intent !== DEFAULT_GAP_INTENT && intent !== NIGHT_GAP_INTENT && gaps.length < GAP_FILL.maxSearchesPerDay) gaps.splice(tried + 1, 0, { ...gap, retry: true, rejected: [id] });
    };
    const avoid = gap.rejected ? new Set([...excluded, ...gap.rejected]) : excluded;
    const provisional = { type: 'attraction', time: time(gap.start), endTime: time(gap.start + GAP_FILL.visit),
      placeIntent: { purpose: language === 'ko' ? intent.ko : intent.en,
        category: intent.category, nearLocation: center.displayName } };
    const candidate = await findRecommendation(provisional, center, avoid, date, budget, stops);
    if (!candidate) { skip('no-candidate'); continue; }
    const identity = candidate.placeStatus === 'verified' && place(candidate);
    if (!identity) { skip('unverified'); continue; }
    if (avoid.has(identity.placeId)) { skip('excluded'); continue; }
    const inbound = await travelMinutes(gap.from || identities[gap.index], identity, date, time(gap.start));
    if (!Number.isFinite(inbound) || inbound < 0) { skip('inbound'); continue; }
    const hours = await getHours(identity.placeId);
    // After an earlier fill, keep the same 30 minutes failedGapFills requires before the next visit.
    const earliest = gap.start + Math.ceil(inbound) + (gap.from ? GAP_FILL.slack : 0);
    const start = nextVisitStart(candidate, date, hours, earliest, GAP_FILL.visit, gap.end - GAP_FILL.slack, { requireKnown: !(hours && OPEN_AIR.has(intent.category)) });
    if (start === null) {
      // window: inbound travel left no 60-minute slot; hours-missing: lookup failed or deadline ran out;
      // hours-unknown: no usable hours data; hours: closed or open hours conflict with every slot.
      const reason = earliest + GAP_FILL.visit > gap.end - GAP_FILL.slack ? 'window' : !hours ? 'hours-missing'
        : assessVisitHours({ ...candidate, time: time(earliest), endTime: time(earliest + GAP_FILL.visit) }, date, hours) === 'unknown' ? 'hours-unknown' : 'hours';
      if (reason === 'window' || reason === 'hours') miss(reason, identity.placeId); else skip(reason);
      continue;
    }
    const end = start + GAP_FILL.visit;
    // Travel or opening hours pushed a park past sunset: retry this gap once as an evening cafe.
    if (sunset !== null && DAYLIGHT.has(intent.category) && end > sunset) {
      skip('dark');
      if (!gap.from && cafes < MAX_CAFES_PER_DAY && gaps.length < GAP_FILL.maxSearchesPerDay) gaps.splice(tried + 1, 0, { ...gap, afterSunset: true, rejected: [...(gap.rejected || []), identity.placeId] });
      continue;
    }
    const outbound = await travelMinutes(identity, identities[gap.index+1], date, time(end));
    if (!Number.isFinite(outbound) || outbound < 0 || end + Math.ceil(outbound) + GAP_FILL.slack > gap.end) { miss('outbound', identity.placeId); continue; }
    additions.push({ index: gap.index, item: { ...candidate, time: time(start), endTime: time(end), visitNotBefore: time(start), gapFill: true } });
    excluded.add(identity.placeId);
    stops.push({ lat: identity.lat, lng: identity.lng, names: [identity.displayName] });
    if (intent.category === 'cafe') cafes++;
    // Pre-filter only, like a fresh gap: the chained visit needs 30 + 60 + 30 raw minutes before travel, measured.
    const rest = gap.end - end - Math.ceil(outbound);
    if (gap.end - end >= GAP_FILL.slack + GAP_FILL.visit + GAP_FILL.slack && rest >= GAP_FILL.visit + GAP_FILL.slack && additions.length < limit) {
      // Re-rank the untried gaps with the remainder so short gaps cannot take the four-search cap from it.
      // Minus the 30-minute slack after the first visit, so rest compares with a fresh gap's free time.
      const untried = [...gaps.splice(tried + 1), { index: gap.index, from: identity, start: end, end: gap.end, free: rest - GAP_FILL.slack, rejected: gap.rejected }]
        .sort((a, b) => b.free - a.free || a.index - b.index);
      const room = Math.max(0, GAP_FILL.maxSearchesPerDay - gaps.length);
      gaps.push(...untried.slice(0, room));
      for (let i = room; i < untried.length; i++) skip('cap');
    }
  }
  if (!additions.length) return unchanged();
  const result = items.slice();
  // Reverse first so the stable sort splices a gap's later visit before its earlier one, keeping time order.
  for (const addition of additions.reverse().sort((a, b) => b.index - a.index)) result.splice(addition.index + 1, 0, addition.item);
  return { items: result, changed: true, skipped };
}
