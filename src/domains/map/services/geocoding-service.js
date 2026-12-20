import { matchesPlaceIdentity, matchesPlaceArea, schedulePlaceName } from './place-match.mjs';
import { normalizeSelectedPlace } from '../../planner/services/selected-place.mjs';
import { RECOMMENDATION_RADIUS_METERS, distanceMeters, isFixedPlace, isSameLandmark, landmarkArea, namesSight, normalizePlaceIntent, recommendationCenters, recommendationFields, reusableRecommendation, selectRecommendation } from './recommendation-place.mjs';
import { assessVisitHours, lookupPlaceHours } from '../../itinerary/services/itinerary-hours.mjs';
import { isAirportName } from '../../planner/services/flight-arrival.mjs';

/** Places 요청에 실을 수 있는 언어. 그 밖의 값은 한국어로 떨어진다. */
const SUPPORTED_LANGUAGES = new Set(['ko', 'en']);
// A sight's local name is searched in the trip country's language: "Cầu Rồng" asked in Korean found a road named after the
// bridge, asked in Vietnamese the bridge itself. Keys are the countries in functions/travel-region.mjs.
const COUNTRY_LANGUAGES = { KR: 'ko', JP: 'ja', TW: 'zh-TW', TH: 'th', VN: 'vi', SG: 'en', US: 'en', GB: 'en', FR: 'fr', IT: 'it', ES: 'es' };
const BUDGET_PRICE_LEVELS = {
    budget: new Set(['FREE', 'INEXPENSIVE']),
    standard: new Set(['INEXPENSIVE', 'MODERATE']),
    flex: new Set(['EXPENSIVE', 'VERY_EXPENSIVE'])
};

export class GeocodingService {
    /**
     * @param {object} loader Google Maps JS API 로더
     * @param {{getLanguage?: () => string}} [options]
     *   언어를 값이 아니라 함수로 받는다. 사용자가 도중에 언어를 바꿔도
     *   다음 요청부터 바로 반영되어야 하는데, 생성 시점 값을 붙잡아 두면
     *   토글 후에도 옛 언어가 남기 때문이다.
     */
    constructor(loader, { getLanguage, getHours = lookupPlaceHours, countryCode = 'KR' } = {}) {
        this.loader = loader;
        this.countryCode = countryCode;
        this.Place = null;
        this.getLanguage = typeof getLanguage === 'function' ? getLanguage : () => 'ko';
        this.getHours = getHours;
    }

    /** 현재 언어를 Places 가 이해하는 코드로 정규화한다. */
    resolveLanguage() {
        const lang = this.getLanguage();
        return SUPPORTED_LANGUAGES.has(lang) ? lang : 'ko';
    }

    async init() {
        if (!this.initPromise) {
            this.initPromise = (async () => {
                const { Place } = await this.loader.importLibrary("places");
                this.Place = Place;
            })();
        }
        await this.initPromise;
    }

