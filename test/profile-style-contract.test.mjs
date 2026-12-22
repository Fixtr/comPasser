import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { profileStyles } from '../src/domains/profile/ui/profile-style.js';
import {
  stripComments, stripSourceComments, assertShadowTokensOnly, assertNoGradients,
  assertNoHardcodedColors, assertNoNamedColors, assertNoRgbaColors,
  assertNoModernColorFunctions, assertSquareRadius, assertNoLegacyTokens,
  assertTouchTargets,
  extractInlineStyles,
} from './helpers/style-contract.mjs';
import { readProfileViewSource } from './helpers/profile-view-sources.mjs';

/**
 * 프로필은 마지막으로 남은 화면이다. 여기까지 옮겨야 style.css 의 옛 변수
 * (`--bg-primary` 계열)를 지울 수 있다.
 */
const css = stripComments(profileStyles);
const tokens = readFileSync(new URL('../src/styles/tokens.css', import.meta.url), 'utf8');
const view = stripSourceComments(readProfileViewSource());
const LABEL = 'profile-style';
const deletionStatusCss = /<style>([\s\S]*?)<\/style>/.exec(stripSourceComments(
  readFileSync(new URL('../src/domains/profile/ui/account-deletion-status-view.js', import.meta.url), 'utf8'),
))[1];

/** 셀렉터가 정확히 그것인 첫 규칙의 본문. */
const rule = (source, selector) => {
  const found = [...source.matchAll(/([^{}]+)\{([^{}]*)\}/g)].find(m => m[1].trim().replace(/\s+/g, ' ') === selector);
  assert.ok(found, `${selector} 규칙을 찾지 못했다`);
  return found[2];
};

test('그림자는 토큰만 쓴다', () => assertShadowTokensOnly(css, LABEL));
test('그라디언트를 쓰지 않는다', () => assertNoGradients(css, LABEL));
test('색은 전부 토큰에서 온다', () => assertNoHardcodedColors(css, LABEL));
test('이름 있는 색을 쓰지 않는다', () => assertNoNamedColors(css, LABEL));
test('캡처가 못 읽는 색 함수를 쓰지 않는다', () => assertNoModernColorFunctions(css, LABEL));
test('라운드는 값이 못박힌 토큰에서 온다', () => {
  assertSquareRadius(css, LABEL, tokens);
  // 템플릿의 <style> 에도 규칙이 있다. 공용 스타일만 보면 거기 적힌 8·10·6px 가 그대로 지나간다.
  assertSquareRadius(view, 'profile-view(source)', tokens);
  assertNoRgbaColors(view, 'profile-view(source)');
});
test('템플릿의 <style> 도 색 토큰만 쓴다', () => {
  // 인라인 style 검사는 <style> 본문을 보지 않는다. 옮긴 규칙(.sidebar, #profile-language)이 여기 있다.
  const styles = [...view.matchAll(/<style>([\s\S]*?)<\/style>/g)].map(m => m[1]).join('\n');
  assert.ok(styles.includes('#profile-language'), '템플릿의 <style> 을 읽지 못했다');
  assertNoHardcodedColors(styles, 'profile-view(<style>)');
  assertNoNamedColors(styles, 'profile-view(<style>)');
  assertShadowTokensOnly(styles, 'profile-view(<style>)');
});
test('옛 토큰을 더 이상 읽지 않는다', () => assertNoLegacyTokens(css, LABEL));

test('반투명 색도 토큰에서 온다', () => {
  // hex 만 막으면 rgba 로 샌다. 이 화면은 모달 가림막·위험 구역 배경·
  // 보라 hover 가 전부 rgba 로 적혀 있었다.
  assertNoRgbaColors(css, LABEL);
  assert.ok(tokens.includes('--cp-scrim'), '가림막 토큰이 없다');
  assert.match(css, /\.modal-overlay[\s\S]{0,200}--cp-scrim/, '가림막이 토큰을 읽어야 한다');
});

