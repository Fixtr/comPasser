# Map Domain 규칙 및 네이밍 컨벤션 (Ubiquitous Language)

## 핵심 원칙
- **도메인 분리**: 이 도메인은 '지도 렌더링', '좌표 변환', '경로 탐색'에만 관여합니다. 전체 여행 일정(`ItineraryPlan`)이나 이벤트 추가 로직(`Planner`)은 알 필요가 없습니다.

## 용어 사전 (Ubiquitous Language)
- **Geocoding (지오코딩)**: 텍스트 주소나 장소 이름을 위경도 좌표(`LatLng`)로 변환하는 행위.
- **Routing (라우팅 / 경로 탐색)**: 두 좌표 사이의 이동 경로 데이터를 가져오는 행위. (UI에서 선을 그리는 데이터 제공).
- **TransitRoute**: 대중교통 경로.
- **WalkingRoute**: 도보 경로.
- **ScheduleItem**: 마커로 표시할 대상 (이전의 'event'를 대체).
- **AnchorSchedule**: 반드시 도착해야 하는 핵심 일정 마커.

## 아키텍처 규칙
- **UI 종속성 분리**: 길찾기 API(DirectionsService)나 지오코딩 API(Geocoder) 호출 코드를 절대로 `map-view.js` (UI) 안에 혼재시키지 마십시오.
- **Service 레이어**: 구글 지도 API 통신은 반드시 `services/geocoding-service.js` 와 `services/routing-service.js` 를 통해서만 이루어져야 합니다.
- **의존성 방향**: UI -> Service (O), Service -> UI (X). Service 모듈은 DOM에 직접 접근하거나 상태를 조작해선 안 됩니다.

## 언어 규칙
- **언어는 값이 아니라 함수로 주입합니다**: `new GeocodingService(loader, { getLanguage })`. 사용자가 도중에 언어를 바꿀 수 있으므로 생성 시점의 값을 붙잡아 두면 토글 후에도 옛 언어로 요청이 나갑니다.
- **지연 로딩**: `map-view` 는 붙거나 보일 때가 아니라 그릴 경로가 생길 때(`renderRoute` → `ensureMap`) Maps JS 를 받습니다. 공유 링크에서 일정 조회(Firestore)와 대역폭을 다투지 않게 하고, 없는 일정에는 지도를 받지 않기 위해서입니다. 로딩 막은 처음에 숨겨져 있고(`aria-hidden`), 문구는 `mapAnalyzing`/`mapRouting` 으로 번역합니다.
- **알려진 한계**: Maps JS API 의 `language` 는 로드 시점에 굳습니다. 언어를 도중에 바꾸면 지도 라벨은 페이지를 새로 열기 전까지 이전 언어로 남고, 타임라인의 장소 이름(`resolvedName`)만 즉시 따라갑니다. 로더는 `map-view` 와 `travel-form` 이 같은 인스턴스를 공유하므로 언어를 인자로 받지 않습니다.
- **지역 및 시간대**: 여행 국가 코드와 시간대는 `plannerRequest`의 목적지 정보(`functions/travel-region.mjs`의 `TRAVEL_REGIONS` 및 도시별 시간대/DST 규칙)를 따릅니다. 목적지 메타데이터가 없는 레거시 요청만 기본값(`KR`, `Asia/Seoul`)을 유지합니다. 대중교통 출발 시각은 기기 현지 시각이 아니라 여행지 시간대로 해석합니다.
- **표기 체계가 다른 이름은 오매칭으로 판정하지 않습니다**: 한글("경복궁")과 로마자("Gyeongbokgung Palace")가 맞붙으면 같은 곳이라도 글자가 겹치지 않습니다. 판단은 `itinerary-resolved-place.mjs` 의 `isComparableName()` 에 있습니다.
- 위 규칙은 표시용 경고에만 적용된다. 지도 좌표 채택의 근거로 번역 불일치를 무조건 허용하지 않는다. 구체적 추천 장소는 이름과 주소를 함께 검색하고 `place-match.mjs`로 정규화한 이름이 같은 후보만 채택한다. 주소 오류로 실패하면 이름만으로 한 번 더 검색하고, 여전히 확인 불가하면 좌표를 생략한다. 일반 활동 제목·사용자 앵커·출발/도착은 기존 위치 입력 검색을 유지한다.
- 위치 확인이 안 된 중간 항목은 다른 두 장소를 바로 잇는 경로로 대체하지 않는다. `displayIndex`가 연속인 구간만 계산한다. 동일 이름의 다른 지점이나 번역·별칭 판별은 텍스트만으로 완전히 보장할 수 없으며, 향후 장소 ID 기반 식별의 별도 과제다.

