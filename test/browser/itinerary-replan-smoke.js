async page => {
  await page.evaluate(() => {
    const trip = JSON.parse(sessionStorage.getItem('__smoke_db'));
    const stop = (type, title, time, endTime, index) => ({
      type, title, time, endTime, location: title,
      selectedPlace: { placeId: 'replan-' + index, displayName: title,
        formattedAddress: title + ' 주소', lat: 37 + index * 0.02, lng: 127 },
    });
    trip.itineraries = { replan: { userId: 'smokeOwner', itineraryPlan: { days: [{
      day: 1, date: '2026-09-13', scheduleItems: [
        stop('departure', '호텔', '09:00', '', 0),
        stop('attraction', '박물관', '10:00', '11:00', 1),
        stop('cafe', '카페', '12:20', '13:20', 2),
        stop('AnchorSchedule', '공연', '13:05', '13:15', 3),
        stop('arrival', '역', '15:00', '', 4),
      ],
    }] } } };
    sessionStorage.setItem('__smoke_db', JSON.stringify(trip));
  });
  await page.goto(page.smokeOrigin + '/view/replan');
  const museum = page.locator('itinerary-view .schedule-card').filter({ hasText: '박물관' });
  const cafe = page.locator('itinerary-view .schedule-card').filter({ hasText: '카페' });
  await museum.locator('.visited-btn').click();
  const replan = page.locator('itinerary-view #replan-trip-btn');
  await replan.click();
  const dialog = page.getByRole('alertdialog');
  await dialog.waitFor();
  const preview = await dialog.textContent();
  if (!preview.includes('박물관에서 12:01 출발') || !preview.includes('13:05 공연') || !preview.includes('제외: 카페')) {
    throw Error('Unexpected replan preview: ' + preview);
  }
  await cafe.waitFor({ state: 'visible' });
  await dialog.locator('.confirm-cancel').click();
  await cafe.waitFor({ state: 'visible' });
  await replan.click();
  await dialog.locator('.confirm-ok').click();
  await cafe.waitFor({ state: 'hidden' });
  if (await museum.locator('.visited-btn').getAttribute('aria-pressed') !== 'true') throw Error('Visited mark changed');
  // The replan dropped a visit, so read mode keeps undo on screen (no 편집 toggle needed).
  if (await page.locator('itinerary-view').getAttribute('edit-mode') !== null) throw Error('The trip must still be in read mode');
  await page.locator('itinerary-view #undo-deletion-btn').click();
  await cafe.waitFor({ state: 'visible' });
  // On a phone the 편집 toggle then 남은 일정 맞추기 share one row under the list (a saved trip's 다시 만들기 follows), in DOM order so focus
  // follows the screen, and wrap rather than overflow on 320px.
  // Reopened at phone width; the museum's visited mark is device-local, so the replan button is back.
  for (const width of [375, 320]) {
    await page.setViewportSize({ width, height: 812 });
    await page.goto(page.smokeOrigin + '/view/replan');
    await page.locator('itinerary-view[mobile-summary] #replan-trip-btn').waitFor();
    const row = await page.locator('itinerary-view').evaluate(view => {
      const [edit, replan, rebuild] = ['edit-mode-btn', 'replan-trip-btn', 'rebuild-inline-btn'].map(id => view.shadowRoot.getElementById(id).getBoundingClientRect());
      const box = view.shadowRoot.getElementById('results-content').getBoundingClientRect();
      return { sameRow: Math.abs(edit.top - replan.top) < 1 && replan.left > edit.right, inside: Math.max(replan.right, rebuild.right) <= box.right + 0.5,
        heights: [edit.height, replan.height] };
    });
    if (!row.sameRow || !row.inside || row.heights.some(h => Math.round(h) < 44)) throw Error(`Edit and replan row at ${width}px: ` + JSON.stringify(row));
  }
  return { errors: page.smokeErrors };
}
