// Runs the production recommendPlaces end to end (Gemini search + formatter, Places lookups) on fixed cases and
// records what reached the user and why the rest was rejected. Costs Gemini grounding and up to 6 Places lookups per run.
// Usage: GEMINI_API_KEY=... GOOGLE_MAPS_SERVER_KEY=... node scripts/evaluate-recommendations.mjs --out NEW_DIR [--runs N] [--case ID] [--date YYYY-MM-DD]
import { createRequire } from 'node:module';
import { mkdir, readdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

const require = createRequire(import.meta.url);
const axios = require('../functions/node_modules/axios');
const { createPlaceRecommendations } = require('../functions/place-recommendations.js');

// More than 9 days ahead, so no weather call and every run sees the same "seasonal" weather.
const DATE = '2026-12-29';
export const recommendationCases = [
  ['seoul', 'KOR', 'ko', 'any'], ['seoul', 'KOR', 'ko', 'culture'], ['tokyo', 'JPN', 'ko', 'any'],
  ['danang', 'VNM', 'ko', 'food'], ['bangkok', 'THA', 'ko', 'indoor'], ['tokyo', 'JPN', 'en', 'any'],
].map(([cityId, country, lang, interest]) => ({ id: `${cityId}-${lang}-${interest}`,
  data: { cityId, country, date: DATE, lang, theme: null, budget: null, interest, excludedPlaces: [] } }));

async function runCase(recommend, data) {
  const rejected = [];
  let candidates = null;
  const saved = ['info', 'warn', 'error'].map(level => [level, console[level]]);
  const placesNone = [];
  console.warn = (tag, detail) => {
    if (tag === '[recommendPlaces] rejected') rejected.push(detail);
    if (tag === '[recommendPlaces] places-none') placesNone.push(detail);
  };
  console.info = (tag, detail) => { if (tag === '[recommendPlaces] succeeded') candidates = detail.candidates; };
  console.error = () => {};
  const started = Date.now();
  try {
    const result = await recommend({ data, rawRequest: {} });
    return { ms: Date.now() - started, candidates, rejected, placesNone, places: result.places.map(p => ({ name: p.place.displayName, kind: p.reasonKind,
      reason: p.reason })) };
  } catch (error) {
    return { ms: Date.now() - started, candidates: error.details?.candidates ?? null, rejected, placesNone, places: [], failure: error.details?.reason || 'error' };
  } finally { saved.forEach(([level, fn]) => { console[level] = fn; }); }
}

async function main() {
  const { values } = parseArgs({ options: { out: { type: 'string' }, runs: { type: 'string', default: '1' }, case: { type: 'string' }, date: { type: 'string', default: DATE } } });
  const keys = { gemini: process.env.GEMINI_API_KEY, maps: process.env.GOOGLE_MAPS_SERVER_KEY };
  if (!values.out || !keys.gemini || !keys.maps) throw new Error('Usage: GEMINI_API_KEY=... GOOGLE_MAPS_SERVER_KEY=... node scripts/evaluate-recommendations.mjs --out NEW_DIR [--runs N]');
  const out = resolve(values.out);
  await mkdir(out, { recursive: true });
  if ((await readdir(out)).length) throw new Error('Output directory must be empty');
  const recommend = createPlaceRecommendations({ axios, getKeys: () => keys, reserveRequest: async () => {} });
  const records = [];
  for (let run = 1; run <= Number(values.runs); run++) for (const { id, data } of recommendationCases.filter(c => !values.case || c.id === values.case)) {
    const record = { case: id, run, ...await runCase(recommend, { ...data, date: values.date }) };
    records.push(record);
    const gates = {};
    for (const { gate } of record.rejected) gates[gate] = (gates[gate] || 0) + 1;
    console.log(`${run} ${id}: candidates=${record.candidates} places=${record.places.length} grounded=${record.places.filter(p => p.kind === 'grounded').length} rejected=${JSON.stringify(gates)} ${record.failure || ''} ${(record.ms / 1000).toFixed(1)}s`);
  }
  await writeFile(join(out, 'runs.json'), JSON.stringify({ date: values.date, records }, null, 2) + '\n');
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
