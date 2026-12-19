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
import { getLocationName } from './location-name.mjs';
import { airportBufferMinutes } from '../../../../functions/airport-buffer.mjs';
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

// shortcut: anchors carry no Places type, so a booked meal is recognised by its title; store primaryType to drop this.
const MEAL_TITLE = /점심|저녁|식당|레스토랑|lunch|dinner|restaurant/i;
const LUNCH_TO = minutes(MEAL_TIMES.lunchWindow.to), EARLIEST_LUNCH = minutes(MEAL_TIMES.earliestLunch);
const DINNER_FROM = minutes(MEAL_TIMES.dinnerFrom), DINNER_LATEST = minutes(MEAL_TIMES.dinnerLatest);
const overlaps = (item, from, to) => minutes(item.time) < to && (minutes(item.endTime) ?? minutes(item.time)) > from;

// Each meal on a day { start, from, limit, floor }: whether the day covers it, whether the plan already has it, the stop it
// follows (the last one ending by afterBy) and its start window (earliest from that stop, latest start). The refit must
// keep it between its floor and latest start, ending by the limit: the day's end less the airport buffer or 15 minutes.
const MEALS = {
  lunch: {
    purpose: { ko: '점심 식당', en: 'lunch restaurant' },
    covers: ({ start, end }) => start <= minutes(MEAL_TIMES.lunchWindow.from) && end >= LUNCH_TO,
    // A meal-titled booking before dinner time (a 14:00 restaurant reservation) is the day's lunch.
    has: item => overlaps(item, EARLIEST_LUNCH, item.type === 'AnchorSchedule' ? DINNER_FROM : LUNCH_TO),
    afterBy: LUNCH_TO - MIN_STAY.meal,
    earliest: ({ from }) => Math.max(from + TRAVEL_GAP.other, minutes(MEAL_TIMES.lunch.from)),
    floor: () => EARLIEST_LUNCH,
    latest: LUNCH_TO,
    // A visit already under way before the lunch window (a long onsen from 10:15) would be pushed past an idle morning.
    underway: from => from < EARLIEST_LUNCH,
  },
  dinner: {
    purpose: { ko: '저녁 식당', en: 'dinner restaurant' },
    covers: ({ start, limit, floor }) => start <= DINNER_LATEST && limit - MIN_STAY.meal >= floor,
    has: item => minutes(item.time) >= DINNER_FROM,
    afterBy: DINNER_LATEST - TRAVEL_GAP.other,
    // 18:00 when the day allows it, else the latest start that still ends by the limit (never before the floor).
    earliest: ({ from, limit, floor }) => Math.max(from + TRAVEL_GAP.other, floor, Math.min(minutes(MEAL_TIMES.dinner.from), limit - MIN_STAY.meal)),
    floor: airport => minutes(airport ? MEAL_TIMES.airportDinnerFloor : MEAL_TIMES.dinnerFloor),
    latest: DINNER_LATEST,
    underway: () => false,
  },
};

