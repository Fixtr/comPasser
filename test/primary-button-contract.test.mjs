import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { itineraryStyles } from '../src/domains/itinerary/ui/itinerary-style.js';
import { renderScheduleCard } from '../src/domains/itinerary/ui/itinerary-schedule-card.js';
import { stripComments } from './helpers/style-contract.mjs';

// 스펙 5: 채운 주 버튼은 화면에 하나, 보라는 예약에만 쓰고 글자를 함께 둔다.
const read = path => readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8');
const shell = stripComments(read('prototype/ionic-shell.css'));
const css = stripComments(itineraryStyles);
const rule = (source, selector) => {
  const at = source.indexOf(`${selector} {`);
  assert.notEqual(at, -1, `${selector} 규칙이 있어야 한다`);
  return source.slice(at, source.indexOf('}', at));
};

test('홈의 채운 버튼은 하나다: 다가오는 여행이 있으면 카드의 버튼, 없으면 첫 버튼(일정 만들기)', () => {
  const filled = shell.match(/[^{}]*\.ionic-home-links[^{}]*\{[^}]*background:\s*var\(--cp-ink\)[^}]*\}/g) || [];
  assert.equal(filled.length, 1);
  // 바로 위 형제가 여행을 그린 카드(trip)일 때만 이 규칙이 빠진다. 카드가 없거나, 정의 전이거나, 읽기에 실패하면 일정 만들기가 채워진다.
  assert.match(filled[0], /(?:^|\})\s*:not\(upcoming-trip\[trip\]\) \+ \.ionic-home-links button:first-child\s*\{[^}]*color:\s*var\(--cp-surface\)/);
  const home = read('prototype/home-screen.jsx');
  assert.match(home, /className="ionic-home-links"><button onClick=\{\(\) => navigate\('\/recommend'\)\}>\{t\('shellRecommend'\)\}<\/button><button onClick=/);
  // 형제 선택자가 닿으려면 카드와 두 버튼 사이에 다른 요소가 없어야 한다.
  assert.match(home, /<upcoming-trip key=\{tripOwner\} uid=\{tripOwner\} \/>\}\s*\{\/\*[^*]*\*\/\}\s*<nav className="ionic-home-links">/);
  // 카드는 여행을 그렸을 때만 보이고 그 버튼은 늘 채워진다. 카드가 비면 trip 도 내려간다.
  const card = read('domains/itinerary/ui/upcoming-trip.js');
  const cardFilled = card.match(/[^{};\n]*\{[^}]*background:\s*var\(--cp-ink\)[^}]*\}/g) || [];
  assert.equal(cardFilled.length, 1);
  assert.match(cardFilled[0], /^\s*button \{[^}]*background:var\(--cp-ink\); color:var\(--cp-surface\);/);
  assert.match(card, /this\.hidden = !this\.trip;\n[^\n]*\n[^\n]*\n\s*this\.toggleAttribute\('trip', Boolean\(this\.trip\)\);/);
});

test('상세 폼의 생성 복구 버튼은 테두리다(주 버튼은 폼의 검토)', () => {
  assert.match(read('prototype/ionic-screens.jsx'), /phase === 'form' && canRecover && <IonButton fill="outline"/);
});

test('휴대폰 일정 목록: 이동 줄과 다시 만들기는 채우지 않는다(시트의 채운 버튼은 저장 하나, 지도 위는 길찾기 하나)', () => {
  assert.match(rule(css, ':host([mobile-summary]) .leg-row'), /background:\s*transparent/);
  assert.match(rule(css, '.rebuild-btn'), /background:\s*transparent/);
  assert.doesNotMatch(css, /\.(leg-row|rebuild-btn)[^{}]*\{[^}]*background:\s*var\(--cp-ink\)/);
  // 지도 위에서 잉크로 채운 것은 '다음 장소' 패널의 길찾기뿐이다(둥근 버튼·날짜 알약은 유리).
  const mapFilled = (shell.match(/[^{}]*\.ionic-(?:result-(?:back|share)|day-pill|next-place)[^{}]*\{[^}]*background:\s*var\(--cp-ink\)[^}]*\}/g) || []).map(found => found.slice(0, found.indexOf('{')).trim());
  assert.deepEqual(mapFilled, ['.ionic-next-place button']);
});

