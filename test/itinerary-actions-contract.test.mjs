/**
 * 결과 화면의 조작 묶음 — 손가락이 닿는 자리에 관한 규칙.
 *
 * 이 화면은 하루치 일정이 세로로 길게 이어진다. 그런데 "이 일정 저장하기"가
 * 그 **맨 끝**에 있었다. 만든 일정을 저장하려면 하루를 전부 스크롤해서
 * 내려가야 했다는 뜻이다. 보드의 작업 순서 2번이 "주 버튼을 하단 고정 +
 * env(safe-area-inset-bottom)" 이라고 적어 둔 것이 이것이다.
 *
 * 함께 지키는 것 하나 더 — **들어올리기로 상태를 말하지 않는다.**
 * 이 방향에는 그림자가 없다. 그림자 없이 2px 올라가기만 하면 떠오르는
 * 것이 아니라 그냥 흔들리는 것으로 보이고, 손가락 기기에는 hover 자체가
 * 없어서 그 노력이 아무에게도 닿지 않는다. 상태는 잉크 반전이나 테두리로
 * 말한다.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { itineraryStyles } from '../src/domains/itinerary/ui/itinerary-style.js';
import { readItineraryViewSource } from './helpers/itinerary-view-sources.mjs';
import { stripComments, stripSourceComments, assertTouchTargets } from './helpers/style-contract.mjs';

const css = stripComments(itineraryStyles);
const view = stripSourceComments(
  readItineraryViewSource());

/** 한 셀렉터의 선언 블록을 떼어 온다. */
function block(selector) {
  const re = new RegExp(`${selector.replace('.', '\\.')}\\s*\\{([^}]*)\\}`);
  const m = re.exec(css);
  assert.ok(m, `${selector} 규칙이 없다`);
  return m[1];
}

test('주 버튼이 엄지가 닿는 자리에 머문다', () => {
  const body = block('.actions-primary');
  assert.match(body, /position\s*:\s*sticky/, '스크롤을 따라오지 않으면 맨 끝까지 내려가야 한다');
  // 화면 끝에서 띄운 알약이다(소프트 미니멀). 띄운 거리에 홈 표시줄 자리를 더한다.
  assert.match(body, /bottom\s*:\s*calc\(0\.75rem \+ env\(safe-area-inset-bottom, 0px\)\)/, '아래쪽에 떠 있지 않다');
  assert.match(body, /border-radius\s*:\s*var\(--cp-pill\)/, '떠 있는 줄은 알약이다');
  assert.match(body, /display\s*:\s*flex/, '다시 만들기와 저장이 한 줄에 놓인다');
  assert.match(css, /\.actions-primary > button \{[^}]*min-height: 44px;/, '떠 있는 줄의 두 버튼도 44px 이다');
});

