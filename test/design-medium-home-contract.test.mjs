/**
 * 홈·코스 화면의 디자인 리뷰(중간) 계약: 도시 칩 줄과 지구본 링크, 검색칸 안내, 코스 카드 버튼 무게, 로그인 전 홈의 코스 미리보기, 사진 출처 글자 크기.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { stripComments } from './helpers/style-contract.mjs';
import { tFor } from '../src/utils/i18n.js';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const css = stripComments(read('src/prototype/ionic-shell.css'));
const home = read('src/prototype/home-screen.jsx');
const shadowCss = path => stripComments(/style\.textContent = `([\s\S]*?)`/.exec(read(path))[1]);
const courses = shadowCss('src/domains/planner/ui/home-courses.js');
const publicCourses = shadowCss('src/domains/planner/ui/public-courses.js');
/** 선택자 목록이 정확히 이것인 마지막 규칙의 본문(뒤 규칙이 앞 규칙을 덮으므로). */
const lastRule = (source, selector) => {
  const at = source.lastIndexOf(`${selector} {`);
  assert.notEqual(at, -1, `${selector} 규칙이 있어야 한다`);
  return source.slice(at, source.indexOf('}', at));
};
/** 그림자 DOM 스타일에서 줄 맨 앞에 오는 선택자의 첫 규칙 본문. */
const shadowRule = (source, selector) => {
  const escaped = selector.replace(/[.*+?^$()|[\]\\]/g, '\\$&');
  const found = new RegExp(`(?:^|\\n)\\s*${escaped}\\s*\\{([^}]*)\\}`).exec(source);
  assert.ok(found, `${selector} 규칙이 있어야 한다`);
  return found[1];
};

test('22: 인기 도시 타일은 3열 카드이고, 지구본은 타일 줄 밖의 텍스트 링크다', () => {
  assert.match(lastRule(css, '.ionic-home-chips button'), /border-radius:\s*var\(--cp-radius-card\)/);
  const chips = home.slice(home.indexOf('<div className="ionic-home-chips">'), home.indexOf('</div>', home.indexOf('<div className="ionic-home-chips">')));
  assert.doesNotMatch(chips, /ionic-home-globe/, '지구본 버튼이 칩 줄 안에 있으면 칩처럼 보인다');
  // 버튼으로 남겨 키보드로 닿고 aria-expanded 를 유지한다.
  assert.match(home, /<button type="button" className="ionic-home-globe" aria-expanded=\{globeOpen\}/);
  const link = lastRule(css, '.ionic-home .ionic-home-globe');
  assert.match(link, /min-height:\s*44px/);
  assert.match(link, /border:\s*0/);
  assert.match(link, /background:\s*none/);
  assert.match(link, /text-decoration:\s*underline/);
  assert.equal(tFor('homeGlobeToggle', 'ko'), '또는 지구본으로 나라 고르기');
  assert.equal(tFor('homeGlobeToggle', 'en'), 'Or pick a country on the globe');
});

test('23: 도시 검색칸은 접근성 라벨을 두고 예시 안내 문구를 보인다', () => {
  assert.match(home, /<label htmlFor=\{searchId\}[^>]*>\{t\('homeCitySearch'\)\}<\/label>/);
  assert.match(home, /<input id=\{searchId\}[^>]*placeholder=\{t\('homeCitySearchPlaceholder'\)\}/);
  assert.equal(tFor('homeCitySearchPlaceholder', 'ko'), '도시 이름 (예: 부산, 파리)');
  assert.equal(tFor('homeCitySearchPlaceholder', 'en'), 'City name (e.g. Busan, Paris)');
});

test('24: 코스 섹션 제목은 약 20px, 카드 안 CTA 버튼은 브랜드 채움 버튼이다', () => {
  for (const [name, source, selector] of [['home-courses', courses, 'button'], ['public-courses', publicCourses, 'article > button']]) {
    assert.match(shadowRule(source, 'h2'), /font-size:\s*1\.25rem/, `${name} h2`);
    const button = shadowRule(source, selector);
    assert.match(button, /background:\s*var\(--cp-brand\)/, `${name} ${selector}`);
    assert.match(button, /border:\s*1px solid var\(--cp-brand\)/, `${name} ${selector}`);
    assert.match(button, /color:\s*var\(--cp-surface\)/, `${name} ${selector}`);
  }
});

test('37: 로그인 전 홈에만 운영자 추천 코스 카드를 미리 보여 준다', () => {
  // 로그인한 홈은 그대로 두고, 손님에게만 코스 화면이 쓰는 정적 코스 목록(네트워크 없음)을 붙인다.
  assert.match(home, /const guest = authSettled && !user;/);
  assert.match(home, /if \(guest\) void import\('\.\.\/domains\/planner\/ui\/home-courses\.js'\)/);
  // 홈은 도시를 고르지 않으므로 제목이 어느 도시 코스인지 말한다.
  assert.match(home, /\{guest && active && <home-courses city="seoul" heading-key="homeGuestCoursesTitle" \/>\}/);
  assert.match(read('src/utils/i18n.js'), /homeGuestCoursesTitle: "서울 추천 코스"[\s\S]*homeGuestCoursesTitle: "Featured Seoul routes"/);
  assert.match(read('src/domains/planner/ui/home-courses.js'), /t\(this\.getAttribute\('heading-key'\) \|\|/);
  // 홈은 440px 이라 화면 폭이 아닌 제 폭으로 카드를 한 줄로 쌓는다.
  assert.match(courses, /:host \{[^}]*container-type:\s*inline-size/);
  assert.match(courses, /@container \(max-width:\s*520px\) \{ \.cards \{ grid-template-columns:\s*minmax\(0,\s*1fr\); \} \}/);
});

test('18: 추천 카드의 사진 출처 글자는 라벨 크기 토큰을 쓴다', () => {
  const recommendations = read('src/domains/planner/ui/home-recommendations.js');
  assert.match(recommendations, /\.photo figcaption \{[^}]*font-size:\s*var\(--cp-label-size\)/);
  assert.doesNotMatch(recommendations, /font-size:\s*1[01]px/);
});
