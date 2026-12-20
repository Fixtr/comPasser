// Prompt-controlled outcomes over capture folders, any case set. Extends ../2026-12-20-gemini-3.8-flash/score.mjs with the
// city-only rules: dinner where the prompt asked for one, outdoor walks past sunset, and named sights.
// Usage: node docs/evaluations/2026-12-21-prompt-rewrite/score.mjs "$PWD" DIR...   (add --purposes to list meal purposes)
import fs from 'node:fs';
const args = process.argv.slice(2);
const showPurposes = args.includes('--purposes');
const [root, ...dirs] = args.filter(a => a !== '--purposes');
const { enforcePlannerConstraints } = await import(root + '/src/domains/planner/services/planner-constraints.mjs');
const { prepareGeneratedPlaces } = await import(root + '/src/domains/map/services/recommendation-place.mjs');
const min = t => /^\d\d:\d\d$/.test(t || '') ? +t.slice(0, 2) * 60 + +t.slice(3) : null;
const SIGHTS = ['park', 'museum', 'tourist_attraction'];
for (const dir of dirs) {
  const t = { errors: 0, visits: [], lunch: [0, 0], dinner: [0, 0], early: 0, tight: 0, rawOverlap: 0, idle: 0, dark: 0,
    named: [0, 0], inp: 0, out: 0, think: 0, ms: 0 };
  const purposes = [];
  for (const file of fs.readdirSync(dir).filter(f => f.endsWith('.capture.json')).sort()) {
    const cap = JSON.parse(fs.readFileSync(`${dir}/${file}`));
    if (cap.error || !cap.response) { t.errors++; t.visits.push('E'); continue; }
    t.inp += cap.usage.promptTokenCount; t.out += cap.usage.candidatesTokenCount; t.think += cap.usage.thoughtsTokenCount || 0; t.ms += cap.milliseconds;
    // The prompt itself says which days got a dinner instruction and which sunset.
    const promptDays = cap.prompt.split(/\n- \[Day /).slice(1);
    cap.response.days.forEach((d, k) => {
      const anchors = cap.request.dailyData[k].anchors;
      for (const i of d.scheduleItems) {
        if (anchors.some(a => min(i.time) < min(a.endTime) && min(i.endTime) > min(a.time))) t.rawOverlap++;
        if (SIGHTS.includes(i.placeIntent?.category)) { t.named[1]++; if (i.placeIntent.landmark) t.named[0]++; }
        if (['restaurant', 'cafe'].includes(i.placeIntent?.category)) purposes.push(`${cap.case} ${i.time} ${i.placeIntent.category}: ${i.placeIntent.purpose}`);
      }
    });
    const days = enforcePlannerConstraints(prepareGeneratedPlaces(cap.response.days, cap.request.budget), cap.request, 'ko');
    let n = 0;
    days.forEach((day, k) => {
      const want = cap.request.dailyData[k], text = promptDays[k] || '';
      const timed = day.scheduleItems.filter(i => min(i.endTime) !== null).sort((a, b) => min(a.time) - min(b.time));
      const opt = timed.filter(i => i.type !== 'AnchorSchedule'); n += opt.length;
      const meal = (from, to) => opt.some(i => i.placeIntent?.category === 'restaurant' && min(i.time) >= from && min(i.time) <= to);
      if (min(want.startTime) <= 690 && min(want.endTime) >= 810) { t.lunch[1]++; if (meal(660, 840)) t.lunch[0]++; }
      if (text.includes('Dinner on this day')) { t.dinner[1]++; if (meal(960, 1260)) t.dinner[0]++; }
      t.early += opt.filter(i => i.placeIntent?.category === 'restaurant' && min(i.time) < 660 && !/아침|브런치|조식|breakfast|brunch/i.test(i.title + (i.placeIntent.purpose || ''))).length;
      const sunset = min(text.match(/Sunset: about (\d\d:\d\d)/)?.[1]);
      if (sunset !== null) t.dark += opt.filter(i => i.placeIntent?.category === 'park' && min(i.endTime) > sunset).length;
      for (let j = 1; j < timed.length; j++) { const g = min(timed[j].time) - min(timed[j - 1].endTime); if (g >= 0 && g < 15) t.tight++; }
      let cur = min(day.scheduleItems[0].time), idle = 0;
      for (const i of timed) { idle = Math.max(idle, min(i.time) - cur); cur = Math.max(cur, min(i.endTime)); }
      t.idle = Math.max(t.idle, Math.max(idle, min(day.scheduleItems.at(-1).time) - cur));
    });
    t.visits.push(n);
  }
  console.log(dir.split('/').at(-1).padEnd(24), JSON.stringify({ visits: t.visits.join(','), errors: t.errors, lunch: t.lunch.join('/'),
    dinner: t.dinner.join('/'), named: t.named.join('/'), afterDark: t.dark, rawOverlap: t.rawOverlap, earlyMeal: t.early, under15: t.tight,
    maxIdle: t.idle, inTok: t.inp, outTok: t.out, thinkTok: t.think, sec: +(t.ms / 1000).toFixed(1) }));
  if (showPurposes) for (const p of purposes) console.log('   ', p);
}
