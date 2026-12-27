import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { IonButton, IonContent, IonModal, IonPage, IonProgressBar, useIonActionSheet } from '@ionic/react';
import { useLocation, useNavigate } from 'react-router-dom';
import { sheetFramePadding } from '../domains/map/services/map-framing.mjs';
import { offlineTrips } from '../domains/itinerary/services/offline-trips.mjs';
import { normalizeData } from '../domains/itinerary/services/itinerary-normalize.mjs';
import { getLang } from '../utils/i18n.js';
import { plannerDraftStore } from '../domains/planner/services/planner-draft.mjs';
import { getCurrentUser, missingFirebaseConfig } from '../domains/auth/services/firebase-auth.js';
import { t } from '../utils/i18n.js';
import { localizeBoundaryItem } from '../domains/planner/services/planner-constraints.mjs';
import { showConfirm } from '../utils/confirm-dialog.js';
import { destinations, destinationById, destinationCountries } from '../domains/planner/services/travel-destinations.mjs';
import { courseCity, filterCourses } from '../domains/itinerary/services/course-community.mjs';
import { CountryPicker, CountrySubtitle } from './country-picker.jsx';
import { DestinationScreen } from './destination-screen.jsx';
import { PreferenceView } from '../domains/planner/ui/PreferenceView.jsx';
import { useStageTransition } from './screen-transition.js';
import { registerLeaveBlocker } from './plan-exit-guard.js';

const LazyLoginView = lazy(() => import('../domains/auth/ui/AuthViews.jsx').then(m => ({ default: m.LoginView })));
const LazyJoinView = lazy(() => import('../domains/auth/ui/AuthViews.jsx').then(m => ({ default: m.JoinView })));
const LazyVerifyView = lazy(() => import('../domains/auth/ui/AuthViews.jsx').then(m => ({ default: m.VerifyView })));
const LazyProfileView = lazy(() => import('../domains/profile/ui/ProfileView.jsx').then(m => ({ default: m.ProfileView })));
const LazyAccountDeletionStatusView = lazy(() => import('../domains/profile/ui/ProfileView.jsx').then(m => ({ default: m.AccountDeletionStatusView })));

let generatedPlan = null;

// The country and city live in the URL, so Back steps up one level and a reload keeps them.
function usePlacePick(path) {
  const location = useLocation();
  const navigate = useNavigate();
  // Ionic keeps this page mounted under later routes; keep showing its own last address.
  const shown = useRef(location.search);
  if (location.pathname === path) shown.current = location.search;
  const query = new URLSearchParams(shown.current);
  // The address bar is untrusted: only known countries and cities of that country count.
  const city = destinations.find(item => item.id === query.get('city') && item.country === query.get('country')) || null;
  const country = city?.country || (destinationCountries.includes(query.get('country')) ? query.get('country') : '');
  const pick = next => navigate(`${path}?${new URLSearchParams(next)}`, { state: { picked: true } });
  const back = () => {
    // A step picked here sits right after its parent in history; a pasted or reloaded deep link may not.
    if (location.state?.picked) navigate(-1);
    else if (city) navigate(`${path}?country=${country}`, { replace: true });
    else if (country) navigate(path, { replace: true });
    else window.navigate('/home');
  };
  return { country, city, pick, back };
}

export function RecommendScreen({ settings, userId }) {
  const { country, city, pick, back } = usePlacePick('/recommend');
  const stageRef = useStageTransition(city?.id || country || 'country');
  const recommendationCities = destinations;
  return <IonPage><IonContent className="ion-padding shell-content">
    <div className="ionic-page-nav">
      <button onClick={back}><span aria-hidden="true">←</span> {t('shellBack')}</button>
      {settings}
    </div>
    {city ? <DestinationScreen key={city.id} browseCity={city} userId={userId} embedded /> : <section ref={stageRef} className="flow-page">
      {!city && <h1>{t(country ? 'flowCity' : 'flowCountry')}</h1>}
      {country && !city && <CountrySubtitle code={country} />}
      {!country && <CountryPicker kind="recommend" onSelect={next => pick({ country: next })} />}
      {country && !city && <div className="flow-choices country-grid city-grid">{recommendationCities.map(city => city.country === country ? <button key={city.id} data-recommend-city={city.id} onClick={() => pick({ country, city: city.id })}>{t(city.key)}</button> : null)}</div>}
    </section>}
  </IonContent></IonPage>;
}

