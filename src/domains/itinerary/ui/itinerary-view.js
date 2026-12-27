import { saveItinerary, updateItinerary, createSharedItinerary, loadItineraryDocument } from '../services/firestore-service.js';
import { getSharedItineraryUrl } from '../services/share-links.js';
import { createItineraryState } from '../services/itinerary-state.mjs';
import { createItineraryActions } from '../services/itinerary-actions.mjs';
import { getCurrentUser } from '../../auth/services/firebase-auth.js';
import { t, applyTranslations } from '../../../utils/i18n.js';
import { safeHttpUrl } from '../../../utils/html-safety.mjs';
import { trackEvent } from '../../../utils/analytics.js';

import { itineraryStyles } from './itinerary-style.js';
import { icons, iconRow } from '../../../ui/icons.js';
import { normalizeData } from '../services/itinerary-normalize.mjs';
import { refreshHours } from './itinerary-hours.js';
import { refreshRainBanner } from './rain-banner.js';
import { refreshReplanButton, showItineraryReplan } from './itinerary-replan.js';
import { refreshDepartureCard, tickDepartureCard } from './departure-card.js';
import { loadScheduleHours } from '../services/itinerary-hours.mjs';
import { suggestRouteOrder } from '../services/itinerary-route-order.mjs';
import { describeResolvedPlace } from '../services/itinerary-resolved-place.mjs';
import {
  getTransitStyle,
  getTransitModeText,
  renderTransitStep,
  renderTransitInfo, showMapLeg
} from './itinerary-render-helpers.js';
import { showToast as showGlobalToast } from '../../../utils/toast.js';
import { verifyRouteImprovement, startRouteImprovement, applyTransitDelaysToActiveDay } from './itinerary-transit-adjust.js';
import { renderPageHeading, renderCurrentState, renderDayTabs, renderActiveDay } from './itinerary-day-render.js';
import { setupPhoneList, refreshLegRows, isPhoneCards, openCardDetail, openNextDirections, announceStop } from './phone-stop-list.js';
import { setupSaveListener, saveButtons, getShareUrl, setupShareListener, shareItinerary, setupDownloadListener, downloadCalendar, downloadAsImage } from './itinerary-share-save.js';
import { loadItineraryById, retryFailedLoad } from './itinerary-loading.js';
import { buildInsertSlot, openReplacement, openInsertForm, insertPlaceAt, improveRouteOrder, handleItemEdit, trimActiveDayToEndTime } from './itinerary-editing.js';
import { refreshEndTimeWarning, updateAnchorWarning, refreshCostSummary, refreshTransitNotice, renderEndTimeWarning } from './itinerary-notices.js';
import { todayDayIndex } from '../services/upcoming-trip.mjs';

// Firestore finishes a queued write once the connection returns, so failing it here and retrying would write twice.
const STALLED_WRITE_MS = 15000;
// 화면에 하나뿐인 '편집' 토글. Ionic 은 일정 주소마다 새 itinerary-view 를 세우므로(저장하면 /view → /view/:id)
// 요소가 아니라 모듈에 둬야 저장 직후에도 켜진 채로 남는다. 새로 고치면 읽기 모드로 돌아간다.
let editModeOn = false;
// 편집을 켠 일정(계획 객체와 저장 id). 다른 일정이 열리면 읽기 모드로 돌아간다.
let editModeTrip = null;
const noticeStalledWrite = write => async (...args) => {
  const path = window.location.pathname;
  const userId = getCurrentUser()?.uid;
  let timer;
  const stop = () => {
    clearTimeout(timer);
    window.removeEventListener('offline', warn);
  };
  // A write queued for another account never settles while that account is out, and "keep this screen open" means nothing once it is gone.
  function warn() {
    if (window.location.pathname === path && getCurrentUser()?.uid === userId) showGlobalToast(t('writeWaitingForConnection'), { tone: 'warning' });
    else stop();
  }
  if (navigator.onLine === false) warn();
  timer = setTimeout(warn, STALLED_WRITE_MS);
  window.addEventListener('offline', warn);
  try {
    return await write(...args);
  } finally {
    stop();
  }
};

