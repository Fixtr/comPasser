import { distanceMeters } from './recommendation-place.mjs';

// Shared by every instance: generation checks and the result map ask for the same legs, like lookupPlaceHours.
export const routeCache = new Map();
const ROUTE_TTL_MS = 300000;
// Slow pace (4 km/h) with a street detour on the straight line, so the estimate errs long.
const WALK_METERS_PER_SECOND = 4000 / 3600, WALK_DETOUR = 1.3, ESTIMATE_MAX_METERS = 1500;
// Google Maps Platform has no Japan transit data (TRANSIT returns ZERO_RESULTS or a plain walk), but driving works there.
// Transit time ~ drive x 1.3 plus 10 min of station walks and waits, so it errs long; past a
// 90-minute drive the leg is intercity rail (shinkansen), which driving cannot approximate.
const DRIVE_TO_TRANSIT = 1.3, TRANSIT_OVERHEAD_SECONDS = 600, DRIVE_ESTIMATE_MAX_SECONDS = 5400;
// Google serves no walking or driving directions in Korea (map data export rules); asking only spends the daily quota.
const TRANSIT_ONLY_COUNTRIES = new Set(['KR']);
// Where Google has no rail data, a "transit" route without a transit step is only a walk, so past 20 minutes it is no answer.
const NO_TRANSIT_DATA_COUNTRIES = new Set(['JP']);
// A transit route this many times the straight line (and 5 km past it) is a detour, not a way across town:
// Da Nang 12-20 at 19:00 sent a 6 km restaurant-airport leg through two tour shuttles, 53 km in 3 h 5 min.
const DETOUR_RATIO = 3, DETOUR_MIN_EXTRA_METERS = 5000;

const coordinate = value => {
    const lat = typeof value?.lat === 'function' ? value.lat() : value?.lat;
    const lng = typeof value?.lng === 'function' ? value.lng() : value?.lng;
    return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
};
const validDate = value => value instanceof Date && !Number.isNaN(value.getTime());
const routeKey = (origin, destination, departureTime) => JSON.stringify([
    ...[origin, destination].map(point => {
        const c = coordinate(point);
        return c ? `${c.lat.toFixed(6)},${c.lng.toFixed(6)}` : typeof point === 'string' ? point.trim() : point;
    }),
    validDate(departureTime) ? Math.floor(departureTime.getTime() / 60000) : null
]);

export class RoutingService {
    constructor(loader) {
        this.loader = loader;
        this.directionsService = null;
    }

    async init() {
        if (!this.initPromise) {
            this.initPromise = (async () => {
                const { DirectionsService } = await this.loader.importLibrary("routes");
                this.directionsService = new DirectionsService();
            })();
        }
        await this.initPromise;
    }

    /**
     * Calculates a TRANSIT route between coordinates or place/address text.
     * Results (in flight or settled) are shared for five minutes per origin,
     * destination and departure minute; failures and estimates are not kept,
     * except an estimate that replaced a detour (`detour: true`).
     * @param {google.maps.LatLng|string} origin
     * @param {google.maps.LatLng|string} destination
     * @param {Date|null} departureTime Scheduled departure; omitted = "now",
     *   which picks timetables (e.g. night buses) matching the generation
     *   moment instead of the itinerary.
     * @returns {Promise<google.maps.DirectionsResult>} or, when the provider
     *   cannot route a leg of at most 1.5 km, `{ estimated: true, routes }`
     *   with a straight-line walking duration; for a longer leg it cannot route
     *   by transit, `{ estimated: true, mode: 'TRANSIT', routes }` from the
     *   driving time. Neither estimate may be shown as a route.
     * @param {{countryCode?: string}} [options] Trip country; Korea asks transit only.
     */
    getTransitRoute(origin, destination, departureTime = null, { countryCode = '' } = {}) {
        const now = Date.now();
        for (const [key, entry] of routeCache) if (now - entry.at >= ROUTE_TTL_MS) routeCache.delete(key);
        const key = routeKey(origin, destination, departureTime);
        if (routeCache.has(key)) return routeCache.get(key).promise;
        const promise = this.requestRoute(origin, destination, departureTime, countryCode);
        routeCache.set(key, { at: now, promise });
        // A failure may be transient (quota, network), so the next caller asks again.
        const drop = () => { if (routeCache.get(key)?.promise === promise) routeCache.delete(key); };
        // A detour estimate comes from a successful answer, so it is kept like one instead of costing two requests again.
        promise.then(result => { if (result?.estimated && !result.detour) drop(); }, drop);
        return promise;
    }