export function CoursesScreen({ settings }) {
  const { country, city, pick: pickPlace, back: backPlace } = usePlacePick('/courses');
  const navigate = useNavigate();
  const [loadState, setLoadState] = useState('loading');
  // A review link that cannot open its course says why, on whichever step the address shows.
  const [reviewNotice, setReviewNotice] = useState('');
  const stageRef = useStageTransition(city?.id || country || 'country');
  const courseCities = destinations;
  // Once the user picks or goes back, a late review-link lookup must not move them.
  const picked = useRef(false);
  const pick = next => { picked.current = true; setReviewNotice(''); pickPlace(next); };
  useEffect(() => {
    let active = true;
    void Promise.all([
      import('../domains/planner/ui/home-courses.js'),
      import('../domains/planner/ui/public-courses.js'),
    ]).then(() => { if (active) setLoadState('ready'); })
      .catch(() => { if (active) setLoadState('error'); });
    // Review links (route pages, post-login return) open the course's city; public-courses then opens its panel.
    const query = new URLSearchParams(window.location.search);
    const reviewId = query.get('review');
    if (/^[a-zA-Z0-9]+$/.test(reviewId || '')) void import('../domains/itinerary/services/public-course-service.js')
      .then(service => service.getPublicCourse(reviewId))
      .then(course => {
        if (!active || picked.current || window.location.pathname !== '/courses') return;
        if (!course) {
          setReviewNotice('courseReviewMissing');
          query.delete('review');
          navigate(`/courses${query.toString() ? `?${query}` : ''}`, { replace: true });
          return;
        }
        // A city whose list shows the course stays (a course can match two cities); public-courses opens the panel.
        if (city && filterCourses([course], { city: city.id }).length) return;
        const id = courseCity(course);
        const match = destinations.find(item => item.id === id);
        if (match) navigate(`/courses?${new URLSearchParams({ country: match.country, city: match.id, review: reviewId })}`, { replace: true });
        else setReviewNotice('courseReviewOutsideCatalogue');
      })
      .catch(error => { console.error('Review course unavailable:', error); if (active && !picked.current && !city) setReviewNotice('courseReviewUnavailable'); });
    return () => { active = false; };
  }, []);
  const back = () => {
    picked.current = true;
    setReviewNotice('');
    backPlace();
  };
  return <IonPage><IonContent className="ion-padding shell-content">
    <div className="ionic-page-nav">
      <button onClick={back}><span aria-hidden="true">←</span> {t('shellBack')}</button>
      {settings}
    </div>
    <section ref={stageRef} className="flow-page">
      <h1>{t(city ? 'courseBrowseTitle' : country ? 'flowCity' : 'courseCountryTitle')}</h1>
      {country && !city && <CountrySubtitle code={country} />}
      {/* Always mounted: a live region that appears together with its text may never be announced. */}
      <p role="status" className="course-review-notice">{reviewNotice && t(reviewNotice)}</p>
      {!country && <CountryPicker kind="course" onSelect={next => pick({ country: next })} />}
      {country && !city && <div className="flow-choices country-grid city-grid">{courseCities.map(city => city.country === country ? <button key={city.id} data-course-city={city.id} onClick={() => pick({ country, city: city.id })}>{t(city.key)}</button> : null)}</div>}
      {city && <div key={city.id}>
        <p>{t(`country${country}`)} · {t(city.key)}</p>
        {loadState === 'loading' && <p role="status">{t('discoveryScreenLoading')}</p>}
        {loadState === 'error' && <div role="alert"><p>{t('discoveryScreenFailed')}</p><button onClick={() => window.location.reload()}>{t('discoveryScreenReload')}</button></div>}
        {loadState === 'ready' && <><home-courses city={city.id} /><public-courses city={city.id} /></>}
      </div>}
    </section>
  </IonContent></IonPage>;
}

// Says why sign-in is asked; for planning it names only what the guest draft really holds.
function authReason(search) {
  const next = new URLSearchParams(search).get('next') || '';
  if (next.startsWith('/profile')) return t('authReasonAccount');
  if (!['/preference/1', '/preference/2', '/plan'].includes(next)) return '';
  const { destination, anchorSchedules } = plannerDraftStore.read();
  const city = destinationById(destination?.id);
  if (!city) return t('authReasonPlan');
  return anchorSchedules.length
    ? t('authReasonPlaces').replace('{0}', anchorSchedules.length).replace('{1}', t(city.key))
    : t('authReasonCity').replace('{0}', t(city.key));
}