test('홈 인디케이터 아래로 버튼이 숨지 않는다', () => {
  const body = block('.actions-primary');
  assert.match(body, /env\(safe-area-inset-bottom/,
    'iPhone 홈 인디케이터·안드로이드 제스처 바 자리를 비켜 줘야 한다');
});

test('머무는 막대는 유리다: 틴트는 흐림과 함께만, 못 흐리면 불투명', () => {
  // 틴트만으로는 밑으로 지나가는 일정이 비쳐 버튼과 겹친다. 흐림이 함께 있어야 한다.
  const body = block('.actions-primary');
  assert.match(body, /background\s*:\s*var\(--cp-glass\)/, '유리 틴트 토큰을 읽어야 한다');
  assert.match(body, /-webkit-backdrop-filter\s*:\s*blur\(12px\)/, 'Safari·WKWebView 15~17 은 접두사 꼴만 안다');
  assert.match(body, /[;\s]backdrop-filter\s*:\s*blur\(12px\)/, '틴트는 흐림과 함께만 쓴다');
  // 흰 선은 흰 카드가 밑으로 지나갈 때 사라졌다. 회색 선은 흰 카드 위에서도, 회색 지면 위에서도 남는다.
  assert.match(body, /border\s*:\s*var\(--cp-hair\) solid var\(--cp-sunken\)/, '흰 카드 위에서도 알약 가장자리가 서야 한다');
  assert.doesNotMatch(body, /solid var\(--cp-surface\)/);
  // 흐림을 못 쓰는 브라우저는 예전의 불투명한 지면색으로 돌아간다.
  assert.match(css, /@supports not \(\(backdrop-filter: blur\(1px\)\) or \(-webkit-backdrop-filter: blur\(1px\)\)\)\s*\{\s*\.actions-primary\s*\{\s*background\s*:\s*var\(--cp-paper\)/);
});

test('조작 묶음의 배치는 CSS 에 있다', () => {
  // 예전에는 이 묶음이 마크업의 style="display: flex; …" 였다. 배치가
  // 로직 파일에 박히면 스타일 계약이 지나가고, 화면마다 갈라진다.
  assert.match(css, /\.itinerary-actions\s*\{/, '.itinerary-actions 규칙이 없다');
  const markup = /<div[^>]*class="itinerary-actions"[^>]*>/.exec(view);
  assert.ok(markup, 'class="itinerary-actions" 를 쓰는 자리가 없다');
  assert.ok(!/style\s*=/.test(markup[0]),
    `조작 묶음에 인라인 스타일이 남아 있다: ${markup[0]}`);
});

test('주 버튼 상자는 조작 묶음 밖에 있다', () => {
  // sticky 요소는 부모 상자를 벗어나지 못한다. 조작 묶음(.itinerary-actions)
  // 안에 두면 미끄러질 자리가 버튼 한 개 높이뿐이라, sticky 를 적어 놔도
  // 아무 일도 일어나지 않는다 — 실제로 처음에 그렇게 넣었다가 걸렸다.
  const group = /<div class="itinerary-actions">([\s\S]*?)<\/div>/.exec(view);
  assert.ok(group, '.itinerary-actions 묶음을 찾지 못했다');
  assert.ok(!group[1].includes('actions-primary'),
    '주 버튼 상자가 조작 묶음 안에 들어가 있다 — 그러면 sticky 가 동작하지 않는다');
});

test('조작 버튼도 손가락 크기를 지킨다', () => {
  assertTouchTargets(css, 'itinerary-actions',
    ['.save-btn', '.share-btn', '.download-btn']);
});

test('들어올리기로 상태를 말하지 않는다', () => {
  // 그림자가 없는 방향에서 2px 올라가기만 하면 떠오르는 게 아니라 흔들린다.
  // 게다가 손가락 기기에는 hover 가 없어서 아무에게도 닿지 않는다.
  const lifts = css.match(/transform\s*:\s*(translateY\(-[\d.]+|scale\(1\.[1-9])/g) || [];
  assert.deepEqual(lifts, [],
    '상태는 잉크 반전이나 테두리로 말한다\n' + [...new Set(lifts)].join('\n'));
});

test('편집 줄은 편집 토글·수정 표시·되돌리기·저장을 한 상자에 담고, 하루치 일정과 같은 부모 안에 있다', () => {
  // sticky 는 부모 상자 안에서만 미끄러진다. 일정 목록을 품은 #results-content 의 자식이어야 끝까지 따라온다.
  const bar = /<div id="results-content">[\s\S]*?<div id="edit-bar">([\s\S]*?)<\/div>/.exec(view);
  assert.ok(bar, '#results-content 안에 #edit-bar 가 없다');
  const ids = [...bar[1].matchAll(/id="([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(ids, ['day-modified', 'undo-deletion-btn', 'edit-mode-btn', 'edit-bar-save-btn']);
  assert.match(bar[1], /<button type="button" id="edit-bar-save-btn" class="save-btn"/, '저장 모양과 저장 상태 규칙(.save-btn)을 그대로 쓴다');
});

test('편집 줄은 휴대폰 편집 모드에서만 위에 붙고, 그때는 아래 저장 줄이 물러난다', () => {
  // 넓은 화면과 읽기 모드는 예전 배치 그대로다: 상자가 없는 것처럼 자식들이 제자리에 흐른다.
  assert.match(block('#edit-bar'), /display\s*:\s*contents/);
  assert.match(css, /#edit-bar-save-btn\s*\{\s*display\s*:\s*none/);
  const phone = /@media \(max-width: 899px\) \{([\s\S]*)/.exec(css)?.[1] || '';
  const pinned = /:host\(\[mobile-summary\]\[edit-mode\]\) #edit-bar\s*\{([^}]*)\}/.exec(phone);
  assert.ok(pinned, '휴대폰 편집 모드의 #edit-bar 규칙이 없다');
  assert.match(pinned[1], /position\s*:\s*sticky/);
  assert.match(pinned[1], /top\s*:\s*0/);
  // 아무 토큰이나 받으면 유리 틴트도 통과한다. 유리는 아래 저장 줄 하나다.
  assert.match(pinned[1], /background\s*:\s*var\(--cp-paper\)/, '밑으로 지나가는 일정이 비치지 않는다');
  assert.match(phone, /:host\(\[mobile-summary\]\[edit-mode\]\) #actions-primary\s*\{\s*display\s*:\s*none/);
  // 저장할 것이 없거나 일정이 없으면 위 저장 버튼도 아래 줄처럼 보이지 않는다.
  // :has() 없이 보여야 한다. 지원하지 않는 WebView 에서는 아래 줄만 숨고 위 저장이 나오지 않는다.
  assert.match(phone, /:host\(\[mobile-summary\]\[edit-mode\]\) #results:not\(\[data-saved\]\) #edit-bar-save-btn\s*\{[^}]*display\s*:\s*(block|inline-block|inline-flex)/);
  assert.doesNotMatch(phone, /:has\([^)]*\)[^{]*#edit-bar-save-btn/);
  // 편집 모드는 일정이 있고 고칠 수 있을 때만 켜진다. 그래야 빈 편집 줄이나 읽기 전용 화면의 저장이 생기지 않는다.
  assert.match(view, /this\.toggleAttribute\?\.\('edit-mode', editModeOn && hasPlan && this\.canEdit\(\)\);/);
});
