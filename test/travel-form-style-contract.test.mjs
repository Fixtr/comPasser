import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { travelFormStyles } from '../src/domains/planner/ui/travel-form-style.js';
import {
  stripComments, stripSourceComments, assertShadowTokensOnly, assertNoGradients, assertNoHardcodedColors,
  assertNoModernColorFunctions, assertSquareRadius, assertNoLegacyTokens, assertTouchTargets,
  assertNativeControlScheme, assertNoRgbaColors, assertNoNamedColors,
  extractInlineStyles,
} from './helpers/style-contract.mjs';

/**
 * 여행 폼은 사용자가 가장 오래 머무는 화면이고 결과 화면 바로 앞이다.
 * 둘이 이어져 보여야 하므로 같은 계약을 적용한다.
 */
const css = stripComments(travelFormStyles);
const tokens = readFileSync(new URL('../src/styles/tokens.css', import.meta.url), 'utf8');
const LABEL = 'travel-form-style';

test('그림자는 토큰만 쓴다', () => assertShadowTokensOnly(css, LABEL));
test('그라디언트를 쓰지 않는다', () => assertNoGradients(css, LABEL));
test('색은 전부 토큰에서 온다', () => assertNoHardcodedColors(css, LABEL));
test('캡처가 못 읽는 색 함수를 쓰지 않는다', () => assertNoModernColorFunctions(css, LABEL));
test('라운드는 값이 못박힌 토큰에서 온다', () => assertSquareRadius(css, LABEL, tokens));
// 가림막의 폴백 한 곳만 rgba 를 적는다. 아래 대화상자 테스트가 그 값을 토큰과 묶는다.
const SCRIM = /--cp-scrim:\s*(rgba\([^)]*\));/.exec(tokens)[1];
test('반투명 색도 토큰에서 온다', () => assertNoRgbaColors(css.replace(`var(--cp-scrim, ${SCRIM})`, ''), LABEL));
test('옛 토큰을 더 이상 읽지 않는다', () => assertNoLegacyTokens(css, LABEL));

test('터치 기기에서 입력과 버튼이 44px 이상이다', () => {
  // 폼은 입력이 많아 오탭 비용이 크다. 날짜·시간 입력이 특히 그렇다.
  // 클래스 이름은 travel-form.js 가 실제로 붙이는 것과 같아야 한다.
  assertTouchTargets(css, LABEL, ['input', '.primary-btn', '.remove-btn', '.link-btn', 'summary']);
});

test('시간·날짜 입력의 기본 아이콘은 라이트로 고정된다', () => {
  // 이 화면은 앱에서 네이티브 입력(time/date/select)이 가장 많은 곳이라
  // OS 다크를 따라가면 여기서 제일 먼저 티가 난다.
  assertNativeControlScheme(tokens);
});

test('고정 일정 입력은 결과 화면과 같은 색 어휘를 쓴다', () => {
  // 결과 화면에서 고정 일정의 신호를 "왼쪽 띠 하나"로 정했다.
  // 입력 단계에서 다른 표기를 쓰면 사용자가 같은 개념을 두 번 배워야 한다.
  assert.match(css, /\.anchor-item[\s\S]*?--cp-anchor/, '앵커 항목이 지도 핀과 같은 토큰을 써야 한다');
});

/**
 * 스타일 파일만 지키면 반쪽이다. travel-form.js 안의 인라인 style 속성이
 * 옛 색을 그대로 들고 있으면 화면에는 여전히 보라 그라디언트가 남는다.
 * 실제로 이 파일에는 oklch 테두리, 하드코딩 hex, 그라디언트 배지가 있었다.
 */
const logic = stripSourceComments(
  // The form is split across sibling files; the contract covers all of them.
  ['travel-form.js', 'travel-form-template.js', 'travel-form-populate.js', 'travel-form-submit.js', 'travel-form-events.js']
    .map(name => readFileSync(new URL(`../src/domains/planner/ui/${name}`, import.meta.url), 'utf8')).join('\n')
);
const inlineStyles = extractInlineStyles(logic);
const logicStyles = [...logic.matchAll(/<style>([\s\S]*?)<\/style>/g)].map(m => m[1]).join('\n');

