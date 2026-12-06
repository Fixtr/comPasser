import { assignStopIds } from '../src/domains/itinerary/services/visited-stops.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createItineraryState, ITINERARY_SESSION_KEY, renameStoredDocument } from '../src/domains/itinerary/services/itinerary-state.mjs';

const plan = () => ({ request: { endTime: '20:00' }, days: [
  { day: 1, date: '2026-09-08', scheduleItems: [{ title: '출발', time: '09:00' }] },
  { day: 2, date: '2026-09-09', scheduleItems: [{ title: '방문지', time: '10:00' }] },
] });
function memoryStorage() {
  const values = new Map();
  return { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key) };
}
const make = (storage, user = 'owner') => {
  const state = createItineraryState({ getStorage: () => storage });
  state.setUser(user);
  return state;
};

test('편집·장소 확인·선택 날짜는 하나의 최신 상태와 복원 사본에 반영된다', () => {
  const storage = memoryStorage(), state = make(storage);
  state.open(plan());
  state.selectDay(1);
  state.replaceDayItems(1, [{ title: '추가한 장소', time: '21:30' }]);
  state.resolvePlaces(1, [{ index: 0, name: '확인된 이름', address: '주소' }]);
  const fresh = make(storage);
  const restored = fresh.activateDraft();
  assert.equal(restored.dayIndex, 1);
  assert.deepEqual(restored.plan, state.current.plan);
  assert.equal(restored.plan.days[1].scheduleItems[0].time, '21:30', '복원 과정에서 종료 시각에 맞춰 다시 잘라내지 않는다');
  assert.notEqual(restored.plan, state.current.plan);
});

test('초안·개인 일정·공유본을 번갈아 열어도 각각의 데이터와 선택 날짜가 유지된다', () => {
  const state = make(memoryStorage());
  const draft = state.open(plan());
  state.selectDay(1);
  const privateEntry = state.open(plan(), { kind: 'private', id: 'trip' });
  state.replaceDayItems(0, [{ title: '개인 일정 편집', time: '12:00' }]);
  state.open(plan(), { kind: 'shared', id: 'trip' });
  assert.equal(state.activateDraft(), draft);
  assert.equal(state.current.dayIndex, 1);
  assert.equal(state.activateDocument('trip', { userId: 'owner' }), privateEntry);
  assert.equal(state.current.plan.days[0].scheduleItems[0].title, '개인 일정 편집');
  assert.equal(state.activateDocument('trip', { sharedOnly: true }).source.kind, 'shared');
});

test('개인 일정의 로컬 편집도 같은 계정에서 새로고침하면 복원된다', () => {
  const storage = memoryStorage(), state = make(storage);
  state.open(plan(), { kind: 'private', id: 'trip' });
  state.replaceDayItems(0, [{ title: '수정함' }]);
  assert.equal(make(storage).activateDocument('trip', { userId: 'owner' }).plan.days[0].scheduleItems[0].title, '수정함');
});

test('개인 일정은 편집했을 때만 저장할 변경이 있다고 표시하고, 저장 표시는 수정 이력을 지우지 않는다', () => {
  const storage = memoryStorage(), state = make(storage);
  state.open(plan(), { kind: 'private', id: 'trip' });
  state.selectDay(1);
  state.resolvePlaces(1, [{ index: 0, name: '확인된 이름', address: '주소' }]);
  assert.ok(!state.current.unsaved, '열기·날짜 선택·장소 확인은 편집이 아니다');
  state.replaceDayItems(0, [{ title: '시간 수정', time: '12:00' }]);
  assert.equal(state.current.unsaved, true);
  assert.equal(make(storage).activateDocument('trip', { userId: 'owner' }).unsaved, true, '새로고침해도 남는다');
  state.editDayItems(1, [], { undo: true });
  state.markSaved();
  assert.ok(!state.current.unsaved);
  assert.deepEqual(state.current.dirtyDays, [1]);
  assert.ok(state.current.undoByDay[1]);
  assert.ok(!make(storage).activateDocument('trip', { userId: 'owner' }).unsaved);
});

