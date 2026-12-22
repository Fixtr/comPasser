import React, { useEffect, useRef, useState } from 'react';
import { useStageTransition } from './screen-transition.js';
import { IonContent, IonPage } from '@ionic/react';
import { useLocation, useNavigate } from 'react-router-dom';
import { plannerDraftStore } from '../domains/planner/services/planner-draft.mjs';
import { destinations, destinationById } from '../domains/planner/services/travel-destinations.mjs';
import { bindPlaceSelection, normalizeSelectedPlace } from '../domains/planner/services/selected-place.mjs';
import { resolveDestinationPlace, destinationPlaceError } from '../domains/planner/services/destination-place.js';
import { getAutocompleteValue } from '../domains/planner/ui/travel-form-data.js';
import { placeSearchArea } from '../domains/planner/ui/place-more-search.js';
import { getMapsLoader } from '../domains/map/services/google-maps-loader.js';
import { cityDestination, setDraftDestination } from '../domains/planner/services/course-draft.mjs';
import { t, tFor, getLang } from '../utils/i18n.js';
import { CountryPicker, CountrySubtitle } from './country-picker.jsx';
import { travelRegion } from '../../functions/travel-region.mjs';
import { AIPlaceRecommendations } from './ai-place-recommendations.jsx';
import { useDiscoveryBookmarks } from './use-discovery-bookmarks.js';

