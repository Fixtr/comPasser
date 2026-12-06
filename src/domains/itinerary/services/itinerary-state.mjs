import { normalizeData } from './itinerary-normalize.mjs';
import { assignStopIds } from './visited-stops.mjs';
import { isFixedPlace, recommendationFields } from '../../map/services/recommendation-place.mjs';

export const ITINERARY_SESSION_KEY = 'compasser.itineraries.v1';
const LEGACY_DRAFT_KEY = 'savedItineraryData';
const UNDELIVERED_LINK_KEY = 'compasser.undeliveredShare.v1';
const dayItems = (plan, index) => JSON.stringify(normalizeData(plan)?.days?.[index]?.scheduleItems ?? null);
const toggle = (list, value, on) => {
  const at = list.indexOf(value);
  if (on && at < 0) list.push(value);
  if (!on && at >= 0) list.splice(at, 1);
};
const validPlan = plan => {
  // Placeholder plans built before 2026-10-28 carry isFallback and can come back through browser session restore.
  if (plan?.isFallback) return false;
  const days = normalizeData(plan)?.days;
  return Array.isArray(days) && days.length > 0 && days.every(day => Array.isArray(day?.scheduleItems));
};

/**
 * A trip renamed while no trip page holds this tab's copy (the trips list opened first): rename it in the stored copy,
 * which the next trip page restores instead of reading the trip again. Mounted pages hear `itinerary-renamed` instead.
 */
export function renameStoredDocument(storage, userId, id, title) {
  const name = typeof title === 'string' ? title.trim() : '';
  if (!storage || !userId || !name) return false;
  try {
    const saved = JSON.parse(storage.getItem(ITINERARY_SESSION_KEY));
    if (saved?.version !== 1 || saved.userId !== userId || !Array.isArray(saved.entries)) return false;
    const hits = saved.entries.filter(entry => entry?.source?.kind === 'private' && entry.source.ownerId === userId && entry.source.id === id);
    if (!hits.length) return false;
    for (const entry of hits) entry.title = name;
    storage.setItem(ITINERARY_SESSION_KEY, JSON.stringify(saved));
    return true;
  } catch {
    // The name is already saved; only this tab's copy keeps the old one.
    return false;
  }
}

/**
 * 일정의 최신 데이터와 선택 날짜의 소유자. UI/인증/Firestore를 알지 않는다.
 * 메모리가 원본이고 sessionStorage는 새로고침 복원용 사본이다.
 * 같은 계정의 개인 일정·초안만 임시 저장하며, 공유 원본에는 쓰지 않는다.
 */
