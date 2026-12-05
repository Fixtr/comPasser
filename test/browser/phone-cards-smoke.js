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
      { type: 'attraction', title: '해변', time: '10:00', endTime: '11:00', location: '해운대 해변', stopId: 'beach', practicalInfo: { estimatedCost: '입장료 3,000원', localTip: '오전이 한산해요' } },
      { type: 'AnchorSchedule', title: '공연', time: '14:00', endTime: '14:40', location: '공연장' },
      { type: 'cafe', title: '카페', time: '15:30', endTime: '16:30', location: '공연장 카페',
        selectedPlace: { placeId: 'cafe-hours', displayName: '카페', formattedAddress: '공연장 카페', lat: 37.5, lng: 127 } },
      { type: 'arrival', title: '역', time: '18:00', location: '역' },
    ] }, { day: 2, date: '2026-09-14', scheduleItems: [
      { type: 'departure', title: '호텔', time: '09:00', location: '호텔' },
      { type: 'attraction', title: '시장', time: '10:00', endTime: '11:00', location: '시장' },
      { type: 'arrival', title: '역', time: '18:00', location: '역' },
    ] }] }, stopNotes: { beach: { text: '수영복 챙기기', url: '' } } } };
    sessionStorage.setItem('__smoke_db', JSON.stringify(db));
  });
  await page.addInitScript(() => {
    // The cafe closes at noon on this Sunday: its 15:30 visit is an hours problem.
    window.__hoursFixtures = { 'cafe-hours': { utcOffsetMinutes: 540, regularOpeningHours: { periods: [{ open: { day: 0, hour: 9, minute: 0 }, close: { day: 0, hour: 12, minute: 0 } }] } } };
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

  // Slim card: time, name, a description line, status chips, booking badge, next leg, advice and a details button; an hours problem
  // only when there is one; a private note as a marker. Everything else waits in the details. These fixtures have no description.
  // A 1px visually-hidden node (the hours sentence kept for screen readers) is not a visible part.
  const parts = index => cards.nth(index).locator('.schedule-card > *').evaluateAll(nodes => nodes
    .filter(node => getComputedStyle(node).display !== 'none' && node.getBoundingClientRect().width > 1).map(node => node.className.split(' ')[0]).sort().join());
  await waitFor(async () => await parts(1) === 'card-departure,card-detail-btn,card-next-leg,schedule-title-row,stop-chips,stop-note-label', 'Card 2 is not slim: ' + await parts(1));
  if (await cards.nth(1).locator('.stop-note-label').textContent() !== '개인 메모') throw Error('The note marker has no words');
  // The note marker is a pill, not a bar across the stacked card.
  const [noteBox, slimBox] = await Promise.all([cards.nth(1).locator('.stop-note-label'), cards.nth(1).locator('.schedule-card')].map(part => part.boundingBox()));
  if (noteBox.width > slimBox.width / 2) throw Error('The note pill stretches across the card: ' + noteBox.width);
  // No hours to look up: a grey chip instead of the sentence, and the sentence stays for screen readers (not display: none).
  if (!await cards.nth(1).locator('.stop-chip-hours-unknown').isVisible()) throw Error('The unknown-hours chip is missing');
  if (await cards.nth(1).locator('.visit-hours').evaluate(node => getComputedStyle(node).display === 'none' || !node.textContent)) throw Error('The hours sentence left the accessibility tree');
  // A long description is cut with an ellipsis inside the card; it never widens the card past its track.
  const widths = await cards.nth(1).evaluate(item => {
    const card = item.querySelector('.schedule-card');
    const desc = card.querySelector('.schedule-title-row').insertAdjacentElement('afterend', Object.assign(document.createElement('p'), { className: 'stop-desc', textContent: '글리코 사인과 타코야키 골목을 걸으며 강변 야경까지 천천히 즐기는 저녁 산책 코스예요' }));
    const result = { card: card.getBoundingClientRect().width, item: item.getBoundingClientRect().width, cut: desc.scrollWidth > desc.clientWidth };
    desc.remove();
    return result;
  });
  if (widths.card > widths.item + 0.5 || !widths.cut) throw Error('A long description widens the card: ' + JSON.stringify(widths));
  // One start time, and the stay as a chip instead of an end time.
  if (await cards.nth(1).locator('.time-badge').textContent() !== '10:00' || await cards.nth(1).locator('.stop-chip-stay').textContent() !== '1시간 체류') throw Error('The card does not show one time and a stay chip');
  await waitFor(async () => await parts(3) === 'card-detail-btn,schedule-title-row,stop-chips,visit-hours', 'The hours problem is not on card 4: ' + await parts(3));
  if (await cards.nth(3).locator('.visit-hours').getAttribute('data-status') !== 'closed' && await cards.nth(3).locator('.visit-hours').getAttribute('data-status') !== 'conflict') throw Error('Card 4 shows hours that are fine');
  // The booking card also says how its arrival stands (spare or late minutes, from the measured leg).
  await waitFor(async () => await parts(2) === 'card-detail-btn,card-next-leg,fixed-slack,schedule-title-row,stop-chips', 'Card 3 shows other than its essentials: ' + await parts(2));
  const detailButton = cards.nth(1).locator('.card-detail-btn');
  if (await detailButton.getAttribute('aria-label') !== '해변 자세히' || (await detailButton.boundingBox()).height < 44) throw Error('The details button is unnamed or small');

  // Tapping the card opens its details as a modal dialog over the sheet, with the rest of the stop.
  const dialog = page.getByRole('dialog', { name: '해변', exact: true });
  await cards.nth(1).locator('.schedule-title').click();
  await dialog.waitFor();
  for (const part of ['.visited-btn', '.schedule-meta', '.schedule-details', '.nav-btn', '.stop-note-text']) {
    if (!await dialog.locator(part).first().isVisible()) throw Error(part + ' is missing from the details');
  }
  if (await dialog.locator('.stop-note-text').textContent() !== '수영복 챙기기') throw Error('The note text is not in the details');
  if (await dialog.locator('.card-next-leg, .card-departure, .card-detail-btn').count()) throw Error('Card-only lines were copied into the details');
  if (await stops()) throw Error('Opening the details moved the map');
  const close = dialog.getByRole('button', { name: '닫기' });
  if ((await close.boundingBox()).height < 44) throw Error('The close button is smaller than 44px');
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  await waitFor(async () => await detailButton.evaluate(button => button.getRootNode().activeElement === button), 'Focus did not return to the card');
  // Rows with no new data are dropped: the hotel has no stay length, and its location only repeats its name.
  await cards.nth(0).locator('.card-detail-btn').evaluate(button => button.click());
  const hotel = page.getByRole('dialog', { name: '호텔', exact: true });
  await hotel.waitFor();
  if (await hotel.locator('.meta-item').count() !== 0) throw Error('An empty stay row or a repeated name is shown in the details');
  await hotel.getByRole('button', { name: '닫기' }).click();
  await hotel.waitFor({ state: 'hidden' });
  // The visited toggle in the details does what the card's did: the card dims and the booking's advice goes.
  await cards.nth(2).locator('.card-detail-btn').evaluate(button => button.click());
  const booking = page.getByRole('dialog', { name: '공연', exact: true });
  await booking.locator('.visited-btn').click();
  await waitFor(async () => await cards.nth(2).locator('.schedule-card').getAttribute('data-visited') === 'true', 'The card did not take the visited mark');
  await waitFor(async () => !await root.locator('.card-departure').count(), 'Advice for a visited booking stayed');
  await booking.locator('.visited-btn').click();
  await waitFor(async () => await root.locator('.card-departure').count() === 1, 'Advice did not come back');
  // Edit mode: the stop's edit buttons are in the details, and an editor opens inside them.
  await booking.getByRole('button', { name: '닫기' }).click();
  await root.locator('#edit-mode-btn').evaluate(button => button.click());
  await cards.nth(1).locator('.card-detail-btn').evaluate(button => button.click());
  if (await cards.nth(1).locator('.item-edit-btn').first().isVisible()) throw Error('Edit buttons show on the slim card');
  await dialog.locator('.visit-time-btn').click();
  await dialog.locator('.visit-time-editor').waitFor();
  await dialog.locator('.visit-time-editor button[type="button"]').click();
  // A private note saved in the details shows on the card once they close.
  await dialog.locator('.stop-note-btn').click();
  await dialog.locator('.stop-note-editor textarea:not([disabled])').fill('수영복과 수건');
  await dialog.locator('.stop-note-editor button[type="submit"]').click();
  await dialog.locator('.stop-note-text').filter({ hasText: '수영복과 수건' }).waitFor();
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  await waitFor(async () => (await cards.nth(1).locator('.stop-note-label').isVisible()) && (await cards.nth(1).locator('.stop-note-text').textContent()) === '수영복과 수건', 'The note saved in the details did not reach the card');
  await root.locator('#edit-mode-btn').evaluate(button => button.click());
  // 길찾기 in the details: the popup is usable (not stuck behind the modal) and points at the shown card.
  await cards.nth(1).locator('.card-detail-btn').click();
  await dialog.locator('.nav-btn').click();
  await dialog.waitFor({ state: 'hidden' });
  const navPopup = page.locator('#nav-popup-global');
  await navPopup.waitFor({ state: 'visible' });
  await navPopup.locator('.popup-close').click();
  await navPopup.waitFor({ state: 'detached' });
  // Indoor alternatives (the rain banner's action) open in the stop's details, not inside the slim card.
  // (Leaving edit mode re-renders the day; ask once the cafe's card is back.)
  await waitFor(() => root.evaluate(view => {
    const card = view.shadowRoot.querySelectorAll('#timeline-container .schedule-card')[3];
    if (card) view.openReplacement(card, 3, true);
    return Boolean(card);
  }), 'The cafe card did not come back after the re-render');
  const cafe = page.getByRole('dialog', { name: '카페', exact: true });
  await cafe.locator('.place-replacement').waitFor();
  // A re-render while the details are open (a language switch re-renders the day and looks the hours up again):
  // the details stay on the stop and their hours follow the new lookup instead of freezing at '확인 중'.
  await page.evaluate(async () => (await import('/src/utils/i18n.js')).setLang('en'));
  await waitFor(async () => /closed|conflict/.test(await cafe.locator('.visit-hours').getAttribute('data-status')) && !(await cafe.locator('.visit-hours').textContent()).includes('확인'), 'The details kept stale hours: ' + await cafe.locator('.visit-hours').textContent());
  await page.evaluate(async () => (await import('/src/utils/i18n.js')).setLang('ko'));
  await waitFor(async () => await cards.count() === 5 && await count.textContent() === '4 / 5 · 카페', 'The day did not come back after the language switch');
  await page.keyboard.press('Escape');
  await cafe.waitFor({ state: 'hidden' });
  // A scrollend left over from an earlier scroll (slow CI delivers it late) must not pull the shown card back
  // while a button press is still scrolling: fired in the same task as the click, the row has not moved yet.
  await prev.evaluate(button => {
    button.click();
    button.getRootNode().getElementById('timeline-container').dispatchEvent(new Event('scrollend'));
  });
  await prev.click();
  await waitFor(async () => await shownCard() === 1, 'Could not return to card 2');

  // Notices fold into one line above the card; the line opens them.
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('transit-unavailable', { detail: { context: document.querySelector('ion-modal itinerary-view')._mapRequest } })));
  const noticeLine = root.locator('#notice-line');
  await waitFor(async () => await noticeLine.isVisible(), 'No notice line');
  // The conclusion comes first, so the folded line still says it; it starts with ⓘ like the desktop notice, not a select's ▾.
  if (!(await noticeLine.textContent()).startsWith('ⓘ대중교통 시간은 AI 추정치예요.') || await root.locator('#transit-notice').isVisible()) throw Error('The notice is not folded into one line: ' + await noticeLine.textContent());
  if (await noticeLine.evaluate(line => getComputedStyle(line, '::after').content) !== 'none') throw Error('The notice line still ends in a select arrow');
  const [lineBox, navBox, tabsBox, rowBox] = await Promise.all(['#notice-line', '#card-nav', '#day-tabs-container', '#timeline-container'].map(part => root.locator(part).boundingBox()));
  if (lineBox.height < 44 || lineBox.height > 60 || lineBox.y + lineBox.height > rowBox.y) throw Error('The notice line is not one line above the card: ' + JSON.stringify(lineBox));
  // The pager sits at the right of the day tabs (no row of its own), and the shown card's time is inside the card, above its title.
  if (navBox.y + navBox.height > lineBox.y || Math.abs((navBox.y + navBox.height / 2) - (tabsBox.y + tabsBox.height / 2)) > 4 || navBox.x < tabsBox.x + tabsBox.width) throw Error('The pager is not beside the day tabs: ' + JSON.stringify({ navBox, tabsBox }));
  const shownItem = cards.nth(1);
  const [timeBox, cardBox, titleBox] = await Promise.all(['.time-badge', '.schedule-card', '.schedule-title'].map(part => shownItem.locator(part).boundingBox()));
  if (timeBox.y < cardBox.y || timeBox.x < cardBox.x || timeBox.y + timeBox.height > titleBox.y) throw Error('The time is not inside the card above the title: ' + JSON.stringify({ timeBox, cardBox, titleBox }));
  await noticeLine.click();
  if (await noticeLine.getAttribute('aria-expanded') !== 'true' || !await root.locator('#transit-notice').isVisible()) throw Error('The notice line does not open the notices');
  await noticeLine.click();
  if (await root.locator('#transit-notice').isVisible()) throw Error('The notice line does not fold the notices again');
  // Opening another card's details showed that card first (cards 1, 3, then 2 again); the map followed each time.
  await stops();
  await waitFor(async () => await shownCard() === 1, 'The row did not come back to card 2');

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
  // A swipe is a touch, then a scroll that snaps: the map follows once the row settles. The touch drops the card the
  // arrow key was still heading for.
  await root.locator('#timeline-container').evaluate(container => {
    container.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch' }));
    container.scrollTo({ left: container.querySelectorAll(':scope > .timeline-item')[4].offsetLeft });
  });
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

  // Edits from the details (last: an edit asks the map again and re-plans the day). The beach's ↓ is the 14:00 booking's
  // place, which keeps its time, so the move is refused; the notice lives outside the modal, so the details close first
  // and the notice can be seen and announced. Removing asks first, and that question must be usable too.
  await root.locator('#edit-mode-btn').evaluate(button => button.click());
  const details = page.getByRole('dialog', { name: '해변', exact: true });
  await cards.nth(1).locator('.card-detail-btn').evaluate(button => button.click());
  await details.locator('.item-edit-btn[data-edit="down"]').click();
  await details.waitFor({ state: 'hidden' });
  await page.locator('#app-toast-container').getByText('예약 시간은 바꿀 수 없어서 이 자리로 옮길 수 없어요.').waitFor();
  if (await count.textContent() !== '2 / 5 · 해변') throw Error('A refused move changed the shown card: ' + await count.textContent());
  await cards.nth(1).locator('.card-detail-btn').evaluate(button => button.click());
  await details.locator('.item-edit-btn[data-edit="remove"]').click();
  await details.waitFor({ state: 'hidden' });
  const confirmBox = page.locator('[role="alertdialog"]');
  await confirmBox.waitFor();
  await confirmBox.locator('.confirm-cancel').click();
  await confirmBox.waitFor({ state: 'detached' });
  await root.locator('#edit-mode-btn').evaluate(button => button.click());

  // A shared (read-only) copy: cards and details without edit controls, notes or trip-day advice.
  await page.evaluate(() => {
    const db = JSON.parse(sessionStorage.getItem('__smoke_db'));
    db.shared_itineraries = { cardsShare: { itineraryPlan: db.itineraries.cards.itineraryPlan } };
    sessionStorage.setItem('__smoke_db', JSON.stringify(db));
  });
  await page.goto(page.smokeOrigin + '/share/cardsShare');
  await cards.nth(4).waitFor({ state: 'attached' });
  await page.evaluate(() => {
    const view = document.querySelector('ion-modal itinerary-view');
    window.dispatchEvent(new CustomEvent('transit-info-ready', { detail: { context: view._mapRequest, routes: [0, 1, 2, 3].map(fromIndex => ({ fromIndex, toIndex: fromIndex + 1, durationMinutes: 18, displayMinutes: 18, mode: 'WALKING', steps: [] })) } }));
  });
  await waitFor(async () => await line(1).count() === 1, 'The shared copy has no next-leg lines');
  // The booking card says how much time is left before it (from the measured leg), on the slim card and in its details.
  const slack = cards.nth(2).locator('.fixed-slack');
  await waitFor(async () => await slack.isVisible() && await slack.textContent() === '예약까지 162분 여유', 'The booking card hides its spare time: ' + await slack.textContent());
  await cards.nth(2).locator('.card-detail-btn').evaluate(button => button.click());
  await booking.waitFor();
  const detailSlack = booking.locator('.fixed-slack');
  if (!await detailSlack.isVisible() || await detailSlack.textContent() !== '예약까지 162분 여유') throw Error('The booking details hide its spare time');
  // A slower leg arriving while the details are open makes it late; the details follow the card.
  await page.evaluate(() => {
    const view = document.querySelector('ion-modal itinerary-view');
    window.dispatchEvent(new CustomEvent('transit-info-ready', { detail: { context: view._mapRequest, routes: [0, 1, 2, 3].map(fromIndex => ({ fromIndex, toIndex: fromIndex + 1, durationMinutes: fromIndex === 1 ? 200 : 18, displayMinutes: fromIndex === 1 ? 200 : 18, mode: 'WALKING', steps: [] })) } }));
  });
  await waitFor(async () => await slack.textContent() === '예약에 20분 늦어요', 'The booking card did not turn late: ' + await slack.textContent());
  await waitFor(async () => await detailSlack.isVisible() && await detailSlack.textContent() === '예약에 20분 늦어요', 'The open details did not follow the late booking: ' + await detailSlack.isVisible() + ' ' + await detailSlack.textContent());
  await page.keyboard.press('Escape');
  await booking.waitFor({ state: 'hidden' });
  if (await root.locator('.card-departure, .stop-note-label').count()) throw Error('A shared copy shows advice or notes');
  await cards.nth(1).locator('.card-detail-btn').evaluate(button => button.click());
  await dialog.waitFor();
  if (await dialog.locator('.item-edit-btn, .visit-time-btn, .replace-place-btn, .indoor-alternatives-btn, .stop-note-btn').count()) throw Error('A shared copy offers edits in the details');
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });

  // Desktop is unchanged: a vertical timeline with no carousel controls or lines.
  await page.setViewportSize({ width: 1280, height: 900 });
  const desktop = page.locator('.ionic-desktop-schedule itinerary-view');
  await desktop.locator('#timeline-container > .timeline-item').first().waitFor();
  const flat = await desktop.locator('#timeline-container').evaluate(container => [getComputedStyle(container).flexDirection, container.getAttribute('role'), container.querySelectorAll('.card-next-leg, .card-departure').length].join());
  if (flat !== 'column,,0' || await desktop.locator('#card-nav').isVisible()) throw Error('Desktop timeline changed: ' + flat);
  return { errors: page.smokeErrors, findings: [] };
}
