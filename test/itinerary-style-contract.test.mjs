import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { tFor } from '../src/utils/i18n.js';
import { readItineraryViewSource } from './helpers/itinerary-view-sources.mjs';

import { itineraryStyles } from '../src/domains/itinerary/ui/itinerary-style.js';
import { getTransitStyle, renderTransitStep } from '../src/domains/itinerary/ui/itinerary-render-helpers.js';
import {
  stripComments, assertShadowTokensOnly, assertNoGradients, assertNoHardcodedColors,
  assertNoModernColorFunctions, assertNoNamedColors, assertSquareRadius,
  assertNoLegacyTokens, assertTouchTargets, extractInlineStyles, stripSourceComments,
  assertNoRgbaColors,
} from './helpers/style-contract.mjs';

/**
 * 결과 화면의 형태 규칙을 코드로 붙잡아 둔다.
 *
 * 규칙의 근거는 취향이 아니라 셋이다 —
 *  1) 야외 가독성 2) 저사양 안드로이드 렌더 비용 3) html2canvas 캡처 호환.
 *
 * 스타일은 시간이 지나면 조용히 되돌아간다. 그림자 하나, 하드코딩 색 하나가
 * 늘어나는 건 리뷰에서 잘 안 보이므로 테스트로 막는다.
 */
const css = stripComments(itineraryStyles);
const tokens = readFileSync(new URL('../src/styles/tokens.css', import.meta.url), 'utf8');
const LABEL = 'itinerary-style';

test('그림자는 토큰만 쓴다', () => assertShadowTokensOnly(css, LABEL));
test('그라디언트를 쓰지 않는다', () => assertNoGradients(css, LABEL));
test('색은 전부 토큰에서 온다', () => assertNoHardcodedColors(css, LABEL));
test('이름 있는 색을 쓰지 않는다', () => assertNoNamedColors(css, LABEL));
test('캡처가 못 읽는 색 함수를 쓰지 않는다', () => assertNoModernColorFunctions(css, LABEL));
test('라운드는 값이 못박힌 토큰에서 온다', () => assertSquareRadius(css, LABEL, tokens));
test('옛 토큰을 더 이상 읽지 않는다', () => assertNoLegacyTokens(css, LABEL));

/**
 * rgba 검사가 이 화면에만 빠져 있었다. 그 틈으로 두 가지가 새어 들어왔다 —
 * 이동 구간 상자의 `rgba(255,255,255,0.75)` 와 저장 버튼의 text-shadow.
 */
test('반투명 색도 토큰에서 온다', () => assertNoRgbaColors(css, LABEL));

test('글자에도 그림자를 쓰지 않는다', () => {
  // box-shadow 만 막으면 text-shadow 로 새어 나간다. 이 방향에 그림자는 없다.
  const hits = css.match(/text-shadow\s*:\s*(?!none)[^;]+/g) || [];
  assert.deepEqual(hits, [], `${LABEL}: 글자 그림자도 쓰지 않는다\n${hits.join('\n')}`);
});

/** 선택자가 처음 나오는 규칙의 본문. */
const block = selector => css.slice(css.indexOf(selector)).match(/\{([^}]*)\}/)[1];

test('상자 없는 이동 줄은 글자 폭만 눌리고, 링크인 줄은 밑줄로 알린다', () => {
  // 줄 전체가 구글 지도 새 탭을 여는데 상자가 없다. 폭을 100% 로 두면 글 옆의 빈 지면까지 눌린다.
  assert.doesNotMatch(block('.transit-seg-card {'), /width\s*:/);
  assert.match(block('.transit-info {'), /align-items:\s*flex-start/);
  assert.match(block('.transit-seg-card.clickable .transit-verify {'), /text-decoration:\s*underline/);
});

test('카드는 선이 아니라 지면과의 명도 차로 구분한다', () => {
  // 흰 카드를 회색 지면 위에 둔다. 선을 다시 두르거나 지면이 흰색으로 돌아가면 이 구분이 겹치거나 사라진다.
  const card = block('.schedule-card {');
  assert.match(card, /background:\s*var\(--cp-surface\)/);
  assert.match(card, /border-radius:\s*var\(--cp-radius-card\)/);
  // 테두리 자리는 남긴다: 점선(추가한 장소)·위험색(빈 날) 카드가 글을 밀지 않는다.
  assert.match(card, /border:\s*var\(--cp-hair\) solid transparent/);
  assert.match(block(':host {'), /background:\s*var\(--cp-paper\)/);
  assert.doesNotMatch(css, /\.schedule-card[^{},]*:hover/, '카드는 hover 때 선을 두르지 않는다');
});

