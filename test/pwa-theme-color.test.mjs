import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';

/**
 * 설치형(PWA)에서 안드로이드 상태 표시줄과 작업 전환기 색, 그리고 스플래시
 * 배경은 manifest 와 <meta name="theme-color"> 가 정한다. 화면 색을 바꾸면
 * 이 값들도 같이 움직여야 하는데, 서로 다른 파일에 있어서 조용히 어긋난다.
 *
 * 실제로 어긋나 있었다 — 결과 화면을 무채색으로 바꾼 뒤에도 두 값은
 * 보라(#7c3aed)로 남아, 종이색 화면 위에 보라 상태 표시줄이 얹히고
 * 스플래시가 보라로 번쩍인 뒤 밝은 앱이 뜨는 상태였다.
 */
const tokens = readFileSync(new URL('../src/styles/tokens.css', import.meta.url), 'utf8');
const manifest = JSON.parse(readFileSync(new URL('../public/manifest.json', import.meta.url), 'utf8'));
const html = readFileSync(new URL('../ionic-shell.html', import.meta.url), 'utf8');
const css = readFileSync(new URL('../src/prototype/ionic-shell.css', import.meta.url), 'utf8');
const shell = readFileSync(new URL('../src/prototype/ionic-shell.jsx', import.meta.url), 'utf8');

function token(name) {
  const m = new RegExp(`--cp-${name}\\s*:\\s*([^;]+);`).exec(tokens);
  assert.ok(m, `--cp-${name} 토큰을 찾지 못했다`);
  return m[1].trim().toLowerCase();
}

test('manifest 의 theme_color 가 화면 지면색과 같다', () => {
  assert.equal(manifest.theme_color.toLowerCase(), token('paper'));
});

test('스플래시 배경이 앱 지면색과 같다', () => {
  // 다르면 스플래시가 한 색으로 번쩍인 뒤 다른 색 앱이 뜬다.
  assert.equal(manifest.background_color.toLowerCase(), token('paper'));
});