test('폼 로직 파일의 인라인 스타일에도 옛 색이 없다', () => {
  assertNoModernColorFunctions(inlineStyles, `${LABEL}(inline)`);
  assertNoHardcodedColors(inlineStyles, `${LABEL}(inline)`);
  assertNoGradients(inlineStyles, `${LABEL}(inline)`);
  assertNoLegacyTokens(inlineStyles, `${LABEL}(inline)`);
});

test('폼 로직 파일의 <style> 도 라운드 토큰과 색 토큰만 쓴다', () => {
  // 템플릿의 <style> 에 10px·8px·6px 가 남아 있었다. 스타일 파일만 보던 동안에는 걸리지 않았다.
  assertSquareRadius(logic, `${LABEL}(logic)`, tokens);
  assertNoRgbaColors(logic, `${LABEL}(logic)`);
  // 인라인 style 검사는 <style> 본문을 보지 않는다. 옮긴 규칙(handoff 카드, 검토 버튼)이 여기 있다.
  assert.ok(logicStyles.includes('#review-panel button'), '템플릿의 <style> 을 읽지 못했다');
  assertNoHardcodedColors(logicStyles, `${LABEL}(<style>)`);
  assertNoNamedColors(logicStyles, `${LABEL}(<style>)`);
  assertShadowTokensOnly(logicStyles, `${LABEL}(<style>)`);
});

/**
 * 줄 맨 앞에서 그 선택자로 시작하는 첫 규칙의 본문. 선택자는 정규식 조각으로 받는다(줄바꿈이 낀 목록 때문).
 * 줄 맨 앞만 보는 이유: `#stay-dialog .secondary-btn` 처럼 크기만 고치는 규칙이 먼저 나온다.
 */
const body = (source, selector) => {
  const m = new RegExp(`(?:^|\\n)[ \\t]*${selector}\\s*\\{([^}]*)\\}`).exec(source);
  assert.ok(m, `${selector} 규칙이 있어야 한다`);
  return m[1];
};
/** `border:` 단축 속성만 본다. border-left·border-radius·border-color 는 따로다. */
const BORDER = /(?:^|[;\s])border\s*:/;

test('카드는 회색 지면 위의 선 없는 흰 카드다', () => {
  // 선이 없으니 지면과의 명도 차와 모서리가 카드의 윤곽이다. 색이나 모서리가 빠지면 카드가 사라진다.
  for (const [source, selector] of [[css, ':host'], [logic, ':host\\(\\[handoff-flow\\]\\) \\.form-section, \\.review-sections']]) {
    const rule = body(source, selector);
    assert.match(rule, /background:\s*var\(--cp-surface\)/, selector);
    assert.match(rule, /border-radius:\s*var\(--cp-radius-card\)/, selector);
    assert.doesNotMatch(rule, BORDER, selector);
  }
});