test('결과 화면은 본문 글꼴만 쓴다', () => {
  // 모노 글꼴은 탑승권의 것이다. 화면의 시각·날짜는 본문 글꼴에 고정폭 숫자만 쓴다.
  const popup = stripSourceComments(readFileSync(new URL('../src/domains/itinerary/ui/nav-popup.js', import.meta.url), 'utf8'));
  assert.doesNotMatch(css, /--cp-mono/, 'itinerary-style');
  assert.doesNotMatch(popup, /--cp-mono/, 'nav-popup');
});

test('타임라인과 지도가 같은 색 어휘를 쓴다', () => {
  // 고정 일정 / 첫 장소 / 나머지 — map/COMMAND_GUIDE.md 의 마커 규칙과 같은 토큰.
  assert.ok(css.includes('--cp-anchor'), '고정 일정 색이 지도 핀과 같은 토큰이어야 한다');
});

test('터치 기기에서는 탭 대상을 44px 이상으로 넓힌다', () => {
  assertTouchTargets(css, LABEL, ['.item-edit-btn', '.nav-btn', '.insert-slot-btn', '.day-tab-btn']);
});

test('hover 가 없는 기기에서는 숨은 버튼이 드러난다', () => {
  // "여기에 장소 추가" 는 예전에 흐리게 두었다. 지금은 늘 또렷하고, 터치 규칙은 그대로 남아 있다.
  // 터치에는 hover 가 없으므로 폰에서는 영영 반투명한 채로 남는다.
  const noHover = css.match(/@media\s*\([^)]*hover:\s*none[^)]*\)\s*\{[\s\S]*?\n        \}/);
  assert.ok(noHover, '(hover: none) 블록이 있어야 한다');
  assert.match(noHover[0], /\.insert-slot-btn[\s\S]*opacity\s*:\s*1/, '터치에서는 완전히 보여야 한다');
});