// The model skips meals the prompt asks for (Sapporo 12-19 lunch twice, Da Nang 12-20 dinner): when a measured day
// covers a meal with none in it, search one restaurant after the last stop ending in time and refit. Later optional
// stops move back; a refit that drops a stop or moves the meal out of its window is undone. Returns routes or null.
async function addMissingMeal(meal, plan, dayIndex, constraints, checks, loadHours) {
  const day = plan.days[dayIndex], items = day.scheduleItems;
  const start = minutes(items[0]?.time), end = minutes(constraints.endTime);
  if (start === null || end === null) return null;
  // The same airport buffer enforcePlannerConstraints applied: nothing after it re-checks an unmeasured airport leg.
  const buffer = airportBufferMinutes(getLocationName(constraints.endLocation), constraints.endLocation,
    plan.request?.destination?.id, constraints.startLocation);
  const limit = end - (buffer ?? TRAVEL_GAP.other), floor = meal.floor(buffer !== null);
  // An airport start keeps its buffer free too (a start time set from a flight is when the traveler leaves the airport).
  const startBuffer = airportBufferMinutes(getLocationName(constraints.startLocation), constraints.startLocation,
    plan.request?.destination?.id, constraints.endLocation);
  if (!meal.covers({ start, end, limit, floor })) return null;
  if (items.some(item => (minimumStayMinutes(item) === MIN_STAY.meal || (item.type === 'AnchorSchedule' && MEAL_TITLE.test(item.title || '')))
    && meal.has(item))) return null;
  // A loop, not findLastIndex: iOS 15.0-15.3 WebViews lack it.
  let after = -1;
  for (let index = 0; index < items.length - 1; index++) if ((minutes(items[index].endTime) ?? minutes(items[index].time)) <= meal.afterBy) after = index;
  if (after < 0) return null;
  const next = items[after + 1], from = minutes(items[after].endTime) ?? minutes(items[after].time);
  const earliest = Math.max(meal.earliest({ from, limit, floor }), start + (startBuffer ?? 0));
  if (earliest > meal.latest || earliest + MIN_STAY.meal > limit) return null;
  // The arrival (checked through the limit above) or a booking right after cannot move back, so a booking must leave
  // room for the meal and a gap after it.
  const pinned = next.type === 'arrival' || (next.type === 'AnchorSchedule' && next.flexible !== true);
  if (pinned && next.type !== 'arrival' && minutes(next.time) - earliest < MIN_STAY.meal + TRAVEL_GAP.other) return null;
  if (!pinned && meal.underway(from)) return null;
  const centers = recommendationCenters(items.flatMap((item, index) => identity(item) && isFixedPlace(item) ? [{ index, place: identity(item) }] : []), plan.request?.destination?.id);
  const center = [...centers].sort((a, b) => Math.abs(a.index - after - 0.5) - Math.abs(b.index - after - 0.5))[0]?.place;
  if (!center) return null;
  const language = getLang();
  const [provisional] = prepareGeneratedPlaces([{ scheduleItems: [{ type: 'dining', time: clock(earliest), endTime: clock(earliest + MIN_STAY.meal),
    placeIntent: { purpose: meal.purpose[language === 'en' ? 'en' : 'ko'], category: 'restaurant', nearLocation: center.displayName } }] }],
  plan.request?.budget, language)[0].scheduleItems;
  const candidate = await checks.findRecommendation(provisional, center, new Set(excludedIds(plan)), day.date, plan.request?.budget, []);
  const found = candidate?.placeStatus === 'verified' && identity(candidate);
  if (!found) return null;
  // Known hours only, like a gap visit: a dinner-only venue must not take the afternoon's later stops with it.
  const mealStart = nextVisitStart(candidate, day.date, await checks.getHours(found.placeId), earliest, MIN_STAY.meal,
    Math.min(meal.latest + MIN_STAY.meal, limit), { requireKnown: true });
  if (mealStart === null) return null;
  day.scheduleItems = [...items.slice(0, after + 1), { ...candidate, time: clock(mealStart), endTime: clock(mealStart + MIN_STAY.meal) }, ...items.slice(after + 1)];
  const routes = await fitDay(day, constraints, checks, loadHours);
  // The refit knows measured legs and split hours (Japan: 11-14, 17-22) and may move a lunch to 17:00 or drop a stop.
  const placed = day.scheduleItems.find(item => identity(item)?.placeId === found.placeId);
  // The refit may also cut a later visit short to make room (a 15:10-19:40 park squeezed to 20 minutes after dinner).
  const length = item => (minutes(item.endTime) ?? minutes(item.time)) - minutes(item.time);
  const kept = day.scheduleItems.filter(item => item !== placed);
  if (day.scheduleItems.length === items.length + 1 && placed && minutes(placed.time) >= floor && minutes(placed.time) <= meal.latest
    && minutes(placed.endTime) <= limit && kept.every((item, index) => length(item) >= length(items[index]))) return routes;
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
  // Meals and gap filling add places and reserve every other day's IDs, so they stay sequential across days.
  for (const [dayIndex, day] of result.days.entries()) {
    if (!fitted[dayIndex]) { gapLog(dayIndex, { skippedDay: 'no-constraints' }); continue; }
    try {
      // Fresh checks: the fit's deadline started with every day at once and would expire for later days.
      // Meals and gap filling share this day's deadline. Meals run first: the single-day family rule skips only gap filling.
      const checks = createChecks(Math.max(4, day.scheduleItems.length), result.request);
      const { constraints } = fitted[dayIndex];
      const lunchRoutes = await addMissingMeal(MEALS.lunch, result, dayIndex, constraints, checks, loadHours);
      const routes = await addMissingMeal(MEALS.dinner, result, dayIndex, constraints, checks, loadHours) || lunchRoutes || fitted[dayIndex].routes;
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
