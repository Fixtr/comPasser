/**
 * 디자인 리뷰(중간) 계약 — 결과 화면 일정과 지도: 내보내기 버튼 무게, 카드 안 보조 버튼, 데스크톱 시간 칸,
 * 구간 넘기기 반경, 길찾기 팝업 초점, 작은 라벨 크기. 지도 첫 장소 핀 글자는 map-request-race.test.mjs 가 본다.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { itineraryStyles } from '../src/domains/itinerary/ui/itinerary-style.js';
import { stripComments } from './helpers/style-contract.mjs';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const css = stripComments(itineraryStyles);
const popup = stripComments(read('src/domains/itinerary/ui/nav-popup.js'));
const map = stripComments(read('src/domains/map/ui/map-view.js'));
/** 선택자 목록이 이것으로 끝나는 첫(last 면 마지막) 규칙의 본문. */
const rule = (source, selector, last = false) => {
  const at = last ? source.lastIndexOf(`${selector} {`) : source.indexOf(`${selector} {`);
  assert.notEqual(at, -1, `${selector} 규칙이 있어야 한다`);
  return source.slice(at, source.indexOf('}', at));
};

test('내보내기 버튼은 주 버튼보다 가볍다: 선 없는 회색 채움, 44px 높이', () => {
  // 공통 몸(.save-btn 과 함께)과 터치 블록 뒤에 오는, 곁 버튼만의 규칙이다.
  const side = rule(css, '.share-btn,\n        .download-btn', true);
  assert.match(side, /border:\s*var\(--cp-hair\) solid transparent/);
  assert.match(side, /background:\s*var\(--cp-sunken\)/);
  assert.match(side, /min-height:\s*44px/);
  assert.match(side, /padding:\s*0\.5rem 1rem/);
  assert.match(side, /font-size:\s*0\.95rem/);
});

test('카드 안 보조 버튼(길찾기·리뷰)은 링크 배지와 같은 선 없는 채움 알약이다', () => {
  // 흰 카드 위의 길찾기·링크 배지는 회색 채움, 회색 판(.quick-info-box) 위의 리뷰 버튼은 흰 채움이다. 판과 같은 회색이면 사라진다.
  for (const [selector, fill] of [['.action-link-badge', 'sunken'], ['.nav-btn', 'sunken'], ['.rec-btn', 'surface']]) {
    const body = rule(css, selector);
    assert.match(body, new RegExp(`background:\\s*var\\(--cp-${fill}\\)`), selector);
    assert.match(body, /border:\s*(1px|var\(--cp-hair\)) solid transparent/, selector);
    assert.match(body, /border-radius:\s*var\(--cp-pill\)/, selector);
  }
  assert.doesNotMatch(css, /1\.5px solid/, '테두리 굵기가 1.5px 로 갈라지지 않는다');
});

test('데스크톱 일정의 시간 칸은 64px, 번호 노드는 칸과 카드 사이 24px 틈에 든다', () => {
  assert.match(rule(css, '.time-badge'), /width:\s*64px/);
  assert.match(rule(css, '.timeline-item'), /gap:\s*1\.5rem/);
  // 노드의 left 는 카드의 3px 왼쪽 띠 안쪽에서 잰다. 띠만큼 더 빼야 노드 가운데가 틈(64~88px) 가운데(76px)에 온다.
  assert.match(rule(css, '.timeline::before'), /left:\s*calc\(64px \+ 0\.75rem - 1px\)/);
  assert.match(rule(css, '.schedule-card::before'), /left:\s*calc\(-0\.75rem - 3px\)/);
  for (const selector of ['.insert-slot', '.transit-info']) {
    assert.match(rule(css, selector), /padding-left:\s*calc\(64px \+ 1\.5rem\)/, selector);
  }
  assert.doesNotMatch(css, /100px/);
});

test('지도 구간 넘기기 판은 안의 조작 요소보다 모서리가 작지 않다', () => {
  assert.match(rule(map, '#leg-stepper'), /border-radius:\s*var\(--cp-radius-control\)/);
});

test('길찾기 팝업의 버튼은 앱 규칙의 잉크 초점 테두리를 그린다', () => {
  assert.match(popup, /#nav-popup-global \.popup-close:focus-visible,\s*#nav-popup-global \.pop-opt:focus-visible\s*\{\s*outline:\s*2px solid var\(--cp-ink\);\s*outline-offset:\s*2px;?\s*\}/);
});

test('작은 라벨·배지는 --cp-label-size 를 쓴다(10~11px 금지)', () => {
  for (const selector of ['.anchor-badge', '.info-label', '.day-tab-btn .tab-date']) {
    assert.match(rule(css, selector), /font-size:\s*var\(--cp-label-size\)/, selector);
  }
  for (const selector of ['#nav-popup-global .popup-title', '#nav-popup-global .pop-desc']) {
    assert.match(rule(popup, selector), /font-size:\s*var\(--cp-label-size\)/, selector);
  }
  for (const [name, source] of [['itinerary-style.js', css], ['nav-popup.js', popup]]) {
    assert.doesNotMatch(source, /font-size:\s*0\.(6\d*|7[0-4]\d*)rem/, name);
  }
});

test('카드 안 추천 버튼도 손가락 화면에서는 44px 이다', () => {
  const coarse = /@media \(pointer: coarse\) \{([\s\S]*?)\n        \}/.exec(css)[1];
  assert.match(coarse, /\.nav-btn,\s*\.rec-btn,\s*\.action-link-badge,\s*\.insert-slot-btn\s*\{\s*min-height:\s*44px/);
});
