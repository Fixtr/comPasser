async page => {
  // The harness clock is 2026-09-13 12:00 in Seoul.
  await page.evaluate(() => {
    const trip = JSON.parse(sessionStorage.getItem('__smoke_db'));
    const stop = (type, title, time, endTime, index) => ({
      type, title, time, endTime, location: title,
      selectedPlace: { placeId: 'depart-' + index, displayName: title,
        formattedAddress: title + ' 주소', lat: 37 + index * 0.02, lng: 127 },
    });
    const days = date => [{ day: 1, date, scheduleItems: [
      stop('departure', '호텔', '09:00', '', 0),
      stop('attraction', '<b>해변</b>', '10:00', '11:00', 1),
      stop('AnchorSchedule', '해변열차 탑승', '14:00', '14:40', 2),
      stop('cafe', '카페', '15:30', '16:30', 3),
      stop('arrival', '역', '18:00', '', 4),
    ] }];
    trip.itineraries = {
      depart: { userId: 'smokeOwner', itineraryPlan: { days: days('2026-09-13') } },
      later: { userId: 'smokeOwner', itineraryPlan: { days: days('2026-09-14') } },
    };
    sessionStorage.setItem('__smoke_db', JSON.stringify(trip));
  });
  const card = page.locator('itinerary-view #departure-card').filter({ visible: true });
  const text = async () => (await card.innerText()).replace(/\s+/g, ' ').trim();
  const expectCard = async expected => card.filter({ hasText: expected }).waitFor({ timeout: 5000 })
    .catch(async () => { throw Error(`Expected "${expected}", got: ${await text().catch(() => 'no card')}`); });
  const legs = minutes => page.evaluate(minutes => {
    const view = document.querySelector('itinerary-view');
    window.dispatchEvent(new CustomEvent('transit-info-ready', { detail: { context: view._mapRequest,
      routes: minutes === null ? [] : [10, minutes, 10, 10].map((durationMinutes, fromIndex) =>
        ({ fromIndex, toIndex: fromIndex + 1, durationMinutes, displayMinutes: durationMinutes, mode: 'WALKING' })) } }));
  }, minutes);
  const stops = page.locator('itinerary-view .schedule-card');

  await page.goto(page.smokeOrigin + '/view/depart');
  await stops.filter({ hasText: '카페' }).waitFor();
  await page.evaluate(() => { window.__events = []; window.gtag = (...args) => { window.__events.push(args); }; });
  await legs(18);
  await expectCard('13:32 출발');
  const ok = await text();
  if (ok !== '14:00 해변열차 탑승 13:32 출발 <b>해변</b>에서 도보 18분 · 10분 전 도착') throw Error(`Unexpected card: ${ok}`);
  if (await page.locator('itinerary-view #departure-card b').count()) throw Error('Stop title became markup');
  if (await card.getAttribute('aria-label') !== '출발 안내') throw Error('The card has no accessible name');

  // The text names the mode the map measured, as the transit rows word it; an unknown mode keeps "이동".
  const leg = route => page.evaluate(route => {
    const view = document.querySelector('itinerary-view');
    window.dispatchEvent(new CustomEvent('transit-info-ready', { detail: { context: view._mapRequest,
      routes: [{ fromIndex: 1, toIndex: 2, durationMinutes: 18, displayMinutes: 18, ...route }] } }));
  }, route);
  for (const [route, wording] of [
    [{ mode: 'TRANSIT', vehicleType: 'BUS', lineName: '142' }, '<b>해변</b>에서 142번 버스 18분 · 10분 전 도착'],
    [{ mode: 'TRANSIT', vehicleType: 'SUBWAY', lineName: '2호선' }, '<b>해변</b>에서 2호선 18분 · 10분 전 도착'],
    [{ mode: 'TRANSIT', vehicleType: 'BUS' }, '<b>해변</b>에서 버스 18분 · 10분 전 도착'],
    [{ mode: 'TRANSIT' }, '<b>해변</b>에서 대중교통 18분 · 10분 전 도착'],
    [{ mode: 'WALKING', estimated: true }, '<b>해변</b>에서 도보 약 18분 (직선거리 추정) · 10분 전 도착'],
    [{}, '<b>해변</b>에서 이동 18분 · 10분 전 도착'],
  ]) {
    await leg(route);
    await expectCard(wording);
  }
  await legs(18);
  await expectCard('도보 18분');

  // Nothing is tapped: coming back to the screen at 13:40 is enough to change the advice.
  await page.clock.setFixedTime(new Date('2026-09-13T04:40:00.000Z'));
  await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')));
  await expectCard('지금 출발하세요');
  await expectCard('여유 2분');
  await page.clock.setFixedTime(new Date('2026-09-13T03:00:00.000Z'));
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expectCard('13:32 출발');

  // 12:00 + 115 min is past the 13:50 leave time but still reaches the 14:00 reservation.
  await legs(115);
  await expectCard('지금 출발하세요');
  await expectCard('여유 5분');
  await legs(130);
  await expectCard('지금 출발해도 14:00에 늦어요');
  await expectCard('남은 일정 맞추기');
  if (!await page.locator('itinerary-view #replan-trip-btn').isVisible()) throw Error('The late card points at a hidden button');

  await legs(null);
  await expectCard('이동시간 확인 필요');
  if (/\d{2}:\d{2} 출발/.test(await text())) throw Error('Leave time shown without a measured leg');

  // A visited reservation leaves no booking: the card names the next visit, once.
  await stops.filter({ hasText: '해변열차 탑승' }).locator('.visited-btn').click();
  await expectCard('다음 방문');
  await expectCard('15:30 카페');
  // 스펙 9: one event per state change with the state only, however often the card was refreshed in between.
  const states = await page.evaluate(() => JSON.stringify(window.__events.filter(args => args[1] === 'departure_card_shown').map(args => args[2])));
  if (states !== JSON.stringify(['ok', 'go', 'ok', 'go', 'late', 'unknown', 'next'].map(state => ({ state })))) throw Error('departure_card_shown tracking wrong: ' + states);
  // Phone (디자인 C): the advice moves into the card the booking is reached from (card 2), and the separate card hides.
  const phoneView = page.locator('ion-modal itinerary-view');
  const inCard = phoneView.locator('#timeline-container > .timeline-item').nth(1).locator('.card-departure');
  await page.setViewportSize({ width: 375, height: 812 });
  await page.reload();
  await phoneView.locator('.schedule-card').filter({ hasText: '카페' }).waitFor({ state: 'attached' });
  await page.evaluate(() => {
    const view = document.querySelector('ion-modal itinerary-view');
    window.dispatchEvent(new CustomEvent('transit-info-ready', { detail: { context: view._mapRequest,
      routes: [10, 18, 10, 10].map((durationMinutes, fromIndex) => ({ fromIndex, toIndex: fromIndex + 1, durationMinutes, displayMinutes: durationMinutes, mode: 'WALKING' })) } }));
  });
  // The booking is still marked visited from above: only the next visit is left, which the cards already show.
  await page.waitForTimeout(300);
  if (await phoneView.locator('.card-departure').count() || await phoneView.locator('#departure-card').isVisible()) throw Error('Next visit repeated on the phone');
  const booking = phoneView.locator('#timeline-container > .timeline-item').nth(2).locator('.visited-btn');
  await booking.evaluate(button => button.click());
  await inCard.filter({ hasText: '13:32 출발' }).waitFor({ state: 'attached', timeout: 5000 });
  const lines = await inCard.evaluate(box => [...box.children].map(line => {
    const style = getComputedStyle(line);
    return { tag: line.tagName, text: line.textContent, size: parseFloat(style.fontSize), color: style.color };
  }));
  // The leave time is the headline (the card title's 1.25rem), the travel and spare time the small line under it.
  if (JSON.stringify(lines.map(line => [line.tag, line.text])) !== JSON.stringify([['STRONG', '13:32 출발'], ['SPAN', '<b>해변</b>에서 도보 18분 · 10분 전 도착']])) throw Error('Phone advice lines wrong: ' + JSON.stringify(lines));
  if (!(lines[1].size < lines[0].size)) throw Error('Leave time is not the headline: ' + JSON.stringify(lines));
  if (await phoneView.locator('.card-departure b').count()) throw Error('Stop title became markup in the card');
  if (await phoneView.locator('.card-departure').count() !== 1 || await phoneView.locator('#departure-card').isVisible()) throw Error('Advice shown twice on the phone');
  await page.setViewportSize({ width: 1280, height: 720 });

  // Another day's trip shows no card.
  await page.goto(page.smokeOrigin + '/view/later');
  await stops.filter({ hasText: '카페' }).waitFor();
  await legs(18);
  await page.waitForTimeout(400);
  if (await card.count()) throw Error('Card shown on a day that is not today');
  return { errors: page.smokeErrors, findings: [] };
}
