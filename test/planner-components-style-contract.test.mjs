import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  stripComments, assertShadowTokensOnly, assertNoGradients, assertNoHardcodedColors, assertNoNamedColors,
  assertNoRgbaColors, assertNoModernColorFunctions, assertSquareRadius, assertNoLegacyTokens,
} from './helpers/style-contract.mjs';

/**
 * 홈·추천·코스·후기에 놓이는 작은 컴포넌트들의 형태 규칙.
 *
 * 저마다 제 그림자 DOM 안에 스타일을 들고 있어 어느 화면의 계약에도 걸리지 않았다.
 * 그래서 추천 카드의 눌린 버튼에 box-shadow 가 남아 있었고, 카드는 모서리 없이 선만 두르고 있었다.
 *
 * 규칙은 결과 화면과 같다: 카드는 회색 지면 위의 선 없는 흰 카드, 입력칸·주 버튼은 테두리, 보조 버튼은 회색 채움, 모두 14px, 칩은 알약.
 */
const tokens = readFileSync(new URL('../src/styles/tokens.css', import.meta.url), 'utf8');
const read = (path) => readFileSync(new URL(`../src/domains/${path}`, import.meta.url), 'utf8');

// CSS 만 읽는다. JS 전체를 보면 `#add-…` 같은 id 선택자가 hex 색으로 잡힌다.
const STYLE_TAG = /<style>([\s\S]*?)<\/style>/;
const FILES = {
  'home-recommendations': ['planner/ui/home-recommendations.js', STYLE_TAG],
  'home-courses': ['planner/ui/home-courses.js', /style\.textContent = `([\s\S]*?)`/],
  'public-courses': ['planner/ui/public-courses.js', /style\.textContent = `([\s\S]*?)`/],
  'course-reviews': ['planner/ui/course-reviews.js', STYLE_TAG],
  'place-more-search': ['planner/ui/place-more-search.js', /const styles = `([\s\S]*?)`/],
  'step-progress': ['planner/ui/step-progress.js', /stepProgressStyles = `([\s\S]*?)`/],
  'upcoming-trip': ['itinerary/ui/upcoming-trip.js', STYLE_TAG],
};
const css = Object.fromEntries(Object.entries(FILES).map(([name, [path, pattern]]) => {
  const found = pattern.exec(read(path));
  assert.ok(found, `${name}: 스타일을 찾지 못했다`);
  return [name, stripComments(found[1])];
}));

/** 선택자로 시작하는 첫 규칙의 본문. 줄 맨 앞(들여쓰기 뒤)이나 `}` 뒤에서 시작하는 것만 본다. */
const rule = (name, selector) => {
  const escaped = selector.replace(/[.*+?^$()|[\]\\]/g, '\\$&');
  const found = new RegExp(`(?:^|[}\\n])\\s*${escaped}\\s*\\{([^}]*)\\}`).exec(css[name]);
  assert.ok(found, `${name}: ${selector} 규칙이 있어야 한다`);
  return found[1];
};
/** `border:` 단축 속성만 본다. border-radius·border-top·border-color 는 따로다. */
const BORDER = /(?:^|[;\s])border\s*:/;
const CONTROL_BORDER = /border\s*:\s*(?:1px|var\(--cp-hair(?:, 1px)?\)) solid var\(--cp-(?:rule|ink|brand)\)/;
const NO_LINE = /border\s*:\s*(?:1px|var\(--cp-hair(?:, 1px)?\)) solid transparent/;
const radius = (token) => new RegExp(`border-radius\\s*:\\s*var\\(--cp-${token}\\)`);

for (const [name, source] of Object.entries(css)) {
  test(`${name}: 토큰 밖의 그림자·그라디언트·색을 쓰지 않는다`, () => {
    assertShadowTokensOnly(source, name);
    assertNoGradients(source, name);
    assertNoHardcodedColors(source, name);
    assertNoNamedColors(source, name);
    assertNoRgbaColors(source, name);
    assertNoModernColorFunctions(source, name);
    assertNoLegacyTokens(source, name);
  });
  test(`${name}: 라운드는 값이 못박힌 토큰에서 온다`, () => assertSquareRadius(source, name, tokens));
}

