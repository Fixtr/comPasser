/**
 * 여행 폼 스타일 — 결과 화면(itinerary-style.js)과 같은 계약을 따른다.
 *
 * 규칙 하나: **UI 는 무채색, 색은 지도 마커 규칙에만.**
 * 그래서 이 파일에서 유일하게 색이 나오는 곳은 `.anchor-item` 의 왼쪽 띠다.
 * 결과 화면의 고정 일정 카드가 쓰는 --cp-anchor 와 같은 값이라, 입력할 때
 * 본 보라 띠가 결과 타임라인과 지도 핀에서 그대로 다시 나온다.
 *
 * 형태(회색 지면 위 선 없는 흰 카드, 입력칸·주 버튼은 3:1 테두리, 보조 버튼·칩은 회색 채움, 모두 14px 모서리, 카드 안의 판은 눌린 회색, 그림자 없음)는
 * 세 가지를 동시에 산다 —
 * 야외 가독성, 저사양 안드로이드 렌더 비용, html2canvas 캡처 호환.
 */
export const travelFormStyles = `
        :host {
          display: block;
          background: var(--cp-surface);
          color: var(--cp-ink);
          font-family: var(--cp-font);
          border-radius: var(--cp-radius-card);
          padding: 2rem;
          container-type: inline-size;
        }

        /* 폰에서는 2rem 이 양쪽으로 64px 를 먹는다. 390px 화면에서 그 폭이면
           날짜 문자열이 칸을 넘는다. 컨테이너 쿼리로는 자기 자신을 못 고치니
           여기만 미디어 쿼리를 쓴다. */
        @media (max-width: 480px) {
          :host {
            padding: 1.25rem 1rem;
          }
        }

        h1, h2 {
          font-size: 1.25rem;
          font-weight: 700;
          letter-spacing: -0.01em;
          color: var(--cp-ink);
          margin: 0 0 0.5rem;
          padding-bottom: 0.6rem;
        }

        /* 화면 전환(focusHeading)이 초점을 준 제목. 키보드로 닿는 곳이 아니라 테두리를 그리지 않는다. */
        h1[tabindex="-1"]:focus, h2[tabindex="-1"]:focus { outline: none; }

        /* 첫 섹션 제목 아래에 고른 값(칩)과 "다시 선택하기" 링크를 둔다. */
        .section-head-actions { display: flex; flex-wrap: wrap; align-items: center; row-gap: 0; column-gap: 0.75rem; margin-bottom: 0.5rem; }

        .trip-destination-summary { margin: 0; color: var(--cp-ink-2); }

        .optional-note {
          font-size: 0.85rem;
          font-weight: 400;
          color: var(--cp-muted);
        }

        .link-btn {
          background: none;
          border: none;
          padding: 0;
          color: var(--cp-brand-ink);
          font-family: inherit;
          font-size: 0.84rem;
          font-weight: 700;
          text-decoration: underline;
          text-underline-offset: 3px;
          white-space: nowrap;
          cursor: pointer;
        }

        .link-btn:hover,
        .link-btn:focus-visible {
          color: var(--cp-brand-hover);
        }

        .subtitle {
          color: var(--cp-muted);
          margin: 0 0 1.5rem;
          font-size: 0.9rem;
          line-height: 1.55;
        }

        .form-section {
          margin-bottom: 2.25rem;
        }

        @container (min-width: 850px) {
          #travel-form {
            display: grid;
            grid-template-columns: minmax(0, 1.15fr) minmax(0, 0.85fr);
            column-gap: 2rem;
          }
          #travel-form > .submit-row { grid-column: 1 / -1; }
        }

        .location-heading { display: flex; align-items: center; justify-content: space-between; gap: 1rem; }
        .location-heading label { margin-bottom: 0; }
        .location-heading h2 { margin: 0; }
        .form-group > .location-heading { min-height: 44px; margin-bottom: 0.4rem; }
        /* 안에 흰 카드가 놓이므로 지면색이다. 그림자가 없으니 테두리가 상자의 윤곽이다. */
        #discovery-dialog, #stay-dialog { width: min(960px, calc(100vw - 2rem)); max-height: calc(100dvh - 2rem); overflow: auto; padding: 1.5rem; border: var(--cp-hair) solid var(--cp-rule); border-radius: var(--cp-radius-card); background: var(--cp-paper); color: var(--cp-ink); }
        /* 폴백은 --cp-scrim 과 같은 값이다(계약 테스트가 묶는다). ::backdrop 은 Safari 17.4·Chrome 122 전에는
           변수를 상속하지 못해, 폴백이 없으면 가림막이 투명해지고 지면색 상자가 뒤 화면에 묻힌다. */
        #discovery-dialog::backdrop, #stay-dialog::backdrop { background: var(--cp-scrim, rgba(20, 20, 20, 0.55)); }
        #stay-booking-link { color: var(--cp-ink); text-underline-offset: 3px; }
        #stay-dialog .secondary-btn { min-height: 44px; }
        /* 대화상자 안의 .secondary-btn 은 '빈 자리 추가'가 아니라 고르기·찾기 버튼이라 점선 대신 선 없는 회색 채움이다.
           id 가 들어가 눌린 기간 칩(.discovery-modes … [aria-pressed]) 규칙보다 세므로 눌린 버튼은 뺀다. */
        :is(#discovery-dialog, #stay-dialog) .secondary-btn:not([aria-pressed="true"]) { border: var(--cp-hair) solid transparent; background: var(--cp-sunken); color: var(--cp-ink); }
        :is(#discovery-dialog, #stay-dialog) .secondary-btn:not([aria-pressed="true"]):is(:hover, :focus-visible) { border-color: transparent; background: var(--cp-fill-strong); }
        .discovery-modes { display: flex; flex-wrap: wrap; gap: 0.75rem; margin-bottom: 1rem; }
        /* 기간 칩과 같은 세그먼트: 선택은 잉크 채움, 나머지는 실선. 점선은 "추가할 자리"에만 쓴다. */
        .discovery-modes .secondary-btn { width: auto; min-height: 44px; margin: 0; padding: 0.55rem 1rem; border-style: solid; border-color: transparent; border-radius: var(--cp-pill); background: var(--cp-sunken); }
        .discovery-modes .secondary-btn:hover, .discovery-modes .secondary-btn:focus-visible { border-color: transparent; background: var(--cp-fill-strong); }
        .discovery-modes .secondary-btn[aria-pressed="true"] { background: var(--cp-brand); border-color: var(--cp-brand); color: var(--cp-surface); }
        #destination-suggestions { display: grid; gap: 0.75rem; }
        #destination-suggestions button { text-align: left; white-space: normal; }
        #discovery-dialog [hidden], #stay-dialog [hidden] { display: none; }

        .form-group {
          margin-bottom: 0.9rem;
        }

        /* 라벨은 작고 굵은 대문자 표기다.
           영문이 한글보다 1.6배 길어지는 문자열이 60% 라, 라벨을 작게 눌러
           입력 칸이 먼저 보이게 한다. */
        label {
          display: block;
          margin-bottom: 0.4rem;
          /* 모노 폰트를 쓰지 않는다. 라틴 대문자 라벨에는 어울리지만, 모노에는
             한글 글자가 없어 **글자는 대체 폰트로, 띄어쓰기만 모노의 넓은
             공백으로** 그려진다. 그래서 "시작 시간" 이 "시작  시간" 처럼
             보였다(자간을 빼도 남던 문제의 진짜 원인이 이것이다).
             크기·굵기·대문자·색으로도 "라벨"이라는 성격은 충분히 남는다. */
          font-family: inherit;
          font-size: var(--cp-label-size);
          font-weight: 600;
          /* 자간을 주지 않는다. 대문자 라틴 라벨에는 어울리는 장식이지만
             한글에는 **음절 사이가 벌어지고 띄어쓰기가 두 칸처럼** 보인다
             ("시작 시간" 이 "시작  시간" 으로 읽혔다). 이 앱의 기본 언어가
             한국어라 여기서는 자간을 빼는 쪽이 맞다. 대문자 표기는
             그대로 두어 "라벨"이라는 성격은 유지한다. */
          letter-spacing: normal;
          text-transform: uppercase;
          color: var(--cp-ink-2);
        }

        input,
        select {
          width: 100%;
          padding: 0.75rem 0.9rem;
          border: var(--cp-hair) solid var(--cp-rule);
          border-radius: var(--cp-radius-control);
          font-family: inherit;
          font-size: 0.95rem;
          background: var(--cp-surface);
          color: var(--cp-ink);
          transition: border-color 0.12s linear;
          box-sizing: border-box;
        }

        /* iOS는 기본 모양의 날짜·시간 칸을 content-box로 고정해 패딩만큼 칸 밖으로 넘친다. */
        input:is([type="date"], [type="time"]) {
          -webkit-appearance: none;
          appearance: none;
        }

        /* 보라 링(box-shadow) 대신 outline 하나로 초점을 알린다.
           그림자가 없어야 캡처와 저사양 기기가 같이 편하다. */
        input:focus,
        select:focus {
          outline: 2px solid var(--cp-ink);
          outline-offset: 2px;
          border-color: var(--cp-ink);
        }

        /* 검사에 걸린 칸. 색은 지도 마커 규칙에만 쓰므로 빨강을 못 쓴다 —
           왼쪽 변만 잉크로 굵게 세워 "여기다"를 말한다. 초점 표시(outline)와
           겹쳐도 서로를 가리지 않게 테두리 쪽을 쓴다. */
        input[aria-invalid="true"],
        select[aria-invalid="true"] {
          border-color: var(--cp-ink);
          border-left-width: 3px;
        }

        /* 장소 칸은 <input> 이 아니라 구글의 커스텀 엘리먼트다. 위 규칙이
           닿지 않으므로 같은 표시를 따로 적어 준다 — 안 적으면 걸려도
           화면에 아무 변화가 없어 "버튼이 죽었다"로 보인다. */
        gmp-place-autocomplete[aria-invalid="true"] {
          border-color: var(--cp-ink);
          border-left-width: 3px;
        }

        /* Google Maps Autocomplete 웹 컴포넌트.
           색은 전부 앱 토큰에서 내려보낸다. color-scheme 은 상속되지 않아
           여기서 따로 못박는다 — 안 그러면 위젯만 OS 다크모드를 따라간다. */
        gmp-place-autocomplete,
        gmp-basic-place-autocomplete {
          display: block;
          width: 100%;
          box-sizing: border-box;
          overflow: visible; /* 드롭다운 잘림 방지 */
          color-scheme: only light;

          --gmpx-color-surface: var(--cp-surface);
          --gmpx-color-on-surface: var(--cp-ink);
          --gmpx-color-on-surface-variant: var(--cp-muted);
          color: var(--cp-ink);

          /* 'X' 버튼 배지 크기 최소화 */
          --gmp-place-autocomplete-icon-padding: 0px;

          border: var(--cp-hair) solid var(--cp-rule);
          border-radius: var(--cp-radius-control);
          min-height: 48px;
          background-color: var(--cp-surface);
          transition: border-color 0.12s linear;
          position: relative;
          z-index: 10;
        }

        /* 앵커 박스 안에서는 배경에 묻히도록 */
        .anchor-item gmp-place-autocomplete,
        .anchor-schedule-item gmp-place-autocomplete {
          --gmpx-color-surface: transparent;
          background-color: transparent;
        }

        /* 같은 z-index의 다음 입력창이 검색 결과를 덮지 않도록,
           내부 입력/결과에 초점이 있는 위젯만 한 단계 올린다.
           :focus-within은 Google의 닫힌 Shadow DOM 초점도 포함한다. */
        gmp-place-autocomplete:focus-within,
        gmp-basic-place-autocomplete:focus-within {
          z-index: 11;
          border-color: var(--cp-ink);
          outline: 2px solid var(--cp-ink);
          outline-offset: 2px;
        }

        .primary-btn {
          background: var(--cp-brand);
          color: var(--cp-surface);
          border: var(--cp-hair) solid var(--cp-brand);
          border-radius: var(--cp-radius-control);
          box-shadow: var(--cp-shadow-btn);
          padding: 0.9rem 2rem;
          font-family: inherit;
          font-size: 1rem;
          font-weight: 700;
          letter-spacing: -0.01em;
          cursor: pointer;
          width: 100%;
          margin-top: 1rem;
          transition: background 0.12s linear, color 0.12s linear;
        }

        .primary-btn:hover:not(:disabled),
        .primary-btn:focus-visible:not(:disabled) {
          background: var(--cp-brand-hover);
          border-color: var(--cp-brand-hover);
          color: var(--cp-surface);
        }

        .primary-btn:disabled {
          background: var(--cp-sunken);
          color: var(--cp-rule);
          border-color: transparent;
          cursor: not-allowed;
        }

        .submit-row {
          display: flex;
          gap: 0.75rem;
          margin-top: 1rem;
        }

        .credit-balance {
          margin: 0 0 0.5rem;
          color: var(--cp-ink-2);
          font-size: 0.9rem;
        }

        .submit-row .primary-btn {
          margin-top: 0;
          flex: 1;
        }

        /* 앵커 추가는 "아직 비어 있는 자리"라 점선으로 둔다.
           결과 화면에서 사이에 장소를 끼워 넣는 버튼과 같은 표기다. */
        .secondary-btn {
          background: transparent;
          color: var(--cp-ink-2);
          border: var(--cp-hair) dashed var(--cp-rule);
          border-radius: var(--cp-radius-control);
          padding: 0.8rem 1rem;
          font-family: inherit;
          font-size: 0.9rem;
          font-weight: 600;
          cursor: pointer;
          width: 100%;
          margin-bottom: 1rem;
          transition: border-color 0.12s linear, color 0.12s linear;
        }

        .secondary-btn:hover,
        .secondary-btn:focus-visible {
          border-color: var(--cp-brand);
          border-style: solid;
          background: var(--cp-brand-soft);
          color: var(--cp-brand-ink);
        }

        /* ====== Preference Badges ====== */
        .preference-chips {
          display: flex;
          align-items: center;
          gap: 0.4rem;
          flex-wrap: wrap;
          margin-bottom: 0.5rem;
        }

        /* 예전에는 보라 그라디언트 알약이었다. 색을 지도에만 남기기로 한
           이상, 앞 단계에서 고른 값은 회색 채움만으로 충분히 읽힌다. */
        .pref-chip {
          display: inline-flex;
          align-items: center;
          gap: 0.35rem;
          padding: 0.3rem 0.75rem;
          border: var(--cp-hair) solid transparent;
          border-radius: var(--cp-pill);
          background: var(--cp-brand-soft);
          color: var(--cp-brand-ink);
          font-size: 0.78rem;
          font-weight: 700;
          letter-spacing: -0.01em;
          white-space: nowrap;
        }

        .pref-chip .chip-icon {
          display: inline-flex;
          align-items: center;
          color: var(--cp-brand);
        }

        .pref-chip .chip-icon svg {
          display: block;
          width: 13px;
          height: 13px;
        }

        /* 고정 일정. 왼쪽 보라 띠는 결과 화면의 카드·지도 핀과 같은 토큰이다. */
        .anchor-item {
          background: var(--cp-sunken);
          border-left: 3px solid var(--cp-anchor);
          border-radius: var(--cp-radius-control);
          padding: 1.15rem 1.25rem;
          margin-bottom: 0.75rem;
          position: relative;
        }
        /* 회색 판 위라 검색 결과 버튼은 흰 채움이어야 판에 묻히지 않는다(place-more-search.js). */
        .anchor-item place-more-search { --place-result-fill: var(--cp-surface); }

        .flight-entry {
          background: var(--cp-sunken);
          border-radius: var(--cp-radius-control);
          padding: 1.15rem 1.25rem;
          margin-bottom: 0.75rem;
        }
        .flight-actions { display: flex; flex-wrap: wrap; gap: 0.75rem; }
        .form-group[inert] gmp-place-autocomplete { opacity: 0.6; }

        .anchor-flexible-option { display: flex; align-items: center; gap: 0.65rem; min-height: 44px; cursor: pointer; }
        .anchor-flexible-option input { width: 20px; height: 20px; padding: 0; flex: none; }
        .anchor-flexible-hint { display: none; margin: 0 0 0.75rem; color: var(--cp-muted); font-size: 0.8rem; line-height: 1.5; }
        .anchor-item.is-flexible .anchor-flexible-hint { display: block; }
        /* The opening-hours hint is the same for every row, so only the first automatic row shows it. */
        .anchor-item.is-flexible ~ .anchor-item.is-flexible .anchor-flexible-hint { display: none; }
        .anchor-item.is-flexible .anchor-fields { display: block; }
        .anchor-item.is-flexible .anchor-time-field { display: none; }

        .remove-btn {
          position: absolute;
          top: 0.5rem;
          right: 0.5rem;
          background: none;
          border: none;
          border-radius: var(--cp-radius-control);
          color: var(--cp-muted);
          font-size: 1.3rem;
          font-family: inherit;
          cursor: pointer;
          line-height: 1;
          padding: 0.3rem 0.55rem;
          transition: color 0.12s linear;
        }

        .remove-btn:hover,
        .remove-btn:focus-visible {
          color: var(--cp-danger);
        }

        @container (min-width: 500px) {
          .row-3 {
            display: grid;
            grid-template-columns: 1fr 1fr 1fr;
            gap: 1rem;
          }
          .row-2 {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 1rem;
          }
        }


        /* ====== Toggle Switch ====== */
        .toggle-container {
          position: relative;
          display: inline-flex;
          align-items: center;
          gap: 0.7rem;
          cursor: pointer;
          user-select: none;
          padding: 0.4rem 0;
          min-height: 44px;
          margin-bottom: 0;
        }

        .toggle-container input {
          position: absolute;
          width: 1px;
          height: 1px;
          opacity: 0;
          padding: 0;
        }

        .toggle-container input:focus-visible + .toggle-switch {
          outline: 2px solid var(--cp-ink);
          outline-offset: 3px;
        }

        .toggle-switch {
          position: relative;
          flex: 0 0 auto;
          width: 44px;
          height: 24px;
          background: var(--cp-sunken);
          border: var(--cp-hair) solid transparent;
          border-radius: var(--cp-pill);
          transition: background-color 0.12s linear, border-color 0.12s linear;
          /* Clicks fall through to the hidden checkbox under it (or the label), so either toggles. */
          pointer-events: none;
        }

        .toggle-switch::after {
          content: '';
          position: absolute;
          top: 2px;
          left: 2px;
          width: 18px;
          height: 18px;
          /* 꺼짐은 회색 트랙 위 3:1 회색이다. 잉크에 가까우면 켜짐처럼 읽혔다(--cp-muted 는 --cp-ink-2 와 같은 값). */
          background: var(--cp-rule);
          border-radius: var(--cp-pill);
          transition: transform 0.12s linear, background-color 0.12s linear;
        }

        .toggle-container input:checked + .toggle-switch {
          background: var(--cp-brand);
          border-color: var(--cp-brand);
        }

        .toggle-container input:checked + .toggle-switch::after {
          background: var(--cp-surface);
          transform: translateX(20px);
        }

        /* label 규칙(대문자)이 여기까지 상속되면 문장이 읽기 어려워진다. */
        .toggle-label {
          font-family: var(--cp-font);
          font-size: 0.92rem;
          font-weight: 600;
          letter-spacing: normal;
          text-transform: none;
          color: var(--cp-ink);
        }

        .time-settings {
          padding-bottom: 0.75rem;
          margin-bottom: 1.25rem;
        }

        #daily-times-wrapper {
          text-align: right;
          margin-bottom: 0.5rem;
        }

        @container (max-width: 499px) {
          #daily-times-wrapper { text-align: left; }
        }

        @container (min-width: 500px) {
          .time-settings {
            display: grid;
            grid-template-columns: repeat(2, minmax(0, 1fr));
            column-gap: 1rem;
          }

          .time-settings #global-times-container { display: contents; }

          #global-times-container > .form-group:first-child {
            grid-column: 1;
            grid-row: 1;
          }

          #daily-times-wrapper {
            grid-column: 2;
            grid-row: 1;
            align-self: end;
            margin-bottom: 0.9rem;
          }

          .global-time-input { grid-row: 2; }
          #daily-times-accordion { grid-column: 1 / -1; }
        }

        :host([handoff-flow]) .time-settings {
          display: grid;
          column-gap: 1rem;
        }
        :host([handoff-flow]) #global-times-container { display: contents; }
        /* 320px 폰에서 두 칸이면 오전/오후가 잘린다. 390px 폰의 호스트 폭이 358px 이다. */
        @container (min-width: 340px) {
          :host([handoff-flow]) .time-settings { grid-template-columns: repeat(2, minmax(0, 1fr)); }
          :host([handoff-flow]) .global-time-input { grid-row: 2; }
        }
        :host([handoff-flow]) #daily-times-wrapper { grid-column: 1 / -1; grid-row: 3; }
        @container (min-width: 500px) {
          :host([handoff-flow]) .time-settings { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) auto; align-items: end; }
          :host([handoff-flow]) #daily-times-wrapper { grid-column: 3; grid-row: 2; align-self: end; margin-bottom: 0.9rem; text-align: right; }
        }
        :host([handoff-flow]) #daily-times-accordion { grid-column: 1 / -1; grid-row: 4; }

        #daily-times-accordion {
          margin-top: 1rem;
          padding-top: 1rem;
          transition: max-height 0.3s ease-in-out, opacity 0.3s ease-in-out;
          overflow: hidden;
        }

        .daily-time-row {
          background: var(--cp-sunken);
          border-radius: var(--cp-radius-control);
          padding: 1rem;
          margin-bottom: 0.6rem;
        }

        .daily-time-row:last-child {
          margin-bottom: 0;
        }

        .daily-time-header {
          font-family: inherit;
          font-weight: 700;
          font-size: var(--cp-label-size);
          letter-spacing: normal;
          text-transform: uppercase;
          color: var(--cp-ink);
          margin-bottom: 0.7rem;
          display: flex;
          align-items: center;
          gap: 0.5rem;
        }

        /* 손가락은 마우스보다 크다. 폼은 입력이 많아 오탭 비용이 특히 크고,
           앵커 삭제(×)는 되돌릴 수 없어 더 그렇다. */
        @media (pointer: coarse) {
          input,
          select {
            min-height: 44px;
            font-size: 16px; /* iOS Safari 가 16px 미만이면 초점 시 확대한다 */
          }

          gmp-place-autocomplete,
          gmp-basic-place-autocomplete {
            min-height: 44px;
          }

          .primary-btn,
          .secondary-btn,
          summary {
            min-height: 44px;
          }

          .remove-btn {
            min-width: 44px;
            min-height: 44px;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            top: 0.35rem;
            right: 0.35rem;
          }

          .anchor-item {
            padding-right: 3.25rem;
          }

          /* 밑줄 글씨라 눈에는 18px 높이로 보인다. 손가락은 그 두 배가 필요하다. */
          .link-btn {
            min-height: 44px;
            display: inline-flex;
            align-items: center;
          }
        }
`;
