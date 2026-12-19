import { travelRegion } from '../../../../functions/travel-region.mjs';
import { GeocodingService } from '../../map/services/geocoding-service.js';
import { getMapsLoader } from '../../map/services/google-maps-loader.js';
import { isFixedPlace, prepareGeneratedPlaces, recommendationCenters, recommendationFields } from '../../map/services/recommendation-place.mjs';
import { fitMeasuredSchedule } from '../../itinerary/services/itinerary-end-fit.mjs';
import { fillMeasuredGaps, failedGapFills } from '../../itinerary/services/itinerary-gap-fill.mjs';
import { loadScheduleHours, nextVisitStart } from '../../itinerary/services/itinerary-hours.mjs';
import { minimumStayMinutes, minutesOf as minutes } from '../../itinerary/services/itinerary-schedule-adjust.mjs';
import { MIN_STAY, TRAVEL_GAP } from '../../../../functions/route-rules/absolute.mjs';
import { MEAL_TIMES } from '../../../../functions/route-rules/regions/default.mjs';
import { normalizeSelectedPlace } from './selected-place.mjs';
import { createFlexibleVisitChecks } from './flexible-visit-checks.js';
import { getDayConstraints } from '../../itinerary/services/itinerary-view-model.mjs';
import { getLang } from '../../../utils/i18n.js';

const identity = item => normalizeSelectedPlace(item?.selectedPlace) || normalizeSelectedPlace(item?.verifiedPlace)
  || normalizeSelectedPlace(item?.resolvedPlace);

const measureLegs = (checks, date, items) => Promise.all(items.slice(1).map(async (_, index) => {
  const from = identity(items[index]), to = identity(items[index+1]);
  return { fromIndex: index, toIndex: index+1, durationMinutes: from && to
    ? await checks.travelMinutes(from, to, date, items[index].endTime || items[index].time) : null };
}));

const excludedIds = plan => plan.days.flatMap(day => day.scheduleItems.map(item => identity(item)?.placeId).filter(Boolean));
const clock = value => `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`;

// Reuse the timeline's bounded measured fitter, rather than adding a second scheduling policy.
async function fitDay(day, constraints, checks, loadHours) {
  let routes;
  for (let pass = 0; pass < 4; pass++) {
    routes = await measureLegs(checks, day.date, day.scheduleItems);
    const hoursByIndex = await loadHours(day.scheduleItems);
    const fit = fitMeasuredSchedule(day.scheduleItems, routes, constraints.endTime, constraints.startTime,
      { compact: true, date: day.date, hoursByIndex });
    day.scheduleItems = fit.items;
    if (!fit.adjusted) break;
    routes = null;
  }
  return routes || await measureLegs(checks, day.date, day.scheduleItems);
}

const LUNCH_FROM = minutes(MEAL_TIMES.lunchWindow.from), LUNCH_TO = minutes(MEAL_TIMES.lunchWindow.to);
// shortcut: anchors carry no Places type, so a booked lunch is recognised by its title; store primaryType to drop this.
const MEAL_TITLE = /점심|식당|레스토랑|lunch|restaurant/i;

