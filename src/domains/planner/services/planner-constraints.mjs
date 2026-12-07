import { travelRegion } from '../../../../functions/travel-region.mjs';
import { normalizeSelectedPlace } from './selected-place.mjs';
import { getLocationName } from './location-name.mjs';
import { formatMinutes, minimumStayMinutes, minutesOf } from '../../itinerary/services/itinerary-schedule-adjust.mjs';
import { airportBufferMinutes } from '../../../../functions/airport-buffer.mjs';
import { AIRPORT_MEAL_MAX_SHIFT } from '../../../../functions/route-rules/absolute.mjs';
import { ACTIVITY_TIMES, MEAL_TIMES } from '../../../../functions/route-rules/regions/default.mjs';
import { destinationById, destinations } from './travel-destinations.mjs';
import { tFor } from '../../../utils/i18n.js';

const NIGHT_FROM = minutesOf(ACTIVITY_TIMES.nightFrom);
const LUNCH_LATEST = minutesOf(MEAL_TIMES.lunchWindow.to);
const DINNER_FROM = minutesOf(MEAL_TIMES.dinnerFrom);
const AIRPORT_DINNER_FLOOR = minutesOf(MEAL_TIMES.airportDinnerFloor);

function selectedFields(location) {
  const selectedPlace = normalizeSelectedPlace(location);
  // Explicitly clear stale AI/previous-selection coordinates on reconciliation.
  return selectedPlace ? {
    selectedPlace, latLng: {lat:selectedPlace.lat,lng:selectedPlace.lng},
    resolvedName:selectedPlace.displayName, resolvedAddress:selectedPlace.formattedAddress
  } : { selectedPlace: null, latLng: null, resolvedName: '', resolvedAddress: '' };
}

function asNonEmptyString(value) {
  return typeof value === 'string' ? value.trim() : '';
}

export { getLocationName };

export function formatLocationForPrompt(location) {
  if (typeof location === 'string') return location.trim();
  if (!location || typeof location !== 'object') return '';

  const name = asNonEmptyString(location.displayName);
  const address = asNonEmptyString(location.formattedAddress)
    || asNonEmptyString(location.address);

  if (name && address && name !== address) return `${name} (${address})`;
  return name || address;
}

/**
 * The form emits flat fields, while older optimizer code expects dailyData.
 * Keep both shapes so saved itineraries/edit mode remain backwards-compatible.
 */
export function normalizePlannerRequest(plannerRequest = {}) {
  const dates = Array.isArray(plannerRequest.date)
    ? plannerRequest.date
    : [plannerRequest.date].filter(Boolean);
  const existingDailyData = Array.isArray(plannerRequest.dailyData)
    ? plannerRequest.dailyData
    : [];
  const dailyTimes = Array.isArray(plannerRequest.dailyTimes)
    ? plannerRequest.dailyTimes
    : [];
  const anchors = Array.isArray(plannerRequest.anchorSchedules)
    ? plannerRequest.anchorSchedules
    : [];
  const overnightLocations = Array.isArray(plannerRequest.overnightLocations)
    ? plannerRequest.overnightLocations : null;
  const dayCount = Math.max(dates.length, existingDailyData.length, 1);

  const dailyData = Array.from({ length: dayCount }, (_, index) => {
    const dayNumber = index + 1;
    const override = dates.length > 1 && Array.isArray(plannerRequest.dailyLocations)
      ? plannerRequest.dailyLocations.find(day => Number(day.day) === dayNumber) : null;
    const existingDay = existingDailyData.find(day => Number(day.day) === dayNumber)
      || existingDailyData[index]
      || {};
    const dayTimes = dailyTimes.find(day => Number(day.day) === dayNumber)
      || (dailyTimes[index]?.day === undefined ? dailyTimes[index] : null)
      || {};
    const flatAnchors = anchors.filter(anchor => Number(anchor.day || 1) === dayNumber);
    const existingAnchors = Array.isArray(existingDay.anchors) ? existingDay.anchors : [];

    return {
      ...existingDay,
      day: dayNumber,
      timeZone: travelRegion(plannerRequest).timeZone,
      date: existingDay.date || dates[index] || dates[0] || '',
      // A cleared custom time is invalid input, not permission to restore a
      // different global time. Validation must see the value the user sees.
      startTime: dayTimes.startTime ?? existingDay.startTime ?? plannerRequest.startTime ?? '',
      endTime: dayTimes.endTime ?? existingDay.endTime ?? plannerRequest.endTime ?? '',
      startLocation: getLocationName(override?.startLocation) ? override.startLocation : overnightLocations
        ? (index > 0 ? overnightLocations[index - 1] || plannerRequest.destination?.name || '' : plannerRequest.startLocation ?? existingDay.startLocation ?? '')
        : existingDay.startLocation || plannerRequest.startLocation || '',
      endLocation: getLocationName(override?.endLocation) ? override.endLocation : overnightLocations
        ? (index < dayCount - 1 ? overnightLocations[index] || plannerRequest.destination?.name || '' : plannerRequest.endLocation ?? existingDay.endLocation ?? '')
        : existingDay.endLocation || plannerRequest.endLocation || '',
      anchors: existingAnchors.length > 0 ? existingAnchors : flatAnchors
    };
  });

  return { ...plannerRequest, dailyData };
}