## UI 렌더링 규칙 

- 사용자가 직접 교체한 일반 장소(`addedByUser` + 유효한 `selectedPlace`)도 고정 장소처럼 선택 ID/좌표를 우선한다. 오래된 `latLng`나 이름 재검색으로 대체하지 않는다. 교체 서비스는 이전 AI `placeIntent`를 제거하므로 추천 검색이 사용자의 선택을 다시 바꾸지 않는다.

- **신규 추천 계약**: `placeIntent`가 있는 일반 항목은 `recommendation-place.mjs`의 목적/유형 계약을 사용한다. 실제 검색은 `GeocodingService.resolveRecommendation()`에서만 한다. 사용자 고정 장소를 기준으로 국가·유형·5km 직선거리·폐업·중복 ID를 검사하고(식당·카페 후보는 직전 장소에서 가까운 순으로 먼저 검사하고, 그 밖의 유형은 Google 관련도 순서를 유지), 공원·박물관·관광지 검색에서는 출발·도착이 아닌 일정 장소(또는 이미 고른 추천)에서 700m 안이면서 이름이 서로 포함되는 후보도 같은 명소로 보고 `duplicate`로 거르고(`isSameLandmark`, 예: "오행산"/"The Marble Mountains" 옆의 "다낭 오행산"), 생성 검색(`geocodeSchedule`)에서 식당·카페가 아닌 AI 목적 문구 검색의 첫 결과가 같은 날 꼭 갈 장소(Place ID 또는 같은 명소)이면 그 항목은 꼭 갈 장소를 바꿔 쓴 것으로 보고 다음 후보나 유형 검색으로 넘어가지 않고 `filtered`로 끝낸다(삿포로 "시계탑 보기"가 TV 타워가 되던 문제; 측정 맞춤이 지우고 빈 시간 채우기가 다시 쓴다). 빈 시간 채우기와 지도 화면 검색은 이 규칙을 쓰지 않는다, 미확인 항목을 주소 검색으로 대체하지 않는다. `placeIntent` 없는 구버전 항목에만 위의 이름 일치 규칙을 적용한다.
  - 저장된 `verifiedPlace`가 같은 목적·유형·중심으로 재사용 가능하면 영업시간·가격을 다시 검사하지 않고 그대로 쓴다. 생성 단계에서 이미 검사했고, 다른 날 탭을 열 때 맞춘 시각으로 다시 검사하면 확인된 장소가 몰래 바뀌거나 빠진다. 영업시간 문제는 타임라인의 영업시간 경고로 보여준다.
  - `placeIntent.landmark`(관광지·공원·박물관만)가 있으면 그 이름으로 먼저 검색한다. 검색 편향은 그날 중심(일반적인 이름이면 가까운 곳이 먼저)이다. 결과 이름이 그 이름을 포함하고 남는 글자가 3자 이하(도시 접두어·관사)이며, 여행 도시 반경(`RECOMMENDATION_CITIES`의 km, 모르는 도시는 그날 중심 5km) 안이며 종류·나라·폐업·중복·영업시간 검사를 통과할 때만 쓴다. 그날 고정 장소와 같으면 바꿔 말한 것으로 보고 뺀다. 아니면 기존 `purpose` 검색으로 넘어간다(다낭 12-20: "오행산 동굴 탐험"이 "동굴 탐험"으로만 검색돼 박당 거리가 됨). 저장된 추천 재사용은 명소 이름이 맞는 장소만 같은 도시 반경으로, 기본 검색으로 고른 장소는 5km로 잰다. `landmarkLocal`(현지어 이름)도 같이 받아 둘 중 하나라도 맞으면 쓰고, 성조 표시는 빼고 비교한다. 명소 이름으로 찾은 결과는 방문 category 대신 명소 종류(공원·박물관·관광지·자연 지형·역사 유적·기념물·국립공원)면 통과한다(다낭 12-21: "Son Tra Peninsula"에 구글이 "Ban Dao Son Tra"(natural_feature)로 답해 APEC Park가 됨).
  - 검색 중심에서 공항(`isAirportName`, 표시 이름 기준)은 뺀다. 그날 다른 고정 장소가 없으면 `geocodeSchedule(..., countryCode, cityId)`로 받은 여행 도시의 중심(`functions/recommendation-cities.mjs` 좌표, ID `city:<cityId>`)을 쓰고, 도시도 없을 때만 공항을 쓴다. 카탈로그 좌표가 시내가 아닌 도시(제주: 한라산)는 `functions/recommendation-cities.mjs`의 `CITY_DOWNTOWNS` 시내 좌표를 쓴다. 이 규칙은 `recommendationCenters()` 하나로, 빈 시간 채우기(`fillMeasuredGaps`)도 같은 함수를 써서 저장된 추천이 지도에서 그대로 재사용된다. 이전에 공항을 중심으로 저장된 추천은 중심 ID가 달라 한 번 다시 검색된다. 직전 장소가 공항이면 검색 편향 기준으로도 쓰지 않는다(제주공항처럼 도시 반경 안에 있어도 결과가 청사 쪽으로 끌려간다).
  - Text Search는 점이 아니라 같은 5km 반경의 원(`{center, radius}`)으로 편향한다. 이전 정류장으로의 편향은 그 정류장이 중심에서 5km 안일 때만 쓴다. 평점 필터는 Places 과금 등급을 올리므로 쓰지 않는다.
