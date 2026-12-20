import { normalizeSelectedPlace } from '../../planner/services/selected-place.mjs';
import { isAirportName } from '../../planner/services/flight-arrival.mjs';
import { normalize } from './place-match.mjs';
import { CITY_DOWNTOWNS, RECOMMENDATION_CITIES } from '../../../../functions/recommendation-cities.mjs';

export const RECOMMENDATION_RADIUS_METERS = 5000;
export const PLACE_CATEGORIES = ['restaurant', 'cafe', 'park', 'museum', 'tourist_attraction', 'shopping_mall'];
export const isFixedPlace = item => ['departure', 'arrival', 'AnchorSchedule'].includes(item?.type);

// Shared by map search and gap fill so both pick the same center and saved results are reused.
// Airports are poor centers: use the other fixed stops, else the trip city (stable synthetic ID),
// else the airport for trips without a known city. centers: [{ index, place }].
export function recommendationCenters(centers, cityId) {
  const others = centers.filter(c => !isAirportName(c.place.displayName));
  if (others.length) return others;
  if (!Object.hasOwn(RECOMMENDATION_CITIES, cityId)) return centers;
  const [name, cityLat, cityLng] = RECOMMENDATION_CITIES[cityId];
  const [lat, lng] = CITY_DOWNTOWNS[cityId] || [cityLat, cityLng];
  return [{ index: -1, place: { placeId: `city:${cityId}`, displayName: name, formattedAddress: name, lat, lng } }];
}

export function normalizePlaceIntent(value) {
  if (!value || !PLACE_CATEGORIES.includes(value.category) || typeof value.purpose !== 'string' || !value.purpose.trim()) return null;
  const landmark = LANDMARK_CATEGORIES.includes(value.category) && typeof value.landmark === 'string' ? value.landmark.trim().slice(0, 100) : '';
  const landmarkLocal = landmark && typeof value.landmarkLocal === 'string' ? value.landmarkLocal.trim().slice(0, 100) : '';
  // Left out when empty, so intents saved before the fields keep their intentKey.
  return { purpose: value.purpose.trim().slice(0, 200), category: value.category,
    nearLocation: typeof value.nearLocation === 'string' ? value.nearLocation.trim().slice(0, 200) : '', ...(landmark && { landmark }),
    ...(landmarkLocal && { landmarkLocal }) };
}

// A named sight may lie anywhere in the trip city (Marble Mountains is 6.5 km from a My Khe hotel); a trip city the app
// does not know keeps the usual radius around the day's center.
export function landmarkArea(cityId, center) {
  if (!Object.hasOwn(RECOMMENDATION_CITIES, cityId ?? '')) return center ? { center, meters: RECOMMENDATION_RADIUS_METERS } : null;
  const [, cityLat, cityLng, km] = RECOMMENDATION_CITIES[cityId];
  const [lat, lng] = CITY_DOWNTOWNS[cityId] || [cityLat, cityLng];
  return { center: { lat, lng }, meters: km * 1000 };
}

// Google may add the city or an article ("다낭 오행산", "The Marble Mountains"). More than that is another sight that shares
// the name (남산골한옥마을 for 남산, 오행산 석조 마을), and a shorter name inside the landmark (롯데월드 for 롯데월드타워) is too.
const LANDMARK_NAME_EXTRA = 3;
// Latin tone marks are dropped so "Ban Dao Son Tra" and "Bán đảo Sơn Trà" are one name; kana voicing marks (ガ) and
// Hangul are left as they are and recompose.
const foldName = value => normalize(String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/gu, '').replace(/đ/giu, 'd'));
export const namesLandmark = (place, landmark) => {
  const name = foldName(place?.displayName), wanted = foldName(landmark);
  return Boolean(name && wanted) && name.includes(wanted) && name.length - wanted.length <= LANDMARK_NAME_EXTRA;
};
// Google may answer in the local language ("Bán đảo Sơn Trà" for "Son Tra Peninsula"), so either name counts.
export const namesSight = (place, intent) => [intent?.landmark, intent?.landmarkLocal].some(name => name && namesLandmark(place, name));
// A named sight is typed by what it is, not by the visit's category: Sơn Trà is a natural_feature, not a park, and 린응사
// is a place_of_worship.
const SIGHT_TYPES = ['park', 'museum', 'tourist_attraction', 'natural_feature', 'historical_landmark', 'monument', 'national_park', 'place_of_worship'];

