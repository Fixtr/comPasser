import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { extractInlineStyles, assertNoHardcodedColors, assertNoNamedColors, assertNoRgbaColors, assertRadiusTokenValues, isRadiusToken } from './helpers/style-contract.mjs';

/**
 * 공통 프레임(헤더·랜딩·로딩·광고 배너·토스트·확인창)의 형태 규칙.
 *
 * 이 층은 웹 컴포넌트가 아니라 Ionic 셸(ionic-shell.html·ionic-shell.css·셸 JSX),
 * 그리고 모든 화면에 뜨는 유틸 두 개다. 모든 경로가 이 층 위에 그려지므로,
 * 여기가 어긋나 있으면 어떤 화면을 고쳐도 위쪽에서 계속 부딪힌다.
 *
 * 결과 화면과 같은 규칙을 쓴다 — UI 는 무채색, 색은 지도 마커 규칙에만.
 */
const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/<!--[\s\S]*?-->/g, '');

const html = strip(read('../ionic-shell.html'));
const css = strip(read('../src/prototype/ionic-shell.css'));
/** 셸과 화면을 그리는 JSX — 데모용 ionic-preview.jsx 는 배포되지 않는다. */
const SHELL_JSX = ['ionic-shell', 'ionic-screens', 'home-screen', 'destination-screen',
  'ai-place-recommendations', 'country-picker', 'travel-globe'].map(name => `src/prototype/${name}.jsx`);
const toast = strip(read('../src/utils/toast.js'));
const dialog = strip(read('../src/utils/confirm-dialog.js'));

test('캡처가 못 읽는 색 함수를 쓰지 않는다', () => {
  // oklch()/color-mix() 는 html2canvas 가 파싱하지 못한다(PRD 3.7).
  for (const [name, src] of [['ionic-shell.html', html], ['ionic-shell.css', css]]) {
    const hits = src.match(/\b(oklch|oklab|lch|lab|color-mix)\s*\(/g) || [];
    assert.deepEqual(hits, [], `${name} 에 남아 있다: ${hits.join(', ')}`);
  }
});

test('그라디언트 글씨를 쓰지 않는다', () => {
  // background-clip:text 는 캡처에서 글자가 통째로 사라진다.
  // 그리고 파랑→보라 그라디언트는 "AI 가 만든 앱" 목록의 첫 항목이다.
  for (const [name, src] of [['ionic-shell.html', html], ['ionic-shell.css', css]]) {
    assert.doesNotMatch(src, /background-clip\s*:\s*text/, `${name} 에 그라디언트 글씨가 있다`);
  }
});

test('프레임 CSS 에 그림자가 없다', () => {
  // (?!\s*none) 이어야 한다 — \s* 뒤에 두면 공백을 되물려 'box-shadow: none' 까지 걸린다.
  const shadows = css.match(/box-shadow\s*:(?!\s*none\s*[;}])[^;]+/g) || [];
  assert.deepEqual(shadows, [], `그림자 대신 지면과의 명도 차(카드)와 테두리(조작 요소)로:\n${shadows.join('\n')}`);
});