export default class ItineraryView extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this.state = createItineraryState({
      getStorage: () => window.sessionStorage,
      onStorageError: () => this.showToast(t('itinerarySessionUnavailable'), true),
    });
    this.actions = createItineraryActions({
      state: this.state, getCurrentUser, getSharedItineraryUrl,
      readSharedItinerary: async id => (await loadItineraryDocument(id, { sharedOnly: true }))?.itineraryPlan,
      saveItinerary: noticeStalledWrite(saveItinerary), updateItinerary: noticeStalledWrite(updateItinerary), createSharedItinerary: noticeStalledWrite(createSharedItinerary),
    });
    this._loadVersion = 0;
    this._itineraryVersion = 0;
    this._mapRequestId = 0;
    this._mapRequest = null;
    this.lastResolvedPlaces = [];
    // 지도가 실제 이동시간을 구했는지 추적한다. 실패를 조용히 넘기면 화면에는
    // AI 추정 시각이 검증된 것처럼 남는다.
    this.lastTransitRoutes = [];
    this.transitUnavailable = false;
  }

  connectedCallback() {
    this.render();

    this.setupSaveListener();
    this.setupShareListener();
    this.setupDownloadListener();
    this.setupDayControls();
    setupPhoneList(this);
    this.updateTexts();

    this.listenForLanguageChange();
    this.listenForMapResults();
    this.listenForTripChanges();
  }

  setupDayControls() {
    const replanButton = this.shadowRoot.getElementById('replan-trip-btn');
    replanButton?.addEventListener('click', () => showItineraryReplan(this, replanButton));
    this.shadowRoot.getElementById('improve-route-btn')?.addEventListener('click', () => this.improveRouteOrder());
    // 같은 입력으로 다시 만들기는 셸의 일이다(계획 화면으로 간다). 버튼은 아래 저장 줄과, 저장한 일정의 휴대폰 목록 끝에 있다.
    for (const id of ['rebuild-trip-btn', 'rebuild-inline-btn']) {
      this.shadowRoot.getElementById(id)?.addEventListener('click', () => this.dispatchEvent(new CustomEvent('rebuild-trip')));
    }
    this.shadowRoot.getElementById('departure-leg-btn')?.addEventListener('click', () => showMapLeg(this._departureLeg, 'departure_card'));
    // 읽기 모드가 기본이다. 편집 버튼은 그대로 그려 두고 호스트 속성으로 CSS 가 숨긴다.
    this.shadowRoot.getElementById('edit-mode-btn')?.addEventListener('click', () => {
      // 모듈 값이 아니라 이 화면의 상태를 뒤집는다. 뒤에 쌓여 있던 화면에서도 한 번에 바뀐다.
      editModeOn = !this.hasAttribute('edit-mode');
      if (editModeOn) trackEvent('edit_mode_toggle');
      editModeTrip = { plan: this.currentItinerary };
      // 편집에서 새로 생긴 되돌리기는 자동 안내가 가리킨 것이 아니다.
      delete this.shadowRoot.getElementById('undo-deletion-btn')?.dataset.pointed;
      this.refreshAccessControls();
    });
    this.shadowRoot.getElementById('recalculate-times-btn')?.addEventListener('click', () => {
      if (this.canEdit()) { this._explicitRecalculation=true; this.requestMapRoute({ scheduleEdited: true }); }
    });
    this.shadowRoot.getElementById('undo-deletion-btn')?.addEventListener('click', () => {
      if (this.canEdit() && this.state.undoDeletion(this.activeDayIndex)) { this.requestMapRoute(); this.refreshAccessControls(); }
    });
  }

  listenForLanguageChange() {
    this._languageHandler = () => {
      this.updateTexts();
      // Day tabs and cards are built from translated strings; rebuild them without a new map request.
      const plan = this.normalizeData(this.currentItinerary);
      if (plan?.days?.length) { this.renderDayTabs(plan); this.renderActiveDay(plan); }
    };
    window.addEventListener('i18n-changed', this._languageHandler);
  }

  listenForMapResults() {
    // 지도(map-view)가 계산한 실제 대중교통 경로를 타임라인에 반영
    this._transitInfoHandler = async (e) => {
      if (!this.isCurrentMapResult(e.detail)) return;
      const transitRoutes = Array.isArray(e.detail.routes) ? e.detail.routes : [];
      this.lastTransitRoutes = transitRoutes;
      refreshDepartureCard(this);
      // 유효한 경로가 하나라도 오면 실패 상태를 푼다(지도가 재계산에 성공한 경우).
      if (transitRoutes.some(r => typeof r?.durationMinutes === 'number')) {
        this.transitUnavailable = false;
      }
      // Gemini가 추정한 시각은 실제 이동시간과 어긋날 수 있다(예: 이동에
      // 45분이 걸리는데 다음 항목이 이동시간 없이 바로 시작하는 것처럼
      // 생성되는 경우). 실제 이동시간이 밝혀졌으니 뒤 항목들의 시각을
      // 필요한 만큼만 보정한다.
      const context = e.detail.context;
      const source = this.currentItinerary;
      const day = this.normalizeData(source)?.days?.[this.activeDayIndex];
      if (!day?.scheduleItems) return;
      if (this.canEdit() && this._allowTimeAdjustment) {
        const hours = await loadScheduleHours(day.scheduleItems, this.lastResolvedPlaces);
        if (!this.isCurrentMapResult({ context }) || source !== this.currentItinerary) return;
        this._measuredHours = { context, hours };
      }
      if (this.verifyRouteImprovement(transitRoutes)) return;
      if (this.startRouteImprovement(transitRoutes)) return;
      if (transitRoutes.length && this.applyTransitDelaysToActiveDay(transitRoutes)) return;
      this.renderTransitInfo(transitRoutes);
      if (this._explicitRecalculation && transitRoutes.length===Math.max(day.scheduleItems.length-1,0) && transitRoutes.every(route=>!route.estimated&&Number.isFinite(route.durationMinutes))) {
        this.state.markDayRecalculated(this.activeDayIndex);this._explicitRecalculation=false;this.refreshAccessControls();
      }
    };
    window.addEventListener('transit-info-ready', this._transitInfoHandler);

    // 지도가 실제 이동시간을 구하지 못했을 때(지오코딩/Directions 실패 등)
    this._transitUnavailableHandler = (e) => {
      if (!this.isCurrentMapResult(e.detail)) return;
      this.transitUnavailable = true;
      this.refreshTransitNotice();
    };
    window.addEventListener('transit-unavailable', this._transitUnavailableHandler);

    // 지도가 실제로 찾은 장소를 화면에 반영한다(오매칭이 드러나도록).
    this._placesResolvedHandler = (e) => {
      if (!this.isCurrentMapResult(e.detail)) return;
      this.lastResolvedPlaces = Array.isArray(e.detail.places) ? e.detail.places : [];
      this.applyResolvedPlaces(this.lastResolvedPlaces);
      // Map coordinates can reveal a shorter order for stops without a saved identity.
      this.refreshAccessControls();
      // If no adjacent route exists, transit-info-ready may never fire. Remove
      // definitively missing optional stops here so the map can try the new neighbors.
      if (this.lastResolvedPlaces.some(place => ['filtered', 'no-results'].includes(place.unresolvedReason))) {
        this.applyTransitDelaysToActiveDay([]);
      }
    };
    window.addEventListener('places-resolved', this._placesResolvedHandler);
  }

  listenForTripChanges() {
    this._deletedHandler = ({ detail }) => {
      if (!detail || detail.userId !== this.state.userId) return;
      this.state.forgetDocument(detail.id);
      if (!this.currentItinerary) this.clear();
    };
    window.addEventListener('itinerary-deleted', this._deletedHandler);
    // Ionic keeps this page mounted and reopens a trip from memory, so a rename on the trips list reaches the heading here.
    this._renamedHandler = ({ detail }) => {
      if (detail?.userId !== this.state.userId || !this.state.renameDocument(detail.id, detail.title)) return;
      if (this.state.current?.source.id === detail.id && this.currentItinerary?.days?.length) this.renderPageHeading(this.currentItinerary.days);
    };
    window.addEventListener('itinerary-renamed', this._renamedHandler);
    // Edits left behind on purpose: the page is on its way out, so only the copy goes and the next visit reloads the trip.
    this._discardedHandler = ({ detail }) => { if (detail?.userId === this.state.userId) this.state.forgetDocument(detail.id); };
    window.addEventListener('itinerary-edits-discarded', this._discardedHandler);
    this._sharedRecheck = () => {
      if (this.sharedId) this.loadItineraryById(this.sharedId, { sharedOnly: true });
    };
    window.addEventListener('focus', this._sharedRecheck);
    this._departureTick = () => tickDepartureCard(this);
    window.addEventListener('focus', this._departureTick);
    window.addEventListener('visibilitychange', this._departureTick);
    window.addEventListener('offline', this._sharedRecheck);
    this._retryOnOnline = () => this.retryFailedLoad();
    window.addEventListener('online', this._retryOnOnline);
  }

  disconnectedCallback() {
    this.cancelPendingLoad();
    window.removeEventListener('i18n-changed', this._languageHandler);
    window.removeEventListener('focus', this._sharedRecheck);
    window.removeEventListener('focus', this._departureTick);
    window.removeEventListener('visibilitychange', this._departureTick);
    clearTimeout(this._departureTimer);
    window.removeEventListener('offline', this._sharedRecheck);
    window.removeEventListener('online', this._retryOnOnline);
    window.removeEventListener('transit-info-ready', this._transitInfoHandler);
    window.removeEventListener('transit-unavailable', this._transitUnavailableHandler);
    window.removeEventListener('places-resolved', this._placesResolvedHandler);
    window.removeEventListener('itinerary-deleted', this._deletedHandler);
    window.removeEventListener('itinerary-renamed', this._renamedHandler);
    window.removeEventListener('itinerary-edits-discarded', this._discardedHandler);
    window.removeEventListener('map-pin-selected', this._pinSelectHandler);
  }

  updateTexts() {
    applyTranslations(this.shadowRoot);
    this.refreshAccessControls();

    // 값이 섞인 문장(종료 시각·초과 시간·비용·이동 안내)은 사전 키 하나로
    // 되돌릴 수 없다 — 상태가 그대로 있으니 그 자리에서 다시 그린다.
    // 실제로 언어를 바꿔도 이 경고만 한국어로 남아 있었다(사용자가 잡아 줬다).
    if (this.currentItinerary) {
      this.refreshEndTimeWarning?.();
      this.refreshTransitNotice?.();
      this.refreshCostSummary?.();
    }

    if (this.currentItinerary?.days?.length > 0) this.renderPageHeading(this.currentItinerary.days);
  }

  renderPageHeading(days) { return renderPageHeading(this, days); }

  canEdit() {
    return Boolean(getCurrentUser()) && !this.isReadOnly;
  }

  get currentItinerary() { return this.state.current?.plan || null; }
  get activeDayIndex() { return this.state.current?.dayIndex || 0; }
  get isReadOnly() { return this.state.current?.source.kind === 'shared'; }
  get sharedId() { return this.isReadOnly ? this.state.current.source.id : null; }
  // Fresh drafts have no id yet, so their visited marks would have nowhere stable to live.
  get visitTripId() {
    const source = this.state.current?.source;
    return ['private', 'shared'].includes(source?.kind) && source.id ? `${source.kind}:${source.id}` : null;
  }

  setSessionUser(userId) {
    const wasKnown = this.state.userId !== undefined;
    if (!this.state.setUser(userId)) return;
    if (wasKnown) {
      this.cancelPendingLoad();
      if (!this.currentItinerary) this.clear();
    }
    this.refreshAccessControls();
  }

  restoreDraft() {
    const previous = this.state.current;
    const draft = this.state.activateDraft();
    if (!draft) return false;
    if (previous !== draft) this.renderCurrentState();
    else this.resumeMapRoute();
    return true;
  }

  isCurrentMapResult(detail) {
    const context = detail?.context;
    return Boolean(this.currentItinerary && this._mapRequest && context
      && context.requestId === this._mapRequest.requestId
      && context.itineraryVersion === this._itineraryVersion
      && context.dayIndex === this.activeDayIndex);
  }

  invalidateMapRequest() {
    this._replan?.abort();
    this._mapRequest = null;
    window.dispatchEvent(new CustomEvent('cancel-map-route'));
  }

  /** 생성·불러오기·날짜 전환·편집 모두 이곳에서 같은 요청 표식을 붙인다. */
  requestMapRoute({ automaticFit = false, scheduleEdited = false } = {}) {
    this._replan?.abort();
    if (!automaticFit) { this._automaticFitCount = 0; this._routeOrderChecked = false; this._routeOrderOriginal = null; }
    if (!automaticFit) this._allowTimeAdjustment = scheduleEdited || (this.state.current?.source.kind === 'draft' && !this.state.current?.dirtyDays?.includes(this.activeDayIndex));
    const plan = this.normalizeData(this.currentItinerary);
    const day = plan?.days?.[this.activeDayIndex];
    if (!day) return;
    const excludedPlaceIds = this.state.current?.source.kind === 'draft'
      ? plan.days.flatMap((other, index) => index === this.activeDayIndex ? []
        : other.scheduleItems.map(item => item.selectedPlace?.placeId || item.verifiedPlace?.placeId).filter(Boolean))
      : [];
    const context = {
      itineraryVersion: this._itineraryVersion,
      dayIndex: this.activeDayIndex,
      requestId: ++this._mapRequestId,
    };
    this._mapRequest = context;
    this._measuredHours = null;
    this.lastTransitRoutes = [];
    this.lastResolvedPlaces = [];
    this.transitUnavailable = false;
    const anchorWarning = this.shadowRoot.getElementById('anchor-time-warning');
    if (anchorWarning) anchorWarning.hidden = true;
    const boundaryWarning = this.shadowRoot.getElementById('boundary-route-warning');
    if (boundaryWarning) boundaryWarning.hidden = true;
    this.renderActiveDay(plan);
    // 편집 중 원본 배열이 바뀌어도 이미 보낸 계산의 입력은 그대로 유지한다.
    window.dispatchEvent(new CustomEvent('render-map-route', {
      detail: { plan: { days: [structuredClone(day)], ...(this.currentItinerary?.request ? { request: this.currentItinerary.request } : {}), ...(this.currentItinerary?.request?.budget ? { budget: this.currentItinerary.request.budget } : {}),
        ...(excludedPlaceIds.length ? { excludedPlaceIds } : {}) }, context },
    }));
  }

  selectDay(index) {
    if (!this.state.selectDay(index)) return;
    this._explicitRecalculation=false;
    this.requestMapRoute();
    this.refreshAccessControls();
  }

  resumeMapRoute() {
    if (!this._mapRequest) this.requestMapRoute();
  }

  loginToSave() {
    const path = this.sharedId ? '/share/' + this.sharedId : window.location.pathname;
    window.navigate('/login?next=' + encodeURIComponent(path));
  }

  refreshAccessControls() {
    refreshReplanButton(this);
    refreshDepartureCard(this);
    if (!this.isReadOnly) {
      this._stopSharedWatch?.();
      this._stopSharedWatch = null;
    }
    const hasPlan = Boolean(this.currentItinerary);
    const entry = this.state.current;
    const saveKey = this.isReadOnly
      ? (getCurrentUser() ? 'saveSharedCopyBtn' : 'loginToSaveSharedBtn')
      : entry?.source.kind !== 'private' ? 'saveItineraryBtn' : entry.unsaved ? 'saveChangesBtn' : 'savedStateBtn';
    if (!this._saving) {
      for (const saveBtn of saveButtons(this)) {
        saveBtn.dataset.i18n = saveKey;
        saveBtn.textContent = t(saveKey);
        saveBtn.disabled = saveKey === 'savedStateBtn';
      }
      // 휴대폰에서는 저장할 것이 없는 줄을 CSS 가 숨긴다. 저장 중의 disabled 와 구분하려고 따로 표시한다.
      this.shadowRoot.getElementById('results')?.toggleAttribute('data-saved', saveKey === 'savedStateBtn');
    }
    const notice = this.shadowRoot.getElementById('shared-notice');
    if (notice) {
      notice.hidden = !hasPlan || !this.isReadOnly;
      notice.textContent = t('sharedReadOnlyNotice');
    }
    const recalculateBtn = this.shadowRoot.getElementById('recalculate-times-btn');
    if (recalculateBtn) { recalculateBtn.hidden = !hasPlan || !this.canEdit(); recalculateBtn.disabled = this.hasAttribute('day-editing') && !this.state.current?.dirtyDays?.includes(this.activeDayIndex); }
    const undo=this.shadowRoot.getElementById('undo-deletion-btn');if(undo){undo.hidden=!this.canEdit()||!this.state.current?.undoByDay?.[this.activeDayIndex];if(undo.hidden||undo.dataset.pointed!==String(this.activeDayIndex))delete undo.dataset.pointed;}
    const dirty=this.shadowRoot.getElementById('day-modified');if(dirty)dirty.hidden=!this.state.current?.dirtyDays?.includes(this.activeDayIndex);
    const improveBtn = this.shadowRoot.getElementById('improve-route-btn');
    // Offered only when the current day has a shorter order; the check is local and needs no network.
    if (editModeOn && entry) {
      // 저장하면 초안이 같은 계획 객체로 개인 일정이 되고, /view/:id 의 새 화면은 그 id 로 알아본다.
      const id = entry.source.kind === 'private' ? entry.source.id : null;
      if (entry.plan === editModeTrip?.plan || (id && id === editModeTrip?.id)) editModeTrip = { plan: entry.plan, id };
      else editModeOn = false;
    }
    const editMode = this.shadowRoot.getElementById('edit-mode-btn');
    if (editMode) {
      editMode.hidden = !hasPlan || !this.canEdit();
      editMode.setAttribute('aria-pressed', String(editModeOn));
    }
    // No plan or no right to edit means no edit mode, so the phone edit bar (and its save) never shows empty or read-only.
    this.toggleAttribute?.('edit-mode', editModeOn && hasPlan && this.canEdit());
    if (improveBtn) improveBtn.hidden = !hasPlan || !this.canEdit() ||
      !suggestRouteOrder(this.normalizeData(this.currentItinerary)?.days?.[this.activeDayIndex]?.scheduleItems, this.lastResolvedPlaces).changed;
    for (const id of ['rebuild-trip-btn', 'rebuild-inline-btn']) {
      const rebuild = this.shadowRoot.getElementById(id);
      if (rebuild) rebuild.hidden = !hasPlan || !this.canEdit();
    }
  }

  setupSaveListener() { return setupSaveListener(this); }




  async checkUrlForId() {
    const path = window.location.pathname;
    const match = path.match(/^\/(view|share)\/([a-zA-Z0-9]+)$/);
    if (match && match[1]) {
      await this.loadItineraryById(match[2], { sharedOnly: match[1] === 'share', userId: getCurrentUser()?.uid });
    }
  }

  normalizeData(rawData) {
    return normalizeData(rawData);
  }

  loadItineraryById(id, options) { return loadItineraryById(this, id, options); }

  retryFailedLoad() { return retryFailedLoad(this); }

  getShareUrl() { return getShareUrl(this); }

  setupShareListener() { return setupShareListener(this); }

  /** 지도 위 공유 버튼(셸)도 일정의 공유 버튼과 같은 일을 한다. */
  shareItinerary() { return shareItinerary(this); }

  /** 지도 위 '다음 장소' 패널(셸)의 길찾기. */
  openNextDirections(anchor) { return openNextDirections(this, anchor); }

  setupDownloadListener() { return setupDownloadListener(this); }

  downloadCalendar() { return downloadCalendar(this); }

  downloadAsImage() { return downloadAsImage(this); }

  /**
   * 컴포넌트 안에 따로 두던 토스트를 앱 공용 토스트로 위임한다.
   * Shadow DOM 안에 있으면 이 컴포넌트가 화면에 없을 때 알림을 띄울 수 없고,
   * 다른 화면의 알림과 위치·모양이 제각각이 된다.
   */
  showToast(message, isError = false) {
    showGlobalToast(message, { tone: isError ? 'error' : 'success' });
  }

  // ========== 이동 수단 시각화 (업그레이드) ==========
  getTransitStyle(mode, vehicleType) {
    return getTransitStyle(mode, vehicleType);
  }

  getTransitModeText(vehicleType, lineName) {
    return getTransitModeText(vehicleType, lineName);
  }

  renderTransitStep(step) {
    return renderTransitStep(step);
  }

  renderTransitInfo(transitRoutes) {
    const day = this.normalizeData(this.currentItinerary)?.days?.[this.activeDayIndex];
    renderTransitInfo(this.shadowRoot, transitRoutes, day?.scheduleItems);
    refreshLegRows(this);
  }

  refreshEndTimeWarning() { return refreshEndTimeWarning(this); }

  updateAnchorWarning(items, routes) { return updateAnchorWarning(this, items, routes); }

  /**
   * 지도가 해석한 장소 이름/주소를 카드에 반영한다.
   *
   * 카드에는 AI 가 쓴 문자열("서울 경복궁")이 떠 있는데, 지도가 실제로 찾은
   * 곳과 다를 수 있다. 실제로 찾은 이름이 다르면 함께 보여줘서 오매칭이
   * 눈에 띄게 한다. 같으면 굳이 덧붙이지 않는다.
   */
  applyResolvedPlaces(resolved) {
    if (!Array.isArray(resolved) || resolved.length === 0) return;

    this.state.resolvePlaces(this.activeDayIndex, resolved);

    const plan = this.normalizeData(this.currentItinerary);
    const items = plan?.days?.[this.activeDayIndex]?.scheduleItems;
    if (!Array.isArray(items)) return;

    const cards = this.shadowRoot.querySelectorAll('#timeline-container .schedule-card');

    resolved.forEach(({ index, name, address }) => {
      const item = items[index];
      const card = cards[index];
      if (!item) return;

      const target = card?.querySelector('.resolved-place');
      if (!target) return;

      if (!['departure', 'arrival', 'AnchorSchedule'].includes(item.type) && Object.hasOwn(item, 'placeIntent')) {
        const verified = item.placeStatus === 'verified' && item.verifiedPlace;
        card.querySelector('.schedule-title').textContent = item.title;
        card.querySelector('.schedule-meta .meta-item').textContent = item.location;
        target.textContent = verified ? `${t('recommendationVerified')}: ${item.resolvedName} · ${item.resolvedAddress}` : t('recommendationUnresolved');
        target.hidden = false;
        target.classList.toggle('mismatch', !verified);
        const links = card.querySelector('.action-links');
        links.hidden = !verified;
        const review = links.querySelector('a.primary');
        if (review) review.href = safeHttpUrl(item.googleMapsUrl);
        const nav = links.querySelector('.nav-btn');
        if (nav) { nav.dataset.location = item.location; nav.dataset.gmaps = item.googleMapsUrl; }
        return;
      }

      const { visible, mismatch, detail } = describeResolvedPlace({
        written: item.location,
        title: item.title,
        name,
        address,
      });

      if (!visible || item.stayUnsetLabel) {
        target.hidden = true;
        return;
      }

      // 아이콘은 마크업이라 글자와 같은 자리에 넣을 수 없다(ui/icons.js 참고).
      // 장소 이름은 지도 API 가 준 값이므로 반드시 글자 쪽으로 간다.
      target.replaceChildren(
        iconRow(icons.search, `${t('resolvedPlaceLabel') || '지도에서 찾은 곳'}: ${detail}`)
      );
      target.hidden = false;
      // 적어둔 이름과 다르면 눈에 띄게 표시한다.
      target.classList.toggle('mismatch', mismatch);
    });
    refreshHours(this);
    refreshRainBanner(this);
  }

  buildInsertSlot(insertAt) { return buildInsertSlot(this, insertAt); }

  openReplacement(card, index, indoor) {
    // 휴대폰 카드는 꼭 필요한 줄만 보인다. 바꾸기·실내 대안 패널(비 예보 안내에서도 연다)은 그 장소의 상세 보기에서 연다.
    const host = isPhoneCards(this) && card?.closest?.('#timeline-container') ? openCardDetail(this, index) : card;
    return openReplacement(this, host || card, index, indoor);
  }

  openInsertForm(slot, insertAt) { return openInsertForm(this, slot, insertAt); }

  insertPlaceAt(insertAt, place) { return insertPlaceAt(this, insertAt, place); }

  improveRouteOrder() { return improveRouteOrder(this); }

  handleItemEdit(action, index) { return handleItemEdit(this, action, index); }

  trimActiveDayToEndTime() { return trimActiveDayToEndTime(this); }

  refreshCostSummary() { return refreshCostSummary(this); }

  refreshTransitNotice() { return refreshTransitNotice(this); }

  renderEndTimeWarning(overflowMinutes, dayEndTime) { return renderEndTimeWarning(this, overflowMinutes, dayEndTime); }

  verifyRouteImprovement(routes) { return verifyRouteImprovement(this, routes); }

  startRouteImprovement(routes) { return startRouteImprovement(this, routes); }

  applyTransitDelaysToActiveDay(transitRoutes) { return applyTransitDelaysToActiveDay(this, transitRoutes); }

  render() {
    this.shadowRoot.innerHTML = `
      <style>
        ${itineraryStyles}
      </style>
      
      <p id="results-loading" class="state-block" role="status" data-i18n="resultLoading" hidden>${t('resultLoading')}</p>

      <div id="results" style="display: none;">
        <!-- 배경은 호스트(:host)가 준다. 여기서 따로 칠하지 않는다. 캡처용 배경은 share 경로가 따로 지정한다. -->
        <div id="results-content">
          <!-- 일정 이름(크게)과 날짜 줄. 안내·버튼보다 먼저다(renderPageHeading). -->
          <h1 id="day-title-header" style="display: none;"></h1>
          <!-- 경고가 안내보다 먼저다. 휴대폰에서 접힌 한 줄은 맨 앞의 것을 보인다(phone-stop-list.js NOTICES 와 같은 순서). -->
          <p id="anchor-time-warning" class="end-time-warning" role="alert" data-i18n="anchorTransitConflict" hidden></p>
          <p id="boundary-route-warning" class="end-time-warning" role="alert" hidden></p>
          <div id="end-time-warning" class="end-time-warning" role="status" aria-live="polite" style="display: none;"></div>
          <p id="shared-notice" class="shared-notice" role="note" data-i18n="sharedReadOnlyNotice" hidden></p>
          <div id="transit-notice" class="transit-notice" role="status" aria-live="polite" style="display: none;"></div>
          <section id="departure-card" class="departure-card" data-i18n-aria="departCardLabel" hidden><span></span><strong></strong><span></span><button type="button" id="departure-leg-btn" class="departure-leg-btn" data-i18n-aria="mapLegShow" hidden></button></section>
          <!-- 휴대폰 편집 모드에서는 이 줄이 시트 맨 위에 붙어 되돌리기와 저장을 늘 손 닿는 곳에 둔다.
               그 밖에는 display: contents 라 자식들이 상자 없이 예전처럼 흐른다.
               sticky 는 부모 안에서만 미끄러지므로 일정 목록을 품은 #results-content 의 자식이어야 한다. -->
          <div id="edit-bar"><span id="day-modified" data-i18n="flowChanged" hidden></span><button type="button" id="undo-deletion-btn" data-i18n="flowUndo" hidden></button>
            <button type="button" id="edit-mode-btn" class="end-time-fix-btn" aria-pressed="false" hidden><span aria-hidden="true">✓ </span><span data-i18n="editModeBtn">${t('editModeBtn')}</span></button>
            <button type="button" id="edit-bar-save-btn" class="save-btn" data-i18n="saveItineraryBtn">${t('saveItineraryBtn')}</button></div>
          <button type="button" id="replan-trip-btn" class="end-time-fix-btn" data-i18n="replanBtn" hidden></button>
          <button id="recalculate-times-btn" class="end-time-fix-btn" data-i18n="recalculateTimesBtn" hidden>${t('recalculateTimesBtn')}</button>
          <button id="improve-route-btn" class="end-time-fix-btn" data-i18n="routeOrderBtn" hidden>${t('routeOrderBtn')}</button>
          <!-- 저장한 일정의 휴대폰 목록 끝, 편집 옆의 다시 만들기(글자 버튼). 떠 있는 줄의 #rebuild-trip-btn 과 같은 일을 한다. 그 밖에는 CSS 가 숨긴다. -->
          <button type="button" id="rebuild-inline-btn" class="rebuild-btn" data-i18n="rebuildTripShort" data-i18n-aria="editItineraryBtn" aria-label="${t('editItineraryBtn')}" hidden>${t('rebuildTripShort')}</button>
          <div id="cost-summary" class="cost-summary" style="display: none;"></div>
          <div id="day-tabs-container" class="day-tabs-container" style="display: none;">
            <!-- Tabs injected dynamically -->
          </div>
          <!-- 휴대폰 목록(phone-stop-list.js) 위의 안내 한 줄. 위 안내들은 휴대폰에서 이 한 줄로 접힌다. 데스크톱에서는 숨는다. -->
          <button type="button" id="notice-line" class="notice-line" aria-expanded="false" hidden><span class="notice-line-icon" aria-hidden="true">ⓘ</span><span class="notice-line-text"></span><span class="notice-line-more"></span></button>
          <span id="notice-live" class="visually-hidden" role="status" aria-live="polite"></span>
          <div class="timeline" id="timeline-container" style="transition: opacity 0.3s ease-in-out;">
            <!-- Dynamically injected -->
          </div>
        </div>
        <div class="itinerary-actions">
          <button id="download-image-btn" class="download-btn" data-i18n="downloadTicketBtn">${t('downloadTicketBtn')}</button>
          <button id="calendar-export-btn" class="download-btn" data-i18n="calendarExportBtn">${t('calendarExportBtn')}</button>
          <button id="share-itinerary-btn" class="share-btn" data-i18n="shareLinkBtn">${t('shareLinkBtn')}</button>
        </div>
        <!-- 주 버튼은 .itinerary-actions **밖**에 있어야 한다.

             sticky 요소는 부모 상자를 벗어나지 못한다. 조작 묶음 안에 두면
             그 묶음이 버튼 높이만큼밖에 안 되므로 미끄러질 자리가 없고,
             sticky 를 적어 놔도 아무 일도 일어나지 않는다(실제로 그랬다).
             하루치 타임라인을 품은 #results 의 자식이어야 화면 끝까지
             따라온다. 정리한다고 위 묶음 안으로 옮기지 말 것. -->
        <div class="actions-primary" id="actions-primary" hidden>
          <button type="button" id="rebuild-trip-btn" class="rebuild-btn" data-i18n="rebuildTripShort" data-i18n-aria="editItineraryBtn" aria-label="${t('editItineraryBtn')}" hidden>${t('rebuildTripShort')}</button>
          <button id="save-itinerary-btn" class="save-btn" data-i18n="saveItineraryBtn">이 일정 저장하기</button>
        </div>
      </div>
      <!-- 휴대폰 카드의 상세 보기. 카드들 뒤에 둬야 순서로 카드를 찾는 코드(영업시간 등)가 사본을 세지 않는다. -->
      <dialog id="card-detail" class="card-detail" aria-labelledby="card-detail-title">
        <div class="card-detail-head"><h2 id="card-detail-title"></h2><button type="button" class="card-detail-close" data-i18n-aria="cardDetailClose" aria-label="${t('cardDetailClose')}"><span aria-hidden="true">✕</span></button></div>
        <div class="card-detail-body"></div>
      </dialog>
    `;
  }

  setLoading(isLoading) {
    this.setAttribute('visible', '');
    const results = this.shadowRoot.getElementById('results');
    // A blank sheet on a slow share link looks finished; say it is still loading.
    const loading = this.shadowRoot.getElementById('results-loading');
    if (loading) loading.hidden = !isLoading;

    if (isLoading) {
      results.style.display = 'none';
    } else {
      results.style.display = 'block';
    }
  }

  /**
   * 호출부가 이미 .state-block 을 담은 마크업을 넘긴다.
   * 예전에는 여기서 다시 <p style="color:red"> 로 감싸서, 빈 상태 카드가
   * 빨간 글씨 문단 안에 들어가 있었다.
   */
  // A deleted, missing or unreadable trip: the shell listens so it can give the card the whole screen.
  showMissing(msg) {
    this.setError(msg);
    this.dispatchEvent(new CustomEvent('itinerary-missing'));
  }

  setError(msg) {
    this.setLoading(false);
    this.shadowRoot.getElementById('card-detail')?.close?.();
    const departureCard = this.shadowRoot.getElementById('departure-card');
    if (departureCard) departureCard.hidden = true;
    const container = this.shadowRoot.getElementById('timeline-container');
    container.innerHTML = msg;
    this.shadowRoot.querySelector?.('.stop-notes-status')?.remove();
  }

  cancelPendingLoad() {
    this._failedLoad = null;
    this.shadowRoot.getElementById?.('card-detail')?.close?.();
    this.shadowRoot.querySelectorAll?.('.stop-note-editor').forEach(form => { form.parentElement?.removeAttribute('data-note-open'); form.remove(); });
    this._stopSharedWatch?.();
    this._stopSharedWatch = null;
    this._loadVersion += 1;
    this._pendingDocument = null;
    this.invalidateMapRequest();
  }

  clear() {
    this.cancelPendingLoad();
    this.state.deactivate();
    this.refreshAccessControls();
    const container = this.shadowRoot.getElementById('timeline-container');
    if (container) container.innerHTML = '';
    this.shadowRoot.querySelector?.('.stop-notes-status')?.remove();
    // 지도 위 날짜 알약과 '다음 장소' 패널도 걷는다.
    announceStop(this);
    const dayTitle = this.shadowRoot.getElementById('day-title-header');
    if (dayTitle) { dayTitle.textContent = ''; dayTitle.style.display = 'none'; }
    const dayTabs = this.shadowRoot.getElementById('day-tabs-container');
    if (dayTabs) dayTabs.innerHTML = '';
    const primaryBar = this.shadowRoot.getElementById('actions-primary');
    if (primaryBar) primaryBar.hidden = true;
    const shareBtn = this.shadowRoot.getElementById('share-itinerary-btn');
    if (shareBtn) shareBtn.style.display = 'none';
    const downloadBtn = this.shadowRoot.getElementById('download-image-btn');
    if (downloadBtn) downloadBtn.style.display = 'none';
    const calendarBtn = this.shadowRoot.getElementById('calendar-export-btn');
    if (calendarBtn) calendarBtn.style.display = 'none';
    this.renderEndTimeWarning(0);
    this.lastTransitRoutes = [];
    this.transitUnavailable = false;
    const notice = this.shadowRoot.getElementById('transit-notice');
    if (notice) notice.style.display = 'none';
    const boundaryWarning = this.shadowRoot.getElementById('boundary-route-warning');
    if (boundaryWarning) boundaryWarning.hidden = true;
    const cost = this.shadowRoot.getElementById('cost-summary');
    if (cost) cost.style.display = 'none';
  }

  showResults(itineraryData, { access = 'private', id = null, title = null } = {}) {
    const userId = getCurrentUser()?.uid;
    if (userId) this.setSessionUser(userId);
    // A fresh draft already passed enforcePlannerConstraints before its measured fit (gemini-optimizer.js);
    // rerunning it here would let the pre-measure airport estimate delete visits the measured fit kept.
    const entry = this.state.open(itineraryData, {
      kind: access === 'shared' ? 'shared' : id ? 'private' : 'draft', id, title,
    });
    // 여행 중에 처음 열면 오늘 일차부터 보인다. 오늘이 일정에 없으면(-1) selectDay 가 무시한다.
    if (entry) this.state.selectDay(todayDayIndex(itineraryData, new Date()));
    if (!entry) {
      this.clear();
      this.setError(`<div class="state-block"><p class="state-desc" data-i18n="viewNoItemsDesc">${t('viewNoItemsDesc')}</p></div>`);
      return false;
    }
    this.renderCurrentState();
    return true;
  }

  renderCurrentState() { return renderCurrentState(this); }

  renderDayTabs(safePlan) { return renderDayTabs(this, safePlan); }

  renderActiveDay(safePlan) { return renderActiveDay(this, safePlan); }
}

customElements.define('itinerary-view', ItineraryView);
