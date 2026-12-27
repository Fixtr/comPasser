import { routeDepartureClock } from '../../itinerary/services/itinerary-schedule-adjust.mjs';
import { travelRegion } from '../../../../functions/travel-region.mjs';
import { getMapsLoader } from "../services/google-maps-loader.js";
import { GeocodingService } from "../services/geocoding-service.js";
import { RoutingService } from "../services/routing-service.js";
import { buildTransitDepartureTime } from "../services/transit-time.mjs";
import { getLang, t } from "../../../utils/i18n.js";
import { showErrorToast } from "../../../utils/toast.js";
import { trackEvent } from "../../../utils/analytics.js";
import {
  MIN_PADDING, SHEET_FRAME_MAX_RATIO, centerOffsetFor, toPoint, isSinglePlace
} from "../services/map-framing.mjs";
import { buildLegList } from "../services/map-legs.mjs";

/**
 * 두 장소가 가까우면 `fitBounds` 는 배율을 끝까지 올린다 — 골목 하나만 남고
 * "이 하루가 어디쯤인가"는 사라진다. 여기서 멈춘다.
 */
const MAX_FIT_ZOOM = 16;

/** 사실상 한 곳뿐인 하루의 배율(예전부터 쓰던 값). */
const SINGLE_PLACE_ZOOM = 14;

/** 앱이 여백을 알려 주지 않을 때(미리보기 등) 쓰는 값. */
const DEFAULT_PADDING = { top: MIN_PADDING, right: MIN_PADDING, bottom: MIN_PADDING, left: MIN_PADDING };

/**
 * 핀 색을 CSS 토큰에서 읽는다.
 *
 * PinElement 는 CSS 변수를 못 받고 실제 색 문자열만 받는다. 그래서 값을
 * 코드에 박아 두면 타임라인(토큰)과 지도(하드코딩)가 조용히 갈라진다.
 * "화면에 남는 색 셋은 전부 지도 핀과 같은 뜻" 이라는 규칙이 깨지는 지점이
 * 정확히 여기라서, 한 곳(tokens.css)만 보게 만든다.
 */
/**
 * 토큰 값을 실제 색 문자열로 읽는다. PinElement 와 Polyline 은 CSS 변수를
 * 받지 못해 값이 필요하다.
 *
 * 지도에 그리는 색은 지도 전용 토큰 `--cp-route`·`--cp-pin-*` 만 읽는다.
 */
function tokenColor(name, fallback) {
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return value || fallback;
}

/**
 * 같은 자리에 들르는 번호('10·11')를 담는 알약 모양 마커. PinElement 는
 * scale 을 키우면 글자도 같이 커져서, 세 글자부터는 어떤 크기로도 핀 밖으로
 * 넘친다(Maps JS 실측, 2026-11-03). 알약은 글자 길이만큼 넓어진다.
 */
function numberPill(text, fill, ink) {
  const pill = document.createElement('div');
  pill.textContent = text;
  Object.assign(pill.style, {
    padding: '4px 9px', borderRadius: '14px', background: fill, color: ink,
    font: '600 14px Roboto, Arial, sans-serif', lineHeight: '18px', whiteSpace: 'nowrap',
  });
  return pill;
}

/** 구간 보기에서 양 끝이 아닌 핀을 대신하는 작은 점. 색의 뜻은 핀과 같다. */
function pinDot(fill) {
  const dot = document.createElement('div');
  Object.assign(dot.style, { width: '10px', height: '10px', borderRadius: '50%', background: fill, transform: 'translateY(50%)' });
  return dot;
}

/** 여행 당일 현재 위치를 나타내는 파란 점 마커. */
function userLocationDot() {
  const dot = document.createElement('div');
  Object.assign(dot.style, {
    width: '16px',
    height: '16px',
    borderRadius: '50%',
    background: tokenColor('--cp-brand', '#0B6EFD'),
    border: `3px solid ${tokenColor('--cp-surface', '#FFFFFF')}`,
    boxShadow: 'var(--cp-shadow-float)',
  });
  return dot;
}

/** 추정 구간의 점선. 진하기와 크기만 바꾼다(색은 구간을 구분하는 데 쓰지 않는다). */
const dashIcons = (SymbolPath, fillOpacity, scale) => [{
  icon: { path: SymbolPath.CIRCLE, fillOpacity, scale },
  offset: "0",
  repeat: "20px"
}];

function latLngToString(latLng) {
  const lat = typeof latLng.lat === 'function' ? latLng.lat() : latLng.lat;
  const lng = typeof latLng.lng === 'function' ? latLng.lng() : latLng.lng;
  return `${lat},${lng}`;
}

/**
 * 두 좌표가 사실상 같은 지점인지 판정한다(소수점 5자리 ≈ 1m).
 * 마커 병합과 같은 기준을 쓰므로 "핀은 하나인데 경로는 요청" 같은 불일치가 없다.
 */
function isSameCoordinate(a, b) {
  if (!a || !b) return false;
  const [aLat, aLng] = latLngToString(a).split(',').map(Number);
  const [bLat, bLng] = latLngToString(b).split(',').map(Number);
  return aLat.toFixed(5) === bLat.toFixed(5) && aLng.toFixed(5) === bLng.toFixed(5);
}

