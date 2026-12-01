/**
 * 외부 SDK 를 "필요해진 순간"에만 불러온다.
 *
 * 셸 HTML <head> 에 동기 <script> 로 걸지 않는다. 브라우저는 CDN 의 응답을
 * 다 받을 때까지 문서 파싱을 멈추므로, 네트워크가 느리거나 CDN 이 막힌
 * 환경에서는 앱이 아예 뜨지 않는다. 게다가 sw.js 는 외부 요청을 캐시하지
 * 않기 때문에 오프라인에서는 매번 실패한다.
 */

/** src 하나당 Promise 를 한 번만 만들어 재사용한다(중복 로드 방지). */
const pending = new Map();

/**
 * 스크립트를 한 번만 로드한다.
 * @param {string} src
 * @param {{crossOrigin?: string}} [options] 일부 SDK 는 오류 보고를 위해
 *   crossorigin 을 요구한다(애드센스). 없으면 붙이지 않는다.
 * @returns {Promise<void>} 로드 실패 시 reject
 */
export function loadScriptOnce(src, options = {}) {
  if (pending.has(src)) return pending.get(src);

  const promise = new Promise((resolve, reject) => {
    // 이미 붙어 있는 태그가 있으면 다시 붙이지 않는다.
    const existing = document.querySelector(`script[src="${src}"]`);
    if (existing) {
      if (existing.dataset.loaded === 'true') { resolve(); return; }
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error(`스크립트를 불러오지 못했습니다: ${src}`)), { once: true });
      return;
    }

    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    if (options.crossOrigin) script.crossOrigin = options.crossOrigin;
    script.addEventListener('load', () => { script.dataset.loaded = 'true'; resolve(); }, { once: true });
    script.addEventListener('error', () => {
      // 실패한 Promise 를 캐시에 남겨 두면 다음 시도까지 영영 막힌다.
      // 잠깐 끊겼다 돌아온 사용자가 새로고침 없이 다시 눌러 볼 수 있어야 한다.
      pending.delete(src);
      script.remove();
      reject(new Error(`스크립트를 불러오지 못했습니다: ${src}`));
    }, { once: true });
    document.head.appendChild(script);
  });

  pending.set(src, promise);
  return promise;
}

/**
 * 캡처 엔진.
 *
 * 이것만 CDN 이 아니라 번들에서 가져온다. npm 에 있는 라이브러리라
 * 번들에 넣으면 오프라인에서도 되고 버전이 고정된다. Vite 가 동적
 * import 를 별도 청크로 잘라 주므로 첫 화면 용량에는 영향이 없다
 * (gzip 기준 70KB 남짓).
 *
 * @returns {Promise<Function>}
 */
let html2canvasPromise;
export function loadHtml2Canvas() {
  html2canvasPromise ??= import('html2canvas-pro').then(m => m.default);
  return html2canvasPromise;
}
