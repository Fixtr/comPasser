import { assessVisit, hoursPlaceId, lookupPlaceHours } from '../services/itinerary-hours.mjs';
import { formatMinutes } from '../services/itinerary-schedule-adjust.mjs';
import { t } from '../../../utils/i18n.js';

export function refreshHours(view) {
  const version = view._hoursVersion = (view._hoursVersion || 0) + 1;
  const source = view.currentItinerary, dayIndex = view.activeDayIndex;
  const day = view.normalizeData(source)?.days?.[dayIndex];
  const nodes = view.shadowRoot.querySelectorAll('.visit-hours');
  day?.scheduleItems?.forEach((item, index) => {
    const node = nodes[index];
    if (!node || ['departure', 'arrival'].includes(item.type)) return;
    const resolved = view.lastResolvedPlaces?.find(result => result.index === index);
    const id = hoursPlaceId({ ...item, resolvedPlace: resolved?.resolvedPlace || item.resolvedPlace });
    // The open chip says only what the hours confirm: the visit falls inside them. The unknown chip stands for no hours at all.
    // When the place closes within an hour of the visit's end, the warning-coloured closing chip takes the open chip's place.
    const openChip = node.parentElement?.querySelector('.stop-chip-open');
    const closingChip = node.parentElement?.querySelector('.stop-chip-closing');
    const unknownChip = node.parentElement?.querySelector('.stop-chip-hours-unknown');
    if (openChip) openChip.hidden = true;
    if (closingChip) closingChip.hidden = true;
    if (unknownChip) unknownChip.hidden = Boolean(id);
    node.textContent = t(id ? 'hoursLoading' : 'hoursUnknown');
    node.dataset.status = 'unknown';
    if (!id) return;
    lookupPlaceHours(id).then(data => {
      if (!node.isConnected || view._hoursVersion !== version || view.currentItinerary !== source
        || view.activeDayIndex !== dayIndex) return;
      const { status, closesAt, closesSoon } = assessVisit(item, day.date, data);
      const closes = closesAt === null ? '' : t('hoursClosesChip').replace('{0}', formatMinutes(closesAt));
      node.dataset.status = status;
      if (openChip) openChip.hidden = !['current', 'regular'].includes(status) || closesSoon;
      if (closingChip) { closingChip.textContent = closes; closingChip.hidden = !closesSoon; }
      if (unknownChip) unknownChip.hidden = status !== 'unknown';
      const sentence = t(item.flexible === true && ['closed', 'conflict'].includes(status) ? 'automaticVisitUnavailable'
        : {unknown:'hoursUnknown', closed:'hoursClosed', conflict:'hoursConflict', current:'hoursCurrent', regular:'hoursRegular'}[status]);
      // The details and screen readers always get the closing time, tight or not.
      node.textContent = closes ? `${closes} · ${sentence}` : sentence;
    });
  });
}