export class MapView extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this.map = null;
    this.markers = [];
    this.directionsRenderers = [];
    this.fallbackPolylines = [];
    // 구간 보기: 핀과 선을 구간 번호로 다시 찾을 수 있게 따로 적어 둔다.
    this.pins = [];
    this.legs = [];
    this.legRoutes = [];
    this.legItems = [];
    this.activeLeg = null;
    // 휴대폰 카드가 고른 일정 자리(0부터). 다시 그려도 남아서, 선과 핀이 생기면 다시 맞춘다.
    this._wantedStop = null;
    this.stopItems = [];
    this.userLocationMarker = null;
    this._locating = false;
    this._renderVersion = 0;

    this.loader = getMapsLoader();

    // Initialize domain services
    // 언어를 함수로 넘긴다. 사용자가 언어를 바꾸면 다음 지오코딩부터
    // 바로 반영되어야 하기 때문이다(생성 시점 값 고정 금지).
    this.geocodingService = new GeocodingService(this.loader, { getLanguage: getLang });
    this.routingService = new RoutingService(this.loader);
  }

  connectedCallback() {
    this.render();

    // 여기서 지도를 켜지 않는다. Maps JS 는 라이브러리 여섯 벌
    // (marker·geocoding·routes·maps·core·places)이라 가볍지 않다.
    //
    // 대신 그릴 경로가 생기면(renderRoute) 켠다. 지도 칸은 경로 전까지 숨어 있어
    // 미리 받아 봐야 보일 것이 없고, 느린 연결에서는 공유 일정을 읽는 Firestore 와
    // 대역폭을 다퉈 "없는 일정" 안내까지 늦춘다(Slow 3G 에서 34초).

    // Listen for manual route render requests (e.g. when loading by ID)
    window.removeEventListener('render-map-route', this._renderRouteHandler);
    this._renderRouteHandler = (e) => {
      if (e.detail?.plan) this.renderRoute(e.detail.plan, e.detail.context);
    };
    window.addEventListener('render-map-route', this._renderRouteHandler);
    this._cancelRouteHandler = () => this.clearMap();
    window.addEventListener('cancel-map-route', this._cancelRouteHandler);
    window.removeEventListener('show-map-leg', this._showLegHandler);
    this._showLegHandler = (e) => this.showLeg(e.detail?.fromIndex);
    window.addEventListener('show-map-leg', this._showLegHandler);
    window.removeEventListener('show-map-stop', this._showStopHandler);
    this._showStopHandler = (e) => this.showStop(e.detail?.index);
    window.addEventListener('show-map-stop', this._showStopHandler);
    // 일정 화면은 언어가 바뀌어도 지도를 다시 요청하지 않는다. 넘기기 줄의 글자는 여기서 다시 읽는다.
    window.removeEventListener('i18n-changed', this._languageHandler);
    this._languageHandler = () => {
      this.updateStepper();
      this.updateMapToolsLabels();
    };
    window.addEventListener('i18n-changed', this._languageHandler);
  }

  disconnectedCallback() {
    window.removeEventListener('render-map-route', this._renderRouteHandler);
    window.removeEventListener('cancel-map-route', this._cancelRouteHandler);
    window.removeEventListener('show-map-leg', this._showLegHandler);
    window.removeEventListener('show-map-stop', this._showStopHandler);
    window.removeEventListener('i18n-changed', this._languageHandler);
    this.clearMap();
  }

  /**
   * 지도를 한 번만 켠다.
   *
   * 경로를 그려 달라는 요청(renderRoute)이 빠르게 겹쳐 올 수 있어, Promise 를
   * 붙잡아 두지 않으면 지도를 두 번 만들게 된다.
   *
   * 실패한 시도는 붙잡아 두지 않는다 — 네트워크가 잠깐 끊겼다 돌아온
   * 사용자가 새로고침 없이 다시 시도할 수 있어야 한다.
   * @returns {Promise<boolean>} 지도가 준비됐는지
   */
  ensureMap() {
    if (this.map) return Promise.resolve(true);
    if (!this._mapReady) {
      this._mapReady = this.initMap().then(() => Boolean(this.map));
      this._mapReady.then((ok) => { if (!ok) this._mapReady = null; });
    }
    return this._mapReady;
  }

  render() {
    this.shadowRoot.innerHTML = `
      <style>
        /* 이 컴포넌트는 결과 화면의 배경이다. 높이를 여기서 정하지 않고
           무대(#page-view)가 준 자리를 그대로 채운다 — 예전의 500px 고정과
           margin-top: 2rem 은 지도가 일정 위에 얹힌 카드였을 때의 값이다. */
        :host {
          display: block;
          width: 100%;
          height: 100%;
          background: transparent;
          color: var(--cp-muted);
          font-family: var(--cp-font);
          position: relative;
        }

        #map-container {
          width: 100%;
          height: 100%;
          border-radius: var(--cp-radius);
          transition: opacity 0.5s ease;
          display: none; /* 일정이 만들어지기 전까지는 숨긴다 */
          background: var(--cp-sunken);
        }

        /* 지도 위를 덮는 막. 색은 토큰에서 온다. 지도를 가리는 막이라 불투명하다 — backdrop-filter 는
           결과 화면의 두 자리(지도 위 뒤로·다시 만들기 버튼, 일정 저장 줄)에만 쓴다(tokens.css --cp-glass). */
        .loading-overlay {
          position: absolute;
          inset: 0;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          background: var(--cp-paper);
          color: var(--cp-ink-2);
          z-index: 20;
          transition: opacity 0.3s;
        }

        .loading-overlay.hidden {
          opacity: 0;
          pointer-events: none;
        }

        /* 구간 넘기기. 아래쪽은 일정 시트가 덮으므로 지도 위쪽, 셸의 버튼 줄 밑에 둔다
           (버튼 줄 높이는 셸이 --map-overlay-top 으로 알려 준다). */
        #leg-stepper {
          position: absolute;
          top: var(--map-overlay-top, 12px);
          left: 12px;
          right: 12px;
          z-index: 10;
          max-width: 26rem;
          margin: 0 auto;
          background: var(--cp-surface);
          border: 1px solid var(--cp-card-border);
          border-radius: var(--cp-radius-control);
          box-shadow: var(--cp-shadow-float);
          color: var(--cp-ink);
        }
        #leg-stepper[hidden], #leg-stepper [hidden], #leg-description:empty { display: none; }
        /* 휴대폰은 일정 카드를 넘겨 구간을 고른다. 조작이 둘이면 헷갈리므로 지도 쪽 줄은 데스크톱에만 둔다. */
        @media (max-width: 899px) { #leg-stepper { display: none; } }
        .leg-row { display: flex; align-items: center; gap: 4px; }
        #leg-label { flex: 1; text-align: center; font-size: 1rem; white-space: nowrap; }
        #leg-stepper button {
          min-width: 44px;
          min-height: 44px;
          padding: 0 10px;
          border: 0;
          background: transparent;
          color: inherit;
          font: inherit;
          font-weight: 700;
          cursor: pointer;
        }
        #leg-overview { color: var(--cp-brand-ink); }
        #leg-prev, #leg-next { font-size: 1.4rem; }
        #leg-description {
          margin: 0;
          padding: 0 10px 8px;
          color: var(--cp-ink-2);
          font-size: 0.85rem;
          text-align: center;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }

        /* 여행 당일 지도 도구: 전체 동선 맞추기 + 내 위치 */
        .map-tools {
          position: absolute;
          right: 12px;
          bottom: var(--map-tools-bottom, 100px);
          z-index: 10;
          display: flex;
          flex-direction: column;
          gap: 8px;
        }
        .map-tools[hidden] { display: none; }
        .map-tool-btn {
          width: 44px;
          height: 44px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          border-radius: var(--cp-pill);
          border: 1px solid var(--cp-card-border);
          background: var(--cp-surface);
          color: var(--cp-ink);
          box-shadow: var(--cp-shadow-float);
          cursor: pointer;
          padding: 0;
        }
        .map-tool-btn:hover { background: var(--cp-paper); color: var(--cp-brand-ink); }
        .map-tool-btn:focus-visible { outline: 3px solid var(--cp-ink); outline-offset: 2px; }
        .map-tool-btn[aria-busy="true"] { opacity: 0.65; cursor: progress; }

      </style>

      <div id="map-container"></div>

      <div id="leg-stepper" role="group" hidden>
        <div class="leg-row">
          <button type="button" id="leg-prev">‹</button>
          <strong id="leg-label"></strong>
          <button type="button" id="leg-next">›</button>
          <button type="button" id="leg-overview"></button>
        </div>
        <p id="leg-description" aria-live="polite"></p>
      </div>

      <div class="map-tools" id="map-tools" hidden>
        <button type="button" class="map-tool-btn" id="map-recenter-btn">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
          </svg>
        </button>
        <button type="button" class="map-tool-btn" id="map-my-location-btn">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <circle cx="12" cy="12" r="3" />
            <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
          </svg>
        </button>
      </div>

      <div class="loading-overlay hidden" id="loading-overlay" aria-hidden="true">
        <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path>
          <circle cx="12" cy="10" r="3"></circle>
        </svg>
        <span style="margin-top: 1rem; font-weight: 500;" id="loading-text"></span>
      </div>
    `;
    const bar = this.shadowRoot.getElementById('leg-stepper');
    const press = (id, action) => this.shadowRoot.getElementById(id).addEventListener('click', (e) => {
      action();
      // 누른 버튼이 숨으면(첫·마지막 구간, 전체 보기) 초점이 사라지지 않게 남은 버튼으로 옮긴다.
      if (e.currentTarget.hidden) bar.querySelector('button:not([hidden])')?.focus();
    });
    press('leg-prev', () => this.stepLeg(-1));
    press('leg-next', () => this.stepLeg(1));
    press('leg-overview', () => this.showOverview());
    this.shadowRoot.getElementById('map-recenter-btn')?.addEventListener('click', () => this.recenterDay());
    this.shadowRoot.getElementById('map-my-location-btn')?.addEventListener('click', () => { void this.locateMe(); });
    this.updateMapToolsLabels();
  }

  /** 넘기기 줄을 지금 상태(전체 보기 또는 고른 구간)에 맞춘다. 구간이 없으면 숨긴다. */
  updateStepper() {
    const el = id => this.shadowRoot.getElementById(id);
    const bar = el('leg-stepper');
    if (!bar) return;
    const list = buildLegList(this.legRoutes, this.legItems, t);
    const at = list.findIndex(leg => leg.fromIndex === this.activeLeg);
    bar.hidden = list.length === 0;
    bar.ariaLabel = t('mapLegGroup');
    el('leg-label').textContent = at < 0 ? t('mapLegAll') : list[at].label;
    el('leg-description').textContent = at < 0 ? '' : list[at].description;
    Object.assign(el('leg-prev'), { hidden: at <= 0, ariaLabel: t('mapLegPrev') });
    Object.assign(el('leg-next'), { hidden: at === list.length - 1, ariaLabel: t('mapLegNext') });
    Object.assign(el('leg-overview'), { hidden: at < 0, textContent: t('mapLegOverview') });
  }

  /** 전체 보기에서 '다음'은 첫 구간이다. */
  stepLeg(delta) {
    const list = buildLegList(this.legRoutes, this.legItems, t);
    const next = list[list.findIndex(leg => leg.fromIndex === this.activeLeg) + delta];
    if (!next) return;
    // Opening a leg from the whole-day view counts; stepping on to the next one does not.
    if (this.activeLeg === null) trackEvent('leg_focus_open', { opened_from: 'map_stepper' });
    this.showLeg(next.fromIndex);
  }

  /**
   * 이미 그린 선 가운데 하나를 고른다. 경로를 새로 묻지 않는다(Directions 0회).
   * @param {number} fromIndex 구간이 시작하는 일정 자리(0부터)
   */
  showLeg(fromIndex) {
    const leg = this.legs.find(entry => entry.fromIndex === fromIndex);
    if (!leg || !this.map) return;
    this.activeLeg = fromIndex;
    this.paintLegs();
    this.updateStepper();
    this.frameToItems(leg.frame.map(latLng => ({ latLng })));
  }

  /**
   * 휴대폰 카드 넘기기: 카드 N 이면 N → N+1 구간, 나가는 구간이 없으면 그 핀, 핀도 없으면 그날 전체.
   * 이미 그린 것만 고른다(Directions 0회, 분석 이벤트 없음).
   */
  showStop(index) {
    this._wantedStop = Number.isInteger(index) ? index : null;
    this.applyWantedStop();
  }

  applyWantedStop() {
    const index = this._wantedStop;
    if (index === null || !this.map) return;
    if (this.legs.some(leg => leg.fromIndex === index)) return this.showLeg(index);
    this.activeLeg = null;
    this.paintLegs();
    this.updateStepper();
    const stop = this.stopItems.find(item => item.displayIndex === index + 1);
    if (stop) this.frameToItems([stop]);
    else if (this._dayFrame) this.frameToItems(...this._dayFrame);
  }

  updateMapToolsLabels() {
    const recenter = this.shadowRoot.getElementById('map-recenter-btn');
    const locate = this.shadowRoot.getElementById('map-my-location-btn');
    if (recenter) {
      recenter.setAttribute?.('aria-label', t('mapFitDay'));
      recenter.title = t('mapFitDay');
    }
    if (locate) {
      locate.setAttribute?.('aria-label', t('mapMyLocation'));
      locate.title = t('mapMyLocation');
    }
  }

  /** 지도를 옮겼거나 구간 보기 중일 때 오늘 전체 동선으로 한 번에 복귀한다. */
  recenterDay() {
    this._wantedStop = null;
    this.activeLeg = null;
    this.paintLegs();
    this.updateStepper();
    if (this.map && this._dayFrame) this.frameToItems(...this._dayFrame);
  }

  /** 여행 당일 현재 위치를 지도에 파란 점으로 표시하고 이동한다(클라이언트 전용). */
  async locateMe() {
    if (!this.map || this._locating) return;
    if (!navigator.geolocation?.getCurrentPosition) {
      showErrorToast(t('mapLocationUnsupported'));
      return;
    }
    const button = this.shadowRoot.getElementById('map-my-location-btn');
    this._locating = true;
    button?.setAttribute('aria-busy', 'true');
    try {
      const position = await new Promise((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 });
      });
      if (!this.map) return;
      const point = { lat: position.coords.latitude, lng: position.coords.longitude };
      const { AdvancedMarkerElement } = await this.loader.importLibrary('marker');
      if (!this.map) return;
      if (this.userLocationMarker) {
        this.userLocationMarker.position = point;
        this.userLocationMarker.map = this.map;
      } else {
        this.userLocationMarker = new AdvancedMarkerElement({
          map: this.map,
          position: point,
          title: t('mapMyLocation'),
          content: userLocationDot(),
        });
      }
      this.map.setCenter(point);
      if ((this.map.getZoom?.() ?? 0) < 14) this.map.setZoom?.(15);
    } catch (error) {
      showErrorToast(t(error?.code === 1 ? 'mapLocationDenied' : 'mapLocationFailed'));
    } finally {
      this._locating = false;
      button?.removeAttribute('aria-busy');
    }
  }

  showOverview() {
    if (this.activeLeg === null) return;
    this.activeLeg = null;
    this.paintLegs();
    this.updateStepper();
    if (this.map && this._dayFrame) this.frameToItems(...this._dayFrame);
  }

  /** 고른 구간만 진하게, 나머지는 흐리게. 노선 표지는 DirectionsRenderer 가 그리므로 고른 구간에만 붙인다. */
  paintLegs() {
    const active = this.legs.find(leg => leg.fromIndex === this.activeLeg);
    this.legs.forEach(leg => {
      leg.paint(leg === active, Boolean(active) && leg !== active);
      leg.renderer?.setMap(leg === active ? this.map : null);
    });
    // 합쳐진 핀('1·6')은 번호 하나라도 구간의 끝이면 그대로 둔다.
    this.pins.forEach(({ marker, numbers, pin, dot }) => {
      const isEnd = !active || numbers.includes(active.fromIndex + 1) || numbers.includes(active.toIndex + 1);
      marker.content = isEnd ? pin : dot;
    });
  }

  setLoading(isLoading, text = '') {
    const overlay = this.shadowRoot.getElementById('loading-overlay');
    const textEl = this.shadowRoot.getElementById('loading-text');

    if (isLoading) {
      if (textEl) textEl.textContent = text;
      overlay.classList.remove('hidden');
    } else {
      overlay.classList.add('hidden');
    }
    // A faded overlay is still in the tree; keep screen readers from reading it.
    overlay.setAttribute('aria-hidden', String(!isLoading));
  }



  async initMap() {
    const apiKey = import.meta.env.VITE_MAPS_API_KEY;
    if (!apiKey) {
      console.error("VITE_MAPS_API_KEY is missing in .env");
      return;
    }

    try {
      const { Map } = await this.loader.importLibrary("maps");

      this.map = new Map(this.shadowRoot.getElementById("map-container"), {
        center: { lat: 37.5665, lng: 126.9780 },
        zoom: 12,
        mapId: "DEMO_MAP_ID",
        disableDefaultUI: true,
        zoomControl: true,
      });
    } catch (e) {
      console.error("Failed to load map:", e);
    }
  }

  clearMapLayers() {
    this.markers.forEach(m => m.map = null);
    this.markers = [];
    this.directionsRenderers.forEach(r => r.setMap(null));
    this.directionsRenderers = [];
    this.fallbackPolylines.forEach(p => p.setMap(null));
    this.fallbackPolylines = [];
    // 날짜를 바꾸거나 경로를 다시 그리면 전체 보기에서 시작한다.
    this.pins = [];
    this.legs = [];
    this.legRoutes = [];
    this.stopItems = [];
    this.activeLeg = null;
    this.updateStepper();
    const tools = this.shadowRoot.getElementById('map-tools');
    if (tools) tools.hidden = true;
  }

  clearMap() {
    // API 요청 자체를 취소할 수 없어도 완료된 결과는 더 이상 사용하지 않는다.
    this._renderVersion += 1;
    if (this.userLocationMarker) {
      this.userLocationMarker.map = null;
      this.userLocationMarker = null;
    }
    this.clearMapLayers();
    this.setLoading(false);
  }

  /**
   * 지도가 실제 이동시간을 구하지 못했음을 타임라인에 알린다.
   *
   * 예전에는 지오코딩/Directions 실패 시 그냥 return 해버려서, 타임라인에는
   * AI 추정 시각이 검증된 것처럼 남고 사용자는 그 사실을 알 수 없었다.
   * @param {string} reason 로그용 사유
   */
  notifyTransitUnavailable(reason, context) {
    console.warn(`[Map] 실제 이동시간을 계산하지 못했습니다: ${reason}`);
    window.dispatchEvent(new CustomEvent('transit-unavailable', { detail: { context, reason } }));
  }

  async renderRoute(itineraryPlan, context) {
    const version = ++this._renderVersion;
    const isCurrent = () => version === this._renderVersion;
    this.clearMapLayers();
    this.setLoading(true, t('mapAnalyzing'));
    try {
      // 예전에는 지도가 없으면 여기서 포기했다. 지금은 지도를 늦게 켜므로,
      // 그리라는 요청이 먼저 도착하는 것이 정상이다 — 그때 켜면 된다.
      const ready = await this.ensureMap();
      if (!isCurrent()) return;
      if (!ready) {
        this.notifyTransitUnavailable('지도를 초기화하지 못했습니다.', context);
        return;
      }

      // Ensure map container is visible
      const mapContainer = this.shadowRoot.getElementById('map-container');
      if (mapContainer && mapContainer.style.display !== 'block') {
        mapContainer.style.display = 'block';
        // Inform Google Maps that the container size has changed (lazy load)
        // Re-triggering resize event or setting center to force redraw if needed.
        if (google && google.maps && google.maps.event) {
          google.maps.event.trigger(this.map, 'resize');
        }
      }
      const tools = this.shadowRoot.getElementById('map-tools');
      if (tools) tools.hidden = false;

      const day = itineraryPlan?.days?.[0];
      if (!day || !day.scheduleItems) {
        this.notifyTransitUnavailable('일정에 표시할 항목이 없습니다.', context);
        return;
      }

      // 1. Delegate Geocoding to GeocodingService
      // Tag every item with its timeline position first: geocoding drops
      // failures, so array order alone would desync pins from the list below.
      const scheduleItems = day.scheduleItems.map((item, index) => ({ ...item, displayIndex: index + 1 }));
      this.legItems = scheduleItems;
      const geocodedItems = await this.geocodingService.geocodeSchedule(scheduleItems, day.date, itineraryPlan.excludedPlaceIds, itineraryPlan.budget, travelRegion(itineraryPlan.request).countryCode, itineraryPlan.request?.destination?.id);
      if (!isCurrent()) return;

      // Report failures as well, even when no marker can be drawn. Persistence
      // must clear stale identities rather than keeping an older success.
      const notifyPlaces = () => window.dispatchEvent(new CustomEvent('places-resolved', {
        detail: { context, places: scheduleItems.map(item => {
          const found = geocodedItems.find(result => result.displayIndex === item.displayIndex);
          return { index: item.displayIndex - 1, name: found?.resolvedName || '', address: found?.resolvedAddress || '', resolvedPlace: found?.resolvedPlace || null,
            ...(found?.latLng ? { coordinates: {
              lat: typeof found.latLng.lat === 'function' ? found.latLng.lat() : found.latLng.lat,
              lng: typeof found.latLng.lng === 'function' ? found.latLng.lng() : found.latLng.lng,
            } } : {}),
            ...(!['departure', 'arrival', 'AnchorSchedule'].includes(item.type) && Object.hasOwn(item, 'placeIntent')
              ? { verifiedPlace: found?.verifiedPlace || null, unresolvedReason: item.unresolvedReason || null } : {}) };
        }) }
      }));

      if (geocodedItems.length === 0) {
        notifyPlaces();
        this.notifyTransitUnavailable('장소를 좌표로 변환하지 못했습니다.', context);
        return;
      }

      // 2. 그 날의 장소가 전부 보이게 맞춘다.
      //    예전에는 고정 일정 한 곳에 배율 14 를 박아, 나머지가 화면 밖에
      //    있어도 알 수 없었다. 한 곳뿐이면 그때 고정 일정을 가운데 둔다.
      const anchorItem = geocodedItems.find(item => item.type === 'AnchorSchedule');
      this._dayFrame = [geocodedItems, anchorItem];
      this.stopItems = geocodedItems;
      this.frameToItems(geocodedItems, anchorItem, isCurrent);

      // 3. Render Markers on Map
      await this.renderMarkers(geocodedItems, isCurrent);
      if (!isCurrent()) return;
      this.applyWantedStop();
      notifyPlaces();

      // 지도가 실제로 어떤 장소를 찾았는지 타임라인에 알린다. 화면에는 AI 가
      // 쓴 문자열이 그대로 떠 있어서, 엉뚱한 곳으로 매칭돼도 사용자가 알
      // 방법이 없었다. displayIndex 로 위치를 맞춰 보낸다(지오코딩에 실패한
      // 항목은 빠지므로 배열 순서만으로는 어긋난다).

      // 4. Delegate Routing to RoutingService and Render Lines
      if (geocodedItems.length > 1) {
        this.setLoading(true, t('mapRouting'));
        await this.renderTransitSegments(geocodedItems, day.date, context, isCurrent, day.timeZone || travelRegion(itineraryPlan.request).timeZone, travelRegion(itineraryPlan.request).countryCode);
      } else {
        this.notifyTransitUnavailable('좌표를 구한 장소가 하나뿐이라 경로를 계산할 수 없습니다.', context);
      }
    } catch (err) {
      if (!isCurrent()) return;
      console.error("[Map Rendering Error]", err);
      this.notifyTransitUnavailable(err?.message || '지도 렌더링 중 오류가 발생했습니다.', context);
    } finally {
      if (isCurrent()) this.setLoading(false);
    }
  }

  /**
   * 지도 위에 얹힌 것들(일정 시트·버튼 줄)이 덮는 만큼을 여백으로 받는다.
   *
   * 값이 아니라 **함수**를 받는 이유: 시트는 접히고 펼쳐지고 창은 크기가
   * 바뀐다. 미리 받아 둔 숫자는 맞추는 순간에는 이미 틀린 값일 수 있다.
   * 재는 일은 그 DOM 을 아는 셸 화면이 하고(`ionic-screens.jsx`), 지도는 부르기만 한다.
   */
  currentPadding() {
    let padding = DEFAULT_PADDING;
    try {
      padding = this.getFrameInsets?.() || DEFAULT_PADDING;
    } catch (e) {
      console.warn('[Map] 여백을 재지 못했습니다.', e);
    }
    // 넘기기 줄도 지도를 덮는다. 다만 시트와 합쳐 지도를 전부 가리지는 않게 한다.
    const bar = this.shadowRoot.getElementById('leg-stepper');
    const covered = bar?.offsetHeight ? bar.offsetTop + bar.offsetHeight + MIN_PADDING : 0;
    const top = Math.min(covered, this.clientHeight * SHEET_FRAME_MAX_RATIO - padding.bottom);
    return top > padding.top ? { ...padding, top } : padding;
  }

  /** 화면 방향이 바뀌면 덮이는 자리가 달라지므로 마지막 경로를 다시 맞춘다. */
  reframe() {
    if (this.map && this._lastFrame) this.frameToItems(...this._lastFrame);
  }

  /**
   * 그 날의 장소가 전부 보이도록 지도를 맞춘다.
   * @param {Array} geocodedItems 좌표가 붙은 일정 항목들
   * @param {object|undefined} preferredItem 한 곳뿐일 때 가운데 둘 항목
   */
  frameToItems(geocodedItems, preferredItem, isCurrent = () => true) {
    const points = geocodedItems.map(item => toPoint(item.latLng)).filter(Boolean);
    if (points.length === 0) return;
    this._lastFrame = [geocodedItems, preferredItem];

    const padding = this.currentPadding();

    if (isSinglePlace(points)) {
      // 한 자리뿐인 하루는 fitBounds 로 맞출 수 없다(폭이 0 이라 끝까지 파고든다).
      // 대신 가운데에 놓고, 덮인 만큼 밀어 시트 뒤로 가지 않게 한다.
      const center = toPoint(preferredItem?.latLng) || points[0];
      this.map.setCenter(center);
      this.map.setZoom(SINGLE_PLACE_ZOOM);
      const offset = centerOffsetFor(padding);
      if (offset.x || offset.y) this.map.panBy(offset.x, offset.y);
      return;
    }

    const bounds = new google.maps.LatLngBounds();
    points.forEach(point => bounds.extend(point));
    this.map.fitBounds(bounds, padding);

    // 가까운 두 곳만 있으면 여기서 배율이 20 을 넘는다. 한 번만 되돌린다
    // (계속 듣고 있으면 사용자가 직접 확대하는 것까지 막는다).
    google.maps.event.addListenerOnce(this.map, 'idle', () => {
      if (!isCurrent()) return;
      if (this.map.getZoom() > MAX_FIT_ZOOM) this.map.setZoom(MAX_FIT_ZOOM);
    });
  }

  async renderMarkers(geocodedItems, isCurrent = () => true) {
    const { AdvancedMarkerElement, PinElement } = await this.loader.importLibrary("marker");
    if (!isCurrent()) return;

    // Same-coordinate stops (e.g. a trip starting and ending at one hotel)
    // would stack pins and hide all but the last; merge them into one pin.
    const groups = new Map();
    geocodedItems.forEach((item, index) => {
      const [lat, lng] = latLngToString(item.latLng).split(',').map(Number);
      const key = `${lat.toFixed(5)},${lng.toFixed(5)}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push({ item, index });
    });

    groups.forEach(entries => {
      const numbers = entries.map(({ item, index }) => item.displayIndex ?? index + 1);
      const isAnchor = entries.some(({ item }) => item.type === 'AnchorSchedule');
      const isStart = numbers.includes(1);

      // map/COMMAND_GUIDE.md: Anchor=보라 / 첫 장소=초록 / 나머지=파랑
      const fill = isAnchor
        ? tokenColor('--cp-pin-anchor', '#5820b0')
        : (isStart ? tokenColor('--cp-pin-start', '#10b981') : tokenColor('--cp-pin-stop', '#3b82f6'));

      // 밝은 초록 위 흰 번호는 2.5:1 이라 첫 장소 핀만 잉크 번호다(일정의 첫 번호 노드와 같다).
      const glyphColor = !isAnchor && isStart ? tokenColor('--cp-ink', '#101010') : tokenColor('--cp-pin-glyph', '#FFFFFF');
      const pinView = numbers.length > 1
        ? numberPill(numbers.join('·'), fill, glyphColor)
        : new PinElement({ background: fill, borderColor: fill, glyphColor, glyphText: String(numbers[0]) });

      const marker = new AdvancedMarkerElement({
        map: this.map,
        position: entries[0].item.latLng,
        title: entries.map(({ item }) => item.title).join(' / '),
        content: pinView
      });

      const handlePinSelect = () => {
        const currentPos = numbers.indexOf((this._wantedStop ?? -1) + 1);
        const chosenNumber = currentPos >= 0 && numbers.length > 1
          ? numbers[(currentPos + 1) % numbers.length]
          : numbers[0];
        const stopIndex = chosenNumber - 1;
        this.showStop(stopIndex);
        window.dispatchEvent(new CustomEvent('map-pin-selected', { detail: { index: stopIndex } }));
      };
      marker.addEventListener?.('gmp-click', handlePinSelect);
      if (pinView instanceof HTMLElement) {
        pinView.style.cursor = 'pointer';
        pinView.addEventListener('click', handlePinSelect);
      }

      this.markers.push(marker);
      this.pins.push({ marker, numbers, pin: pinView, dot: pinDot(fill) });
    });
  }

  async renderTransitSegments(geocodedItems, dayDate, context, isCurrent = () => true, timeZone = 'Asia/Seoul', countryCode = '') {
    const { DirectionsRenderer } = await this.loader.importLibrary("routes");
    if (!isCurrent()) return;
    const { Polyline } = await this.loader.importLibrary("maps");
    if (!isCurrent()) return;
    const { SymbolPath } = await this.loader.importLibrary("core");
    if (!isCurrent()) return;

    // 예전에는 구간마다 다른 색(빨강·주황·초록·파랑·보라 …)을 돌려 썼다.
    // 그런데 이 화면에서 색은 이미 뜻을 갖고 있다 — 보라는 고정 일정,
    // 초록은 그날의 첫 장소, 파랑은 나머지 방문지(map/COMMAND_GUIDE.md).
    // 경로선이 같은 색을 쓰면 사용자는 그 색이 "5번째 구간"을 뜻하는지
    // "고정 일정"을 뜻하는지 알 수 없다. 게다가 구간 색을 읽는 곳은
    // 어디에도 없었다(타임라인은 이 값을 쓰지 않는다).
    const routeColor = tokenColor('--cp-route', '#3F3F3B');
    // map()을 활용하여 병렬 Promise 배열 생성 후 Promise.all()로 처리
    const routePromises = geocodedItems.slice(0, -1).map((item, i) => {
      const origin = geocodedItems[i].latLng;
      const destination = geocodedItems[i + 1].latLng;
      const segmentColor = routeColor;
      // Timeline positions (0-based) so the itinerary list can attach this
      // segment to the right cards even when geocoding dropped items.
      const fromIndex = (geocodedItems[i].displayIndex ?? i + 1) - 1;
      const toIndex = (geocodedItems[i + 1].displayIndex ?? i + 2) - 1;
      // An unresolved stop is not permission to bypass it with a direct route.
      if (toIndex !== fromIndex + 1) return Promise.resolve(null);
      // Route for the scheduled departure (origin item's end time), not "now".
      const departureTime = buildTransitDepartureTime(
        dayDate,
        routeDepartureClock(item), new Date(), timeZone
      );
      // Same segment in the Google Maps UI, so users can verify the route.
      const directionsUrl = `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(latLngToString(origin))}&destination=${encodeURIComponent(latLngToString(destination))}&travelmode=transit`;

      // 같은 장소에서 이어지는 일정(예: 쇼핑몰 방문 -> 그 몰 안에서 저녁 식사)은
      // 출발지와 목적지 좌표가 같다. Directions API 에 그대로 요청하면
      // ZERO_RESULTS 가 떨어져 "실패한 구간"으로 잡히고, 그 결과 타임라인에
      // "일부 구간만 확인됨" 안내가 뜨며 콘솔에도 오류가 쌓인다. 애초에
      // 이동이 없는 구간이므로 요청하지 않고 소요시간 0으로 확정한다.
      // (마커 병합도 같은 기준으로 좌표를 비교한다.)
      if (isSameCoordinate(origin, destination)) {
        return Promise.resolve({
          fromIndex,
          toIndex,
          duration: '',
          durationMinutes: 0,
          distance: '',
          mode: 'SAME_PLACE',
          samePlace: true,
          steps: [],
          directionsUrl
        });
      }

      // Delegate to RoutingService
      const drawDashed = () => {
        const line = new Polyline({
          path: [origin, destination],
          strokeOpacity: 0,
          icons: dashIcons(SymbolPath, 1, 3),
          strokeColor: segmentColor,
          strokeWeight: 2,
          map: this.map
        });
        this.fallbackPolylines.push(line);
        this.legs.push({ fromIndex, toIndex, frame: [origin, destination],
          paint: (on, dim) => line.setOptions({ icons: dashIcons(SymbolPath, dim ? 0.25 : 1, on ? 4 : 3), zIndex: on ? 1 : 0 }) });
      };
      return this.routingService.getTransitRoute(origin, destination, departureTime, { countryCode }).then(response => {
        if (!isCurrent()) return null;
        if (response.estimated) {
          // A guess (straight-line walk, or transit from driving time), not a route: no DirectionsRenderer path, and the card says so.
          drawDashed();
          const minutes = Math.ceil(response.routes[0].legs[0].duration.value / 60);
          const transit = response.mode === 'TRANSIT';
          return { fromIndex, toIndex, duration: t(transit ? 'estimatedTransitDuration' : 'estimatedWalkDuration').replace('{0}', minutes),
            durationMinutes: minutes, distance: '', mode: transit ? 'TRANSIT' : 'WALKING', estimated: true, steps: [],
            directionsUrl, warnings: [t(transit ? 'estimatedTransitNote' : 'estimatedWalkNote')] };
        }
        // DirectionsRenderer 는 선과 함께 버스·지하철 노선 표지를 그리고, 표지만 끄는 옵션이 없다.
        // 그래서 전체 보기의 선은 응답에 들어 있는 경로로 직접 그리고(추가 요청 없음),
        // 렌더러는 그 구간을 골랐을 때만 지도에 붙인다(showLeg).
        const renderer = new DirectionsRenderer({
          map: null,
          suppressMarkers: true,
          preserveViewport: true,
          polylineOptions: {
            strokeColor: segmentColor,
            strokeOpacity: 0.8,
            strokeWeight: 4,
          }
        });
        renderer.setDirections(response);
        this.directionsRenderers.push(renderer);
        const path = response.routes[0]?.overview_path;
        const line = new Polyline({
          path: path?.length ? path : [origin, destination],
          strokeColor: segmentColor,
          strokeOpacity: 0.8,
          strokeWeight: 4,
          map: this.map
        });
        this.fallbackPolylines.push(line);
        const bounds = response.routes[0]?.bounds;
        this.legs.push({ fromIndex, toIndex, renderer,
          // 길이 두 끝점 밖으로 돌아가면 그만큼 넓혀 맞춘다.
          frame: [origin, destination, ...(bounds?.getNorthEast ? [bounds.getNorthEast(), bounds.getSouthWest()] : [])],
          paint: (on, dim) => line.setOptions({ strokeOpacity: dim ? 0.25 : on ? 1 : 0.8, strokeWeight: on ? 6 : 4, zIndex: on ? 1 : 0 }) });

        const leg = response.routes[0]?.legs[0];
        let routeResult = null;

        if (leg) {
          let primaryVehicleType = null;
          let primaryLineName = null;
          let transitDetailsExtended = null;
          let hasTransitStep = false;

          // Full per-step breakdown (walks, waits, each transit line) so the
          // timeline can show the whole leg instead of one lump sum.
          const steps = (leg.steps || []).map(s => {
            if (s.travel_mode === 'TRANSIT' && s.transit) {
              const line = s.transit.line || {};
              return {
                mode: 'TRANSIT',
                duration: s.duration?.text || '',
                displayMinutes: typeof s.duration?.value === 'number' ? Math.max(1, Math.round(s.duration.value / 60)) : null,
                distance: s.distance?.text || '',
                vehicleType: line.vehicle?.type || 'TRANSIT',
                lineName: line.short_name || line.name || '',
                departureStop: s.transit.departure_stop?.name || '',
                arrivalStop: s.transit.arrival_stop?.name || '',
                numStops: s.transit.num_stops || null
              };
            }
            return {
              mode: s.travel_mode || 'WALKING',
              duration: s.duration?.text || '',
              displayMinutes: typeof s.duration?.value === 'number' ? Math.max(1, Math.round(s.duration.value / 60)) : null,
              distance: s.distance?.text || ''
            };
          });

          // Search steps for the most relevant transit line
          if (leg.steps && leg.steps.length > 0) {
            const transitSteps = leg.steps.filter(s => s.travel_mode === 'TRANSIT' && s.transit);
            hasTransitStep = transitSteps.length > 0;

            if (transitSteps.length > 0) {
              const firstTransit = transitSteps[0].transit;
              const lastTransit = transitSteps[transitSteps.length - 1].transit;

              const line = firstTransit.line;
              if (line) {
                primaryVehicleType = line.vehicle?.type || 'TRANSIT';
                primaryLineName = line.short_name || line.name || null;
              }

              const departureStop = firstTransit.departure_stop?.name || '';
              const arrivalStop = lastTransit.arrival_stop?.name || '';

              transitDetailsExtended = {
                departureStop,
                arrivalStop
              };
            }
          }

          routeResult = {
            fromIndex,
            toIndex,
            duration: leg.duration.text,
            // 실제 이동 소요시간(분, 반올림). 일정 카드 시간을 이동시간만큼
            // 밀어내는 보정(applyTransitDelays)에 쓰인다. Directions API가
            // 항상 초 단위 value를 주므로 여기서만 분으로 환산해둔다.
            durationMinutes: typeof leg.duration.value === 'number'
              ? Math.ceil(leg.duration.value / 60)
              : null,
            // Google rounds its own text to the nearest minute; the card keeps that, the schedule keeps ceil.
            displayMinutes: typeof leg.duration.value === 'number' ? Math.max(1, Math.round(leg.duration.value / 60)) : null,
            distance: leg.distance.text,
            mode: hasTransitStep ? 'TRANSIT' : 'WALKING', /* Ubiquitous Language */
            vehicleType: primaryVehicleType,
            lineName: primaryLineName,
            transitDetailsExtended,
            steps,
            directionsUrl: directionsUrl.replace('travelmode=transit', `travelmode=${hasTransitStep ? 'transit' : 'walking'}`),
            warnings: response.routes[0]?.warnings || []
          };
        }
        return routeResult;
      }).catch(err => {
        if (!isCurrent()) return null;
        console.warn(`Transit route failed between "${geocodedItems[i].title}" and "${geocodedItems[i + 1].title}".Drawing walking line.`, err.message);

        drawDashed();

        return {
          fromIndex,
          toIndex,
          duration: '',
          durationMinutes: null, // 실패한 구간은 실제 소요시간을 모르므로 시간 보정에서 제외됨
          // Google 이 경로가 없다고 답한 경우만. 할당량·네트워크 오류나 일본 장거리 철도 구간은 측정 실패일 뿐이다.
          noRoute: ['ZERO_RESULTS', 'NOT_FOUND'].includes(err?.code),
          distance: '',
          mode: 'WALKING',
          steps: [],
          directionsUrl
        };
      });
    });

    // 한꺼번에 병렬로 요청 대기 및 결과 취합 (null 값 제외)
    let transitRoutes = await Promise.all(routePromises);
    if (!isCurrent()) return;
    transitRoutes = transitRoutes.filter(route => route !== null);

    this.legRoutes = transitRoutes;
    this.updateStepper();
    // 넘기기 줄이 생기면 위쪽이 덮인다. 그날 전체를 그만큼 내려 다시 맞춘다. 카드가 고른 자리가 있으면 그 구간으로.
    if (this._wantedStop !== null) this.applyWantedStop();
    else if (buildLegList(transitRoutes).length) this.reframe();

    // Broadcast transit details back to itinerary view using the old bus channel
    window.dispatchEvent(new CustomEvent('transit-info-ready', { detail: { context, routes: transitRoutes } }));
  }
}

customElements.define('map-view', MapView);