test('프레임 CSS 에 그라디언트가 없다', () => {
  const grads = css.match(/(linear|radial|conic)-gradient\(/g) || [];
  assert.deepEqual(grads, [], `그라디언트가 남아 있다: ${grads.length}건`);
});

test('프레임 CSS 의 색은 전부 토큰에서 온다', () => {
  // 구글 출처 표기의 글자색(#5e5e5e)과 검색 제안 틀의 흰 배경(#fff)이 박혀 있었다.
  // 흰 배경은 지면이 회색이 된 뒤 흰 띠로 드러났다.
  assertNoHardcodedColors(css, 'ionic-shell.css');
  assertNoRgbaColors(css, 'ionic-shell.css');
  // hex 만 막으면 그 흰 배경이 `white` 로 이름만 바꿔 돌아올 수 있다.
  assertNoNamedColors(css, 'ionic-shell.css');
});

/** 선택자로 시작하는 첫 규칙의 본문. */
const rule = (source, selector) => {
  const at = source.indexOf(`${selector} {`);
  assert.notEqual(at, -1, `${selector} 규칙이 있어야 한다`);
  return source.slice(at, source.indexOf('}', at));
};
/** `border:` 단축 속성만 본다. border-radius·border-bottom 은 따로다. */
const BORDER = /(?:^|[;\s])border\s*:/;

test('프레임의 입력칸은 3:1 테두리, 버튼은 선 없는 회색 채움이고 둘 다 14px 모서리, 카드는 선 없는 흰 카드다', () => {
  // 입력칸은 테두리 말고는 자리를 알릴 것이 없다(WCAG 1.4.11). 버튼은 글자가 버튼임을 알리므로 선 없이 채운다.
  const inputs = rule(css, '.flow-page input, .flow-page select, .ionic-home-search input');
  assert.match(inputs, /border:\s*1px solid var\(--cp-rule\)/);
  assert.match(inputs, /background:\s*var\(--cp-surface\)/);
  assert.match(inputs, /border-radius:\s*var\(--cp-radius-control\)/);
  const buttons = rule(css, '.flow-page button, .ionic-page-nav>button, .ionic-page-nav>a, .globe-selection button, .globe-auto, .ionic-home-links button, .ionic-home-chips button, .ionic-home-search button');
  assert.match(buttons, /background:\s*var\(--cp-sunken\)/);
  // 투명 1px 테두리: 크기가 그대로이고 고대비(forced-colors) 모드에서는 윤곽으로 그려진다.
  assert.match(buttons, /border:\s*1px solid transparent/);
  assert.match(buttons, /border-radius:\s*var\(--cp-radius-control\)/);
  // 테두리를 두른 규칙에 버튼이 다시 섞이면 와이어프레임 같은 선 버튼으로 돌아간다.
  const bordered = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(m => /\bborder:\s*1px solid var\(--cp-rule\)/.test(m[2]));
  assert.deepEqual(bordered.map(m => m[1].trim()).filter(sel => /\bbutton\b|>a\b/.test(sel)), [], '버튼 선택자가 테두리 규칙에 있다');
  // 회색 hover 는 잉크 주 버튼에 닿지 않는다. 이 선택자들이 .flow-page .flow-primary 보다 세서, 빼지 않으면 흰 글자가 옅은 회색 위에 남는다(1.5:1).
  const hovers = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(m => /background:\s*var\(--cp-fill-strong\)/.test(m[2])).map(m => m[1]);
  const flowHover = hovers.flatMap(sel => sel.split(/,(?![^(]*\))/)).map(sel => sel.trim()).filter(sel => sel.startsWith('.flow-page button'));
  assert.ok(flowHover.length > 0, '.flow-page 버튼 hover 규칙이 있어야 한다');
  for (const sel of flowHover) assert.match(sel, /:not\([^)]*\.flow-primary/, sel);

  // 화면을 가르던 선은 지웠다. 흰 막대·흰 카드가 회색 지면과의 명도 차로 갈린다.
  assert.doesNotMatch(rule(css, '.ionic-desktop-schedule'), /border(?:-right)?\s*:/, '일정 열과 지도 사이 선');
  for (const m of css.matchAll(/(^|\n)\.ionic-page-nav \{([^}]*)\}/g)) assert.doesNotMatch(m[2], /border-bottom\s*:/, '상단 바 밑줄');
  assert.match(rule(css, '.flow-primary, .flow-page .flow-primary'), /border-radius:\s*var\(--cp-radius-control\)/);

  // Ionic 버튼은 제 기본값(4~6px, md 모드의 그림자)을 갖고 들어온다.
  const ion = rule(css, 'ion-button');
  assert.match(ion, /--border-radius:\s*var\(--cp-radius-control\)/);
  assert.match(ion, /--box-shadow:\s*none/);

  const card = rule(css, '.ai-place-recommendations');
  assert.match(card, /background:\s*var\(--cp-surface\)/);
  assert.match(card, /border-radius:\s*var\(--cp-radius-card\)/);
  assert.doesNotMatch(card, BORDER);
});

