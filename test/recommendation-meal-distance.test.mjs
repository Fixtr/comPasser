import test from 'node:test';
import assert from 'node:assert/strict';
import { GeocodingService } from '../src/domains/map/services/geocoding-service.js';

// Production Sapporo day: lunch after Hokkaido Jingu resolved to Susukino, 3.5 km back downtown, before a park beside the shrine.
const shrine = { placeId:'shrine', displayName:'Hokkaido Jingu', formattedAddress:'474 Miyagaoka, Sapporo', lat:43.0544, lng:141.3076 };
const place = (id, lat, lng, category) => ({ id, displayName:id, formattedAddress:`${id}, Sapporo`, location:{ lat, lng },
  types:[category], businessStatus:'OPERATIONAL', addressComponents:[{ types:['country'], shortText:'JP' }] });
const geocoder = places => new GeocodingService({ importLibrary:async () => ({ Place:{ searchByText:async () => ({ places }) } }) }, { countryCode:'JP' });
const item = category => ({ type:'dining', time:'13:00', endTime:'14:00', placeIntent:{ purpose:'고급 홋카이도 식당', category, nearLocation:'Hokkaido Jingu' } });

test('a meal stop takes the nearest acceptable venue to the previous stop, not Google\'s first downtown match', async () => {
  const results = [place('susukino', 43.0548, 141.3507, 'restaurant'), place('maruyama', 43.0555, 141.3150, 'restaurant')];
  const found = await geocoder(results).resolveRecommendation(item('restaurant'), shrine, new Set(), 6000, '', shrine);
  assert.equal(found.verifiedPlace.placeId, 'maruyama');
});

test('sights keep Google\'s relevance order', async () => {
  const results = [place('far-sight', 43.0548, 141.3507, 'tourist_attraction'), place('near-sight', 43.0555, 141.3150, 'tourist_attraction')];
  const found = await geocoder(results).resolveRecommendation(item('tourist_attraction'), shrine, new Set(), 6000, '', shrine);
  assert.equal(found.verifiedPlace.placeId, 'far-sight');
});

test('a meal outside Google\'s top five stays behind them even when it is closer', async () => {
  const far = id => place(id, 43.0548, 141.3507, 'restaurant');
  const results = [far('top'), far('b'), far('c'), far('d'), far('e'), place('sixth-next-door', 43.0546, 141.3080, 'restaurant')];
  const found = await geocoder(results).resolveRecommendation(item('restaurant'), shrine, new Set(), 6000, '', shrine);
  assert.equal(found.verifiedPlace.placeId, 'top');
});
