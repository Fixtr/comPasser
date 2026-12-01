import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { travelFormStyles } from '../src/domains/planner/ui/travel-form-style.js';
import {
  stripComments, stripSourceComments, assertNoShadows, assertNoGradients, assertNoHardcodedColors,
  assertNoModernColorFunctions, assertSquareRadius, assertNoLegacyTokens, assertTouchTargets,
  assertNativeControlScheme,
  extractInlineStyles,
} from './helpers/style-contract.mjs';

/**
 * 여행 폼은 사용자가 가장 오래 머무는 화면이고 결과 화면 바로 앞이다.
 * 둘이 이어져 보여야 하므로 같은 계약을 적용한다.
 */
const css = stripComments(travelFormStyles);
const tokens = readFileSync(new URL('../src/styles/tokens.css', import.meta.url), 'utf8');
const LABEL = 'travel-form-style';

test('그림자를 쓰지 않는다', () => assertNoShadows(css, LABEL));
test('그라디언트를 쓰지 않는다', () => assertNoGradients(css, LABEL));
test('색은 전부 토큰에서 온다', () => assertNoHardcodedColors(css, LABEL));
test('캡처가 못 읽는 색 함수를 쓰지 않는다', () => assertNoModernColorFunctions(css, LABEL));
// 아직 옮기지 않은 화면이라 옛 리터럴을 허용한다. 옮길 때 이 인자를 지운다.
test('라운드는 라운드 토큰이거나 옮기기 전의 리터럴이다', () => assertSquareRadius(css, LABEL, tokens, { legacyLiterals: true }));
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

test('폼 로직 파일의 인라인 스타일에도 옛 색이 없다', () => {
  assertNoModernColorFunctions(inlineStyles, `${LABEL}(inline)`);
  assertNoHardcodedColors(inlineStyles, `${LABEL}(inline)`);
  assertNoGradients(inlineStyles, `${LABEL}(inline)`);
  assertNoLegacyTokens(inlineStyles, `${LABEL}(inline)`);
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
