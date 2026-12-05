import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { preferenceStyles } from '../src/domains/planner/ui/preference-style.js';
import {
  stripComments, stripSourceComments, assertNoShadows, assertNoGradients, assertNoHardcodedColors,
  assertNoModernColorFunctions, assertNoNamedColors, assertSquareRadius,
  assertNoLegacyTokens, assertTouchTargets, assertHostBoxSizing,
  extractInlineStyles,
} from './helpers/style-contract.mjs';

/**
 * 선호 선택은 사용자가 앱에서 처음 무언가를 "고르는" 화면이다.
 * 여기서 배운 표기(고른 것이 어떻게 보이는가)가 폼의 앵커, 결과 화면의
 * 일차 탭까지 이어지므로 같은 계약을 적용한다.
 */
const css = stripComments(preferenceStyles);
const tokens = readFileSync(new URL('../src/styles/tokens.css', import.meta.url), 'utf8');
const LABEL = 'preference-style';

test('그림자를 쓰지 않는다', () => assertNoShadows(css, LABEL));
test('그라디언트를 쓰지 않는다', () => assertNoGradients(css, LABEL));
test('색은 전부 토큰에서 온다', () => assertNoHardcodedColors(css, LABEL));
test('이름 있는 색을 쓰지 않는다', () => assertNoNamedColors(css, LABEL));
test('캡처가 못 읽는 색 함수를 쓰지 않는다', () => assertNoModernColorFunctions(css, LABEL));
test('라운드는 값이 못박힌 토큰에서 온다', () => assertSquareRadius(css, LABEL, tokens));
test('옛 토큰을 더 이상 읽지 않는다', () => assertNoLegacyTokens(css, LABEL));

test('입력칸·주 버튼은 테두리, 고르는 것과 보조 버튼은 회색 채움이고 모두 14px 모서리를 갖는다', () => {
  // 줄 맨 앞에서 시작하는 규칙만 본다. `.destination-summary .prev-btn` 나 미디어 쿼리 안의 같은 이름은 크기만 고친다.
  const ruleOf = selector => {
    const rule = new RegExp(`\\n {8}${selector} \\{([^}]*)\\}`).exec(css)?.[1];
    assert.ok(rule, `${selector} 규칙이 있어야 한다`);
    return rule;
  };
  // 입력칸은 테두리가 3:1 경계다(WCAG 1.4.11). 주 버튼은 잉크 테두리로 채움과 같은 색이다.
  for (const selector of ['#pace-select', '.next-btn']) {
    assert.match(ruleOf(selector), /border:\s*var\(--cp-hair\) solid var\(--cp-(?:rule|ink)\)/, selector);
    assert.match(ruleOf(selector), /border-radius:\s*var\(--cp-radius-control\)/, selector);
  }
  // 선택 카드·날짜 칩·이전 버튼은 선 없이 회색 채움이다. 투명 테두리는 크기를 지키고 고대비 모드에서 윤곽이 된다.
  for (const selector of ['.preference-card', '.prev-btn', '.date-chip']) {
    assert.match(ruleOf(selector), /border:\s*var\(--cp-hair\) solid transparent/, selector);
    assert.match(ruleOf(selector), /background:\s*var\(--cp-sunken\)/, selector);
  }
  for (const selector of ['.preference-card', '.prev-btn']) {
    assert.match(ruleOf(selector), /border-radius:\s*var\(--cp-radius-control\)/, selector);
  }
  // 이 화면에는 카드 안의 작은 판이 없다. 8px 가 다시 나오면 조작 요소가 옛 모양으로 돌아간 것이다.
  assert.doesNotMatch(css, /var\(--cp-radius\)/);
});

test('호스트가 여백만큼 화면 밖으로 나가지 않는다', () => assertHostBoxSizing(css, LABEL));

test('터치 기기에서 고르는 대상이 44px 이상이다', () => {
  // 이 화면은 통째로 "고르는" 화면이라 탭 대상이 곧 화면 전체다.
  assertTouchTargets(css, LABEL, ['.date-chip', '.preference-card', '.next-btn', '.skip-link']);
});

test('고른 것은 색이 아니라 반전으로 표시한다', () => {
  // 보라로 표시하면 지도에서 "고정 일정"을 뜻하는 색이 여기서 "선택"을
  // 뜻하게 된다. 일차 탭(.day-tab-btn.active)·주 버튼과 같은 어휘로 맞춘다.
  assert.match(css, /\.preference-card\.selected[^}]*background:\s*var\(--cp-ink\)/,
    '선택된 카드는 잉크 배경으로 반전되어야 한다');
  assert.match(css, /\.date-chip\.selected[^}]*background:\s*var\(--cp-ink\)/,
    '선택된 칩도 같은 방식이어야 한다');
});

/**
 * 스타일 파일만 지키면 반쪽이다 — 진도율 막대와 "이전으로" 버튼은
 * preference-view.js 안에 인라인으로 칠해져 있었다.
 */
const view = stripSourceComments(
  readFileSync(new URL('../src/domains/planner/ui/preference-view.js', import.meta.url), 'utf8')
);
const inlineStyles = extractInlineStyles(view);

test('선호 화면의 인라인 스타일에도 옛 색이 없다', () => {
  assertNoHardcodedColors(inlineStyles, 'preference-view(inline)');
  assertNoNamedColors(inlineStyles, 'preference-view(inline)');
  assertNoModernColorFunctions(inlineStyles, 'preference-view(inline)');
  assertNoGradients(inlineStyles, 'preference-view(inline)');
  assertNoShadows(inlineStyles, 'preference-view(inline)');
  assertNoLegacyTokens(inlineStyles, 'preference-view(inline)');
  assertSquareRadius(inlineStyles, 'preference-view(inline)', tokens);
});

test('선택 카드의 그림은 이모지가 아니라 인라인 SVG 다', () => {
  // 이 화면은 이모지가 카드를 구분하는 유일한 표시였다(🍽️ 🏄 🧘 📸).
  // 이모지는 OS 가 정한 자기 색을 갖고 들어오므로, 무채색 규칙에서
  // 화면의 유일한 색이 되어 버린다. 기기마다 모양도 다르다.
  const emoji = view.match(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}]/gu) || [];
  assert.deepEqual(emoji, [], `이모지가 남아 있다: ${[...new Set(emoji)].join(' ')}`);
  assert.match(view, /icons\.\w+/, '공용 아이콘 세트를 써야 한다');
});

test('날짜 칩은 알약이다', () => {
  const chip = /\n {8}\.date-chip \{([^}]*)\}/.exec(css);
  assert.ok(chip, '.date-chip 규칙을 찾지 못했다');
  assert.match(chip[1], /border-radius:\s*var\(--cp-pill\)/);
});