- **확정 정보 전달**: 신규 추천의 `places-resolved` 결과는 `verifiedPlace` JSON 사본 또는 명시적 `null`을 포함한다. 전부 미확인이어도 결과를 보내 이전 확정 정보를 지운다. UI는 현재 요청인지 확인하고 state에서만 저장 필드를 갱신한다. AI 생성 경계에서 확정 정보 주장을 제거하되 저장본 재열기는 정상 사본을 보존한다.
- **제한**: 검색당 최대 6초, 하루 추천 검색 총 30초의 대기 예산. 첫 검색어에서 유효 후보가 없으면 동일 유형의 일반 검색어로 한 번만 재시도한다. 유형별 후보는 최대 10개이며 유효한 후보를 선택한다. 거리 조건은 실제 이동시간/영업 여부 검증이 아니다.
- **마커 렌더링 색상 규칙**: 
  - `AnchorSchedule` 일 경우 보라색 핀으로 렌더링.
  - 리스트의 첫 번째 장소일 경우 초록색 핀으로 렌더링.
  - 나머지 일반 장소는 파란색 핀으로 렌더링.
  - 핀 번호는 흰색(`--cp-pin-glyph`)이고, 초록 첫 장소 핀만 잉크(`--cp-ink`)다. 밝은 초록 위 흰 글자는 2.5:1 이다.
