import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getCurrentUser, logout, requireRecentLoginForDeletion } from '../../auth/services/firebase-auth.js';
import { accountDeletionClient } from '../services/account-deletion-api.js';
import { loadFirestore } from '../../../lib/firestore-lazy.mjs';
import { createEmptyProfile, createProfileService, defaultAvatarUrl } from '../services/profile-service.mjs';
import { offlineTrips } from '../../itinerary/services/offline-trips.mjs';
import { renameStoredDocument } from '../../itinerary/services/itinerary-state.mjs';
import { getUserItineraries, deleteItinerary, renameItinerary, saveItinerary } from '../../itinerary/services/firestore-service.js';
import { buildItineraryTitle, itineraryCity } from '../../itinerary/services/itinerary-title.mjs';
import { shiftItineraryDates, itineraryStartDate, copyTitle } from '../../itinerary/services/itinerary-duplicate.mjs';
import { todayString } from '../../planner/services/trip-date.mjs';
import { unblockAllAuthors } from '../../itinerary/services/blocked-authors.mjs';
import { icons } from '../../../ui/icons.js';
import { showToast, showErrorToast } from '../../../utils/toast.js';
import { showConfirm } from '../../../utils/confirm-dialog.js';
import { t, getLang, setLang } from '../../../utils/i18n.js';
import './profile-view.css';

const DELETION_STATUS_KEYS = {
  checking: 'accountDeletionChecking',
  pending: 'accountDeletionPending',
  blocked: 'accountDeletionBlocked',
  unknown: 'accountDeletionUnknown',
  completed: 'accountDeletionCompleted',
};

const PUBLIC_DELETION_STATUS_KEYS = {
  pending: 'accountDeletionPending',
  blocked: 'accountDeletionBlocked',
  completed: 'accountDeletionCompletedPublic',
  unknown: 'accountDeletionUnknown',
};

const LOCKED_DELETION_STATES = new Set(['checking', 'pending', 'unknown', 'blocked', 'completed']);

function normalizeTab(tabId) {
  if (tabId === 'personal-info') return 'personal';
  if (tabId === 'my-trips') return 'trips';
  if (tabId === 'personal' || tabId === 'trips' || tabId === 'security') return tabId;
  return 'personal';
}

function useLangState() {
  const [lang, setCurrentLang] = useState(() => getLang());
  useEffect(() => {
    const sync = () => setCurrentLang(getLang());
    window.addEventListener('i18n-changed', sync);
    return () => window.removeEventListener('i18n-changed', sync);
  }, []);
  return lang;
}

function tripCityPrefix(item, title, lang) {
  const city = itineraryCity(item.itineraryPlan, lang);
  return city && !['ko', 'en'].some(code => title.includes(itineraryCity(item.itineraryPlan, code))) ? `${city} · ` : '';
}

function formatLoginMethod(user) {
  if (!user) return '';
  const providers = user.providerData?.map(provider => (
    provider.providerId === 'password' ? t('labelEmail')
      : provider.providerId === 'google.com' ? 'Google'
        : provider.providerId
  ));
  return providers?.length ? providers.join(' / ') : (user.email ? t('labelEmail') : '—');
}