test('추천 카드에는 box-shadow 라는 글자 자체가 없다', () => {
  // 눌린 버튼의 안쪽 테두리를 box-shadow 로 그리고 있었고, 그걸 끄려고 `box-shadow: none` 이 두 군데 더 있었다.
  // `none` 은 그림자 검사를 통과하므로 여기서는 속성 이름으로 막는다.
  assert.doesNotMatch(css['home-recommendations'], /box-shadow/);
});

test('내용 카드는 선 없는 흰 카드다', () => {
  // 지면과의 명도 차와 모서리가 카드의 윤곽이다. 추천은 지면색 대화상자 안에서만, 나머지는 회색 지면 위에 놓인다.
  for (const [name, selector] of [
    ['home-recommendations', 'article'], ['home-recommendations', '.criteria-details'], ['home-recommendations', '.crowd'],
    ['home-courses', 'article'], ['public-courses', 'article'], ['upcoming-trip', 'section'],
  ]) {
    const body = rule(name, selector);
    assert.match(body, /background\s*:\s*var\(--cp-surface\)/, `${name} ${selector}`);
    assert.match(body, radius('radius-card'), `${name} ${selector}`);
    assert.doesNotMatch(body, BORDER, `${name} ${selector}`);
  }
});

test('입력칸과 주 버튼은 테두리와 14px 모서리를 갖는다', () => {
  // 흰 카드 위의 흰 입력칸은 테두리가 유일한 경계다(3:1, test/rule-contrast.test.mjs). 잉크 주 버튼은 잉크 테두리다.
  for (const [name, selector] of [
    ['home-recommendations', 'button'],
    ['public-courses', 'button'], ['public-courses', 'input,select'],
    ['course-reviews', 'input, textarea'],
    ['upcoming-trip', 'button'],
  ]) {
    const body = rule(name, selector);
    assert.match(body, CONTROL_BORDER, `${name} ${selector}`);
    assert.match(body, radius('radius-control'), `${name} ${selector}`);
  }
});

test('카드 안 CTA 버튼은 브랜드 채움, 보조 버튼은 선 없는 회색 채움과 14px 모서리를 갖는다', () => {
  for (const [name, selector] of [
    ['home-courses', 'button'], ['public-courses', 'article > button'],
  ]) {
    const body = rule(name, selector);
    assert.match(body, /background\s*:\s*var\(--cp-brand\)/, `${name} ${selector}`);
    assert.match(body, /color\s*:\s*var\(--cp-surface\)/, `${name} ${selector}`);
    if (name !== 'public-courses') assert.match(body, radius('radius-control'), `${name} ${selector}`);
  }
  for (const [name, selector] of [
    ['course-reviews', 'button'], ['place-more-search', 'li button'],
  ]) {
    const body = rule(name, selector);
    assert.match(body, NO_LINE, `${name} ${selector}`);
    assert.match(body, /background\s*:\s*var\((?:--place-result-fill, var\()?--cp-sunken\)/, `${name} ${selector}`);
    assert.match(body, radius('radius-control'), `${name} ${selector}`);
  }
});

test('추천 화면의 칩은 알약이고, 흰 카드 위에 뜨는 선택 막대는 테두리를 남긴다', () => {
  for (const selector of ['.kind', '.cities button', '.filters button', '.selected-list button']) {
    const body = rule('home-recommendations', selector);
    assert.match(body, radius('pill'), selector);
    // 칩은 선 없이 회색 채움이다. 고른 칩만 잉크로 반전된다.
    assert.match(body, /background\s*:\s*var\(--cp-sunken\)/, selector);
    assert.doesNotMatch(body, /--cp-rule/, selector);
  }
  // 막대는 흰 카드 위를 지나간다. 그림자가 없으니 테두리가 없으면 카드와 붙어 보인다.
  const bar = rule('home-recommendations', '.selection');
  assert.match(bar, /border\s*:\s*1px solid var\(--cp-rule\)/);
  assert.match(bar, radius('radius-card'));
});

test('진도 막대의 홈은 알약이다', () => {
  assert.match(rule('step-progress', '.progress-track'), radius('pill'));
});