export function createItineraryState({ getStorage = () => null, onStorageError = () => {} } = {}) {
  const entries = new Map();
  let userId;
  let activeKey = null;
  let revision = 0;
  let storageWarning = false;

  const keyOf = source => source.kind === 'shared'
    ? `shared:${source.id}`
    : `${source.ownerId || 'guest'}:${source.kind}:${source.id || ''}`;
  const storage = operation => {
    try {
      const target = getStorage();
      if (!target) return false;
      operation(target);
      storageWarning = false;
      return true;
    } catch {
      if (!storageWarning) onStorageError();
      storageWarning = true;
      return false;
    }
  };
  const persist = () => {
    if (!userId) return;
    storage(target => {
      const personal = [...entries.values()].filter(entry => entry.source.kind !== 'shared' && entry.source.ownerId === userId);
      target.setItem(ITINERARY_SESSION_KEY, JSON.stringify({ version: 1, userId, entries: personal }));
      // 이전 형식은 새 형식의 기록이 성공한 뒤에만 걷어낸다.
      target.removeItem(LEGACY_DRAFT_KEY);
    });
  };
  const current = () => entries.get(activeKey) || null;
  const changed = () => { revision++; persist(); };
  // editedDays: days that differ from the version saved or opened in this tab (stop ids and resolved names included).
  // undoState[day]: that day's edited/dirty marks when its undo snapshot was taken, so undo can put them back.
  const recordEdit = (entry, index, day, snapshot) => {
    entry.editedDays ||= [];
    entry.dirtyDays ||= [];
    entry.undoState ||= {};
    if (snapshot) {
      (entry.undoByDay ||= {})[index] = structuredClone(day.scheduleItems);
      entry.undoState[index] = { edited: entry.editedDays.includes(index), dirty: entry.dirtyDays.includes(index) };
    }
    toggle(entry.editedDays, index, true);
    entry.unsaved = true;
  };
  /** Marks every day against what Firestore now holds for this entry. */
  const rebase = (entry, savedPlan) => {
    const days = normalizeData(entry.plan)?.days || [];
    entry.editedDays = days.flatMap((_, index) => dayItems(entry.plan, index) === dayItems(savedPlan, index) ? [] : [index]);
    for (const [index, items] of Object.entries(entry.undoByDay || {})) {
      // A snapshot without marks (older session copy) keeps its default dirty mark.
      (entry.undoState ||= {})[index] = { dirty: true, ...entry.undoState[index], edited: JSON.stringify(items) !== dayItems(savedPlan, Number(index)) };
    }
    entry.unsaved = entry.editedDays.length > 0;
  };
  const activate = key => {
    if (!entries.has(key)) return null;
    if (activeKey !== key) { activeKey = key; revision++; }
    return current();
  };

  return {
    get current() { return current(); },
    get revision() { return revision; },
    get userId() { return userId; },

    calendarTripKey() {
      const entry = current();
      if (!entry) return null;
      const { kind, id } = entry.source;
      if (kind !== 'draft') return `${kind}:${id}`;
      if (!entry.calendarDraftId) {
        entry.calendarDraftId = crypto.randomUUID();
        persist();
      }
      return `draft:${entry.calendarDraftId}`;
    },

    setUser(nextUserId) {
      const next = nextUserId || null;
      if (userId === next) return false;
      const initial = userId === undefined;
      userId = next;
      for (const [key, entry] of entries) {
        if (entry.source.kind !== 'shared') entries.delete(key);
      }
      if (!entries.has(activeKey)) activeKey = null;
      revision++;
      storage(target => {
        let saved = null;
        try { saved = JSON.parse(target.getItem(ITINERARY_SESSION_KEY)); } catch { /* 파손된 사본은 복원하지 않는다. */ }
        if (initial && userId && saved?.version === 1 && saved.userId === userId) {
          for (const entry of Array.isArray(saved.entries) ? saved.entries : []) {
            const source = entry?.source;
            if (!source || source.ownerId !== userId || !['draft', 'private'].includes(source.kind) || !validPlan(entry.plan)) continue;
            if (source.kind === 'private' && (typeof source.id !== 'string' || !source.id)) continue;
            const days = normalizeData(entry.plan).days;
            entry.dayIndex = Number.isInteger(entry.dayIndex) && days[entry.dayIndex] ? entry.dayIndex : 0;
            // Copies kept before the unsaved flag existed count as edited when they carry edit marks.
            if (source.kind === 'private' && entry.unsaved === undefined) entry.unsaved = Boolean(entry.dirtyDays?.length || Object.keys(entry.undoByDay || {}).length);
            // Copies kept before edited days were tracked never count as saved again on their own.
            if (!Array.isArray(entry.editedDays)) entry.editedDays = entry.unsaved ? days.map((_, index) => index) : [];
            // Old keys keep this device's marks. Notes trust the id alone; see the shortcut in privateStop (firestore-service.js).
            assignStopIds(entry.plan, { legacy: true });
            entries.set(keyOf(source), entry);
          }
        } else if (initial && userId && !saved) {
          // 기존 앱의 로그인된 탭에서 생성했던 초안을 한 번만 이전한다.
          let plan;
          try { plan = JSON.parse(target.getItem(LEGACY_DRAFT_KEY)); } catch { /* 잘못된 JSON은 무시한다. */ }
          if (validPlan(plan)) {
            assignStopIds(plan, { legacy: true });
            const source = { kind: 'draft', ownerId: userId };
            entries.set(keyOf(source), { source, plan, dayIndex: 0 });
          }
        } else {
          target.removeItem(ITINERARY_SESSION_KEY);
          target.removeItem(LEGACY_DRAFT_KEY);
          target.removeItem(UNDELIVERED_LINK_KEY);
        }
      });
      if (userId) persist();
      return true;
    },

    // title: the saved trip's name (private trips only; a draft or shared copy has none).
    open(plan, { kind = 'draft', id = null, savedFromDraft = false, title = null } = {}) {
      if (!validPlan(plan)) return null;
      if (!['draft', 'private', 'shared'].includes(kind)) return null;
      if (kind !== 'draft' && !id) return null;
      if (kind === 'private' && !userId) return null;
      assignStopIds(plan, { legacy: true });
      const source = kind === 'shared' ? { kind, id } : { kind, id, ownerId: userId || null };
      const entry = { source, plan, dayIndex: 0, dirtyDays: [], undoByDay: {}, undoState: {}, editedDays: [], ...(savedFromDraft ? { savedFromDraft } : {}), ...(kind === 'private' && title ? { title } : {}) };
      activeKey = keyOf(source);
      entries.set(activeKey, entry);
      changed();
      return entry;
    },

    activateDraft() {
      const key = keyOf({ kind: 'draft', ownerId: userId || null });
      return activate(key);
    },

    activateDocument(id, { sharedOnly = false, userId: requester = null } = {}) {
      // 로그인 후의 기존 /view는 개인 데이터를 우선한다. 공유 캐시로 대체하지 않는다.
      const source = sharedOnly || !requester
        ? { kind: 'shared', id }
        : { kind: 'private', id, ownerId: requester };
      if (source.kind === 'private' && requester !== userId) return null;
      const key = keyOf(source);
      return activate(key);
    },

    deactivate() { activeKey = null; revision++; },

    /** The trip the last draft became, for a /view whose draft is already saved. */
    get savedDraftId() {
      return [...entries.values()].reverse().find(entry => entry.savedFromDraft && entry.source.kind === 'private')?.source.id || null;
    },

    /** The trip was renamed (on the trips list): this account's open copy of it takes the new name. */
    renameDocument(id, title) {
      const name = typeof title === 'string' ? title.trim() : '';
      if (!name) return false;
      let renamed = false;
      for (const entry of entries.values()) {
        if (entry.source.kind !== 'private' || entry.source.ownerId !== userId || entry.source.id !== id || entry.title === name) continue;
        entry.title = name;
        renamed = true;
      }
      if (renamed) changed();
      return renamed;
    },

    forgetDocument(id) {
      let removed = false;
      for (const [key, entry] of entries) {
        if (entry.source.kind !== 'private' || entry.source.ownerId !== userId) continue;
        if (id !== null && entry.source.id !== id) continue;
        entries.delete(key);
        if (activeKey === key) activeKey = null;
        removed = true;
      }
      if (removed) changed();
    },

    selectDay(index) {
      const entry = current();
      if (!Number.isInteger(index) || !normalizeData(entry?.plan)?.days?.[index]) return false;
      if (entry.dayIndex !== index) { entry.dayIndex = index; changed(); }
      return true;
    },

    replaceDayItems(index, items, { undo = false } = {}) {
      const entry = current();
      const day = normalizeData(entry?.plan)?.days?.[index];
      if (!day || !Array.isArray(items)) return false;
      // A recalculation that lands on the same times is not an edit.
      if (!undo && JSON.stringify(items) === JSON.stringify(day.scheduleItems)) return true;
      // 저장한 일정이 저장본과 달라졌다는 표시(unsaved). dirtyDays(시간 재계산 필요)와는 별개다.
      recordEdit(entry, index, day, undo);
      day.scheduleItems = items;
      assignStopIds(entry.plan);
      changed();
      return true;
    },

    // Every user edit can be undone by default; only a trim that just shortens stays passes undo:false.
    editDayItems(index, items, { undo = true } = {}) {
      const entry=current();
      const day=normalizeData(entry?.plan)?.days?.[index];
      if (!day || entry.source.kind==='shared' || !Array.isArray(items)) return false;
      recordEdit(entry, index, day, undo);
      if (!undo) { delete entry.undoByDay?.[index]; delete entry.undoState[index]; }
      toggle(entry.dirtyDays, index, true);
      day.scheduleItems=items;assignStopIds(entry.plan);changed();return true;
    },
    undoDeletion(index) {
      const entry=current(),items=entry?.undoByDay?.[index];
      const day=normalizeData(entry?.plan)?.days?.[index];
      if(!items || !day || entry.source.kind==='shared') return false;
      // A snapshot without marks (an older session copy) is treated as differing from the saved trip.
      const marks = entry.undoState?.[index] || { edited: true, dirty: true };
      delete entry.undoByDay[index];
      delete entry.undoState?.[index];
      day.scheduleItems = items;
      assignStopIds(entry.plan);
      entry.editedDays ||= [];
      entry.dirtyDays ||= [];
      toggle(entry.editedDays, index, marks.edited);
      // A draft's restored day stays dirty, so automatic fitting and route improvement do not remove the restored visit again.
      toggle(entry.dirtyDays, index, marks.dirty || entry.source.kind !== 'private');
      entry.unsaved = entry.editedDays.length > 0;
      changed();
      return true;
    },
    /** The entry still on screen becomes the trip saved from it; edits made during the save stay unsaved. */
    adoptSaved(entry, id, savedPlan, title = null) {
      if (!entry || current() !== entry || !userId) return null;
      const source = { kind: 'private', id, ownerId: userId };
      const moved = { ...entry, source, ...(entry.source.kind === 'draft' ? { savedFromDraft: true } : {}), ...(title ? { title } : {}) };
      rebase(moved, savedPlan);
      // The shared original stays cached; a saved draft or a deleted trip's key would offer Save again.
      if (entry.source.kind !== 'shared') entries.delete(activeKey);
      activeKey = keyOf(source);
      entries.set(activeKey, moved);
      changed();
      return moved;
    },
    /** Firestore now holds savedPlan for this entry; it may have been edited or left meanwhile. */
    markSaved(entry = current(), savedPlan = entry?.plan) {
      if (!entry || !savedPlan) return;
      rebase(entry, savedPlan);
      changed();
    },
    markDayRecalculated(index) {
      const entry=current();if(!entry)return;
      entry.dirtyDays=(entry.dirtyDays || []).filter(day=>day!==index);changed();
    },
    resolvePlaces(index, places) {
      const items = normalizeData(current()?.plan)?.days?.[index]?.scheduleItems;
      if (!items || !Array.isArray(places) || !places.length) return;
      let updated = false;
      for (const result of places) {
        if (!result) continue; // map-view event payloads are untrusted
        const { index: itemIndex, name, address } = result;
        const item = items[itemIndex];
        if (item && !isFixedPlace(item) && Object.hasOwn(item, 'placeIntent') && Object.hasOwn(result, 'verifiedPlace')) {
          const fields = recommendationFields(item, result.verifiedPlace);
          fields.unresolvedReason = fields.placeStatus === 'unresolved' ? result.unresolvedReason || null : null;
          if (Object.entries(fields).some(([key, value]) => JSON.stringify(item[key]) !== JSON.stringify(value))) {
            Object.assign(item, fields);
            updated = true;
          }
          continue;
        }
        if (!item || (item.resolvedName === name && item.resolvedAddress === address)) continue;
        item.resolvedName = name;
        item.resolvedAddress = address;
        updated = true;
      }
      if (updated) changed();
    },

    /** A key of its own: each mounted view rewrites the entries key with only the trips it knows. */
    get undeliveredLink() {
      let link = null;
      storage(target => {
        try { link = JSON.parse(target.getItem(UNDELIVERED_LINK_KEY)); } catch { /* 파손된 사본은 쓰지 않는다. */ }
      });
      return link;
    },
    keepUndeliveredLink(link) {
      storage(target => {
        if (link) target.setItem(UNDELIVERED_LINK_KEY, JSON.stringify(link));
        else target.removeItem(UNDELIVERED_LINK_KEY);
      });
    },

    snapshot() {
      const entry = current();
      return entry ? structuredClone(entry) : null;
    },
  };
}