// The model skips the lunch the prompt asks for (Sapporo 12-19, twice): when a measured day covers the lunch window
// with no meal in it, search one restaurant after the last stop ending by 13:00 and refit. Later optional stops move
// back; a refit that drops a stop or pushes the lunch past the window is undone. Returns the refitted routes, or null.
async function addMissingLunch(plan, dayIndex, constraints, checks, loadHours) {
  const day = plan.days[dayIndex], items = day.scheduleItems;
  const start = minutes(items[0]?.time), end = minutes(constraints.endTime);
  if (start === null || end === null || start > LUNCH_FROM || end < LUNCH_TO) return null;
  if (items.some(item => (minimumStayMinutes(item) === MIN_STAY.meal && minutes(item.time) < LUNCH_TO && (minutes(item.endTime) ?? 0) > minutes(MEAL_TIMES.earliestLunch))
    || (item.type === 'AnchorSchedule' && MEAL_TITLE.test(item.title || '')))) return null;
  // A loop, not findLastIndex: iOS 15.0-15.3 WebViews lack it.
  let after = -1;
  for (let index = 0; index < items.length - 1; index++) if ((minutes(items[index].endTime) ?? minutes(items[index].time)) <= LUNCH_TO - MIN_STAY.meal) after = index;
  if (after < 0) return null;
  const next = items[after + 1], from = minutes(items[after].endTime) ?? minutes(items[after].time);
  const earliest = Math.max(from + TRAVEL_GAP.other, minutes(MEAL_TIMES.lunch.from));
  // A booking or the arrival right after cannot move back, so it must leave room for the meal and a gap after it.
  const pinned = next.type === 'arrival' || (next.type === 'AnchorSchedule' && next.flexible !== true);
  if (pinned && minutes(next.type === 'arrival' ? constraints.endTime : next.time) - earliest < MIN_STAY.meal + TRAVEL_GAP.other) return null;
  // A visit already under way before the lunch window (a long onsen from 10:15) would be pushed past an idle morning.
  if (!pinned && from < minutes(MEAL_TIMES.earliestLunch)) return null;
  const centers = recommendationCenters(items.flatMap((item, index) => identity(item) && isFixedPlace(item) ? [{ index, place: identity(item) }] : []), plan.request?.destination?.id);
  const center = [...centers].sort((a, b) => Math.abs(a.index - after - 0.5) - Math.abs(b.index - after - 0.5))[0]?.place;
  if (!center) return null;
  const language = getLang();
  const [provisional] = prepareGeneratedPlaces([{ scheduleItems: [{ type: 'dining', time: clock(earliest), endTime: clock(earliest + MIN_STAY.meal),
    placeIntent: { purpose: language === 'en' ? 'lunch restaurant' : '점심 식당', category: 'restaurant', nearLocation: center.displayName } }] }],
  plan.request?.budget, language)[0].scheduleItems;
  const candidate = await checks.findRecommendation(provisional, center, new Set(excludedIds(plan)), day.date, plan.request?.budget, []);
  const found = candidate?.placeStatus === 'verified' && identity(candidate);
  if (!found) return null;
  // Known hours only, like a gap visit: a dinner-only venue must not take the afternoon's later stops with it.
  const lunchStart = nextVisitStart(candidate, day.date, await checks.getHours(found.placeId), earliest, MIN_STAY.meal, LUNCH_TO + MIN_STAY.meal, { requireKnown: true });
  if (lunchStart === null) return null;
  const lunch = { ...candidate, time: clock(lunchStart), endTime: clock(lunchStart + MIN_STAY.meal) };
  day.scheduleItems = [...items.slice(0, after + 1), lunch, ...items.slice(after + 1)];
  const routes = await fitDay(day, constraints, checks, loadHours);
  // The refit knows measured legs and split hours (Japan: 11-14, 17-22) and may move the lunch to 17:00 or drop a stop.
  const placed = day.scheduleItems.find(item => identity(item)?.placeId === found.placeId);
  if (day.scheduleItems.length === items.length + 1 && placed && minutes(placed.time) <= LUNCH_TO) return routes;
  day.scheduleItems = items;
  return null;
}

// Gap-fill diagnostics stay in the developer console: day index, fixed reasons and counts only.
const gapLog = (dayIndex, detail) => console.info('[GapFill]', dayIndex, detail);

// A provider outage must not discard a successfully generated itinerary or claim estimated routes are verified.
const unavailable = (stage, day, error) => console.warn(`Generated itinerary ${stage} verification unavailable`, day.date, error);

