/**
 * 플래너 화면의 디자인 리뷰(중간) 계약: 18(라벨 크기)·19(진행 표시)·20(최종 확인 카드)·21(토글 통일)·
 * 31(하단 버튼 줄 구분선)·32(카드 안 판의 모서리)·36(장소 찾기 모드 선택).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { stripComments, stripSourceComments } from './helpers/style-contract.mjs';
import { tFor } from '../src/utils/i18n.js';
import { travelFormStyles } from '../src/domains/planner/ui/travel-form-style.js';
import { preferenceStyles } from '../src/domains/planner/ui/preference-style.js';
import { stepProgressStyles, stepProgressHtml } from '../src/domains/planner/ui/step-progress.js';
import { travelFormTemplate } from '../src/domains/planner/ui/travel-form-template.js';

const read = path => readFileSync(new URL(`../src/domains/planner/ui/${path}`, import.meta.url), 'utf8');
const formCss = stripComments(travelFormStyles);
const html = travelFormTemplate({ hasAttribute: name => name === 'handoff-flow' });
const templateCss = /<style>([\s\S]*?)<\/style>/.exec(html)[1];
const travelForm = stripSourceComments(read('travel-form.js'));
const preferenceView = stripSourceComments(read('preference-view.js'));
/** 줄 맨 앞에서 이 선택자로 시작하는 첫 규칙의 본문. */
const rule = (source, selector) => {
  const escaped = selector.replace(/[.*+?^$()|[\]\\]/g, '\\$&');
  const found = new RegExp(`(?:^|\\n)\\s*${escaped}\\s*\\{([^}]*)\\}`).exec(source);
  assert.ok(found, `${selector} 규칙이 있어야 한다`);
  return found[1];
};

test('18: 폼 라벨·일자 머리·스타일 섹션 제목·단계 라벨은 --cp-label-size 를 쓴다', () => {
  for (const [source, selector] of [[formCss, 'label'], [formCss, '.daily-time-header'],
    [stripComments(preferenceStyles), '.section-title'], [stripComments(stepProgressStyles), '.step-label']]) {
    assert.match(rule(source, selector), /font-size:\s*var\(--cp-label-size\)/, selector);
  }
});

test('19: 진행 표시는 막대와 "6/7 · 단계 이름" 한 줄이고, 단계 이름은 ko·en 둘 다 있다', () => {
  const six = stepProgressHtml(6);
  assert.doesNotMatch(six, /step-badge/);
  assert.match(six, /<div class="step-label">6\/7 · <span data-i18n="stepDetails">[^<]+<\/span><\/div>/);
  assert.doesNotMatch(rule(stepProgressStyles, ".step-label"), /border/, "배지 테두리가 없어야 한다");
  for (const [step, key] of [[4, 'flowTravelDate'], [5, 'flowStyle'], [6, 'stepDetails'], [7, 'stepReview']]) {
    assert.ok(stepProgressHtml(step).includes(`${step}/7 · <span data-i18n="${key}">`), `${step}단계`);
    for (const lang of ['ko', 'en']) assert.notEqual(tFor(key, lang), key, `${key} ${lang}`);
  }
  assert.equal(tFor('stepDetails', 'ko'), '상세 설정');
  // 스타일 단계도 같은 줄을 쓴다.
  assert.match(preferenceView, /<div class="step-label" id="step-label"><\/div>/);
  assert.doesNotMatch(preferenceView, /step-badge/);
});

test('19: 남은 생성권은 최종 확인 단계에만 보인다', () => {
  assert.doesNotMatch(html.slice(html.indexOf('</style>')), /credit-balance|generation-credit-balance/);
  assert.match(travelForm, /<p class="credit-balance" role="status">/);
});