- **TransitInfo 전달**: 라우팅 결과물(거리, 소요시간)은 전역 이벤트 버스(`transit-info-ready`)를 통해 다른 컴포넌트(예: Timeline)로 전달될 수 있지만, Map 도메인이 소비자의 형태를 알아서는 안 됩니다.
- **비동기 결과 식별**: `render-map-route`의 `detail`은 `{ plan, context }`입니다. `plan`에는 선택한 하루의 스냅샷이 들어가고, 지도는 `context`를 해석하거나 변경하지 않고 결과에 그대로 돌려줍니다. 결과는 `transit-info-ready: { context, routes }`, `places-resolved: { context, places }`, `transit-unavailable: { context, reason }`입니다.
- **구간 보기**: 구간마다 그린 선 가운데 하나를 고르고 범위만 맞춘다. Directions·Places 추가 요청은 0회다. `services/map-legs.mjs`의 `buildLegList(routes, scheduleItems, t)`가 넘기기 목록과 한 줄 설명을 만든다. `samePlace`와 결과가 없는 구간은 빠지고, 추정 구간과 시간을 재지 못한 점선 구간은 선이 있으므로 들어간다.
  - 실측 구간의 선은 응답의 `overview_path`로 직접 그린다. `DirectionsRenderer`는 노선 표지를 끄는 옵션이 없어 고른 구간에만 지도에 붙인다. 그래서 전체 보기에는 표지가 없다.
  - `showLeg(fromIndex)`는 고른 선을 굵고 진하게, 나머지를 흐리게 하고(색은 바꾸지 않는다), 양 끝이 아닌 핀을 같은 색의 작은 점으로 바꾼 뒤 `frameToItems`로 맞춘다. 합쳐진 핀('1·6')은 번호 하나라도 끝이면 그대로 둔다. `showOverview()`가 되돌린다. `clearMapLayers()`가 선택을 지우므로 날짜를 바꾸거나 다시 그리면 전체 보기다.
  - 넘기기 줄은 `map-view` 안, 지도 위쪽(`--map-overlay-top`, 셸이 버튼 줄 아래로 지정)에 있다. 아래쪽은 일정 시트가 덮는다. 줄이 덮는 높이는 `currentPadding()`이 위 여백에 더한다.
  - 다른 화면은 `window` 이벤트 `show-map-leg: { fromIndex }`로 구간을 연다. 그려진 선이 없는 구간이면 무시한다.
  - 휴대폰 일정 목록은 카드나 카드 사이 이동 줄을 누르면 `show-map-stop: { index }`(`showStop`)를 보낸다. 지도는 그 자리를 `_wantedStop`으로 기억해 그 자리에서 나가는 구간을, 없으면 그 핀을, 핀도 없으면 그날 전체를 보인다. `clearMapLayers`·다시 그리기에도 남아서 핀을 그린 뒤와 구간을 그린 뒤에 다시 맞춘다. 경로 요청과 분석 이벤트는 없다. 휴대폰(900px 미만)에서는 목록과 지도 위 '다음 장소까지' 패널이 같은 일을 하므로 넘기기 줄을 숨긴다.
  - 넘기기 줄의 글자는 `updateStepper()`가 매번 `t()`로 다시 만든다. 일정 화면은 언어가 바뀌어도 지도를 다시 요청하지 않으므로 `map-view`가 `i18n-changed`를 직접 듣는다.
  - 실제 브라우저 확인은 `test/browser/map-leg-smoke.js` 뒷부분이 한다. 진짜 `map-view`를 가짜 Maps 라이브러리 위에 올린다(Google 요청 없음).
- **이전 요청 무효화**: 새 요청, `cancel-map-route`, `clearMap()`, 컴포넌트 해제는 이전 렌더링을 무효화합니다. SDK 로딩·지오코딩·각 경로 응답 뒤에는 최신 요청인지 확인한 다음 마커/경로선/로딩 상태/결과 이벤트를 변경합니다. 이미 시작한 외부 API 호출은 끝날 수 있지만, 오래된 결과를 화면에 반영해서는 안 됩니다.

