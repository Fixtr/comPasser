// Run after refactor-smoke-profile.js. Regressions fail; unresolved findings are recorded separately.
async (page) => {
  const check = (condition, message) => { if (!condition) throw new Error(message); };
  page.smokeFindings = [];
  await page.evaluate(() => {
    window.__smoke.authError=null;
    window.__smoke.setUser({uid:'smokeCopyOwner',displayName:'복사 검증 계정',email:'copy@example.invalid',emailVerified:true,providerData:[]});
    window.navigate('/share/smoke1');
  });
  await page.getByText('이 일정은 삭제된 일정입니다.',{exact:true}).waitFor({state:'visible'});
  page.smokeResults.push('PASS account deletion revokes linked shares');
  // Legacy shares have no source metadata. Preserve explicit compatibility,
  // rather than incorrectly expecting a revoked linked share to remain readable.
  await page.evaluate(()=>{
    const db=JSON.parse(sessionStorage.getItem('__smoke_db'));
    db.shared_itineraries.legacy={itineraryPlan:db.shared_itineraries.smoke1.itineraryPlan};
    sessionStorage.setItem('__smoke_db',JSON.stringify(db));
    window.navigate('/share/legacy');
  });
  // Each trip address is its own Ionic page with its own itinerary-view; earlier ones stay in the DOM, hidden.
  const shown = selector => page.locator('itinerary-view '+selector+':visible');
  // On a phone the shared-trip notice is folded into the one line above the card.
  await page.locator('itinerary-view :is(#shared-notice, #notice-line):visible').filter({hasText:'공유받은 일정'}).first().waitFor({state:'visible'});
  await shown('#save-itinerary-btn').click();
  await page.waitForURL('**/view/smoke1');
  // Cards open in read mode; the edit buttons show once the screen's 편집 toggle is on.
  await shown('#edit-mode-btn').click();
  // On a phone the card is slim: the edit buttons are in the card's details (자세히).
  const phone = page.viewportSize().width < 900;
  if (phone) {
    const editable = page.locator('itinerary-view .timeline-item:visible').filter({has:page.locator('.item-edit-btn')}).locator('.card-detail-btn').first();
    await editable.waitFor({state:'attached'});
    await editable.evaluate(button => button.click());
  }
  await shown('.item-edit-btn').first().waitFor({state:'visible'});
  if (phone) await page.keyboard.press('Escape');
  check(await page.evaluate(() => {
    const db=JSON.parse(sessionStorage.getItem('__smoke_db'));
    return db.itineraries.smoke1.userId==='smokeCopyOwner' && !!db.shared_itineraries.smoke1;
  }), 'Copy must be private and original public document must remain');
  page.smokeResults.push('PASS authenticated shared-copy/private ownership/edit controls/original preserved');

  await page.evaluate(() => {
    Object.defineProperty(navigator,'canShare',{configurable:true,value:()=>true});
    Object.defineProperty(navigator,'share',{configurable:true,value:()=>new Promise((_resolve,reject)=>{window.__smoke.shareFinish=()=>reject(new DOMException('Cancelled','AbortError'));})});
  });
  const exportView = await shown('#download-image-btn').evaluateHandle(button => button.getRootNode().host);
  await shown('#download-image-btn').click();
  await page.waitForFunction(() => typeof window.__smoke.shareFinish==='function');
  const label=await shown('#download-image-btn').textContent();
  const expectedLabel = await page.evaluate(async () => (await import('/src/utils/i18n.js')).getLang() === 'en' ? 'Creating image...' : '이미지 만드는 중...');
  check(label === expectedLabel, 'F3: Image export must display translated progress, not a dictionary key');
  page.smokeResults.push('PASS F3 image export progress is translated');
  await page.evaluate(() => window.navigate('/profile/personal'));
  await page.waitForURL('**/profile/personal');
  await page.locator('profile-view #field-birthday .btn-edit-inline:visible').waitFor({state:'visible'});
  await page.evaluate(() => window.__smoke.shareFinish());
  await page.waitForFunction(view => !view.shadowRoot.getElementById('download-image-btn').disabled, exportView);
  page.smokeResults.push('PASS F2 delayed image share cancellation finishes after navigation');
  // Restore test route through the app router, not by changing production code.
  await page.evaluate(() => window.navigate('/profile/security'));
  await page.waitForURL('**/profile/security');
  await page.locator('profile-view #btn-delete-account-trigger:visible').click();
  await page.locator('profile-view #btn-modal-confirm:visible').click();
  await page.waitForURL('**/account-deletion-status');
  check(await page.evaluate(() => window.__smoke.user)===null, 'Successful fake deletion must show public status after logout');
  check(await page.evaluate(() => !JSON.parse(sessionStorage.getItem('__smoke_db')).itineraries.smoke1), 'Successful fake deletion must remove private itinerary');
  page.smokeResults.push('PASS successful fake account deletion/public status navigation');
  // Server retry semantics are covered by account-deletion-smoke.js; bilingual PNGs by image-export-i18n-smoke.js.
  return {results:page.smokeResults,findings:page.smokeFindings,errors:page.smokeErrors};
}