test('20: 최종 확인은 한 카드 안에 구분선으로 나눈 섹션이고, 수정은 제목 줄의 44px 텍스트 링크다', () => {
  assert.match(travelForm, /<section><h3>\$\{t\(key\)\}<\/h3><button type="button" data-review-edit=/);
  assert.match(travelForm, /<div class="review-sections">/);
  const card = rule(templateCss, ':host([handoff-flow]) .form-section, .review-sections');
  assert.match(card, /background:\s*var\(--cp-surface\)/);
  assert.match(card, /border-radius:\s*var\(--cp-radius-card\)/);
  assert.match(rule(templateCss, '#review-panel section + section'), /border-top:\s*var\(--cp-hair\) solid var\(--cp-sunken\)/);
  const head = rule(templateCss, '#review-panel section');
  assert.match(head, /grid-template-columns:\s*minmax\(0, 1fr\) auto/);
  const edit = rule(templateCss, '#review-panel [data-review-edit]');
  assert.match(edit, /grid-column:\s*2/);
  assert.match(edit, /border:\s*0/);
  assert.match(edit, /background:\s*none/);
  assert.match(edit, /text-decoration:\s*underline/);
  // 높이는 #review-panel button 의 44px 를 그대로 받는다.
  assert.match(rule(templateCss, '#review-panel button'), /min-height:\s*44px/);
  assert.doesNotMatch(edit, /min-height|height:/);
});

test('21: 날짜별 출발·도착 선택은 시간 토글과 같은 토글이고, 꺼짐 손잡이는 옅다', () => {
  for (const [id, controls] of [['daily-locations-toggle', 'daily-locations-panel'], ['same-overnight-toggle', 'overnight-locations']]) {
    assert.match(html, new RegExp(`<label class="toggle-container">\\s*<input type="checkbox" id="${id}" aria-controls="${controls}">\\s*<span class="toggle-switch" aria-hidden="true"></span>\\s*<span class="toggle-label"`), id);
  }
  assert.doesNotMatch(html, /overnight-option/);
  assert.doesNotMatch(formCss, /overnight-option/);
  // --cp-muted 는 --cp-ink-2 와 같은 값이라 바꿔도 그대로 진하다. 트랙 테두리와 같은 회색이 꺼짐이다.
  assert.match(rule(formCss, '.toggle-switch::after'), /background:\s*var\(--cp-rule\)/);
  // 예전 .overnight-option 처럼 마우스 화면에서도 44px 줄이다.
  assert.match(rule(formCss, '.toggle-container'), /min-height:\s*44px/);
});

test('31: 900px 이상에서 하단 버튼 줄은 카드 폭을 넘지 않는다', () => {
  const wide = /@media \(min-width: 900px\) \{([^}]*\})\s*\}/.exec(templateCss);
  assert.ok(wide, '900px 미디어 쿼리가 있어야 한다');
  assert.match(wide[1], /:host\(\[handoff-flow\]\) \.submit-row \{[^}]*margin-inline:\s*0;[^}]*padding-inline:\s*0/);
});

test('32: 입력칸을 담는 판의 모서리는 입력칸(14px)보다 작지 않다', () => {
  for (const [source, selector] of [[formCss, '.anchor-item'], [formCss, '.flight-entry'], [formCss, '.daily-time-row'], [templateCss, '.trip-stay']]) {
    assert.match(rule(source, selector), /border-radius:\s*var\(--cp-radius-control\)/, selector);
  }
});

test('36: 장소 찾기 모드는 기간 칩과 같은 세그먼트(선택은 잉크 채움, 나머지는 실선)다', () => {
  const chip = rule(formCss, '.discovery-modes .secondary-btn');
  assert.match(chip, /border-style:\s*solid/);
  assert.match(chip, /border-radius:\s*var\(--cp-pill\)/);
  assert.match(chip, /width:\s*auto/);
  const pressed = rule(formCss, '.discovery-modes .secondary-btn[aria-pressed="true"]');
  assert.match(pressed, /background:\s*var\(--cp-brand\)/);
  assert.match(pressed, /border-color:\s*var\(--cp-brand\)/);
  assert.match(pressed, /color:\s*var\(--cp-surface\)/);
  assert.doesNotMatch(formCss, /\.discovery-modes \[aria-pressed="true"\] \{ outline/);
});
