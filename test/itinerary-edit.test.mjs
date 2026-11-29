import test from 'node:test';
import assert from 'node:assert/strict';

import { removeScheduleItem, moveScheduleItem, insertScheduleItem, isEditableItem } from '../src/domains/itinerary/services/itinerary-edit.mjs';

const day = () => ([
  { time: '09:00', endTime: '', type: 'departure', title: '출발' },
  { time: '10:00', endTime: '11:00', type: 'attraction', title: 'A' },
  { time: '11:30', endTime: '13:00', type: 'dining', title: 'B' },
  { time: '13:30', endTime: '14:30', type: 'attraction', title: 'C' },
  { time: '15:00', endTime: '', type: 'arrival', title: '도착' }
]);

const titles = (items) => items.map(i => i.title);

test('boundary items are not editable', () => {
  assert.equal(isEditableItem({ type: 'departure' }), false);
  assert.equal(isEditableItem({ type: 'arrival' }), false);
  assert.equal(isEditableItem({ type: 'attraction' }), true);
  assert.equal(isEditableItem({ type: 'AnchorSchedule' }), true, '필수 일정도 사용자가 뺄 수 있다');
});

test('removing a stop pulls the rest of the day forward', () => {
  // 삭제만 하고 시각을 그대로 두면 그 자리에 빈 시간이 남는다.
  const { items, removed } = removeScheduleItem(day(), 2); // B (11:30-13:00, 뒤 간격 30분)

  assert.equal(removed.title, 'B');
  assert.deepEqual(titles(items), ['출발', 'A', 'C', '도착']);
  assert.equal(items[2].time, '11:30', 'C 가 B 가 비운 자리로 당겨진다');
  assert.equal(items[2].endTime, '12:30', '체류 시간(1시간)은 유지된다');
  assert.equal(items[3].time, '13:00', '도착도 함께 당겨진다');
});

test('departure and arrival cannot be removed', () => {
  const original = day();
  assert.equal(removeScheduleItem(original, 0).removed, null);
  assert.equal(removeScheduleItem(original, 4).removed, null);
  assert.deepEqual(titles(removeScheduleItem(original, 0).items), titles(original));
});

test('removing with an invalid index changes nothing', () => {
  const original = day();
  assert.equal(removeScheduleItem(original, 99).removed, null);
  assert.equal(removeScheduleItem(original, -1).removed, null);
  assert.equal(removeScheduleItem(null, 0).removed, null);
});

test('moving swaps the content but keeps each time slot', () => {
  // 시각까지 따라 옮기면 옮긴 항목이 하루 흐름에서 벗어난 시각을 갖게 된다.
  const { items, moved } = moveScheduleItem(day(), 1, 1); // A 를 아래로

  assert.equal(moved, true);
  assert.deepEqual(titles(items), ['출발', 'B', 'A', 'C', '도착']);
  assert.equal(items[1].time, '10:00', '첫 슬롯의 시각은 그대로');
  assert.equal(items[2].time, '11:30', '두 번째 슬롯의 시각도 그대로');
});

test('a move that would cross a boundary is refused', () => {
  const original = day();
  // A(index 1)를 위로 옮기면 출발(index 0)과 바뀌게 된다.
  const up = moveScheduleItem(original, 1, -1);
  assert.equal(up.moved, false);
  assert.deepEqual(titles(up.items), titles(original));

  // C(index 3)를 아래로 옮기면 도착(index 4)과 바뀌게 된다.
  const down = moveScheduleItem(original, 3, 1);
  assert.equal(down.moved, false);
});

test('moving past either end of the list is refused', () => {
  const original = day();
  assert.equal(moveScheduleItem(original, 0, -1).moved, false);
  assert.equal(moveScheduleItem(original, 4, 1).moved, false);
  assert.equal(moveScheduleItem(original, 99, 1).moved, false);
});

test('edits never mutate the input array', () => {
  const original = day();
  const snapshot = JSON.parse(JSON.stringify(original));

  removeScheduleItem(original, 2);
  moveScheduleItem(original, 1, 1);

  assert.deepEqual(original, snapshot);
});

test('items with malformed times are handled without throwing', () => {
  const broken = [
    { time: 'x', endTime: 'y', type: 'attraction', title: 'A' },
    { time: '10:00', endTime: '11:00', type: 'attraction', title: 'B' }
  ];
  assert.doesNotThrow(() => removeScheduleItem(broken, 0));
  assert.doesNotThrow(() => moveScheduleItem(broken, 0, 1));
});

// The insert form takes a place only from the place search, like replacement.
const pick = name => ({ selectedPlace: { placeId: `p-${name}`, displayName: name, formattedAddress: `서울 ${name}`, lat: 37.55, lng: 126.99 } });

test('a new stop is inserted at the chosen position and pushes the rest back', () => {
  const { items, inserted } = insertScheduleItem(day(), 2, pick('남산타워'));

  assert.equal(inserted.title, '남산타워');
  assert.deepEqual(titles(items), ['출발', 'A', '남산타워', 'B', 'C', '도착']);
  assert.equal(items[2].time, '11:00', '앞 항목(A)이 끝난 직후부터 잡는다');
  assert.equal(items[2].endTime, '12:00', '기본 체류 1시간');
  assert.equal(items[3].time, '12:30', '뒤 항목은 새 장소가 쓴 만큼 밀린다');
});