test('저장 표시가 생기기 전에 편집한 개인 일정은 복원할 때 저장할 변경으로 본다', () => {
  const storage = memoryStorage();
  const entry = (id, edited) => ({ source: { kind: 'private', id, ownerId: 'owner' }, plan: plan(), dayIndex: 0,
    dirtyDays: edited ? [0] : [], undoByDay: {} });
  storage.setItem(ITINERARY_SESSION_KEY, JSON.stringify({ version: 1, userId: 'owner', entries: [entry('edited', true), entry('opened', false)] }));
  const state = make(storage);
  assert.equal(state.activateDocument('edited', { userId: 'owner' }).unsaved, true);
  assert.ok(!state.activateDocument('opened', { userId: 'owner' }).unsaved);
});

test('게스트와 다른 계정은 개인 캐시를 복원하지 못하고 계정 전환은 이전 사본을 비운다', () => {
  const storage = memoryStorage(), state = make(storage);
  state.open(plan(), { kind: 'private', id: 'trip' });
  state.open(plan());
  assert.equal(state.activateDocument('trip'), null);
  assert.equal(state.activateDocument('trip', { userId: 'other' }), null);
  const other = make(storage, 'other');
  assert.equal(other.activateDraft(), null);
  assert.equal(other.activateDocument('trip', { userId: 'other' }), null);
  state.setUser('other');
  assert.equal(state.current, null);
  assert.equal(state.activateDraft(), null);
});

test('로그아웃은 개인 사본을 비우지만 현재 공개 공유본은 계속 읽을 수 있다', () => {
  const storage = memoryStorage(), state = make(storage);
  state.open(plan());
  const shared = state.open(plan(), { kind: 'shared', id: 'public' });
  state.setUser(null);
  assert.equal(storage.getItem(ITINERARY_SESSION_KEY), null);
  assert.equal(state.current, shared);
  assert.equal(state.activateDraft(), null);
});

test('공유본은 개인 초안을 덮지 않고 공유 내용은 임시 저장소에 기록하지 않는다', () => {
  const storage = memoryStorage(), state = make(storage);
  state.open(plan());
  const sharedPlan = plan();
  sharedPlan.days[0].scheduleItems[0].title = '공유본만의 내용';
  state.open(sharedPlan, { kind: 'shared', id: 'public' });
  state.resolvePlaces(0, [{ index: 0, name: '공유 장소', address: '주소' }]);
  const saved = JSON.parse(storage.getItem(ITINERARY_SESSION_KEY));
  assert.equal(saved.entries.length, 1);
  assert.equal(saved.entries[0].source.kind, 'draft');
  assert.equal(storage.getItem(ITINERARY_SESSION_KEY).includes('공유본만의 내용'), false);
});

test('이전 savedItineraryData는 로그인된 탭에서 최신 형식으로 한 번만 이전한다', () => {
  const storage = memoryStorage();
  storage.setItem('savedItineraryData', JSON.stringify(plan()));
  const state = make(storage);
  const expected = plan();
  assignStopIds(expected, { legacy: true });
  assert.deepEqual(state.activateDraft().plan, expected);
  assert.equal(storage.getItem('savedItineraryData'), null);
  assert.equal(JSON.parse(storage.getItem(ITINERARY_SESSION_KEY)).userId, 'owner');
});

test('a restored draft keeps its calendar identity and the next draft gets another', () => {
  const storage = memoryStorage();
  storage.setItem('savedItineraryData', JSON.stringify(plan()));
  const state = make(storage);
  state.activateDraft();
  const key = state.calendarTripKey();
  const fresh = make(storage);
  fresh.activateDraft();
  assert.match(key, /^draft:/);
  assert.equal(fresh.calendarTripKey(), key);
  fresh.open(plan());
  assert.notEqual(fresh.calendarTripKey(), key);
  fresh.open(plan(), { kind: 'private', id: 'sameId' });
  assert.equal(fresh.calendarTripKey(), 'private:sameId');
  fresh.open(plan(), { kind: 'shared', id: 'sameId' });
  assert.equal(fresh.calendarTripKey(), 'shared:sameId');
});