test('카드는 선 없는 흰 카드이고 일정 카드는 회색 지면 위에 바로 놓인다', () => {
  // 회색 지면 위의 흰 카드는 면의 대비로 구분된다. 템플릿이 뒤에서 테두리나 모서리를
  // 다시 정하면 공용 스타일이 조용히 덮이므로 템플릿에는 .card 규칙이 없어야 한다.
  const card = rule(css, '.card');
  assert.match(card, /background:\s*var\(--cp-surface\)/);
  assert.match(card, /border-radius:\s*var\(--cp-radius-card\)/);
  assert.doesNotMatch(card, /\bborder(?:-width|-style)?\s*:/, '카드에 테두리가 남아 있다');
  assert.doesNotMatch(view, /\.card\s*\{/, '템플릿이 카드 모양을 다시 정한다');

  // 일정 카드는 흰 카드로 회색 지면 위에 바로 놓인다. 감싸던 카드는 투명해져 카드 안의 카드가 없다.
  const trip = rule(css, '.trip-card');
  assert.match(trip, /background:\s*var\(--cp-surface\)/);
  assert.match(trip, /border-radius:\s*var\(--cp-radius-card\)/);
  assert.match(rule(css, '#trips > .card'), /background:\s*transparent/);
  assert.match(rule(css, '#trips > .card > .card-header'), /border-bottom-color:\s*transparent/);
  assert.doesNotMatch(trip, /\bborder(?:-width|-style)?\s*:/, '일정 줄에 테두리가 남아 있다');
  assert.doesNotMatch(css + view, /\.trip-card:hover|\.trip-card\s*\{[^}]*\bborder(?:-color)?\s*:/, '없는 테두리를 건드리는 규칙이 남아 있다');

  // 메뉴 묶음은 14px 버튼을 4px 안쪽에 담는다. 바깥이 18px 이어야 두 곡선이 나란하다.
  assert.match(rule(view, '.sidebar'), /border-radius:\s*var\(--cp-radius-card\)/);
});

test('위험은 머리띠와 위쪽 굵은 선으로 알린다', () => {
  // 카드 둘레의 빨간 선은 원래도 보이지 않았다(템플릿이 덮었다). 신호는 머리띠가 맡는다.
  assert.match(rule(css, '.danger-header'), /background-color:\s*var\(--cp-danger-bg\)/);
  assert.doesNotMatch(css, /\.danger-section\s*\{/, '적용되지 않는 규칙이 남아 있다');
  // 창은 가림막 위에 떠 있어 둘레 선이 필요 없다. 위쪽 굵은 선은 "되돌릴 수 없다"는 표시라 남긴다.
  const modal = rule(css, '.modal-content');
  assert.match(modal, /border-top:\s*3px solid var\(--cp-danger\)/);
  assert.doesNotMatch(modal, /--cp-rule/, '창에 둘레 선이 남아 있다');
  assert.match(modal, /border-radius:\s*var\(--cp-radius-card\)/);
});

test('입력칸·주 버튼·위험 버튼만 선을 두르고, 보조 버튼은 선 없는 회색 채움이다', () => {
  // 선은 투명 1px 로 남는다: 크기가 그대로고 고대비 모드에서 윤곽이 된다.
  const BORDER = colour => new RegExp(`\\bborder:\\s*(?:var\\(--cp-hair\\)|1px) solid ${colour}`);
  for (const selector of [
    '.inline-input', '.rename-input', '.btn-rename-save', '.btn-view', '.btn-delete-trip',
    '.btn-danger-trigger', '.duplicate-field input', '.btn-modal-confirm',
    '.public-course-editor input[type="text"], .public-course-editor input[type="url"], .public-course-editor textarea',
    '.public-course-options select, .public-course-options input[type=date]',
  ]) {
    const body = rule(css, selector);
    // 색까지 본다. 선이 투명하면 흰 카드 위의 흰 입력칸은 경계가 없다(3:1).
    assert.match(body, BORDER('var\\(--cp-(?:rule|ink|brand|danger)\\)'), `${selector} 의 테두리`);
    assert.match(body, /border-radius:\s*var\(--cp-radius-control\)/, `${selector} 의 모서리`);
  }
  // 보조 버튼: 흰 카드 위에서는 --cp-sunken, 눌린 회색 메뉴 묶음 안에서는 흰 바탕이다.
  for (const [selector, fillSelector, fill] of [
    ['.btn-back-home', '.btn-back-home', 'surface'],
    ['.nav-item', '.nav-item', 'transparent'],
    ['.btn-rename', '.btn-rename', 'transparent'],
    ['.btn-save, .btn-cancel, .btn-edit-inline', '.btn-cancel, .btn-edit-inline', 'sunken'],
    ['.btn-rename-cancel', '.btn-rename-cancel', 'sunken'],
    ['.btn-duplicate', '.btn-duplicate', 'sunken'],
    ['.btn-modal-cancel', '.btn-modal-cancel', 'sunken'],
    ['.public-course-editor button, .btn-public-course', '.public-course-editor button, .btn-public-course', 'sunken'],
  ]) {
    const body = rule(css, selector);
    assert.match(body, BORDER('transparent'), `${selector} 의 테두리`);
    assert.match(body, /border-radius:\s*var\(--cp-radius-control\)/, `${selector} 의 모서리`);
    const bg = fill === 'transparent' ? 'transparent' : `var\\(--cp-${fill}\\)`;
    assert.match(rule(css, fillSelector), new RegExp(`background:\\s*${bg}`), `${selector} 의 바탕`);
  }
  // 묶음 규칙의 선이 투명해져도 주 버튼인 저장은 잉크 선과 잉크 채움을 지킨다.
  assert.match(rule(css, '.btn-save'), /border-color:\s*var\(--cp-brand\)/, '.btn-save 의 테두리');
  assert.match(rule(css, '.btn-save'), /background:\s*var\(--cp-brand\)/, '.btn-save 의 바탕');
  // 누르면 한 단계 짙은 회색이다. 선을 되살려 표시하지 않는다.
  assert.match(rule(css, '.btn-cancel:hover, .btn-cancel:focus-visible, .btn-edit-inline:hover, .btn-edit-inline:focus-visible'), /background:\s*var\(--cp-fill-strong\)/);
  assert.match(rule(css, '.btn-duplicate:not(:disabled):hover, .btn-duplicate:focus-visible, .btn-rename-cancel:hover, .btn-rename-cancel:focus-visible, .btn-modal-cancel:hover, .btn-modal-cancel:focus-visible'), /background:\s*var\(--cp-fill-strong\)/);
  assert.doesNotMatch(css, /:(?:hover|focus-visible)[^{]*\{[^}]*border-color:\s*var\(--cp-rule\)/, '누름 표시가 회색 선을 되살린다');

  // 언어 선택은 입력칸이라 선을 유지한다(WCAG 1.4.11).
  const language = rule(view, '#profile-language');
  assert.match(language, /border:\s*1px solid var\(--cp-rule\)/, '#profile-language 의 테두리');
  assert.match(language, /border-radius:\s*var\(--cp-radius-control\)/, '#profile-language 의 모서리');

  // 일정 버튼 줄: 크기만 정하는 규칙이 색을 정하면 .btn-view(잉크)·.btn-delete-trip(위험색)을 덮는다.
  assert.doesNotMatch(rule(view, '.trip-actions button'), /\b(?:border|color|background)\s*:/, '.trip-actions button 이 색을 정한다');
  const actions = rule(view, ':where(.trip-actions button)');
  assert.match(actions, BORDER('transparent'), ':where(.trip-actions button) 의 테두리');
  assert.match(actions, /background:\s*var\(--cp-sunken\)/, ':where(.trip-actions button) 의 바탕');
  assert.match(actions, /border-radius:\s*var\(--cp-radius-control\)/, ':where(.trip-actions button) 의 모서리');
  assert.doesNotMatch(view, /(?:^|[}\s])\.trip-actions \.?\w*[^{]*\{[^}]*\b(?:background|color)\s*:/, '특이도 높은 일정 버튼 색 규칙이 남아 있다');
  assert.match(rule(css, '.btn-view'), /background:\s*var\(--cp-brand\)/);
  assert.match(rule(css, '.btn-delete-trip'), /color:\s*var\(--cp-danger\)/);
  // 상태 상자는 카드 안의 작은 판이다. 선이 아니라 회색 면으로 구분한다.
  const status = rule(css, '#account-deletion-status:not(:empty)');
  assert.match(status, /border-radius:\s*var\(--cp-radius\)/);
  assert.match(status, BORDER('transparent'));
  assert.match(status, /background:\s*var\(--cp-sunken\)/);
});

test('탈퇴 진행 화면도 같은 규칙을 따른다', () => {
  const label = 'account-deletion-status-view';
  assertShadowTokensOnly(deletionStatusCss, label);
  assertNoGradients(deletionStatusCss, label);
  assertNoHardcodedColors(deletionStatusCss, label);
  assertNoNamedColors(deletionStatusCss, label);
  assertNoRgbaColors(deletionStatusCss, label);
  assertNoModernColorFunctions(deletionStatusCss, label);
  assertNoLegacyTokens(deletionStatusCss, label);
  assertSquareRadius(deletionStatusCss, label, tokens);
  const card = rule(deletionStatusCss, '.card');
  assert.match(card, /background:\s*var\(--cp-surface\)/);
  assert.match(card, /border-radius:\s*var\(--cp-radius-card\)/);
  assert.doesNotMatch(card, /\bborder(?:-width|-style)?\s*:/, '카드에 테두리가 남아 있다');
});

test('프로필은 유리를 쓰지 않는다', () => {
  // backdrop-filter 는 결과 화면의 두 자리에만 허용된다(test/glass-contract.test.mjs). 가림막은 --cp-scrim 만으로 충분하다.
  assert.doesNotMatch(css, /backdrop-filter/, 'backdrop-filter 가 남아 있다');
});

test('터치 기기에서 누르는 것들이 44px 이상이다', () => {
  assertTouchTargets(css, LABEL, [
    '.nav-item', '.btn-save', '.btn-cancel', '.btn-edit-inline',
    '.btn-view', '.btn-delete-trip', '.btn-rename', '.inline-input',
  ]);
});

test('선택된 메뉴는 색이 아니라 반전으로 표시한다', () => {
  // 앱 전체에서 "지금 보고 있는 것"은 잉크 반전이다(일차 탭, 선호 카드,
  // 날짜 칩). 여기만 보라 배경을 쓰면 같은 뜻에 표기가 둘이 된다.
  assert.match(css, /\.nav-item\.active[^}]*background:\s*var\(--cp-brand\)/,
    '활성 메뉴가 잉크 배경으로 반전되어야 한다');
});

test('일정 제목이 지도 색을 쓰지 않는다', () => {
  // .trip-title 이 --accent-primary(보라)였다. 보라는 "고정 일정"의 색이다.
  assert.doesNotMatch(css, /\.trip-title\s*\{[^}]*--cp-anchor/, '일정 제목에 앵커 색을 쓰고 있다');
});

test('장식 이모지를 쓰지 않는다', () => {
  // 사이드바 아이콘(👤 🗺️ 🛡️)과 버튼 라벨(💾 ❌ 📱 ✏️)이 이모지였다.
  const emoji = view.match(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}]/gu) || [];
  assert.deepEqual(emoji, [], `이모지가 남아 있다: ${[...new Set(emoji)].join(' ')}`);
  assert.match(view, /icons\.\w+/, '공용 아이콘 세트를 써야 한다');
});

test('프로필 파일의 인라인 스타일에도 옛 색이 없다', () => {
  const inline = extractInlineStyles(view);
  assertNoHardcodedColors(inline, 'profile-view(inline)');
  assertNoNamedColors(inline, 'profile-view(inline)');
  assertNoRgbaColors(inline, 'profile-view(inline)');
  assertNoModernColorFunctions(inline, 'profile-view(inline)');
  assertNoLegacyTokens(inline, 'profile-view(inline)');
  assertSquareRadius(inline, 'profile-view(inline)', tokens);
});

test('프로필 카드 규칙은 하나뿐이라 뒤 규칙이 테두리나 8px 를 되살리지 못한다', () => {
  const cards = [...css.matchAll(/([^{}]+)\{/g)].filter(m => m[1].trim() === '.card');
  assert.equal(cards.length, 1);
});

test('저장일은 본문 글꼴이다 (고정폭 글꼴은 탑승권에만 남는다)', () => {
  assert.doesNotMatch(rule(css, '.trip-date'), /font-family/);
});
