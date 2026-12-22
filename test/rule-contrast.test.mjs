import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const tokens = readFileSync(new URL('../src/styles/tokens.css', import.meta.url), 'utf8');
const token = name => tokens.match(new RegExp(`--cp-${name}:\\s*(#[0-9a-fA-F]{6})`))[1];
const luminance = hex => {
  const [r, g, b] = [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16) / 255)
    .map(value => (value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

test('테두리 색을 글자 뒤 배경으로 쓰지 않는다', () => {
  const style = readFileSync(new URL('../src/domains/itinerary/ui/itinerary-style.js', import.meta.url), 'utf8');
  assert.doesNotMatch(style, /\.rec-btn\.direction:hover\s*\{\s*background:\s*var\(--cp-rule\)/);
});

test('버튼·입력칸 테두리는 어느 배경에서도 3:1 이상이다 (WCAG 1.4.11)', () => {
  for (const background of ['paper', 'surface', 'sunken']) {
    assert.ok(contrast(token('rule'), token(background)) >= 3, background);
  }
});

test('예약 보라는 글자 4.5:1, 테두리 3:1 을 넘는다 (WCAG 1.4.3, 1.4.11)', () => {
  // 배지와 출발 카드는 surface 위, 화면 바탕은 paper, 눌린 영역은 sunken. 번호 노드는 보라 배경에 surface 글자다.
  for (const background of ['paper', 'surface', 'sunken']) {
    assert.ok(contrast(token('anchor'), token(background)) >= 4.5, background);
  }
});

test('구글 지도 출처 표기의 글자색은 흰 카드와 지면에서 4.5:1 을 넘는다 (WCAG 1.4.3)', () => {
  for (const background of ['surface', 'paper']) {
    assert.ok(contrast(token('google-attribution'), token(background)) >= 4.5, background);
  }
});

test('카드·지면·눌린 영역은 선 없이도 명도 차로 갈린다', () => {
  // 카드는 테두리 대신 지면과의 명도 차로 구분한다. 두 층이 같은 값으로 돌아가면 카드가 사라진다.
  assert.ok(contrast(token('surface'), token('paper')) >= 1.1, 'surface/paper');
  assert.ok(contrast(token('paper'), token('sunken')) >= 1.1, 'paper/sunken');
});

test('본문과 보조 글자는 어느 지면에서도 4.5:1 을 넘는다 (WCAG 1.4.3)', () => {
  // 보조 글자는 한 단계로 통일한다. 채운 버튼의 hover(fill-strong)와 상태색 옅은 배경 위에도 놓인다.
  assert.equal(token('ink-2'), '#52525B');
  assert.equal(token('muted'), token('ink-2'));
  for (const text of ['ink', 'ink-2', 'muted']) {
    for (const background of ['paper', 'surface', 'sunken', 'fill-strong', 'ok-bg', 'warn-bg', 'danger-bg']) {
      assert.ok(contrast(token(text), token(background)) >= 4.5, `${text} on ${background}`);
    }
  }
});

test('새 브랜드 컬러와 포인트 텍스트는 4.5:1 을 넘는다 (WCAG 1.4.3)', () => {
  assert.ok(contrast(token('brand'), token('surface')) >= 4.5, 'brand on surface');
  assert.ok(contrast(token('brand-hover'), token('surface')) >= 4.5, 'brand-hover on surface');
  assert.ok(contrast(token('brand-ink'), token('brand-soft')) >= 4.5, 'brand-ink on brand-soft');
  assert.ok(contrast(token('accent-ink'), token('accent-soft')) >= 4.5, 'accent-ink on accent-soft');
});

test('상태색 글자는 제 옅은 배경·카드·지면에서 4.5:1 을 넘는다 (WCAG 1.4.3)', () => {
  // 눌린 영역(sunken)은 뺐다. ok·warn 은 거기서 4.08 이라 그 위에는 상태색 글자를 두지 않는다.
  for (const status of ['ok', 'warn', 'danger']) {
    for (const background of [`${status}-bg`, 'surface', 'paper']) {
      assert.ok(contrast(token(status), token(background)) >= 4.5, `${status} on ${background}`);
    }
  }
});

// 일정 화면은 다크로만 보이다가 라이트 전용이 됐다. 그때 드러난 네 곳을 지킨다.
const style = readFileSync(new URL('../src/domains/itinerary/ui/itinerary-style.js', import.meta.url), 'utf8');
const block = selector => style.slice(style.indexOf(selector)).match(/\{([^}]*)\}/)[1];
const tokenOf = (css, property) => token(css.match(new RegExp(`(?:^|[;\\s])${property}:\\s*var\\(--cp-([a-z0-9-]+)\\)`))[1]);
// 불투명도로 흐린 글자가 배경 위에서 실제로 보이는 색.
const faded = (foreground, background, opacity) => '#' + [1, 3, 5].map(at =>
  Math.round(opacity * parseInt(foreground.slice(at, at + 2), 16) + (1 - opacity) * parseInt(background.slice(at, at + 2), 16))
    .toString(16).padStart(2, '0')).join('');

test('유리 위의 글자와 테두리는 뒤가 검정이어도 4.5:1, 3:1 을 넘는다', () => {
  // 틴트 뒤에 무엇이 오는지는 정할 수 없다: 지도 타일(남의 것이라 검정까지), 잉크 글자, 예약 보라, 지면.
  // 흐림은 뒤를 평균낼 뿐 밝히지 않으므로 틴트를 그 색 위에 겹친 값이 최악이다.
  const [r, g, b, alpha] = tokens.match(/--cp-glass:\s*rgba\(([^)]+)\)/)[1].split(',').map(Number);
  const tint = '#' + [r, g, b].map(channel => channel.toString(16).padStart(2, '0')).join('');
  for (const behind of ['#000000', token('ink'), token('anchor'), token('paper')]) {
    const fill = faded(tint, behind, alpha);
    assert.ok(contrast(token('ink'), fill) >= 4.5, `ink on glass over ${behind}`);
    assert.ok(contrast(token('rule-hard'), fill) >= 3, `rule-hard on glass over ${behind}`);
  }
});

test('카드 칩의 글자는 제 바탕에서 4.5:1 을 넘는다 (WCAG 1.4.3)', () => {
  // 체류 칩은 지면 회색, 영업 칩은 옅은 초록, 영업 종료 칩은 옅은 경고색이다. 칩은 흰 카드 위에 있고, 방문 완료로 흐려지지 않는다.
  for (const selector of ['.stop-chip {', '.stop-chip-open {', '.stop-chip-closing {']) {
    const chip = block(selector);
    assert.ok(contrast(tokenOf(chip, 'color'), tokenOf(chip, 'background')) >= 4.5, selector);
  }
  // 설명 한 줄과 영업시간 문장은 보조 글자색이다.
  assert.equal(tokenOf(block('.stop-desc {'), 'color'), token('ink-2'));
});

test('이동 거리와 장소 추가 버튼은 글자를 흐리지 않는다', () => {
  assert.doesNotMatch(block('.transit-distance {'), /opacity/);
  assert.doesNotMatch(block('.insert-slot-btn {'), /opacity\s*:/);
  // 날짜 탭은 눌린 회색 위에 있다. 날짜를 .75 로 흐리면 4.14:1 로 떨어진다.
  assert.doesNotMatch(block('.day-tab-btn .tab-date {'), /opacity/);
});

test('다녀온 카드는 흐려져도 본문과 보조 글자가 4.5:1 을 넘는다', () => {
  // 칩은 흐리지 않는다: .85 로 흐리면 옅은 초록 칩이 3.51:1, 회색 칩이 4.49:1 이다.
  const opacity = Number(style.match(/\.schedule-card\[data-visited\] > :not\(\.visited-btn, \.schedule-title-row, \.stop-chips\)[^{]*\{ opacity: ([\d.]+); \}/)[1]);
  for (const text of ['ink', 'ink-2', 'muted']) {
    assert.ok(contrast(faded(token(text), token('surface'), opacity), token('surface')) >= 4.5, `${text} at ${opacity}`);
  }
  // 카드 안의 눌린 회색 판은 글자와 함께 흐려진다. 보조 글자색으로는 4.00:1 이라 판 위 글자는 따로 올린다.
  const selector = '.schedule-card[data-visited] :is(';
  const onPanel = style.slice(style.indexOf(selector) + selector.length).split(')')[0].split(',').map(part => part.trim());
  // 눌린 판 자신과, 그 안에서 제 글자색을 따로 정하는 요소들.
  // 회색으로 채운 카드 안 버튼·칩(링크 배지, 메모 칩, 항목 편집)도 같은 판이다.
  for (const name of ['.quick-info-box', '.info-value', '.info-label', '.rec-item', '.rec-btn', '.nav-btn', '.action-link-badge', '.stop-note-label', '.item-edit-btn']) {
    assert.ok(onPanel.includes(name), `${name} 의 글자를 올리지 않았다`);
  }
  const text = tokenOf(block(selector), 'color');
  assert.ok(contrast(faded(text, token('surface'), opacity), faded(token('sunken'), token('surface'), opacity)) >= 4.5, `sunken panel at ${opacity}`);
});

test('대비 때문에 둔 선은 제 채움색과 놓이는 바탕 양쪽에 3:1 을 넘는다 (WCAG 1.4.11)', () => {
  // 채움색이 바탕과 거의 같아(1.02~1.23:1) 선이 유일한 경계인 두 곳. 선을 빼거나 옅은 토큰으로 바꾸면 경계가 사라진다.
  // 글자가 적힌 버튼(길찾기 배지, 안내 한 줄)은 글자가 버튼임을 알리므로 이 목록에 없다. 선 없이 회색으로 채운다.
  const lineOf = (css, property) => token(css.match(new RegExp(`(?:^|[;\\s])${property}:[^;]*var\\(--cp-([a-z0-9-]+)\\)`))[1]);
  for (const selector of ['.action-link-badge {', '.notice-line:not([hidden]) {']) {
    assert.match(block(selector), /border:\s*1px solid transparent/, selector);
    assert.match(block(selector), /background:\s*var\(--cp-sunken\)/, selector);
  }
  const cases = [
    ['.rain-banner, .stop-notes-status {', 'border', 'paper'],
  ];
  for (const [selector, property, ground] of cases) {
    const css = block(selector);
    const line = lineOf(css, property);
    assert.ok(contrast(line, tokenOf(css, 'background')) >= 3, `${selector} 선과 채움색`);
    assert.ok(contrast(line, token(ground)) >= 3, `${selector} 선과 ${ground}`);
  }
});