test('입력칸·주 버튼·점선 추가 버튼은 테두리와 14px 모서리를 갖는다', () => {
  // 흰 카드 위의 흰 입력칸은 테두리가 유일한 경계다(3:1, test/rule-contrast.test.mjs).
  for (const [source, selector] of [[css, 'input,\\s*select'], [css, '\\.primary-btn'], [css, '\\.secondary-btn'],
    [css, 'gmp-place-autocomplete,\\s*gmp-basic-place-autocomplete']]) {
    const rule = body(source, selector);
    assert.match(rule, /border:\s*(?:var\(--cp-hair\)|1px) (?:solid|dashed) var\(--cp-(?:rule|ink|brand)\)/, selector);
    assert.match(rule, /border-radius:\s*var\(--cp-radius-control\)/, selector);
  }
  // 보조 버튼·칩·토글은 선 없이 회색 채움이다. 투명 테두리는 크기를 지키고 고대비 모드에서 윤곽이 된다.
  for (const [source, selector] of [[logic, '#review-panel button'], [css, '\\.pref-chip'], [css, '\\.toggle-switch']]) {
    const rule = body(source, selector);
    assert.match(rule, /border:\s*(?:var\(--cp-hair\)|1px) solid transparent/, selector);
    assert.match(rule, /background:\s*var\(--cp-(?:sunken|brand-soft)\)/, selector);
  }
  assert.match(body(logic, '#review-panel button'), /border-radius:\s*var\(--cp-radius-control\)/);
  const modes = body(css, '\\.discovery-modes \\.secondary-btn');
  assert.match(modes, /border-color:\s*transparent/);
  assert.match(modes, /background:\s*var\(--cp-sunken\)/);
  // 회색 판 위의 장소 검색 결과는 흰 채움으로 바꿔 판에 묻히지 않는다.
  assert.match(body(css, '\\.anchor-item place-more-search'), /--place-result-fill:\s*var\(--cp-surface\)/);
  // 템플릿의 <style> 은 공용 스타일 뒤에 온다. 여기서 8px 를 다시 주면 위의 14px 가 조용히 덮인다.
  // 카드 안의 판(.trip-stay)도 14px 이상이라 8px 는 쓰지 않는다(디자인 리뷰 32).
  assert.equal(logicStyles.split('var(--cp-radius)').length - 1, 0);
});

test('카드 안의 판은 선 없는 눌린 회색이다', () => {
  // 흰 카드 안에 있어 눌린 회색이 경계다. 채움이 빠지면 판이 카드에 묻힌다.
  for (const [source, selector] of [[css, '\\.anchor-item'], [css, '\\.flight-entry'], [css, '\\.daily-time-row'], [logic, '\\.trip-stay']]) {
    const rule = body(source, selector);
    assert.match(rule, /background:\s*var\(--cp-(?:sunken|brand-soft)\)/, selector);
    assert.match(rule, /border-radius:\s*var\(--cp-radius-control\)/, selector);
    assert.doesNotMatch(rule, BORDER, selector);
  }
});

test('카드를 담는 대화상자는 지면색이고, 뜬 상자라 테두리를 남긴다', () => {
  // 안에 흰 카드가 놓이므로 지면색이다. 그림자가 없으니 테두리가 상자의 윤곽이다.
  const dialog = body(css, '#discovery-dialog, #stay-dialog');
  assert.match(dialog, /background:\s*var\(--cp-paper\)/);
  assert.match(dialog, /border:\s*var\(--cp-hair\) solid var\(--cp-rule\)/);
  assert.match(dialog, /border-radius:\s*var\(--cp-radius-card\)/);
  // ::backdrop 은 옛 엔진(Safari 17.4·Chrome 122 전)에서 변수를 상속하지 못한다. 폴백이 없으면 가림막이
  // 투명해져 같은 지면색인 상자가 뒤 화면에 묻힌다. 폴백은 토큰과 같은 값이어야 한다.
  assert.ok(body(css, '#discovery-dialog::backdrop, #stay-dialog::backdrop').includes(`background: var(--cp-scrim, ${SCRIM});`));
});

test('스크롤할 때 입력창이 상단 메뉴 위로 올라오지 않는다', () => {
  const shell = readFileSync(new URL('../src/prototype/ionic-shell.css', import.meta.url), 'utf8');
  const navZ = Number(shell.match(/\.ionic-page-nav\s*\{[^}]*z-index:\s*(\d+)/)[1]);
  const formZ = [...css.matchAll(/z-index:\s*(\d+)/g)].map((m) => Number(m[1]));
  assert.ok(formZ.length > 0);
  assert.ok(formZ.every((z) => z < navZ), `상단 메뉴 ${navZ}, 폼 ${formZ}`);
});

test('결과 시트는 끝까지 올려도 상태 표시줄 아래에서 멈춘다', () => {
  // 100% 면 손잡이와 언어 버튼이 상태 표시줄과 겹치고 손잡이를 누를 수 없다.
  const shell = readFileSync(new URL('../src/prototype/ionic-shell.css', import.meta.url), 'utf8');
  assert.match(shell, /\.ionic-result-sheet \{[^}]*--height: calc\(100% - env\(safe-area-inset-top, 0px\)\)/);
});