function normalizeForComparison(value) {
  return getLocationName(value)
    .toLocaleLowerCase()
    .replace(/[\s()[\]{},.\-_/\\]/g, '');
}

export function isSameLocation(actual, expected) {
  const actualPlace = normalizeSelectedPlace(actual);
  const expectedPlace = normalizeSelectedPlace(expected);
  if (actualPlace && expectedPlace) return actualPlace.placeId === expectedPlace.placeId;
  const actualText = normalizeForComparison(actual);
  const expectedText = normalizeForComparison(expected);
  if (!actualText || !expectedText) return false;
  return actualText === expectedText
    || actualText.includes(expectedText)
    || expectedText.includes(actualText);
}

/**
 * Must-visits that one result will show as a single visit: the same venue on the same day, unless both
 * have their own different times (two appointments). The review tells the user before generating.
 */
export function mergedSameDayVisits(anchors = []) {
  return anchors.some((anchor, index) => anchors.slice(index + 1).some(other => Number(other.day) === Number(anchor.day)
    && isSameLocation(other.location, anchor.location) && !(anchor.time && other.time && anchor.time !== other.time)));
}

function mapsSearchUrl(location) {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(location)}`;
}

// A night without a stay ends at destination.name, an English machine string kept for validation, Places and routing.
// The traveler sees an honest, localized "stay not set" label instead.
export function stayUnsetLabel(location, destination, isKo) {
  if (typeof location !== 'string' || !destination?.name || location !== destination.name) return '';
  const lang = isKo ? 'ko' : 'en';
  const city = destinationById(destination.id);
  return tFor('stayUnsetCityCenter', lang).replace('{0}', city ? tFor(city.key, lang) : location);
}

const BOUNDARY_KEYS = { departure: ['boundaryDepartTitle', 'boundaryDepartDuration'], arrival: ['boundaryArriveTitle', 'boundaryArriveDuration'] };
const LANGS = ['ko', 'en'];

function relabelStayUnset(label, lang) {
  for (const from of LANGS) {
    const [before, after] = tFor('stayUnsetCityCenter', from).split('{0}');
    if (!label.startsWith(before) || !label.endsWith(after) || label.length < before.length + after.length) continue;
    const name = label.slice(before.length, label.length - after.length);
    const city = destinations.find(candidate => tFor(candidate.key, from) === name);
    return tFor('stayUnsetCityCenter', lang).replace('{0}', city ? tFor(city.key, lang) : name);
  }
  return label;
}

// Saved plans keep app-made boundary labels in the language they were made in; redraw them in `lang` for display only.
export function localizeBoundaryItem(item, lang) {
  const keys = BOUNDARY_KEYS[item?.type];
  if (!keys) return item;
  const [titleKey, durationKey] = keys;
  const label = item.stayUnsetLabel ? relabelStayUnset(item.stayUnsetLabel, lang) : '';
  const out = { ...item, ...(label ? { stayUnsetLabel: label } : {}) };
  for (const from of LANGS) {
    const [prefix] = tFor(titleKey, from).split('{0}');
    if (typeof item.title === 'string' && item.title.startsWith(prefix)) out.title = tFor(titleKey, lang).replace('{0}', label || item.title.slice(prefix.length));
    if (item.duration === tFor(durationKey, from)) out.duration = tFor(durationKey, lang);
  }
  return out;
}

// For the timeline cards: an AI item promoted to a boundary keeps its own title ('호텔'), so the card alone does not say the
// day starts or ends there. Add the boundary prefix unless the title already says so ('출발 · …', '인천공항 도착', 'Arrive at …').
const SAYS_BOUNDARY = /출발|도착|depart|arriv/i;
export function labelBoundaryItem(item, lang) {
  const out = localizeBoundaryItem(item, lang);
  const titleKey = BOUNDARY_KEYS[item?.type]?.[0];
  if (!titleKey || typeof out.title !== 'string' || SAYS_BOUNDARY.test(out.title)) return out;
  return { ...out, title: tFor(titleKey, lang).replace('{0}', out.title) };
}

// Loose text matching against a whole city ("Seoul, South Korea") or a user's own pick would swallow a real visit.
const mayBecomeBoundary = (item, required) => item.type === required.type || (!item.addedByUser && !required.stayUnsetLabel);

function makeBoundaryItem(kind, source, time, isKo, destination) {
  const location = getLocationName(source);
  const label = stayUnsetLabel(location, destination, isKo);
  const shown = label || location;
  const isStart = kind === 'departure';
  return {
    time,
    endTime: '',
    type: kind,
    title: tFor(isStart ? 'boundaryDepartTitle' : 'boundaryArriveTitle', isKo ? 'ko' : 'en').replace('{0}', shown),
    description: isStart
      ? (isKo ? '지정한 출발지에서 일정을 시작합니다.' : 'Start the itinerary at the selected departure point.')
      : (isKo ? '지정한 도착지에서 일정을 마칩니다.' : 'Finish the itinerary at the selected destination.'),
    location,
    ...selectedFields(source),
    duration: tFor(isStart ? 'boundaryDepartDuration' : 'boundaryArriveDuration', isKo ? 'ko' : 'en'),
    officialWebsiteUrl: '',
    googleMapsUrl: label ? '' : mapsSearchUrl(location),
    transitInfo: '',
    ...(label ? { stayUnsetLabel: label } : {})
  };
}

function makeAnchorItem(anchor, isKo) {
  const location = getLocationName(anchor.location);
  return {
    time: anchor.time || '',
    endTime: anchor.endTime || '',
    type: 'AnchorSchedule',
    flexible: anchor.flexible === true,
    title: anchor.name || (isKo ? '필수 일정' : 'Anchor schedule'),
    description: anchor.flexible
      ? (isKo ? '선택한 필수 방문지입니다. 시간은 임시 배치되었습니다.' : 'A required visit with a provisional time.')
      : (isKo ? '사용자가 지정한 필수 일정입니다.' : 'A required schedule selected by the user.'),
    location,
    ...selectedFields(anchor.location),
    duration: anchor.flexible ? (isKo ? '필수 방문지' : 'Required visit') : (isKo ? '고정 일정' : 'Fixed schedule'),
    officialWebsiteUrl: '',
    googleMapsUrl: mapsSearchUrl(location),
    transitInfo: ''
  };
}

// Unparseable times sort last.
const minutes = time => minutesOf(time) ?? Number.MAX_SAFE_INTEGER;

/**
 * 자정을 넘기는 일정(예: 밤 11시 저녁 다음 새벽 1시 공항 이동)의 마지막
 * 항목을 Gemini는 그냥 "01:33"처럼 그날 이른 시각과 구분 안 되는 값으로
 * 준다. 그대로 시각 숫자만 비교하면 "01:33"이 "21:56"보다 이르다고
 * 착각해 정렬도, 종료 시각 초과 판정도 다 틀어진다.
 *
 * AI가 만든(정렬 전) 원래 순서를 기준으로, 직전 항목보다 1시간 넘게
 * 이른 것처럼 보이는 시각은 자정을 넘긴 것으로 간주해 24시간(1440분)을
 * 더한 값으로 취급한다. 실제 time 문자열은 바꾸지 않고, 정렬/비교에만
 * 쓰는 값이다.
 */
function toChronologicalMinutes(items) {
  let dayOffset = 0;
  let prevRaw = null;
  return items.map(item => {
    const raw = minutes(item.time);
    if (raw === Number.MAX_SAFE_INTEGER) return raw;
    if (prevRaw !== null && raw < prevRaw - 60) {
      dayOffset += 1;
    }
    prevRaw = raw;
    return raw + (dayOffset * 1440);
  });
}

function titlesLooselyMatch(a, b) {
  const left = normalizeForComparison(a);
  const right = normalizeForComparison(b);
  if (!left || !right) return false;
  return left === right || left.includes(right) || right.includes(left);
}

function isSameTime(a, b) {
  const left = minutes(a);
  const right = minutes(b);
  return left !== Number.MAX_SAFE_INTEGER && left === right;
}

/**
 * Gemini rarely echoes the anchor name verbatim (only time/location are
 * pinned in the prompt), so an exact title check keeps injecting duplicates.
 * Treat an item as the anchor's event on corroborating signals instead.
 */
function matchesAnchor(item, anchor) {
  // A recommendation near an anchor is not the anchor itself.
  if (item.type !== 'AnchorSchedule' && item.placeIntent?.purpose) return false;
  const sameTitle = titlesLooselyMatch(item.title, anchor.name);
  const sameTime = isSameTime(item.time, anchor.time);
  const samePlace = isSameLocation(item.selectedPlace || item.location, anchor.location);

  if (item.type === 'AnchorSchedule') return sameTitle || sameTime || samePlace;
  return (sameTime && samePlace) || (sameTime && sameTitle) || (sameTitle && samePlace);
}

function anchorAffinity(item, anchor) {
  let score = 0;
  if (item.type === 'AnchorSchedule') score += 4;
  if (isSameTime(item.time, anchor.time)) score += 2;
  if (titlesLooselyMatch(item.title, anchor.name)) score += 1;
  return score;
}

/**
 * LLM instructions are probabilistic. This deterministic boundary makes the
 * selected departure, destination and anchors authoritative in the result.
 */
export function enforcePlannerConstraints(days, plannerRequest, language = 'ko') {
  if (!Array.isArray(days)) return [];
  const normalizedRequest = normalizePlannerRequest(plannerRequest);
  const isKo = language === 'ko';

  return days.map((day, index) => {
    const dayNumber = Number(day.day) || index + 1;
    const constraints = normalizedRequest.dailyData.find(item => Number(item.day) === dayNumber)
      || normalizedRequest.dailyData[index];
    if (!constraints) return day;

    let scheduleItems = Array.isArray(day.scheduleItems) ? [...day.scheduleItems] : [];
    // Detect model overflow before inserting/moving fixed appointments. An
    // app-inserted 13:00 anchor after a 17:00 visit is not the following day.
    const endTimeMinutes = minutes(constraints.endTime);
    const originalChronology = toChronologicalMinutes(scheduleItems);
    scheduleItems = scheduleItems.filter((item, index) => item.type === 'AnchorSchedule'
      || endTimeMinutes === Number.MAX_SAFE_INTEGER || originalChronology[index] < endTimeMinutes);
    const anchors = constraints.anchors || [];

    for (const anchor of anchors) {
      const requiredAnchor = makeAnchorItem(anchor, isKo);
      const matchedIndexes = [];
      // Two timed appointments at one venue (lunch and dinner) are separate events: an item at another
      // anchor's own time belongs to that anchor, even when place or title also matches this one.
      const claimedByOther = item => !isSameTime(item.time, anchor.time)
        && anchors.some(other => other !== anchor && isSameTime(item.time, other.time) && matchesAnchor(item, other));
      scheduleItems.forEach((item, itemIndex) => {
        if (matchesAnchor(item, anchor) && !claimedByOther(item)) matchedIndexes.push(itemIndex);
      });
      // An untimed visit to a venue the user already has a timed appointment at is covered by it.
      if (!matchedIndexes.length && !anchor.time && scheduleItems.some(item => matchesAnchor(item, anchor) && claimedByOther(item))) continue;

      if (matchedIndexes.length === 0) {
        scheduleItems.push(requiredAnchor);
        continue;
      }

      const primaryIndex = matchedIndexes.reduce((best, candidate) => (
        anchorAffinity(scheduleItems[candidate], anchor) > anchorAffinity(scheduleItems[best], anchor)
          ? candidate
          : best
      ), matchedIndexes[0]);

      // Anchor fields are authoritative; keep the AI's richer copy elsewhere.
      const primary = scheduleItems[primaryIndex];
      scheduleItems[primaryIndex] = {
        ...primary,
        ...requiredAnchor,
        endTime: asNonEmptyString(requiredAnchor.endTime) || asNonEmptyString(primary.endTime),
        description: asNonEmptyString(primary.description) || requiredAnchor.description,
        duration: asNonEmptyString(primary.duration) || requiredAnchor.duration,
        transitInfo: asNonEmptyString(primary.transitInfo) || requiredAnchor.transitInfo,
        officialWebsiteUrl: asNonEmptyString(primary.officialWebsiteUrl) || requiredAnchor.officialWebsiteUrl
      };

      matchedIndexes
        .filter(itemIndex => itemIndex !== primaryIndex)
        .sort((a, b) => b - a)
        .forEach(itemIndex => scheduleItems.splice(itemIndex, 1));
    }

    // Only user-selected anchors may carry the AnchorSchedule type; demote
    // hallucinated ones so summaries count exactly what the user picked.
    scheduleItems = scheduleItems.map(item => {
      if (item.type !== 'AnchorSchedule') return item;
      const belongsToUser = anchors.some(anchor => matchesAnchor(item, anchor));
      return belongsToUser ? item : { ...item, type: 'attraction' };
    });

    scheduleItems = scheduleItems
      .filter(item => item.type === 'AnchorSchedule' || minutes(item.time) < endTimeMinutes)
      .sort((a, b) => minutes(a.time) - minutes(b.time));

    // Keep the same stay minimum used by measured-route fitting. An optional
    // 50-minute meal is not a valid 60-minute visit even before Maps runs.
    scheduleItems = scheduleItems.filter(item => {
      if (item.type === 'AnchorSchedule' || !item.placeIntent?.purpose) return true;
      const start = minutes(item.time);
      const end = minutes(item.endTime);
      return start === Number.MAX_SAFE_INTEGER || end === Number.MAX_SAFE_INTEGER
        || end - start >= minimumStayMinutes(item);
    });

    // These two run before the airport dinner move, so an item they remove cannot hold the dinner's slot.
    // A model can ignore the prompt and schedule a night-only activity in the
    // afternoon. Without a user-fixed appointment or event availability data,
    // that is not a visit we can honestly present as possible.
    scheduleItems = scheduleItems.filter(item => {
      if (item.type === 'AnchorSchedule') return true;
      const name = `${item.title || ''} ${item.placeIntent?.purpose || ''}`;
      return !/(?:특별\s*(?:관람|개방|행사)|special\s*(?:event|opening|tour|viewing))/i.test(name)
        && !(/야간|야경|밤\s*(?:관람|투어)|night|illumination/i.test(name) && minutes(item.time) < NIGHT_FROM);
    });

    // Gemini 는 종종 이동 자체를 하나의 일정처럼 만들어낸다("서울역으로 이동",
    // "인천국제공항 이동", "공항으로 이동 준비"). 실제로는 하나의 다구간 여정일
    // 뿐이고 앱이 두 일정 사이의 실제 경로를 이미 카드로 그려준다.
    //
    // 처음에는 배열 끝에서부터만 제거했는데, AI 가 "인천국제공항 이동" 다음에
    // "인천 도착" 같은 항목을 하나 더 붙이면 가짜 항목이 마지막이 아니게 되어
    // 그대로 남았다(실제 제보 화면). 목적지에 아직 도달하지 않은 이동 서술
    // 항목은 위치에 상관없이 전부 제거한다. 사용자가 지정한 앵커와 출발/도착
    // 항목은 절대 건드리지 않는다.
    const endLocationForCleanup = getLocationName(constraints.endLocation);
    if (endLocationForCleanup) {
      const looksLikeTransitNarration = (item) => (
        item.type !== 'AnchorSchedule' &&
        item.type !== 'departure' &&
        item.type !== 'arrival' &&
        /(?:으로\s*이동|이동\s*(?:준비|중)?)\s*$/.test(asNonEmptyString(item.title)) &&
        !isSameLocation(item.location, endLocationForCleanup)
      );
      scheduleItems = scheduleItems.filter(item => !looksLikeTransitNarration(item));
    }

    // A visit cannot share time with the user's fixed appointment. Flexible
    // required visits only have provisional times and are placed later.
    const timed = item => minutes(item.time) < minutes(item.endTime) && minutes(item.endTime) !== Number.MAX_SAFE_INTEGER;
    const fixedSlots = scheduleItems.filter(item => item.type === 'AnchorSchedule' && !item.flexible && timed(item));
    // gemini-2.5-flash-lite ignored the prompt's airport gap and ended dinner 30 minutes before a 21:00
    // Incheon arrival; measured transit was about 130 minutes. Same buffer as the prompt, scaled by distance.
    const airportBuffer = airportBufferMinutes(getLocationName(constraints.endLocation), constraints.endLocation,
      normalizedRequest.destination?.id, constraints.startLocation);
    const latestVisitEnd = airportBuffer === null ? Number.MAX_SAFE_INTEGER : endTimeMinutes - airportBuffer;
    // A day starting at Incheon got an 11:30 lunch after an 11:00 start; the ~88-minute leg pushed the whole day back.
    // A start time set from an arrival flight is when the traveler leaves the airport, so travel still follows it.
    const startBuffer = airportBufferMinutes(getLocationName(constraints.startLocation), constraints.startLocation,
      normalizedRequest.destination?.id, constraints.endLocation);
    const earliestVisitStart = startBuffer === null || minutesOf(constraints.startTime) === null ? 0 : minutes(constraints.startTime) + startBuffer;
    // The prompt also prefers an 18:00 dinner, which an airport end buffer can rule out: one restaurant meal past the
    // limit moves earlier to end at it, starting no earlier than 16:30 (and the start buffer), shortened to no less
    // than its minimum stay if needed, and moving its start at most 90 minutes. It stays put unless the day already has
    // a 15:00+ restaurant meal or fixed appointment inside the limit (an earlier dinner, possibly the user's) or another
    // visit inside the limit starting at or after the new start; otherwise
    // it is dropped below like any other late visit. Seoul day 2 lost a 17:00-18:00 dinner to a 17:42 Incheon limit
    // under the old 17:00 floor; the measured fit keeps a dinner at min(its own start, 17:00), so 16:42 stays.
    // Overlap with ordinary visits is left to the measured fit, which lays the day out in order without the AI padding.
    const meal = item => item.type === 'dining' && item.placeIntent?.category === 'restaurant' && timed(item);
    // Mirror at an airport start: Seoul day 1 lost its 10:00-13:00 lunch to the 12:19 Incheon start buffer. The latest
    // restaurant meal starting inside the buffer (the lunch, not a breakfast before it) moves later to start at its end,
    // keeping its original end or its minimum stay, when the buffer ends by 14:00 and no other restaurant meal that the
    // filter below keeps starts between it and 15:00 (the day already has lunch).
    const keptBelow = item => minutes(item.endTime) <= latestVisitEnd
      && !fixedSlots.some(slot => minutes(item.time) < minutes(slot.endTime) && minutes(item.endTime) > minutes(slot.time));
    const lunch = scheduleItems.filter(item => meal(item) && minutes(item.time) < earliestVisitStart).at(-1);
    const lunchEnd = lunch && Math.max(minutes(lunch.endTime), earliestVisitStart + minimumStayMinutes(lunch));
    if (lunch && earliestVisitStart <= LUNCH_LATEST && lunchEnd <= latestVisitEnd && !scheduleItems.some(other => meal(other)
      && minutes(other.time) >= earliestVisitStart && minutes(other.time) < DINNER_FROM && keptBelow(other))) {
      scheduleItems = scheduleItems.map(item => item === lunch
        ? { ...item, time: formatMinutes(earliestVisitStart), endTime: formatMinutes(lunchEnd) } : item);
    }
    const dinnerFloor = Math.max(AIRPORT_DINNER_FLOOR, earliestVisitStart);
    let movedMeal = false;
    scheduleItems = scheduleItems.map(item => {
      const start = minutes(item.time);
      const moved = Math.min(start, Math.max(dinnerFloor, latestVisitEnd - (minutes(item.endTime) - start)));
      if (movedMeal || !meal(item) || minutes(item.endTime) <= latestVisitEnd || start - moved > AIRPORT_MEAL_MAX_SHIFT
        || latestVisitEnd - moved < minimumStayMinutes(item)
        // Moving ahead of a visit that already fits would push that visit past the limit or overlap it.
        || scheduleItems.some(other => other !== item && other.placeIntent?.purpose && timed(other)
          && minutes(other.time) >= moved && minutes(other.endTime) <= latestVisitEnd)
        || scheduleItems.some(other => (meal(other) || other.type === 'AnchorSchedule')
          && minutes(other.time) >= DINNER_FROM && minutes(other.endTime) <= latestVisitEnd)) return item;
      movedMeal = true;
      return { ...item, time: formatMinutes(moved), endTime: formatMinutes(latestVisitEnd) };
    }).sort((a, b) => minutes(a.time) - minutes(b.time));
    scheduleItems = scheduleItems.filter(item => item.type === 'AnchorSchedule' || !item.placeIntent?.purpose || !timed(item)
      || (minutes(item.endTime) <= latestVisitEnd && minutes(item.time) >= earliestVisitStart
        && !fixedSlots.some(slot => minutes(item.time) < minutes(slot.endTime) && minutes(item.endTime) > minutes(slot.time))));

    const startLocation = getLocationName(constraints.startLocation);
    if (startLocation) {
      const requiredStart = makeBoundaryItem('departure', constraints.startLocation, constraints.startTime, isKo, normalizedRequest.destination);
      if (scheduleItems[0] && scheduleItems[0].type !== 'AnchorSchedule' &&
          !scheduleItems[0].placeIntent?.purpose &&
          mayBecomeBoundary(scheduleItems[0], requiredStart) &&
          isSameLocation(scheduleItems[0].selectedPlace || scheduleItems[0].location, constraints.startLocation)) {
        scheduleItems[0] = {
          ...scheduleItems[0],
          // AI 가 만든 항목을 출발 지점으로 승격한다. type 까지 맞춰야
          // 타임라인이 다른 방문지가 아니라 경계 항목으로 렌더링한다.
          type: 'departure',
          time: constraints.startTime || scheduleItems[0].time,
          endTime: '',
          duration: requiredStart.duration,
          location: startLocation,
          ...selectedFields(constraints.startLocation),
          googleMapsUrl: requiredStart.googleMapsUrl,
          ...(requiredStart.stayUnsetLabel ? { title: requiredStart.title, stayUnsetLabel: requiredStart.stayUnsetLabel } : {})
        };
      } else {
        scheduleItems.unshift(requiredStart);
      }
    }

    const endLocation = getLocationName(constraints.endLocation);
    if (endLocation) {
      const requiredEnd = makeBoundaryItem('arrival', constraints.endLocation, constraints.endTime, isKo, normalizedRequest.destination);
      const lastIndex = scheduleItems.length - 1;
      if (scheduleItems[lastIndex] && scheduleItems[lastIndex].type !== 'AnchorSchedule' &&
          !scheduleItems[lastIndex].placeIntent?.purpose &&
          mayBecomeBoundary(scheduleItems[lastIndex], requiredEnd) &&
          isSameLocation(scheduleItems[lastIndex].selectedPlace || scheduleItems[lastIndex].location, constraints.endLocation)) {
        scheduleItems[lastIndex] = {
          ...scheduleItems[lastIndex],
          // 위와 같은 이유로 도착 지점으로 승격한다("인천 도착" 처럼 AI 가
          // 목적지에 붙여 놓은 항목이 일반 카드로 남지 않게 한다).
          type: 'arrival',
          time: constraints.endTime || scheduleItems[lastIndex].time,
          endTime: '',
          duration: requiredEnd.duration,
          location: endLocation,
          ...selectedFields(constraints.endLocation),
          googleMapsUrl: requiredEnd.googleMapsUrl,
          ...(requiredEnd.stayUnsetLabel ? { title: requiredEnd.title, stayUnsetLabel: requiredEnd.stayUnsetLabel } : {})
        };
      } else {
        scheduleItems.push(requiredEnd);
      }
    }

    // 이동수단·소요시간·교통비의 단일 기준은 지도 경로 결과다. 모델 응답이
    // 프롬프트를 어기거나 구버전 응답을 돌려줘도 일정 상태에 AI 이동 설명을
    // 남기지 않는다. 출발/도착은 방문지가 아니므로 장소 비용도 비운다.
    scheduleItems = scheduleItems.map(item => {
      const boundary = item.type === 'departure' || item.type === 'arrival';
      const practicalInfo = boundary && item.practicalInfo && typeof item.practicalInfo === 'object'
        ? { ...item.practicalInfo, estimatedCost: '' }
        : item.practicalInfo;
      return { ...item, transitInfo: '', ...(practicalInfo ? { practicalInfo } : {}) };
    });

    return { ...day, day: dayNumber, scheduleItems };
  });
}
