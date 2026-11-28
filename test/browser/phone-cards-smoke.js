// 디자인 C: on a phone the day is a row of place cards. Showing card N focuses the map on leg N → N+1 (no route
// request), the card names that leg in one line that opens directions, and trip-day advice sits in the card it leaves from.
async page => {
  // The harness clock is 2026-09-13 12:00 in Seoul: the next stop is the 14:00 booking (card 3 of 5), so the row opens on
  // the card that leads there (card 2): its line, its departure advice and the map's leg all go to the booking.
  await page.setViewportSize({ width: 375, height: 812 });
  // A saved trip: a fresh draft re-plans on measured legs and asks the map again.
  await page.evaluate(() => {
    const db = JSON.parse(sessionStorage.getItem('__smoke_db'));
    db.itineraries = { ...db.itineraries, cards: { userId: 'smokeOwner', itineraryPlan: { days: [{ day: 1, date: '2026-09-13', scheduleItems: [
      { type: 'departure', title: '호텔', time: '09:00', location: '호텔' },
      { type: 'attraction', title: '해변', time: '10:00', endTime: '11:00', location: '해변' },
      { type: 'AnchorSchedule', title: '공연', time: '14:00', endTime: '14:40', location: '공연장' },
      { type: 'cafe', title: '카페', time: '15:30', endTime: '16:30', location: '공연장 카페' },
      { type: 'arrival', title: '역', time: '18:00', location: '역' },
    ] }, { day: 2, date: '2026-09-14', scheduleItems: [
      { type: 'departure', title: '호텔', time: '09:00', location: '호텔' },
      { type: 'attraction', title: '시장', time: '10:00', endTime: '11:00', location: '시장' },
      { type: 'arrival', title: '역', time: '18:00', location: '역' },
    ] }] } } };
    sessionStorage.setItem('__smoke_db', JSON.stringify(db));
  });
  await page.addInitScript(() => {
    window.__stops = [];
    window.__legs = [];
    window.__events = []; window.gtag = (...args) => { window.__events.push(args); };
    window.addEventListener('show-map-stop', event => window.__stops.push(event.detail.index));
    window.addEventListener('show-map-leg', event => window.__legs.push(event.detail.fromIndex));
  });
  await page.goto(page.smokeOrigin + '/view/cards');
  const root = page.locator('ion-modal itinerary-view');
  const cards = root.locator('#timeline-container > .timeline-item');
  const count = root.locator('#card-count');
  const prev = root.locator('#card-prev');
  const next = root.locator('#card-next');
  const stops = () => page.evaluate(() => (window.__stops || []).splice(0).join());
  const waitFor = async (check, what) => {
    for (let tries = 0; tries < 100; tries++) { if (await check()) return; await page.waitForTimeout(50); }
    throw Error(what);
  };
  const shownCard = () => root.locator('#timeline-container').evaluate(container => {
    const items = [...container.querySelectorAll(':scope > .timeline-item')];
    return items.findIndex(item => Math.abs(item.offsetLeft - container.scrollLeft) < 2);
  });
  await cards.nth(4).waitFor({ state: 'attached' });
  await waitFor(async () => await count.textContent() === '2 / 5 · 해변', 'The day does not open on the way to the next stop: ' + await count.textContent());
  await waitFor(async () => await shownCard() === 1, 'The opening card is not on screen');
  if (await stops() !== '1') throw Error('The map was not asked for the shown card');

  // One row of cards, one shown at a time, no timeline rail, no per-leg rows between cards.
  const layout = await root.locator('#timeline-container').evaluate(container => ({
    row: getComputedStyle(container).flexDirection, snap: getComputedStyle(container).scrollSnapType,
    width: container.querySelector('.timeline-item').getBoundingClientRect().width, own: container.getBoundingClientRect().width,
    region: [container.getAttribute('role'), container.getAttribute('aria-roledescription'), container.getAttribute('aria-label')].join('|'),
    slides: [...container.querySelectorAll(':scope > .timeline-item')].map(item => item.getAttribute('aria-label')).join(','),
  }));
  if (layout.row !== 'row' || !layout.snap.startsWith('x') || Math.abs(layout.width - layout.own) > 1) throw Error('Cards are not a one-at-a-time row: ' + JSON.stringify(layout));
  if (layout.region !== 'region|캐러셀|일정 카드' || layout.slides !== '1 / 5,2 / 5,3 / 5,4 / 5,5 / 5') throw Error('Carousel is not labelled: ' + JSON.stringify(layout));
  if (await root.locator('#next-stop').count()) throw Error('The next-stop panel is still on the page');
  if (await root.locator('#card-count').getAttribute('aria-live') !== 'polite') throw Error('The card count is not announced');

  // The map measured the legs: 3 → 4 is one place, so card 4 names no leg; the last card has none either.
  await page.evaluate(() => {
    const view = document.querySelector('ion-modal itinerary-view');
    window.dispatchEvent(new CustomEvent('transit-info-ready', { detail: { context: view._mapRequest, routes: [0, 1, 2, 3].map(fromIndex => fromIndex === 3
      ? { fromIndex, toIndex: 4, durationMinutes: 0, mode: 'SAME_PLACE', samePlace: true, steps: [] }
      : { fromIndex, toIndex: fromIndex + 1, durationMinutes: 18, displayMinutes: 18, mode: fromIndex === 2 ? 'TRANSIT' : 'WALKING', vehicleType: 'BUS', lineName: '18', steps: [] }) } }));
  });
  const line = index => cards.nth(index).locator('.card-next-leg');
  await waitFor(async () => await line(1).count() === 1, 'No next-leg line on card 2');
  const lines = await Promise.all([0, 1, 2, 3, 4].map(async index => await line(index).count() ? line(index).textContent() : ''));
  if (lines.join('|') !== '다음: 도보 18분 → 해변|다음: 도보 18분 → 공연|다음: 18번 버스 18분 → 카페||') throw Error('Next-leg lines wrong: ' + lines.join('|'));
  if (await line(2).getAttribute('aria-label') !== '다음: 18번 버스 18분 → 카페 · 길찾기') throw Error('The next-leg line does not say it opens directions');
  // Trip-day advice for the 14:00 booking sits in the card it is reached from (card 2), and nowhere else.
  await waitFor(async () => (await cards.nth(1).locator('.card-departure').count()) === 1, 'No departure advice in the card before the booking');
  const advice = (await cards.nth(1).locator('.card-departure').innerText()).replace(/\s+/g, ' ');
  if (!advice.includes('13:32 출발') || !advice.includes('10분 전 도착')) throw Error('Departure advice wrong: ' + advice);
  if (await root.locator('.card-departure').count() !== 1 || await root.locator('#departure-card').isVisible()) throw Error('Departure advice shown twice');

  // Buttons: 44px, named, disabled at the ends; pressing one moves the row and the map, never Directions.
  for (const [button, label] of [[prev, '이전 장소'], [next, '다음 장소']]) {
    const box = await button.boundingBox();
    if (!box || box.width < 44 || box.height < 44) throw Error(label + ' is smaller than 44px');
    if (await button.getAttribute('aria-label') !== label) throw Error('Unnamed carousel button: ' + label);
  }
  await prev.click();
  await waitFor(async () => await shownCard() === 0, 'Previous did not show card 1');
  if (!await prev.isDisabled()) throw Error('Previous is enabled on the first card');
  if (!await next.evaluate(button => button.getRootNode().activeElement === button)) throw Error('Focus was left on the disabled button');
  if (await stops() !== '0') throw Error('The map did not follow the buttons');
  // Arrow keys move one card at a time from inside the row.
  await cards.nth(0).locator('.schedule-card').evaluate(card => card.closest('#timeline-container').focus());
  await page.keyboard.press('ArrowRight');
  await waitFor(async () => await shownCard() === 1, 'ArrowRight did not show the next card');
  // A swipe is a scroll that snaps: the map follows once the row settles.
  await root.locator('#timeline-container').evaluate(container => { container.scrollTo({ left: container.querySelectorAll(':scope > .timeline-item')[4].offsetLeft }); });
  await waitFor(async () => await count.textContent() === '5 / 5 · 역', 'A swipe did not update the count');
  if (!await next.isDisabled()) throw Error('Next is enabled on the last card');
  if (await stops() !== '1,4') throw Error('The map did not follow the keys and the swipe: ');
  const tracked = await page.evaluate(() => window.__events.filter(args => args[1] === 'leg_focus_open').length);
  if (tracked || await page.evaluate(() => window.__legs.length)) throw Error('Browsing cards counted as opening a leg');

  // Tapping the line opens directions to the next stop (no request data: the Naver/Kakao popup).
  await prev.click();
  await prev.click();
  await waitFor(async () => await shownCard() === 2, 'Could not go back to card 3');
  await line(2).click();
  const popup = page.locator('#nav-popup-global');
  await popup.waitFor({ state: 'visible' });
  if (await popup.getAttribute('aria-label') !== '공연장 카페 길찾기') throw Error('Directions opened for the wrong stop: ' + await popup.getAttribute('aria-label'));
  await popup.locator('.popup-close').click();

  // Drag the sheet up: the day becomes a compact list of real buttons (time, name, booking badge), one per card.
  const sheet = page.locator('ion-modal.ionic-result-sheet');
  const breakpoint = () => sheet.evaluate(modal => modal.getCurrentBreakpoint());
  await sheet.evaluate(modal => modal.setCurrentBreakpoint(1));
  await waitFor(async () => await root.evaluate(view => view.hasAttribute('sheet-list')), 'The full sheet did not switch the view to the list');
  const rows = root.locator('#timeline-container .card-row');
  await waitFor(async () => await rows.first().isVisible(), 'The list rows are not shown');
  const listed = await rows.evaluateAll(buttons => buttons.map(button => [button.tagName, button.textContent.replace(/\s+/g, ' ').trim(), button.getAttribute('aria-current') || '']));
  if (JSON.stringify(listed) !== JSON.stringify([['BUTTON', '09:00 호텔', ''], ['BUTTON', '10:00 해변', ''], ['BUTTON', '14:00 공연 확정', 'true'], ['BUTTON', '15:30 카페', ''], ['BUTTON', '18:00 역', '']]))
    throw Error('List rows wrong: ' + JSON.stringify(listed));
  for (const hidden of ['#card-nav', '.schedule-card', '.card-next-leg']) {
    if (await root.locator(hidden).first().isVisible()) throw Error(hidden + ' still shows in the list');
  }
  if ((await rows.nth(1).boundingBox()).height < 44) throw Error('List rows are shorter than 44px');
  if (await root.locator('.insert-slot').first().isVisible()) throw Error('Read mode shows insert slots in the list');
  // Edit mode: places can be added between stops from the list (the cards have no room for it).
  await root.locator('#edit-mode-btn').evaluate(button => button.click());
  await waitFor(async () => await root.locator('.insert-slot-btn').first().isVisible(), 'Edit mode shows no insert slots in the list');
  await root.locator('#edit-mode-btn').evaluate(button => button.click());
  // A row tap returns to its card: the sheet comes down to the card height and the map opens that card's leg.
  await page.evaluate(() => { window.__events.length = 0; window.__stops.length = 0; });
  await rows.nth(1).click();
  await waitFor(async () => await breakpoint() === 0.45, 'A row tap did not bring the sheet down to the card');
  await waitFor(async () => !await root.evaluate(view => view.hasAttribute('sheet-list')), 'The card height kept the list');
  await waitFor(async () => await shownCard() === 1, 'A row tap did not show its card: ' + await shownCard());
  await waitFor(async () => await count.textContent() === '2 / 5 · 해변', 'The count did not follow the row');
  if (await stops() !== '1') throw Error('The map did not follow the row');
  // The tapped row hides with the list: focus moves to the card row instead of falling to the page.
  await waitFor(async () => await root.evaluate(view => view.shadowRoot.activeElement?.id) === 'timeline-container', 'Focus was lost after the row tap');
  // An explicit pick counts once as opening a leg from the card screen; swipes never do.
  const picked = await page.evaluate(() => JSON.stringify(window.__events.filter(args => args[1] === 'leg_focus_open').map(args => args[2])));
  if (picked !== JSON.stringify([{ opened_from: 'card' }])) throw Error('Row tap tracking wrong: ' + picked);
  // Times the map moved in place (no re-render) show in the list too; re-tapping the shown card's row re-aims the map.
  await sheet.evaluate(modal => modal.setCurrentBreakpoint(1));
  await page.evaluate(() => {
    const view = document.querySelector('ion-modal itinerary-view');
    view.currentItinerary.days[0].scheduleItems[1].time = '10:25';
    window.dispatchEvent(new CustomEvent('transit-info-ready', { detail: { context: view._mapRequest, routes: view.lastTransitRoutes } }));
  });
  await waitFor(async () => (await rows.nth(1).textContent()).includes('10:25'), 'The list kept the old time: ' + await rows.nth(1).textContent());
  await page.evaluate(() => { window.__stops.length = 0; });
  await rows.nth(1).click();
  await waitFor(async () => await stops() === '1', 'Re-tapping the shown card did not re-aim the map');
  await waitFor(async () => await breakpoint() === 0.45 && !await root.evaluate(view => view.hasAttribute('sheet-list')), 'The re-tap did not bring the sheet down');
  // A row of a card with no leg out (the last stop) opens nothing.
  await sheet.evaluate(modal => modal.setCurrentBreakpoint(1));
  await waitFor(async () => await rows.nth(4).isVisible(), 'List did not come back');
  await page.evaluate(() => { window.__events.length = 0; });
  await rows.nth(4).click();
  await waitFor(async () => await shownCard() === 4, 'The last row did not show its card');
  if (await page.evaluate(() => window.__events.filter(args => args[1] === 'leg_focus_open').length)) throw Error('A stop with no leg counted as opening one');
  await prev.click();
  await prev.click();
  await waitFor(async () => await shownCard() === 2, 'Could not go back to card 3 after the list');

  // English: the buttons and the line follow the language without a new map request.
  await page.evaluate(async () => (await import('/src/utils/i18n.js')).setLang('en'));
  await waitFor(async () => await prev.getAttribute('aria-label') === 'Previous stop', 'Carousel buttons kept Korean');
  await page.evaluate(async () => (await import('/src/utils/i18n.js')).setLang('ko'));

  // Another day starts at its first card (not the trip day).
  await root.locator('.day-tab-btn').nth(1).click();
  await waitFor(async () => await count.textContent() === '1 / 3 · 호텔', 'Day 2 did not start at its first card: ' + await count.textContent());
  await waitFor(async () => await shownCard() === 0, 'Day 2 row was left scrolled');

  // A visited booking is skipped: reopening the trip day starts at the next unvisited stop (카페, card 4).
  await root.locator('.day-tab-btn').nth(0).click();
  await cards.nth(2).locator('.visited-btn').evaluate(button => button.click());
  await page.reload();
  await waitFor(async () => await count.textContent() === '3 / 5 · 공연', 'The day did not skip the visited stop: ' + await count.textContent());
  // Every stop's time has passed: the day opens on its last card.
  await page.clock.setFixedTime(new Date('2026-09-13T10:00:00.000Z'));
  await page.reload();
  await waitFor(async () => await count.textContent() === '5 / 5 · 역', 'A finished trip day did not open on the last card: ' + await count.textContent());
  await page.clock.setFixedTime(new Date('2026-09-13T03:00:00.000Z'));

  // Desktop is unchanged: a vertical timeline with no carousel controls or lines.
  await page.setViewportSize({ width: 1280, height: 900 });
  const desktop = page.locator('.ionic-desktop-schedule itinerary-view');
  await desktop.locator('#timeline-container > .timeline-item').first().waitFor();
  const flat = await desktop.locator('#timeline-container').evaluate(container => [getComputedStyle(container).flexDirection, container.getAttribute('role'), container.querySelectorAll('.card-next-leg, .card-departure').length].join());
  if (flat !== 'column,,0' || await desktop.locator('#card-nav').isVisible()) throw Error('Desktop timeline changed: ' + flat);
  return { errors: page.smokeErrors, findings: [] };
}