test('예전 AI 실패 임시 일정은 세션 사본·이전 형식·새로 열기 어디서도 복원하지 않고 사본에서 지운다', () => {
  const placeholder = { ...plan(), isFallback: true, fallbackReason: 'error' };
  const session = memoryStorage();
  session.setItem(ITINERARY_SESSION_KEY, JSON.stringify({ version: 1, userId: 'owner', entries: [
    { source: { kind: 'draft', ownerId: 'owner' }, plan: placeholder, dayIndex: 0 },
  ] }));
  const restored = make(session);
  assert.equal(restored.activateDraft(), null);
  assert.deepEqual(JSON.parse(session.getItem(ITINERARY_SESSION_KEY)).entries, []);

  const legacy = memoryStorage();
  legacy.setItem('savedItineraryData', JSON.stringify(placeholder));
  assert.equal(make(legacy).activateDraft(), null);

  assert.equal(make(memoryStorage()).open(placeholder), null);
});

test('임시 저장 실패는 메모리 편집을 막지 않고 이전 형식도 지우지 않는다', () => {
  const values = memoryStorage();
  values.setItem('savedItineraryData', JSON.stringify(plan()));
  let warnings = 0;
  const state = createItineraryState({
    getStorage: () => ({ ...values, setItem() { throw new Error('quota'); } }),
    onStorageError: () => warnings++,
  });
  state.setUser('owner');
  state.activateDraft();
  state.replaceDayItems(0, [{ title: '수정됨' }]);
  state.selectDay(1);
  assert.equal(state.current.plan.days[0].scheduleItems[0].title, '수정됨');
  assert.equal(warnings, 1);
  assert.notEqual(values.getItem('savedItineraryData'), null);
});

test('파손된 JSON, 잘못된 일정과 선택 날짜는 안전하게 처리한다', () => {
  const storage = memoryStorage();
  storage.setItem(ITINERARY_SESSION_KEY, '{broken');
  assert.equal(make(storage).activateDraft(), null);
  const state = make(storage);
  assert.equal(state.open({ days: [] }), null);
  assert.equal(state.open({ days: [null] }), null);
  state.open(plan());
  assert.equal(state.selectDay(99), false);
  assert.equal(state.current.dayIndex, 0);
});

test('저장/공유용 스냅샷은 이후 편집과 분리되며 화면 전환도 리비전을 바꾼다', () => {
  const state = make(memoryStorage());
  state.open(plan());
  const snapshot = state.snapshot();
  state.replaceDayItems(0, [{ title: '이후 편집' }]);
  assert.equal(snapshot.plan.days[0].scheduleItems[0].title, '출발');
  state.open(plan(), { kind: 'shared', id: 'public' });
  const before = state.revision;
  state.activateDraft();
  assert.ok(state.revision > before);
});

test('삭제한 개인 일정은 캐시와 복원 사본에서 빠지며 공유본은 유지한다', () => {
  const storage = memoryStorage(), state = make(storage);
  state.open(plan(), { kind: 'private', id: 'trip' });
  const shared = state.open(plan(), { kind: 'shared', id: 'trip' });
  state.forgetDocument('trip');
  assert.equal(state.current, shared);
  assert.equal(state.activateDocument('trip', { userId: 'owner' }), null);
  assert.equal(make(storage).activateDocument('trip', { userId: 'owner' }), null);
});

test('개인 일정 일괄 삭제는 모든 문서 캐시만 제거하고 초안과 공유본은 건드리지 않는다', () => {
  const state = make(memoryStorage());
  state.open(plan());
  state.open(plan(), { kind: 'private', id: 'one' });
  state.open(plan(), { kind: 'private', id: 'two' });
  state.open(plan(), { kind: 'shared', id: 'public' });
  state.forgetDocument(null);
  assert.equal(state.activateDocument('one', { userId: 'owner' }), null);
  assert.equal(state.activateDocument('two', { userId: 'owner' }), null);
  assert.notEqual(state.activateDraft(), null);
  assert.notEqual(state.activateDocument('public', { sharedOnly: true }), null);
});