    /**
     * Converts a text location into a LatLng object.
     *
     * Uses the Places API's text search rather than the plain Geocoding API.
     * The Geocoding API is built for postal addresses — a bare landmark name
     * like "경복궁" (no district/city) can silently match an unrelated
     * same-named place (a restaurant, a building) anywhere in the country,
     * with no error to signal it. Places text search ranks well-known
     * landmarks/POIs correctly and supports biasing toward the rest of the
     * trip for the remaining ambiguous cases.
     *
     * 좌표뿐 아니라 "실제로 무엇을 찾았는지"(이름·주소)도 함께 돌려준다.
     * 예전에는 좌표만 받아와서, 화면에는 AI 가 쓴 문자열이 그대로 남았다.
     * 지도가 엉뚱한 곳을 잡아도(예: "경복궁" 이 20km 떨어진 동명 장소로
     * 매칭) 사용자가 알 방법이 없었다. 같은 응답에 이미 들어있는 값이라
     * 추가 호출 비용은 없다.
     *
     * @param {string} location Address or place name
     * @param {{lat:number,lng:number}} [biasCenter] Optional point to bias results toward
     * @returns {Promise<{latLng: object, displayName: string, formattedAddress: string}|null>}
     */
    async resolvePlace(location, biasCenter = null, expectedName = '', { aliases = [], countryCode = '' } = {}) {
        if (!location) return null;

        try {
            await this.init();
            const request = {
                textQuery: expectedName ? `${expectedName} ${location}` : location,
                // 한국어로 고정돼 있던 값. 영어 모드에서 AI 가 쓴 영문 이름과
                // 지도가 돌려준 한글 이름이 맞붙어, 같은 곳인데도 거의 모든
                // 항목에 "다른 곳을 찾았다" 경고가 붙었다.
                language: this.resolveLanguage(),
                // 선택한 여행 국가로 검색을 편향한다. 출발·도착의 도시 밖 장소는 허용한다.
                region: this.countryCode.toLowerCase(),
                fields: ['id', 'location', 'displayName', 'formattedAddress', ...(countryCode ? ['addressComponents'] : [])]
            };
            if (biasCenter) {
                request.locationBias = biasCenter;
            }
            let { places = [] } = await this.Place.searchByText(request);
            const select = candidates => candidates.find(place => place.location && (!countryCode || normalizeSelectedPlace(place)) &&
                (!countryCode || place.addressComponents?.some(component => component.types.includes('country') && component.shortText === countryCode)) &&
                (!expectedName || ([expectedName, ...aliases].some(name => matchesPlaceIdentity(name, place.displayName)) &&
                    matchesPlaceArea(location, place.formattedAddress))));
            let place = select(places);
            // An AI-supplied street address can itself be wrong. Retry once by
            // venue name with the trip bias, never fall back to that wrong address.
            if (!place && expectedName && location !== expectedName) {
                ({ places = [] } = await this.Place.searchByText({ ...request, textQuery: expectedName }));
                place = select(places);
            }
            if (place) {
                return {
                    resolvedPlace: normalizeSelectedPlace(place),
                    latLng: place.location,
                    displayName: place.displayName || '',
                    formattedAddress: place.formattedAddress || ''
                };
            }
        } catch (err) {
            if (countryCode) throw err;
            console.error(`Geocoding failed for: "${location}"`, err);
        }
        return null;
    }

    /**
     * '더 찾기' 목록. 자동완성은 등록된 이름만 맞춰 보지만(예: '해변열차'로는 해운대블루라인파크가 안 나온다)
     * 문장 검색은 뜻으로 찾는다. 도시 이름을 붙여 그 도시 결과가 앞에 오게 한다.
     * region 은 순위만 바꾸므로, 옆 자동완성처럼 여행 국가 밖 결과는 버린다.
     */
    async searchPlaces(query, area = '') {
        await this.init();
        const { places = [] } = await this.Place.searchByText({
            textQuery: area ? `${query} ${area}` : query,
            language: this.resolveLanguage(),
            region: this.countryCode.toLowerCase(),
            maxResultCount: 5,
            fields: ['id', 'displayName', 'formattedAddress', 'location', 'addressComponents']
        });
        return places.flatMap(place => {
            const selected = place.addressComponents?.some(part => part.types.includes('country') && part.shortText === this.countryCode) && normalizeSelectedPlace(place);
            return selected ? [selected] : [];
        });
    }

    /**
     * 좌표만 필요한 호출부를 위한 얇은 래퍼.
     * @returns {Promise<google.maps.LatLng|null>}
     */
    async getCoordinate(location, biasCenter = null) {
        const resolved = await this.resolvePlace(location, biasCenter);
        return resolved ? resolved.latLng : null;
    }

