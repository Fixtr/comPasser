/**
 * 유리(반투명 흰 틴트 + backdrop-filter: blur)는 결과 화면의 두 자리에만 쓴다 —
 * 지도 위에 뜬 것들(뒤로·공유 둥근 버튼, 날짜 알약, '다음 장소' 패널), 일정 위로 지나가는 저장 줄.
 *
 * 예전 규칙은 "backdrop-filter 를 쓰지 않는다"였다. 이유는 그대로다: 흐림은 저사양
 * 안드로이드에서 비싸고 html2canvas 가 읽지 못한다. 그래서 허용이 아니라 **허용 목록**으로
 * 지킨다. 세 번째 자리가 생기면 이 테스트가 깨진다.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

import { itineraryStyles } from '../src/domains/itinerary/ui/itinerary-style.js';
import { readItineraryViewSource } from './helpers/itinerary-view-sources.mjs';
import { stripComments, stripSourceComments } from './helpers/style-contract.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
// 대소문자를 가리지 않는다. React 스타일 객체의 WebkitBackdropFilter, el.style.webkitBackdropFilter 는 B 가 대문자다.
const GLASS = /backdrop-?filter|--cp-glass/i;
const SUPPORTS = '@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px)))';

const sources = dir => readdirSync(join(root, dir), { recursive: true, withFileTypes: true })
  .filter(entry => entry.isFile() && /\.(?:m?js|jsx|css|html)$/.test(entry.name) && entry.name !== 'compasser-preview.html')
  .map(entry => relative(root, join(entry.parentPath, entry.name)));
const files = [...sources('src'), ...sources('public'), 'ionic-shell.html'];
const read = file => {
  const text = readFileSync(join(root, file), 'utf8');
  return /\.(?:css|html)$/.test(file) ? stripComments(text) : stripSourceComments(text);
};

const tokens = read('src/styles/tokens.css');
const shell = read('src/prototype/ionic-shell.css');
const itinerary = stripComments(itineraryStyles);

/** [셀렉터, 선언 블록] 쌍. @supports 같은 바깥 묶음은 건너뛰고 안쪽 규칙만 나온다. */
const rules = css => [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m => [m[1].trim(), m[2]]);
const glassRules = css => rules(css).filter(([, body]) => GLASS.test(body));
const count = (text, needle) => text.split(needle).length - 1;

test('유리는 토큰과 두 자리의 스타일 파일에만 있다', () => {
  // 탑승권과 이미지 내보내기 파일을 실제로 읽었는지부터 본다. 캡처되는 쪽에 유리가 들어가면 공유 이미지가 깨진다.
  for (const name of ['boarding-pass-view.js', 'itinerary-image-export.js']) {
    assert.ok(files.some(file => file.endsWith(name)), `${name} 을 검사하지 않았다`);
  }
  assert.deepEqual(files.filter(file => GLASS.test(read(file))).sort(), [
    'src/domains/itinerary/ui/itinerary-style.js',
    'src/prototype/ionic-shell.css',
    'src/styles/tokens.css',
  ]);
});

test('유리를 쓰는 규칙은 지도 위 버튼·날짜 알약·다음 장소 패널과 저장 줄뿐이다', () => {
  assert.deepEqual(glassRules(shell).map(([selector]) => selector), [
    '.ionic-result-back, .ionic-result-share',
    '.ionic-result-back::part(native), .ionic-result-share::part(native)',
    '.ionic-day-pill, .ionic-next-place',
  ]);
  // 둘째 규칙은 유리를 끄기만 한다: 저장한 휴대폰 일정의 다시 만들기는 목록 끝 회색 알약이다.
  const savedPhone = ':host([mobile-summary]) #results[data-saved] #actions-primary';
  assert.deepEqual(glassRules(itinerary).map(([selector]) => selector).sort(), [savedPhone, '.actions-primary'].sort());
  const [, off] = glassRules(itinerary).find(([selector]) => selector === savedPhone);
  assert.deepEqual([...off.matchAll(/backdrop-filter\s*:\s*([^;]+);/g)].map(m => m[1]), ['none', 'none']);
  assert.doesNotMatch(off, /--cp-glass/);
});