export const intentKey = intent => JSON.stringify(normalizePlaceIntent(intent));

export function distanceMeters(a, b) {
  const radians = n => n * Math.PI / 180;
  const h = Math.sin(radians(b.lat - a.lat) / 2) ** 2 + Math.cos(radians(a.lat)) * Math.cos(radians(b.lat)) * Math.sin(radians(b.lng - a.lng) / 2) ** 2;
  return 6371000 * 2 * Math.asin(Math.sqrt(Math.min(1, Math.max(0, h))));
}

// Google lists some landmarks twice under different IDs ("The Marble Mountains" and "다낭 오행산", 483 m apart).
// Entries of one site sit within a few hundred metres; a same-named branch is usually farther.
export const SAME_LANDMARK_METERS = 700;

// Shops and restaurants are often named after the landmark beside them ("스타벅스 서울역점"), so only sights count.
const LANDMARK_CATEGORIES = ['park', 'museum', 'tourist_attraction'];

// stops: [{ lat, lng, names }]. Distance and name must both match: a café beside a stop, or a same-named
// branch across town, is a different place.
export function isSameLandmark(place, stops, category) {
  const name = normalize(place.displayName);
  return Boolean(name) && LANDMARK_CATEGORIES.includes(category) && stops.some(stop => distanceMeters(stop, place) <= SAME_LANDMARK_METERS &&
    stop.names.some(other => normalize(other) && (name.includes(normalize(other)) || normalize(other).includes(name))));
}

// Bias alone does not restrict Google results. Apply a hard distance AND type
// check after search, and accept only JSON-safe, identifiable physical places.
// area ({ center, meters }) replaces the 5 km circle around center for a named sight; center still names the day's center.
export function selectRecommendation(places, intent, center, excluded = new Set(), rejected = null, countryCode = 'KR', stops = [], area = null) {
  if (!center || !normalizePlaceIntent(intent)) return null;
  const reject = reason => {
    if (rejected) rejected[reason] = (rejected[reason] || 0) + 1;
    return [];
  };
  return (Array.isArray(places) ? places : []).flatMap(place => {
    const snapshot = normalizeSelectedPlace(place);
    if (!snapshot) return reject('identity');
    // ponytail: named airport/restricted interiors are excluded; use provider access metadata when available.
    if (/(?:면세|보안구역|출국장|duty.?free|airside|departure hall|(?:공항|airport).*?(?:터미널|terminal))/i.test(snapshot.displayName)
      // A terminal shop's name rarely says "airport" ("제주국제공항여객청사 4층"); an airport road address alone is fine.
      // 도심공항터미널 is a downtown building, not an airport.
      || /(?<!도심)(?:공항|airport)\s*(?:제?\d+)?\s*(?:여객|국내선|국제선)?\s*(?:터미널|청사|terminal)|(?<!도심)공항\s*(?:국내선|국제선|(?:지하\s*)?\d+\s*층)/i.test(snapshot.formattedAddress)) return reject('restricted-access');
    if (excluded.has(snapshot.placeId) || isSameLandmark(snapshot, stops, intent.category)) return reject('duplicate');
    // area is set only for a named sight, whose name already says which place it is.
    if (!(area ? place.types?.some(type => SIGHT_TYPES.includes(type)) : place.types?.includes(intent.category))) return reject('type');
    if (['CLOSED_PERMANENTLY', 'CLOSED_TEMPORARILY'].includes(place.businessStatus)) return reject('closed');
    if (!place.addressComponents?.some(c => c.types?.includes('country') && c.shortText === countryCode)) return reject('country');
    if (distanceMeters(area?.center || center, snapshot) > (area?.meters ?? RECOMMENDATION_RADIUS_METERS)) return reject('distance');
    return [{ ...snapshot, source: 'google_places', category: intent.category,
      intentKey: intentKey(intent), centerPlaceId: center.placeId }];
  })[0] || null; // Text Search already ranks by relevance; distance is a hard limit, not a reranker.
}