const { travelFormTemplate } = await import('../src/domains/planner/ui/travel-form-template.js');
const { preferenceStyles } = await import('../src/domains/planner/ui/preference-style.js');
const handoffHtml = travelFormTemplate({ hasAttribute: name => name === 'handoff-flow' });

test('화면 전환이 초점을 준 제목에는 파란 사각형을 그리지 않는다', () => {
  // focusHeading 이 tabindex=-1 을 붙여 초점을 준다. 기본 outline 이 제목 덩어리 전체를 감쌌다.
  for (const [source, label] of [[css, LABEL], [stripComments(preferenceStyles), 'preference-style']]) {
    assert.match(source, /h1\[tabindex="-1"\]:focus,\s*h2\[tabindex="-1"\]:focus\s*\{\s*outline:\s*none;?\s*\}/, label);
  }
});

test('상세 단계 제목 h1 에는 제목 글자만 있다', () => {
  // 칩과 링크가 h1 안에 있으면 초점 테두리와 스크린리더 제목이 그것까지 다 품는다.
  const h1 = /<h1[^>]*>([\s\S]*?)<\/h1>/.exec(handoffHtml);
  assert.ok(h1, 'h1 이 있어야 한다');
  assert.doesNotMatch(h1[1], /</, h1[1]);
  const after = handoffHtml.slice(h1.index + h1[0].length);
  for (const id of ['preference-chips-container', 'reselect-date-btn', 'reselect-preference-btn', 'reset-btn']) {
    assert.ok(after.includes(`id="${id}"`), `${id} 는 h1 바로 뒤 형제로 남는다`);
  }
});

test('좁은 폭에서는 시간 칸이 한 줄에 하나씩, 링크 줄은 줄 간격 없이 감싼다', () => {
  // 320px 에서 두 칸이면 '09:00 A' 처럼 오전/오후가 잘렸다. 390px 폰의 컨테이너(호스트)는 358px 이다.
  assert.doesNotMatch(body(css, ':host\\(\\[handoff-flow\\]\\) \\.time-settings'), /grid-template-columns/);
  const wide = /@container \(min-width: 340px\) \{([\s\S]*?)\n {8}\}/.exec(css);
  assert.ok(wide, '340px 이상에서만 두 칸이어야 한다');
  assert.match(wide[1], /:host\(\[handoff-flow\]\) \.time-settings \{[^}]*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
  assert.match(wide[1], /:host\(\[handoff-flow\]\) \.global-time-input \{[^}]*grid-row: 2/);
  assert.match(body(css, '\\.section-head-actions'), /row-gap:\s*0/);
});

test('상세 단계의 여행지는 한 줄 요약이고, 날짜는 날짜 칩 한 곳에만 보인다', () => {
  // 읽기 전용 회색 칸은 꺼진 입력처럼 보였고, 날짜 두 칸은 바로 위 날짜 칩을 되풀이했다.
  assert.doesNotMatch(handoffHtml, /<input id="trip-destination"/);
  assert.match(handoffHtml, /<span data-i18n="flowDestination"><\/span> · <strong id="trip-destination"><\/strong>/);
  assert.ok(handoffHtml.includes('id="change-trip-destination"'));
  assert.doesNotMatch(handoffHtml, /trip-end-date/);
  // getFormData 는 읽기 전용 표시를 보고 초안의 날짜 배열을 쓴다. 그래서 칸은 남기고 숨긴다.
  assert.ok(handoffHtml.includes('id="schedule-date"'));
  assert.match(logicStyles, /:host\(\[handoff-flow\]\) \.trip-date-field \{ display: none; \}/);
  assert.match(handoffHtml, /class="form-group trip-date-field">\s*<label for="schedule-date"/);
  assert.doesNotMatch(css, /input\[readonly\]/);
});
