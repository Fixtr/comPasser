// Soft minimal phone list: the day is a vertical list of place cards (time column on the left) with a leg row between
// stops. Choosing a card or a leg row focuses that leg on the map (no route request) and names the next stop in the glass
// panel on the map, whose Directions opens the next stop; trip-day advice sits in the card it leaves from.
async page => {
  // The harness clock is 2026-09-13 12:00 in Seoul: the next stop is the 14:00 booking (card 3 of 5), so the day opens on
  // the stop that leads there (card 2): its departure advice, the map's leg and the next-place panel all go to the booking.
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
  const panel = page.locator('.ionic-next-place');
  const pill = page.locator('.ionic-day-pill');
  const stops = () => page.evaluate(() => (window.__stops || []).splice(0).join());
  const legFocus = () => page.evaluate(() => JSON.stringify(window.__events.splice(0).filter(args => args[1] === 'leg_focus_open').map(args => args[2])));
  const current = () => root.evaluate(view => view._cardIndex);
  const waitFor = async (check, what) => {
    for (let tries = 0; tries < 100; tries++) { if (await check()) return; await page.waitForTimeout(50); }
    throw Error(what);
  };
  const panelText = async () => (await panel.count()) ? (await panel.innerText()).replace(/\s+/g, ' ').trim() : '';
  await cards.nth(4).waitFor({ state: 'attached' });
  await waitFor(async () => await current() === 1, 'The day does not open on the way to the next stop: ' + await current());
  if (await stops() !== '1') throw Error('The map was not asked for the opening stop');
  // The list marks the card the map follows, and only that one.
  const marked = () => cards.evaluateAll(items => items.map(item => item.getAttribute('aria-current')).join());
  await waitFor(async () => await marked() === ',true,,,', 'The opening card is not marked current: ' + await marked());
  // The map shows the day and the next stop on glass; nothing measured yet, so the panel names the stop only.
  await waitFor(async () => await panelText() === '다음 장소까지 공연 길찾기', 'The next-place panel is wrong: ' + await panelText());
  // Day 1 is today in the trip's city: the pill and its tab say so.
  if (await pill.textContent() !== '1일차 · 오늘') throw Error('The day pill is wrong: ' + await pill.textContent());
  // Only the chosen tab and today's show their date; the others keep it for screen readers only.
  const tabDates = () => root.locator('.day-tab-btn').evaluateAll(tabs => tabs.map(tab => `${tab.textContent}:${tab.querySelector('.tab-date').getBoundingClientRect().width > 1}`).join());
  if (await tabDates() !== '1일차· 오늘:true,2일차· 09.14:false') throw Error('The day tabs show the wrong dates: ' + await tabDates());
  const share = page.getByRole('button', { name: '일정 공유하기' }).first();
  for (const [control, name] of [[page.locator('.ionic-result-back'), '뒤로'], [page.locator('.ionic-result-share'), '일정 공유하기'], [panel.getByRole('button', { name: '길찾기' }), '길찾기']]) {
    const box = await control.boundingBox();
    if (!box || box.width < 44 || box.height < 44) throw Error(name + ' is smaller than 44px');
  }
  if (!await share.isVisible()) throw Error('The map has no share button');
  // ↑ opens a choice of the two ways to share, the same two as at the end of the list; each runs the view's own action.
  await root.evaluate(view => {
    window.__shares = [];
    view.shareItinerary = async () => { window.__shares.push('link'); };
    view.downloadAsImage = async () => { window.__shares.push('image'); };
  });
  const sheetChoice = page.locator('ion-action-sheet');
  for (const [choice, expected] of [['링크로 공유', 'link'], ['이미지로 저장·공유', 'image'], ['취소', '']]) {
    await share.click();
    await sheetChoice.getByRole('button', { name: choice, exact: true }).click();
    await sheetChoice.waitFor({ state: 'detached' });
    const made = await page.evaluate(() => window.__shares.splice(0).join());
    if (made !== expected) throw Error(`'${choice}' ran '${made}'`);
  }
  await root.evaluate(view => { delete view.shareItinerary; delete view.downloadAsImage; });
  if (!await page.evaluate(() => document.activeElement?.closest('.ionic-result-share'))) throw Error('Focus did not return to the share button');

  // A vertical list of cards, the time in a column left of each card, no carousel controls and no desktop leg boxes.
  const layout = await root.locator('#timeline-container').evaluate(container => ({
    column: getComputedStyle(container).flexDirection, snap: getComputedStyle(container).scrollSnapType,
    role: container.getAttribute('role'), nav: container.getRootNode().querySelectorAll('#card-nav, #card-count, .card-row').length,
  }));
  if (layout.column !== 'column' || layout.snap !== 'none' || layout.role || layout.nav) throw Error('Cards are not a plain vertical list: ' + JSON.stringify(layout));
  const [timeBox, cardBox] = await Promise.all(['.time-badge', '.schedule-card'].map(part => cards.nth(1).locator(part).boundingBox()));
  if (timeBox.x + timeBox.width > cardBox.x || timeBox.y < cardBox.y - 2 || timeBox.y > cardBox.y + 24) throw Error('The time is not in a column left of its card: ' + JSON.stringify({ timeBox, cardBox }));
  const [secondBox, thirdBox] = await Promise.all([cards.nth(1), cards.nth(2)].map(card => card.boundingBox()));
  if (thirdBox.y <= secondBox.y + secondBox.height - 1) throw Error('Cards do not stack vertically');

  // The map measured the legs: 3 → 4 is one place, so card 4 has no leg row; the last card has none either.
  await page.evaluate(() => {
    const view = document.querySelector('ion-modal itinerary-view');
    window.dispatchEvent(new CustomEvent('transit-info-ready', { detail: { context: view._mapRequest, routes: [0, 1, 2, 3].map(fromIndex => fromIndex === 3
      ? { fromIndex, toIndex: 4, durationMinutes: 0, mode: 'SAME_PLACE', samePlace: true, steps: [] }
      : { fromIndex, toIndex: fromIndex + 1, durationMinutes: 18, displayMinutes: 18, mode: fromIndex === 2 ? 'TRANSIT' : 'WALKING', vehicleType: 'BUS', lineName: '18', steps: [] }) } }));
  });
  const legRows = root.locator('#timeline-container > .leg-row');
  await waitFor(async () => await legRows.count() === 3, 'Leg rows were not drawn: ' + await legRows.count());
  const rows = await legRows.evaluateAll(buttons => buttons.map(button => [button.tagName, button.textContent.trim(), button.previousElementSibling.querySelector('.schedule-title').textContent, button.ariaLabel]));
  const expected = [['BUTTON', '도보 18분', '출발 · 호텔', '도보 18분 · 해변 · 지도에서 보기'], ['BUTTON', '도보 18분', '해변', '도보 18분 · 공연 · 지도에서 보기'], ['BUTTON', '18번 버스 18분', '공연', '18번 버스 18분 · 카페 · 지도에서 보기']];
  if (JSON.stringify(rows) !== JSON.stringify(expected)) throw Error('Leg rows wrong: ' + JSON.stringify(rows));
  // Rounded: a card scrolled to the top sits at a fractional offset, which shaves a few millionths off the box.
  if (Math.round((await legRows.nth(0).boundingBox()).height) < 44) throw Error('A leg row is shorter than 44px');
  if (await root.locator('#timeline-container > .transit-info').first().isVisible()) throw Error('The desktop leg box shows on the phone');
  // The panel takes the measured leg out of the chosen stop.
  await waitFor(async () => await panelText() === '다음 장소까지 공연 · 도보 18분 길찾기', 'The panel did not take the measured leg: ' + await panelText());
  // Trip-day advice for the 14:00 booking sits in the card it is reached from (card 2), and nowhere else.
  await waitFor(async () => (await cards.nth(1).locator('.card-departure').count()) === 1, 'No departure advice in the card before the booking');
  const advice = (await cards.nth(1).locator('.card-departure').innerText()).replace(/\s+/g, ' ');
  if (!advice.includes('13:32 출발') || !advice.includes('10분 전 도착')) throw Error('Departure advice wrong: ' + advice);
  if (await root.locator('.card-departure').count() !== 1 || await root.locator('#departure-card').isVisible()) throw Error('Departure advice shown twice');

  // Slim card: name, a description line, status chips, booking badge, advice and a details button (the time sits in the column beside it); an hours problem
  // only when there is one; a private note as a marker. Everything else waits in the details. These fixtures have no description.
  // A 1px visually-hidden node (the hours sentence kept for screen readers) is not a visible part.
  const parts = index => cards.nth(index).locator('.schedule-card > *').evaluateAll(nodes => nodes
    .filter(node => getComputedStyle(node).display !== 'none' && node.getBoundingClientRect().width > 1).map(node => node.className.split(' ')[0]).sort().join());
  await waitFor(async () => await parts(1) === 'card-departure,card-detail-btn,schedule-title-row,stop-chips,stop-note-label', 'Card 2 is not slim: ' + await parts(1));
  if (await cards.nth(1).locator('.stop-note-label').textContent() !== '개인 메모') throw Error('The note marker has no words');
  // Screen readers meet 자세히 after the name, description and chips, the same order the card is drawn in.
  if (!await cards.nth(1).locator('.schedule-card').evaluate(card => card.querySelector('.stop-chips').compareDocumentPosition(card.querySelector(':scope > .card-detail-btn')) & Node.DOCUMENT_POSITION_FOLLOWING)) throw Error('자세히 is read before the chips');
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
  await waitFor(async () => await parts(2) === 'card-detail-btn,fixed-slack,schedule-title-row,stop-chips', 'Card 3 shows other than its essentials: ' + await parts(2));
  const detailButton = cards.nth(1).locator('.card-detail-btn');
  if (await detailButton.getAttribute('aria-label') !== '해변 자세히' || (await detailButton.boundingBox()).height < 44) throw Error('The details button is unnamed or small');
  // '자세히' is a › strip down the card's right edge, as tall as the card: no button row under every card.
  if (await detailButton.textContent() !== '›') throw Error('The details strip shows other than ›: ' + await detailButton.textContent());
  for (const index of [0, 1]) {
    const [strip, body, titleRow, chips] = await Promise.all(['.card-detail-btn', '.schedule-card', '.schedule-title-row', '.stop-chips'].map(part => cards.nth(index).locator(part).boundingBox()));
    // Inside the card's 1px clear border, so within 1px of each edge.
    const edge = Math.abs(strip.x + strip.width - (body.x + body.width)) <= 1.5 && Math.abs(strip.y - body.y) <= 1.5 && Math.abs(strip.height - body.height) <= 2.5;
    if (strip.width < 44 || !edge) throw Error(`The details strip is not card ${index + 1}'s right edge: ` + JSON.stringify({ strip, body }));
    // The card's words stop before the strip, so a tap on them chooses the stop and a tap on › opens the details.
    if (titleRow.x + titleRow.width > strip.x + 0.5 || (chips?.width && chips.x + chips.width > strip.x + 0.5)) throw Error(`Card ${index + 1}'s words run under the details strip`);
  }
  // A promoted AI item keeps its own title ('호텔'); the card still says it is where the day starts.
  if (await cards.nth(0).locator('.schedule-title').textContent() !== '출발 · 호텔') throw Error('The departure card does not say it is the start: ' + await cards.nth(0).locator('.schedule-title').textContent());
  if (await cards.nth(4).locator('.schedule-title').textContent() !== '도착 · 역') throw Error('The arrival card does not say it is the end');
  if (await cards.nth(0).locator('.card-detail-btn').getAttribute('aria-label') !== '출발 · 호텔 자세히') throw Error('The departure card\'s › is not named after the start');

  // Tapping a card focuses its leg on the map and moves the panel; it opens no details. A same-place leg counts no leg.
  await stops(); await legFocus();
  await cards.nth(3).locator('.schedule-title').click();
  await waitFor(async () => await current() === 3, 'A card tap did not choose its stop');
  if (await stops() !== '3') throw Error('The map did not follow the card tap');
  if (await page.getByRole('dialog', { name: '카페', exact: true }).isVisible()) throw Error('A card tap opened the details');
  await waitFor(async () => await panelText() === '다음 장소까지 도착 · 역 · 같은 장소 · 이동 없음 길찾기', 'The panel did not follow the card: ' + await panelText());
  if (await legFocus() !== '[]') throw Error('A stop with a same-place leg counted as opening a leg');
  // A leg row focuses that leg the same way and counts once as opening it from the timeline.
  await legRows.nth(2).click();
  await waitFor(async () => await current() === 2, 'A leg row did not choose its stop');
  if (await stops() !== '2') throw Error('The map did not follow the leg row');
  if (await marked() !== ',,true,,') throw Error('The current mark did not follow the leg row: ' + await marked());
  if (await legFocus() !== JSON.stringify([{ opened_from: 'timeline' }])) throw Error('Leg row tracking wrong');
  await waitFor(async () => await panelText() === '다음 장소까지 카페 · 18번 버스 18분 길찾기', 'The panel did not follow the leg row: ' + await panelText());
  // Directions in the panel opens the next stop (no request data: the Naver/Kakao popup).
  await panel.getByRole('button', { name: '길찾기' }).click();
  const popup = page.locator('#nav-popup-global');
  await popup.waitFor({ state: 'visible' });
  if (await popup.getAttribute('aria-label') !== '공연장 카페 길찾기') throw Error('Directions opened for the wrong stop: ' + await popup.getAttribute('aria-label'));
  await popup.locator('.popup-close').click();
  await popup.waitFor({ state: 'detached' });
  // A card tap at full height brings the sheet down so the map shows the leg, and its card stays in sight.
  const sheet = page.locator('ion-modal.ionic-result-sheet');
  const breakpoint = () => sheet.evaluate(modal => modal.getCurrentBreakpoint());
  await sheet.evaluate(modal => modal.setCurrentBreakpoint(1));
  await waitFor(async () => await breakpoint() === 1, 'The sheet did not open fully');
  await cards.nth(1).locator('.schedule-title').click();
  await waitFor(async () => await breakpoint() === 0.45, 'A card tap did not bring the sheet down');
  await waitFor(async () => await cards.nth(1).locator('.schedule-title').isVisible() && (await cards.nth(1).boundingBox()).y < 812, 'The chosen card left the sheet');
  if (await stops() !== '1') throw Error('The map did not follow the card at full height');
  // ...and lands below the sheet's handle band, not under it.
  const handleBottom = await sheet.evaluate(modal => modal.shadowRoot.querySelector('.modal-wrapper').getBoundingClientRect().top + 44);
  await waitFor(async () => (await cards.nth(1).boundingBox()).y >= handleBottom - 1, 'The chosen card scrolled under the sheet handle');
  await legFocus();
  // At the lowest height the next-place panel rides down with the sheet and the floating bar steps aside for the day tabs.
  const sheetTop = () => sheet.evaluate(modal => modal.shadowRoot.querySelector('.modal-wrapper').getBoundingClientRect().top);
  const panelGap = async () => await sheetTop() - (await panel.boundingBox()).y - (await panel.boundingBox()).height;
  if (await panelGap() < 0 || await panelGap() > 24) throw Error('The panel does not sit on the default sheet: ' + await panelGap());
  await sheet.evaluate(modal => modal.setCurrentBreakpoint(0.2));
  await waitFor(async () => await breakpoint() === 0.2, 'The sheet did not go down');
  await waitFor(async () => await panelGap() >= 0 && await panelGap() <= 24, 'The panel did not follow the low sheet: ' + await panelGap());
  if (await root.locator('#actions-primary').isVisible()) throw Error('The floating bar covers the day tabs on the low sheet');
  await sheet.evaluate(modal => modal.setCurrentBreakpoint(0.45));
  await waitFor(async () => await breakpoint() === 0.45, 'The sheet did not come back up');
  // This trip is saved, so nothing floats over the cards' › strips. Under the list: the cost line, then the change row
  // (edit, then a text-only 다시 만들기), then the send row (image, then link; the web's calendar button sits between and may wrap the link).
  const bottomRows = await root.evaluate(view => {
    const shadow = view.shadowRoot, box = id => shadow.getElementById(id).getBoundingClientRect();
    const [cost, edit, rebuild, image, link] = ['cost-summary', 'edit-mode-btn', 'rebuild-inline-btn', 'download-image-btn', 'share-itinerary-btn'].map(box);
    return { saved: shadow.getElementById('results').hasAttribute('data-saved'), floating: getComputedStyle(shadow.getElementById('actions-primary')).display,
      costAbove: cost.height > 0 && cost.bottom <= edit.top, oneRow: Math.abs(edit.top - rebuild.top) <= 1 && edit.right <= rebuild.left,
      sendBelow: rebuild.bottom <= image.top && image.top <= link.top, tall: rebuild.height >= 44,
      fill: getComputedStyle(shadow.getElementById('rebuild-inline-btn')).backgroundColor,
      labels: [shadow.getElementById('rebuild-inline-btn').textContent, shadow.getElementById('download-image-btn').textContent, shadow.getElementById('share-itinerary-btn').textContent] };
  });
  if (JSON.stringify(bottomRows) !== JSON.stringify({ saved: true, floating: 'none', costAbove: true, oneRow: true, sendBelow: true, tall: true,
    fill: 'rgba(0, 0, 0, 0)', labels: ['다시 만들기', '이미지로 저장·공유', '링크로 공유'] })) throw Error('The saved trip\'s bottom rows are wrong: ' + JSON.stringify(bottomRows));

  // '자세히' opens the stop's details as a modal dialog over the sheet, with the rest of the stop.
  const dialog = page.getByRole('dialog', { name: '해변', exact: true });
  await detailButton.click();
  await dialog.waitFor();
  for (const part of ['.visited-btn', '.schedule-meta', '.schedule-details', '.nav-btn', '.stop-note-text']) {
    if (!await dialog.locator(part).first().isVisible()) throw Error(part + ' is missing from the details');
  }
  if (await dialog.locator('.stop-note-text').textContent() !== '수영복 챙기기') throw Error('The note text is not in the details');
  if (await dialog.locator('.leg-row, .card-departure, .card-detail-btn').count()) throw Error('Card-only lines were copied into the details');
  if (await stops()) throw Error('Opening the chosen stop\'s details moved the map');
  const close = dialog.getByRole('button', { name: '닫기' });
  if ((await close.boundingBox()).height < 44) throw Error('The close button is smaller than 44px');
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  await waitFor(async () => await detailButton.evaluate(button => button.getRootNode().activeElement === button), 'Focus did not return to the card');
  // Rows with no new data are dropped: the hotel has no stay length, and its location only repeats its name.
  // Opening another stop's details chooses it (the map follows).
  await cards.nth(0).locator('.card-detail-btn').evaluate(button => button.click());
  const hotel = page.getByRole('dialog', { name: '출발 · 호텔', exact: true });
  await hotel.waitFor();
  if (await hotel.locator('.meta-item').count() !== 0) throw Error('An empty stay row or a repeated name is shown in the details');
  if (await stops() !== '0') throw Error('Another stop\'s details did not choose it');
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
  // Edit mode: the stop's edit buttons are in the details, an editor opens inside them, and places can be added between cards.
  await booking.getByRole('button', { name: '닫기' }).click();
  await root.locator('#edit-mode-btn').evaluate(button => button.click());
  await waitFor(async () => await root.locator('.insert-slot-btn').first().isVisible(), 'Edit mode shows no insert slots in the list');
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
  if (await root.locator('.insert-slot').first().isVisible()) throw Error('Read mode shows insert slots in the list');
  // 길찾기 in the details: the popup is usable (not stuck behind the modal).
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
  // The map overlay follows the language without a new map request.
  await waitFor(async () => /^Next stop Arrive · 역( · .*)? Directions$/.test(await panelText()) && await pill.textContent() === 'Day 1 · Today', 'The map overlay kept Korean: ' + await panelText());
  await page.evaluate(async () => (await import('/src/utils/i18n.js')).setLang('ko'));
  await waitFor(async () => await cards.count() === 5 && await current() === 3, 'The day did not come back after the language switch');
  await page.keyboard.press('Escape');
  await cafe.waitFor({ state: 'hidden' });

  // Notices fold into one line above the list; the line opens them.
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('transit-unavailable', { detail: { context: document.querySelector('ion-modal itinerary-view')._mapRequest } })));
  const noticeLine = root.locator('#notice-line');
  await waitFor(async () => await noticeLine.isVisible(), 'No notice line');
  // The conclusion comes first, so the folded line still says it; it starts with ⓘ like the desktop notice, not a select's ▾.
  if (!(await noticeLine.textContent()).startsWith('ⓘ대중교통 시간은 AI 추정치예요.') || await root.locator('#transit-notice').isVisible()) throw Error('The notice is not folded into one line: ' + await noticeLine.textContent());
  if (await noticeLine.evaluate(line => getComputedStyle(line, '::after').content) !== 'none') throw Error('The notice line still ends in a select arrow');
  const [lineBox, tabsBox, listBox] = await Promise.all(['#notice-line', '#day-tabs-container', '#timeline-container'].map(part => root.locator(part).boundingBox()));
  if (lineBox.height < 44 || lineBox.height > 60 || lineBox.y < tabsBox.y + tabsBox.height || lineBox.y + lineBox.height > listBox.y) throw Error('The notice line is not one line between the tabs and the list: ' + JSON.stringify(lineBox));
  await noticeLine.click();
  if (await noticeLine.getAttribute('aria-expanded') !== 'true' || !await root.locator('#transit-notice').isVisible()) throw Error('The notice line does not open the notices');
  await noticeLine.click();
  if (await root.locator('#transit-notice').isVisible()) throw Error('The notice line does not fold the notices again');

  // An overflowing tab row scrolls sideways (only) so the chosen tab is in view. Narrowed here: two days fit at 375px.
  const tabInView = () => root.evaluate(view => {
    const row = view.shadowRoot.getElementById('day-tabs-container');
    const tab = row.querySelector('.day-tab-btn.active').getBoundingClientRect(), box = row.getBoundingClientRect();
    return row.scrollLeft > 0 && tab.left >= box.left - 1 && tab.right <= box.right + 1;
  });
  await root.evaluate(view => { view.shadowRoot.getElementById('day-tabs-container').style.maxWidth = '150px'; view.selectDay(1); });
  await waitFor(tabInView, 'The chosen tab was not scrolled into the tab row');
  await root.evaluate(view => { view.shadowRoot.getElementById('day-tabs-container').style.maxWidth = ''; });
  // Another day starts at its first stop (not the trip day); the pill names that day.
  await root.locator('.day-tab-btn').nth(1).click();
  await waitFor(async () => await current() === 0 && await pill.textContent() === '2일차 · 09.14', 'Day 2 did not start at its first stop: ' + await current());
  await waitFor(async () => (await panelText()).startsWith('다음 장소까지 시장'), 'The panel did not follow the day: ' + await panelText());
  if (await tabDates() !== '1일차· 오늘:true,2일차· 09.14:true') throw Error('The chosen tab does not show its date: ' + await tabDates());

  // A visited booking is skipped: reopening the trip day starts before the next unvisited stop (카페, card 4).
  await root.locator('.day-tab-btn').nth(0).click();
  await cards.nth(2).locator('.visited-btn').evaluate(button => button.click());
  await page.reload();
  await waitFor(async () => await current() === 2 && (await panelText()).startsWith('다음 장소까지 카페'), 'The day did not skip the visited stop: ' + await current());
  // Every stop's time has passed: the day opens on its last stop, which has no next stop to show.
  await page.clock.setFixedTime(new Date('2026-09-13T10:00:00.000Z'));
  await page.reload();
  await waitFor(async () => await current() === 4 && await pill.isVisible() && !await panel.count(), 'A finished trip day did not open on the last stop: ' + await current());
  // Opened afresh on the second trip day, the trip opens on that day (today); the first tab keeps its date for screen readers.
  await page.clock.setFixedTime(new Date('2026-09-14T03:00:00.000Z'));
  await page.evaluate(() => sessionStorage.removeItem('compasser.itineraries.v1'));
  await page.reload();
  await waitFor(async () => await pill.textContent() === '2일차 · 오늘', 'A fresh open on day 2 did not open today: ' + await pill.textContent());
  if (await tabDates() !== '1일차· 09.13:false,2일차· 오늘:true') throw Error('The day tabs show the wrong dates on day 2: ' + await tabDates());
  // Coming back to the open trip keeps the day chosen, even when it is not today.
  await root.locator('.day-tab-btn').nth(0).click();
  await waitFor(async () => await pill.textContent() === '1일차 · 09.13', 'Day 1 was not chosen');
  await page.reload();
  await waitFor(async () => await pill.textContent() === '1일차 · 09.13', 'Coming back jumped to today: ' + await pill.textContent());
  await page.clock.setFixedTime(new Date('2026-09-13T03:00:00.000Z'));
  await page.evaluate(() => sessionStorage.removeItem('compasser.itineraries.v1'));
  await page.reload();
  await waitFor(async () => await pill.textContent() === '1일차 · 오늘' && await cards.count() === 5, 'The trip did not reopen on day 1: ' + await pill.textContent());
  // Left open past the trip's midnight: coming back moves '오늘' to day 2 on the tabs and the pill, and keeps day 1 chosen.
  await page.clock.setFixedTime(new Date('2026-09-14T03:00:00.000Z'));
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await waitFor(async () => await tabDates() === '1일차· 09.13:true,2일차· 오늘:true' && await pill.textContent() === '1일차 · 09.13',
    'Today did not move after midnight: ' + await tabDates() + ' / ' + await pill.textContent());
  if (await root.locator('.day-tab-btn.active').textContent() !== '1일차· 09.13') throw Error('Midnight changed the chosen day');
  await page.clock.setFixedTime(new Date('2026-09-13T03:00:00.000Z'));
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await waitFor(async () => await pill.textContent() === '1일차 · 오늘', 'Today did not move back');

  // Edits from the details (last: an edit asks the map again and re-plans the day). The beach's ↓ is the 14:00 booking's
  // place, which keeps its time, so the move is refused; the notice lives outside the modal, so the details close first
  // and the notice can be seen and announced. Removing asks first, and that question must be usable too.
  await root.locator('#edit-mode-btn').evaluate(button => button.click());
  const details = page.getByRole('dialog', { name: '해변', exact: true });
  await cards.nth(1).locator('.card-detail-btn').evaluate(button => button.click());
  await details.locator('.item-edit-btn[data-edit="down"]').click();
  await details.waitFor({ state: 'hidden' });
  await page.locator('#app-toast-container').getByText('예약 시간은 바꿀 수 없어서 이 자리로 옮길 수 없어요.').waitFor();
  if (await current() !== 1) throw Error('A refused move changed the chosen stop: ' + await current());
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
  await waitFor(async () => await legRows.count() === 4, 'The shared copy has no leg rows');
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
  // A shared copy cannot be rebuilt here: the floating bar holds only the save.
  if (await root.locator('#rebuild-trip-btn').isVisible() || !await root.locator('#save-itinerary-btn').isVisible()) throw Error('The shared copy offers a rebuild or hides its save');

  // A short phone (iPhone SE): the default sheet is taller, so one whole card shows between the day row and the floating bar.
  await page.setViewportSize({ width: 375, height: 667 });
  await page.reload();
  await cards.nth(4).waitFor({ state: 'attached' });
  await waitFor(async () => await breakpoint() === 0.6, 'A short phone kept the low default sheet: ' + await breakpoint());
  const bar = root.locator('#actions-primary');
  await bar.waitFor();
  const whole = async () => {
    const barTop = (await bar.boundingBox()).y;
    const top = await sheetTop();
    const boxes = await cards.evaluateAll(items => items.map(item => item.querySelector('.schedule-card').getBoundingClientRect()).map(box => [box.top, box.bottom]));
    return boxes.some(([cardTop, cardBottom]) => cardTop >= top && cardBottom <= barTop);
  };
  await waitFor(whole, 'No whole card shows above the floating bar on a short phone');

  // Desktop is unchanged: a vertical timeline with its own leg boxes, no phone leg rows and no map overlay but Back.
  await page.setViewportSize({ width: 1280, height: 900 });
  const desktop = page.locator('.ionic-desktop-schedule itinerary-view');
  await desktop.locator('#timeline-container > .timeline-item').first().waitFor();
  const flat = await desktop.locator('#timeline-container').evaluate(container => [getComputedStyle(container).flexDirection, container.querySelectorAll('.leg-row, .card-departure').length].join());
  if (flat !== 'column,0' || await page.locator('.ionic-next-place, .ionic-day-pill, .ionic-result-share').count()) throw Error('Desktop timeline changed: ' + flat);
  return { errors: page.smokeErrors, findings: [] };
}
