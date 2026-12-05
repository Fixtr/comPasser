/**
 * 디자인 리뷰(중간) 14·15·16·18 계약: 프로필 구분선, 로그인 비밀번호 보기, 로그인 하단 링크, 프로필 라벨 크기.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { authStyles } from '../src/domains/auth/ui/auth-style.js';
import { profileStyles } from '../src/domains/profile/ui/profile-style.js';
import { stripComments, stripSourceComments } from './helpers/style-contract.mjs';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const authCss = stripComments(authStyles);
const profileCss = stripComments(profileStyles);
const login = stripSourceComments(read('src/domains/auth/ui/login-view.js'));
const join = stripSourceComments(read('src/domains/auth/ui/join-view.js'));

/** 셀렉터 목록이 정확히 그것인 첫 규칙의 본문. */
const rule = (css, selector) => {
  const found = [...css.matchAll(/([^{}@]+)\{([^{}]*)\}/g)].find(m => m[1].trim().replace(/\s+/g, ' ') === selector);
  assert.ok(found, `${selector} 규칙을 찾지 못했다`);
  return found[2];
};

test('14: 프로필 카드 머리와 목록 줄의 구분선은 옅은 --cp-sunken 이다', () => {
  for (const selector of ['.card-header', '.list-item']) {
    assert.match(rule(profileCss, selector), /border-bottom:\s*var\(--cp-hair\) solid var\(--cp-sunken\)/, selector);
  }
});

test('18: 프로필 목록 라벨은 공용 라벨 크기 토큰을 쓴다', () => {
  assert.match(rule(profileCss, '.list-label'), /font-size:\s*var\(--cp-label-size\)/);
});

test('15: 로그인 비밀번호 칸도 회원가입과 같은 보기 토글을 둔다', () => {
  const toggle = /<div class="password-wrapper">\s*<input type="password" id="password-input"[^>]*>\s*<button type="button" id="toggle-password-btn" class="toggle-password" data-i18n-aria="togglePassword" aria-label="\$\{t\('togglePassword'\)\}" aria-pressed="false">\$\{icons\.eye\}<\/button>\s*<\/div>/;
  assert.match(join, toggle, 'join-view 의 기준 마크업이 바뀌었다');
  assert.match(login, toggle);
  assert.match(login, /autocomplete="current-password"/);
  assert.match(login, /import \{ icons \} from '..\/..\/..\/ui\/icons\.js'/);
  assert.match(login, /togglePasswordBtn\.innerHTML = type === 'password' \? icons\.eye : icons\.eyeOff/);
  // 같은 이름으로 남는 버튼이라, 지금 비밀번호가 보이는지는 눌림 상태로 알린다.
  for (const view of [join, login]) assert.match(view, /togglePasswordBtn\.setAttribute\('aria-pressed', String\(type === 'text'\)\)/);
});

test('16: 개인정보처리방침과 탈퇴 상태 확인은 맨 아래 한 줄에 · 로 잇는다', () => {
  const legal = /<div class="legal-links">\s*<a href="\$\{PRIVACY_POLICY_URL\}"[^>]*data-i18n="authPrivacyLink"[^>]*>[^<]*<\/a>\s*<span aria-hidden="true">·<\/span>\s*<a href="\/account-deletion-status"[^>]*>[^<]*<\/a>\s*<\/div>\s*`;/;
  assert.match(login, legal);
  // 회원가입 링크는 강조를 그대로 둔다.
  assert.match(login, /<div class="join-link">\s*<span data-i18n="loginNoAccount">/);
  assert.equal((login.match(/authPrivacyLink/g) || []).length, 2, '개인정보 링크는 한 번만 (data-i18n + t())');
});

test('16: 하단 법적 링크는 낮은 무게이고 터치 높이는 44px 이다', () => {
  const links = rule(authCss, '.legal-links a');
  assert.match(links, /color:\s*var\(--cp-muted\)/);
  assert.match(links, /font-size:\s*0\.85rem/);
  assert.match(links, /font-weight:\s*400/);
  assert.match(links, /min-height:\s*44px/);
  assert.match(rule(authCss, '.join-link, .login-link'), /margin-top:\s*1rem/);
});

test('로그인 Google 버튼 글자는 320px 화면에서도 한 줄이고, 넘쳐도 단어 중간에서 끊기지 않는다', () => {
  // 320px 에서 카드 좌우 여백이 32px 이면 버튼이 224px 라, 아이콘·간격·글자(약 238px)가 들어가지 않았다.
  const narrow = /@media \(max-width: 359px\) \{\s*:host \{([^}]*)\}\s*\}/.exec(authCss);
  assert.ok(narrow, '360px 미만 화면 규칙이 있어야 한다');
  assert.match(narrow[1], /padding-inline:\s*1\.25rem/);
  assert.match(rule(authCss, '.social-btn'), /word-break:\s*keep-all/);
});