test('지도 결과에 빈 항목이 섞여도 나머지 장소는 확인된다', () => {
  const state = make(memoryStorage());
  state.open(plan());
  state.resolvePlaces(1, [null, { index: 0, name: '확인된 이름', address: '주소' }]);
  assert.equal(state.current.plan.days[1].scheduleItems[0].resolvedName, '확인된 이름');
});

test('되돌리기는 종류와 상관없이 마지막 편집 하나만 되돌리고, 체류 시간만 줄인 맞추기는 되돌릴 것을 남기지 않는다', () => {
  const state = make(memoryStorage());
  state.open(plan(), { kind: 'private', id: 'trip' });
  const original = structuredClone(state.current.plan.days[1].scheduleItems);
  // 장소 추가·이동·교체·동선 개선은 옵션 없이 editDayItems 를 부른다.
  const insert = () => state.editDayItems(1, [...state.current.plan.days[1].scheduleItems, { title: '추가한 장소', time: '12:00' }]);
  insert();
  assert.ok(state.undoDeletion(1));
  assert.deepEqual(state.current.plan.days[1].scheduleItems, original, '장소를 넣기 전으로 돌아간다');
  insert();
  const added = structuredClone(state.current.plan.days[1].scheduleItems);
  // 방문 시각 수정(visit-time-editor)은 replaceDayItems 로 바꾼다.
  state.replaceDayItems(1, [{ ...added[0], time: '10:30' }, added[1]], { undo: true });
  assert.ok(state.undoDeletion(1));
  assert.deepEqual(state.current.plan.days[1].scheduleItems, added, '시각을 고치기 전, 장소를 넣은 뒤로 돌아간다');
  assert.equal(state.undoDeletion(1), false, '한 단계만 되돌린다');
  insert();
  assert.ok(state.current.undoByDay[1]);
  state.editDayItems(1, [], { undo: false });
  assert.equal(state.current.undoByDay[1], undefined);
});

test('되돌려서 저장본과 같아지면 저장할 변경도 수정됨 표시도 없어지고, 저장본과 다르면 남는다', () => {
  const storage = memoryStorage();
  const opened = () => { const state = make(storage); state.open(plan(), { kind: 'private', id: 'trip' }); return state; };
  const edit = (state, day, title = '추가') => state.editDayItems(day, [...state.current.plan.days[day].scheduleItems, { title, time: '12:00' }]);
  const isClean = (entry, message) => { assert.ok(!entry.unsaved, message); assert.deepEqual(entry.dirtyDays, [], message); };
  const isEdited = (entry, day, message) => { assert.equal(entry.unsaved, true, message); assert.ok(entry.dirtyDays.includes(day), message); };

  let state = opened();
  edit(state, 1);
  state.undoDeletion(1);
  isClean(state.current, '한 번 편집하고 되돌리면 저장본 그대로다');

  state = opened();
  edit(state, 1);
  assert.equal(make(storage).activateDocument('trip', { userId: 'owner' }).unsaved, true);
  const restored = make(storage);
  restored.activateDocument('trip', { userId: 'owner' });
  restored.undoDeletion(1);
  isClean(restored.current, '새로고침한 사본에서 되돌려도 저장본이다');

  state = opened();
  edit(state, 1, '첫 편집');
  edit(state, 1, '둘째 편집');
  state.undoDeletion(1);
  isEdited(state.current, 1, '두 번 고치고 한 번 되돌리면 첫 편집이 남는다');

  state = opened();
  edit(state, 0);
  edit(state, 1);
  state.undoDeletion(1);
  assert.equal(state.current.unsaved, true, '다른 날의 편집이 남는다');
  assert.deepEqual(state.current.dirtyDays, [0]);
  state.undoDeletion(0);
  isClean(state.current, '두 날 모두 되돌리면 저장본이다');

  state = opened();
  edit(state, 1);
  // 시간 재계산은 되돌릴 것을 바꾸지 않고 덮어쓴다.
  state.replaceDayItems(1, state.current.plan.days[1].scheduleItems.map(item => ({ ...item, time: '13:00' })));
  state.undoDeletion(1);
  isClean(state.current, '편집 뒤 시간을 다시 맞춰도 되돌리면 저장본이다');

  state = opened();
  edit(state, 1);
  state.markSaved();
  state.undoDeletion(1);
  assert.equal(state.current.unsaved, true, '저장한 뒤 되돌리면 저장본과 다르다');
  assert.deepEqual(state.current.editedDays, [1]);

  state = opened();
  edit(state, 1);
  state.markDayRecalculated(1);
  state.markSaved();
  edit(state, 1, '저장 뒤 편집');
  state.undoDeletion(1);
  assert.ok(!state.current.unsaved, '저장본으로 돌아간다');
  assert.deepEqual(state.current.dirtyDays, [], '저장할 때 시간이 맞던 날은 되돌려도 맞다');

  state = opened();
  state.selectDay(1);
  edit(state, 1);
  state.replaceDayItems(1, state.current.plan.days[1].scheduleItems);
  state.undoDeletion(1);
  isClean(state.current, '같은 내용으로 다시 맞춘 것은 편집이 아니다');
});