export function AuthScreen({ kind, search, settings }) {
  const reason = kind === 'verify' ? '' : authReason(search);
  return <IonPage><IonContent className="ion-padding shell-content">
    <div className="ionic-page-nav"><button className="ionic-wordmark" onClick={() => window.navigate('/home')}>ComPasser</button>{settings}</div>
    <div className="ionic-legacy-auth">
      {!!missingFirebaseConfig.length && <p role="alert">{t('configErrorBody').replace('{0}', missingFirebaseConfig.join(', '))}</p>}
      {reason && <p className="ionic-auth-reason">{reason}</p>}
      <Suspense fallback={null}>
        {kind === 'login' ? <LazyLoginView search={search} /> : kind === 'join' ? <LazyJoinView search={search} /> : <LazyVerifyView search={search} />}
      </Suspense>
    </div>
  </IonContent></IonPage>;
}

export function PreferenceScreen({ step, settings, active }) {
  const navigate = useNavigate();
  const location = useLocation();
  const editingDates = step === 1 && location.state?.returnTo === '/plan';
  useEffect(() => {
    if (!active) return undefined;
    plannerDraftStore.update({ step: `/preference/${step}` });
    if (step === 2 && !plannerDraftStore.read().date.length) {
      navigate('/preference/1', { replace: true });
    }
    return undefined;
  }, [step, navigate, active]);
  return (
    <IonPage>
      <IonContent className="ion-padding shell-content">
        <div className="ionic-page-nav">
          <button type="button" onClick={() => navigate(editingDates ? '/plan' : step === 1 ? '/destination' : '/preference/1')}>
            <span aria-hidden="true">←</span> {t('shellBack')}
          </button>
          {settings}
        </div>
        <PreferenceView step={step} returnToPlan={editingDates} active={active} />
      </IonContent>
    </IonPage>
  );
}

const GENERATION_STAGES = [['draft', 'shellStageDraft'], ['places', 'shellStagePlaces'], ['routes', 'shellStageRoutes']];

