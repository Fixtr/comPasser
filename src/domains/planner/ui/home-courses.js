import { courseCities as cities, curatedRoute } from '../../itinerary/services/public-route.mjs';
import { addCourseToDraft } from '../services/course-draft.mjs';
import { plannerDraftStore } from '../services/planner-draft.mjs';
import { t, getLang } from '../../../utils/i18n.js';
import { trackEvent } from '../../../utils/analytics.js';
import { getPublicRouteUrl } from '../../itinerary/services/share-links.js';

class HomeCourses extends HTMLElement {
  static get observedAttributes() { return ['city']; }
  attributeChangedCallback() { if (this.isConnected) this.render(); }
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this.render = this.render.bind(this);
  }

  connectedCallback() {
    this.render();
    window.addEventListener('i18n-changed', this.render);
    this.shadowRoot.addEventListener('click', event => {
      const button = event.target.closest('button[data-city]');
      if (!button) return;
      const city = cities.find(item => item.id === button.dataset.city);
      if (!city) return;
      const draft = plannerDraftStore.read();
      const route = curatedRoute(button.dataset.course);
      if (!route) return;
      plannerDraftStore.save(addCourseToDraft(draft, route, getLang()));
      trackEvent('curated_course_copy', { city: city.id });
      window.navigate('/login?next=%2Fpreference%2F1');
    });
  }

  disconnectedCallback() { window.removeEventListener('i18n-changed', this.render); }

  render() {
    const root = this.shadowRoot;
    root.replaceChildren();
    const style = document.createElement('style');
    style.textContent = `
      :host { display:block; width:100%; padding:24px 0; container-type:inline-size; color:var(--cp-ink); font-family:var(--cp-font); }
      h2 { margin:0 0 16px; font-size:1.25rem; }
      .cards { display:grid; grid-template-columns:repeat(3,minmax(0,280px)); gap:12px; }
      article { display:flex; flex-direction:column; border-radius:var(--cp-radius-card); background:var(--cp-surface); box-shadow:var(--cp-shadow-card); padding:14px; min-width:0; overflow-wrap:anywhere; }
      a { display:flex; align-items:center; width:fit-content; min-height:44px; margin-top:4px; font-size:13px; font-weight:600; color:var(--cp-brand-ink); text-underline-offset:3px; }
      h3 { flex:1; margin:0 0 10px; font-size:1rem; font-weight:800; letter-spacing:-0.01em; }
      button { min-height:44px; padding:10px 12px; border:1px solid var(--cp-brand); border-radius:var(--cp-radius-control); background:var(--cp-brand); color:var(--cp-surface); box-shadow:var(--cp-shadow-btn); cursor:pointer; font:inherit; font-size:13px; font-weight:700; transition:background 0.14s ease, border-color 0.14s ease; }
      button:hover { background:var(--cp-brand-hover); border-color:var(--cp-brand-hover); }
      @media (max-width:600px) { .cards { gap:8px; } article { padding:8px; } h3 { font-size:13px; } button { font-size:12px; } }
      /* Three 110px columns broke Korean names mid-syllable ('서촌 한/옥마을'); narrow hosts (phones, the 440px home) stack the cards. */
      @container (max-width:520px) { .cards { grid-template-columns:minmax(0,1fr); } }
      h3, button, a { word-break:keep-all; }
      button:focus-visible, a:focus-visible { outline:3px solid var(--cp-ink); outline-offset:3px; }
    `;
    const heading = document.createElement('h2');
    heading.textContent = t(this.getAttribute('heading-key') || (this.hasAttribute('city') ? 'courseCuratedLabel' : 'courseBrowseTitle'));
    const cards = document.createElement('div');
    cards.className = 'cards';
    for (const city of cities.filter(city => this.hasAttribute('city') ? city.id === this.getAttribute('city') : !city.country)) {
     for (const suffix of ['', '-2', '-3']) {
      const route = curatedRoute(`curated-${city.id}${suffix}`);
      const article = document.createElement('article');
      const title = document.createElement('h3');
      title.textContent = route.stops.map(place => getLang() === 'en' ? place.englishName || place.name : place.name).join(' → ');
      const action = document.createElement('button');
      action.type = 'button';
      action.dataset.city = city.id;
      action.dataset.course = route.id;
      action.textContent = t('courseCopyButton');
      // Every card repeats the same words; the name adds the course so a list of controls tells them apart.
      action.setAttribute('aria-label', `${t('courseCopyButton')}: ${title.textContent}`);
      article.append(title, action);
      cards.append(article);
     }
    }
    // One link per list: the directory's city section holds these curated routes; traveler routes link from their review panel.
    const directory = document.createElement('a');
    const section = this.getAttribute('city');
    // Resolved from a route URL so the native app gets the public site, not its own origin.
    directory.href = new URL(`/en/routes${section ? `#city-${section}` : ''}`, getPublicRouteUrl(`curated-${cities[0].id}`)).href;
    directory.textContent = t('courseEnglishLink');
    root.append(style, heading, cards, directory);
  }
}

customElements.define('home-courses', HomeCourses);
