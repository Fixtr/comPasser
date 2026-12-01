import test from 'node:test';
import assert from 'node:assert/strict';
import { createItineraryShareDelivery } from '../src/domains/itinerary/ui/itinerary-share-delivery.js';

const url = 'https://app.example/share/public123';

test('링크 복사는 주어진 URL만 클립보드에 전달한다', async () => {
  const copied = [];
  const delivery = createItineraryShareDelivery({
    browser: { navigator: { clipboard: { async writeText(value) { copied.push(value); } } } },
  });
  await delivery.copyLink(url);
  assert.deepEqual(copied, [url]);
});

test('클립보드 권한 오류는 화면이 알리고 재시도할 수 있도록 전달한다', async () => {
  const error = new Error('clipboard denied');
  const delivery = createItineraryShareDelivery({
    browser: { navigator: { clipboard: { async writeText() { throw error; } } } },
  });
  await assert.rejects(delivery.copyLink(url), thrown => thrown === error);
});
