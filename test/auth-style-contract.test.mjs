import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { authStyles } from '../src/domains/auth/ui/auth-style.js';
import {
  stripComments, stripSourceComments, assertShadowTokensOnly, assertNoGradients, assertNoHardcodedColors,
  assertNoModernColorFunctions, assertNoNamedColors, assertSquareRadius,
  assertNoLegacyTokens, assertTouchTargets, assertHostBoxSizing, extractInlineStyles,
} from './helpers/style-contract.mjs';

/**
 * 로그인 · 회원가입 · 이메일 인증.
 *
 * 세 화면은 같은 카드 위에 같은 입력과 같은 버튼을 얹은 것이라, 원래
 * 스타일의 80% 가 세 파일에 그대로 복제돼 있었다. 한 곳만 고치면 나머지
 * 둘이 조용히 갈라지므로 공용 모듈 하나로 합치고 계약을 건다.
 */
const css = stripComments(authStyles);
const tokens = readFileSync(new URL('../src/styles/tokens.css', import.meta.url), 'utf8');
const LABEL = 'auth-style';

const VIEWS = ['login-view.js', 'join-view.js', 'verify-view.js'];
const viewSources = Object.fromEntries(VIEWS.map(name => [
  name,
  stripSourceComments(readFileSync(new URL(`../src/domains/auth/ui/${name}`, import.meta.url), 'utf8')),
]));

test('그림자는 토큰만 쓴다', () => assertShadowTokensOnly(css, LABEL));
test('그라디언트를 쓰지 않는다', () => assertNoGradients(css, LABEL));
test('캡처가 못 읽는 색 함수를 쓰지 않는다', () => assertNoModernColorFunctions(css, LABEL));
test('라운드는 값이 못박힌 토큰에서 온다', () => assertSquareRadius(css, LABEL, tokens));
test('옛 토큰을 더 이상 읽지 않는다', () => assertNoLegacyTokens(css, LABEL));
test('이름 있는 색을 쓰지 않는다', () => assertNoNamedColors(css, LABEL));

test('색은 전부 토큰에서 온다', () => {
  // 소셜 로그인 버튼만 예외다. 각 사의 브랜드 가이드가 색을 못박고 있어서
  // 무채색으로 바꾸면 심사에서 막힌다. 대신 그 색도 토큰으로 이름을 준다.
  assertNoHardcodedColors(css, LABEL);
});

/** 셀렉터가 정확히 그것인 첫 규칙의 본문. 같은 이름이 @media 안에 다시 나와도 모양을 정하는 첫 규칙을 본다. */
const rule = selector => {
  const found = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].find(m => m[1].trim().replace(/\s+/g, ' ') === selector);
  assert.ok(found, `${selector} 규칙을 찾지 못했다`);
  return found[2];
};

test('카드는 선 없는 흰 카드, 입력과 버튼은 테두리와 14px 모서리다', () => {
  // 회색 지면 위에서 카드는 면의 대비로 구분된다. 입력과 버튼은 흰 카드 위의 흰 칸이라
  // 테두리가 없으면 어디를 눌러야 하는지 보이지 않는다(3:1).
  const host = rule(':host');
  assert.match(host, /background:\s*var\(--cp-surface\)/);
  assert.match(host, /border-radius:\s*var\(--cp-radius-card\)/);
  assert.doesNotMatch(host, /\bborder(?:-width|-style)?\s*:/, '카드에 테두리가 남아 있다');

  assert.match(rule('.auth-input'), /\bborder:\s*var\(--cp-hair\) solid var\(--cp-rule\)/);
  assert.match(rule('.auth-btn'), /\bborder:\s*var\(--cp-hair\) solid var\(--cp-brand\)/);
  // 꺼진 버튼도 회색 채움만 쓴다. 테두리는 입력칸에만 남는다.
  assert.match(rule('.auth-btn:disabled'), /border-color:\s*transparent/);
  for (const selector of ['.auth-input', '.toggle-password', '.auth-btn', '.social-btn']) {
    assert.match(rule(selector), /border-radius:\s*var\(--cp-radius-control\)/, `${selector} 의 모서리`);
  }
});

test('상태 상자는 상태색 테두리와 작은 모서리를 지킨다', () => {
  // 경고와 오류는 카드가 아니라 카드 안의 알림이다. 테두리 색이 곧 뜻이다.
  for (const [selector, tone] of [['.inapp-warning', 'warn'], ['#error-msg', 'danger']]) {
    const body = rule(selector);
    assert.match(body, new RegExp(`\\bborder:\\s*var\\(--cp-hair\\) solid var\\(--cp-${tone}\\)`), `${selector} 의 테두리`);
    assert.match(body, /border-radius:\s*var\(--cp-radius\)/, `${selector} 의 모서리`);
  }
});

