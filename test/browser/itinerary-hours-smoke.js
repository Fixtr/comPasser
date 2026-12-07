async page => {
  await page.evaluate(async ()=>{
    const selectedPlace={placeId:'hours-test',displayName:'식당',formattedAddress:'서울',lat:37.5,lng:127};
    window.__hoursFixtures={'hours-test':{utcOffsetMinutes:540,regularOpeningHours:{periods:[{open:{day:4,hour:11,minute:0},close:{day:4,hour:21,minute:0}}]}}};
    await window.__smoke.openPlan({days:[{date:'2026-09-17',scheduleItems:[
      {type:'departure',title:'출발',time:'10:00'},
      {type:'dining',title:'식당',time:'10:54',endTime:'11:24',selectedPlace},
      {type:'dining',title:'미확인',time:'12:00',endTime:'13:00',practicalInfo:{operatingHours:'24시간'},description:'글리코 사인과 타코야키 골목을 걸으며 강변 야경까지 천천히 즐기는 저녁 산책 코스예요 '.repeat(3)},
      {type:'arrival',title:'도착',time:'22:00'}]}]});
  });
  await page.locator('itinerary-view .visit-hours[data-status="conflict"]').waitFor({state:'visible'});
  if(!(await page.locator('itinerary-view .visit-hours').nth(2).textContent()).includes('확인 필요')) throw Error('AI hours trusted');
  // The open chip stands only for hours that cover the visit; a conflict keeps its full warning sentence instead.
  if(await page.locator('itinerary-view .stop-chip-open:visible').count()) throw Error('Open chip on a visit outside the hours');
  // No hours to check: one grey chip stands for the sentence, which stays for screen readers only.
  const unchecked=page.locator('itinerary-view .schedule-card').nth(2);
  if(!await unchecked.locator('.stop-chip-hours-unknown').isVisible()||(await unchecked.locator('.visit-hours').boundingBox()).width>1) throw Error('Unknown hours still show the long sentence');
  // On desktop a long description wraps in full, and the card stays inside its column.
  const fit=await unchecked.evaluate(card=>({card:card.getBoundingClientRect().right,column:card.parentElement.getBoundingClientRect().right,lines:card.querySelector('.stop-desc').getClientRects()[0].height/parseFloat(getComputedStyle(card.querySelector('.stop-desc')).lineHeight)}));
  if(fit.card>fit.column+0.5||fit.lines<2) throw Error('A long description is cut or widens the card: '+JSON.stringify(fit));
  await page.evaluate(()=>{
    const v=document.querySelector('itinerary-view');
    if(v.currentItinerary.days[0].scheduleItems[1].time!=='10:54') throw Error('Hours changed time');
    v.currentItinerary.days[0].scheduleItems[1].time='11:00';v.renderCurrentState();
  });
  await page.locator('itinerary-view .visit-hours[data-status="regular"]').waitFor({state:'attached'});
  await page.locator('itinerary-view .stop-chip-open:visible').first().waitFor();
  if(await page.locator('itinerary-view .stop-chip-open:visible').count()!==1) throw Error('Open chip on unchecked hours');
  // Desktop has no detail view, so the sentence with its holiday and last-order caveat stays visible under the chip.
  if(!await page.locator('itinerary-view .visit-hours[data-status="regular"]').isVisible()||((await page.locator('itinerary-view .visit-hours[data-status="regular"]').boundingBox()).width<=1)) throw Error('Desktop hides the hours caveat');
  // The sentence always says when it closes; a visit ending 9h36m before 21:00 is not tight, so no closing chip.
  if(!(await page.locator('itinerary-view .visit-hours[data-status="regular"]').textContent()).startsWith('21:00 영업 종료 · ')) throw Error('Hours sentence lacks the closing time');
  if(await page.locator('itinerary-view .stop-chip-closing:visible').count()) throw Error('Closing chip on a visit far from closing');
  // Ending 30 minutes before closing: the warning chip replaces the open chip.
  await page.evaluate(()=>{
    const v=document.querySelector('itinerary-view'),item=v.currentItinerary.days[0].scheduleItems[1];
    Object.assign(item,{time:'20:00',endTime:'20:30'});v.renderCurrentState();
  });
  await page.locator('itinerary-view .stop-chip-closing:visible').waitFor();
  const chips=await page.locator('itinerary-view .schedule-card').nth(1).locator('.stop-chip:visible').allTextContents();
  if(chips[0]!=='21:00 영업 종료'||chips.includes('방문 때 영업 중')) throw Error('Closing chip did not replace the open chip: '+chips);
  return {errors:page.smokeErrors};
}
