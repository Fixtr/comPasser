import { normalizeSelectedPlace } from '../../planner/services/selected-place.mjs';
import { minutesOf as clock } from './itinerary-schedule-adjust.mjs';

export function hoursPlaceId(item) {
  if (Object.hasOwn(item, 'placeIntent') && item.placeStatus !== 'verified') return null;
  return normalizeSelectedPlace(item.selectedPlace)?.placeId
    || normalizeSelectedPlace(item.verifiedPlace)?.placeId
    || normalizeSelectedPlace(item.resolvedPlace)?.placeId || null;
}

const point = p => p && Number.isInteger(p.day) && p.day >= 0 && p.day <= 6
  && Number.isInteger(p.hour) && p.hour >= 0 && p.hour < 24
  && Number.isInteger(p.minute) && p.minute >= 0 && p.minute < 60
  ? p.day * 1440 + p.hour * 60 + p.minute : null;

// Korean travel dates and Places local wall-clock periods. No AI prose parsing.
export function assessVisitHours(item, date, data, now = Date.now()) {
  return assessVisit(item, date, data, now).status;
}

// A visit ending this close to closing gets the '21:00 영업 종료' chip.
const CLOSES_SOON_MINUTES = 60;
const NEXT_MORNING = 1440 + 6 * 60;

/**
 * The visit's hours status and, when the hours cover it, closesAt: the minute after the visit day's midnight
 * the place closes (past 1440 when that is after midnight); null when it is open around the clock, closes at 06:00
 * the next day or later, or Google's 7-day window cuts the opening off (so its close is not known).
 * closesSoon: it closes within 60 minutes of the visit's end.
 */
export function assessVisit(item, date, data, now = Date.now()) {
  const status = assessStatus(item, date, data, now);
  return typeof status === 'string' ? { status, closesAt: null, closesSoon: false } : status;
}

function assessStatus(item, date, data, now) {
  if (!data || !Number.isFinite(data.utcOffsetMinutes) || Math.abs(data.utcOffsetMinutes) > 840) return 'unknown';
  if (data.businessStatus === 'CLOSED_PERMANENTLY') return 'closed';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) return 'unknown';
  const parsed = new Date(`${date}T00:00:00Z`);
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) return 'unknown';
  const today = new Date(now + data.utcOffsetMinutes * 60000).toISOString().slice(0, 10);
  if (data.businessStatus === 'CLOSED_TEMPORARILY') return date <= today ? 'closed' : 'unknown';
  const start = clock(item.time), end = clock(item.endTime);
  if (start === null || end === null || start === end) return 'unknown';
  const daysAhead = (parsed.getTime() - new Date(`${today}T00:00:00Z`).getTime()) / 86400000;
  const current = daysAhead >= 0 && daysAhead < 7 && Array.isArray(data.currentOpeningHours?.periods);
  const periods = current ? data.currentOpeningHours.periods : data.regularOpeningHours?.periods;
  if (!Array.isArray(periods)) return 'unknown';
  if (!periods.length) return current ? 'conflict' : 'unknown';
  const intervals = [];
  for (const p of periods) {
    const open = point(p.open), close = point(p.close);
    if (open === null) return 'unknown';
    if (p.close == null && open === 0 && periods.length === 1) return current ? 'current' : 'regular';
    if (close === null || open === close) return 'unknown';
    const until = close > open ? close : close + 10080;
    for (const shift of [-10080, 0, 10080]) intervals.push([open + shift, until + shift, p.close.truncated === true]);
  }
  const from = parsed.getUTCDay() * 1440 + start;
  const to = parsed.getUTCDay() * 1440 + end + (end < start ? 1440 : 0);
  // Merge every opening that reaches the visit, past its end too, so back-to-back periods close at the last one's end.
  // Past the end a one-minute gap is a 23:59 close running into the next 00:00, not a closing.
  let covered = from, cut = false;
  for (const [open, close, truncated] of intervals.sort((a,b) => a[0]-b[0])) {
    if (close <= covered) continue;
    if (open > covered + (covered >= to ? 1 : 0)) break;
    covered = close;
    cut ||= truncated;
  }
  if (covered < to) return 'conflict';
  const status = current ? 'current' : 'regular';
  // A truncated close is only the edge of Google's 7-day window. A next-day close counts only until 06:00 (a bar open
  // until 02:00); later, as '22:00 영업 종료', it would read as an hour earlier than the visit the same evening.
  if (cut || covered - parsed.getUTCDay() * 1440 >= NEXT_MORNING) return status;
  return { status, closesAt: covered - parsed.getUTCDay() * 1440, closesSoon: covered - to <= CLOSES_SOON_MINUTES };
}

// Wait for live hours, including legacy identities that only exist in the current map result.
export function loadScheduleHours(items, resolvedPlaces = [], lookup = lookupPlaceHours) {
  return Promise.all(items.map((item, index) => ['departure', 'arrival'].includes(item.type) ? null
    : lookup(hoursPlaceId({ ...item, resolvedPlace: resolvedPlaces.find(place => place.index === index)?.resolvedPlace || item.resolvedPlace }))));
}

export function nextVisitStart(item, date, data, start, stay, deadline, { requireKnown = false } = {}) {
  const time = value => `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`;
  for (let cursor = start; cursor + stay <= deadline && cursor + stay < 1440; cursor++) {
    const status = assessVisitHours({ ...item, time: time(cursor), endTime: time(cursor + stay) }, date, data);
    if (status === 'closed' || (requireKnown && status === 'unknown')) return null;
    if (status !== 'conflict') return cursor;
  }
  return null;
}

// In-memory only: never persist live provider data into saved/shared schedules.
export function createHoursLookup(loadPlaces, { timeoutMs = 8000, now = Date.now } = {}) {
  const cache = new Map();
  const lookup = id => {
    if (!id) return Promise.resolve(null);
    const existing = cache.get(id);
    if (existing && now() - existing.at < 300000) return existing.promise;
    const promise = (async () => {
      let timer;
      try {
        return await Promise.race([
          (async () => {
            const { Place } = await loadPlaces();
            const place = new Place({ id });
            await place.fetchFields({ fields: ['currentOpeningHours', 'regularOpeningHours', 'businessStatus', 'utcOffsetMinutes', 'priceLevel'] });
            return { currentOpeningHours: place.currentOpeningHours,
              regularOpeningHours: place.regularOpeningHours, businessStatus: place.businessStatus,
              utcOffsetMinutes: place.utcOffsetMinutes, priceLevel: place.priceLevel };
          })(),
          new Promise(resolve => { timer = setTimeout(() => resolve(null), timeoutMs); }),
        ]);
      } catch { return null; }
      finally { clearTimeout(timer); }
    })();
    const entry = { at: now(), promise, data: null };
    cache.set(id, entry);
    promise.then(data => { entry.data = data; });
    return promise;
  };
  lookup.cached = id => {
    const entry = cache.get(id);
    return entry && now() - entry.at < 300000 ? entry.data : null;
  };
  return lookup;
}

// Search and timeline share this short-lived lookup so validating a candidate
// does not fetch the same paid place details again when its card is rendered.
export const lookupPlaceHours = createHoursLookup(async () =>
  (await import('../../map/services/google-maps-loader.js')).getMapsLoader().importLibrary('places'));