    async requestRoute(origin, destination, departureTime, countryCode = '') {
        await this.init();
        const transitOnly = TRANSIT_ONLY_COUNTRIES.has(countryCode);

        const request = {
            origin,
            destination,
            travelMode: google.maps.TravelMode.TRANSIT
        };

        if (validDate(departureTime)) {
            request.transitOptions = { departureTime };
        }

        const transit = this.directionsService.route(request);
        const from = coordinate(origin), to = coordinate(destination);
        const meters = from && to ? distanceMeters(from, to) : Infinity;
        // Ask for walking on every leg that could get an estimate, so an estimate only replaces a failed walk.
        const walking = !transitOnly && meters <= ESTIMATE_MAX_METERS ? this.directionsService.route({ origin, destination, travelMode: 'WALKING' }).catch(() => null) : Promise.resolve(null);
        const [bus, walk] = await Promise.allSettled([transit, walking]);
        const seconds = result => result?.routes?.[0]?.legs?.[0]?.duration?.value;
        const walkSeconds = seconds(walk.value), busSeconds = seconds(bus.value);
        const walkOnly = bus.status === 'fulfilled' && NO_TRANSIT_DATA_COUNTRIES.has(countryCode) && busSeconds > 1200 &&
            !bus.value.routes?.[0]?.legs?.[0]?.steps?.some(step => step.travel_mode === 'TRANSIT');
        if (Number.isFinite(walkSeconds) && walkSeconds >= 0 && walkSeconds <= 1200 &&
            (!Number.isFinite(busSeconds) || walkSeconds <= busSeconds)) return walk.value;
        const busMeters = bus.value?.routes?.[0]?.legs?.[0]?.distance?.value;
        // Korea cannot ask for a drive, so its transit answer stands however long.
        const detour = !transitOnly && Number.isFinite(meters) && busMeters > Math.max(meters * DETOUR_RATIO, meters + DETOUR_MIN_EXTRA_METERS);
        if (bus.status === 'rejected' || walkOnly || detour) {
            // A measured walk, even a long detour, beats both an unknown leg and a straight-line guess.
            if (Number.isFinite(walkSeconds) && walkSeconds >= 0) return walk.value;
            // Google Maps Platform coverage lists no walking directions for KR (ZERO_RESULTS), and transit
            // can fail for a short hop too; without this the leg stays unknown and blocks schedule fitting.
            if (meters > ESTIMATE_MAX_METERS) {
                if (transitOnly) throw bus.reason;
                const driveSeconds = seconds(await this.directionsService.route({ origin, destination, travelMode: 'DRIVING' }).catch(() => null));
                // Without a drive the walk Google measured is still a real answer, not a missing route.
                if (!Number.isFinite(driveSeconds) || driveSeconds < 0) { if (walkOnly || detour) return bus.value; throw bus.reason; }
                // Not the provider's ZERO_RESULTS: a road route exists, only the rail time is unknown.
                if (driveSeconds > DRIVE_ESTIMATE_MAX_SECONDS) { if (detour) return bus.value; throw new Error('Leg past the driving estimate cap'); }
                return { estimated: true, mode: 'TRANSIT', ...(detour && { detour: true }), routes: [{ legs: [{
                    duration: { value: Math.ceil(driveSeconds * DRIVE_TO_TRANSIT) + TRANSIT_OVERHEAD_SECONDS }
                }] }] };
            }
            return { estimated: true, routes: [{ legs: [{
                duration: { value: Math.ceil(meters * WALK_DETOUR / WALK_METERS_PER_SECOND) },
                distance: { value: Math.round(meters) }
            }] }] };
        }
        return bus.value;
    }
}