export function PlanScreen({ user, settings }) {
  const form = useRef(null);
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const [phase, setPhase] = useState('form');
  const phaseRef = useStageTransition(phase);
  const [error, setError] = useState('');
  const [retryable, setRetryable] = useState(false);
  const [canRecover, setCanRecover] = useState(false);
  const [stage, setStage] = useState('draft');
  const retry = useRef(null);
  const run = useRef(0);
  const creditsUid = useRef();

  useEffect(() => {
    if (pathname !== '/plan') return undefined;
    setPhase('form');
    setCanRecover(false);
    plannerDraftStore.update({ step: search.includes('review=1') ? '/plan?review=1' : '/plan' });
    const element = form.current;
    // Another account's balance (a zero blocks the button) must not show while this one loads; the element is defined after its lazy import.
    if (creditsUid.current !== user?.uid) { creditsUid.current = user?.uid; element?.setGenerationCredits?.(undefined); }
    let generate;
    let loadCredits = () => {};
    let cancelled = false;
    let stopping = null;
    let attempt = null;
    const draftKey = () => JSON.stringify({ ...plannerDraftStore.read(), step: null });
    const discard = () => { run.current++; attempt = null; retry.current = null; setCanRecover(false); element?.discardDraft?.(); setPhase('form'); };
    window.addEventListener('planner-draft-discarded', discard);
    // Stopping detaches the current wait. Only an explicit retry can show its eventual result.
    const stop = async () => {
      if (stopping) return;
      stopping = new AbortController();
      const accepted = await showConfirm({ title: t('planStopTitle'), message: t(element.generationCredits === 'unlimited' ? 'planStopMessageUnlimited' : 'planStopMessage'), confirmText: t('planStopYes'), cancelText: t('planStopNo'), signal: stopping.signal });
      stopping = null;
      if (!accepted || !element?.isGenerating) return;
      run.current++;
      element.isGenerating = false;
      setCanRecover(true);
      setPhase('form');
      window.dispatchEvent(new CustomEvent('itinerary-generation-complete'));
      loadCredits();
      element.showReview();
    };
    const exitRequested = event => { if (element?.isGenerating) { event.preventDefault(); void stop(); } };
    window.addEventListener('plan-exit-requested', exitRequested);
    const runGeneration = async current => {
      if (cancelled || element?.isGenerating || getCurrentUser()?.uid !== user?.uid) return;
      if (current.draftKey !== draftKey()) {
        setCanRecover(false);
        setRetryable(false);
        setError(t('generationRecoveryDraftChanged'));
        setPhase('error');
        return;
      }
      element.isGenerating = true;
      const request = ++run.current;
      const userId = getCurrentUser()?.uid;
      retry.current = () => runGeneration(current);
      setCanRecover(false);
      setPhase('loading');
      setStage('draft');
      setError('');
      try {
        const result = await generate(current.input, {
          requestId: current.id, lang: current.lang,
          onStage: next => { if (request === run.current) setStage(next); },
        });
        if (request !== run.current || getCurrentUser()?.uid !== userId) return;
        generatedPlan = { userId, plan: result };
        plannerDraftStore.clear();
        navigate('/view');
      } catch (cause) {
        if (request === run.current) {
          setError(cause?.outcomeUnknown && element.generationCredits === 'unlimited' ? t('generationOutcomeUnknownUnlimited') : cause?.message || t('generationFail'));
          setRetryable(cause?.retryable === true);
          setCanRecover(cause?.outcomeUnknown === true);
          if (cause?.recoveryExpired) attempt = null;
          setPhase('error');
        }
      } finally {
        // Each attempt may spend or refund a credit, so the review shows the server's balance on return.
        loadCredits();
        if (request === run.current) { stopping?.abort(); element.isGenerating = false; window.dispatchEvent(new CustomEvent('itinerary-generation-complete')); }
      }
    };
    const onGenerate = event => {
      if (element?.isGenerating) return;
      const inputKey = JSON.stringify(event.detail);
      const currentDraftKey = draftKey();
      if (attempt?.inputKey !== inputKey || attempt?.draftKey !== currentDraftKey) {
        attempt = { inputKey, draftKey: currentDraftKey, input: structuredClone(event.detail),
          id: `${Date.now()}.${crypto.randomUUID()}`, lang: getLang() };
      }
      void runGeneration(attempt);
    };
    void Promise.all([
      import('../domains/planner/ui/travel-form.js'),
      import('../domains/planner/services/gemini-optimizer.js'),
    ]).then(([, service]) => {
      if (cancelled) return;
      generate = service.generateOptimizedItinerary;
      element?.refreshFromStorage();
      if (search.includes('review=1')) element?.showReview();
      element?.renderPreferenceBadges();
      element?.syncDateFloor();
      loadCredits = () => service.getGenerationCredits().then(balance => { if (!cancelled) element?.setGenerationCredits(balance); }).catch(() => { if (!cancelled) element?.setGenerationCredits(null); });
      loadCredits();
      element?.addEventListener('generate-itinerary', onGenerate);
    });
    return () => { cancelled = true; run.current++; retry.current = null; stopping?.abort(); window.removeEventListener('planner-draft-discarded', discard); window.removeEventListener('plan-exit-requested', exitRequested); if (element) { element.isGenerating = false; element.isSubmitting = false; } element?.removeEventListener('generate-itinerary', onGenerate); };
  }, [navigate, pathname, search, user?.uid]);

  return <IonPage><IonContent className="ion-padding shell-content">
    <div className="ionic-page-nav"><button onClick={() => navigate('/preference/2')}><span aria-hidden="true">←</span> {t('shellBack')}</button>{settings}</div>
    {phase === 'form' && canRecover && <IonButton fill="outline" onClick={() => retry.current?.()}>{t('shellRecoverGeneration')}</IonButton>}
    <div ref={phase === 'form' ? phaseRef : null} className={phase === 'form' ? '' : 'ionic-form-hidden'}><travel-form ref={form} handoff-flow="" /></div>
    {/* The page stays mounted behind the result after a run; off /plan its stale 'generating' block must not show through. */}
    {phase !== 'form' && pathname === '/plan' && <div ref={phaseRef} className="ionic-generation" role="status" aria-live="polite">
      {phase === 'loading' ? <><h2>{t('shellGenerating')}</h2>
        <ol className="ionic-generation-steps" aria-hidden="true">{GENERATION_STAGES.map(([key, label]) => <li key={key} aria-current={key === stage ? 'step' : undefined}>{t(label)}</li>)}</ol>
        <p className="ionic-visually-hidden">{t(GENERATION_STAGES.find(([key]) => key === stage)[1])}</p>
        <p>{t('shellGeneratingWait')}</p><IonProgressBar type="indeterminate" /></>
        : <><h2>{t('shellGenerationFailed')}</h2><p role="alert">{error}</p>
          {retryable && <IonButton onClick={() => retry.current?.()}>{t(canRecover ? 'shellRecoverGeneration' : 'shellRetry')}</IonButton>}
          <IonButton fill={retryable ? 'outline' : 'solid'} onClick={() => setPhase('form')}>{t('shellReturnToForm')}</IonButton></>}
    </div>}
  </IonContent></IonPage>;
}