export function reusableRecommendation(item, center, cityId = '') {
  const saved = item.verifiedPlace;
  const place = normalizeSelectedPlace(saved);
  // Only a pick from the city-wide name search keeps the city radius; a purpose pick keeps the 5 km rule. namedSight marks a
  // pick confirmed by both names, whose Google name may carry neither.
  const area = saved?.namedSight || namesSight(place, normalizePlaceIntent(item.placeIntent)) ? landmarkArea(cityId, center) : null;
  return place && center && saved.source === 'google_places' && saved.intentKey === intentKey(item.placeIntent) &&
    saved.category === normalizePlaceIntent(item.placeIntent)?.category && saved.centerPlaceId === center.placeId &&
    distanceMeters(area?.center || center, place) <= (area?.meters ?? RECOMMENDATION_RADIUS_METERS) ? { ...place,
      source: saved.source, category: saved.category, intentKey: saved.intentKey, centerPlaceId: saved.centerPlaceId,
      ...(saved.namedSight && { namedSight: true }) } : null;
}

export function recommendationFields(item, verifiedPlace) {
  const intent = normalizePlaceIntent(item.placeIntent);
  const place = normalizeSelectedPlace(verifiedPlace);
  const valid = intent && place && verifiedPlace.source === 'google_places' && verifiedPlace.intentKey === intentKey(intent);
  return {
    verifiedPlace: valid ? verifiedPlace : null,
    placeStatus: valid ? 'verified' : 'unresolved',
    title: valid ? place.displayName : (intent?.purpose || item.title),
    location: valid ? place.formattedAddress : (intent?.nearLocation || ''),
    latLng: valid ? { lat: place.lat, lng: place.lng } : null,
    resolvedName: valid ? place.displayName : '', resolvedAddress: valid ? place.formattedAddress : '',
    googleMapsUrl: valid ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place.displayName)}&query_place_id=${encodeURIComponent(place.placeId)}` : '',
    // The model has not inspected the selected business. Never retain its
    // invented reviews/hours/website/tips as facts about the Google candidate.
    officialWebsiteUrl: '', description: intent?.purpose || '', transitInfo: '', practicalInfo: {},
  };
}

// Only the generation boundary calls this; saved trusted snapshots are not
// scrubbed during reload. The model cannot self-assert a verified identity.
export function prepareGeneratedPlaces(days, budget = null, lang = 'ko') {
  const en = lang === 'en';
  return days.map(day => ({ ...day, scheduleItems: day.scheduleItems.map(item => {
    const clean = { ...item, verifiedPlace: null, selectedPlace: null, latLng: null, resolvedName: '', resolvedAddress: '' };
    if (isFixedPlace(item) || !Object.hasOwn(item, 'placeIntent')) return clean;
    clean.placeIntent = normalizePlaceIntent(item.placeIntent);
    // Unverified cards show this purpose as their title, so it follows the screen language.
    const priceWord = (en ? { budget: 'inexpensive', standard: 'moderate', flex: 'premium' }
      : { budget: '저렴한', standard: '중간 가격대', flex: '고급' })[budget];
    if (priceWord && ['restaurant', 'cafe'].includes(clean.placeIntent?.category)) {
      const purpose = clean.placeIntent.purpose.replace(/저렴한|중간 가격대|중저가|고급|프리미엄|파인다이닝|budget-friendly|moderately priced|moderate(?:ly)?|mid-range|inexpensive|affordable|premium|luxury|fine dining/gi, '').trim();
      clean.placeIntent = { ...clean.placeIntent, purpose: `${priceWord} ${purpose || (clean.placeIntent.category === 'cafe' ? (en ? 'cafe' : '카페') : (en ? 'restaurant' : '식당'))}`.slice(0, 200) };
    }
    return { ...clean, ...recommendationFields(clean, null), placeStatus: clean.placeIntent ? 'pending' : 'unresolved' };
  }) }));
}