test("일정 카드의 '확정' 배지는 보라 글자·테두리에 글자를 함께 둔다", () => {
  const badge = rule(css, '.anchor-badge');
  assert.match(badge, /[^-]color:\s*var\(--cp-anchor\)/);
  assert.match(badge, /border:\s*1px solid var\(--cp-anchor\)/);
  assert.doesNotMatch(badge, /background/);
  assert.match(read('domains/itinerary/ui/itinerary-schedule-card.js'),
    /scheduleItem\.type === 'AnchorSchedule' && scheduleItem\.flexible !== true \? `<span class="anchor-badge" data-i18n="anchorBadge">\$\{t\('anchorBadge'\)\}<\/span>` : ''/);
  // 시각을 맡긴 꼭 갈 곳(flexible)은 예약이 아니다. 탑승권·출발 카드와 같은 기준이다.
  const anchor = { title: 'A', time: '10:00', endTime: '11:00', location: 'x', type: 'AnchorSchedule' };
  assert.match(renderScheduleCard(anchor, 0, false), /anchor-badge/);
  assert.doesNotMatch(renderScheduleCard({ ...anchor, flexible: true }, 0, false), /anchor-badge/);
  // 방문 완료로 흐려질 때 배지는 빼 둔다(본문과 같이 흐리면 보라가 옅어진다).
  assert.match(css, /\.schedule-card\[data-visited\] \.schedule-title-row > :not\(\.anchor-badge\) \{ opacity: \.75; \}/);
});

test('출발 카드의 보라는 예약일 때만이고 배경에는 쓰지 않는다', () => {
  assert.match(rule(css, '.departure-card:not([data-state="next"])'), /border-color:\s*var\(--cp-anchor\)/);
  assert.match(rule(css, '.departure-card:not([data-state="next"]) span:first-child'), /color:\s*var\(--cp-anchor\)/);
  // 휴대폰 목록의 카드: 예약으로 떠나는 카드 안의 출발 안내. 목록에서 카드 이름보다 크지 않은 굵은 줄이고 이동·여유는 그 아래 작은 줄이다.
  assert.match(rule(css, ':host([mobile-summary]) .card-departure'), /color:\s*var\(--cp-anchor\)/);
  const rem = (selector, property = 'font-size') => Number(rule(css, selector).match(new RegExp(`${property}:\\s*([\\d.]+)rem`))[1]);
  assert.equal(rem(':host([mobile-summary]) .card-departure strong'), 0.95);
  assert.match(rule(css, ':host([mobile-summary]) .card-departure strong'), /font-weight:\s*700/);
  assert.ok(rem(':host([mobile-summary]) .card-departure strong') <= rem(':host([mobile-summary]) #timeline-container .schedule-title'), 'departure advice outgrows the card title');
  assert.match(rule(css, '.departure-card strong'), /font-size:\s*1\.25rem/);
  assert.equal(rem(':host([mobile-summary]) .card-departure span'), 0.8);
  const card = read('domains/itinerary/ui/departure-card.js');
  assert.match(card, /querySelectorAll\('#timeline-container > \.timeline-item > \.schedule-card'\)\[legIndex\]/);
  assert.match(card, /\[main, detail\]\.filter\(Boolean\)\.forEach\(\(text, index\) => box\.append\(Object\.assign\(document\.createElement\(index \? 'span' : 'strong'\)/);
  // 보라 배경은 번호 노드 하나뿐이고 글자는 surface 다(잉크나 고정 흰색은 대비가 모자란다).
  const backgrounds = css.match(/[^{}]*\{[^}]*background:\s*var\(--cp-anchor\)[^}]*\}/g) || [];
  assert.equal(backgrounds.length, 1);
  assert.match(backgrounds[0], /[^-]color:\s*var\(--cp-surface\)/);
  // 초록과 파랑은 버튼·배지에 쓰지 않는다.
  assert.doesNotMatch(css, /\.(anchor-badge|departure-card|card-departure|leg-row)[^{}]*\{[^}]*--cp-(start|stop)/);
});