- `RoutingService.getTransitRoute()` compares provider walking directions on coordinate legs within 1.5 km. Select an available walk of at most 20 minutes only when no slower than transit; when transit fails, any measured walk is used. Google Maps Platform coverage lists no walking directions for South Korea (requests return `ZERO_RESULTS`), so when transit and walking both fail on a coordinate leg of at most 1.5 km, return `{ estimated: true, routes }` with straight-line distance × 1.3 at 4 km/h instead of leaving the leg unknown. `map-view` draws an estimated leg dashed (never through `DirectionsRenderer`) and labels it `estimatedWalkDuration` with the `estimatedWalkNote` warning. Google Maps Platform has no transit data for Japan (TRANSIT returns `ZERO_RESULTS`; driving works), so when transit fails on any other leg (longer than 1.5 km, or text-only) and no measured walk exists, ask DRIVING and return `{ estimated: true, mode: 'TRANSIT', routes }` with drive × 1.3 + 10 minutes, labelled `estimatedTransitDuration` with the `estimatedTransitNote` warning and drawn dashed. A transit answer whose distance is more than 3× the straight line and 5 km past it (Da Nang 12-20: a 6 km leg answered by tour shuttles, 53 km in 3 h 5 min) is treated the same way outside `KR`: a measured walk, else the drive-based estimate, else (failed drive, or a drive over 90 minutes) Google's own answer. A drive over 90 minutes (intercity rail) leaves the leg unknown with an error carrying no provider `code`; a failed drive rethrows the transit error. Google serves neither walking nor driving directions in Korea, so callers pass the trip `countryCode` (`getTransitRoute(origin, destination, departureTime, { countryCode })`) and a `KR` leg asks TRANSIT only: no WALKING or DRIVING request that would always fail and spend the Maps key project's 320-per-day Directions quota. A short `KR` leg still gets the straight-line estimate; a longer one keeps the transit error. `map-view` marks a failed leg `noRoute: true` only when the error `code` is `ZERO_RESULTS` or `NOT_FOUND`. Route results (in flight or settled) are shared by every `RoutingService` instance for five minutes, keyed by origin/destination (coordinates to 6 decimals, or place text) and departure minute, so generation checks and the result map do not request the same leg twice. Failures and estimates are not shared, except a detour's drive-based estimate (`detour: true`), which came from a successful answer. Preflight and result rendering use the same selected coordinates. Keep walking warnings and the correct walking verification link visible. Round measured seconds up to whole minutes.
- Generic recommendations exclude names explicitly indicating airport-terminal, airside or duty-free interiors because access is unverified, and addresses inside an airport terminal ("공항 + (여객/국내선/국제선)터미널/청사/terminal" or "공항 국내선/국제선/N층", e.g. 제주국제공항여객청사 4층); an address on an airport road (공항로) alone and the downtown 도심공항터미널 are kept. This is a bounded name/address filter, not a universal access check; user-selected fixed stops remain authoritative. Reserve selected must-visit IDs from every other day as well as resolved recommendation IDs.

## Travel regions

- Curated destination lookup may supply explicitly reviewed `searchAliases` and a required country code to `resolvePlace`. Match only the catalogue name or those exact aliases; require a valid Place ID/coordinate snapshot and the returned country component. Other named schedule searches retain their strict identity checks. Provider errors propagate for this scoped lookup so daily quota exhaustion is shown separately from an unmatched place.

Travel country and time zone come from the planner request via `functions/travel-region.mjs` (`TRAVEL_REGIONS`, covering all supported catalogue countries and cities with Intl-based DST resolution). Pass the country code to Places search and recommendation country checks, and use the destination time zone when creating transit departure instants. Do not reject an airport just for lying outside the selected city. Nonexistent local DST times fail canonical validation. Legacy requests without destination metadata keep the Korea (`KR` / `Asia/Seoul`) default.