function TripCard({ item, lang, isOffline, onView, onDuplicate, onDelete, onRenamed, onOfflineChanged }) {
  const [renaming, setRenaming] = useState(false);
  const [renameText, setRenameText] = useState('');
  const [renameBusy, setRenameBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const renameInputRef = useRef(null);
  const publicHostRef = useRef(null);

  const dateObj = item.createdAt?.toDate?.() || new Date(item.createdAtMillis || item.savedAt || Date.now());
  const dateString = dateObj.toLocaleDateString(lang === 'en' ? 'en-US' : 'ko-KR', { year: 'numeric', month: 'long', day: 'numeric' });
  const anchorsCount = item.itineraryPlan?.days?.reduce((acc, day) => acc + (day.scheduleItems?.filter(i => i.type === 'AnchorSchedule').length || 0), 0) || 0;
  const tripTitle = item.title || buildItineraryTitle(item.itineraryPlan, lang);
  const anchorSuffix = anchorsCount > 0 ? ` · ${t('flowPlaces')} ${anchorsCount}` : '';
  const uid = getCurrentUser()?.uid;
  const savedOffline = offlineTrips.get(uid, item.id);

  useEffect(() => {
    if (renaming && renameInputRef.current) {
      renameInputRef.current.focus();
      renameInputRef.current.select();
    }
  }, [renaming]);

  const startRename = (e) => {
    e.stopPropagation();
    setRenameText(tripTitle);
    setRenaming(true);
  };

  const commitRename = async () => {
    const input = renameInputRef.current;
    const next = renameText.trim();
    if (!next) {
      input?.setCustomValidity(t('tripNameRequired'));
      input?.reportValidity();
      return;
    }
    if (next === tripTitle) {
      setRenaming(false);
      return;
    }
    setRenameBusy(true);
    try {
      await renameItinerary(item.id, next);
      const currentUid = getCurrentUser()?.uid;
      try { renameStoredDocument(globalThis.sessionStorage, currentUid, item.id, next); } catch { /* Storage blocked */ }
      window.dispatchEvent(new CustomEvent('itinerary-renamed', { detail: { id: item.id, userId: currentUid, title: next } }));
      onRenamed(item.id, next);
      setRenaming(false);
    } catch (error) {
      console.error('Rename failed:', error);
      input?.setCustomValidity(t('tripRenameFailed'));
      input?.reportValidity();
      setTimeout(() => input?.setCustomValidity(''), 0);
    } finally {
      setRenameBusy(false);
    }
  };

  const handleToggleOffline = () => {
    try {
      if (savedOffline) offlineTrips.remove(uid, item.id);
      else offlineTrips.save(uid, item);
      onOfflineChanged();
    } catch {
      showErrorToast(t('offlineFailed'));
    }
  };

  const handleDelete = async (e) => {
    e.stopPropagation();
    if (navigator.onLine === false) return;
    const userId = getCurrentUser()?.uid;
    const ok = await showConfirm({
      title: t('tripDeleteTitle'),
      message: t('tripDeleteMessage'),
      confirmText: t('deleteBtn'),
      cancelText: t('cancelBtn'),
    });
    if (ok && userId && getCurrentUser()?.uid === userId) {
      try {
        await deleteItinerary(item.id);
        try { offlineTrips.remove(userId, item.id); } catch { showErrorToast(t('offlineFailed')); }
        window.dispatchEvent(new CustomEvent('itinerary-deleted', { detail: { id: item.id, userId } }));
        setDeleting(true);
        setTimeout(() => onDelete(item.id), 300);
      } catch {
        showErrorToast(t('tripDeleteFailed'));
      }
    }
  };

  return (
    <div className="trip-card" style={deleting ? { opacity: 0.5, pointerEvents: 'none' } : undefined}>
      <div className="trip-info">
        <div className="trip-title-row" data-editing={renaming ? 'true' : 'false'}>
          {renaming ? (
            <>
              <input
                ref={renameInputRef}
                className="rename-input"
                type="text"
                maxLength={100}
                aria-label={t('itineraryNameAria')}
                value={renameText}
                onClick={e => e.stopPropagation()}
                onChange={(e) => {
                  e.target.setCustomValidity('');
                  setRenameText(e.target.value);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') { e.preventDefault(); void commitRename(); }
                  if (e.key === 'Escape') { e.preventDefault(); setRenaming(false); }
                }}
              />
              <button
                type="button"
                className="btn-rename-save"
                disabled={renameBusy}
                onClick={(e) => { e.stopPropagation(); void commitRename(); }}
              >
                {renameBusy ? t('savingBtn') : t('saveBtn')}
              </button>
              <button
                type="button"
                className="btn-rename-cancel"
                onClick={(e) => { e.stopPropagation(); setRenaming(false); }}
              >
                {t('cancelBtn')}
              </button>
            </>
          ) : (
            <>
              <span className="trip-title">{tripTitle}</span>
              <span className="trip-anchor-suffix">{anchorSuffix}</span>
              <button
                type="button"
                className="btn-rename"
                title={t('renameTitle')}
                aria-label={t('renameAria')}
                disabled={isOffline}
                onClick={startRename}
                dangerouslySetInnerHTML={{ __html: icons.pencil }}
              />
            </>
          )}
        </div>
        <div className="trip-date">
          <span className="trip-city">{tripCityPrefix(item, tripTitle, lang)}</span>
          {t('savedOn').replace('{0}', dateString)}
        </div>
      </div>

      <div className="trip-actions">
        <button type="button" className="btn-view" data-id={item.id} onClick={(e) => { e.stopPropagation(); onView(item); }}>
          {t('viewBtn')}
        </button>
        <button
          type="button"
          className="btn-duplicate"
          disabled={isOffline}
          onClick={(e) => { e.stopPropagation(); onDuplicate(item, e.currentTarget); }}
        >
          {t('duplicateBtn')}
        </button>
        <button
          type="button"
          className="btn-public-course"
          disabled={isOffline}
          onClick={() => {
            const host = publicHostRef.current;
            if (host) void import('./profile-public-course.js').then(({ editPublicCourse }) => editPublicCourse(item, host));
          }}
        >
          {t('publicCourseManage')}
        </button>
        <button type="button" className="btn-offline" disabled={isOffline} onClick={handleToggleOffline}>
          {t(savedOffline ? 'offlineRemove' : 'offlineSave')}
        </button>
        <span className="offline-badge">{savedOffline ? t('offlineSaved') : ''}</span>
        <button type="button" className="btn-delete-trip" data-id={item.id} disabled={isOffline} onClick={handleDelete}>
          {t('deleteBtn')}
        </button>
      </div>
      <div ref={publicHostRef} />
    </div>
  );
}

export function ProfileView({ tab = 'personal', active = false, standaloneTrips = false, generationCredits }) {
  const lang = useLangState();
  const activeTab = normalizeTab(tab);

  const profileService = useMemo(() => createProfileService({
    getCurrentUser,
    loadFirestore,
    requireRecentLogin: requireRecentLoginForDeletion,
    requestAccountDeletion: userId => accountDeletionClient.request(userId),
  }), []);

  const [authUser, setAuthUser] = useState(() => getCurrentUser());
  const [userData, setUserData] = useState(() => createEmptyProfile());
  const [editingField, setEditingField] = useState(null);
  const [birthdayDraft, setBirthdayDraft] = useState('');
  const birthdayInputRef = useRef(null);

  const [itineraries, setItineraries] = useState([]);
  const [itinerariesStatus, setItinerariesStatus] = useState('idle'); // idle | loading | ready | error
  const [, setOfflineTick] = useState(0);
  const [isOffline, setIsOffline] = useState(() => navigator.onLine === false);
  const loadingItinerariesRef = useRef(false);
  const listRef = useRef(null);
  const pendingFocusRef = useRef(null);

  // Duplicate modal state
  const [duplicateOpen, setDuplicateOpen] = useState(false);
  const [duplicateDate, setDuplicateDate] = useState('');
  const [duplicateBusy, setDuplicateBusy] = useState(false);
  const duplicateContextRef = useRef(null);
  const duplicateInputRef = useRef(null);
  const duplicateCancelRef = useRef(null);
  const duplicateConfirmRef = useRef(null);

  // Account deletion state
  const [deletionState, setDeletionState] = useState(null);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleteConfirmBusy, setDeleteConfirmBusy] = useState(false);
  const [deleteCancelDisabled, setDeleteCancelDisabled] = useState(false);
  const [deleteConfirmLabelKey, setDeleteConfirmLabelKey] = useState('confirmDeleteAccountBtn');
  const deletionWatchRef = useRef(null);
  const deletionTimerRef = useRef(null);
  const finishingDeletionRef = useRef(false);
  const deletionCancelledRef = useRef(false);
  const deletionStartedRef = useRef(false);
  const deletionStateRef = useRef(null);
  deletionStateRef.current = deletionState;

  const applyDeletionStatus = useCallback(async (status, userId, identityCreatedAt = getCurrentUser()?.metadata?.creationTime) => {
    if (getCurrentUser()?.uid !== userId || getCurrentUser()?.metadata?.creationTime !== identityCreatedAt) return;
    if (status.state === 'not-found' && ['pending', 'completed', 'blocked'].includes(deletionStateRef.current)) return;
    deletionStateRef.current = status.state;
    setDeletionState(status.state);
    if (status.state !== 'completed' || finishingDeletionRef.current) return;
    finishingDeletionRef.current = true;
    try {
      window.dispatchEvent(new CustomEvent('itinerary-deleted', { detail: { id: null, userId } }));
      await logout();
      if (!getCurrentUser()) window.location.href = '/account-deletion-status';
    } catch (error) {
      console.error('Completed deletion sign-out failed:', error);
      if (getCurrentUser()?.uid === userId) showErrorToast(t('accountDeletionSignOutFailed'));
    } finally {
      finishingDeletionRef.current = false;
    }
  }, []);

  const watchDeletion = useCallback((user, { restart = false } = {}) => {
    if (!restart && deletionWatchRef.current?.user === user) return;
    clearTimeout(deletionTimerRef.current);
    const watch = user ? { user } : null;
    deletionWatchRef.current = watch;
    if (!restart) {
      const next = user ? 'checking' : null;
      deletionStateRef.current = next;
      setDeletionState(next);
    }
    if (!watch) return;
    const stillCurrent = () => deletionWatchRef.current === watch
      && getCurrentUser()?.uid === user.uid
      && getCurrentUser()?.metadata?.creationTime === user.metadata?.creationTime;
    const check = async () => {
      if (!stillCurrent()) return;
      try {
        const status = await accountDeletionClient.status(user);
        if (!stillCurrent()) return;
        if (status.state === 'not-found' && accountDeletionClient.hasReceipt(user)) {
          deletionStateRef.current = 'unknown';
          setDeletionState('unknown');
        } else {
          await applyDeletionStatus(status, user.uid, user.metadata?.creationTime);
        }
        if (status.state === 'completed' || status.state === 'blocked'
          || (status.state === 'not-found' && !accountDeletionClient.hasReceipt(user))) return;
      } catch {
        if (!stillCurrent()) return;
        const next = accountDeletionClient.hasReceipt(user) ? 'unknown' : null;
        deletionStateRef.current = next;
        setDeletionState(next);
      }
      if (stillCurrent()) {
        deletionTimerRef.current = setTimeout(check, 15_000);
      }
    };
    void check();
  }, [applyDeletionStatus]);

  const loadUserData = useCallback(async () => {
    const user = getCurrentUser();
    setAuthUser(user);
    watchDeletion(user);
    if (!user) return;
    try {
      const result = await profileService.loadProfile();
      if (!result || result.userId !== getCurrentUser()?.uid) return;
      setUserData(result.profile);
    } catch (error) {
      console.error('Error loading extended profile:', error);
    }
  }, [profileService, watchDeletion]);

  const fetchItineraries = useCallback(async () => {
    const user = getCurrentUser();
    const offline = navigator.onLine === false;
    setIsOffline(offline);
    if (!user || loadingItinerariesRef.current) return;
    if (offline) {
      setItineraries(offlineTrips.list(user.uid));
      setItinerariesStatus('ready');
      return;
    }
    loadingItinerariesRef.current = true;
    setItinerariesStatus('loading');
    try {
      const items = await getUserItineraries(user.uid);
      if (getCurrentUser()?.uid !== user.uid) return;
      if (navigator.onLine === false) {
        setIsOffline(true);
        setItineraries(offlineTrips.list(user.uid));
      } else {
        setItineraries(items);
        try { offlineTrips.refresh(user.uid, items); } catch { showToast(t('offlineFailed'), { tone: 'warning' }); }
      }
      setItinerariesStatus('ready');
    } catch (error) {
      if (getCurrentUser()?.uid !== user.uid) return;
      console.error('Failed to fetch itineraries:', error);
      setItinerariesStatus('error');
    } finally {
      loadingItinerariesRef.current = false;
    }
  }, []);

  useEffect(() => {
    if (!active) return undefined;
    void loadUserData();
    void fetchItineraries();
    return undefined;
  }, [active, activeTab, loadUserData, fetchItineraries]);

  useEffect(() => {
    const onNetwork = () => { void fetchItineraries(); };
    window.addEventListener('offline', onNetwork);
    window.addEventListener('online', onNetwork);
    return () => {
      window.removeEventListener('offline', onNetwork);
      window.removeEventListener('online', onNetwork);
      clearTimeout(deletionTimerRef.current);
      deletionWatchRef.current = null;
    };
  }, [fetchItineraries]);

  useEffect(() => {
    if (editingField === 'birthday') birthdayInputRef.current?.focus();
  }, [editingField]);

  useEffect(() => {
    if (duplicateOpen) duplicateInputRef.current?.focus();
  }, [duplicateOpen]);

  // After duplicating and refreshing itineraries, focus the copied trip's View button.
  useEffect(() => {
    if (itinerariesStatus !== 'ready' || !pendingFocusRef.current) return;
    const { newId, origId } = pendingFocusRef.current;
    pendingFocusRef.current = null;
    const list = listRef.current;
    const target = list?.querySelector(`.btn-view[data-id="${newId}"]`)
      || list?.querySelector(`.btn-view[data-id="${origId}"]`)?.closest('.trip-card')?.querySelector('.btn-duplicate');
    if (target) target.focus();
    else if (list) { list.tabIndex = -1; list.focus(); }
  }, [itineraries, itinerariesStatus]);

  const handleSaveBirthday = async () => {
    const user = getCurrentUser();
    if (!user) return;
    try {
      const result = await profileService.saveField('birthday', birthdayDraft);
      if (!result || result.userId !== getCurrentUser()?.uid) return;
      setUserData(prev => ({ ...prev, ...result.changes }));
      setEditingField(null);
    } catch (error) {
      console.error('Failed to save data:', error);
      showErrorToast(t('profileSaveFailed'));
    }
  };

  const openDuplicate = (item, trigger) => {
    duplicateContextRef.current = { item, trigger, uid: getCurrentUser()?.uid };
    setDuplicateDate(itineraryStartDate(item.itineraryPlan));
    duplicateInputRef.current?.setCustomValidity('');
    setDuplicateOpen(true);
  };

  const closeDuplicate = () => {
    if (duplicateBusy) return;
    setDuplicateOpen(false);
    duplicateContextRef.current?.trigger?.focus?.();
    duplicateContextRef.current = null;
  };

  const confirmDuplicate = async () => {
    const input = duplicateInputRef.current;
    const user = getCurrentUser();
    const { item, trigger, uid } = duplicateContextRef.current || {};
    if (!item || duplicateBusy) return;
    if (!user || user.uid !== uid || user.uid !== item.userId) { closeDuplicate(); return; }
    if (navigator.onLine === false) { showErrorToast(t('duplicateFailed')); return; }
    let plan;
    try {
      plan = shiftItineraryDates(item.itineraryPlan, duplicateDate, todayString());
    } catch {
      input?.setCustomValidity(t('duplicateDateInvalid'));
      input?.reportValidity();
      return;
    }
    setDuplicateBusy(true);
    if (trigger) trigger.disabled = true;
    try {
      const id = await saveItinerary(user.uid, plan, copyTitle(item.title, item.itineraryPlan, plan, t('duplicateSuffix')));
      setDuplicateBusy(false);
      setDuplicateOpen(false);
      duplicateContextRef.current = null;
      showToast(t('duplicateDone'));
      if (getCurrentUser()?.uid !== user.uid) return;
      pendingFocusRef.current = { newId: id, origId: item.id };
      await fetchItineraries();
    } catch (error) {
      console.error('Duplicate failed:', error);
      showErrorToast(t('duplicateFailed'));
    } finally {
      setDuplicateBusy(false);
      if (trigger) trigger.disabled = false;
    }
  };

  const handleDuplicateKeyDown = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); closeDuplicate(); return; }
    if (e.key === 'Enter' && e.target === duplicateInputRef.current) { e.preventDefault(); void confirmDuplicate(); return; }
    if (e.key !== 'Tab') return;
    const focusables = [duplicateInputRef.current, duplicateCancelRef.current, duplicateConfirmRef.current]
      .filter(control => control && !control.disabled);
    if (!focusables.length) return;
    const index = focusables.indexOf(document.activeElement);
    e.preventDefault();
    focusables[(index + (e.shiftKey ? -1 : 1) + focusables.length) % focusables.length].focus();
  };

  const handleDeleteAccountConfirm = async () => {
    const user = getCurrentUser();
    if (!user || deleteConfirmBusy) return;
    setDeleteConfirmBusy(true);
    setDeleteConfirmLabelKey('checkingAccountDeletionBtn');
    try {
      const result = await profileService.deleteAccount({
        isCancelled: () => deletionCancelledRef.current,
        onDeletionStarted: () => {
          deletionStartedRef.current = true;
          setDeleteCancelDisabled(true);
          setDeleteConfirmLabelKey('deletingDataBtn');
        },
      });
      if (result && getCurrentUser()?.uid === result.userId) {
        await applyDeletionStatus(result, result.userId, result.identityCreatedAt);
        if (result.state === 'pending') watchDeletion(user, { restart: true });
      }
    } catch (err) {
      console.error('Account deletion failed:', err);
      if (deletionCancelledRef.current) return;
      if (getCurrentUser()?.uid !== user.uid || getCurrentUser()?.metadata?.creationTime !== user.metadata?.creationTime) return;
      if (err.code === 'auth/requires-recent-login') {
        showErrorToast(t('accountDeletionSignInRequired'), { duration: 5000 });
        try {
          await logout();
          if (!getCurrentUser()) {
            const path = '/login?next=%2Fprofile%2Fsecurity';
            if (window.navigate) window.navigate(path);
            else window.location.href = path;
          }
        } catch (logoutError) {
          console.error('Re-login preparation failed:', logoutError);
          if (getCurrentUser()?.uid === user.uid) {
            showErrorToast(`${t('accountDeletionSignInRequired')} ${t('accountDeletionSignOutFailed')}`, { duration: 8000 });
          }
        }
      } else {
        showErrorToast(t(err.deletionStatusUnknown ? 'accountDeletionUnknown' : 'accountDeletionCheckFailed'));
        if (err.deletionStatusUnknown) {
          deletionStateRef.current = 'unknown';
          setDeletionState('unknown');
          watchDeletion(user, { restart: true });
        }
      }
    } finally {
      deletionStartedRef.current = false;
      setDeleteCancelDisabled(false);
      setDeleteConfirmBusy(false);
      setDeleteConfirmLabelKey('confirmDeleteAccountBtn');
      deletionCancelledRef.current = true;
      setDeleteModalOpen(false);
    }
  };

  const avatarUrl = authUser ? (authUser.photoURL || defaultAvatarUrl(authUser.displayName)) : '';
  const creditText = generationCredits === 'unlimited'
    ? t('generationCreditsUnlimited')
    : Number.isSafeInteger(generationCredits)
      ? t('generationCreditsCount').replace('{0}', generationCredits)
      : t(generationCredits === undefined ? 'generationCreditsLoading' : 'generationCreditsUnavailable');
  const deletionKey = DELETION_STATUS_KEYS[deletionState];
  const deleteTriggerDisabled = LOCKED_DELETION_STATES.has(deletionState);

  const goTab = (target) => {
    if (window.navigate) {
      window.navigate(target === 'trips' ? '/profile/personal?tab=trips' : `/profile/${target}`);
    }
  };

  return (
    <profile-view
      class="profile-react-root"
      data-active={active ? '' : undefined}
      standalone-trips={standaloneTrips ? '' : undefined}
    >
      <div className={`profile-wrapper${activeTab === 'trips' && standaloneTrips ? ' standalone-trips' : ''}`}>
        <nav className="sidebar" aria-label={t('profileMenuAria')}>
          <button type="button" id="btn-back-home" className="btn-back-home" onClick={() => window.navigate?.('/home')}>
            <span aria-hidden="true">←</span> <span>{t('backHome')}</span>
          </button>
          {[
            ['personal', icons.user, 'navPersonal'],
            ['trips', icons.map, 'navItineraries'],
            ['security', icons.shield, 'navSecurity'],
          ].map(([id, icon, labelKey]) => {
            const isActive = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                className={`nav-item${isActive ? ' active' : ''}`}
                data-tab={id}
                aria-current={isActive ? 'page' : undefined}
                onClick={() => goTab(id)}
              >
                <span className="nav-icon" aria-hidden="true" dangerouslySetInnerHTML={{ __html: icon }} />
                <span>{t(labelKey)}</span>
              </button>
            );
          })}
        </nav>

        <div className="main-content">
          <div className="header-banner">
            <img id="user-photo-hero" className="photo-hero" src={avatarUrl} alt="Profile" />
            <h1 id="header-name">
              {authUser ? t('profileGreeting').replace('{0}', authUser.displayName || t('someone')) : t('profileGreetingPlain')}
            </h1>
            <p>{t('profileHeaderDesc')}</p>
          </div>

          <div id="personal" className={`content-section${activeTab === 'personal' ? ' active' : ''}`}>
            <div className="card">
              <div className="card-header">
                <h2>{t('sectionBasicInfo')}</h2>
                <p>{t('sectionBasicInfoDesc')}</p>
              </div>
              <div className="list-item">
                <div className="list-label">{t('labelProfilePhoto')}</div>
                <div className="list-value">
                  <img id="user-photo-small" className="photo-small" src={avatarUrl} alt="Profile" />
                </div>
              </div>
              <div className="list-item">
                <div className="list-label">{t('labelName')}</div>
                <div className="list-value">
                  <span id="user-name" className="value-text">
                    {authUser ? (authUser.displayName || t('noName')) : t('loadingShort')}
                  </span>
                </div>
              </div>
              <div className="list-item">
                <div className="list-label">{t('labelBirthday')}</div>
                <div id="field-birthday" className="list-value">
                  {editingField === 'birthday' ? (
                    <div className="edit-mode-container">
                      <input
                        ref={birthdayInputRef}
                        type="date"
                        id="input-birthday"
                        className="inline-input"
                        placeholder={t('fieldInputPlaceholder').replace('{0}', t('labelBirthday'))}
                        value={birthdayDraft}
                        onChange={e => setBirthdayDraft(e.target.value)}
                      />
                      <div className="edit-actions">
                        <button type="button" className="btn-save" data-field="birthday" onClick={handleSaveBirthday}>
                          {t('saveBtn')}
                        </button>
                        <button type="button" className="btn-cancel" data-field="birthday" onClick={() => setEditingField(null)}>
                          {t('cancelBtn')}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="value-wrapper">
                        <span className={`value-text${!userData.birthday ? ' not-set' : ''}`}>
                          {userData.birthday || t('profileFieldNotSet')}
                        </span>
                      </div>
                      <button
                        type="button"
                        className="btn-edit-inline"
                        data-field="birthday"
                        onClick={() => {
                          setBirthdayDraft(userData.birthday || '');
                          setEditingField('birthday');
                        }}
                      >
                        {t('editFieldBtn')}
                      </button>
                    </>
                  )}
                </div>
              </div>
              <div className="list-item">
                <div className="list-label">{t('generationCreditsLabel')}</div>
                <div className="list-value">
                  <span id="generation-credit-balance" className="value-text">{creditText}</span>
                </div>
              </div>
            </div>

            <div className="card">
              <div className="card-header">
                <h2>{t('sectionContact')}</h2>
              </div>
              <div className="list-item">
                <div className="list-label">{t('labelEmail')}</div>
                <div className="list-value">
                  <span id="user-email" className="value-text">
                    {authUser ? (authUser.email || t('noEmail')) : t('loadingShort')}
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div id="trips" className={`content-section${activeTab === 'trips' ? ' active' : ''}`}>
            <div className="card">
              <div className="card-header">
                <h2>{t('sectionSavedItineraries')}</h2>
                <p>{t('sectionSavedItinerariesDesc')}</p>
              </div>
              <div id="itineraries-list" ref={listRef} className="itineraries-container">
                {itinerariesStatus === 'loading' && (
                  <div className="loading-state">{t('loadingItineraries')}</div>
                )}
                {itinerariesStatus === 'error' && (
                  <div className="error-state">{t('loadItinerariesFailed')}</div>
                )}
                {itinerariesStatus === 'ready' && itineraries.length === 0 && (
                  <>
                    <div className="empty-state">{t(isOffline ? 'offlineEmpty' : 'noSavedItineraries')}</div>
                    {!isOffline && (
                      <button
                        type="button"
                        className="btn-view btn-new-trip"
                        onClick={() => (window.navigate ? window.navigate('/recommend') : (window.location.href = '/recommend'))}
                      >
                        {t('viewNewPlanBtn')}
                      </button>
                    )}
                  </>
                )}
                {itinerariesStatus === 'ready' && itineraries.map(item => (
                  <TripCard
                    key={item.id}
                    item={item}
                    lang={lang}
                    isOffline={isOffline}
                    onView={(target) => {
                      if (!target.itineraryPlan || !target.id) return;
                      window.navigate?.(`/view/${target.id}${navigator.onLine === false ? '?offline=1' : ''}`);
                    }}
                    onDuplicate={openDuplicate}
                    onDelete={(deletedId) => setItineraries(prev => prev.filter(it => it.id !== deletedId))}
                    onRenamed={(renamedId, nextTitle) => setItineraries(prev => prev.map(it => (it.id === renamedId ? { ...it, title: nextTitle } : it)))}
                    onOfflineChanged={() => setOfflineTick(n => n + 1)}
                  />
                ))}
              </div>
            </div>
          </div>

          <div id="security" className={`content-section${activeTab === 'security' ? ' active' : ''}`}>
            <div className="card">
              <div className="card-header"><h2>{t('sectionSecurity')}</h2></div>
              <div className="list-item">
                <div className="list-label">{t('labelLoginMethod')}</div>
                <div className="list-value"><span id="profile-login-method">{formatLoginMethod(authUser)}</span></div>
              </div>
              <div className="list-item">
                <div className="list-label">{t('labelPassword')}</div>
                <div className="list-value"><span className="not-set">{t('passwordExternal')}</span></div>
              </div>
              <div className="list-item">
                <label className="list-label" htmlFor="profile-language">{t('flowLanguage')}</label>
                <div className="list-value">
                  <select id="profile-language" value={lang} onChange={e => setLang(e.target.value)}>
                    <option value="ko">{t('flowKorean')}</option>
                    <option value="en">English</option>
                  </select>
                </div>
              </div>
              <div className="list-item">
                <div className="list-label">{t('labelBlockedAuthors')}</div>
                <div className="list-value">
                  <button
                    id="btn-unblock-all"
                    type="button"
                    className="btn-modal-cancel"
                    onClick={async () => {
                      if (!(await showConfirm({ title: t('unblockAllBtn'), message: t('unblockAllNotice'), confirmText: t('unblockAllConfirm'), cancelText: t('cancelBtn') }))) return;
                      showToast(unblockAllAuthors() ? t('unblockAllDone') : t('unblockAllNone'));
                    }}
                  >
                    {t('unblockAllBtn')}
                  </button>
                </div>
              </div>
              <button
                id="btn-logout"
                type="button"
                className="btn-modal-cancel btn-logout"
                hidden={!authUser}
                onClick={async () => {
                  try {
                    await logout();
                    window.navigate?.('/home');
                  } catch (error) {
                    console.error('Logout failed:', error);
                    showErrorToast(t('logoutFailed'));
                  }
                }}
              >
                {t('logout')}
              </button>
            </div>

            <div className="card danger-section">
              <div className="card-header danger-header">
                <h2>{t('sectionDeleteAccount')}</h2>
                <p>{t('deleteAccountDesc')}</p>
              </div>
              <button
                id="btn-delete-account-trigger"
                type="button"
                className="btn-danger-trigger"
                disabled={deleteTriggerDisabled}
                onClick={() => {
                  if (deleteConfirmBusy || deleteTriggerDisabled) return;
                  deletionCancelledRef.current = false;
                  setDeleteModalOpen(true);
                }}
              >
                {t('deleteAccountBtn')}
              </button>
              <p id="account-deletion-status" role="status" aria-live="polite" data-state={deletionState || ''}>
                {deletionKey ? t(deletionKey) : ''}
              </p>
            </div>
          </div>
        </div>
      </div>

      <div
        id="duplicate-modal"
        className={`modal-overlay${duplicateOpen ? ' show' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="duplicate-heading"
        onClick={(e) => { if (e.target === e.currentTarget) closeDuplicate(); }}
        onKeyDown={handleDuplicateKeyDown}
      >
        <div className="modal-content duplicate-content">
          <h3 id="duplicate-heading">{t('duplicateHeading')}</h3>
          <p>{t('duplicateDesc')}</p>
          <label className="duplicate-field">
            <span>{t('duplicateDateLabel')}</span>
            <input
              ref={duplicateInputRef}
              id="duplicate-date"
              type="date"
              min={todayString()}
              required
              value={duplicateDate}
              onChange={(e) => {
                e.target.setCustomValidity('');
                setDuplicateDate(e.target.value);
              }}
            />
          </label>
          <div className="modal-actions">
            <button ref={duplicateCancelRef} id="btn-duplicate-cancel" type="button" className="btn-modal-cancel" onClick={closeDuplicate}>
              {t('cancelBtn')}
            </button>
            <button ref={duplicateConfirmRef} id="btn-duplicate-confirm" type="button" className="btn-modal-confirm" disabled={duplicateBusy} onClick={confirmDuplicate}>
              {t('duplicateConfirm')}
            </button>
          </div>
        </div>
      </div>

      <div id="delete-modal" className={`modal-overlay${deleteModalOpen ? ' show' : ''}`}>
        <div className="modal-content">
          <button
            type="button"
            id="modal-close-x"
            className="modal-close-x"
            aria-label={t('cancelBtn')}
            onClick={() => {
              if (deletionStartedRef.current) return;
              deletionCancelledRef.current = true;
              setDeleteModalOpen(false);
            }}
          >
            &times;
          </button>
          <h3>{t('deleteAccountConfirmTitle')}</h3>
          <p>{t('deleteAccountConfirmDesc')}</p>
          <p>{t('accountDeletionAuthNotice')}</p>
          <div className="modal-actions">
            <button
              type="button"
              id="btn-modal-cancel"
              className="btn-modal-cancel"
              disabled={deleteCancelDisabled}
              onClick={() => {
                if (deletionStartedRef.current) return;
                deletionCancelledRef.current = true;
                setDeleteModalOpen(false);
              }}
            >
              {t('cancelBtn')}
            </button>
            <button
              type="button"
              id="btn-modal-confirm"
              className="btn-modal-confirm"
              disabled={deleteConfirmBusy}
              onClick={handleDeleteAccountConfirm}
            >
              {t(deleteConfirmLabelKey)}
            </button>
          </div>
        </div>
      </div>
    </profile-view>
  );
}

export function AccountDeletionStatusView() {
  useLangState();
  const [states, setStates] = useState(null);

  useEffect(() => {
    let cancelled = false;
    let timer = null;
    const refresh = async () => {
      const next = await accountDeletionClient.localStatuses();
      if (cancelled || window.location.pathname !== '/account-deletion-status') return;
      setStates(next);
      if (next.some(state => state === 'pending' || state === 'unknown')) {
        timer = setTimeout(refresh, 15_000);
      }
    };
    void refresh();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, []);

  return (
    <account-deletion-status-view class="deletion-status-react-root">
      <div className="card">
        <h1>{t('accountDeletionStatusTitle')}</h1>
        <p>{t('accountDeletionStatusIntro')}</p>
        <div id="statuses" role="status" aria-live="polite">
          {!states ? t('accountDeletionChecking')
            : states.length === 0 ? t('accountDeletionNoReceipt')
              : (
                <ol>
                  {states.map((state, index) => (
                    <li key={index}>
                      {`${t('accountDeletionRequestNumber').replace('{0}', index + 1)}: ${t(PUBLIC_DELETION_STATUS_KEYS[state] || PUBLIC_DELETION_STATUS_KEYS.unknown)}`}
                    </li>
                  ))}
                </ol>
              )}
        </div>
        <a href="/login">{t('accountDeletionBackToLogin')}</a>
      </div>
    </account-deletion-status-view>
  );
}
