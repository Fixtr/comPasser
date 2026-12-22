import React, { lazy, Suspense, useEffect, useId, useRef, useState } from 'react';
import { IonContent, IonPage } from '@ionic/react';
import { useLocation, useNavigate } from 'react-router-dom';
import { plannerDraftStore } from '../domains/planner/services/planner-draft.mjs';
import { searchCities } from '../domains/planner/services/city-search.mjs';
import { t, tFor, getLang } from '../utils/i18n.js';

// The world map data and d3 are about 50 KB gzip; home paints its text first and the globe follows.
// Search shortcuts: id, name key, flag, and short tag key of catalogue cities, so the catalogue itself still loads only when used.
const CITY_CHIPS = [
  ['tokyo', 'cityTokyo', '🇯🇵', 'homeCityTagTokyo'],
  ['taipei', 'cityTaipei', '🇹🇼', 'homeCityTagTaipei'],
  ['bangkok', 'cityBangkok', '🇹🇭', 'homeCityTagBangkok'],
];
const TravelGlobe = lazy(() => import('./travel-globe.jsx').then(module => ({ default: module.TravelGlobe })));

export function HomeScreen({ pageActive, user, authSettled, settings }) {
  const navigate = useNavigate();
  const location = useLocation();
  // Ionic keeps the '/' and '/home' pages mounted together; only the shown one may run home's effects and globe.
  const active = pageActive;
  const [importStatus, setImportStatus] = useState('');
  const [pickedCountry, setPickedCountry] = useState(null);
  const [pickedCity, setPickedCity] = useState(null);
  const [query, setQuery] = useState('');
  // Closed at first: the globe took half a phone screen, and its chunk and animation wait until asked for.
  const [globeOpen, setGlobeOpen] = useState(false);
  // null until the search is first used, false when the download failed.
  const [catalogue, setCatalogue] = useState(null);
  // The chip whose tap waits for the catalogue, so the wait shows instead of a tap that seems to do nothing.
  const [chipLoading, setChipLoading] = useState(null);
  const searchId = useId();
  const results = useRef(null);
  const searchInput = useRef(null);
  const switchDialog = useRef(null);
  // Bumped by each chip tap and on leaving home, so a late catalogue never picks for a stale tap.
  // Not on sign-in: auth settling after a quick tap is not a new account, and the pick waits for it anyway.
  const chipTap = useRef(0);
  const tripOwner = authSettled && user?.uid;
  const guest = authSettled && !user;
  // Found by the city's name on screen, then its name in the other language, then its country in either language.
  const otherLang = getLang() === 'ko' ? 'en' : 'ko';
  const matches = catalogue ? searchCities(query, catalogue.destinations, city => t(city.key), city => tFor(city.key, otherLang),
    city => t(`country${city.country}`), city => tFor(`country${city.country}`, otherLang)) : [];
  const noMatch = Boolean(catalogue && query.trim() && !matches.length);

  // The city catalogue stays out of the first load; it arrives when the search is first used.
  // Resolves to the catalogue, or false when the download failed.
  const loadCatalogue = () => {
    if (catalogue) return Promise.resolve(catalogue);
    return Promise.all([import('../domains/planner/services/travel-destinations.mjs'), import('../domains/planner/services/course-draft.mjs'), import('../utils/confirm-dialog.js')])
      .then(([{ destinations }, { cityDestination, setDraftDestination, droppedByDestination }, { showConfirm }]) => {
        const loaded = { destinations, cityDestination, setDraftDestination, droppedByDestination, showConfirm };
        setCatalogue(loaded);
        return loaded;
      })
      .catch(error => { console.error('City search unavailable:', error); setCatalogue(false); return false; });
  };
  const pickChip = id => {
    const tap = ++chipTap.current;
    if (!catalogue) setChipLoading(id);
    void loadCatalogue().then(loaded => {
      if (tap !== chipTap.current) return;
      setChipLoading(null);
      if (loaded) setPickedCity(loaded.destinations.find(city => city.id === id));
    });
  };
  const searchKey = event => {
    // Enter that only finishes a Korean syllable is not a choice (229: Safari reports it after composition ends).
    if (event.nativeEvent.isComposing || event.keyCode === 229 || !matches.length) return;
    if (event.key !== 'Enter' && event.key !== 'ArrowDown') return;
    // Also keeps this Enter from pressing the confirm dialog's focused 취소 when the pick opens it.
    event.preventDefault();
    if (event.key === 'Enter' && matches.length === 1) setPickedCity(matches[0]);
    else results.current?.querySelector('button')?.focus();
  };

  // Only signed-in users have saved trips; guests never load the card or its Firestore code.
  useEffect(() => {
    if (tripOwner) void import('../domains/itinerary/ui/upcoming-trip.js').catch(error => console.error('Upcoming trip card unavailable:', error));
  }, [tripOwner]);
  // Guests get a preview of the curated courses (static data, no network) so the empty lower half shows what the app makes.
  useEffect(() => {
    if (guest) void import('../domains/planner/ui/home-courses.js').catch(error => console.error('Course preview unavailable:', error));
  }, [guest]);

  // The saved draft is restored when auth settles; saving a pick earlier would overwrite it.
  useEffect(() => {
    if (!pickedCountry && !pickedCity) return;
    if (!active) { setPickedCountry(null); setPickedCity(null); return; }
    if (!authSettled) return;
    setPickedCountry(null); setPickedCity(null);
    if (!pickedCity) {
      setQuery('');
      plannerDraftStore.update({ country: pickedCountry, destinationStage: 'city', step: '/destination' });
      navigate('/destination');
      return;
    }
    const draft = plannerDraftStore.read();
    const destination = catalogue.cityDestination(pickedCity);
    // A searched city is saved the way the city step's chooseCity saves it, and opens the places step.
    const choose = () => {
      setQuery('');
      plannerDraftStore.save({ ...catalogue.setDraftDestination(plannerDraftStore.read(), destination), step: '/destination' });
      navigate('/destination');
    };
    // One city per draft: a pick for another city empties the old city's places, so it asks before it does.
    const dropped = catalogue.droppedByDestination(draft, destination);
    if (!dropped.length) { choose(); return; }
    const from = catalogue.destinations.find(city => city.id === draft.destination.id);
    switchDialog.current = new AbortController();
    const { signal } = switchDialog.current;
    void catalogue.showConfirm({
      title: t('homeCitySwitchTitle'),
      message: t('homeCitySwitchNotice').replace('{0}', from ? t(from.key) : draft.destination.name).replace('{1}', [...new Set(dropped.map(field => t(`homeCityDrop_${field}`)))].join(', ')),
      confirmText: t('homeCitySwitchConfirm'), cancelText: t('cancelBtn'), signal,
    }).then(approved => {
      if (approved) choose();
      // A searched city goes back to the search; a chip keeps the focus the dialog returned (no phone keyboard).
      else if (!signal.aborted && !document.activeElement?.closest?.('.ionic-home-chips')) searchInput.current?.focus();
    });
  }, [pickedCountry, pickedCity, catalogue, active, authSettled, navigate]);
  // Leaving home or changing account closes the question unanswered: nothing is saved later from another screen or for another draft.
  // Its own effect: the pick effect re-runs as soon as it clears the pick, which would close the dialog at once.
  useEffect(() => () => switchDialog.current?.abort(), [active, user?.uid]);
  useEffect(() => () => { chipTap.current += 1; setChipLoading(null); }, [active]);

  useEffect(() => {
    if (!active) return;
    const reviewId = new URLSearchParams(location.search).get('review');
    if (reviewId && /^[a-zA-Z0-9]+$/.test(reviewId)) {
      navigate(`/courses?review=${encodeURIComponent(reviewId)}`, { replace: true });
    }
  }, [active, location.search, navigate]);

  useEffect(() => {
    if (!active) return;
    const id = new URLSearchParams(location.search).get('course');
    if (!id) return;
    let cancelled = false;
    void (async () => {
      try {
        const [{ curatedRoute, PUBLIC_ROUTE_ID }, { addCourseToDraft, cityDestination }, { destinations }, { courseCity }] = await Promise.all([
          import('../domains/itinerary/services/public-route.mjs'),
          import('../domains/planner/services/course-draft.mjs'),
          import('../domains/planner/services/travel-destinations.mjs'),
          import('../domains/itinerary/services/course-community.mjs'),
        ]);
        if (cancelled || !PUBLIC_ROUTE_ID.test(id)) return;
        setImportStatus('publicRouteImporting');
        // The saved draft is restored when auth settles; importing earlier would overwrite it in a new tab.
        if (!authSettled) return;
        // The English route page hands over the typed start directly, in case another account's draft was dropped.
        // Taken before the lookup, so a missing course does not leave it for a later one; the next route-page click also resets it.
        let start = null;
        try { start = sessionStorage.getItem('compasser.routeStart'); sessionStorage.removeItem('compasser.routeStart'); } catch { /* storage blocked: keep the draft's start */ }
        const course = curatedRoute(id) || await (await import('../domains/itinerary/services/public-course-service.js')).getPublicCourse(id);
        if (cancelled) return;
        if (!course) { setImportStatus('publicRouteGone'); return; }
        // Traveler courses store no city; take the catalogue city their stops match.
        const city = !course.destination && destinations.find(item => item.id === courseCity(course));
        const draft = addCourseToDraft(plannerDraftStore.read(), city ? { ...course, destination: cityDestination(city) } : course, 'en');
        plannerDraftStore.save(start ? { ...draft, startLocation: start } : draft);
        navigate('/login?next=%2Fpreference%2F1', { replace: true });
      } catch { if (!cancelled) setImportStatus('publicRouteImportFailed'); }
    })();
    return () => { cancelled = true; };
  }, [active, authSettled, location.search, navigate]);

  return <IonPage><IonContent className="ion-padding shell-content">
    {importStatus && <p role="status">{t(importStatus)}</p>}
    {(pickedCountry || pickedCity) && <p role="status">{t('loadingModal')}</p>}
    <div className="ionic-home-settings">{settings}</div>
    <div className="ionic-home">
      {/* Top hero + search (B2) */}
      <section className="ionic-home-hero">
        <div className="ionic-home-intro">
          <span className="shell-kicker"><span className="ionic-brand-dot" aria-hidden="true" />ComPasser</span>
          <h1>{t('flowHomeTitle')}</h1>
          <p>{t('flowHomeDescription')}</p>
        </div>
        <div className="ionic-home-search">
          <label htmlFor={searchId} className="ionic-visually-hidden">{t('homeCitySearch')}</label>
          <input id={searchId} ref={searchInput} type="search" autoComplete="off" enterKeyHint="search" placeholder={t('homeCitySearchPlaceholder')} value={query} onFocus={loadCatalogue} onChange={event => { void loadCatalogue(); setQuery(event.target.value); }} onKeyDown={searchKey} />
          {matches.length > 0 && <ul role="list" className="ionic-home-results" ref={results} aria-label={t('homeCitySearch')}>{matches.map(city => <li key={city.id}><button type="button" onClick={() => setPickedCity(city)}>{t(city.key)} · {t(`country${city.country}`)}</button></li>)}</ul>}
          {/* Always mounted so screen readers announce the text when it appears. */}
          <p role="status" className="ionic-home-search-status">{chipLoading ? t('homeCityLoading') : catalogue === false ? t('homeCityLoadFailed') : noMatch ? t('homeCityNoMatch') : ''}</p>
          {(noMatch || catalogue === false) && <button type="button" className="ionic-home-browse-fallback" onClick={() => navigate('/recommend')}>{t('homeCityBrowseAll')}</button>}
        </div>
      </section>

      {/* Popular city tiles + globe toggle (B2) */}
      <section className="ionic-home-popular" aria-label={t('homePopularCities')}>
        <div className="ionic-home-popular-head">
          <h2>{t('homePopularCities')}</h2>
          <button type="button" className="ionic-home-browse-all" onClick={() => navigate('/recommend')}>{t('homeBrowseAll')} ›</button>
        </div>
        <div className="ionic-home-chips">
          {CITY_CHIPS.map(([id, key, flag, tagKey]) => (
            <button type="button" key={id} className="ionic-home-chip" aria-busy={chipLoading === id || undefined} onClick={() => pickChip(id)}>
              <span className="ionic-city-flag" aria-hidden="true">{flag}</span>
              <strong>{t(key)}</strong>
              <small>{t(tagKey)}</small>
            </button>
          ))}
        </div>
        <button type="button" className="ionic-home-globe" aria-expanded={globeOpen} onClick={() => setGlobeOpen(open => !open)}>{t('homeGlobeToggle')}<span aria-hidden="true">&nbsp;›</span></button>
        {globeOpen && <Suspense fallback={<section className="travel-globe"><div className="globe-stage" /><h2>{t('flowDiscoverTitle')}</h2><p>{t('flowDiscoverDescription')}</p></section>}><TravelGlobe active={active} onChooseCity={setPickedCountry} /></Suspense>}
      </section>

      {/* Upcoming trip + 2-column action cards (B1) */}
      {tripOwner && active && <upcoming-trip key={tripOwner} uid={tripOwner} />}
      {/* Adjacent to upcoming-trip so CSS keeps one filled primary action on home. */}
      <nav className="ionic-home-links">
        <button type="button" onClick={() => navigate('/recommend')}><strong><span aria-hidden="true">✨</span>{t('shellRecommend')}</strong><small>{t('homeRecommendDesc')}</small></button>
        <button type="button" onClick={() => navigate('/courses')}><strong><span aria-hidden="true">🗺️</span>{t('shellCourses')}</strong><small>{t('homeCoursesDesc')}</small></button>
      </nav>
      {guest && active && <home-courses city="seoul" heading-key="homeGuestCoursesTitle" />}
    </div>
  </IonContent></IonPage>;
}
