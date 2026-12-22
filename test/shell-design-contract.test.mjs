/**
 * 셸 프레임의 디자인 리뷰(높음) 계약: 제목 초점 테두리, 404 화면, 언어 버튼, 위쪽 줄 너비, 꼭 갈 장소 카드.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { stripComments } from './helpers/style-contract.mjs';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const css = stripComments(read('src/prototype/ionic-shell.css'));
const shell = read('src/prototype/ionic-shell.jsx');
/** 선택자 목록이 정확히 이것인 마지막 규칙의 본문(뒤 규칙이 앞 규칙을 덮으므로). */
const lastRule = (source, selector) => {
  const at = source.lastIndexOf(`${selector} {`);
  assert.notEqual(at, -1, `${selector} 규칙이 있어야 한다`);
  return source.slice(at, source.indexOf('}', at));
};
const HEADING_FOCUS = /:is\(h1,\s*h2\)\[tabindex="-1"\]:focus\s*\{\s*outline:\s*none;?\s*\}/;

test('화면 전환이 초점을 옮긴 제목에는 초점 테두리를 그리지 않는다', () => {
  // screen-transition.js 가 제목에 tabIndex=-1 을 주고 focus() 한다. 제목은 조작 요소가 아니다.
  assert.match(read('src/prototype/screen-transition.js'), /heading\.tabIndex = -1;/);
  for (const [name, source] of [
    ['ionic-shell.css', css],
    ['auth-style.js', read('src/domains/auth/ui/auth-style.js')],
    ['profile-style.js', read('src/domains/profile/ui/profile-style.js')],
    ['account-deletion-status-view.js', read('src/domains/profile/ui/account-deletion-status-view.js')],
  ]) assert.match(source, HEADING_FOCUS, name);
});

test('404 화면은 툴바 없이 한 줄과 가운데 흰 카드, 다음 갈 곳 두 개를 준다', () => {
  const notFound = shell.slice(shell.indexOf("t('shellNotFound')") - 400, shell.indexOf("t('shellNotFound')") + 400);
  assert.doesNotMatch(shell, /IonHeader|IonToolbar|IonBackButton/, '404 화면의 Ionic 툴바가 위 줄을 두 줄로 만든다');
  assert.match(notFound, /<div className="ionic-page-nav">/);
  assert.match(notFound, /<section className="ionic-not-found">/);
  assert.match(notFound, /<Link className="flow-primary" to="\/">\{t\('shellGoHomeAction'\)\}<\/Link>/);
  assert.match(notFound, /<Link to="\/profile\/trips">\{t\('shellViewTrips'\)\}<\/Link>/);
  const card = lastRule(css, '.ionic-not-found');
  assert.match(card, /max-width:\s*440px/);
  assert.match(card, /margin:\s*\S+ auto/);
  assert.match(card, /background:\s*var\(--cp-surface\)/);
  assert.match(card, /border-radius:\s*var\(--cp-radius-card\)/);
  const i18n = read('src/utils/i18n.js');
  for (const key of ['shellGoHomeAction', 'shellViewTrips']) {
    assert.equal((i18n.match(new RegExp(`^\\s{8}${key}\\s*:`, 'gm')) || []).length, 2, `${key} 가 ko/en 두 사전에 있어야 한다`);
  }
});

test('언어 버튼은 옆의 뒤로 버튼보다 무겁지 않다', () => {
  const button = lastRule(css, '.ionic-settings button');
  assert.match(button, /min-height:\s*44px/);
  // 뒤로 버튼과 같은 선 없는 회색 채움이다.
  assert.match(button, /border:\s*1px solid transparent;/);
  assert.match(button, /background:\s*var\(--cp-sunken\);/);
  assert.match(button, /font-size:\s*13px/);
  assert.match(button, /font-weight:\s*400/);
  // 32px 알약·11px 굵은 글자로 덮어쓰던 뒤 규칙과 그 터치 영역 보정이 없어야 한다.
  assert.equal((css.match(/(?:^|[}\s])\.ionic-settings button \{/g) || []).length, 1, '.ionic-settings button 규칙은 하나다');
  assert.doesNotMatch(css, /\.ionic-settings button::after/);
});

test('넓은 화면에서 홈과 다른 화면의 위쪽 줄 너비가 같다', () => {
  // 다른 화면의 줄은 (100% - 700px) / 2 안쪽 여백으로 700px 폭이 된다.
  assert.match(lastRule(css, '.ionic-page-nav'), /calc\(\(100% - 700px\) \/ 2/);
  assert.match(lastRule(css, '.ionic-home-settings'), /max-width:\s*700px/);
  assert.match(lastRule(css, '.ionic-home'), /max-width:\s*440px/);
  // 세로도 같다: 다른 화면의 줄은 위 여백 6px(+안전 영역)에서 버튼을 그리므로 홈의 위 여백도 같아야 한다.
  assert.match(lastRule(css, '.ionic-page-nav'), /padding:\s*calc\(6px \+ env\(safe-area-inset-top, 0px\)\)/);
  assert.match(lastRule(css, '.shell-content:has(> .ionic-home-settings)'), /--padding-top:\s*calc\(6px \+ env\(safe-area-inset-top, 0px\)\)/);
});

test('꼭 갈 장소 화면의 검색·AI 추천·기본 목록은 같은 흰 카드다', () => {
  const at = css.indexOf('.ai-place-recommendations {');
  const selectors = css.slice(css.lastIndexOf('}', at) + 1, at).trim();
  assert.match(selectors, /\.flow-place-search,/);
  assert.match(selectors, /\.catalogue-places,/);
  const card = css.slice(at, css.indexOf('}', at));
  assert.match(card, /padding:\s*16px/);
  assert.match(card, /border-radius:\s*var\(--cp-radius-card\)/);
  assert.match(card, /background:\s*var\(--cp-surface\)/);
  const screen = read('src/prototype/destination-screen.jsx');
  assert.match(screen, /<div className="flow-place-search"[^>]*>\s*<label htmlFor="destination-search">/);
});

test('대중교통 추정 안내 문구는 ko/en 두 사전에 있다', () => {
  // itinerary-notices.js 가 t(status === 'none' ? 'transitEstimateAll' : 'transitEstimatePartial') 로 고른다.
  const i18n = read('src/utils/i18n.js');
  for (const key of ['transitEstimateAll', 'transitEstimatePartial']) {
    assert.equal((i18n.match(new RegExp(`^\\s{8}${key}\\s*:`, 'gm')) || []).length, 2, `${key} 가 ko/en 두 사전에 있어야 한다`);
  }
  // {0} 은 전체 구간 수, {1} 은 실제로 잰 구간 수다. 두 언어 모두 둘 다 쓴다.
  for (const slot of ['{0}', '{1}']) assert.equal((i18n.match(/^\s{8}transitEstimatePartial: ".*"/gm) || []).filter(line => line.includes(slot)).length, 2, slot);
});
