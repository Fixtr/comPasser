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
        #edit-mode-btn[aria-pressed="true"] { background: var(--cp-brand); border-color: var(--cp-brand); color: var(--cp-surface); }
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
          /* 그때는 떠 있는 줄이 홈 표시줄 자리를 비켜 주지 않으니, 목록 끝 버튼 줄이 스스로 비킨다. */
          :host([mobile-summary][edit-mode]) .itinerary-actions { padding-bottom: calc(0.6rem + env(safe-area-inset-bottom, 0px)); }
          /* 다시 만들기도 이 줄에 있어 편집 중에는 숨는다: 편집을 끄면(위 줄의 편집 토글) 돌아온다. 편집한 내용을 둔 채 조건을 다시 짜는 일은 드물다. */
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
        /* 저장 이름은 100자까지라 띄어쓰기 없는 긴 이름도 줄을 바꾼다. 한국어 낱말('1박 2일')은 끊지 않는다. */
        .trip-title { display: block; font-size: 1.5rem; font-weight: 600; line-height: 1.3; letter-spacing: -0.01em; word-break: keep-all; overflow-wrap: anywhere; }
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
          box-shadow: var(--cp-shadow-card);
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
        /* 방문이 끝나고 60분 안에 닫으면 영업 칩 대신 경고색 '21:00 영업 종료'. 상세 보기는 칩 대신 닫는 시각이 든 문장을 보인다. */
        .stop-chip-closing { background: var(--cp-warn-bg); color: var(--cp-warn); }
        .stop-chip[hidden], .card-detail-body :is(.stop-chip-open, .stop-chip-closing, .stop-chip-hours-unknown) { display: none; }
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
          /* '2일차 · 12.13' 한 줄. 지도 위 날짜 알약과 같은 글자다. */
          display: inline-flex;
          align-items: center;
          gap: 0.4rem;
          /* 숨긴 날짜(1px, absolute)를 탭 안에 묶는다. 없으면 가로로 넘친 탭의 날짜가 일정 칸을 옆으로 넓힌다. */
          position: relative;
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
          background: var(--cp-brand);
          border-color: var(--cp-brand);
          color: var(--cp-surface);
          box-shadow: var(--cp-shadow-btn);
        }

        .day-tab-btn .tab-date {
          /* 흐리지 않는다. 눌린 회색 위에서 .75 로 흐리면 4.14:1 이다. 작고 가는 글자로 이미 물러나 있다. */
          font-size: var(--cp-label-size);
          font-weight: 400;
        }

        /* 날짜는 고른 탭과 오늘 탭에만 보인다. 나머지는 .visually-hidden 처럼 낭독기만 읽는다('2일차 · 09.28'). */
        .day-tab-btn:not(.active):not([data-today]) .tab-date { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }

        /* 여행 당일 카드. 상태는 글자로 알린다. 보라는 예약이라는 뜻만 더한다(지도의 보라 핀과 같다). */
        .departure-card:not([hidden]) { display: grid; gap: 0.2rem; padding: 0.9rem 1rem; margin-bottom: 0.85rem;
          background: var(--cp-surface); border: 2px solid var(--cp-ink); border-radius: var(--cp-radius-card); box-shadow: var(--cp-shadow-card); color: var(--cp-ink); }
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

        /* ====== 휴대폰 일정 목록 (소프트 미니멀, phone-stop-list.js) ======
           데스크톱과 같은 카드 DOM 을 휴대폰에서만 왼쪽 시각 칸 + 흰 카드의 세로 목록으로 놓고, 카드 사이에 이동 줄을 둔다.
           다른 트랙(편집 줄 등)과 섞지 말고 이 묶음에만 더한다. */
        .leg-row, .card-departure, .card-detail-btn, .notice-line { display: none; }
        @media (max-width: 899px) {
          /* 데스크톱의 구간 상자는 없다. 구간은 카드 사이의 이동 줄(.leg-row)이 맡는다. */
          :host([mobile-summary]) .timeline { gap: 0.5rem; }
          :host([mobile-summary]) .timeline > .transit-info { display: none; }
          /* 왼쪽 3rem 은 시작 시각 칸, 그 오른쪽이 카드다(번호 노드·세로 레일은 없다). 좁은 화면의 세로 쌓기를 되돌린다. */
          :host([mobile-summary]) #timeline-container > .timeline-item { flex-direction: row; gap: 0.5rem; }
          :host([mobile-summary]) #timeline-container .time-badge {
            width: 3rem; padding: calc(0.8rem + var(--cp-hair)) 0 0; text-align: left;
            font-size: 0.8rem; font-weight: 400; line-height: 1.4; color: var(--cp-ink-2); font-variant-numeric: tabular-nums;
          }
          /* 오른쪽 44px 은 '자세히' › 띠의 자리다. 글은 그 앞에서 끝난다. */
          :host([mobile-summary]) #timeline-container .schedule-card { flex: 1; min-width: 0; cursor: pointer; padding: 0.8rem 44px 0.8rem 1rem; }
          /* 고른 카드를 맨 위로 굴릴 때 시트 손잡이(위 44px 띠) 아래에 멈춘다. */
          :host([mobile-summary]) #timeline-container > .timeline-item { scroll-margin-top: 3rem; }
          /* 지도와 '다음 장소' 패널이 따라가는 카드. 보라(예약)도 그림자도 아닌 잉크 테두리다. */
          :host([mobile-summary]) #timeline-container > .timeline-item[aria-current] .schedule-card { outline: 2px solid var(--cp-ink); outline-offset: -2px; }
          /* 카드 아래 이동 줄: '지하철 12분'. 누르면 지도가 그 구간을 연다. 글자 버튼이라 채움 없이 둔다(누르는 높이는 44px). */
          :host([mobile-summary]) .leg-row {
            display: inline-flex; align-self: flex-start; align-items: center; gap: 0.4rem; min-height: 44px; margin: -0.4rem 0 -0.4rem calc(3rem + 0.5rem); padding: 0 0.5rem;
            font: inherit; font-size: 0.8rem; font-weight: 600; color: var(--cp-ink-2); text-align: left; cursor: pointer;
            background: transparent; border: 1px solid transparent; border-radius: var(--cp-radius-control);
          }
          /* 터치 기기는 누른 뒤에도 :hover 가 남아 누른 줄만 회색으로 남는다. */
          @media (hover: hover) { :host([mobile-summary]) .leg-row:hover { background: var(--cp-sunken); } }
          :host([mobile-summary]) .leg-row:focus-visible { outline: 2px solid var(--cp-ink); outline-offset: 2px; }
          /* 편집 중에는 카드 사이에서 장소를 넣는다. 읽기 모드는 위의 공통 규칙대로 숨는다. */
          :host([mobile-summary]) .timeline > .insert-slot { padding-left: calc(3rem + 0.5rem); margin-block: 0; }
          /* 일정 이름과 날짜(시트 맨 위) → 날짜 탭 → 안내 한 줄(펼치면 안내들) → 목록, 나머지 버튼·비용은 목록 아래로.
             줄바꿈 flex 라 항목은 저마다 한 줄 전체이고(줄어들 수 있다), 목록 아래 알약 버튼만 제 폭으로 나란히 선다(아래 편집·남은 일정 맞추기). */
          :host([mobile-summary]) #results-content { display: flex; flex-wrap: wrap; align-items: flex-start; }
          :host([mobile-summary]) #results-content > *, :host([mobile-summary]:not([edit-mode])) #edit-bar > * { flex: 1 1 100%; min-width: 0; }
          :host([mobile-summary]) #results-content > * { order: 5; }
          :host([mobile-summary]) #results-content > #day-title-header { order: -2; }
          :host([mobile-summary]) #results-content > #day-tabs-container { order: 0; }
          :host([mobile-summary]) #results-content > #notice-line { order: 1; }
          :host([mobile-summary]) #results-content > :is(#shared-notice, #transit-notice, #end-time-warning, #anchor-time-warning, #boundary-route-warning, .rain-banner, .stop-notes-status) { order: 2; }
          :host([mobile-summary]) #results-content > #timeline-container { order: 4; margin-bottom: 0.75rem; }
          /* 편집 중에는 되돌리기·저장 줄(#edit-bar)이 일정 이름보다 위다. 목록 아래로 밀리면 찾으러 내려가야 한다. */
          :host([mobile-summary][edit-mode]) #results-content > #edit-bar { order: -3; }
          /* 목록 아래: 비용 한 줄(기본 5) → 바꾸는 줄(6, DOM 순서 그대로: 수정 표시·되돌리기, 편집, 남은 일정 맞추기, 편집 중의 시각 조정·동선 개선,
             다시 만들기). DOM 순서를 지켜야 키보드·낭독 순서가 보이는 순서와 같다. 보내는 줄(이미지·링크)은 #results-content 밖이라 그 뒤다.
             읽기 모드의 #edit-bar 는 display: contents 라 > * 순서 규칙이 자식에 닿지 않아 직접 준다. */
          :host([mobile-summary]) #edit-bar > *, :host([mobile-summary]) #results-content > :is(#replan-trip-btn, #recalculate-times-btn, #improve-route-btn, #rebuild-inline-btn) { order: 6; }
          /* 안내는 목록 위 한 줄로 접힌다. 모듈들이 style.display 로 켜므로 !important 로 접고, 한 줄을 누르면(notices-open) 펼친다. */
          :host([mobile-summary]:not([notices-open])) #results-content > :is(#shared-notice, #transit-notice, #end-time-warning, #anchor-time-warning, #boundary-route-warning, .rain-banner, .stop-notes-status) { display: none !important; }
          :host([mobile-summary]) .notice-line:not([hidden]) {
            display: flex; align-items: center; gap: 0.5rem; width: 100%; min-height: 44px; margin-bottom: 0.5rem; padding: 0 0.75rem;
            font: inherit; font-size: 0.85rem; font-weight: 600; text-align: left; color: var(--cp-ink); cursor: pointer;
            background: var(--cp-sunken); border: 1px solid transparent; border-radius: var(--cp-radius-control);
          }
          :host([mobile-summary]) .notice-line-text { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
          :host([mobile-summary]) .notice-line-more { flex-shrink: 0; color: var(--cp-ink-2); }
          /* 경고가 맨 앞이면 한 줄도 경고색이다. 데스크톱 안내처럼 ⓘ 로 시작하고, 고르는 칸처럼 보이는 ▾ 는 두지 않는다. */
          :host([mobile-summary]) .notice-line[data-tone="warn"]:not([hidden]) { color: var(--cp-warn); background: var(--cp-warn-bg); border-color: var(--cp-warn); }
          :host([mobile-summary]) .notice-line-icon { flex-shrink: 0; }
          /* 카드 한 장: 이름·설명 한 줄·칩·예약 배지·예약까지 여유/늦음·출발 안내, 오른쪽 끝에 자세히(›). 영업시간 문장은 문제가 있을 때만 보이고, 개인 메모는 표시만. 나머지는 상세 보기로. */
          :host([mobile-summary]) #timeline-container .schedule-card > :not(.schedule-title-row, .stop-desc, .stop-chips, .card-detail-btn, .card-departure, .visit-hours, .fixed-slack, .stop-note-label:not([hidden])) { display: none; }
          /* 영업 중이면 칩 하나다. 문장은 낭독기에 남고(칩은 aria-hidden) 주의 사항은 상세 보기에 보인다. */
          :host([mobile-summary]) #timeline-container .visit-hours:is([data-status="current"], [data-status="regular"]) { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
          :host([mobile-summary]) #timeline-container .stop-desc { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
          :host([mobile-summary]) #timeline-container .item-edit-actions { display: none; }
          :host([mobile-summary]) #timeline-container .schedule-card { display: flex; flex-direction: column; }
          /* 출발 안내는 카드 끝에 붙는다(departure-card.js). 나중에 끼어드는 칸이 있어도 이름·설명·칩 아래에 남게 한다. */
          :host([mobile-summary]) #timeline-container .card-departure { order: 1; }
          /* 세로 flex 는 자식을 카드 폭으로 늘린다. 메모 알약은 제 폭이다. */
          :host([mobile-summary]) #timeline-container .stop-note-label { align-self: flex-start; }
          :host([mobile-summary]) .trip-title { font-size: 1.25rem; }
          :host([mobile-summary]) .trip-dates { margin-top: 0; }
          :host([mobile-summary]) #timeline-container .schedule-title { font-size: 1.05rem; }
          :host([mobile-summary]) #timeline-container .visit-hours { margin: 0.5rem 0 0; }
          :host([mobile-summary]) #timeline-container .stop-note-label:not([hidden]) { display: inline-block; margin: 0.5rem 0 0; padding: 2px 8px; font-size: 0.8rem; font-weight: 600; color: var(--cp-ink-2); background: var(--cp-sunken); border: 1px solid transparent; border-radius: var(--cp-pill); }
          /* '자세히'는 카드 아래 버튼 줄(카드마다 약 48px)이 아니라 카드 높이 그대로의 오른쪽 44px 띠에 있는 › 다.
             카드를 누르면 지도가 따라가고 › 는 상세 보기를 연다. DOM 은 카드 끝 그대로라 낭독 순서와 이름('해변 자세히')이 같다. */
          :host([mobile-summary]) #timeline-container .card-detail-btn {
            position: absolute; top: 0; right: 0; bottom: 0; display: flex; align-items: center; justify-content: center; width: 44px; padding: 0;
            font: inherit; font-size: 1.5rem; line-height: 1; color: var(--cp-ink-2); cursor: pointer;
            background: transparent; border: 1px solid transparent; border-radius: var(--cp-radius-card);
          }
          @media (hover: hover) { :host([mobile-summary]) #timeline-container .card-detail-btn:hover { background: var(--cp-sunken); } }
          :host([mobile-summary]) #timeline-container .card-detail-btn:focus-visible { outline: 2px solid var(--cp-ink); outline-offset: -4px; }
          /* 여행 당일 예약으로 떠나는 카드의 출발 안내. 보라는 예약이라는 뜻(출발 카드와 같다). */
          :host([mobile-summary]) .card-departure { display: grid; gap: 0.15rem; margin: 0.5rem 0 0; color: var(--cp-anchor); }
          /* 목록의 카드 이름(1.05rem)보다 크지 않게 한다. 한 장씩 보던 때의 큰 글씨는 목록에서 가장 시끄러운 줄이 된다. */
          :host([mobile-summary]) .card-departure strong { font-size: 0.95rem; font-weight: 700; line-height: 1.3; }
          :host([mobile-summary]) .card-departure span { font-size: 0.8rem; font-weight: 600; }
          /* 공유는 지도 위 둥근 버튼이 맡고, 이미지·캘린더·공유는 목록 끝의 작은 회색 알약으로 남는다(전체 폭 버튼 더미가 아니다). */
          :host([mobile-summary]) .itinerary-actions { flex-direction: row; flex-wrap: wrap; margin-top: 0.5rem; }
          :host([mobile-summary]) .itinerary-actions > button { width: auto; min-height: 44px; padding: 0 1rem; font-size: 0.9rem; border-radius: var(--cp-pill); }
          /* 목록 아래 편집·남은 일정 맞추기(편집 중에는 시각 다시 조정·동선 개선도) 같은 줄 버튼도 같은 알약이고, 한 줄에 나란히 선다(좁으면 다음 줄로). */
          :host([mobile-summary]:not([edit-mode])) #edit-mode-btn, :host([mobile-summary]) #results-content > :is(#replan-trip-btn, #recalculate-times-btn, #improve-route-btn) { flex: 0 1 auto; min-height: 44px; margin: 0 0.5rem 0.5rem 0; padding: 0 1rem; font-size: 0.9rem; border-radius: var(--cp-pill); }
          /* 시트를 가장 낮게 내리면 날짜 탭만 보인다. 떠 있는 줄이 그 위를 덮지 않게 물린다(올리면 돌아온다). */
          :host([mobile-summary][sheet-peek]) #actions-primary { display: none; }
          /* 저장한 뒤에는 떠 있는 줄에 다시 만들기 하나만 남는데, 떠 있으면 카드 오른쪽 › 띠를 덮는다. 줄은 숨기고 다시 만들기는
             목록 끝 편집 옆의 글자 버튼(#rebuild-inline-btn)이 맡는다: 일정을 바꾸는 일끼리 한 줄이고, 채우지 않아 편집보다 한 단계 낮다.
             고쳐서 저장할 것이 생기면(data-saved 가 빠지면) 떠 있는 줄이 돌아오고 글자 버튼은 숨는다. 저장 전 초안도 그대로다. */
          :host([mobile-summary]) #results[data-saved] #actions-primary { display: none; }
          /* 숨은 줄이 맡던 홈 표시줄 자리(아래 여백)는 이제 목록 끝 보내는 줄이 비킨다. */
          :host([mobile-summary]) #results[data-saved] .itinerary-actions { padding-bottom: calc(0.75rem + env(safe-area-inset-bottom, 0px)); }
          :host([mobile-summary]:not([edit-mode])) #results[data-saved] #rebuild-inline-btn:not([hidden]) { display: block; flex: 0 1 auto; min-height: 44px; margin: 0 0 0.5rem; padding: 0 0.75rem; font-size: 0.9rem; border-radius: var(--cp-pill); }
        }
        @media (max-width: 899px) {
          /* 여러 날짜 일정은 상자·버튼 줄·비용·날짜 탭이 쌓여 첫 방문지가 시트 기본 높이 밖으로 밀린다. 휴대폰 요약에서는 그 사이 여백을 줄인다.
             버튼 줄은 시트 폭을 채우므로 오른쪽 여백을 두지 않는다(카드와 같은 폭). */
          :host([mobile-summary]) .end-time-fix-btn { margin-right: 0; }
          /* 휴대폰의 비용은 상자 없이 작은 한 줄이다. 날짜 옆에 붙이면 375px 에서 제목이 두 줄로 꺾여 따로 둔다. */
          :host([mobile-summary]) .cost-summary { padding: 0; margin-bottom: 0.35rem; background: transparent; border: 0; font-size: 0.82rem; line-height: 1.3; }
          /* 하루짜리 일정은 날짜 탭 대신 제목 줄이 온다. 제목 아래 여백이 24px 라 여행 당일 상자가 길어지면 첫 방문지가 밀린다. */
          /* 위 여백은 시트 손잡이 막대(시트 위 5~11px) 바로 밑까지만 제목을 내린다. 첫 화면에 방문지가 더 들어오게 아래도 좁힌다. */
          :host([mobile-summary]) #day-title-header { margin-bottom: 0.5rem; padding: 1rem 0 0; }
          :host([mobile-summary]) .day-tabs-container { margin-bottom: 0.35rem; padding-bottom: 0; }
          /* 이동 시간을 재지 못했다는 안내가 뜨거나 상자에 출발 안내 두 줄이 더해져도 첫 방문지가 보여야 한다.
             내용은 그대로 두고 자리만 줄인다: 안내는 글자·여백을 작게, 날짜 탭은 한 줄(높이는 44px 그대로)로 둔다. */
          :host([mobile-summary]) .transit-notice { padding: 0.4rem 0.75rem; margin-bottom: 0.5rem; font-size: 0.8rem; line-height: 1.4; }
          :host([mobile-summary]) .day-tab-btn { min-height: 44px; padding-block: 0; }
        }

        /* 휴대폰 카드의 상세 보기(phone-stop-list.js). 데스크톱에서는 열리지 않는다. */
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
          background: var(--cp-brand);
          color: var(--cp-surface);
          border: var(--cp-hair) solid var(--cp-brand);
          border-radius: var(--cp-radius-control);
          box-shadow: var(--cp-shadow-btn);
          padding: 0.7rem 1.4rem;
          font-family: inherit;
          font-size: 0.95rem;
          font-weight: 700;
          cursor: pointer;
          transition: background 0.12s linear, color 0.12s linear;
        }

        .state-action:hover,
        .state-action:focus-visible {
          background: var(--cp-brand-hover);
          border-color: var(--cp-brand-hover);
          color: var(--cp-surface);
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
          /* 화면 끝에서 띄운 알약이다. 홈 표시줄·제스처 바 자리만큼 더 띄운다. */
          bottom: calc(0.75rem + env(safe-area-inset-bottom, 0px));
          z-index: 2;
          display: flex;
          gap: 0.375rem;
          margin: 0.75rem 0 calc(0.75rem + env(safe-area-inset-bottom, 0px));
          padding: 0.375rem;
          border-radius: var(--cp-pill);
          /* 유리다(tokens.css --cp-glass). 틴트만으로는 밑으로 지나가는 글자가 비쳐 버튼과 겹치므로 흐림과 함께만 쓴다.
             잉크 글자(다시 만들기)와 잉크로 채운 저장만 올린다. 흐린 일정 위 0.8 흰 틴트에서 잉크 글자는 4.5:1 을 넘는다. */
          background: var(--cp-glass);
          -webkit-backdrop-filter: blur(12px);
          backdrop-filter: blur(12px);
          /* 회색 실선: 흰 카드가 밑으로 지나가도 알약의 가장자리가 남는다(흰 선은 그때 사라졌다). */
          border: var(--cp-hair) solid var(--cp-sunken);
          box-shadow: var(--cp-shadow-float);
        }
        /* 글자 폭에서 시작해 남는 자리를 나눈다: 320px 영어에서도 'Save this Itinerary' 가 한 줄이고, 글자를 키우면 그때만 줄을 바꾼다. */
        .actions-primary > button { flex: 1 1 auto; width: auto; min-height: 44px; padding: 0.75rem 1rem; font-size: 0.95rem; border-radius: var(--cp-pill); }
        /* 다시 만들기: 유리 위의 잉크 글자 버튼. 채운 버튼은 저장 하나다. */
        .rebuild-btn { font: inherit; font-weight: 700; color: var(--cp-ink); background: transparent; border: var(--cp-hair) solid transparent; cursor: pointer; }
        @media (hover: hover) { .rebuild-btn:hover { background: var(--cp-sunken); } }
        .rebuild-btn:focus-visible, .actions-primary > .save-btn:focus-visible { outline: 2px solid var(--cp-ink); outline-offset: 2px; }
        .rebuild-btn[hidden] { display: none; }
        /* 목록 끝 글자 버튼은 저장한 휴대폰 일정에서만 보인다(아래 휴대폰 규칙). 넓은 화면은 떠 있는 줄의 다시 만들기 그대로다. */
        #rebuild-inline-btn { display: none; }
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
          background: var(--cp-brand);
          color: var(--cp-surface);
          border: var(--cp-hair) solid var(--cp-brand);
          box-shadow: var(--cp-shadow-btn);
        }

        .save-btn:hover:not(:disabled),
        .save-btn:focus-visible:not(:disabled) {
          background: var(--cp-brand-hover);
          border-color: var(--cp-brand-hover);
          color: var(--cp-surface);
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