test('an inserted stop is marked so the UI can distinguish it', () => {
  const { inserted } = insertScheduleItem(day(), 2, pick('남산타워'));
  assert.equal(inserted.addedByUser, true);
  assert.equal(inserted.type, 'attraction');
  // It carries the chosen place's identity, so the map does not guess it from a name.
  assert.equal(inserted.location, '서울 남산타워');
  assert.deepEqual(inserted.latLng, { lat: 37.55, lng: 126.99 });
  assert.equal(inserted.selectedPlace.placeId, 'p-남산타워');
  assert.ok(inserted.googleMapsUrl.includes('query_place_id=p-'));
});

test('a custom stay length is honoured', () => {
  const { items } = insertScheduleItem(day(), 2, { ...pick('X'), stayMinutes: 30 });
  assert.equal(items[2].time, '11:00');
  assert.equal(items[2].endTime, '11:30');
});

test('inserting before departure or after arrival is clamped inside the boundaries', () => {
  // 출발/도착은 사용자가 폼에서 정한 경계라 그 밖에는 넣을 수 없다.
  const before = insertScheduleItem(day(), 0, pick('X'));
  assert.equal(before.items.findIndex(i => i.title === 'X'), 1, '출발 뒤로 밀려 들어간다');

  const after = insertScheduleItem(day(), 99, pick('Y'));
  assert.equal(after.items.at(-1).type, 'arrival', '도착은 항상 마지막에 남는다');
  assert.equal(after.items.at(-2).title, 'Y');
});

test('an empty or typed-only place is rejected without changing anything', () => {
  const original = day();
  assert.equal(insertScheduleItem(original, 2, { title: '남산타워', location: '서울 남산타워' }).inserted, null);
  assert.equal(insertScheduleItem(original, 2, { selectedPlace: { displayName: '남산타워' } }).inserted, null);
  assert.equal(insertScheduleItem(original, 2, { title: '  ', location: '' }).inserted, null);
  assert.equal(insertScheduleItem(original, 2, {}).inserted, null);
  assert.equal(insertScheduleItem(original, 2, null).inserted, null);
  assert.deepEqual(titles(insertScheduleItem(original, 2, null).items), titles(original));
});

test('inserting never mutates the input array', () => {
  const original = day();
  const snapshot = JSON.parse(JSON.stringify(original));
  insertScheduleItem(original, 2, pick('X'));
  assert.deepEqual(original, snapshot);
});

// A confirmed reservation is a promise to a venue: editing other stops never moves it.
const reserved = () => ([
  { time: '09:00', endTime: '', type: 'departure', title: '출발' },
  { time: '10:00', endTime: '11:00', type: 'attraction', title: 'A' },
  { time: '12:18', endTime: '13:18', type: 'dining', title: 'L' },
  { time: '13:30', endTime: '13:50', type: 'cafe', title: 'B' },
  { time: '14:00', endTime: '15:30', type: 'AnchorSchedule', title: 'R' },
  { time: '16:00', endTime: '17:00', type: 'attraction', title: 'D' },
  { time: '18:00', endTime: '', type: 'arrival', title: '도착' }
]);

test('removing a stop before a reservation keeps the reservation time and leaves the gap', () => {
  const { items } = removeScheduleItem(reserved(), 2); // L, observed moving a 14:00 reservation to 12:18
  assert.deepEqual(titles(items), ['출발', 'A', 'B', 'R', 'D', '도착']);
  assert.deepEqual([items[2].time, items[2].endTime], ['12:18', '12:38'], 'stops before the reservation still close up');
  assert.deepEqual([items[3].time, items[3].endTime], ['14:00', '15:30']);
  assert.equal(items[4].time, '16:00', 'the reservation holds everything after it in place');
  assert.equal(items[5].time, '18:00');
});

test('inserting before a reservation does not push it', () => {
  const late = insertScheduleItem(reserved(), 4, pick('X')); // right before R
  assert.deepEqual([late.items[4].title, late.items[4].time, late.items[4].endTime], ['X', '13:50', '14:50']);
  assert.deepEqual([late.items[5].title, late.items[5].time], ['R', '14:00'], 'overlap is reported as lateness, not fixed by moving R');
  assert.equal(late.items[6].time, '16:00');

  const early = insertScheduleItem(reserved(), 2, pick('Y'));
  assert.deepEqual(early.items.map(i => i.time), ['09:00', '10:00', '11:00', '13:18', '14:30', '14:00', '16:00', '18:00']);
});

test('a flexible must-visit is not a reservation and still moves', () => {
  const day = reserved().map(i => i.title === 'R' ? { ...i, flexible: true } : i);
  assert.equal(removeScheduleItem(day, 2).items[3].time, '12:48');
});

test('a fixed reservation cannot be moved, and nothing can be moved into its slot', () => {
  const original = reserved();
  for (const [index, direction] of [[4, -1], [4, 1], [3, 1], [5, -1]]) {
    const result = moveScheduleItem(original, index, direction);
    assert.equal(result.moved, false, `${index} ${direction}`);
    assert.equal(result.items, original);
  }
  assert.equal(moveScheduleItem(original, 2, 1).moved, true, 'other stops still swap');
});

test('a move blocked by a reservation says so, other blocked moves do not', () => {
  const original = reserved();
  assert.equal(moveScheduleItem(original, 3, 1).reservation, true, 'into the reservation from above');
  assert.equal(moveScheduleItem(original, 5, -1).reservation, true, 'into the reservation from below');
  assert.equal(moveScheduleItem(original, 1, -1).reservation, undefined, 'into the departure stays generic');
  assert.equal(moveScheduleItem(original, 2, 1).reservation, undefined, 'a real move has no reason');
});
