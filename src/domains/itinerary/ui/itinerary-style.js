export const itineraryStyles = `
        /* 화면 전환이 초점을 옮긴 제목(screen-transition.js)은 누르는 것이 아니다. 키보드 초점은 조작부의 :focus-visible 이 보인다. */
        :is(h1, h2)[tabindex="-1"]:focus { outline: none; }
        .visit-time-btn, .visit-time-editor button, .visit-time-editor input { min-height:44px; padding:8px; margin:4px; color:var(--cp-ink); background:var(--cp-surface); border:1px solid var(--cp-rule); border-radius:var(--cp-radius-control); }
        /* 버튼은 회색 채움, 입력칸만 테두리다. 투명 테두리는 고대비 모드에서 윤곽으로 드러난다. */
        .visit-time-btn, .visit-time-editor button { background:var(--cp-sunken); border-color:transparent; }
        .visit-time-editor label { display:block; }
        .visit-time-editor p { font-size:.85rem; line-height:1.5; }
        .stop-note-btn, .stop-note-editor button, .stop-note-editor input, .stop-note-editor textarea {
          min-height: 44px; padding: 8px; margin: 4px; color: var(--cp-ink);
          background: var(--cp-surface); border: 1px solid var(--cp-rule); border-radius: var(--cp-radius-control);
        }
        .stop-note-btn, .stop-note-editor button { background: var(--cp-sunken); border-color: transparent; }
        /* 저장된 메모는 읽기 모드에서도 카드에 보인다. 버튼(추가·수정)만 숨긴다. */
        .stop-note-label { margin: 4px 4px 0; font-size: .8rem; font-weight: 700; line-height: 1.5; color: var(--cp-ink-2); }
        .stop-note-text { margin: 4px; font-size: .9rem; line-height: 1.5; color: var(--cp-ink); white-space: pre-wrap; overflow-wrap: anywhere; }
        /* 누르는 높이는 44px. 위아래 여백을 없애 카드 높이는 전과 1px 차이다. */
        .stop-note-link { display: inline-flex; align-items: center; min-height: 44px; margin: 0 4px; color: var(--cp-ink); }
        .stop-note-label[hidden], .stop-note-text[hidden], .stop-note-link[hidden] { display: none; }
        /* 편집 창이 열린 카드는 같은 메모를 두 번 보여 주지 않는다. 창이 어떻게 닫히든 다시 보인다. */
        .schedule-card[data-note-open] :is(.stop-note-label, .stop-note-text, .stop-note-link) { display: none; }
        /* 아래 두 :has() 규칙은 겹치는 안전망이다. :has()가 없는 기기(iOS 15.0~15.3, 오래된 WebView)는 위 표시와 화면 코드가 맡는다. */
        .schedule-card:has(.stop-note-editor) :is(.stop-note-label, .stop-note-text, .stop-note-link) { display: none; }
        /* 메모를 못 읽었다는 안내. 메모 버튼이 있는 일정표(내 일정) 위에서만 보여 공유·초안·오류 화면에는 남지 않는다. */
        .stop-notes-status:not(:has(~ #timeline-container .stop-note-btn)) { display: none; }
        .stop-note-editor label { display: block; }
        .stop-note-editor input, .stop-note-editor textarea { display: block; box-sizing: border-box; width: calc(100% - 8px); font: inherit; }
        .stop-note-editor p { font-size: .85rem; line-height: 1.5; }
        .visited-btn { min-height: 44px; padding: 8px 12px; margin: 0.5rem 0 6px; border: 1px solid transparent; border-radius: var(--cp-pill); background: var(--cp-sunken); color: var(--cp-muted); cursor: pointer; }
        .visited-btn > span { visibility: hidden; }
        .visited-btn[aria-pressed="true"] { color: var(--cp-ok); background: var(--cp-ok-bg); border-color: var(--cp-ok); }
        .visited-btn[aria-pressed="true"] > span { visibility: visible; }
        .visited-btn:focus-visible { outline: 2px solid var(--cp-ink); outline-offset: 2px; }
        /* '확정' 배지와 칩은 흐리지 않는다(흐리면 작은 보라·초록 글자, 회색 칩 위 보조 글자의 대비가 모자란다).
           .85 는 보조 글자색(#4E5968)이 카드 위에서 4.87:1 로 남는 값이다. .75 면 3.84:1 이다. */
        .schedule-card[data-visited] > :not(.visited-btn, .schedule-title-row, .stop-chips), .schedule-card[data-visited] .schedule-title-row > :not(.anchor-badge) { opacity: .85; }
        /* 눌린 회색 판은 글자와 함께 흐려진다. 보조 글자색이면 4.00:1 이라 판 위 글자만 잉크로 올린다(7.38:1). */
        .schedule-card[data-visited] :is(.quick-info-box, .info-value, .info-label, .rec-item, .rec-btn, .nav-btn, .action-link-badge, .stop-note-label, .item-edit-btn) { color: var(--cp-ink); }
        /* 영업시간은 두세 줄로 접히는 문장이라 상자 없이 둔다. 문제가 있을 때만 옅은 위험색 판에 올린다. */
        .visit-hours { margin: 0.5rem 0 0; font-size: .85rem; line-height: 1.5; padding: 0; color: var(--cp-ink-2); }
        .visit-hours[hidden] { display: none; }
        .visit-hours[data-status="conflict"], .visit-hours[data-status="closed"] { color: var(--cp-danger); background: var(--cp-danger-bg); padding: 6px 10px; border-radius: var(--cp-radius); }
        .place-replacement { position: relative; padding: 12px 0; overflow: visible; }
        .place-replacement gmp-place-autocomplete { display: block; width: 100%; min-height: 48px; color-scheme: only light; position: relative; z-index: 20; }
        .place-replacement button, .replace-place-btn, .indoor-alternatives-btn { min-height: 44px; padding: 8px 12px; margin: 4px 8px 4px 0; border: 1px solid transparent; border-radius: var(--cp-radius-control); background: var(--cp-sunken); color: var(--cp-ink); cursor: pointer; }
        .place-replacement button:disabled { opacity: .5; cursor: not-allowed; }
        .schedule-card[data-visited] .indoor-alternatives-btn { display: none; }
        /* 읽기 모드가 기본이다. 편집 버튼은 지우지 않고 숨기기만 해서 기능과 이벤트 연결은 그대로다. */
        :host(:not([edit-mode])) :is(.item-edit-actions, .visit-time-btn, .replace-place-btn, .indoor-alternatives-btn, .insert-slot, .stop-note-btn) { display: none; }
        /* 일정표 위의 편집 버튼도 숨긴다. '남은 일정 맞추기'는 늦은 출발 안내가 가리키므로 남긴다.
           되돌리기는 자동으로 방문을 뺀 안내가 가리킨 동안(data-pointed) 읽기 모드에서도 보인다. */
        :host(:not([edit-mode])) :is(#recalculate-times-btn, #improve-route-btn, #undo-deletion-btn:not([data-pointed])) { display: none; }
        /* 비 알림이 가리키는 기능이라 비가 오면 읽기 모드에서도 찾을 수 있어야 한다. */
        .rain-banner ~ #timeline-container .schedule-card:not([data-visited]) .indoor-alternatives-btn { display: inline-block; }
        /* 일정표 위 버튼 줄에 함께 둔다. 따로 한 줄을 차지하면 휴대폰 시트에서 첫 방문지가 밀려 내려간다. */
        #edit-mode-btn[hidden], #edit-mode-btn[aria-pressed="false"] > span:first-child { display: none; }
        #edit-mode-btn[aria-pressed="true"] { background: var(--cp-ink); border-color: var(--cp-ink); color: var(--cp-surface); }
        #edit-mode-btn:focus-visible, .schedule-details > summary:focus-visible { outline: 2px solid var(--cp-ink); outline-offset: 2px; }
        /* ====== 편집 줄 (디자인 C 트랙 B) ======
           #edit-bar 는 수정 표시·되돌리기·편집 토글·위 저장 버튼을 묶는다. 넓은 화면과 읽기 모드에서는
           상자가 없는 것처럼 자식들이 예전 자리에 흐르고, 위 저장 버튼은 쓰지 않는다(아래 저장 줄이 있다). */
        #edit-bar { display: contents; }
        #edit-bar-save-btn { display: none; }
        /* 휴대폰 편집 모드에서는 이 줄이 시트 맨 위에 붙는다. 마지막 방문지까지 내려가도 되돌리기와 저장을
           찾으러 다시 올라가지 않는다. 저장이 위에 있으니 아래 저장 줄은 물러나 마지막 방문지를 가리지 않는다. */
        @media (max-width: 899px) {
          :host([mobile-summary][edit-mode]) #edit-bar {
            position: sticky;
            top: 0;
            z-index: 3;
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            gap: 0.3rem;
            margin-bottom: 0.5rem;
            /* 호스트의 좌우 여백만큼 밖으로 낸다. 안 그러면 375px 에서 네 칸이 두 줄로 꺾인다. */
            margin-inline: -0.75rem;
            /* 위쪽 여백은 붙어 있을 때 시트 손잡이를 비킨다. 375px 에서 네 칸이 한 줄에 들어가게 버튼은 좁게 둔다. */
            padding: 0.75rem 0.375rem 0.25rem;
            /* 유리가 아니다(유리는 아래 저장 줄 하나). 불투명해야 밑으로 지나가는 일정이 버튼 글자와 겹치지 않는다. */
            background: var(--cp-paper);
            border-bottom: var(--cp-hair) solid var(--cp-rule);
          }
          /* 위에 붙은 줄에서는 모든 버튼이 제 높이로 44px 이다. 줄이 낮아야 했던 읽기 모드의 넓힌 누름 영역은 접는다. */
          :host([mobile-summary][edit-mode]) #edit-bar > button { min-height: 44px; margin: 0; padding: 0 0.6rem; }
          :host([mobile-summary][edit-mode]) #undo-deletion-btn { border: 1px solid transparent; border-radius: var(--cp-radius-control); background: var(--cp-sunken); color: var(--cp-ink); font: inherit; font-size: 0.85rem; font-weight: 700; cursor: pointer; }
          :host([mobile-summary][edit-mode]) #actions-primary { display: none; }
          /* 저장할 것이 있을 때만 나온다. 편집 모드는 일정이 있고 고칠 수 있을 때만 켜진다(refreshAccessControls).
             :has() 로 아래 줄을 살피지 않는다: iOS 15.0-15.3·오래된 Android WebView 는 규칙째 버려 저장 버튼이 아예 사라진다. */
          :host([mobile-summary][edit-mode]) #results:not([data-saved]) #edit-bar-save-btn {
            display: block;
            width: auto;
            margin-left: auto;
            padding: 0 0.75rem;
            font-size: 0.85rem;
          }
        }
        .schedule-details > summary { min-height: 44px; display: flex; align-items: center; gap: 0.35rem; cursor: pointer; font-size: 0.85rem; color: var(--cp-ink-2); }
        .schedule-details > summary::before { content: '▸'; }
        .schedule-details[open] > summary::before { content: '▾'; }
        .schedule-details > summary::-webkit-details-marker { display: none; }
        :host {
          display: block;
          /* 카드가 흰색이므로 호스트는 한 톤 낮은 지면을 깐다.
             그래야 그림자 없이도 층이 읽힌다. */
          background: var(--cp-paper);
          color: var(--cp-ink);
          font-family: var(--cp-font);
          /* 흰 카드가 시트·열의 가장자리에 붙으면 지면과의 명도 차가 한쪽에서 사라진다.
             셸은 좌우 여백을 주지 않으므로 여기서 준다(.ionic-sheet-settings 의 12px 와 같다). */
          padding: 0 0.75rem;
          opacity: 0;
          transform: translateY(20px);
          transition: opacity 0.4s ease, transform 0.4s ease;
          container-type: inline-size;
        }

        :host([visible]) {
          opacity: 1;
          transform: translateY(0);
        }

        .visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }

        /* 일정 이름은 크게, 그 아래 날짜는 보조 글자로 한 줄. */
        #day-title-header {
          margin: 0 0 1rem;
          padding: 1rem 0 0;
          color: var(--cp-ink);
        }
        .trip-title { display: block; font-size: 1.5rem; font-weight: 600; line-height: 1.3; letter-spacing: -0.01em; }
        .trip-dates { display: block; margin-top: 0.15rem; font-size: 0.9rem; font-weight: 400; line-height: 1.4; color: var(--cp-ink-2); }

        .rain-banner, .stop-notes-status { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; margin: 0 0 0.75rem; padding: 0.6rem 0.9rem;
          /* 옅은 경고색은 회색 지면과 1.02:1 이라 바탕만으로는 안 보인다. 경고색 선을 둘러 구분한다. */
          background: var(--cp-warn-bg); border: 1px solid var(--cp-warn); border-radius: var(--cp-radius-card); color: var(--cp-ink); font-size: 0.9rem; }
        .rain-banner button, .stop-notes-status button { min-height: 44px; padding: 8px 12px; border: 1px solid transparent; border-radius: var(--cp-radius-control); background: var(--cp-sunken); color: var(--cp-ink); cursor: pointer; }

        .shared-notice {
          background: var(--cp-sunken);
          border-radius: var(--cp-radius-card);
          color: var(--cp-ink-2);
          padding: 0.9rem 1rem;
          margin: 0 0 0.75rem;
          font-size: 0.9rem;
          line-height: 1.55;
        }

        .transit-notice {
          background: var(--cp-sunken);
          color: var(--cp-ink-2);
          border-radius: var(--cp-radius-card);
          padding: 0.85rem 1rem;
          margin-bottom: 0.75rem;
          font-size: 0.88rem;
          font-weight: 600;
          line-height: 1.5;
        }

        .end-time-warning {
          background: var(--cp-warn-bg);
          border: 1px solid var(--cp-warn);
          color: var(--cp-warn);
          border-radius: var(--cp-radius-card);
          padding: 0.85rem 1rem;
          margin: 0 0 1.25rem;
          font-size: 0.9rem;
          font-weight: 600;
          line-height: 1.5;
        }

        .insert-slot {
          padding-left: calc(3rem + 0.5rem);
          margin-block: -0.35rem;
          position: relative;
          z-index: 1;
        }
        .insert-slot-btn {
          background: transparent;
          border: 1px dashed var(--cp-rule);
          color: var(--cp-muted);
          border-radius: var(--cp-pill);
          padding: 0.3rem 0.8rem;
          font-size: 0.8rem;
          font-weight: 600;
          cursor: pointer;
          transition: border-color 0.15s, color 0.15s;
        }
        .insert-slot:hover .insert-slot-btn,
        .insert-slot-btn:focus-visible {
          border-color: var(--cp-ink);
          color: var(--cp-ink);
        }
        .insert-stay { display: flex; align-items: center; gap: 0.3rem; font-size: 0.8rem; color: var(--cp-ink-2); }
        .insert-stay-select { padding: 0.35rem 0.4rem; border: 1px solid var(--cp-rule); border-radius: var(--cp-radius-control); font-family: inherit; font-size: 0.82rem; }
        /* 왼쪽 띠 자리는 고정 일정이 쓰므로, 사용자가 추가한 항목은
           점선 테두리로 구분한다. 같은 자리에 두 뜻을 겹치지 않는다.
           카드의 테두리는 투명하므로 점선에는 색을 준다. 왼쪽 띠 색은 뒤의 고정 일정 규칙이 정한다. */
        .schedule-card[data-added="true"] {
          border-style: dashed;
          border-left-style: solid;
          border-color: var(--cp-rule);
          border-left-color: transparent;
        }

        .resolved-place {
          /* 아이콘과 글자는 이제 별개의 요소다. 주소가 두 줄로 접혀도
             아이콘은 첫 줄 옆에 남아야 하므로 flex-start 로 붙인다. */
          display: flex;
          align-items: flex-start;
          gap: 0.35rem;
          font-size: 0.78rem;
          color: var(--cp-ink-2);
          /* 주소는 두세 줄로 접히는 문장이다. 상자에 넣지 않는다. */
          padding: 0;
          margin-bottom: 0.5rem;
          line-height: 1.45;
          word-break: keep-all;
        }
        /* 위의 display:flex 는 hidden 의 기본 display:none 을 이긴다.
           예전처럼 JS 가 인라인 display 를 껐다 켰다 하면 레이아웃이 두 곳에
           나뉘므로, 감추는 일도 여기서 한다. */
        .resolved-place[hidden] {
          display: none;
        }

        /* 적어둔 이름과 다른 곳을 찾았으면 눈에 띄게 */
        .resolved-place.mismatch {
          background: var(--cp-warn-bg);
          padding: 0.3rem 0.6rem;
          border-radius: var(--cp-radius);
          color: var(--cp-warn);
          font-weight: 600;
        }

        .schedule-title-row {
          display: flex; align-items: center; justify-content: space-between;
          gap: 0.5rem; margin-bottom: 0.35rem;
        }
        .item-edit-actions { display: flex; gap: 0.2rem; flex-shrink: 0; }
        .item-edit-btn {
          background: var(--cp-sunken); border: 1px solid transparent; color: var(--cp-muted);
          border-radius: var(--cp-pill); width: 1.65rem; height: 1.65rem; line-height: 1;
          font-size: 0.8rem; cursor: pointer; padding: 0;
          transition: background 0.15s, color 0.15s, border-color 0.15s;
        }
        .item-edit-btn:hover, .item-edit-btn:focus-visible {
          background: var(--cp-fill-strong); color: var(--cp-ink); border-color: transparent;
        }
        .item-edit-btn.danger:hover, .item-edit-btn.danger:focus-visible {
          background: var(--cp-danger-bg); color: var(--cp-danger); border-color: var(--cp-danger);
        }

        /* Every new result shows these; the warning colour read as if the plan had a problem. */
        /* 같은 줄의 버튼들(편집·남은 일정 맞추기)은 같은 44px 이고 8px 떨어진다. 줄은 카드 가장자리에서 시작한다. */
        .end-time-fix-btn {
          display: inline-block;
          min-height: 44px;
          margin: 0 0.5rem 0.5rem 0;
          background: var(--cp-sunken);
          color: var(--cp-ink);
          border: 1px solid transparent;
          border-radius: var(--cp-radius-control);
          padding: 0.35rem 0.8rem;
          font-size: 0.85rem;
          font-weight: 700;
          cursor: pointer;
        }
        .end-time-fix-btn:hover { background: var(--cp-fill-strong); }
        .end-time-warning .end-time-fix-btn { margin: 0 0 0 0.6rem; }
        .end-time-fix-btn:disabled { opacity: .5; cursor: not-allowed; }

        .cost-summary {
          background: var(--cp-sunken);
          color: var(--cp-ink-2);
          border-radius: var(--cp-radius-card);
          padding: 0.8rem 1rem;
          margin-bottom: 1.25rem;
          font-size: 0.92rem;
          font-weight: 700;
        }

        /* ====== Timeline ====== */
        .timeline {
          display: flex;
          flex-direction: column;
          gap: 1.5rem;
          position: relative;
        }

        /* 세로 줄기와 번호 노드는 없다. 시각 칸과 흰 카드만으로 순서가 읽힌다. */
        .timeline-item {
          display: flex;
          gap: 0.5rem;
          position: relative;
          z-index: 1;
        }

        /* 시작 시각 하나. 카드 안 제목 첫 줄과 높이를 맞춘다(카드 위 여백 + 선 1px). */
        .time-badge {
          flex-shrink: 0;
          width: 3rem;
          font-weight: 600;
          font-size: 0.9rem;
          font-variant-numeric: tabular-nums;
          color: var(--cp-ink-2);
          text-align: left;
          padding-top: calc(1.15rem + var(--cp-hair) + 0.1rem);
        }

        .schedule-card {
          flex-grow: 1;
          /* 긴 설명·주소가 카드를 칸 밖으로 넓히지 않게 줄어들 수 있다. */
          min-width: 0;
          background: var(--cp-surface);
          padding: 1.15rem 1.25rem;
          border-radius: var(--cp-radius-card);
          /* 선은 없다. 흰 카드는 회색 지면과의 명도 차로 구분한다. 자리만 잡아
             점선(추가한 장소)·위험색(빈 날) 카드가 글을 밀지 않게 한다. */
          border: var(--cp-hair) solid transparent;
          /* 왼쪽 띠는 고정 일정만 칠한다. 띠가 생겼다 사라지면 글이 좌우로
             밀리므로 자리는 늘 잡아 둔다. */
          border-left: 3px solid transparent;
          position: relative;
        }
        
        /* 고정 일정은 보라 하나로 알린다: 왼쪽 띠와 '확정' 배지.
           배경 틴트는 쓰지 않는다(무엇이 신호인지 흐려진다). 카드에 다른 선이
           없으므로 띠가 카드의 유일한 선이다. 보라는 지도 핀의 Anchor 색과
           같은 토큰이라, 목록과 지도가 같은 것을 가리킨다는 사실이 색으로 읽힌다. */
        .schedule-card[data-type="AnchorSchedule"] {
          border-left-color: var(--cp-anchor);
        }

        /* 색만으로는 약하다(보라와 잉크의 밝기 차 약 2:1). '확정' 글자를 함께 둔다.
           색과 글자는 탑승권의 배지와 같고, 모양만 화면의 다른 짧은 라벨처럼 알약이다. */
        .anchor-badge {
          flex-shrink: 0; margin-right: auto; padding: 4px 9px; line-height: 1;
          font-size: var(--cp-label-size); font-weight: 700; letter-spacing: 0.12em;
          color: var(--cp-anchor); border: 1px solid var(--cp-anchor); border-radius: var(--cp-pill);
        }

        .fixed-slack { margin: 0.4rem 0 0; font-size: 0.85rem; font-weight: 600; color: var(--cp-anchor); }
        .fixed-slack.late { color: var(--cp-danger); }

        /* ====== Transit Info (Upgraded) ====== */
        .transit-info {
          padding-left: calc(3rem + 0.5rem);
          margin-block: -0.25rem;
          font-size: 0.85rem;
          color: var(--cp-ink-2);
          position: relative;
          z-index: 1;
          display: flex;
          flex-direction: column;
          align-items: flex-start;
          gap: 0.4rem;
        }

        .transit-card {
          display: flex;
          align-items: center;
          gap: 0.75rem;
          padding: 0.5rem 1rem;
          border: 1px solid;
          transition: transform 0.2s, box-shadow 0.2s;
          min-width: 200px;
        }

        .transit-card:hover {
        }

        .transit-icon-badge {
          font-size: 1.4rem;
          flex-shrink: 0;
        }

        .transit-detail {
          display: flex;
          align-items: center;
          gap: 0.5rem;
          flex-wrap: wrap;
        }

        .transit-mode {
          font-weight: 700;
          font-size: 0.85rem;
        }

        .transit-duration {
          font-weight: 800;
          font-size: 0.9rem;
          color: var(--cp-ink);
        }

        .transit-distance {
          font-size: 0.8rem;
          color: var(--cp-ink-2);
        }

        .transit-extended-info {
          margin-left: 1rem;
          font-size: 0.8rem;
          color: var(--cp-ink-2);
          background: var(--cp-sunken);
          padding: 0.4rem 0.8rem;
          border-radius: var(--cp-radius);
          display: inline-block;
        }

        .transit-info.hidden {
          display: none;
        }

        /* ====== Transit Segment Card (per-step breakdown) ====== */
        /* 카드 사이의 이동은 상자 없이 아이콘과 글자만 둔다. 상자를 두르면 흰 방문지 카드와 겨룬다. */
        /* 폭은 주지 않는다. 줄 전체가 구글 지도 링크라, 100% 로 두면 글 옆의 빈 지면까지 눌린다. */
        .transit-seg-card {
          padding: 0.25rem 0;
          display: flex;
          flex-direction: column;
          gap: 0.4rem;
          box-sizing: border-box;
        }

        .transit-seg-card.clickable {
          cursor: pointer;
        }

        /* 상자가 없으니 누를 수 있다는 표시는 이 밑줄뿐이다. */
        .transit-seg-card.clickable .transit-verify {
          text-decoration: underline;
          text-underline-offset: 3px;
        }

        .transit-seg-header {
          display: flex;
          /* 상자가 없으니 합계를 오른쪽 끝으로 밀면 제목과 떨어져 보인다. 제목 옆에 붙인다. */
          justify-content: flex-start;
          align-items: baseline;
          gap: 0.5rem;
          font-weight: 800;
          font-size: 0.8rem;
          color: var(--cp-ink-2);
        }

        .transit-seg-total {
          font-weight: 700;
          font-size: 0.78rem;
          color: var(--cp-ink-2);
          white-space: nowrap;
        }

        .transit-steps {
          display: flex;
          flex-direction: column;
          gap: 0.3rem;
        }

        .transit-step {
          display: flex;
          align-items: center;
          flex-wrap: wrap;
          gap: 0.4rem;
          font-size: 0.85rem;
          padding: 0;
        }

        .transit-step .step-icon {
          font-size: 1rem;
        }

        .transit-step .step-main {
          font-weight: 700;
        }

        .transit-step .step-time {
          font-weight: 600;
          font-size: 0.8rem;
          color: var(--cp-ink);
        }

        .transit-step .step-stops {
          flex-basis: 100%;
          font-size: 0.78rem;
          color: var(--cp-ink-2);
          padding-left: 1.6rem;
        }

        .transit-verify {
          font-size: 0.75rem;
          font-weight: 600;
          color: var(--cp-ink-2);
        }

        .transit-map-btn {
          align-self: flex-start;
          min-height: 44px;
          padding: 0 0.9rem;
          border: 1px solid transparent;
          border-radius: var(--cp-radius-control);
          background: var(--cp-sunken);
          color: var(--cp-ink);
          font: inherit;
          font-size: 0.8rem;
          font-weight: 700;
          cursor: pointer;
        }

        /* Legacy pill (keep for fallback) */
        .transit-pill {
          background: var(--cp-sunken);
          padding: 0.3rem 0.8rem;
          border: 1px dashed var(--cp-rule);
          display: inline-flex;
          align-items: center;
          gap: 0.25rem;
          font-weight: 500;
        }

        .schedule-title {
          font-weight: 600;
          font-size: 1.05rem;
          margin-bottom: 0.25rem;
          color: var(--cp-ink);
        }

        /* 설명은 다 보이게 줄을 바꾼다. 휴대폰 한 장 카드만 한 줄로 말줄임하고, 다 보는 곳은 상세 보기다. */
        .stop-desc {
          margin: 0.1rem 0 0;
          font-size: 0.9rem;
          line-height: 1.45;
          color: var(--cp-ink-2);
          overflow-wrap: anywhere;
        }

        /* 상태 칩: 작은 알약. 체류는 지면 회색에 보조 글자(6.45:1), 영업은 옅은 초록에 초록 글자. 칩마다 위 여백을 둬 칩이 없으면 자리도 없다. */
        .stop-chips { display: flex; flex-wrap: wrap; gap: 0 0.3rem; }
        .stop-chip {
          display: inline-block;
          margin-top: 0.5rem;
          padding: 3px 9px;
          border-radius: var(--cp-pill);
          font-size: var(--cp-label-size);
          font-weight: 500;
          line-height: 1.4;
          background: var(--cp-paper);
          color: var(--cp-ink-2);
        }
        .stop-chip-open { background: var(--cp-ok-bg); color: var(--cp-ok); }
        .stop-chip[hidden], .card-detail-body :is(.stop-chip-open, .stop-chip-hours-unknown) { display: none; }
        /* 영업시간을 모르면 긴 문장 대신 '영업시간 미확인' 칩이다(refreshHours 가 켠다). 문장은 낭독기에 남고, 휴대폰 상세 보기에서는 칩 없이 문장이 보인다.
           영업 중 문장은 공휴일·마지막 주문 주의를 담아 데스크톱에서는 칩 아래 그대로 보인다(휴대폰 한 장 카드만 칩 하나, 아래 @media). 휴업·충돌은 늘 문장이다. */
        #timeline-container .visit-hours[data-status="unknown"] { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }

        .schedule-desc {
          color: var(--cp-ink-2);
          font-size: 0.95rem;
          line-height: 1.4;
          margin-bottom: 0.75rem;
        }

        .schedule-meta {
          display: flex;
          /* 좁은 화면에서 항목 사이가 아니라 항목 안에서 줄이 바뀌어
             "30 / 분" 처럼 끊기던 문제. 줄바꿈은 항목 경계에서만 일어나게 한다. */
          flex-wrap: wrap;
          gap: 0.35rem 1rem;
          font-size: 0.85rem;
          color: var(--cp-ink-2);
        }

        .meta-item {
          display: flex;
          align-items: center;
          gap: 0.25rem;
          /* 장소 이름은 길어서 접혀도 되지만, 시간·거리 같은 짧은 값은
             한 덩어리로 읽혀야 한다. */
          min-width: 0;
        }

        .meta-item > * {
          min-width: 0;
        }

        .meta-item:not(:first-child) {
          white-space: nowrap;
        }

        /* 글자를 흐리지 않는다: 보조 글자색을 0.8 로 흐리면 카드 위 4.35:1 이다. */
        .gemini-transit-meta {
          white-space: nowrap;
          font-size: 0.85em;
          font-weight: normal;
        }

        /* ====== Action Links & Nav Button ====== */
        .action-links[hidden], #recalculate-times-btn[hidden], #improve-route-btn[hidden], .insert-slot-btn[hidden] { display: none; }
        .action-links {
          margin-top: 1rem;
          display: flex;
          gap: 0.5rem;
          flex-wrap: wrap;
        }

        .action-link-badge {
          display: inline-flex;
          align-items: center;
          gap: 0.3rem;
          padding: 0.4rem 0.8rem;
          border-radius: var(--cp-pill);
          font-size: 0.8rem;
          font-weight: 600;
          text-decoration: none;
          transition: all 0.2s ease;
          background: var(--cp-sunken);
          color: var(--cp-ink-2);
          border: 1px solid transparent;
        }

        .action-link-badge.primary {
          color: var(--cp-ink);
        }

        .action-link-badge:hover {
          background: var(--cp-fill-strong);
        }

        .nav-btn {
          display: inline-flex;
          align-items: center;
          gap: 0.3rem;
          padding: 0.45rem 0.85rem;
          border-radius: var(--cp-pill);
          font-size: 0.8rem;
          font-weight: 700;
          border: var(--cp-hair) solid transparent;
          background: var(--cp-sunken);
          color: var(--cp-ink-2);
          cursor: pointer;
          transition: all 0.2s ease;
        }

        .nav-btn:hover {
          background: var(--cp-fill-strong);
        }

        /* ====== Top3 추천 리스트 버튼 ====== */
        .rec-list {
          margin-top: 0.5rem;
          display: flex;
          flex-direction: column;
          gap: 0.45rem;
        }

        .rec-item {
          display: flex;
          align-items: center;
          gap: 0.5rem;
          font-size: 0.83rem;
          color: var(--cp-ink-2);
          flex-wrap: wrap;
        }

        .rec-rank {
          font-weight: 800;
          color: var(--cp-ink);
          min-width: 1.2rem;
        }

        .rec-name {
          flex: 1;
          font-weight: 600;
        }

        .rec-rating {
          /* 눌린 회색 위에서 경고색 글자는 4.08:1 이다. 별점은 경고가 아니니 잉크로 쓴다. */
          color: var(--cp-ink);
          font-weight: 700;
          font-size: 0.8rem;
        }

        .rec-btn {
          display: inline-flex;
          align-items: center;
          gap: 0.2rem;
          padding: 0.22rem 0.6rem;
          border-radius: var(--cp-pill);
          font-size: 0.75rem;
          font-weight: 700;
          text-decoration: none;
          /* 회색 판(.quick-info-box) 위에 놓이므로 흰 채움이다. 판과 같은 회색이면 사라진다. */
          border: var(--cp-hair) solid transparent;
          cursor: pointer;
          background: var(--cp-surface);
          color: var(--cp-ink-2);
          transition: all 0.18s ease;
          line-height: 1.4;
        }

        .rec-btn:hover {
          background: var(--cp-fill-strong);
        }

        .nav-btn:active {
          transform: translateY(0);
        }

        /* ====== 길찾기 Popup (anchor-positioned, body-level) ====== */
        /* Shadow DOM 안에는 dim overlay 없음 — 팝업 스타일만 정의 */

        .quick-info-box {
          margin-top: 0.85rem;
          margin-bottom: 0.75rem;
          padding: 0.75rem 1rem;
          background: var(--cp-sunken);
          border-radius: var(--cp-radius);
          display: flex;
          gap: 0.5rem;
          align-items: flex-start;
          font-size: 0.82rem;
          color: var(--cp-ink-2);
          line-height: 1.4;
          animation: quickInfoFade 0.4s ease-out;
        }

        .quick-info-box.structured {
          display: block;
          padding: 1rem 1.25rem;
          background: var(--cp-sunken);
        }

        @keyframes quickInfoFade {
          from { opacity: 0; transform: translateY(5px); }
          to { opacity: 1; transform: translateY(0); }
        }

        .quick-info-icon {
          font-size: 1rem;
          flex-shrink: 0;
          margin-top: -1px;
        }

        .info-group {
          display: flex;
          flex-direction: column;
          gap: 0.5rem;
        }

        .info-row {
          display: flex;
          align-items: flex-start;
          gap: 0.6rem;
          font-size: 0.85rem;
        }

        .info-icon {
          font-size: 1.1rem;
          flex-shrink: 0;
          width: 24px;
          text-align: center;
        }

        .info-label {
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
          color: var(--cp-muted);
          min-width: 0;
          display: inline-block;
        }

        .info-value {
          color: var(--cp-ink-2);
          line-height: 1.5;
        }

        /* 현지 팁은 외국인 사용자에게 방문 여부를 가르는 정보다(영어 메뉴
           유무, 택스프리, 대기시간). 다른 메타 정보와 같은 회색 줄에 두면
           묻히므로 한 칸 올린다. 값이 비면 줄 자체를 감춘다 —
           "현지 팁: —" 는 정보가 없다는 뜻이 아니라 앱이 부실하다는 인상만
           남긴다. 감추는 판단은 itinerary-view 의 렌더 쪽에 있다. */
        .info-row.tip {
          display: block;
          border: var(--cp-hair) solid var(--cp-rule);
          border-left: 3px solid var(--cp-ink);
          border-radius: var(--cp-radius);
          background: var(--cp-sunken);
          padding: 0.55rem 0.7rem;
          margin-top: 0.15rem;
        }

        .info-row.tip .info-icon { display: none; }

        .info-row.tip .info-label {
          display: block;
          color: var(--cp-ink);
          margin-bottom: 0.15rem;
        }

        /* ====== 인라인 SVG 아이콘 ====== */
        .meta-item svg,
        .info-icon svg,
        .gemini-transit svg,
        .action-link-badge svg,
        .nav-btn svg,
        #cost-summary svg {
          display: inline-block;
          vertical-align: -0.15em;
          flex-shrink: 0;
        }

        .info-icon {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          color: var(--cp-muted);
        }

        /* AI 추정 이동 안내. 실제 경로가 도착하면 감춰진다. */
        .gemini-transit {
          display: flex;
          align-items: center;
          gap: 0.4rem;
          margin-top: 0.5rem;
          /* 상자 없는 한 줄이다. 눌린 회색 판에 두면 다녀온 카드에서 흐려진 글자가 4.5:1 아래로 떨어진다. */
          padding: 0;
          color: var(--cp-ink-2);
          font-weight: 500;
          font-size: 0.84rem;
        }

        /* 아이콘 + 문구를 한 줄로. display 는 JS 가 flex 로 켠다. */
        #cost-summary,
        #transit-notice {
          align-items: center;
          gap: 0.5rem;
        }

        #transit-notice svg,
        #cost-summary svg { flex-shrink: 0; }

        .info-row.tip .info-value {
          color: var(--cp-ink);
          font-size: 0.88rem;
        }

        /* ====== Buttons ====== */
        .loader {
          display: none;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          padding: 3rem 0;
          color: var(--cp-ink-2);
        }

        .loader.active {
          display: flex;
        }

        .spinner {
          width: 40px;
          height: 40px;
          border: 3px solid var(--cp-sunken);
          border-top-color: var(--cp-ink);
          border-radius: var(--cp-pill);
          animation: spin 1s linear infinite;
          margin-bottom: 1rem;
        }

        @keyframes spin {
          to { transform: rotate(360deg); }
        }

        /* ====== 일차 탭 ======
           예전에는 활성 탭이 보라 알약이었다. 보라는 지도에서 "고정 일정"을
           뜻하는 색이라, 탭이 그 색을 먼저 쓰면 화면 안에서 보라가 두 가지를
           뜻하게 된다. 활성 표시는 색이 아니라 반전으로 한다.
           (스타일이 전부 itinerary-view.js 의 인라인이라 이 계약 밖에 있었다.) */
        .day-tabs-container {
          display: flex;
          gap: 0.5rem;
          overflow-x: auto;
          padding-bottom: 0.5rem;
          margin-bottom: 1rem;
        }

        .day-tab-btn {
          flex-shrink: 0;
          padding: 0.5rem 0.9rem;
          /* 고르지 않은 탭은 눌린 회색 알약이다. 흰색은 카드의 것이라 탭에 쓰면 카드처럼 읽힌다. */
          background: var(--cp-sunken);
          color: var(--cp-ink-2);
          border: var(--cp-hair) solid transparent;
          border-radius: var(--cp-pill);
          font-family: inherit;
          font-size: 0.9rem;
          font-weight: 600;
          line-height: 1.3;
          text-align: center;
          cursor: pointer;
          transition: background 0.12s linear, color 0.12s linear, border-color 0.12s linear;
        }

        .day-tab-btn:hover {
          background: var(--cp-fill-strong);
          color: var(--cp-ink);
        }

        .day-tab-btn.active {
          background: var(--cp-ink);
          border-color: var(--cp-ink);
          color: var(--cp-surface);
        }

        .day-tab-btn .tab-date {
          display: block;
          /* 흐리지 않는다. 눌린 회색 위에서 .75 로 흐리면 4.14:1 이다. 작고 가는 글자로 이미 물러나 있다. */
          font-size: var(--cp-label-size);
          font-weight: 400;
        }

        /* 여행 당일 카드. 상태는 글자로 알린다. 보라는 예약이라는 뜻만 더한다(지도의 보라 핀과 같다). */
        .departure-card:not([hidden]) { display: grid; gap: 0.15rem; padding: 0.75rem; margin-bottom: 0.75rem;
          background: var(--cp-surface); border: 2px solid var(--cp-ink); border-radius: var(--cp-radius-card); color: var(--cp-ink); }
        .departure-card span { color: var(--cp-ink-2); font-size: 0.9rem; font-weight: 600; }
        /* next 는 예약이 아닌 다음 방문지다. 첫 줄은 예약 시각과 이름이다. */
        .departure-card:not([data-state="next"]) { border-color: var(--cp-anchor); }
        .departure-card:not([data-state="next"]) span:first-child { color: var(--cp-anchor); }
        .departure-card span:empty { display: none; }
        .departure-card strong { font-size: 1.25rem; line-height: 1.3; }
        /* 카드 전체를 덮는 투명 버튼: 누르면 지도가 예약으로 가는 구간을 연다. 글자는 카드가 이미 보여 준다. */
        .departure-card { position: relative; }
        .departure-leg-btn { position: absolute; inset: 0; width: 100%; padding: 0; border: 0; border-radius: var(--cp-radius-card); background: transparent; cursor: pointer; }
        .departure-leg-btn[hidden] { display: none; }

        /* ====== 휴대폰 일정 카드 (디자인 C, card-carousel.js) ======
           데스크톱과 같은 카드 DOM 을 휴대폰에서만 한 장씩 가로로 넘긴다. 다른 트랙(편집 줄 등)과 섞지 말고 이 묶음에만 더한다. */
        .card-nav, .card-next-leg, .card-departure, .card-row, .card-detail-btn, .notice-line { display: none; }
        @media (max-width: 899px) {
          :host([mobile-summary]) .timeline {
            flex-direction: row; align-items: flex-start; gap: 0.75rem;
            overflow-x: auto; scroll-snap-type: x mandatory; overscroll-behavior-x: contain; scrollbar-width: none;
          }
          :host([mobile-summary]) .timeline::-webkit-scrollbar { display: none; }
          /* 카드 사이의 구간·장소 추가 칸은 카드 넘기기에 없다. 구간은 카드 안 한 줄이 맡는다. */
          :host([mobile-summary]) .timeline > :is(.transit-info, .insert-slot) { display: none; }
          :host([mobile-summary]) .timeline > :is(.timeline-item, .state-block) { flex: 0 0 100%; min-width: 0; scroll-snap-align: start; scroll-snap-stop: always; }
          /* 기본 시트(화면의 45%)에서 카드가 먼저 보이게: 날짜와 그 오른쪽 넘기기 → 안내 한 줄(펼치면 안내들) → 카드, 나머지 버튼·비용은 카드 아래로.
             넘기기만 둘째 칸이고 나머지는 줄 전체를 쓴다. 일정 이름과 날짜 줄은 그보다 위, 시트 맨 위다. */
          :host([mobile-summary]) #results-content { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; }
          :host([mobile-summary]) #results-content > * { order: 5; grid-column: 1 / -1; }
          :host([mobile-summary]) #results-content > #day-title-header { order: -2; }
          :host([mobile-summary]) #results-content > #day-tabs-container { order: 0; grid-column: 1; }
          :host([mobile-summary]) #results-content > #card-nav { order: 0; grid-column: 2; }
          :host([mobile-summary]) #results-content > #notice-line { order: 1; }
          :host([mobile-summary]) #results-content > :is(#shared-notice, #transit-notice, #end-time-warning, #anchor-time-warning, #boundary-route-warning, .rain-banner, .stop-notes-status) { order: 2; }
          :host([mobile-summary]) #results-content > #timeline-container { order: 4; margin-bottom: 0.75rem; }
          /* 편집 중에는 되돌리기·저장 줄(#edit-bar)이 날짜보다 위다. 카드 아래로 밀리면 시트 45% 밖이라 찾으러 내려가야 한다. */
          :host([mobile-summary][edit-mode]) #results-content > #edit-bar { order: -3; }
          /* 읽기 모드의 #edit-bar 는 display: contents 라 > * 순서 규칙이 자식(편집 토글·수정 표시·되돌리기)에 닿지 않는다. 다른 버튼 줄처럼 카드 아래로 보낸다. */
          :host([mobile-summary]) #edit-bar > * { order: 5; grid-column: 1 / -1; }
          /* 안내는 카드 위 한 줄로 접힌다. 모듈들이 style.display 로 켜므로 !important 로 접고, 한 줄을 누르면(notices-open) 펼친다. 목록에서는 다 보인다. */
          :host([mobile-summary]:not([sheet-list]):not([notices-open])) #results-content > :is(#shared-notice, #transit-notice, #end-time-warning, #anchor-time-warning, #boundary-route-warning, .rain-banner, .stop-notes-status) { display: none !important; }
          :host([mobile-summary]:not([sheet-list])) .notice-line:not([hidden]) {
            display: flex; align-items: center; gap: 0.5rem; width: 100%; min-height: 44px; margin-bottom: 0.25rem; padding: 0 0.75rem;
            font: inherit; font-size: 0.85rem; font-weight: 600; text-align: left; color: var(--cp-ink); cursor: pointer;
            background: var(--cp-sunken); border: 1px solid transparent; border-radius: var(--cp-radius-control);
          }
          :host([mobile-summary]) .notice-line-text { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
          :host([mobile-summary]) .notice-line-more { flex-shrink: 0; color: var(--cp-ink-2); }
          /* 경고가 맨 앞이면 한 줄도 경고색이다. 데스크톱 안내처럼 ⓘ 로 시작하고, 고르는 칸처럼 보이는 ▾ 는 두지 않는다. */
          :host([mobile-summary]:not([sheet-list])) .notice-line[data-tone="warn"]:not([hidden]) { color: var(--cp-warn); background: var(--cp-warn-bg); border-color: var(--cp-warn); }
          :host([mobile-summary]) .notice-line-icon { flex-shrink: 0; }
          /* 카드 한 장: 시각·이름·설명 한 줄·칩·예약 배지·예약까지 여유/늦음·다음 구간·출발 안내·자세히. 영업시간 문장은 문제가 있을 때만, 개인 메모는 표시만. 나머지는 상세 보기로. */
          :host([mobile-summary]:not([sheet-list])) #timeline-container .schedule-card > :not(.schedule-title-row, .stop-desc, .stop-chips, .card-detail-btn, .card-next-leg, .card-departure, .visit-hours, .fixed-slack, .stop-note-label:not([hidden])) { display: none; }
          /* 영업 중이면 칩 하나다. 문장은 낭독기에 남고(칩은 aria-hidden) 주의 사항은 상세 보기에 보인다. */
          :host([mobile-summary]:not([sheet-list])) #timeline-container .visit-hours:is([data-status="current"], [data-status="regular"]) { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
          :host([mobile-summary]:not([sheet-list])) #timeline-container .stop-desc { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
          :host([mobile-summary]:not([sheet-list])) #timeline-container .item-edit-actions { display: none; }
          :host([mobile-summary]) #timeline-container .schedule-card { cursor: pointer; padding: 0.6rem 0.9rem; }
          /* 시트 45% 안에 카드가 들어오게: 시작 시각은 카드 안 제목 위에 둔다. 같은 칸에 겹쳐 놓아 카드 DOM(상세 사본·실측 시각 갱신)은 그대로다. */
          /* minmax(0, 1fr): 긴 설명 한 줄이 칸을 넓히지 않고 말줄임된다. */
          :host([mobile-summary]:not([sheet-list])) #timeline-container > .timeline-item { display: grid; grid-template-columns: minmax(0, 1fr); gap: 0; }
          :host([mobile-summary]:not([sheet-list])) #timeline-container > .timeline-item > * { grid-area: 1 / 1; }
          /* 카드의 왼쪽 띠(3px)·위 선·안쪽 여백만큼 들여 카드 글과 줄을 맞춘다. 누르면 아래 카드가 받는다. */
          :host([mobile-summary]:not([sheet-list])) #timeline-container .time-badge {
            z-index: 1; align-self: start; width: auto; padding: calc(0.6rem + var(--cp-hair)) 0 0 calc(0.9rem + 3px);
            text-align: left; font-size: 0.85rem; line-height: 1.4; color: var(--cp-ink-2); font-variant-numeric: tabular-nums; pointer-events: none;
          }
          /* 위 여백 = 카드 여백 + 시각 한 줄(0.85rem × 1.4) + 0.2rem. 시각은 시작 하나라 한 줄을 넘지 않는다. */
          :host([mobile-summary]:not([sheet-list])) #timeline-container .schedule-card { padding-top: calc(0.8rem + 1.19rem); display: flex; flex-direction: column; }
          /* '자세히'는 제목 바로 뒤에 붙는다(card-carousel.js). 이름·설명·칩을 한 덩어리로 읽히게 그 아래로 내린다. */
          :host([mobile-summary]:not([sheet-list])) #timeline-container :is(.card-detail-btn, .card-next-leg, .card-departure) { order: 1; }
          /* 세로 flex 는 자식을 카드 폭으로 늘린다. 버튼과 메모 알약은 제 폭이다. */
          :host([mobile-summary]:not([sheet-list])) #timeline-container :is(.card-detail-btn, .stop-note-label) { align-self: flex-start; }
          /* 기본 시트(45%)에서 카드의 칩까지 보이게 머리를 줄인다. */
          :host([mobile-summary]) #day-title-header { padding-top: 0.25rem; margin-bottom: 0.5rem; }
          :host([mobile-summary]) .trip-title { font-size: 1.25rem; }
          :host([mobile-summary]) .trip-dates { margin-top: 0; }
          :host([mobile-summary]) #timeline-container .stop-note-label:not([hidden]) { display: inline-block; margin: 0.5rem 0 0; padding: 2px 8px; font-size: 0.8rem; font-weight: 700; color: var(--cp-ink-2); background: var(--cp-sunken); border: 1px solid transparent; border-radius: var(--cp-pill); }
          :host([mobile-summary]) #timeline-container .card-detail-btn {
            display: inline-flex; align-items: center; min-height: 44px; margin-top: 0.25rem; padding: 0 0.75rem; font: inherit; font-size: 0.9rem; font-weight: 700;
            color: var(--cp-ink); background: var(--cp-sunken); border: 1px solid transparent; border-radius: var(--cp-radius-control); cursor: pointer;
          }
          :host([mobile-summary]) .timeline:focus-visible { outline: 2px solid var(--cp-ink); outline-offset: 2px; }
          :host([mobile-summary]) .card-nav:not([hidden]) { display: flex; align-items: center; gap: 0.5rem; margin: 0 0 0.35rem 0.5rem; }
          :host([mobile-summary]) #card-count { font-size: 0.9rem; font-weight: 600; color: var(--cp-ink-2); }
          :host([mobile-summary]) .card-nav button {
            min-width: 48px; min-height: 44px; padding: 0; font: inherit; font-size: 1.6rem; line-height: 1;
            background: var(--cp-sunken); color: var(--cp-ink); border: 1px solid transparent; border-radius: var(--cp-radius-control); cursor: pointer;
          }
          :host([mobile-summary]) .card-nav button:disabled { color: var(--cp-muted); background: transparent; cursor: default; }
          /* '다음: 버스 18분 → 점심 식당'. 누르면 길찾기다. */
          :host([mobile-summary]) .card-next-leg {
            display: block; width: 100%; min-height: 44px; margin-top: 0.75rem; padding: 0.5rem 0.75rem; text-align: left;
            font: inherit; font-weight: 700; color: var(--cp-ink); background: var(--cp-sunken); border: 1px solid transparent; border-radius: var(--cp-radius-control); cursor: pointer;
          }
          /* 여행 당일 예약으로 떠나는 카드의 출발 안내. 보라는 예약이라는 뜻(출발 카드와 같다). */
          :host([mobile-summary]) .card-departure { display: grid; gap: 0.15rem; margin: 0.5rem 0 0; color: var(--cp-anchor); }
          :host([mobile-summary]) .card-departure strong { font-size: 1.25rem; line-height: 1.3; }
          :host([mobile-summary]) .card-departure span { font-size: 0.9rem; font-weight: 600; }
          /* 시트를 끝까지 올린 목록(sheet-list): 같은 카드가 시각·이름·예약 배지 한 줄 버튼이 된다. 누르면 그 카드로 돌아간다. */
          :host([mobile-summary][sheet-list]) .timeline { flex-direction: column; align-items: stretch; gap: 0; overflow: visible; scroll-snap-type: none; }
          :host([mobile-summary][sheet-list]) .timeline > .timeline-item { flex: none; }
          :host([mobile-summary][sheet-list]) .timeline > .timeline-item.card-listed > :not(.card-row),
          :host([mobile-summary][sheet-list]) .card-nav:not([hidden]) { display: none; }
          :host([mobile-summary][sheet-list]) .card-row {
            display: grid; grid-template-columns: 3.5rem minmax(0, 1fr) auto; align-items: center; gap: 0.75rem;
            width: 100%; min-height: 48px; padding: 0.5rem 0.25rem; text-align: left; font: inherit; color: var(--cp-ink);
            background: transparent; border: 0; border-bottom: 1px solid var(--cp-rule); cursor: pointer;
            /* 지금 보던 줄의 띠 자리. 미리 잡아 두어 줄마다 글이 3px 밀리지 않는다. */
            border-left: 3px solid transparent;
          }
          /* 회색 시트 위의 눌린 회색은 1.12:1 이라 바탕만으로는 약하다. 잉크 띠를 함께 둔다. */
          :host([mobile-summary][sheet-list]) .card-row[aria-current] { background: var(--cp-sunken); border-left-color: var(--cp-ink); }
          :host([mobile-summary][sheet-list]) .card-row-time { font-variant-numeric: tabular-nums; font-size: 0.9rem; color: var(--cp-ink-2); }
          :host([mobile-summary][sheet-list]) .card-row-title { font-weight: 700; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
          :host([mobile-summary][sheet-list]) .card-row .anchor-badge { margin-right: 0; }
          /* 편집 중에는 목록 사이에서 장소를 넣는다(카드 넘기기에는 자리가 없다). 읽기 모드는 위의 규칙대로 숨는다. */
          :host([mobile-summary][sheet-list][edit-mode]) .timeline > .insert-slot { display: block; padding-left: 3.75rem; margin-block: 0.25rem; }
        }
        @media (max-width: 899px) {
          /* 여러 날짜 일정은 상자·버튼 줄·비용·날짜 탭이 쌓여 첫 방문지가 시트 기본 높이 밖으로 밀린다. 휴대폰 요약에서는 그 사이 여백을 줄인다.
             버튼 줄은 시트 폭을 채우므로 오른쪽 여백을 두지 않는다(카드와 같은 폭). */
          :host([mobile-summary]) .end-time-fix-btn { margin-right: 0; }
          /* 휴대폰의 비용은 상자 없이 작은 한 줄이다. 날짜 옆에 붙이면 375px 에서 제목이 두 줄로 꺾여 따로 둔다. */
          :host([mobile-summary]) .cost-summary { padding: 0; margin-bottom: 0.35rem; background: transparent; border: 0; font-size: 0.82rem; line-height: 1.3; }
          /* 저장한 뒤의 '저장됨' 줄은 할 일이 없는데 시트 아래 한 줄을 차지한다. 휴대폰에서만 물리고, 마지막 버튼이 홈 표시줄을 피하게 한다. */
          :host([mobile-summary]) #results[data-saved] > #actions-primary { display: none; }
          :host([mobile-summary]) #results[data-saved] .itinerary-actions { padding-bottom: calc(0.6rem + env(safe-area-inset-bottom, 0px)); }
          /* 하루짜리 일정은 날짜 탭 대신 제목 줄이 온다. 제목 아래 여백이 24px 라 여행 당일 상자가 길어지면 첫 방문지가 밀린다. */
          /* 위 여백은 시트 손잡이(맨 위 44px 띠의 막대) 밑으로 제목을 내린다. */
          :host([mobile-summary]) #day-title-header { margin-bottom: 0.75rem; padding: 1.25rem 0 0; }
          :host([mobile-summary]) .day-tabs-container { margin-bottom: 0.35rem; padding-bottom: 0; }
          /* 이동 시간을 재지 못했다는 안내가 뜨거나 상자에 출발 안내 두 줄이 더해져도 첫 방문지가 보여야 한다.
             내용은 그대로 두고 자리만 줄인다: 안내는 글자·여백을 작게, 날짜 탭은 한 줄(높이는 44px 그대로)로 둔다. */
          :host([mobile-summary]) .transit-notice { padding: 0.4rem 0.75rem; margin-bottom: 0.5rem; font-size: 0.8rem; line-height: 1.4; }
          /* flex 라서 날짜는 블록 그대로다: 화면 낭독기가 '1일차 2026-09-27'로 띄어 읽는다. */
          :host([mobile-summary]) .day-tab-btn { display: inline-flex; align-items: center; gap: 0.4rem; min-height: 44px; padding-block: 0; }
        }

        /* 휴대폰 카드의 상세 보기(card-carousel.js). 데스크톱에서는 열리지 않는다. */
        .card-detail { width: min(32rem, calc(100% - 1rem)); max-height: calc(100% - 2rem); padding: 0; border: 0; border-radius: var(--cp-radius-card); background: var(--cp-paper); color: var(--cp-ink); }
        .card-detail::backdrop { background: var(--cp-ink); opacity: 0.45; }
        .card-detail-head { position: sticky; top: 0; z-index: 2; display: flex; align-items: center; gap: 0.5rem; padding: 0.25rem 0.25rem 0.25rem 1rem; background: var(--cp-paper); }
        .card-detail-head h2 { flex: 1; margin: 0; font-size: 1.2rem; line-height: 1.3; }
        .card-detail-close { min-width: 44px; min-height: 44px; padding: 0; font: inherit; font-size: 1.2rem; color: var(--cp-ink); background: transparent; border: 0; cursor: pointer; }
        .card-detail-body { padding: 0.75rem 1rem 1rem; }
        .card-detail-body .time-badge { width: auto; padding: 0 0 0.25rem; text-align: left; }
        .card-detail-body .schedule-card { margin-left: 0; }
        .card-detail-body .schedule-title { display: none; }

        /* ====== 빈 상태 · 오류 상태 ======
           일정을 못 찾았을 때가 이 화면의 첫인상이 되는 경우가 있다.
           나머지 화면과 다른 표기를 쓰면 그 인상이 앱 전체로 번진다. */
        .state-block {
          padding: 2.5rem 1.25rem;
          text-align: center;
          background: var(--cp-surface);
          /* 일정 카드와 같다: 선 없이 자리만 잡는다. 오류 상태(.danger)만 색 선을 두른다. */
          border: var(--cp-hair) solid transparent;
          border-radius: var(--cp-radius-card);
          color: var(--cp-ink-2);
        }

        .state-block.danger {
          background: var(--cp-danger-bg);
          border-color: var(--cp-danger);
          color: var(--cp-danger);
        }

        .state-icon {
          display: flex;
          justify-content: center;
          margin-bottom: 0.9rem;
          color: var(--cp-muted);
        }

        /* 기본 아이콘 크기(15px)는 본문 옆에 놓일 때의 값이다.
           빈 화면 한가운데서는 너무 작아 보이지 않는다. */
        .state-icon svg {
          width: 28px;
          height: 28px;
        }

        .state-block.danger .state-icon {
          color: var(--cp-danger);
        }

        .state-title {
          font-size: 1.15rem;
          font-weight: 700;
          color: var(--cp-ink);
          margin-bottom: 0.5rem;
          line-height: 1.45;
          /* 없으면 폰 폭에서 "접근 권 / 한이" 처럼 낱말 가운데가 끊긴다. */
          word-break: keep-all;
        }

        .state-block.danger .state-title {
          color: var(--cp-danger);
        }

        .state-desc {
          font-size: 0.9rem;
          line-height: 1.6;
          margin-bottom: 1.5rem;
          word-break: keep-all;
        }

        .state-desc:last-child {
          margin-bottom: 0;
        }

        .state-action {
          min-height: 44px;
          background: var(--cp-ink);
          color: var(--cp-surface);
          border: var(--cp-hair) solid var(--cp-ink);
          border-radius: var(--cp-radius-control);
          padding: 0.7rem 1.4rem;
          font-family: inherit;
          font-size: 0.95rem;
          font-weight: 700;
          cursor: pointer;
          transition: background 0.12s linear, color 0.12s linear;
        }

        .state-action:hover,
        .state-action:focus-visible {
          background: var(--cp-surface);
          color: var(--cp-ink);
        }

        /* ====== 터치 기기 ======
           데스크톱의 밀도와 폰에서 손가락이 닿는 것은 서로 다른 요구다.
           하나의 값으로 타협하면 양쪽 다 잃으므로 포인터 종류로 가른다.
           데스크톱은 그대로 촘촘하게 두고, 터치에서만 넓힌다. */
        @media (pointer: coarse) {
          /* 26px 짜리 이동·삭제 버튼은 손가락으로 누르기엔 작다. 특히
             "빼기"는 잘못 눌렀을 때 되돌릴 수 없으므로 더 그렇다.
             처음엔 ::after 로 탭 영역만 넓혀 봤는데, 절대 배치된 가상 요소가
             오른쪽으로 삐져나가 부모의 scrollWidth 를 늘렸다. 그냥 버튼을
             키우고 제목과 같은 줄을 다투지 않게 아래로 내린다. */
          .schedule-title-row {
            flex-wrap: wrap;
          }
          .item-edit-actions {
            width: 100%;
            justify-content: flex-end;
            gap: 0.25rem;
          }
          .item-edit-btn {
            min-width: 44px;
            min-height: 44px;
          }

          .save-btn,
          .share-btn,
          .download-btn {
            min-height: 44px;
          }

          .nav-btn,
          .rec-btn,
          .action-link-badge,
          .insert-slot-btn {
            min-height: 44px;
            display: inline-flex;
            align-items: center;
            justify-content: center;
          }

          .insert-stay-select {
            min-height: 44px;
          }

          .day-tab-btn {
            min-height: 44px;
          }
        }

        /* ====== hover 가 없는 기기 ======
           "여기에 장소 추가" 는 평소 반투명이다가 hover 때 드러난다.
           터치에는 hover 가 없어서 폰에서는 영영 반투명한 채로 남는다. */
        @media (hover: none) {
          .insert-slot-btn {
            opacity: 1;
            border-style: dashed;
          }
        }

        /* ====== 조작 묶음 ======
           예전에는 이 넷이 마크업의 style="display:flex; …" 안에 있었고,
           버튼마다 margin-top 이 따로 붙어 컨테이너의 gap 과 이중으로
           벌어졌다. 배치는 여기 한 곳에 있다. */
        .itinerary-actions {
          display: flex;
          flex-direction: column;
          gap: 0.5rem;
          margin-top: 2rem;
        }

        /* 주 버튼은 엄지가 닿는 자리에 머문다.

           이 화면은 하루치 일정이 세로로 길게 이어지는데 "이 일정 저장하기"가
           그 맨 끝에 있었다. 만든 일정을 저장하려면 하루를 전부 스크롤해서
           내려가야 했다는 뜻이다. sticky 라 스크롤 중에는 바닥에 붙어 있다가
           제자리에 닿으면 자연스럽게 앉는다 — fixed 와 달리 마지막에 다른
           버튼을 가리지 않는다. */
        /* sticky 요소는 부모 상자를 벗어나지 못한다. 그래서 이 상자는
           조작 묶음이 아니라 **하루치 타임라인을 품은 #results 의 자식**이다.
           묶음 안에 두면 미끄러질 자리가 버튼 한 개 높이뿐이라 sticky 가
           아무 일도 하지 않는다. */
        .actions-primary {
          position: sticky;
          bottom: 0;
          margin-top: 0.5rem;
          z-index: 2;
          /* #edit-bar 처럼 호스트의 좌우 여백만큼 밖으로 낸다. 안 그러면 틴트가 회색 지면 위에 12px 들여 쓴 네모로 보인다. */
          margin-inline: -0.75rem;
          padding: 0.6rem 0.75rem calc(0.6rem + env(safe-area-inset-bottom, 0px));
          /* 유리다(tokens.css --cp-glass). 틴트만으로는 밑으로 지나가는 글자가 비쳐 버튼과 겹치므로 흐림과 함께만 쓴다.
             이 줄에는 글자를 직접 올리지 않는다. 버튼이 제 불투명한 채움을 갖는다. */
          background: var(--cp-glass);
          -webkit-backdrop-filter: blur(12px);
          backdrop-filter: blur(12px);
          border-top: var(--cp-hair) solid var(--cp-rule);
        }
        /* 흐림을 못 쓰는 브라우저에서는 틴트만 남아 글자가 비친다. 예전처럼 불투명한 지면색으로 돌아간다. */
        @supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) { .actions-primary { background: var(--cp-paper); } }

        .actions-primary[hidden] {
          display: none;
        }

        /* 버튼 넷의 공통 몸. 예전에는 넷이 각자 같은 값을 따로 적고 있어서
           한 곳만 고쳐지는 날이 오게 돼 있었다. */
        .save-btn,
        .share-btn,
        .download-btn {
          width: 100%;
          padding: 1rem 2rem;
          font-family: inherit;
          font-size: 1.05rem;
          font-weight: 700;
          letter-spacing: -0.01em;
          border-radius: var(--cp-radius-control);
          cursor: pointer;
          /* 들어올리기(translateY)와 brightness() 를 걷어냈다. 그림자가 없는
             방향에서 2px 올라가기만 하면 떠오르는 게 아니라 흔들린다. 게다가
             손가락 기기에는 hover 자체가 없다. */
          transition: background 0.12s linear, color 0.12s linear, border-color 0.12s linear;
        }

        /* 주 버튼 — 로그인 화면의 .auth-btn 과 같은 어휘(잉크로 채우고,
           눌릴 준비가 되면 뒤집는다). */
        .save-btn {
          background: var(--cp-ink);
          color: var(--cp-surface);
          border: var(--cp-hair) solid var(--cp-ink);
        }

        .save-btn:hover:not(:disabled),
        .save-btn:focus-visible:not(:disabled) {
          background: var(--cp-surface);
          color: var(--cp-ink);
        }

        /* 꺼진 주 버튼은 회색 보조 버튼과 같은 채움이라 글자를 옅게 해 구분한다(꺼진 조작부는 WCAG 1.4.3 대비 예외). */
        .save-btn:disabled {
          background: var(--cp-sunken);
          border-color: transparent;
          color: var(--cp-rule);
          cursor: not-allowed;
        }

        /* 곁 버튼들 — 선 없는 회색 채움, 44px 로 주 버튼보다 한 단 가볍다. */
        .share-btn,
        .download-btn {
          min-height: 44px;
          padding: 0.5rem 1rem;
          font-size: 0.95rem;
          background: var(--cp-sunken);
          color: var(--cp-ink);
          border: var(--cp-hair) solid transparent;
          display: none;
        }

        .share-btn:hover:not(:disabled),
        .share-btn:focus-visible:not(:disabled),
        .download-btn:hover:not(:disabled),
        .download-btn:focus-visible:not(:disabled) {
          background: var(--cp-fill-strong);
        }

        .share-btn:disabled,
        .download-btn:disabled {
          color: var(--cp-muted);
          cursor: not-allowed;
        }
`;