test('확인창은 선 없는 카드, 토스트와 확인창 버튼은 14px 모서리다', () => {
  // 확인창은 가림막 위에 뜨므로 선 없이도 갈린다.
  const box = rule(dialog, '.confirm-box');
  assert.match(box, /background:\s*var\(--cp-surface\)/);
  assert.match(box, /border-radius:\s*var\(--cp-radius-card\)/);
  assert.doesNotMatch(box, BORDER);
  // 선택자가 `#${HOST_ID} button` 이라 위의 rule() 로는 `}` 에서 끊긴다.
  assert.match(dialog, /\} button \{[^}]*border-radius:\s*var\(--cp-radius-control\)/);
  // 취소는 선 없는 회색 채움, 확인이 잉크 채움이다.
  assert.match(rule(dialog, '.confirm-cancel'), /border:\s*var\(--cp-hair\) solid transparent/);
  assert.match(rule(dialog, '.confirm-cancel'), /background:\s*var\(--cp-sunken\)/);
  assert.match(rule(toast, '.app-toast'), /border-radius:\s*var\(--cp-radius-control\)/);
});

test('ionic-shell.html 의 인라인 style 에 색이 없다', () => {
  // 색을 마크업에 박아 두면 토큰이 무슨 값인지와 무관하게 화면이 어긋난다.
  const inline = extractInlineStyles(html).split('\n');
  const colored = inline.filter(v => /#[0-9a-fA-F]{3,8}|rgba?\(|\b(background|color|border-color)\s*:/.test(v));
  assert.deepEqual(colored, [], `색을 담은 인라인 style 이 남아 있다:\n${colored.join('\n')}`);
});

test('셸 JSX 가 화면을 인라인으로 칠하지 않는다', () => {
  // 옛 셸의 첫 방문 안내 오버레이가 cssText 안에 보라 버튼과 backdrop-filter 를
  // 담고 있었다. JS 안에 있으면 어떤 스타일 계약에도 걸리지 않는다.
  for (const file of SHELL_JSX) {
    const source = strip(read(`../${file}`)).split('\n').filter(l => !/^\s*\/\//.test(l)).join('\n');
    // JSX 의 style={{ … }} 도 같은 인라인 스타일이다.
    const jsx = [...source.matchAll(/style=\{\{([\s\S]*?)\}\}/g)].map(m => m[1]).join('\n');
    const colored = `${extractInlineStyles(source)}\n${jsx}`.split('\n')
      .filter(v => /#[0-9a-fA-F]{3,8}|rgba?\(|var\(\s*--(bg|text|accent|shadow|radius)-|\b(background|color|borderColor)\s*:/.test(v));
    assert.deepEqual(colored, [], `${file} 에 색을 담은 인라인 style 이 남아 있다:\n${colored.join('\n')}`);
    assert.doesNotMatch(source, /backdrop-?filter/i, `${file} 에 backdrop-filter 가 남아 있다`);
  }
});

test('모든 화면에 뜨는 토스트·확인창은 프레임 규칙을 따른다', () => {
  for (const [name, src] of [['toast.js', toast], ['confirm-dialog.js', dialog]]) {
    const hex = src.match(/#[0-9a-fA-F]{3,8}\b/g) || [];
    assert.deepEqual(hex, [], `${name} 에 하드코딩된 색: ${[...new Set(hex)].join(', ')}`);

    const shadows = src.match(/box-shadow\s*:\s*(?!none)[^;]+/g) || [];
    assert.deepEqual(shadows, [], `${name} 에 그림자가 남아 있다:\n${shadows.join('\n')}`);

    const radii = (src.match(/border-radius\s*:\s*[^;]+/g) || []).map(v => v.split(':')[1].trim());
    const bad = radii.filter(v => !isRadiusToken(v));
    assert.deepEqual(bad, [], `${name} 의 라운드: ${[...new Set(bad)].join(', ')}`);

    // 확인창의 가림막이 rgba(15,23,42,.55) 로 박혀 있었다. --cp-scrim 토큰을 쓴다.
    assertNoRgbaColors(src, name);
  }
});

test('라운드 토큰 값이 정해져 있다', () => {
  // 라운드 토큰(카드 / 버튼·입력칸 / 탑승권과 카드 안의 작은 판 / 칩)을 허용하되, 값이 실제로 무엇인지 먼저 확인한다.
  // 토큰만 보고 통과시키면 나중에 값이 바뀌어도 이 테스트가 눈치채지 못한다.
  assertRadiusTokenValues(read('../src/styles/tokens.css'));
});

test('프레임의 라운드는 라운드 토큰이다', () => {
  // `0` 은 받지 않는다. 받던 동안에는 알약 칩이나 14px 버튼이 각진 옛 모양으로 돌아가도 통과했다.
  // 유일한 예외: 아래에서 올라오는 결과 시트의 위 모서리. 화면 가장자리에서 떠오른
  // 판이라는 것을 모양으로 알린다. 선택자와 값까지 정확히 맞아야 빠진다.
  const sheet = /\.ionic-result-sheet\s*\{(?:(?!border-radius)[^}])*--border-radius:\s*var\(--cp-radius-card\) var\(--cp-radius-card\) 0 0;/g;
  assert.equal((css.match(sheet) || []).length, 1, '결과 시트의 위 모서리는 카드 반경 토큰으로, 화면 폭과 상관없이 한 규칙이다');
  const values = (css.replace(sheet, '').match(/border-radius\s*:\s*[^;]+/g) || []).map(v => v.split(':')[1].trim());
  const bad = values.filter(v => !isRadiusToken(v));
  assert.deepEqual(bad, [], `프레임의 라운드는 값이 못박힌 라운드 토큰이다:\n${[...new Set(bad)].join('\n')}`);
});

test('프레임의 칩과 작은 버튼은 알약이다', () => {
  // 공용 조작 요소 규칙이 14px 를 주므로, 알약 선언이 빠지면 조용히 14px 로 떨어진다.
  for (const selector of ['.ionic-settings button', '.ionic-home-chips button', '.flow-page .flow-place-chip',
    '.flow-page .ai-place-interest-options button', '.flow-page .catalogue-saved-filter', '.globe-selection button']) {
    assert.match(rule(css, selector), /border-radius:\s*var\(--cp-pill\)/, selector);
  }
  const back = rule(css, '.ionic-result-missing-back');
  assert.match(back, /border:\s*1px solid transparent/);
  assert.match(back, /background:\s*var\(--cp-sunken\)/);
  assert.match(back, /border-radius:\s*var\(--cp-radius-control\)/);
});

test('일정 화면을 감싸는 시트와 열도 지면색이다', () => {
  // 일정표의 흰 카드는 회색 지면 위에서만 구분된다. 시트나 열이 흰색이면 카드가 묻히고 흰 띠가 남는다.
  // 시트 선택자는 두 번 나온다. 색은 첫 규칙에 있다.
  for (const selector of ['.ionic-desktop-schedule {', '.ionic-result-sheet {', '.ionic-result-sheet ion-content {', '.ionic-sheet-settings {']) {
    const body = css.slice(css.indexOf(selector)).match(/\{([^}]*)\}/)[1];
    assert.match(body, /background:\s*var\(--cp-paper\)/, selector);
  }
});

test('홈 검색 버튼의 테두리를 뒤 규칙이 지우지 않는다', () => {
  assert.doesNotMatch(css, /ionic-home-search[^{]*\{[^}]*\bborder\s*:\s*(?:none|0)\b/);
});

test('여행지 단계의 Google 장소 검색 칸도 다른 입력칸처럼 테두리와 14px 모서리를 갖는다', () => {
  const found = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].find(m => m[1].trim() === '.flow-page gmp-place-autocomplete');
  assert.ok(found, '.flow-page gmp-place-autocomplete 규칙을 찾지 못했다');
  assert.match(found[2], /\bborder:\s*var\(--cp-hair\) solid var\(--cp-rule\)/);
  assert.match(found[2], /border-radius:\s*var\(--cp-radius-control\)/);
  assert.match(found[2], /--gmpx-color-surface:\s*var\(--cp-surface\)/);
});