test('반투명 토큰은 가림막과 유리 둘뿐이고, 유리 값은 못박혀 있다', () => {
  assert.equal(count(tokens, '--cp-glass'), 1);
  assert.match(tokens, /--cp-glass:\s*rgba\(255, 255, 255, 0\.8\);/);
  // 이름만 다른 반투명 토큰이 생기면 흐림 없이 어디서나 쓸 수 있게 된다. rgba 만 보면 8자리 hex 나
  // hsla 로 샌다. 그래서 색 값을 전부 훑어 6자리 hex 가 아닌 것이 이 둘뿐인지 본다.
  const colours = [...tokens.matchAll(/(--cp-[a-z0-9-]+):\s*([^;]+);/g)].filter(([, , value]) => /^#|^[a-z]+\(/i.test(value));
  assert.ok(colours.length > 20, '색 토큰을 읽지 못했다');
  assert.deepEqual(colours.filter(([, , value]) => !/^#[0-9a-f]{6}$/i.test(value)).map(([, name]) => name), ['--cp-scrim', '--cp-glass']);
  assert.doesNotMatch(tokens, /backdrop-?filter/i);
});

test('틴트는 흐림과 함께만 쓰고, 흐림을 못 쓰는 브라우저는 불투명한 색을 받는다', () => {
  const fallbacks = [
    [shell, ' { .ionic-result-back, .ionic-result-share { --background: var(--cp-surface); } .ionic-day-pill, .ionic-next-place { background: var(--cp-surface); } }'],
    [itinerary, ' { .actions-primary { background: var(--cp-paper); } }'],
  ];
  for (const [css, fallback] of fallbacks) {
    // @supports 조건 안의 blur(1px) 는 세지 않도록 규칙 본문만 본다.
    // 유리를 끄는 규칙(backdrop-filter: none)은 위 테스트가 자리를 못박았다. 켜는 규칙만 센다.
    const bodies = glassRules(css).map(([, body]) => body).filter(body => !/backdrop-filter\s*:\s*none/.test(body)).join('\n');
    const values = [...bodies.matchAll(/backdrop-filter\s*:\s*([^;]+);/g)].map(m => m[1]);
    assert.ok(values.length > 0 && values.every(value => value === 'blur(12px)'), values.join(', '));
    // Safari·WKWebView 15~17 은 접두사 꼴만 안다.
    assert.equal(count(bodies, '-webkit-backdrop-filter'), values.length / 2);
    // 조건에 접두사 꼴이 빠지면 흐림이 되는 Safari 가 불투명한 쪽을 받는다.
    assert.equal(count(css, SUPPORTS), 1);
    const after = css.slice(css.indexOf(SUPPORTS) + SUPPORTS.length).replace(/\s+/g, ' ');
    assert.ok(after.startsWith(fallback), after.slice(0, 160));
  }
});

test('유리 위 조작 요소는 잉크 글자와 잉크 테두리만 쓴다', () => {
  // --cp-rule 테두리는 틴트 0.89 아래에서 뒤가 검정일 때 3:1 이 안 된다(0.8 에서 2.44:1).
  const [, backEdit] = glassRules(shell)[0];
  assert.match(backEdit, /--color:\s*var\(--cp-ink\);/);
  assert.match(backEdit, /--border-color:\s*var\(--cp-rule-hard\);/);
  // Ionic 버튼의 기본 테두리 폭은 0 이다. 색만 있고 선이 없으면 밝은 지도 위에서 흰 틴트 버튼의 윤곽이 사라진다.
  assert.match(backEdit, /--border-width:\s*1px;/);
  assert.match(backEdit, /--border-style:\s*solid;/);
  // Ionic 은 iOS 모드에서 눌림·포커스·호버 색을 유리와 글자 사이에 불투명하게 칠한다.
  // 덮어쓰지 않으면 Ionic 기본 파랑이 깔려 잉크 글자가 1.82:1 이 된다.
  for (const state of ['activated', 'focused', 'hover']) {
    assert.match(backEdit, new RegExp(`--background-${state}:\\s*var\\(--cp-sunken\\);`), state);
  }
  // 세 상태색이 모두 같은 옅은 회색이라 키보드 포커스는 채움으로 구분되지 않는다(유리와 1.2:1). 잉크 링이 맡는다.
  const ring = rules(shell).find(([selector]) => selector === '.ionic-result-back::part(native):focus-visible, .ionic-result-share::part(native):focus-visible');
  assert.ok(ring, '유리 버튼의 포커스 링 규칙이 없다');
  assert.match(ring[1], /outline:\s*3px solid var\(--cp-ink\);/);
  // iOS 모드는 포커스 채움을 불투명도 1 로 버튼 안쪽 전체에 덮어 안쪽 링(-3px)을 가린다.
  assert.match(backEdit, /--background-focused-opacity:\s*0;/);
  // 저장 줄(떠 있는 알약)에는 유리 위 잉크 글자 버튼(다시 만들기)과 잉크로 채운 저장, 둘만 있다.
  const row = /<div class="actions-primary" id="actions-primary" hidden>([\s\S]*?)<\/div>/.exec(stripComments(readItineraryViewSource()));
  assert.ok(row, '저장 줄 마크업을 찾지 못했다');
  assert.match(row[1].trim(), /^<button type="button" id="rebuild-trip-btn" class="rebuild-btn"[^>]*>[^<]*<\/button>\s*<button id="save-itinerary-btn" class="save-btn"[^>]*>[^<]*<\/button>$/);
  const save = rules(itinerary).find(([selector]) => selector === '.save-btn');
  assert.match(save[1], /border:\s*var\(--cp-hair\) solid var\(--cp-ink\);/);
  const rebuild = rules(itinerary).find(([selector]) => selector === '.rebuild-btn');
  assert.match(rebuild[1], /color:\s*var\(--cp-ink\);/);
  assert.match(rebuild[1], /background:\s*transparent;/);
  // 지도 위 알약과 패널의 글자는 잉크다(검은 지도 위 0.8 틴트에서도 12:1). 패널의 길찾기는 잉크로 채우고 보라를 쓰지 않는다.
  const [, panel] = glassRules(shell)[2];
  assert.match(panel, /color:\s*var\(--cp-ink\);/);
  const directions = rules(shell).find(([selector]) => selector === '.ionic-next-place button');
  assert.ok(directions, '다음 장소 패널의 길찾기 규칙이 없다');
  assert.match(directions[1], /color:\s*var\(--cp-surface\);/);
  assert.match(directions[1], /background:\s*var\(--cp-ink\);/);
  assert.doesNotMatch(shell, /\.ionic-(next-place|day-pill)[^{}]*\{[^}]*--cp-anchor/);
  // 보조 글자색(--cp-ink-2)은 검은 지도 위 틴트에서 4.43:1 이라 지도 위 유리 글자에 쓰지 않는다.
  assert.doesNotMatch(shell, /\.ionic-(next-place|day-pill)[^{}]*\{[^}]*--cp-ink-2/);
});
