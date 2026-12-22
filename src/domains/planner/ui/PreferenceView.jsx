import React, { useEffect, useRef, useState } from 'react';
import { TRIP_PACES } from '../../../../functions/planner-request-validation.mjs';
import { dateRange, travelRegion, localTravelDate } from '../../../../functions/travel-region.mjs';
import { moveTripDates } from '../services/trip-stays.mjs';
import { destinationById } from '../services/travel-destinations.mjs';
import { plannerDraftStore } from '../services/planner-draft.mjs';
import { t } from '../../../utils/i18n.js';
import { icons } from '../../../ui/icons.js';
import { useStageTransition } from '../../../prototype/screen-transition.js';
import { PLANNER_STEPS } from './step-progress.js';
import './preference-view.css';

const THEMES = [
  ['food', 'themeFood', 'themeFoodDesc', icons.dining],
  ['activity', 'themeActivity', 'themeActivityDesc', icons.activity],
  ['healing', 'themeHealing', 'themeHealingDesc', icons.healing],
  ['photo', 'themePhoto', 'themePhotoDesc', icons.camera],
];

const BUDGETS = [
  ['flex', 'budgetFlex', 'budgetFlexDesc', 3],
  ['standard', 'budgetStandard', 'budgetStandardDesc', 2],
  ['budget', 'budgetSaver', 'budgetSaverDesc', 1],
];

const COMPANIONS = [
  ['solo', 'companion_solo', 'companion_soloDesc'],
  ['couple', 'companion_couple', 'companion_coupleDesc'],
  ['friends', 'companion_friends', 'companion_friendsDesc'],
  ['family_kids', 'companion_family_kids', 'companion_family_kidsDesc'],
  ['parents', 'companion_parents', 'companion_parentsDesc'],
];

const DURATIONS = [1, 2, 3, 4];

function computeAnchorDates(draft) {
  const todayStr = localTravelDate(new Date(), travelRegion(draft).timeZone);
  const tomorrowStr = dateRange(todayStr, 2)[1];
  const localToday = new Date(`${todayStr}T12:00:00Z`);
  const weekday = localToday.getUTCDay();
  const weekendStr = new Date(localToday.getTime() + (weekday === 6 ? 7 : 6 - weekday) * 86400000).toISOString().slice(0, 10);
  return { todayStr, tomorrowStr, weekendStr };
}

function deriveDateState(dates, { todayStr, tomorrowStr, weekendStr }) {
  if (!Array.isArray(dates) || dates.length === 0) {
    return { dateType: null, startDate: null, duration: null };
  }
  const first = dates[0];
  const duration = dates.length >= 1 && dates.length <= 4 ? dates.length : null;
  if (first === todayStr) return { dateType: 'today', startDate: first, duration };
  if (first === tomorrowStr) return { dateType: 'tomorrow', startDate: first, duration };
  if (first === weekendStr && duration === 2) return { dateType: 'weekend', startDate: first, duration };
  return { dateType: 'custom', startDate: first, duration };
}