test('시간을 다시 맞춰도 바뀐 것이 없으면 저장할 변경이 생기지 않는다', () => {
  const state = make(memoryStorage());
  state.open(plan(), { kind: 'private', id: 'trip' });
  state.replaceDayItems(1, structuredClone(state.current.plan.days[1].scheduleItems));
  assert.ok(!state.current.unsaved);
});

test('되돌릴 기록이 없던 예전 사본은 되돌려도 저장할 변경으로 남는다', () => {
  const storage = memoryStorage();
  const old = plan();
  assignStopIds(old, { legacy: true });
  storage.setItem(ITINERARY_SESSION_KEY, JSON.stringify({ version: 1, userId: 'owner', entries: [{ source: { kind: 'private', id: 'trip', ownerId: 'owner' }, plan: old, dayIndex: 1,
    dirtyDays: [1], undoByDay: { 1: old.days[1].scheduleItems }, unsaved: true }] }));
  const state = make(storage);
  state.activateDocument('trip', { userId: 'owner' });
  assert.ok(state.undoDeletion(1));
  assert.equal(state.current.unsaved, true);
  assert.deepEqual(state.current.dirtyDays, [1]);
});

test('초안에서 되돌린 날은 시간을 다시 맞출 날로 남아, 자동 맞춤이 되돌린 장소를 다시 빼지 않는다', () => {
  const state = make(memoryStorage());
  state.open(plan());
  state.replaceDayItems(1, [], { undo: true });
  assert.ok(state.undoDeletion(1));
  assert.deepEqual(state.current.dirtyDays, [1]);
});

test('표시가 없던 예전 되돌리기 기록은 저장한 뒤 되돌려도 수정됨으로 남는다', () => {
  const storage = memoryStorage();
  const old = plan();
  assignStopIds(old, { legacy: true });
  storage.setItem(ITINERARY_SESSION_KEY, JSON.stringify({ version: 1, userId: 'owner', entries: [{ source: { kind: 'private', id: 'trip', ownerId: 'owner' }, plan: old, dayIndex: 1,
    dirtyDays: [], undoByDay: { 1: [] }, unsaved: false }] }));
  const state = make(storage);
  state.activateDocument('trip', { userId: 'owner' });
  state.markSaved();
  state.undoDeletion(1);
  assert.deepEqual(state.current.dirtyDays, [1]);
  assert.equal(state.current.unsaved, true);
});