// 휴대폰 기본 시트는 목록 첫 카드들이 보이는 높이다. 보통 지도가 화면의 약 55%를 갖는다.
// 낮은 화면(SE 667px 등)에서는 일정 이름·날짜 탭과 떠 있는 저장 줄 사이에 카드 한 장이 다 들어가도록 시트를 더 올린다.
// shortcut: 앱을 연 때의 높이로 한 번 정한다(회전해도 그대로), 가로 사용이 흔해지면 회전 때 다시 정한다.
const RESULT_SHEET_DEFAULT = window.innerHeight < 750 ? 0.6 : 0.45;

export function ResultScreen({ path, active, user, authSettled }) {
  const itinerary = useRef(null);
  const location = useLocation();
  const [offline, setOffline]=useState(navigator.onLine===false);
  const offlineMode = offline || new URLSearchParams(location.search).get('offline') === '1';
  useEffect(() => { const update=()=>setOffline(navigator.onLine===false); window.addEventListener('online',update);window.addEventListener('offline',update);return()=>{window.removeEventListener('online',update);window.removeEventListener('offline',update);}; }, []);
  const [desktop, setDesktop] = useState(() => window.matchMedia('(min-width: 900px)').matches);
  const [ready, setReady] = useState(false);
  // The sheet unmounts without onDidDismiss on desktop and offline; the next sheet must present before it loads.
  if (ready && (desktop || offlineMode)) setReady(false);
  const [loaded, setLoaded] = useState(false);
  // 휴대폰 지도 위 날짜 알약과 '다음 장소' 패널의 내용(itinerary-view 의 stop-focus).
  const [stop, setStop] = useState(null);
  // 시트가 지금 덮은 높이. '다음 장소' 패널이 시트 바로 위에 따라 붙는다(--sheet-cover).
  const [cover, setCover] = useState(RESULT_SHEET_DEFAULT);
  // A missing or failed trip has no map to show: the card takes the full width and carries its own Back.
  const [missing, setMissing] = useState(false);
  const navigate = useNavigate();
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const sheet = useRef(null);
  const mapView = useRef(null);
  const fullSheet = useRef(false);
  // Ionic leaves the sheet unnamed and its handle in English, with no prop for either, so set them in its shadow root
  // after every render (a language switch re-renders). Below full height the map's Back and share stay usable beside it,
  // so it is modal only at full height, where Ionic covers the map and traps focus.
  const nameSheet = () => {
    const root = sheet.current?.shadowRoot;
    const dialog = root?.querySelector('[role=dialog]');
    dialog?.setAttribute('aria-label', t('shellResult'));
    dialog?.setAttribute('aria-modal', String(fullSheet.current));
    root?.querySelector('.modal-handle')?.setAttribute('aria-label', t('sheetResize'));
  };
  useEffect(nameSheet);
  // The view reports a deleted, missing or unreadable trip, also when a later recheck finds it gone.
  useEffect(() => {
    const view = itinerary.current;
    const onMissing = () => setMissing(true);
    const onRecovered = () => { setMissing(false); void sheet.current?.setCurrentBreakpoint(RESULT_SHEET_DEFAULT); };
    // A card or leg row picked at full height brings the sheet down so the map shows it, and keeps that card in sight.
    const onCardChosen = event => {
      if (!fullSheet.current) return;
      void sheet.current?.setCurrentBreakpoint(RESULT_SHEET_DEFAULT).then(() => event.detail?.card?.scrollIntoView({ block: 'start' }));
    };
    const onStop = event => setStop(event.detail);
    const onRebuild = () => edit();
    const events = { 'itinerary-missing': onMissing, 'itinerary-recovered': onRecovered, 'card-chosen': onCardChosen, 'stop-focus': onStop, 'rebuild-trip': onRebuild };
    Object.entries(events).forEach(([name, handler]) => view?.addEventListener(name, handler));
    return () => Object.entries(events).forEach(([name, handler]) => view?.removeEventListener(name, handler));
  // `ready`: the sheet renders a new view each time it presents.
  }, [loaded, desktop, offlineMode, ready]);
  // A page kept in the outlet must not carry the last trip's state into the next one.
  useEffect(() => { if (!active) { setMissing(false); setStop(null); } }, [active]);
  // On a phone the missing-trip card opens to full height instead of leaving an empty map above it.
  useEffect(() => { if (missing && ready && active && !desktop) void sheet.current?.setCurrentBreakpoint(1); }, [missing, ready, active, desktop]);

  // '지도에서 보기' opens a leg on the map; only a full-height sheet hides the map, so bring that one down.
  useEffect(() => {
    const showMap = () => { if (fullSheet.current) void sheet.current?.setCurrentBreakpoint(RESULT_SHEET_DEFAULT); };
    window.addEventListener('show-map-leg', showMap);
    return () => window.removeEventListener('show-map-leg', showMap);
  }, []);

  // The map only knows it is covered through this; on a phone the sheet and button row take most of it.
  useEffect(() => {
    const view = mapView.current;
    if (!view) return undefined;
    view.getFrameInsets = desktop ? undefined : () => {
      const page = view.closest('.ionic-result-page');
      const backBottom = page?.querySelector('.ionic-result-back')?.getBoundingClientRect().bottom;
      // The next-place panel sits on the map just above the sheet; frame the route above it too.
      const stage = view.getBoundingClientRect();
      const panelTop = page?.querySelector('.ionic-next-place')?.getBoundingClientRect().top;
      const cover = panelTop ? Math.max(RESULT_SHEET_DEFAULT, (stage.bottom - panelTop) / (stage.height || 1)) : RESULT_SHEET_DEFAULT;
      return sheetFramePadding(stage, backBottom ?? 0, cover);
    };
    if (desktop) return undefined;
    // Rotation keeps the map's centre, which pushes a route framed above the sheet off the top.
    // Wait for the new size to reach the map; only width counts, so the keyboard never moves it.
    let width = view.clientWidth;
    let frame = 0;
    const observer = new ResizeObserver(() => {
      if (view.clientWidth === width) return;
      width = view.clientWidth;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => view.reframe?.());
    });
    observer.observe(view);
    return () => { observer.disconnect(); cancelAnimationFrame(frame); };
  }, [desktop, offlineMode]);

  // One subscription for the page's life: re-subscribing on each offline switch missed a resize made in between.
  useEffect(() => {
    const media = window.matchMedia('(min-width: 900px)');
    const update = () => setDesktop(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    if (offlineMode) return undefined;
    let cancelled = false;
    // null (falsy) marks a failed load, so the effects below still wait for the views.
    void Promise.all([import('../domains/map/ui/map-view.js'), import('../domains/itinerary/ui/itinerary-view.js')])
      .then(() => { if (!cancelled) setLoaded(true); }, () => { if (!cancelled) setLoaded(null); });
    // A saved or shared trip needs the Firestore SDK; fetch it alongside the views instead of after them.
    if (/^\/(?:view|share)\//.test(path)) void import('../lib/firestore-lazy.mjs').then(lazy => lazy.loadFirestore()).catch(() => {});
    return () => { cancelled = true; };
  }, [offlineMode]);

  useEffect(() => {
    if (offlineMode || !active || !(desktop || ready) || !loaded || (!authSettled && !path.startsWith('/share/'))) return undefined;
    const view = itinerary.current;
    if (!view) return;
    view.setSessionUser(user?.uid || null);
    setMissing(false);
    const match = path.match(/^\/(view|share)\/([a-zA-Z0-9]+)$/);
    if (match) void view.loadItineraryById(match[2], { sharedOnly: match[1] === 'share', userId: user?.uid });
    else if (path === '/view') {
      if (generatedPlan?.userId === user?.uid) {
        view.showResults(generatedPlan.plan);
        generatedPlan = null;
      } else {
        generatedPlan = null;
        if (!view.restoreDraft()) navigate(view.state.savedDraftId ? `/view/${view.state.savedDraftId}` : '/plan', { replace: true });
      }
    }
    return () => view.cancelPendingLoad();
  }, [ready, desktop, loaded, active, authSettled, path, user?.uid, navigate, offlineMode]);

  // Generation success clears the planner, so the result's own request is the only copy of the inputs.
  const keepInputs = view => {
    const request = view.currentItinerary?.request || view.currentItinerary?.metadata?.request;
    if (request) plannerDraftStore.save(request);
  };
  const edit = () => {
    const view = itinerary.current;
    if (!view?.canEdit()) return;
    keepInputs(view);
    // Editing the inputs keeps the trip's own edits on this page behind the planner.
    navigate('/plan', { state: { keepTrip: true } });
  };
  // Leaving a saved trip with unsaved edits asks first; leaving drops those edits so it reopens as saved.
  const activeRef = useRef(active);
  activeRef.current = active;
  useEffect(() => registerLeaveBlocker({
    title: 'resultEditsLeaveTitle',
    message: 'resultEditsLeaveMessage',
    confirm: 'resultEditsLeaveDiscard',
    cancel: 'resultEditsKeep',
    active: ({ from, to, state }) => {
      if (!activeRef.current || from !== path || state?.keepTrip) return false;
      // Before the element upgrades it has no state yet.
      const view = itinerary.current;
      const entry = view?.state?.current;
      // A save in progress writes the edits; one that turned the trip into a new one moves to that trip's own address.
      return Boolean(entry?.source.kind === 'private' && entry.unsaved && !view._saving && view.canEdit() && to !== `/view/${entry.source.id}`);
    },
    discard: () => {
      const view = itinerary.current;
      const id = view?.state?.current?.source.id;
      // Every mounted trip view drops its copy, or another one could write it back to the session.
      if (id) window.dispatchEvent(new CustomEvent('itinerary-edits-discarded', { detail: { id, userId: view.state.userId } }));
    },
  }), [path]);
  const leaveDialog = useRef(null);
  const [presentShare, dismissShare] = useIonActionSheet();
  // A route change (Back included) closes the leave question and the share choice instead of leaving them over the next page,
  // where nothing they offer could act on this trip anymore.
  useEffect(() => () => { leaveDialog.current?.abort(); void dismissShare(); }, [active, path]);
  const back = async () => {
    const view = itinerary.current;
    const editable = view?.currentItinerary && view.canEdit();
    // Bare /view only shows the unsaved generated draft; saving moves to /view/:id.
    if (editable && path === '/view') {
      leaveDialog.current = new AbortController();
      const leave = await showConfirm({ title: t('resultLeaveTitle'), message: t('resultLeaveMessage'), confirmText: t('resultLeaveDiscard'), cancelText: t('resultLeaveStay'), signal: leaveDialog.current.signal });
      if (!leave || window.location.pathname !== path) return;
      keepInputs(view);
    // Saving a fresh result replaces /view, so the planner sits right behind it and needs its inputs back.
    } else if (editable && view.state.current?.savedFromDraft) keepInputs(view);
    navigate(window.history.state?.idx > 0 ? -1 : '/');
  };

  // ↑ offers the same two ways to share as the end of the list: copy a link, or save or share the ticket image.
  // The button stays enabled while one runs, so Ionic can give it focus back; the view's actions ignore a second run.
  const chooseShare = () => presentShare({ header: t('shareItineraryBtn'), animated: !reducedMotion, buttons: [
    { text: t('shareLinkBtn'), handler: () => { void itinerary.current?.shareItinerary(); } },
    { text: t('downloadTicketBtn'), handler: () => { void itinerary.current?.downloadAsImage(); } },
    { text: t('cancelBtn'), role: 'cancel' },
  ] });
  // On a phone the map carries the day, share and the next stop (soft minimal); the desktop keeps them in its schedule column.
  const overlay = !desktop && !missing && stop;
  const map = <IonContent fullscreen scrollY={false} className={`ionic-map-content${overlay && stop.next ? ' has-next-place' : ''}`} style={{ '--sheet-cover': cover }}>
      <map-view ref={mapView} />
      <IonButton className="ionic-result-back" aria-label={t('shellBack')} onClick={() => void back()}><span aria-hidden="true">←</span></IonButton>
      {overlay && <p className="ionic-day-pill">{stop.day}</p>}
      {overlay && <IonButton className="ionic-result-share" aria-label={t('shareItineraryBtn')} onClick={chooseShare}><svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3v12M7 8l5-5 5 5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" /></svg></IonButton>}
      {overlay && stop.next && <section className="ionic-next-place" aria-label={t('nextPlaceLabel')} onClick={(event) => { if (!event.target.closest('button') && Number.isInteger(stop.index)) mapView.current?.showStop(stop.index); }}>
        {/* A constant SVG from itinerary-render-helpers.js ICON, never trip data. */}
        <span className="ionic-next-place-icon" aria-hidden="true" dangerouslySetInnerHTML={{ __html: stop.next.icon }} />
        <p><span>{t('nextPlaceLabel')}</span><strong>{[stop.next.title, stop.next.travel].filter(Boolean).join(' · ')}</strong></p>
        <button type="button" onClick={event => itinerary.current?.openNextDirections(event.currentTarget)}>{t('directionsBtn')}</button>
      </section>}
    </IonContent>;
  // No language switch here: the trip's title leads the sheet; the switch stays on home and the profile.
  const schedule = <>{missing && <div className="ionic-sheet-settings"><button className="ionic-result-missing-back" onClick={() => void back()}><span aria-hidden="true">←</span> {t('shellBack')}</button></div>}{loaded === false && <p className="ionic-result-loading" role="status">{t('resultLoading')}</p>}{loaded === null && <div role="alert"><p>{t('discoveryScreenFailed')}</p><button onClick={() => window.location.reload()}>{t('discoveryScreenReload')}</button></div>}<itinerary-view ref={itinerary} day-editing="" mobile-summary={desktop ? undefined : ''} sheet-peek={!desktop && cover < RESULT_SHEET_DEFAULT ? '' : undefined} /></>;

  if (offlineMode) {
    const id=path.match(/^\/view\/([a-zA-Z0-9]+)$/)?.[1];
    const saved=offlineTrips.get(user?.uid,id);
    return <IonPage><IonContent className="ion-padding shell-content"><div className="ionic-page-nav"><button onClick={()=>navigate(window.history.state?.idx > 0 ? -1 : '/profile/trips')}><span aria-hidden="true">←</span> {t('shellBack')}</button></div><section className="flow-page">
      <h1>{saved?.title || t('tabTrips')}</h1><p role="status">{t('offlineNotice')}</p>
      {saved ? <><p>{t('offlineSavedAt').replace('{0}',new Date(saved.savedAt).toLocaleString(getLang()==='en'?'en-US':'ko-KR'))}</p>{normalizeData(saved.itineraryPlan).days.map(day=><section key={day.day} className="offline-day"><h2>{t('day_n').replace('{0}', day.day)} · {day.date}</h2>{day.scheduleItems.map(item=>localizeBoundaryItem(item,getLang())).map((item,index)=><article key={index}><strong>{item.time} – {item.endTime}</strong><h3>{(!item.stayUnsetLabel && item.resolvedName) || item.title}</h3><p>{item.stayUnsetLabel || item.selectedPlace?.formattedAddress || item.verifiedPlace?.formattedAddress || item.resolvedAddress || item.location}</p></article>)}</section>)}</> : <p>{t('offlineEmpty')}</p>}
    </section></IonContent></IonPage>;
  }
  return <IonPage className="ionic-result-page">
    {desktop ? <div className={`ionic-result-desktop${missing ? ' ionic-result-missing' : ''}`}>
      <aside className="ionic-desktop-schedule" aria-label={t('shellResult')}>{schedule}</aside>
      {map}
    </div> : <>
      {map}
      <IonModal ref={sheet} className="ionic-result-sheet" canDismiss={!active} isOpen={active} animated={!reducedMotion}
      breakpoints={[0.2, RESULT_SHEET_DEFAULT, 1]} initialBreakpoint={RESULT_SHEET_DEFAULT} backdropBreakpoint={RESULT_SHEET_DEFAULT}
      handle handleBehavior="cycle" expandToScroll={false} onDidPresent={() => { nameSheet(); setReady(true); setCover(RESULT_SHEET_DEFAULT); }}
      onIonBreakpointDidChange={event => { fullSheet.current = event.detail.breakpoint > RESULT_SHEET_DEFAULT; setCover(event.detail.breakpoint); nameSheet(); }}
      onDidDismiss={() => setReady(false)}>
        <IonContent className="ionic-result-sheet-content">{schedule}</IonContent>
      </IonModal>
    </>}
  </IonPage>;
}

export function ProfileScreen({ tab, settings, active, userId }) {
  const location = useLocation();
  const [credits, setCredits] = useState(undefined);
  useEffect(() => {
    setCredits(undefined);
  }, [userId]);
  useEffect(() => {
    let cancelled = false;
    if (!active || userId === 'guest') return undefined;
    // Refetched on every visit, as a generation may have spent or refunded a credit; the view is keyed by user, so another account starts at loading.
    void import('../domains/planner/services/gemini-optimizer.js')
      .then(service => service.getGenerationCredits())
      .then(balance => { if (!cancelled) setCredits(balance); }, () => { if (!cancelled) setCredits(null); });
    return () => { cancelled = true; };
  }, [tab, active, location.search, userId]);
  // Keyed here, not on the page: a remounted IonPage loses Ionic's hidden state and covers the current page.
  return (
    <IonPage>
      <IonContent className="ion-padding shell-content">
        <div className="ionic-page-nav">{settings}</div>
        {userId !== 'guest' && (
          <Suspense fallback={null}>
            <LazyProfileView
              key={userId}
              tab={tab}
              active={active}
              standaloneTrips={tab === 'trips' && location.pathname.replace(/\/+$/, '') === '/profile/trips'}
              generationCredits={credits}
            />
          </Suspense>
        )}
      </IonContent>
    </IonPage>
  );
}

export function AccountDeletionScreen({ settings }) {
  return (
    <IonPage>
      <IonContent className="ion-padding shell-content">
        <div className="ionic-page-nav">
          <button className="ionic-wordmark" onClick={() => window.navigate('/home')}>ComPasser</button>
          {settings}
        </div>
        <Suspense fallback={null}>
          <LazyAccountDeletionStatusView />
        </Suspense>
      </IonContent>
    </IonPage>
  );
}