// Verify every generated day, including tabs the user never opens. Saved/shared plans never call this.
// Each day and stage fails on its own, so one provider error cannot leave the other days unverified.
export async function verifyGeneratedItinerary(plan, {
  geocoding = new GeocodingService(getMapsLoader(), { getLanguage: getLang, countryCode: travelRegion(plan.request).countryCode }),
  createChecks = createFlexibleVisitChecks,
  loadHours = loadScheduleHours,
  onStage = () => {}
} = {}) {
  const result = structuredClone(plan);
  const { pace } = result.request || {};
  // Resolve all day identities in order before filling gaps so later-day visits cannot become an earlier day's extra.
  onStage('places');
  for (const day of result.days) {
    try {
      const items = day.scheduleItems.map((item, index) => ({ ...item, displayIndex: index + 1 }));
      const resolved = await geocoding.geocodeSchedule(items, day.date, excludedIds(result), result.request?.budget, travelRegion(result.request).countryCode, result.request?.destination?.id);
      day.scheduleItems = items.map((item, index) => {
        const found = resolved.find(place => place.displayIndex === index + 1);
        const clean = { ...item };
        delete clean.displayIndex;
        if (item.placeIntent && !['departure', 'arrival', 'AnchorSchedule'].includes(item.type)) {
          return { ...clean, ...recommendationFields(item, found?.verifiedPlace), unresolvedReason: found ? null : item.unresolvedReason || null };
        }
        return { ...clean, ...(found?.resolvedPlace ? { resolvedPlace: normalizeSelectedPlace(found.resolvedPlace) } : {}) };
      });
    } catch (error) { unavailable('places', day, error); }
  }
  onStage('routes');
  // Fitting touches only its own day, so days run together (at most days x legs requests in flight).
  const fitted = await Promise.all(result.days.map(async (day, dayIndex) => {
    try {
      const constraints = getDayConstraints(result, dayIndex);
      if (!constraints?.endTime) return null;
      const checks = createChecks(Math.max(4, day.scheduleItems.length), result.request);
      return { constraints, routes: await fitDay(day, constraints, checks, loadHours) };
    } catch (error) { unavailable('routes', day, error); return null; }
  }));
  if (pace === 'relaxed') gapLog(null, { skippedTrip: 'relaxed' });
  // Lunch and gap filling add places and reserve every other day's IDs, so they stay sequential across days.
  for (const [dayIndex, day] of result.days.entries()) {
    if (!fitted[dayIndex]) { gapLog(dayIndex, { skippedDay: 'no-constraints' }); continue; }
    try {
      // Fresh checks: the fit's deadline started with every day at once and would expire for later days.
      // Lunch and gap filling share this day's deadline.
      const checks = createChecks(Math.max(4, day.scheduleItems.length), result.request);
      const routes = await addMissingLunch(result, dayIndex, fitted[dayIndex].constraints, checks, loadHours) || fitted[dayIndex].routes;
      if (pace !== 'relaxed') day.scheduleItems = await fillGeneratedDayGaps(result, dayIndex, routes, { createChecks, loadHours, checks }) || day.scheduleItems;
    } catch (error) { unavailable('gap', day, error); }
  }
  return result;
}

// Fills one fitted day's measured gaps and drops additions its confirming re-measure rejects; null when nothing is added.
// The result screen reuses this after its own re-fit, so pace, companion and single-day rules live here.
export async function fillGeneratedDayGaps(plan, dayIndex, routes, {
  createChecks = createFlexibleVisitChecks,
  loadHours = loadScheduleHours,
  checks: given = null
} = {}) {
  const { pace, companion, theme } = plan.request || {};
  if (pace === 'relaxed') return null;
  const day = plan.days[dayIndex], constraints = getDayConstraints(plan, dayIndex);
  if (!constraints?.endTime) { gapLog(dayIndex, { skippedDay: 'no-constraints' }); return null; }
  // Single days with kids/parents keep their slack. An airport end needs no extra rule:
  // the fill already requires the measured airport leg plus 30 minutes before the end time.
  if (plan.days.length < 2 && (companion === 'family_kids' || companion === 'parents')) { gapLog(dayIndex, { skippedDay: 'single-day' }); return null; }
  // Fresh checks: the fit's deadline started with every day at once and would expire for later days.
  const checks = given || createChecks(Math.max(4, day.scheduleItems.length), plan.request);
  const filled = await fillMeasuredGaps(day.scheduleItems, routes, { ...checks, date: day.date, theme, timeZone: travelRegion(plan.request).timeZone,
    endTime: constraints.endTime, excludedPlaceIds: excludedIds(plan), language: getLang(), budget: plan.request?.budget, cityId: plan.request?.destination?.id });
  if (!filled.changed) { gapLog(dayIndex, { skipped: filled.skipped, added: 0 }); return null; }
  let items = filled.items, failed;
  // Drop only failing additions, then re-measure: removing a visit changes its neighbours' legs.
  do {
    const confirmed = await measureLegs(checks, day.date, items);
    failed = new Set(failedGapFills(items, confirmed, { date: day.date, endTime: constraints.endTime,
      hoursByIndex: await loadHours(items) }).filter(index => !day.scheduleItems.includes(items[index])));
    items = items.filter((_, index) => !failed.has(index));
  } while (failed.size);
  const added = items.length - day.scheduleItems.length;
  gapLog(dayIndex, { skipped: filled.skipped, added, rolledBack: filled.items.length - items.length });
  return added ? items : null;
}
