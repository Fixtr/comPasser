import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { mkdir } from 'node:fs/promises';
import vm from 'node:vm';
import { openPlanGroups } from './plan-groups.mjs';

// Keep the checked-in MCP callbacks usable by both the CLI and manual tools.
// Only load the fixed, repository-owned filenames below; never external code.
async function scenario(name, page, testInfo) {
  const source = await readFile(new URL(name, import.meta.url), 'utf8');
  const run = vm.runInThisContext(`(${source}\n)`, { filename: name });
  return test.step(name, async () => {
    const result = await run(page);
    await testInfo.attach(name + '.json', { body: JSON.stringify(result, null, 2), contentType: 'application/json' });
    expect(result.errors ?? []).toEqual([]);
    expect(result.findings ?? []).toEqual([]);
    return result;
  });
}

test.beforeEach(async ({ page, context, baseURL }, testInfo) => {
  page.smokeOrigin = baseURL;
  page.openPlanGroups = () => openPlanGroups(page);
  page.smokeOutputDir = testInfo.outputPath('captures');
  page.exportI18nOutputDir = page.smokeOutputDir;
  await mkdir(page.smokeOutputDir, { recursive: true });
  // Stable fixture dates without pausing loading/animation/debounce timers.
  await page.clock.setFixedTime(new Date('2026-09-13T03:00:00.000Z'));
  // Context guard survives setup's page.unrouteAll(), including unexpected tabs.
  await context.route('**/*', route => new URL(route.request().url()).origin === baseURL
    ? route.continue() : route.abort('blockedbyclient'));
  await context.routeWebSocket(/.*/, socket => socket.close());
  // Establish local storage origin before setup; no app or external code runs yet.
  await page.route('**/*', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Isolated tests</title>' }));
  await page.goto(baseURL);
  await scenario('refactor-smoke-setup.js', page, testInfo);
});

test('generation → save/share/export → profile → account lifecycle', async ({ page }, testInfo) => {
  for (const file of ['refactor-smoke-generation.js', 'refactor-smoke-itinerary.js',
    'refactor-smoke-profile.js', 'refactor-smoke-edge-cases.js']) await scenario(file, page, testInfo);
});

for (const [title, file] of [
  ['account deletion guard and recovery', 'account-deletion-smoke.js'],
  ['password reset request and new password from the email link', 'password-reset-smoke.js'],
  ['image export leaves the live page untouched', 'image-export-isolation-smoke.js'],
  ['image export translations', 'image-export-i18n-smoke.js'],
  ['planner draft restoration', 'planner-draft-smoke.js'],
  ['lodging search dates and hotel application', 'lodging-search-smoke.js'],
  ['planner destination discovery preserves inputs', 'planner-discovery-smoke.js'],
  ['measured route discovery preserves bookings and ignores stale results', 'route-discovery-smoke.js'],
  ['overnight connections and legacy trip editing', 'overnight-planner-smoke.js'],
  ['sparse multi-day visit recovery', 'sparse-day-recovery-smoke.js'],
  ['home recommendations through login and planning', 'home-recommendations-smoke.js'],
  ['saved catalogue places belong to the active traveler and become must-visit stops', 'saved-discovery-smoke.js'],
  ['planner input validation and retry', 'planner-validation-smoke.js'],
  ['reservation and must-visit add buttons reach the final review', 'reservation-entry-smoke.js'],
  ['planner autocomplete dropdown stacking', 'planner-autocomplete-layer-smoke.js'],
  ['four-day measured route quality and flexible visits', 'itinerary-routing-quality-smoke.js'],
  ['measured transit end-time fitting', 'itinerary-end-fit-smoke.js'],
  ['selected place identity persistence', 'selected-place-smoke.js'],
  ['recommended place verification and persistence', 'recommendation-place-smoke.js'],
  ['partial route fitting and immutable saved times', 'time-snapshot-smoke.js'],
  ['selected place replacement and persistence', 'place-replacement-smoke.js'],
  ['verified indoor alternatives preserve the slot until the traveler chooses', 'indoor-alternatives-smoke.js'],
  ['inserted place comes from the place search', 'place-insert-smoke.js'],
  ['opening-hours conflict and unknown information', 'itinerary-hours-smoke.js'],
  ['backtracking suggestion, confirmation and persistence', 'route-order-smoke.js'],
  ['sharing an unsaved draft saves it after one confirm', 'share-before-save-smoke.js'],
  ['visit time editing and earliest-start preservation', 'visit-time-smoke.js'],
  ['private stop notes persist and stay out of shares', 'stop-notes-smoke.js'],
  ['shared source deletion hides content and preserves independent copies', 'shared-deletion-smoke.js'],
  ['measured transit is authoritative over AI prose and fare', 'transit-authority-smoke.js'],
  ['home upcoming trip card for signed-in users', 'upcoming-trip-smoke.js'],
  ['home city search opens the places step and keeps the saved draft', 'home-city-search-smoke.js'],
  ['remaining itinerary replan previews and undoes changes', 'itinerary-replan-smoke.js'],
  ['trip-day departure card follows the next reservation and measured legs', 'departure-card-smoke.js'],
  ['transit cards and the departure card open their leg on the map', 'map-leg-smoke.js'],
  ['phone place list: leg rows and chosen cards focus the map, the glass panel names the next stop', 'phone-cards-smoke.js'],
  ['the result heading is the saved trip name and follows a rename', 'trip-title-smoke.js'],
  ['cards open in read mode and one toggle reveals the edit buttons', 'read-mode-smoke.js'],
  ['visited marks are device-local and skip the next stop', 'visited-stops-smoke.js'],
  ['trip-day rain banner opens indoor alternatives for the affected outdoor stop', 'rain-banner-smoke.js'],
  ['directions open Google Maps outside Korea and the Naver/Kakao popup in Korea', 'intl-directions-smoke.js'],
  ['analytics loads on the web only and sends masked page views', 'analytics-smoke.js'],
]) test(title, async ({ page }, testInfo) => { await scenario(file, page, testInfo); });