    async resolveRecommendation(item, center, excluded, timeoutMs = 6000, date = '', biasCenter = center, budget = null, stops = [], cityId = '') {
        const intent = normalizePlaceIntent(item.placeIntent);
        if (!intent || !center) {
            item.unresolvedReason = intent ? 'missing-center' : 'invalid-intent';
            console.warn('[Recommendation] unresolved', { reason: item.unresolvedReason });
            return null;
        }
        let timer;
        try {
            const { place, rejected, count } = await Promise.race([
                (async () => {
                    const wantedPrices = ['restaurant', 'cafe'].includes(intent.category)
                        ? BUDGET_PRICE_LEVELS[budget] : null;
                    const priceFits = details => !wantedPrices || !details?.priceLevel || wantedPrices.has(details.priceLevel);
                    const saved = reusableRecommendation(item, center, cityId);
                    // Hours and price were checked when it was chosen; a re-check against later-fitted
                    // times would swap or drop it unseen. The timeline shows its hours warning instead.
                    if (saved && !excluded.has(saved.placeId) && !isSameLandmark(saved, stops, saved.category)) return { place: saved, rejected: {}, count: 0 };
                    await this.init();
                    const rejected = {};
                    let unknownPricePlace = null;
                    let count = 0;
                    const anchors = stops.filter(stop => stop.anchor);
                    const fields = ['id', 'displayName', 'formattedAddress', 'location', 'types', 'businessStatus', 'addressComponents'];
                    const openAtVisit = async place => {
                        const details = date ? await this.getHours(place.placeId) : null;
                        if (!['closed', 'conflict'].includes(date ? assessVisitHours(item, date, details) : 'unknown')) return details || {};
                        rejected.hours = (rejected.hours || 0) + 1;
                        return null;
                    };
                    // A named sight is the model's real pick (Da Nang 12-20: "오행산 동굴 탐험" searched as "동굴 탐험" became a
                    // downtown street). Only a result carrying that name, or confirmed by the local name below, counts, so an invented name
                    // falls back to the purpose.
                    if (intent.landmark) {
                        const area = landmarkArea(cityId, center);
                        const searchSight = async (textQuery, language = this.resolveLanguage()) => {
                            const result = await this.Place.searchByText({
                                textQuery,
                                language, region: this.countryCode.toLowerCase(),
                                // Biased to the day's center so a generic name ("한강공원") ranks the nearest one first; Places
                                // caps a bias circle at 50 km.
                                locationBias: { center: { lat: center.lat, lng: center.lng }, radius: Math.min(area.meters, 50000) },
                                fields, maxResultCount: 5,
                            });
                            const places = Array.isArray(result.places) ? result.places : [];
                            count += places.length;
                            return places;
                        };
                        const places = await searchSight(intent.landmark);
                        let named = places.filter(candidate => namesSight(normalizeSelectedPlace(candidate), intent));
                        let namedSight = false;
                        // Google may answer in a third language (미케비치 → "My Khe Beach"). Both names finding the same place
                        // first confirms it; an invented name rarely leads both searches to one place.
                        if (!named.length && places.length && intent.landmarkLocal && intent.landmarkLocal !== intent.landmark) {
                            const local = await searchSight(intent.landmarkLocal, COUNTRY_LANGUAGES[this.countryCode]);
                            if (local[0]?.id === places[0].id) [named, namedSight] = [[places[0]], true];
                        }
                        for (const candidate of named) {
                            const snapshot = normalizeSelectedPlace(candidate);
                            // The same paraphrase rule as the purpose search below: a same-day must-visit is not a new visit.
                            if (anchors.some(stop => stop.placeId === snapshot.placeId) || isSameLandmark(snapshot, anchors, intent.category)) {
                                rejected.anchor = 1;
                                return { place: null, rejected, count };
                            }
                            const place = selectRecommendation([candidate], intent, center, excluded, rejected, this.countryCode, stops, area);
                            if (place && await openAtVisit(place)) return { place: namedSight ? { ...place, namedSight } : place, rejected, count };
                        }
                    }
                    // A long AI phrase often yields no usable place. Retry once
                    // with its type, keeping the same trusted center and checks.
                    const fallback = {
                        restaurant: '식당', cafe: '카페', park: '공원', museum: '박물관',
                        tourist_attraction: '관광 명소', shopping_mall: '쇼핑몰'
                    }[intent.category];
                    for (const query of new Set([intent.purpose, fallback])) {
                        const result = await this.Place.searchByText({
                            textQuery: query,
                            language: this.resolveLanguage(), region: this.countryCode.toLowerCase(),
                            includedType: intent.category, useStrictTypeFiltering: true,
                            // A circle the size of the hard distance limit, so fewer results are discarded.
                            locationBias: { center: { lat: biasCenter.lat, lng: biasCenter.lng }, radius: RECOMMENDATION_RADIUS_METERS },
                            fields, maxResultCount: 10,
                        });
                        const places = Array.isArray(result.places) ? result.places : [];
                        count += places.length;
                        // The AI's own phrase finds a same-day must-visit first: a paraphrase of that stop, not a new
                        // visit (Sapporo "시계탑 보기" became the TV Tower). Meals near a stop are real meals.
                        const top = query === intent.purpose && !['restaurant', 'cafe'].includes(intent.category) && normalizeSelectedPlace(places[0]);
                        if (top && (anchors.some(stop => stop.placeId === top.placeId) || isSameLandmark(top, anchors, intent.category))) {
                            rejected.anchor = 1;
                            return { place: null, rejected, count };
                        }
                        // A 5 km city-wide match sends a meal back across town (Sapporo: shrine -> Susukino -> park beside
                        // the shrine), so meals take the nearest acceptable venue; sights keep Google's relevance order.
                        if (['restaurant', 'cafe'].includes(intent.category)) {
                            const away = candidate => { const p = normalizeSelectedPlace(candidate); return p ? distanceMeters(biasCenter, p) : Infinity; };
                            // Only Google's top five are reordered, so a barely relevant venue next door cannot win.
                            places.splice(0, 5, ...places.slice(0, 5).sort((a, b) => away(a) - away(b)));
                        }
                        for (const candidate of places) {
                            const place = selectRecommendation([candidate], intent, center, excluded, rejected, this.countryCode, stops);
                            if (!place) continue;
                            const opened = await openAtVisit(place);
                            if (!opened) continue;
                            const details = date ? opened : null;
                            if (!priceFits(details)) {
                                rejected.budget = (rejected.budget || 0) + 1;
                                continue;
                            }
                            if (wantedPrices && !details?.priceLevel) {
                                unknownPricePlace ||= place;
                                continue;
                            }
                            return { place, rejected, count };
                        }
                        if (unknownPricePlace) break;
                    }
                    return { place: unknownPricePlace, rejected, count };
                })(),
                new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Place search timeout')), timeoutMs); }),
            ]);
            if (!place) {
                item.unresolvedReason = count ? 'filtered' : 'no-results';
                console.warn('[Recommendation] unresolved', {
                reason: item.unresolvedReason, category: intent.category,
                candidates: count, rejected
                });
            }
            return place ? { ...item, ...recommendationFields(item, place) } : null;
        } catch (error) {
            item.unresolvedReason = error?.message === 'Place search timeout' ? 'timeout' : 'search-failed';
            console.warn('[Recommendation] unresolved', {
                reason: item.unresolvedReason,
                category: intent.category
            });
            return null; // No address-only fallback on denial, timeout or no candidate.
        } finally { clearTimeout(timer); }
    }