export function DestinationScreen({ settings, browseCity, onBack, embedded = false, userId }) {
  const navigate = useNavigate();
  const location = useLocation();
  const returnTo = !embedded ? location.state?.returnTo : null;
  const editingPlan = returnTo === '/plan';
  const returningToDates = returnTo === '/preference/1';
  // A browsed city shows the draft as it would be for that city; it is stored only on an add or continuation.
  const read = () => browseCity ? setDraftDestination(plannerDraftStore.read(), cityDestination(browseCity)) : plannerDraftStore.read();
  const [draft, setDraft] = useState(read);
  const [country, setCountry] = useState(() => browseCity?.country || (draft.destinationStage === 'country' ? '' : draft.country || draft.destination?.country || ''));
  const [city, setCity] = useState(() => browseCity || (draft.destinationStage === 'city' || draft.destinationStage === 'country' ? null : destinationById(draft.destination?.id)));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [savedOwner, setSavedOwner] = useState(null);
  const [placeTab, setPlaceTab] = useState('all');
  const savedFilter = Boolean(userId && city?.country === 'KOR');
  const bookmarks = useDiscoveryBookmarks(savedFilter && location.pathname === (embedded ? '/recommend' : '/destination') ? userId : null);
  const showingSaved = savedFilter && savedOwner === userId;
  const cataloguePlaces = city?.places.filter(place => !place.pairOnly && (!showingSaved || bookmarks.ids?.includes(place.id)));
  const savedFilterButton = useRef(null);
  const search = useRef(null);
  const version = useRef(0);
  const stageRef = useStageTransition(city?.id || country || 'country', { focusOnMount: embedded });
  const save = changes => setDraft(plannerDraftStore.save({ ...read(), step: '/destination', ...changes }));
  const selected = draft.anchorSchedules;
  useEffect(() => {
    version.current++;
    setBusy(false);
    if (browseCity) {
      if (location.pathname === '/recommend') setDraft(read());
      return;
    }
    if (location.pathname !== '/destination') return;
    const saved = plannerDraftStore.read();
    setDraft(saved);
    setCountry(saved.destinationStage === 'country' ? '' : saved.country || saved.destination?.country || '');
    setCity(['city', 'country'].includes(saved.destinationStage) ? null : destinationById(saved.destination?.id));
  }, [location.key, location.pathname, browseCity]);
  useEffect(() => {
    const element = search.current;
    if (!city || !element) return undefined;
    let active = true;
    void Promise.resolve().then(() => getMapsLoader().importLibrary('places')).then(() => {
      if (!active) return;
      bindPlaceSelection(element, () => {
        setError(element.placeSelectionError ? t('flowPlaceFailed') : '');
      });
      element.includedRegionCodes = [travelRegion({ destination: { country } }).countryCode];
    }).catch(() => { if (active) setError(t('flowSearchUnavailable')); });
    return () => { active = false; version.current++; };
  }, [city, country]);
  const add = (place, suggestionId = '', name = '') => {
    const canonical = normalizeSelectedPlace(place);
    if (!canonical) { setError(t('flowPlaceFailed')); return; }
    const anchors = read().anchorSchedules;
    if (anchors.some(anchor => anchor.location?.placeId === canonical.placeId)) {
      if (suggestionId) save({ anchorSchedules: anchors.map(anchor => anchor.location?.placeId === canonical.placeId ? { ...anchor, suggestionId } : anchor) });
      return;
    }
    save({ anchorSchedules: [...anchors, { name: name || canonical.displayName, location: canonical, suggestionId, flexible: true, stayMinutes: 60, time: '', endTime: '' }] });
    setError('');
  };
  const placeName = place => typeof place === 'string' ? place : place.name ? (getLang() === 'en' ? place.englishName : place.name) : t(`${place.key}Name`);
  // Google is asked in English for a row with an English name, so that pick stores the row's name in the screen's language instead; the chip follows a later language switch.
  const chipName = anchor => {
    const place = city?.places.find(item => (typeof item === 'string' ? item : item.id) === anchor.suggestionId);
    return place ? placeName(place) : anchor.name;
  };
  const addSuggestion = async place => {
    const request = ++version.current;
    setBusy(true); setError('');
    try {
      const found = await resolveDestinationPlace(city, place);
      if (request === version.current) add(found, place.id, place.englishName ? placeName(place) : '');
    } catch (error) {
      if (request === version.current) setError(destinationPlaceError(error));
    } finally {
      if (request === version.current) setBusy(false);
    }
  };
  const chooseCountry = code => { setCountry(code); setCity(null); version.current++; setBusy(false); save({ country: code, destinationStage: 'city' }); };
  const chooseCity = next => {
    const destination = cityDestination(next);
    if (returningToDates) {
      save({ ...setDraftDestination(read(), destination), step: '/preference/1' });
      navigate('/preference/1');
      return;
    }
    save(editingPlan ? { country: next.country, destinationStage: 'places', destination } : setDraftDestination(read(), destination));
    version.current++; setBusy(false); setCity(next); setError(''); setSavedOwner(null);
  };
  const back = () => {
    version.current++; setBusy(false);
    if (onBack) { onBack(); return; }
    if (city) { setCity(null); save({ destinationStage: 'city' }); }
    else if (country) { setCountry(''); save({ destinationStage: 'country' }); }
    else navigate(returnTo || '/home');
  };
  const content = <>
    {!embedded && <div className="ionic-page-nav"><button onClick={back}><span aria-hidden="true">←</span> {t('shellBack')}</button>{settings}</div>}
    <section ref={stageRef} className="flow-page">
      <h1>{t(city ? 'flowPlaces' : country ? 'flowCity' : 'flowCountry')}</h1>
      {country && !city && <CountrySubtitle code={country} />}
      {!country && <CountryPicker kind="destination" onSelect={chooseCountry} />}
      {country && !city && <div className="flow-choices country-grid city-grid">{destinations.filter(city => city.country === country).map(city => <button key={city.id} onClick={() => chooseCity(city)}>{t(city.key)}</button>)}</div>}
      {city && <>
        <p className="dest-city-meta">{t(city.key)} · {t(`country${country}`)}</p>
        <div className="dest-place-tabs" role="tablist" aria-label={t('flowPlaces')}>
          <button type="button" role="tab" aria-selected={placeTab === 'all'} className={placeTab === 'all' ? 'active' : ''} onClick={() => setPlaceTab('all')}>{t('destTabAll')}</button>
          <button type="button" role="tab" aria-selected={placeTab === 'ai'} className={placeTab === 'ai' ? 'active' : ''} onClick={() => setPlaceTab('ai')}>{t('destTabAi')}</button>
          <button type="button" role="tab" aria-selected={placeTab === 'catalogue'} className={placeTab === 'catalogue' ? 'active' : ''} onClick={() => setPlaceTab('catalogue')}>{t('destTabCatalogue')}</button>
          <button type="button" role="tab" aria-selected={placeTab === 'search'} className={placeTab === 'search' ? 'active' : ''} onClick={() => setPlaceTab('search')}>{t('destTabSearch')}</button>
        </div>
        <div className="flow-place-search" hidden={placeTab !== 'all' && placeTab !== 'search'}>
        <label htmlFor="destination-search">{t('flowSearch')}</label>
        <gmp-place-autocomplete id="destination-search" ref={search} />
        <place-more-search {...placeSearchArea(city)} />
        <p>{t('flowSearchHelp')}</p>
        <button onClick={async () => {
          await search.current?.placeSelectionPending;
          if (search.current?.selectedPlace || getAutocompleteValue(search.current)) add(search.current?.selectedPlace);
          // Without the Maps library the element draws no input, so there is nothing to type into.
          else setError(t(customElements.get('gmp-place-autocomplete') ? 'flowPlaceEmpty' : 'flowSearchUnavailable'));
        }}>{t('flowAddPlace')}</button>
        {error && <p role="alert">{error}</p>}
        </div>
        <div hidden={placeTab !== 'all' && placeTab !== 'ai'}>
          <AIPlaceRecommendations key={city.id} city={city} draft={draft} onAdd={add} onRemove={placeId=>save({anchorSchedules:read().anchorSchedules.filter(anchor=>anchor.location?.placeId !== placeId)})} />
        </div>
        <details className="catalogue-places" open hidden={placeTab !== 'all' && placeTab !== 'catalogue'}><summary>{t('aiPlacesCatalogue').replace('{0}',t(city.key))}</summary>
        {savedFilter && <button ref={savedFilterButton} type="button" className="catalogue-saved-filter" aria-pressed={showingSaved} onClick={() => setSavedOwner(showingSaved ? null : userId)}>{t('discoverFilterSaved')}</button>}
        {showingSaved && !bookmarks.ids && <p role="status">
          {t(bookmarks.loadError ? 'discoverSavedUnavailable' : 'discoverSavedLoading')}
          {bookmarks.loadError && <button type="button" onClick={bookmarks.retry}>{t('tryAgainText')}</button>}
        </p>}
        {showingSaved && bookmarks.ids && !cataloguePlaces.length && <p role="status">{t('discoverSavedEmpty')}</p>}
        {bookmarks.saveError && <p role="alert">{t('discoverSaveFailed')}</p>}
        <div className="flow-place-list">{cataloguePlaces.map(place => {
          const name = placeName(place);
          const canonicalName = typeof place === 'string' ? place : place.englishName || tFor(`${place.key}Name`, 'ko');
          const chosen = selected.find(anchor => anchor.suggestionId === (typeof place === 'string' ? place : place.id) || anchor.location?.displayName === canonicalName);
          return <div className="flow-place-row" key={typeof place === 'string' ? place : place.id}>
            <details><summary>{name}<small>{t(city.key)}</small></summary><p>{typeof place === 'string' ? name : place.name ? place.location : t(`${place.key}Description`)}</p>{typeof place !== 'string' && place.guide && <a href={place.guide} target="_blank" rel="noopener noreferrer">{t(place.guideKorean ? 'discoverGuideKorean' : 'discoverGuide')}</a>}
              {bookmarks.ids && <button type="button" className="catalogue-bookmark" aria-pressed={bookmarks.ids.includes(place.id)} aria-disabled={Boolean(bookmarks.savingId)} onClick={async event => {
                const button = event.currentTarget;
                const saved = await bookmarks.toggle(place.id);
                if (saved === false && showingSaved && document.activeElement === button) savedFilterButton.current?.focus();
              }}>
                {t(bookmarks.savingId === place.id ? 'discoverSaving' : bookmarks.ids.includes(place.id) ? 'discoverUnsave' : 'discoverSave')}
              </button>}
            </details>
            <button type="button" data-place-pick disabled={busy} aria-pressed={!!chosen} aria-label={t(chosen ? 'flowRemovePlace' : 'flowAddPlace') + ': ' + name} onClick={() => chosen ? save({ anchorSchedules: selected.filter(anchor => anchor !== chosen) }) : addSuggestion(place)}>{chosen ? '✓' : '+'}</button>
          </div>;
        })}</div></details>
        <div className="flow-place-actions">
          <div className="flow-place-chips">{selected.map((anchor, index) => <button className="flow-place-chip" key={index} onClick={() => save({ anchorSchedules: selected.filter((_, i) => i !== index) })}>{chipName(anchor)} ×</button>)}</div>
          <button className="flow-primary" disabled={busy} onClick={() => { const next = editingPlan ? '/plan' : '/preference/1'; save({ step: next }); navigate(next); }}>{selected.length ? t('flowNextPlaces').replace('{0}', selected.length) : t('flowSkipPlaces')}</button>
        </div>
      </>}
    </section>
  </>;
  return embedded ? content : <IonPage><IonContent className="ion-padding shell-content">{content}</IonContent></IonPage>;
}
