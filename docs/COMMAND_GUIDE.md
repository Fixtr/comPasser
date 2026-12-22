# 도메인 명령 가이드 인덱스 (COMMAND_GUIDE.md)

프로젝트 전반의 개발·디자인·테스트 규칙은 루트의 [AGENTS.md](../AGENTS.md)를 단일 기준으로 따릅니다.

각 도메인의 비즈니스 로직, 제약 조건, 외부 API/보안 불변식은 아래 도메인별 가이드를 참조하세요.

- **Auth**: [src/domains/auth/COMMAND_GUIDE.md](../src/domains/auth/COMMAND_GUIDE.md) — 인증 중앙화, 게스트 컨텍스트, 비밀번호 재설정, 계정 탈퇴 사전 검증
- **Planner**: [src/domains/planner/COMMAND_GUIDE.md](../src/domains/planner/COMMAND_GUIDE.md) — 입력 드래프트, 제약 정규화/검증 경계, AI 생성·추천 파이프라인
- **Itinerary**: [src/domains/itinerary/COMMAND_GUIDE.md](../src/domains/itinerary/COMMAND_GUIDE.md) — 타임라인 상태, 실측 맞춤/영업시간/빈 시간 채우기, 저장/공유/오프라인/내보내기
- **Map**: [src/domains/map/COMMAND_GUIDE.md](../src/domains/map/COMMAND_GUIDE.md) — 지오코딩/라우팅 분리, 추천 장소 검증, 추정 경로 및 API 쿼터 정책
- **Profile**: [src/domains/profile/COMMAND_GUIDE.md](../src/domains/profile/COMMAND_GUIDE.md) — 프로필 경계, 서버 기반 계정 탈퇴 영속성, 오프라인 스냅샷 관리

## 공통 불변 원칙
- **데이터 무결성**: 사용자에게 표시되는 정보와 저장/처리 스키마([Schema.md](./Schema.md))는 일치해야 합니다.
- **사용자 제약 우선**: 출발/도착지, 시작/종료 시간, 고정 일정(Anchor)은 AI 추천보다 항상 우선하며 결정적 검증/후처리로 보장합니다.