export function PreferenceView({ step, returnToPlan = false, active = true }) {
  const [, setLangTick] = useState(0);
  const initialDraft = plannerDraftStore.read();
  const initialAnchors = computeAnchorDates(initialDraft);
  const initialDateState = deriveDateState(initialDraft.date, initialAnchors);

  const [dateType, setDateType] = useState(initialDateState.dateType);
  const [startDate, setStartDate] = useState(initialDateState.startDate);
  const [duration, setDuration] = useState(initialDateState.duration);
  const [selectedDates, setSelectedDates] = useState(initialDraft.date || []);
  const [theme, setTheme] = useState(initialDraft.theme || null);
  const [budget, setBudget] = useState(initialDraft.budget || null);
  const [companion, setCompanion] = useState(initialDraft.companion || null);
  const [pace, setPace] = useState(initialDraft.pace || 'balanced');
  const [cityId, setCityId] = useState(initialDraft.destination?.id || null);

  const customDateRef = useRef(null);
  const stageRef = useStageTransition(`pref-${step}`);

  useEffect(() => {
    const onLang = () => setLangTick(v => v + 1);
    window.addEventListener('i18n-changed', onLang);
    return () => window.removeEventListener('i18n-changed', onLang);
  }, []);

  // Re-sync from shared draft whenever the screen activates or step changes.
  useEffect(() => {
    if (!active) return;
    const draft = plannerDraftStore.read();
    const anchors = computeAnchorDates(draft);
    const nextDateState = deriveDateState(draft.date, anchors);
    setDateType(nextDateState.dateType);
    setStartDate(nextDateState.startDate);
    setDuration(nextDateState.duration);
    setSelectedDates(draft.date || []);
    setTheme(draft.theme || null);
    setBudget(draft.budget || null);
    setCompanion(draft.companion || null);
    setPace(draft.pace || 'balanced');
    setCityId(draft.destination?.id || null);
  }, [active, step, returnToPlan]);

  const draftNow = plannerDraftStore.read();
  const { todayStr, tomorrowStr, weekendStr } = computeAnchorDates(draftNow);
  const city = destinationById(cityId);

  const persistDates = (nextStart, nextDuration) => {
    const nextDates = nextStart && nextDuration ? dateRange(nextStart, nextDuration) : [];
    setSelectedDates(nextDates);
    plannerDraftStore.save(moveTripDates(plannerDraftStore.read(), nextDates));
    return nextDates;
  };

  const handleDateChip = (type) => {
    if (dateType === type) {
      setDateType(null);
      setStartDate(null);
      persistDates(null, duration);
      return;
    }
    const nextStart = type === 'today' ? todayStr : type === 'tomorrow' ? tomorrowStr : weekendStr;
    const nextDuration = type === 'weekend' ? 2 : duration;
    setDateType(type);
    setStartDate(nextStart);
    if (type === 'weekend') setDuration(2);
    persistDates(nextStart, nextDuration);
  };

  const handleCustomDate = (value) => {
    if (!value) return;
    setDateType('custom');
    setStartDate(value);
    persistDates(value, duration);
  };

  const handleDurationChip = (value) => {
    const nextDuration = duration === value ? null : value;
    setDuration(nextDuration);
    persistDates(startDate, nextDuration);
  };

  const handleTheme = (value) => {
    const next = theme === value ? null : value;
    setTheme(next);
    plannerDraftStore.updatePreferences({ theme: next });
  };

  const handleBudget = (value) => {
    const next = budget === value ? null : value;
    setBudget(next);
    plannerDraftStore.updatePreferences({ budget: next });
  };

  const handleCompanion = (value) => {
    const next = companion === value ? null : value;
    setCompanion(next);
    plannerDraftStore.updatePreferences({ companion: next });
  };

  const handlePace = (value) => {
    setPace(value);
    plannerDraftStore.updatePreferences({ pace: value });
  };

  const handleNextStep1 = () => {
    const finalDates = startDate && duration ? dateRange(startDate, duration) : selectedDates;
    if (!finalDates || finalDates.length === 0) return;
    plannerDraftStore.save(moveTripDates(plannerDraftStore.read(), finalDates));
    const next = returnToPlan ? '/plan' : '/preference/2';
    if (window.navigate) {
      plannerDraftStore.update({ step: next });
      window.navigate(next, returnToPlan ? { state: { returnTo: '/plan' } } : undefined);
    }
  };

  const handleSubmitStep2 = () => {
    if (!selectedDates?.length) return;
    plannerDraftStore.updatePreferences({ date: selectedDates, theme, budget, companion, pace });
    plannerDraftStore.update({ step: '/plan' });
    window.navigate?.('/plan');
  };

  const handleSkipStep2 = () => {
    setTheme(null);
    setBudget(null);
    setCompanion(null);
    setPace('balanced');
    plannerDraftStore.updatePreferences({
      date: selectedDates,
      theme: null,
      budget: null,
      companion: null,
      pace: null,
    });
    plannerDraftStore.update({ step: '/plan' });
    window.navigate?.('/plan');
  };

  const stepIndex = step === 1 ? 4 : 5;
  const stepNameKey = step === 1 ? 'flowTravelDate' : 'flowStyle';
  const progressPct = `${((stepIndex * 100) / PLANNER_STEPS).toFixed(2)}%`;

  const step1HelperText = selectedDates.length > 0
    ? t(returnToPlan ? 'prefApplyDatesHelper' : 'prefStep1Done')
    : t('prefStep1Helper');

  const themeLabels = { food: t('themeFood'), activity: t('themeActivity'), healing: t('themeHealing'), photo: t('themePhoto') };
  const budgetLabels = { flex: t('budgetFlex'), standard: t('budgetStandard'), budget: t('budgetSaver') };
  const step2HelperText = theme && budget
    ? t('prefStyleSummary').replace('{0}', themeLabels[theme]).replace('{1}', budgetLabels[budget])
    : [theme ? t(`theme_${theme}`) : '', budget ? t(`budget_${budget}`) : ''].filter(Boolean).join(' · ') || t('prefStep2Helper');

  const dateSummaryText = selectedDates.length > 0
    ? (selectedDates.length === 1
      ? `${selectedDates[0]} · ${t('duration_1')}`
      : `${selectedDates[0]} ~ ${selectedDates[selectedDates.length - 1]} · ${t(`duration_${selectedDates.length}`)}`)
    : '';

  return (
    <preference-view class="pref-react-root">
      <div ref={stageRef} className="pref-shell">
        <div className="preference-header">
          <div className="progress-track">
            <div id="progress-bar" className="progress-fill" style={{ width: progressPct }} />
          </div>
          <div className="step-label" id="step-label">
            {`${stepIndex}/${PLANNER_STEPS} · ${t(stepNameKey)}`}
          </div>
          <h1>{t(step === 1 ? 'flowTravelDate' : 'flowStyle')}</h1>
          <p>
            <span>{t('prefStyleSubtitle1')}</span>
            <br />
            <span>{t('prefStyleSubtitle2')}</span>
          </p>
        </div>

        <div id="step1-container" className="step-container" hidden={step !== 1}>
          <div className="destination-summary" hidden={!city}>
            <p>
              <span>{t('flowDestination')}</span> · <strong id="preference-destination">{city ? t(city.key) : ''}</strong>
            </p>
            <button type="button" id="change-destination" className="prev-btn" onClick={() => { plannerDraftStore.update({ destinationStage: 'country' }); window.navigate?.('/destination', { state: { returnTo: '/preference/1' } }); }}>
              {t('flowChangeDestination')}
            </button>
          </div>

          <section className="pref-card-section">
            <div className="section-title">
              <span>{t('pref_date_title')}</span>
            </div>
            <div className="date-chip-container" id="date-chip-container">
              {[['weekend', 'date_weekend'], ['today', 'date_today'], ['tomorrow', 'date_tomorrow']].map(([type, key]) => (
                <button
                  key={type}
                  type="button"
                  className={`date-chip${dateType === type ? ' selected' : ''}`}
                  data-date-type={type}
                  aria-pressed={dateType === type}
                  onClick={() => handleDateChip(type)}
                >
                  <span>{t(key)}</span>
                </button>
              ))}
              <div
                className={`date-chip custom-date-wrapper${dateType === 'custom' ? ' selected' : ''}`}
                data-date-type="custom"
                aria-pressed={dateType === 'custom'}
              >
                <span className="custom-date-text" id="custom-date-text">
                  {dateType === 'custom' && startDate ? startDate : t('date_custom')}
                </span>
                <input
                  ref={customDateRef}
                  type="date"
                  id="custom-date-input"
                  className="hidden-date-input"
                  min={todayStr}
                  value={dateType === 'custom' && startDate ? startDate : ''}
                  onClick={() => { try { customDateRef.current?.showPicker?.(); } catch { /* Safari/Firefox fallback */ } }}
                  onChange={e => handleCustomDate(e.target.value)}
                />
              </div>
            </div>

            <div className="pref-duration-block" hidden={!startDate && !selectedDates.length}>
              <div className="section-title">
                <span>{t('pref_duration_title')}</span>
              </div>
              <div className="date-chip-container" id="duration-chip-container">
                {DURATIONS.map(count => (
                  <button
                    key={count}
                    type="button"
                    className={`date-chip${duration === count ? ' selected' : ''}`}
                    data-duration={count}
                    aria-pressed={duration === count}
                    onClick={() => handleDurationChip(count)}
                  >
                    <span>{t(`duration_${count}`)}</span>
                  </button>
                ))}
              </div>
            </div>

            {dateSummaryText && (
              <div className="pref-date-summary" role="status">
                {dateSummaryText}
              </div>
            )}
          </section>

          <div className="submit-section">
            <button
              type="button"
              className="next-btn"
              id="next-step-btn"
              disabled={!selectedDates.length}
              onClick={handleNextStep1}
            >
              {t(returnToPlan ? 'prefApplyDates' : 'prefNextBtn')}
            </button>
            <p className="helper-text" id="step1-helper-text">{step1HelperText}</p>
          </div>
        </div>

        <div id="step2-container" className="step-container" hidden={step !== 2}>
          <section className="pref-card-section">
            <div className="section-title">{t('prefThemeSection')}</div>
            <div className="card-grid" id="theme-grid">
              {THEMES.map(([val, titleKey, descKey, iconMarkup]) => (
                <button
                  key={val}
                  type="button"
                  className={`preference-card${theme === val ? ' selected' : ''}`}
                  data-value={val}
                  aria-pressed={theme === val}
                  onClick={() => handleTheme(val)}
                >
                  <span className="card-icon" dangerouslySetInnerHTML={{ __html: iconMarkup }} />
                  <div className="card-title">{t(titleKey)}</div>
                  <div className="card-desc">{t(descKey)}</div>
                </button>
              ))}
            </div>
          </section>

          <section className="pref-card-section">
            <div className="section-title">{t('prefBudgetSection')}</div>
            <div className="card-grid budget" id="budget-grid">
              {BUDGETS.map(([val, titleKey, descKey, level]) => (
                <button
                  key={val}
                  type="button"
                  className={`preference-card${budget === val ? ' selected' : ''}`}
                  data-value={val}
                  aria-pressed={budget === val}
                  onClick={() => handleBudget(val)}
                >
                  <span className="card-icon">
                    <span className="budget-meter" data-level={level} aria-hidden="true">
                      <i /><i /><i />
                    </span>
                  </span>
                  <div className="card-title">{t(titleKey)}</div>
                  <div className="card-desc">{t(descKey)}</div>
                </button>
              ))}
            </div>
          </section>

          <section className="pref-card-section">
            <div className="section-title" id="companion-title">{t('prefCompanionSection')}</div>
            <div className="card-grid" id="companion-grid" role="group" aria-labelledby="companion-title">
              {COMPANIONS.map(([val, titleKey, descKey]) => (
                <button
                  key={val}
                  type="button"
                  className={`preference-card${companion === val ? ' selected' : ''}`}
                  data-value={val}
                  aria-pressed={companion === val}
                  onClick={() => handleCompanion(val)}
                >
                  <div className="card-title">{t(titleKey)}</div>
                  <div className="card-desc">{t(descKey)}</div>
                </button>
              ))}
            </div>

            <label htmlFor="pace-select" className="section-title pace-label">{t('prefPaceSection')}</label>
            <select id="pace-select" value={pace} onChange={e => handlePace(e.target.value)}>
              {TRIP_PACES.map(item => (
                <option key={item} value={item}>{t(`pace_${item}`)}</option>
              ))}
            </select>
          </section>

          <div className="submit-section">
            <div className="submit-row">
              <button type="button" className="prev-btn" id="prev-step-btn" onClick={() => window.navigate?.('/preference/1')}>
                {t('prefPrevBtn')}
              </button>
              <button type="button" className="next-btn" id="submit-btn" onClick={handleSubmitStep2}>
                {t('prefSubmitBtn')}
              </button>
            </div>
            <p className="helper-text" id="step2-helper-text">{step2HelperText}</p>
            <button type="button" className="skip-link" id="skip-btn" onClick={handleSkipStep2}>
              {t('prefSkipBtn')}
            </button>
          </div>
        </div>
      </div>
    </preference-view>
  );
}