test('이동 구간은 상자 없이 글자와 아이콘이다', () => {
  // 색은 지도 마커 규칙(보라=고정 / 초록=첫 장소 / 파랑=나머지)에만 쓴다.
  // 수단마다 색을 주면 같은 초록이 "첫 장소"와 "버스" 두 가지를 뜻하게 된다.
  const modes = [
    getTransitStyle('WALKING'),
    getTransitStyle('TRANSIT', 'BUS'),
    getTransitStyle('TRANSIT', 'SUBWAY'),
    getTransitStyle('TRANSIT', 'TRAIN'),
    getTransitStyle('TRANSIT', 'TAXI'),
    getTransitStyle('TRANSIT'),
  ];
  for (const m of modes) {
    assert.match(m.color, /^var\(--cp-/, `color 는 토큰이어야 한다 (받은 값: ${m.color})`);
  }
  assert.equal(new Set(modes.map(m => m.color)).size, 1, '모든 수단이 같은 글자색을 쓴다');
  // 카드 사이의 이동 줄은 조용한 글이다. 상자를 인라인으로 다시 칠하면 흰 카드와 겨룬다.
  const step = renderTransitStep({ mode: 'TRANSIT', vehicleType: 'BUS', lineName: '142', duration: '18분' });
  assert.doesNotMatch(step, /background|border-color/, '이동 구간을 인라인으로 칠하고 있다');
  for (const selector of ['.transit-seg-card {', '.transit-step {']) {
    assert.doesNotMatch(block(selector), /background|border[a-z-]*\s*:/, `${selector} 에 상자가 남아 있다`);
  }
});

test('이동 수단 아이콘은 이모지가 아니라 인라인 SVG 다', () => {
  for (const vt of [null, 'BUS', 'SUBWAY', 'TRAIN', 'TAXI']) {
    const { icon } = getTransitStyle(vt ? 'TRANSIT' : 'WALKING', vt);
    assert.match(icon, /^<svg /, '인라인 SVG 여야 한다');
    assert.match(icon, /currentColor/, '감싼 요소의 색을 따라야 한다');
    assert.doesNotMatch(icon, /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u, '이모지가 남아 있다');
  }
});

/**
 * 스타일 파일만 검사하면 반쪽이다.
 *
 * 실제로 이 계약이 itinerary-style.js 만 보고 있는 동안, itinerary-view.js
 * 안의 인라인 스타일에는 일차 탭의 보라 배경(`var(--accent-primary, #7c3aed)`)이
 * 그대로 남아 있었다. 화면에서 가장 눈에 띄는 자리인데 테스트는 통과했다.
 */
const view = stripSourceComments(
  readItineraryViewSource()
);
const inlineStyles = extractInlineStyles(view);

test('결과 화면의 인라인 스타일에도 옛 색이 없다', () => {
  assertNoHardcodedColors(inlineStyles, 'itinerary-view(inline)');
  assertNoNamedColors(inlineStyles, 'itinerary-view(inline)');
  assertNoModernColorFunctions(inlineStyles, 'itinerary-view(inline)');
  assertShadowTokensOnly(inlineStyles, 'itinerary-view(inline)');
  assertNoLegacyTokens(inlineStyles, 'itinerary-view(inline)');
  assertSquareRadius(inlineStyles, 'itinerary-view(inline)', tokens);
});

/**
 * 이미지 저장 경로.
 *
 * onclone 안의 색 강제 규칙은 `clonedDoc.querySelector('#results-content')` 로
 * 대상을 찾는데, 그 요소는 shadow DOM 안에 있어 광명 DOM 검색으로는 잡히지
 * 않는다. 즉 그 블록은 한 번도 실행된 적이 없는 죽은 코드였고, 담긴 값
 * (`#f5f3ff` 보라 틴트)은 지금 디자인과도 어긋난다.
 *
 * 스타일 태그를 정규식으로 치환하던 우회도 같이 없앤다. 지금은 스타일에
 * color-mix 가 없다는 것을 위 계약이 보장한다.
 */
const capture = view;

test('캡처 경로에 죽은 색 강제 코드가 없다', () => {
  assert.doesNotMatch(capture, /overrideStyle/, 'onclone 의 색 강제 블록이 남아 있다');
  assert.doesNotMatch(capture, /#f5f3ff/, '지금 디자인과 어긋나는 보라 틴트가 남아 있다');
});

test('캡처를 위해 스타일 태그를 정규식으로 고치지 않는다', () => {
  // 화면을 예쁘게 고칠수록 캡처가 깨지던 구조의 원인이다.
  assert.doesNotMatch(capture, /styleTag\.textContent\s*=/, '스타일 태그를 런타임에 덮어쓰고 있다');
  assert.doesNotMatch(capture, /replace\(\/color-mix/, 'color-mix 치환 우회가 남아 있다');
});

test('일차 탭을 인라인으로 칠하지 않는다', () => {
  // 탭 모양은 .day-tab-btn / .active 가 맡는다. 클릭할 때 인라인으로 다시
  // 칠하면, 최초 렌더만 고쳐 놓고 "고쳤다"고 믿게 된다. 실제로 그랬다.
  assert.doesNotMatch(view, /tab\.style\.(background|color)\s*=/,
    '탭을 클릭할 때 인라인으로 색을 덮어쓰고 있다');
  assert.match(view, /classList\.toggle\('active'/,
    '활성 탭은 클래스로 표시해야 한다');
});

test('화면 전환이 초점을 옮긴 제목에는 기본 초점 상자를 그리지 않는다', () => {
  // screen-transition.js 가 tabIndex=-1 을 주고 focus 한다. 키보드 초점은 진짜 조작부의 :focus-visible 이 맡는다.
  assert.match(css, /:is\(h1, h2\)\[tabindex="-1"\]:focus \{ outline: none; \}/);
});

test("'편집'과 '남은 일정 맞추기'는 같은 44px 버튼이고 8px 떨어져 카드 가장자리에서 시작한다", () => {
  const fix = block('.end-time-fix-btn {');
  assert.match(fix, /min-height:\s*44px/);
  assert.match(fix, /margin:\s*0 0\.5rem 0\.5rem 0;/);
  // 휴대폰에서 아래 버튼에 겹치던 넓힌 누름 영역과 낮춘 줄 높이를 없앤다.
  assert.doesNotMatch(css, /#edit-mode-btn::after/);
  assert.doesNotMatch(css, /#edit-mode-btn \{ min-height: 0/);
  // 휴대폰에서는 줄 폭을 채우므로 오른쪽 여백을 두지 않는다(카드와 같은 폭).
  assert.match(css, /:host\(\[mobile-summary\]\) \.end-time-fix-btn \{ margin-right: 0; \}/);
});

test('휴대폰 안내 한 줄: 경고가 먼저, 경고색을 이어받고, 고르는 칸처럼 보이지 않는다', () => {
  const view = readItineraryViewSource();
  // 두 경고는 늦은 출발 경고와 같은 모양이고, 안내들 가운데 맨 앞이다.
  const order = ['anchor-time-warning', 'boundary-route-warning', 'end-time-warning', 'shared-notice', 'transit-notice'].map(id => view.indexOf(`id="${id}"`));
  assert.deepEqual([...order].sort((a, b) => a - b), order);
  assert.match(view, /id="anchor-time-warning" class="end-time-warning" role="alert"/);
  assert.match(view, /id="boundary-route-warning" class="end-time-warning" role="alert"/);
  const carousel = readFileSync(new URL('../src/domains/itinerary/ui/phone-stop-list.js', import.meta.url), 'utf8');
  // 비 소식·메모 불러오기 실패도 경고색 상자(role=alert)라 공유·대중교통 안내보다 앞이다.
  assert.match(carousel, /const WARNINGS = \['#anchor-time-warning', '#boundary-route-warning', '#end-time-warning', '#rain-banner', '\.stop-notes-status'\];/);
  assert.match(carousel, /const NOTICES = \[\.\.\.WARNINGS, '#shared-notice', '#transit-notice'\];/);
  // 경고색은 클래스 하나가 아니라 경고 모양인 안내 모두에서 이어받는다.
  assert.match(carousel, /line\.dataset\.tone = shown\[0\]\?\.matches\(WARNINGS\.join\(\)\) \? 'warn' : '';/);
  assert.match(css, /\.rain-banner, \.stop-notes-status \{[^}]*background: var\(--cp-warn-bg\); border: 1px solid var\(--cp-warn\)/);
  assert.match(css, /:host\(\[mobile-summary\]\) \.notice-line\[data-tone="warn"\]:not\(\[hidden\]\) \{ color: var\(--cp-warn\); background: var\(--cp-warn-bg\); border-color: var\(--cp-warn\); \}/);
  // 데스크톱 안내처럼 ⓘ 로 시작한다. 끝의 ▾ 는 고르는 칸처럼 보여 뺀다.
  assert.match(view, /<span class="notice-line-icon" aria-hidden="true">ⓘ<\/span>/);
  assert.doesNotMatch(css, /\.notice-line[^{}]*::after/);
  // 접힌 한 줄에서도 결론이 먼저 읽힌다.
  const notices = readFileSync(new URL('../src/domains/itinerary/ui/itinerary-notices.js', import.meta.url), 'utf8');
  assert.match(notices, /t\(status === 'none' \? 'transitEstimateAll' : 'transitEstimatePartial'\)/);
  assert.doesNotMatch(notices, /AI 추정치/);
  assert.match(tFor('transitEstimateAll', 'ko'), /^대중교통 시간은 AI 추정치예요\./);
  assert.match(tFor('transitEstimatePartial', 'ko'), /^대중교통 시간 일부는 AI 추정치예요\. .*\{0\}.*\{1\}/);
  assert.match(tFor('transitEstimateAll', 'en'), /^Transit times are AI estimates\./);
  assert.match(tFor('transitEstimatePartial', 'en'), /^Some transit times are AI estimates\. .*\{1\}.*\{0\}/);
});

test('휴대폰 목록의 자세히는 카드 오른쪽 끝 44px 세로 띠의 › 이고, 이동 줄은 채움 없는 글자 버튼이다', () => {
  // 카드 아래 버튼 줄(카드마다 약 48px)이 아니라 카드 높이를 그대로 쓰는 오른쪽 띠다. 글은 띠 밑으로 들어가지 않는다.
  const detail = block(':host([mobile-summary]) #timeline-container .card-detail-btn {');
  assert.match(detail, /position:\s*absolute;\s*top:\s*0;\s*right:\s*0;\s*bottom:\s*0;/);
  assert.match(detail, /width:\s*44px/);
  assert.match(detail, /color:\s*var\(--cp-ink-2\)/);
  assert.match(detail, /background:\s*transparent/);
  assert.match(detail, /border:\s*1px solid transparent/);
  assert.match(block(':host([mobile-summary]) #timeline-container .schedule-card {'), /padding:\s*0\.8rem 44px 0\.8rem 1rem;/);
  assert.match(css, /@media \(hover: hover\) \{ :host\(\[mobile-summary\]\) #timeline-container \.card-detail-btn:hover \{ background: var\(--cp-sunken\); \} \}/);
  // 띠 안쪽 링: 카드의 잉크 테두리(따라가는 카드)와 겹쳐도 보인다.
  assert.match(css, /:host\(\[mobile-summary\]\) #timeline-container \.card-detail-btn:focus-visible \{ outline: 2px solid var\(--cp-ink\); outline-offset: -4px; \}/);
  const leg = block(':host([mobile-summary]) .leg-row {');
  assert.match(leg, /background:\s*transparent/);
  assert.match(leg, /color:\s*var\(--cp-ink-2\)/);
  assert.match(leg, /min-height:\s*44px/);
  assert.match(css, /:host\(\[mobile-summary\]\) \.leg-row:focus-visible \{ outline: 2px solid var\(--cp-ink\);/);
});

test('일차 탭은 한 줄이고, 날짜는 고른 탭과 오늘 탭에만 보이며 나머지는 낭독기만 읽는다', () => {
  assert.match(block('.day-tab-btn {'), /display:\s*inline-flex;\s*align-items:\s*center;\s*gap:\s*0\.4rem;/);
  // 숨긴 날짜의 기준 상자: 없으면 :host 가 기준이 되어 넘친 탭의 날짜가 탭 줄 밖에서 일정 칸을 넓힌다.
  assert.match(block('.day-tab-btn {'), /position:\s*relative;/);
  assert.doesNotMatch(block('.day-tab-btn .tab-date {'), /display:\s*block/);
  // 숨기되 display:none 이 아니다: 낭독기는 '2일차 · 09.28' 을 읽는다.
  const hidden = block('.day-tab-btn:not(.active):not([data-today]) .tab-date {');
  assert.match(hidden, /position:\s*absolute;\s*width:\s*1px;\s*height:\s*1px;\s*overflow:\s*hidden;\s*clip:\s*rect\(0 0 0 0\);/);
  assert.doesNotMatch(hidden, /display:\s*none/);
});

test('휴대폰 목록의 굵기: 시각 칸은 보통, 메모 알약은 600, 누르는 이동 줄은 600 으로 굵기 위계를 둔다', () => {
  // 장소 이름보다 시각이 먼저 눈에 들어오지 않게 보통 굵기다. 500 은 일부 안드로이드 기기 글꼴이 400 과 똑같이 그린다.
  assert.match(block(':host([mobile-summary]) #timeline-container .time-badge {'), /font-weight:\s*400;/);
  assert.match(block(':host([mobile-summary]) #timeline-container .stop-note-label:not([hidden]) {'), /font-weight:\s*600;/);
  // 이동 줄은 지도를 여는 버튼이라 설명 글처럼 보이지 않게 그대로 600.
  assert.match(block(':host([mobile-summary]) .leg-row {'), /font-weight:\s*600;/);
  // 데스크톱은 바꾸지 않는다.
  assert.match(block('.time-badge {'), /font-weight:\s*600;/);
  assert.match(block('.stop-note-label {'), /font-weight:\s*700;/);
});

test('휴대폰 목록: 왼쪽 시각 칸과 흰 카드의 세로 목록, 데스크톱 구간 상자 대신 이동 줄', () => {
  // 한 칸 그리드: 일정 이름과 날짜 → 날짜 탭 → 안내 한 줄 → 목록 → 나머지 버튼. 넘기기 칸은 없다.
  // 줄바꿈 flex: 항목은 한 줄 전체이고(줄어들 수 있다), 목록 아래 알약 버튼만 제 폭으로 나란히 선다.
  assert.match(block(':host([mobile-summary]) #results-content {'), /display:\s*flex;\s*flex-wrap:\s*wrap;\s*align-items:\s*flex-start;/);
  assert.match(css, /:host\(\[mobile-summary\]\) #results-content > \*, :host\(\[mobile-summary\]:not\(\[edit-mode\]\)\) #edit-bar > \* \{ flex: 1 1 100%; min-width: 0; \}/);
  assert.match(css, /:host\(\[mobile-summary\]\) #results-content > \* \{ order: 5; \}/);
  assert.match(css, /:host\(\[mobile-summary\]\) #results-content > #day-title-header \{ order: -2; \}/);
  // 제목은 시트 손잡이 막대(시트 위 5~11px) 바로 밑에서 시작하고 아래 여백도 좁다: 첫 화면에 방문지가 더 들어온다.
  assert.match(css, /:host\(\[mobile-summary\]\) #day-title-header \{ margin-bottom: 0\.5rem; padding: 1rem 0 0; \}/);
  // 제목은 저장 이름(100자까지)이라 띄어쓰기 없는 긴 이름도 320px 안에서 줄을 바꾼다.
  assert.match(css, /\.trip-title \{[^}]*overflow-wrap: anywhere;/);
  // 한국어는 낱말 안에서 끊지 않는다. 320px 에서 '1박 2일'이 '1박 2'와 '일'로 갈렸다.
  assert.match(css, /\.trip-title \{[^}]*word-break: keep-all;/);
  assert.match(css, /:host\(\[mobile-summary\]\) #results-content > #day-tabs-container \{ order: 0; \}/);
  // 편집 중의 되돌리기·저장 줄은 일정 이름보다도 위다.
  assert.match(css, /:host\(\[mobile-summary\]\[edit-mode\]\) #results-content > #edit-bar \{ order: -3; \}/);
  assert.match(css, /:host\(\[mobile-summary\]\) #timeline-container > \.timeline-item \{ flex-direction: row; gap: 0\.5rem; \}/);
  const time = block(':host([mobile-summary]) #timeline-container .time-badge {');
  assert.match(time, /width:\s*3rem/);
  assert.match(time, /color:\s*var\(--cp-ink-2\)/);
  assert.match(time, /font-variant-numeric:\s*tabular-nums/);
  assert.match(css, /:host\(\[mobile-summary\]\) \.timeline > \.transit-info \{ display: none; \}/);
  assert.doesNotMatch(css, /card-nav|card-row|card-next-leg|sheet-list/);
});

test('휴대폰 목록: 따라가는 카드 표시, 손잡이 아래 멈춤, 터치에 남지 않는 hover, 떠 있는 줄이 비킨 자리', () => {
  // 지도가 따라가는 카드는 잉크 테두리다(예약 보라도 그림자도 아니다).
  assert.match(css, /:host\(\[mobile-summary\]\) #timeline-container > \.timeline-item\[aria-current\] \.schedule-card \{ outline: 2px solid var\(--cp-ink\); outline-offset: -2px; \}/);
  assert.match(css, /:host\(\[mobile-summary\]\) #timeline-container > \.timeline-item \{ scroll-margin-top: 3rem; \}/);
  // 터치 기기는 누른 뒤에도 :hover 가 남는다. 회색 채움은 hover 가 있는 기기에서만.
  assert.doesNotMatch(css.replace(/@media \(hover: hover\) \{[^{}]*\{[^}]*\} \}/g, ''), /\.(leg-row|rebuild-btn):hover/);
  assert.match(css, /@media \(hover: hover\) \{ :host\(\[mobile-summary\]\) \.leg-row:hover \{ background: var\(--cp-sunken\); \} \}/);
  assert.match(css, /@media \(hover: hover\) \{ \.rebuild-btn:hover \{ background: var\(--cp-sunken\); \} \}/);
  // 편집 중에는 떠 있는 줄이 숨으니 목록 끝 버튼 줄이 홈 표시줄을 비킨다.
  assert.match(css, /:host\(\[mobile-summary\]\[edit-mode\]\) \.itinerary-actions \{ padding-bottom: calc\(0\.6rem \+ env\(safe-area-inset-bottom, 0px\)\); \}/);
  // 가장 낮은 시트에서는 떠 있는 줄이 날짜 탭을 덮지 않는다.
  assert.match(css, /:host\(\[mobile-summary\]\[sheet-peek\]\) #actions-primary \{ display: none; \}/);
  // 저장한 뒤에는 떠 있는 줄이 물러나고(떠 있으면 카드 오른쪽 › 띠를 덮는다), 다시 만들기는 편집 옆의 글자 버튼이 된다.
  assert.match(css, /:host\(\[mobile-summary\]\) #results\[data-saved\] #actions-primary \{ display: none; \}/);
  assert.match(css, /#rebuild-inline-btn \{ display: none; \}/);
  const inline = block(':host([mobile-summary]:not([edit-mode])) #results[data-saved] #rebuild-inline-btn:not([hidden]) {');
  assert.match(inline, /display:\s*block;/);
  assert.match(inline, /min-height:\s*44px;/);
  // 채우지 않은 글자 버튼이다: 이 줄의 채운 알약은 남은 일정 맞추기·편집이다.
  assert.doesNotMatch(inline, /background:\s*var/);
  // 휴대폰 목록 아래: 비용 한 줄(기본 order 5) → 바꾸는 줄(남은 일정 맞추기·편집·다시 만들기) → 보내는 줄(이미지·링크, #results-content 밖).
  // 바꾸는 줄은 한 순서값이라 DOM 순서(편집 → 남은 일정 맞추기 → 다시 만들기) 그대로 보이고 읽힌다. 읽기 모드의 #edit-bar 는 display: contents 라 그 자식에 직접 준다.
  assert.match(css, /:host\(\[mobile-summary\]\) #edit-bar > \*, :host\(\[mobile-summary\]\) #results-content > :is\(#replan-trip-btn, #recalculate-times-btn, #improve-route-btn, #rebuild-inline-btn\) \{ order: 6; \}/);
  // 저장한 일정은 떠 있는 줄이 숨으므로 목록 끝 보내는 줄이 홈 표시줄을 비킨다.
  assert.match(css, /:host\(\[mobile-summary\]\) #results\[data-saved\] \.itinerary-actions \{ padding-bottom: calc\(0\.75rem \+ env\(safe-area-inset-bottom, 0px\)\); \}/);
  // 목록 아래 편집·남은 일정 맞추기도 이미지·캘린더·공유와 같은 44px 알약이다.
  const pills = css.match(/:host\(\[mobile-summary\]:not\(\[edit-mode\]\)\) #edit-mode-btn, :host\(\[mobile-summary\]\) #results-content > :is\(#replan-trip-btn, #recalculate-times-btn, #improve-route-btn\) \{([^}]*)\}/);
  assert.ok(pills, '편집·남은 일정 맞추기의 알약 규칙이 없다');
  // 편집과 남은 일정 맞추기는 한 줄에 나란히 선다(좁으면 다음 줄로 넘어간다).
  assert.match(pills[1], /flex:\s*0 1 auto;/);
  assert.match(pills[1], /margin:\s*0 0\.5rem 0\.5rem 0;/);
  assert.match(pills[1], /min-height:\s*44px;/);
  assert.match(pills[1], /border-radius:\s*var\(--cp-pill\);/);
});

test('카드 내용: 긴 설명이 카드를 넓히지 않고, 영업시간 주의는 데스크톱에서 보인다', () => {
  // 카드는 줄어들 수 있고, 휴대폰 목록의 카드 칸도 그렇다. 그래야 한 줄 말줄임이 칸 안에서 일어난다.
  assert.match(block('.schedule-card {'), /min-width:\s*0/);
  assert.match(block(':host([mobile-summary]) #timeline-container .schedule-card {'), /flex:\s*1;\s*min-width:\s*0;/);
  // 데스크톱 설명은 줄을 바꿔 다 보인다. 한 줄 말줄임은 휴대폰 목록 카드뿐이다(나머지는 상세 보기).
  assert.doesNotMatch(block('.stop-desc {'), /nowrap/);
  assert.match(block(':host([mobile-summary]) #timeline-container .stop-desc {'), /text-overflow:\s*ellipsis/);
  // 영업 중 문장(공휴일·마지막 주문 주의)을 숨기는 규칙은 휴대폰 목록 카드에만 있다. 데스크톱은 상세 보기가 없다.
  const hidesOpen = css.match(/[^{}]*\.visit-hours:is\(\[data-status="current"\], \[data-status="regular"\]\)[^{]*\{/g) || [];
  assert.ok(hidesOpen.length > 0 && hidesOpen.every(selector => selector.includes(':host([mobile-summary]) #timeline-container')), hidesOpen.join(' | '));
  // 숨겨도 display: none 이 아니라 낭독기에 남는다(칩은 aria-hidden).
  assert.match(css, /:host\(\[mobile-summary\]\) #timeline-container \.schedule-card > :not\([^)]*\.visit-hours,/);
  // 세로로 쌓인 카드에서 메모 알약은 카드 폭으로 늘어나지 않는다.
  assert.match(css, /:host\(\[mobile-summary\]\) #timeline-container \.stop-note-label \{ align-self: flex-start; \}/);
});