    /**
     * Processes a list of schedule items and adds a latLng property to each.
     *
     * The first item (always the day's departure point, given as a full
     * address) is geocoded on its own first. Its coordinate then biases every
     * other item's search, so short landmark names resolve near the rest of
     * the trip instead of an unrelated same-named place elsewhere in Korea.
     *
     * @param {Array} scheduleItems List of items containing a location string
     * @returns {Promise<Array>} The same list but with .latLng objects attached
     */
    async geocodeSchedule(scheduleItems, date = '', excludedPlaceIds = [], budget = null, countryCode = this.countryCode, cityId = '') {
        if (countryCode !== this.countryCode) return new GeocodingService(this.loader, { getLanguage:this.getLanguage, getHours:this.getHours, countryCode }).geocodeSchedule(scheduleItems,date,excludedPlaceIds,budget,countryCode,cityId);
        if (!Array.isArray(scheduleItems) || scheduleItems.length === 0) return [];

        const geocodeOne = async (item, biasCenter) => {
            const selected = normalizeSelectedPlace(item.selectedPlace);
            if (selected && (isFixedPlace(item) || item.addedByUser === true)) {
                return { ...item, selectedPlace: selected,
                    latLng: {lat:selected.lat,lng:selected.lng},
                    resolvedName:selected.displayName, resolvedAddress:selected.formattedAddress };
            }
            const expectedName = schedulePlaceName(item);
            // Missing identity must not turn an AI address into a trusted POI,
            // including when an older saved result contains wrong coordinates.
            if (expectedName === null) return null;
            // Already geocoded (e.g., loaded from a shared or saved itinerary)
            if (item.latLng && (!expectedName || (matchesPlaceIdentity(expectedName, item.resolvedName) &&
                matchesPlaceArea(item.location, item.resolvedAddress)))) return item;

            const resolved = await this.resolvePlace(item.location, biasCenter, expectedName);
            if (resolved) {
                // 지도가 실제로 찾은 장소를 함께 실어 보낸다. 타임라인이 이걸
                // 표시하면 오매칭이 화면에서 바로 드러난다.
                return {
                    ...item,
                    resolvedPlace: resolved.resolvedPlace,
                    latLng: resolved.latLng,
                    resolvedName: resolved.displayName,
                    resolvedAddress: resolved.formattedAddress
                };
            }
            return null;
        };

        // Resolve authoritative fixed locations before recommendation searches.
        // This path is explicit, so legacy named recommendations keep their
        // strict name-matching behavior rather than silently changing venues.
        if (scheduleItems.some(item => !isFixedPlace(item) && Object.hasOwn(item, 'placeIntent'))) {
            const fixed = await Promise.all(scheduleItems.map(item => isFixedPlace(item) ? geocodeOne(item, null) : null));
            const centers = fixed.flatMap((item, index) => {
                const place = normalizeSelectedPlace(item?.selectedPlace) || normalizeSelectedPlace(item?.resolvedPlace);
                return place ? [{ index, place }] : [];
            });
            const excluded = new Set([...centers.map(c => c.place.placeId), ...excludedPlaceIds]);
            // An anchor's title ("오행산") and resolved name ("The Marble Mountains") can be in different languages.
            // Departure/arrival are hotels or stations, not sights the plan might repeat.
            const stops = centers.filter(({ index }) => scheduleItems[index].type === 'AnchorSchedule').map(({ index, place }) => ({ anchor: true, placeId: place.placeId, lat: place.lat, lng: place.lng, names: [scheduleItems[index].title, place.displayName] }));
            const searchCenters = recommendationCenters(centers, cityId);
            const results = [...fixed];
            const deadline = Date.now() + 30000;
            for (const [index, item] of scheduleItems.entries()) {
                if (isFixedPlace(item)) continue;
                const hint = normalizePlaceIntent(item.placeIntent)?.nearLocation;
                const nearestCenter = [...searchCenters].sort((a, b) => {
                    const exact = c => hint && [c.place.displayName, c.place.formattedAddress].includes(hint) ? 0 : 1;
                    return exact(a) - exact(b) || Math.abs(a.index - index) - Math.abs(b.index - index);
                })[0];
                const nearest = nearestCenter?.place;
                if (Object.hasOwn(item, 'placeIntent')) {
                    if (Date.now() >= deadline) {
                        item.unresolvedReason = 'search-budget-exhausted';
                        console.warn('[Recommendation] unresolved', { reason: 'search-budget-exhausted' });
                        continue;
                    }
                    const last = results.slice(0, index).reverse().find(result => result?.latLng);
                    // An airport would pull results back to the terminal even when it lies inside the city's radius (Jeju).
                    const previous = last && !isAirportName(last.selectedPlace?.displayName || last.resolvedName) ? last.latLng : null;
                    // A previous stop outside the radius (e.g. a skipped airport) would bias toward rejects.
                    const bias = nearestCenter?.index > index ? nearest
                        : nearest && previous && typeof previous.lat === 'number' && distanceMeters(previous, nearest) <= RECOMMENDATION_RADIUS_METERS ? previous : nearest;
                    results[index] = await this.resolveRecommendation(item, nearest, excluded, Math.min(6000, deadline - Date.now()), date, bias, budget, stops, cityId);
                    const chosen = results[index]?.verifiedPlace;
                    if (chosen) {
                        excluded.add(chosen.placeId);
                        stops.push({ lat: chosen.lat, lng: chosen.lng, names: [chosen.displayName] });
                    }
                } else {
                    results[index] = await geocodeOne(item, nearest ? { lat: nearest.lat, lng: nearest.lng } : null);
                }
            }
            return results.filter(Boolean);
        }

        const [first, ...rest] = scheduleItems;
        const firstResult = await geocodeOne(first, null);

        let biasCenter = null;
        const firstLatLng = firstResult?.latLng;
        if (firstLatLng) {
            biasCenter = typeof firstLatLng.lat === 'function'
                ? { lat: firstLatLng.lat(), lng: firstLatLng.lng() }
                : { lat: firstLatLng.lat, lng: firstLatLng.lng };
        }

        const restResults = await Promise.all(rest.map((item) => geocodeOne(item, biasCenter)));

        return [firstResult, ...restResults].filter(item => item !== null);
    }
}