test('첫 화면(.boot) 배경이 앱 지면색과 같다', () => {
  // 토큰 CSS 가 오기 전에 그려져 색을 직접 적는다. 다르면 앱이 뜰 때 바탕이 번쩍인다.
  const boot = /\.boot\s*\{[^}]*background:\s*(#[0-9a-fA-F]{6})/.exec(html);
  assert.ok(boot, '.boot 의 배경색을 찾지 못했다');
  assert.equal(boot[1].toLowerCase(), token('paper'));
});

test('네이티브 앱의 창 바탕도 앱 지면색과 같다', () => {
  // 웹뷰가 첫 화면을 그리기 전에는 창과 웹뷰의 바탕이 보인다. 흰색이면 앱이 희게 떴다가 회색이 된다.
  // iOS 스플래시 그림(PNG)은 아래 테스트가 따로 본다.
  const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
  const paper = token('paper');
  assert.equal(JSON.parse(read('../capacitor.config.json')).backgroundColor.toLowerCase(), paper);

  const colors = /<color name="cp_paper">(#[0-9a-fA-F]{6})<\/color>/.exec(read('../android/app/src/main/res/values/colors.xml'));
  assert.ok(colors, 'colors.xml 에 cp_paper 가 없다');
  assert.equal(colors[1].toLowerCase(), paper);
  const styles = read('../android/app/src/main/res/values/styles.xml');
  assert.match(styles, /<item name="android:windowBackground">@color\/cp_paper<\/item>/);
  assert.match(styles, /<item name="windowSplashScreenBackground">@color\/cp_paper<\/item>/);

  const launch = /<color key="backgroundColor" red="([\d.]+)" green="([\d.]+)" blue="([\d.]+)" alpha="1" colorSpace="custom" customColorSpace="sRGB"\/>/
    .exec(read('../ios/App/App/Base.lproj/LaunchScreen.storyboard'));
  assert.ok(launch, '실행 화면의 배경이 sRGB 색으로 적혀 있지 않다');
  const hex = `#${launch.slice(1).map(v => Math.round(Number(v) * 255).toString(16).padStart(2, '0')).join('')}`;
  assert.equal(hex, paper);
});

test('meta theme-color 는 지면색 하나로 고정이다', () => {
  const metas = [...html.matchAll(/<meta\s+name="theme-color"[^>]*>/g)].map(m => m[0]);
  assert.equal(metas.length, 1);
  assert.equal(/content="([^"]+)"/.exec(metas[0])[1].trim().toLowerCase(), token('paper'));
  // 라이트 전용이라 스크립트가 이 값을 바꿔 쓸 일이 없다.
  assert.doesNotMatch(html.replace(metas[0], '') + shell, /theme-color/);
});

test('OS 다크와 브라우저 자동 다크를 따르지 않는다고 선언한다', () => {
  assert.match(html, /<meta name="color-scheme" content="only light"/);
  assert.match(tokens, /:root\s*\{[^}]*color-scheme:\s*only light;/);
  // 예전에 저장된 'theme' 값은 읽지 않고 지운다.
  assert.match(html, /localStorage\.removeItem\('theme'\)/);
  assert.doesNotMatch(html + shell, /localStorage\.(?:get|set)Item\('theme'/);
});

const sources = dir => readdirSync(new URL(dir, import.meta.url), { recursive: true, withFileTypes: true })
  .filter(entry => entry.isFile() && /\.(?:m?js|jsx|css|html)$/.test(entry.name) && entry.name !== 'compasser-preview.html')
  .map(entry => join(entry.parentPath, entry.name));

test('다크 모드가 소스에 다시 들어오지 않는다', () => {
  const files = [...sources('../src/'), ...sources('../public/'), fileURLToPath(new URL('../ionic-shell.html', import.meta.url))];
  assert.ok(files.length > 50, '검사할 소스를 찾지 못했다');
  const banned = /prefers-color-scheme|data-theme|data-route-theme|\.dark\b|color-scheme:[^;]*dark|light-dark\(|ion-palette-dark|high-contrast-dark/;
  const hits = files.filter(file => banned.test(readFileSync(file, 'utf8')));
  assert.deepEqual(hits, []);
});

/**
 * 아래는 "설치해서 폰에서 쓰는 앱"으로서의 조건들이다.
 * 브라우저 탭에서는 티가 안 나지만 홈 화면에서 띄우면 바로 드러난다.
 */

test('핀치 줌을 막지 않는다', () => {
  // user-scalable=no 는 저시력 사용자에게서 확대 수단을 통째로 뺏는다.
  // 낯선 도시에서 작은 글씨의 주소를 읽어야 하는 앱이라 더 그렇다.
  const viewport = /<meta\s+name="viewport"[\s\S]*?>/.exec(html);
  assert.ok(viewport, 'viewport 메타가 없다');
  const content = /content="([^"]+)"/.exec(viewport[0])[1];
  assert.doesNotMatch(content, /user-scalable\s*=\s*no/, '핀치 줌이 막혀 있다');
  assert.doesNotMatch(content, /maximum-scale/, '최대 배율을 묶어 두면 확대가 제한된다');
  assert.match(content, /viewport-fit=cover/, '노치 대응은 유지해야 한다');
});

test('노치 아래로 내용이 숨지 않는다', () => {
  // viewport-fit=cover 를 쓰면 상태 표시줄 아래까지 내용이 들어간다.
  assert.match(css, /env\(safe-area-inset-top\)/, '위쪽 안전 영역을 비켜 주지 않는다');
});

/** 8비트 RGB/RGBA, 비인터레이스 PNG 의 한 픽셀을 #rrggbb 로 읽는다. 스플래시 검사에만 쓴다. */
function pngPixel(buffer, x, y) {
  const width = buffer.readUInt32BE(16);
  const [depth, colourType, interlace] = [buffer[24], buffer[25], buffer[28]];
  assert.ok(depth === 8 && (colourType === 2 || colourType === 6) && interlace === 0, 'RGB/RGBA 8비트 PNG 만 읽는다');
  const channels = colourType === 6 ? 4 : 3;
  const chunks = [];
  for (let at = 8; at < buffer.length;) {
    const length = buffer.readUInt32BE(at);
    if (buffer.toString('latin1', at + 4, at + 8) === 'IDAT') chunks.push(buffer.subarray(at + 8, at + 8 + length));
    at += length + 12;
  }
  const raw = inflateSync(Buffer.concat(chunks));
  const stride = width * channels;
  let previous = Buffer.alloc(stride);
  let row;
  for (let line = 0; line <= y; line++) {
    const start = line * (stride + 1);
    const filter = raw[start];
    row = Buffer.from(raw.subarray(start + 1, start + 1 + stride));
    for (let i = 0; i < stride; i++) {
      const left = i >= channels ? row[i - channels] : 0;
      const up = previous[i];
      const upLeft = i >= channels ? previous[i - channels] : 0;
      const p = left + up - upLeft;
      const paeth = Math.abs(p - left) <= Math.abs(p - up) && Math.abs(p - left) <= Math.abs(p - upLeft) ? left
        : Math.abs(p - up) <= Math.abs(p - upLeft) ? up : upLeft;
      row[i] = (row[i] + [0, left, up, (left + up) >> 1, paeth][filter]) & 0xff;
    }
    previous = row;
  }
  return `#${[...row.subarray(x * channels, x * channels + 3)].map(v => v.toString(16).padStart(2, '0')).join('')}`;
}

test('iOS 스플래시 이미지는 지면색 바탕에 나침반 로고다 (Capacitor 기본 이미지가 아니다)', () => {
  const paper = token('paper');
  const dir = '../ios/App/App/Assets.xcassets/Splash.imageset/';
  const { images } = JSON.parse(readFileSync(new URL(`${dir}Contents.json`, import.meta.url), 'utf8'));
  assert.equal(images.length, 3);
  for (const { filename } of images) {
    const png = readFileSync(new URL(dir + filename, import.meta.url));
    const size = png.readUInt32BE(16);
    assert.equal(pngPixel(png, 0, 0), paper, `${filename} 모서리`);
    assert.equal(pngPixel(png, size - 1, size - 1), paper, `${filename} 반대쪽 모서리`);
    // 나침반 원의 남색 몸통(favicon.svg #1e3a8a). 바늘 왼쪽, 원 안쪽 한 점.
    assert.equal(pngPixel(png, Math.round(size / 2 - size * 0.04), Math.round(size / 2)), '#1e3a8a', `${filename} 로고`);
  }
});

test('Android 12 미만용 스플래시 그림도 지면색 바탕에 나침반 로고다', () => {
  const res = new URL('../android/app/src/main/res/', import.meta.url);
  const files = readdirSync(res).filter(dir => dir.startsWith('drawable')).map(dir => `${dir}/splash.png`)
    .filter(file => { try { readFileSync(new URL(file, res)); return true; } catch { return false; } });
  assert.equal(files.length, 11);
  for (const file of files) {
    const png = readFileSync(new URL(file, res));
    const [width, height] = [png.readUInt32BE(16), png.readUInt32BE(20)];
    assert.equal(pngPixel(png, 0, 0), token('paper'), `${file} 모서리`);
    assert.equal(pngPixel(png, width - 1, height - 1), token('paper'), `${file} 반대쪽 모서리`);
    // 로고 지름은 짧은 변의 32%. 중심에서 지름의 30% 왼쪽은 바늘 밖, 원 안쪽 남색이다.
    const logo = Math.round(Math.min(width, height) * 0.32);
    assert.equal(pngPixel(png, Math.floor(width / 2) - Math.round(logo * 0.3), Math.floor(height / 2)), '#1e3a8a', `${file} 로고`);
  }
});

test('iOS 앱 아이콘은 스토어 아이콘과 같은 남색 바탕 나침반 바늘이다 (Capacitor 기본 이미지가 아니다)', () => {
  const png = readFileSync(new URL('../ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png', import.meta.url));
  assert.equal(png.readUInt32BE(16), 1024);
  // App Store 는 투명 채널이 있는 아이콘을 거부한다.
  assert.equal(png[25], 2, '알파 없는 RGB 여야 한다');
  assert.equal(pngPixel(png, 0, 0), '#1e3a8a');
  assert.equal(pngPixel(png, 1023, 1023), '#1e3a8a');
  // 바늘 위쪽 오른편(밝은 빨강)과 아래쪽 오른편(흰색).
  assert.equal(pngPixel(png, 516, 349), '#ef4444');
  assert.equal(pngPixel(png, 516, 675), '#ffffff');
});
