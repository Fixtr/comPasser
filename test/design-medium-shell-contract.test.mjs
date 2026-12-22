/**
 * 디자인 리뷰(중간·낮음) 셸 계약: 17(확인 대화상자 포커스·플래너 나가기 문구), 28(오프라인 일정 카드),
 * 29(지구본 선택색), 33(시트 반경), 34(도시 버튼과 나라 부제), 35(로고 워드마크·프로필의 홈으로).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { stripComments, stripSourceComments } from './helpers/style-contract.mjs';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const css = stripComments(read('src/prototype/ionic-shell.css'));
const screens = stripSourceComments(read('src/prototype/ionic-screens.jsx'));
const shell = stripSourceComments(read('src/prototype/ionic-shell.jsx'));
const i18n = read('src/utils/i18n.js');

/** 셀렉터 목록이 정확히 그것인 마지막 규칙의 본문(뒤 규칙이 앞 규칙을 덮으므로). */
const rule = (source, selector) => {
  const found = [...source.matchAll(/([^{}@]+)\{([^{}]*)\}/g)].filter(m => m[1].trim().replace(/\s+/g, ' ') === selector).at(-1);
  assert.ok(found, `${selector} 규칙을 찾지 못했다`);
  return found[2];
};
/** ko 사전과 en 사전의 값(정의 순서대로). */
const values = key => [...i18n.matchAll(new RegExp(`^\\s{8}${key}:\\s*"([^"]*)"`, 'gm'))].map(m => m[1]);

test('17: 확인 대화상자 버튼은 앱과 같은 잉크 포커스 링을 쓴다', () => {
  const dialog = read('src/utils/confirm-dialog.js');
  assert.match(dialog, /#\$\{HOST_ID\} button:focus-visible\s*\{\s*outline:\s*2px solid var\(--cp-ink\);\s*outline-offset:\s*2px;?\s*\}/);
});

test('17: 나가기 질문마다 버튼이 무엇이 사라지는지 말하고, 예/아니오는 남지 않는다', () => {
  assert.deepEqual(values('planLeaveDiscard'), ['나가기(입력값 삭제)', 'Leave (discard input)']);
  assert.deepEqual(values('planLeaveKeep'), ['계속 작성', 'Keep editing']);
  assert.deepEqual(values('resultLeaveDiscard'), ['나가기(일정 삭제)', 'Leave (discard itinerary)']);
  assert.deepEqual(values('resultLeaveStay'), ['계속 보기', 'Keep viewing']);
  assert.deepEqual(values('resultEditsLeaveDiscard'), ['나가기(변경 삭제)', 'Leave (discard changes)']);
  assert.deepEqual(values('resultEditsKeep'), ['계속 편집', 'Keep editing']);
  assert.deepEqual(values('planLeaveYes'), []);
  const guard = stripSourceComments(read('src/prototype/plan-exit-guard.js'));
  assert.match(guard, /confirm: 'planLeaveDiscard', cancel: 'planLeaveKeep'/);
  assert.match(guard, /confirmText: t\(blocker\.confirm\), cancelText: t\(blocker\.cancel\)/);
  const screens = stripSourceComments(read('src/prototype/ionic-screens.jsx'));
  assert.match(screens, /confirm: 'resultEditsLeaveDiscard',\s*cancel: 'resultEditsKeep'/);
  assert.match(screens, /confirmText: t\('resultLeaveDiscard'\), cancelText: t\('resultLeaveStay'\)/);
});

test('28: 오프라인 일정의 장소는 흰 카드이고 일차는 번역된다', () => {
  const card = rule(css, '.offline-day article');
  assert.match(card, /background:\s*var\(--cp-surface\)/);
  assert.match(card, /border-radius:\s*var\(--cp-radius-card\)/);
  assert.match(card, /padding:\s*16px/);
  assert.doesNotMatch(screens, />Day \{day\.day\}/);
  assert.match(screens, /className="offline-day"><h2>\{t\('day_n'\)\.replace\('\{0\}', day\.day\)\} · \{day\.date\}<\/h2>/);
});

test('29: 지구본의 선택은 보라가 아니라 브랜드 블루다', () => {
  assert.match(rule(css, '.globe-stage path.globe-selected'), /fill:\s*var\(--cp-brand\)/);
  const marker = rule(css, '.globe-marker.globe-selected');
  assert.match(marker, /fill:\s*var\(--cp-surface\)/);
  assert.match(marker, /stroke:\s*var\(--cp-brand\)/);
  const globeRules = [...css.matchAll(/([^{}@]+)\{([^{}]*)\}/g)].filter(m => /globe/.test(m[1]));
  for (const [, selector, body] of globeRules) assert.doesNotMatch(body, /--cp-anchor/, selector.trim());
});

test('33: 결과 시트의 위 모서리는 카드 반경 토큰 하나다', () => {
  assert.match(rule(css, '.ionic-result-sheet'), /--border-radius:\s*var\(--cp-radius-card\) var\(--cp-radius-card\) 0 0/);
  assert.doesNotMatch(css, /--border-radius:\s*(?:22px 22px|18px 18px)/);
});

test('34: 도시 버튼은 나라 카드처럼 왼쪽 정렬·64px이고, 도시 화면에 나라 부제가 있다', () => {
  const city = rule(css, '.flow-page .city-grid button');
  assert.match(city, /min-height:\s*64px/);
  assert.match(city, /text-align:\s*left/);
  const picker = stripSourceComments(read('src/prototype/country-picker.jsx'));
  assert.match(picker, /export function CountrySubtitle\(\{ code \}\)/);
  assert.match(picker, /<span aria-hidden="true">\{countryFlag\(code\)\}<\/span> \{t\(`country\$\{code\}`\)\}/);
  const destination = stripSourceComments(read('src/prototype/destination-screen.jsx'));
  // 추천 장소·추천 코스(ionic-screens)와 여행지 고르기(destination-screen) 세 곳의 도시 단계.
  assert.equal((screens.match(/\{country && !city && <CountrySubtitle code=\{country\} \/>\}/g) || []).length, 2);
  assert.equal((destination.match(/\{country && !city && <CountrySubtitle code=\{country\} \/>\}/g) || []).length, 1);
});

test('35: 로고는 테두리 없는 워드마크이고, 탭 바가 있는 프로필에는 홈으로 버튼이 없다', () => {
  const wordmark = rule(css, '.ionic-page-nav>.ionic-wordmark');
  assert.match(wordmark, /border-color:\s*transparent/);
  assert.match(wordmark, /background:\s*transparent/);
  assert.doesNotMatch(wordmark, /min-height/, '공용 규칙의 44px 높이를 그대로 쓴다');
  assert.equal((screens.match(/<button className="ionic-wordmark" onClick=\{\(\) => window\.navigate\('\/home'\)\}>ComPasser<\/button>/g) || []).length, 2);
  assert.match(shell, /<Link className="ionic-wordmark" to="\/">ComPasser<\/Link>/);
  assert.doesNotMatch(screens, /profileGoHome/);
  assert.deepEqual(values('profileGoHome'), []);
  // 언어 버튼만 남은 줄에서도 오른쪽에 둔다.
  assert.match(rule(css, '.ionic-page-nav>:only-child'), /margin-left:\s*auto/);
});
