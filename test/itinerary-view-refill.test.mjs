import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fillGeneratedDayGaps } from '../src/domains/planner/services/generated-day-quality.js';

const place = n => ({ placeId: `q${n}`, displayName: `P${n}`, formattedAddress: 'Sapporo', lat: 43.06, lng: 141.35 + n * .01 });
const stop = (n, type, time, endTime = '') => ({ title: `P${n}`, type, time, endTime, selectedPlace: place(n) });
const legs = values => values.map((durationMinutes, fromIndex) => ({ fromIndex, toIndex: fromIndex + 1, durationMinutes }));
const open = { utcOffsetMinutes: 540, regularOpeningHours: { periods: Array.from({ length: 7 }, (_, day) =>
  ({ open: { day, hour: 9, minute: 0 }, close: { day, hour: 22, minute: 0 } })) } };
// A Sapporo day after the view's compact re-fit: the last visit ends long before the pinned 19:00 arrival.
const fittedDay = lastEnd => ({ day: 1, date: '2030-10-01', scheduleItems: [stop(0, 'departure', '10:00'),
  stop(1, 'attraction', '10:20', '12:00'), stop(2, 'attraction', '12:30', lastEnd), stop(3, 'arrival', '19:00')] });
const tripOf = (days, extra = {}) => ({ request: { startTime: '10:00', endTime: '19:00', endLocation: 'Hotel', companion: 'couple',
  date: days.map(day => day.date), ...extra }, days });
const quiet = async run => { const info = console.info; console.info = () => {}; try { return await run(); } finally { console.info = info; } };

const fakeDeps = () => {
  const searched = [];
  return { searched, deps: {
    loadHours: async items => items.map(item => ['departure', 'arrival'].includes(item.type) ? null : open),
    createChecks: () => ({ travelMinutes: async () => 10, getHours: async () => open,
      findRecommendation: async () => { searched.push(1); return searched.length > 1 ? null
        : { ...stop(9, 'attraction', '09:00', '10:00'), placeStatus: 'verified' }; } }),
  } };
};

test('a 90+ minute end gap left by the re-fit is filled and confirmed', async () => {
  const { deps } = fakeDeps();
  const items = await quiet(() => fillGeneratedDayGaps(tripOf([fittedDay('17:00')]), 0, legs([10, 10, 10]), deps));
  assert.deepEqual(items.map(item => item.title), ['P0', 'P1', 'P2', 'P9', 'P3']);
  assert.equal(items[3].gapFill, true);
});

test('relaxed pace, single days with kids or parents and gaps under 90 minutes stay free time', async () => {
  for (const [lastEnd, extra] of [['17:00', { pace: 'relaxed' }], ['17:00', { companion: 'family_kids' }],
    ['17:00', { companion: 'parents' }], ['17:40', {}]]) {
    const { searched, deps } = fakeDeps();
    const items = await quiet(() => fillGeneratedDayGaps(tripOf([fittedDay(lastEnd)], extra), 0, legs([10, 10, 10]), deps));
    assert.equal(items, null, JSON.stringify(extra));
    assert.equal(searched.length, 0);
  }
});

// The view module imports browser-only code; load it with those imports stubbed, as the other view tests do.
const loadStartGapRefill = fill => {
  const path = new URL('../src/domains/itinerary/ui/itinerary-transit-adjust.js', import.meta.url);
  const source = readFileSync(path, 'utf8');
  const names = [...source.matchAll(/^import\s*\{([^}]*)\}/gm)].flatMap(match => match[1].split(','))
    .flatMap(name => name.trim() ? [name.trim().split(/\s+as\s+/).pop()] : []);
  const deps = Object.fromEntries(names.map(name => [name, undefined]));
  deps.fillGeneratedDayGaps = fill;
  const body = source.replace(/^import[\s\S]*?;\n/gm, '').replace(/^export /gm, '');
  return new Function(...Object.keys(deps), `${body}\nreturn startGapRefill;`)(...Object.values(deps));
};

const viewOf = ({ editable = true, kind = 'draft', allow = true, fits = 1 } = {}) => {
  const plan = { request: tripOf([fittedDay('17:00')]).request, days: [fittedDay('17:00'), fittedDay('17:00')] };
  const context = { requestId: 1 };
  const view = { currentItinerary: plan, activeDayIndex: 0, _mapRequest: context, _automaticFitCount: fits, _allowTimeAdjustment: allow,
    replaced: [], requested: [],
    canEdit: () => editable, normalizeData: data => data,
    isCurrentMapResult: detail => detail.context === view._mapRequest,
    state: { current: { source: { kind }, dirtyDays: [] }, replaceDayItems: (index, items) => {
      view.replaced.push(index); plan.days[index].scheduleItems = items; } },
    requestMapRoute: options => view.requested.push(options) };
  return view;
};
const filledItems = plan => [...plan.days[0].scheduleItems.slice(0, 3), { title: 'P9', gapFill: true }, plan.days[0].scheduleItems[3]];
const settle = () => new Promise(resolve => setTimeout(resolve));

test('the view refills a re-fitted fresh draft day once and re-measures its routes', async () => {
  const calls = [];
  const start = loadStartGapRefill(async (plan, dayIndex, routes) => { calls.push({ plan, dayIndex, routes }); return filledItems(plan); });
  const view = viewOf(), routes = legs([10, 10, 10]);
  assert.equal(start(view, routes), true);
  await settle();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].dayIndex, 0);
  assert.equal(calls[0].plan.days.length, 2); // every day's place IDs stay excluded
  assert.equal(calls[0].plan.request, view.currentItinerary.request);
  assert.deepEqual(view.replaced, [0]);
  assert.deepEqual(view.requested, [{ automaticFit: true }]);
  assert.equal(view._automaticFitCount, 2);
  // Once per day: the re-measured day does not search again.
  assert.equal(start(view, routes), false);
  view.activeDayIndex = 1;
  assert.equal(start(view, routes), true);
  await settle();
  assert.equal(calls.length, 2);
});

test('no refill without a re-fit, past the fit budget, for saved/shared or non-adjustable views, or without routes', async () => {
  let calls = 0;
  const start = loadStartGapRefill(async plan => { calls++; return filledItems(plan); });
  for (const options of [{ fits: 0 }, { fits: 4 }, { editable: false }, { kind: 'private' }, { kind: 'shared' }, { allow: false }]) {
    assert.equal(start(viewOf(options), legs([10, 10, 10])), false, JSON.stringify(options));
  }
  assert.equal(start(viewOf(), []), false);
  await settle();
  assert.equal(calls, 0);
});

test('a refill result is discarded after the user edits or switches days meanwhile', async () => {
  for (const change of [view => { view.state.replaceDayItems(0, view.currentItinerary.days[0].scheduleItems.slice(0, 3)); view.replaced = []; },
    view => { view.activeDayIndex = 1; view._mapRequest = { requestId: 2 }; }]) {
    let finish;
    const start = loadStartGapRefill(plan => new Promise(resolve => { finish = () => resolve(filledItems(plan)); }));
    const view = viewOf();
    assert.equal(start(view, legs([10, 10, 10])), true);
    change(view);
    finish();
    await settle();
    assert.deepEqual(view.replaced, []);
    assert.deepEqual(view.requested, []);
  }
});