test('브랜드 버튼은 브랜드 토큰을 읽는다', () => {
  for (const name of ['--cp-google-surface']) {
    assert.ok(tokens.includes(name), `${name} 토큰이 없다`);
  }
  assert.match(css, /\.google-btn[\s\S]{0,240}--cp-google/, '구글 버튼이 브랜드 토큰을 써야 한다');
});

test('호스트가 여백만큼 화면 밖으로 나가지 않는다', () => assertHostBoxSizing(css, LABEL));

test('터치 기기에서 입력과 버튼이 44px 이상이다', () => {
  assertTouchTargets(css, LABEL, ['.auth-input', '.auth-btn', '.social-btn', '.toggle-password']);
});

test('회원가입 링크가 인앱 브라우저에서만 스타일을 받지 않는다', () => {
  // .join-link 규칙이 인앱 브라우저 경고 배너 안의 <style> 에 들어 있었다.
  // 즉 일반 브라우저로 들어온 사용자에게는 이 링크가 아무 스타일 없이 보였다.
  assert.match(css, /\.join-link/, '공용 스타일에 .join-link 가 있어야 한다');
  assert.match(css, /\.login-link/, '공용 스타일에 .login-link 가 있어야 한다');
  assert.doesNotMatch(viewSources['login-view.js'], /\.join-link\s*\{/,
    '조건부로 삽입되는 배너 안에 링크 스타일이 남아 있다');
});

test('세 화면이 같은 스타일 모듈을 쓴다', () => {
  for (const name of VIEWS) {
    assert.match(viewSources[name], /from '\.\/auth-style\.js'/, `${name} 이 공용 모듈을 쓰지 않는다`);
    // import 만 해 놓고 자기 <style> 을 그대로 들고 있으면 아무것도 달라지지
    // 않는다. 실제로 login-view 가 한동안 그 상태였다.
    const styleTags = viewSources[name].match(/<style>([\s\S]*?)<\/style>/g) || [];
    assert.equal(styleTags.length, 1, `${name}: <style> 태그가 ${styleTags.length}개다`);
    assert.equal(styleTags[0], '<style>${authStyles}</style>',
      `${name}: <style> 안에 자기만의 규칙이 남아 있다`);
  }
});

test('화면 파일의 인라인 스타일에도 옛 색이 없다', () => {
  for (const name of VIEWS) {
    const src = viewSources[name];
    const inline = extractInlineStyles(src);
    assertNoHardcodedColors(inline, `${name}(inline)`);
    assertNoNamedColors(inline, `${name}(inline)`);
    assertNoGradients(inline, `${name}(inline)`);
    assertNoModernColorFunctions(inline, `${name}(inline)`);
    assertSquareRadius(inline, `${name}(inline)`, tokens);
  }
});

test('장식 이모지를 쓰지 않는다', () => {
  // 👁️ 🙈 ❌ ✅ ⚠️ 는 OS 가 정한 자기 색을 갖고 들어온다.
  for (const name of VIEWS) {
    const emoji = viewSources[name].match(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}]/gu) || [];
    assert.deepEqual(emoji, [], `${name}: 이모지가 남아 있다 (${[...new Set(emoji)].join(' ')})`);
  }
});

test('비밀번호 강도는 지도 색을 쓰지 않는다', () => {
  // 예전에는 "안전"이 #10B981 이었다. 그 값은 지도에서 "그날의 첫 장소"를
  // 뜻하는 --cp-start 와 같은 색이다. 상태색(--cp-ok)과 섞이면 안 된다.
  assert.doesNotMatch(viewSources['join-view.js'], /#10B981/i, '지도 초록을 상태색으로 쓰고 있다');
  assert.match(css, /\.strength-indicator\[data-strength[\s\S]{0,200}--cp-(ok|warn|danger)/,
    '강도 표시가 상태 토큰을 읽어야 한다');
});

test('쓰이지 않는 규칙을 들고 있지 않다', () => {
  // .features-grid 계열은 로그인 화면의 shadow DOM 안에 있는데, 실제 마크업은
  // index.html(광명 DOM)에 있다. 그림자 경계를 넘지 못하므로 한 번도 적용된 적이 없다.
  for (const dead of ['.features-grid', '.feature-card', '.feature-icon', '.signup-btn']) {
    assert.ok(!css.includes(dead), `${dead}: 적용될 수 없는 규칙이다`);
  }
});