test('저장한 일정의 이름은 열 때 받고, 이름을 바꾸면 그 일정만 바뀌며 새로고침해도 남는다', () => {
  const storage = memoryStorage();
  const state = make(storage);
  const shared = state.open(plan(), { kind: 'shared', id: 'trip', title: '공유본에는 이름이 없다' });
  assert.equal(shared.title, undefined);
  const other = state.open(plan(), { kind: 'private', id: 'other', title: '다른 일정' });
  const trip = state.open(plan(), { kind: 'private', id: 'trip', title: '도쿄 · 9월 8일~9월 9일 · 1박 2일' });
  assert.equal(trip.title, '도쿄 · 9월 8일~9월 9일 · 1박 2일');
  const revision = state.revision;
  assert.equal(state.renameDocument('trip', '엄마랑 도쿄'), true);
  assert.ok(state.revision > revision, '이름이 바뀌면 화면이 다시 그려질 수 있게 판이 바뀐다');
  assert.equal(trip.title, '엄마랑 도쿄');
  assert.equal(other.title, '다른 일정');
  assert.equal(shared.title, undefined);
  // 이름이 같거나 비었거나 모르는 일정이면 아무것도 바꾸지 않는다.
  assert.equal(state.renameDocument('trip', '엄마랑 도쿄'), false);
  assert.equal(state.renameDocument('trip', '  '), false);
  assert.equal(state.renameDocument('missing', '이름'), false);
  assert.equal(trip.title, '엄마랑 도쿄');

  const restored = make(storage);
  assert.equal(restored.activateDocument('trip', { userId: 'owner' }).title, '엄마랑 도쿄');
});

test('초안이 저장되면 저장한 이름을 갖는다', () => {
  const state = make(memoryStorage());
  const draft = state.open(plan());
  assert.equal(draft.title, undefined);
  const saved = state.adoptSaved(draft, 'saved', plan(), '도쿄 · 9월 8일~9월 9일 · 1박 2일');
  assert.equal(saved.title, '도쿄 · 9월 8일~9월 9일 · 1박 2일');
  assert.equal(state.current, saved);
});

test('일정 화면이 열려 있지 않을 때 바꾼 이름도 탭의 복원 사본에 남는다', () => {
  const storage = memoryStorage();
  const state = make(storage);
  state.open(plan(), { kind: 'private', id: 'trip', title: '도쿄 · 9월 8일~9월 9일 · 1박 2일' });
  state.open(plan(), { kind: 'private', id: 'other', title: '다른 일정' });
  const before = storage.getItem(ITINERARY_SESSION_KEY);
  // 다른 계정, 없는 일정, 빈 이름은 사본을 건드리지 않는다.
  assert.equal(renameStoredDocument(storage, 'intruder', 'trip', '남의 이름'), false);
  assert.equal(renameStoredDocument(storage, 'owner', 'missing', '이름'), false);
  assert.equal(renameStoredDocument(storage, 'owner', 'trip', '  '), false);
  assert.equal(storage.getItem(ITINERARY_SESSION_KEY), before);

  assert.equal(renameStoredDocument(storage, 'owner', 'trip', ' 엄마랑 도쿄 '), true);
  const restored = make(storage);
  assert.equal(restored.activateDocument('trip', { userId: 'owner' }).title, '엄마랑 도쿄');
  assert.equal(restored.activateDocument('other', { userId: 'owner' }).title, '다른 일정');
  // 사본이 없거나, 깨졌거나, 저장소를 못 쓰면 조용히 넘어간다(이름은 이미 저장됐다).
  assert.equal(renameStoredDocument(memoryStorage(), 'owner', 'trip', '이름'), false);
  const broken = memoryStorage();
  broken.setItem(ITINERARY_SESSION_KEY, '{');
  assert.equal(renameStoredDocument(broken, 'owner', 'trip', '이름'), false);
  assert.equal(renameStoredDocument({ getItem() { throw new Error('blocked'); } }, 'owner', 'trip', '이름'), false);
  assert.equal(renameStoredDocument(null, 'owner', 'trip', '이름'), false);
});
