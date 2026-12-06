// The result screen's big title is the saved trip's name. The name saving gives a trip already carries its dates, so the
// date line goes; a name the user chose keeps it. A draft (no name yet) is headed by its city and length.
async page => {
  const view = page.locator('itinerary-view:visible');
  const title = view.locator('#day-title-header .trip-title');
  const dates = view.locator('#day-title-header .trip-dates');
  const day = (n, date) => ({ day: n, date, scheduleItems: [
    { type: 'departure', title: '호텔', location: '호텔', time: '09:00' },
    { type: 'attraction', title: '센소지', location: '센소지', time: '10:00', endTime: '11:00' },
    { type: 'arrival', title: '호텔', location: '호텔', time: '18:00' },
  ] });
  await page.evaluate(plan => window.__smoke.openPlan(plan), {
    request: { destination: { id: 'tokyo' }, date: ['2026-09-13', '2026-09-14'], startTime: '09:00', endTime: '18:00', startLocation: '호텔', endLocation: '호텔' },
    days: [day(1, '2026-09-13'), day(2, '2026-09-14')],
  });
  await title.filter({ hasText: '도쿄 1박 2일' }).waitFor();
  if (await dates.textContent() !== '9월 13일 – 9월 14일') throw Error('A draft lost its date line');

  // Saving names the trip; the heading shows that name at once, without the date line it already carries.
  await view.locator('#save-itinerary-btn').click();
  await page.waitForURL('**/view/smoke1');
  await title.filter({ hasText: '도쿄 · 9월 13일~9월 14일 · 1박 2일' }).waitFor();
  if (await dates.count()) throw Error('The saved name repeats its dates on the line below');

  // Renaming on the trips list reaches the trip page Ionic keeps mounted, before it is shown again.
  await page.evaluate(() => window.navigate('/profile/trips'));
  const card = page.locator('profile-view:visible .trip-card').first();
  await card.locator('.btn-rename').click();
  await card.locator('.rename-input').fill('엄마랑 도쿄');
  await card.locator('.btn-rename-save').click();
  await card.locator('.trip-title').filter({ hasText: '엄마랑 도쿄' }).waitFor();
  const kept = await page.evaluate(() => [...document.querySelectorAll('itinerary-view')]
    .map(element => element.shadowRoot.querySelector('#day-title-header .trip-title')?.textContent));
  if (!kept.includes('엄마랑 도쿄')) throw Error(`The open trip page kept its old name: ${kept}`);
  await page.evaluate(() => window.navigate('/view/smoke1'));
  await title.filter({ hasText: '엄마랑 도쿄' }).waitFor();
  if (await dates.textContent() !== '9월 13일 – 9월 14일') throw Error('A chosen name lost the date line');

  // The name survives a reload, whether the tab's copy or the saved trip opens it.
  await page.reload();
  await title.filter({ hasText: '엄마랑 도쿄' }).waitFor();
  if (await dates.textContent() !== '9월 13일 – 9월 14일') throw Error('The date line is gone after a reload');
  const db = await page.evaluate(() => JSON.parse(sessionStorage.getItem('__smoke_db')).itineraries.smoke1.title);
  if (db !== '엄마랑 도쿄') throw Error(`The rename was not saved: ${db}`);

  // A rename while no trip page exists yet (the tab opened on the trips list) still reaches the tab's copy of the trip.
  await page.goto(page.smokeOrigin + '/profile/trips');
  await card.locator('.btn-rename').click();
  await card.locator('.rename-input').fill('도쿄 가족 여행');
  await card.locator('.btn-rename-save').click();
  await card.locator('.trip-title').filter({ hasText: '도쿄 가족 여행' }).waitFor();
  await page.evaluate(() => window.navigate('/view/smoke1'));
  await title.filter({ hasText: '도쿄 가족 여행' }).waitFor();

  // Without the tab's copy the name comes from the saved trip itself.
  await page.evaluate(() => sessionStorage.removeItem('compasser.itineraries.v1'));
  await page.reload();
  await title.filter({ hasText: '도쿄 가족 여행' }).waitFor();
  if (await dates.textContent() !== '9월 13일 – 9월 14일') throw Error('The saved name lost its date line');
  return { errors: page.smokeErrors, findings: [] };
}
