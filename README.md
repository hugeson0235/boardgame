# Boardgame Platform — 브라스: 버밍엄 (Brass: Birmingham)

확장 가능한 멀티 보드게임 웹 플랫폼과 첫 번째 게임 모듈 **브라스: 버밍엄 (Brass: Birmingham)**의 풀스택 구현입니다. 영문 공식 하이라이트 룰북(`v2018.11.20`)과 보드엠 한글판 룰북의 모든 규칙과 예외 사항을 100% 반영했습니다.

## 주요 기능

- **확장 가능한 멀티 보드게임 플랫폼 (`@boardgame/platform-core`)**
  - `GameDefinition` 플러그인 인터페이스, 256비트 SHA-256 + ChaCha20 암호학적 결정론 PRNG, 이벤트 소싱 리플레이·임의 턴 분기(`reconstructAt`, `branchSandboxAt`), 플레이어/관전자/샌드박스 뷰 투영.
- **브라스: 버밍엄 100% 규칙 엔진 (`@boardgame/game-brass-birmingham`)**
  - 2·3·4인 공식 세팅(40/54/64장 덱, 5/7/9 상인 타일, 10/9/8라운드), 운하 시대(1770–1830)·철도 시대(1830–1870) 및 **첫 플레이 게임(Introductory Game)** 변형.
  - 6개 행동(건설·네트워크·개발·판매·대출·정보) + 패스, 재건설(본인/상대 탄광·제철소 0큐브 조건), 석탄·철 시장 즉시 매각 및 최선가 채우기, 양조장 단지 및 3방향 링크(`Kidderminster–Worcester–남부 양조장 단지`), 도예 공방 전구 아이콘(I·III 개발 불가) 및 철도 시대 1단계 도예 공방 건설 예외, 글로스터 상인 맥주 무료 개발 선택, 마이너스 수입 부족 시 절반가(내림) 타일 매각, 동점 처리(승점 → 수입 단계 → 남은 돈).
  - 8명의 역사적 인물 및 보드엠 공식 한글/영문 용어 완벽 지원.
- **실시간 멀티플레이·인증·DB 서버 (`@boardgame/server`)**
  - Fastify 5 + `ws` 실시간 방 런타임, Drizzle ORM + Node 내장 `node:sqlite` (PostgreSQL 스키마 호환).
  - **Google OAuth 2.0** + 이메일/비밀번호(`scrypt`) 자체 로그인 + 게스트 빠른체험 (OAuth 키 미설정 시에도 자체/게스트 로그인 정상 동작).
  - **정식/랭크 방**(계정 필수, Undo 불가, 비공개 손패, 멀티플레이어 Elo 및 전적/리플레이 기록) vs **캐주얼/연습 방**(게스트 허용, Undo 투표, 일시정지/재개, 재접속, 샌드박스 내보내기), 실시간 **관전 모드** (손패 및 비공개 정보 완전 차단).
- **인터랙티브 빅토리안 웹 보드 (`@boardgame/web`)**
  - 한국어 기본 + 영문 실시간 전환 토글(지명·카드 원문 병기).
  - **낮(Day) / 밤(Night)** 양면 테마 전환 커스텀 인터랙티브 SVG 웨스트미들랜즈 맵(줌/팬, 합법 위치 하이라이트, 석탄/철 시장, 0–99 진행 트랙, 차례 순서 트랙).
  - 하이브리드 액션 위저드(카드→액션 및 보드 직접 클릭, 유일 출처 자동 소비·복수 출처 선택 팝오버), 인터랙티브 45타일 플레이어 개인판.
  - 로컬 핫시트 손패 가림막(토글), 리플레이 타임라인 스크러버 + 임의 턴 샌드박스 분기, 풀 샌드박스 상태 편집기(철도 시대 점프·자금/수입/시장/타일/링크/카드 편집·JSON 내보내기/불러오기).

## 아키텍처

```text
boardgame/
├── packages/
│   ├── platform-core/              # GameDefinition 계약, ChaCha20 PRNG, 리플레이/분기 엔진, 레지스트리
│   └── game-brass-birmingham/      # 순수 규칙 엔진, 검증된 공식 데이터셋, 비공개 투영, 샌드박스 패치
├── apps/
│   ├── server/                     # Fastify REST, Google OAuth 2.0, scrypt 인증, Drizzle DB, WS 룸
│   └── web/                        # React 19 + Vite + Tailwind 4 + Zustand + 커스텀 SVG 보드
└── tests/e2e/                      # Playwright 브라우저 E2E 및 시각 검증 스위트
```

## 빠른 시작 (로컬 실행)

요구 사항: **Node.js 22.5+ (권장 Node 24/26, 내장 `node:sqlite` 사용)**

```bash
# 1. 의존성 설치
npm install

# 2. 환경 변수 설정 (선택 — 미설정 시 기본 SQLite + 자체/게스트 로그인 즉시 동작)
cp .env.example .env

# 3. 공용 패키지 빌드
npm run build

# 4. 개발 서버 실행 (서버 :4000 + 웹 :5173 동시 실행)
npm run dev
```

브라우저에서 `http://localhost:5173` (또는 프로덕션 단일 서버 `npm run start -w @boardgame/server` 실행 후 `http://localhost:4000`)에 접속하세요.

### Google OAuth 2.0 설정 (선택)
`.env`에 아래 값을 설정하고 Google Cloud Console의 승인된 리디렉션 URI에 `GOOGLE_CALLBACK_URL`을 등록하면 Google 로그인이 자동 활성화됩니다.

```env
GOOGLE_CLIENT_ID=your-client-id.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=your-client-secret
GOOGLE_CALLBACK_URL=http://localhost:4000/api/auth/google/callback
SESSION_SECRET=replace-with-a-random-64-char-secret
```

## 클라우드 PaaS 배포 (Render · Railway · Fly.io)

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/hugeson0235/boardgame)

저장소에 클라우드 PaaS 배포 설정([render.yaml](./render.yaml), [railway.json](./railway.json), [fly.toml](./fly.toml))과 GitHub Actions CI/CD([ci.yml](./.github/workflows/ci.yml), [deploy-fly.yml](./.github/workflows/deploy-fly.yml))가 포함되어 있습니다. 서버가 플랫폼의 공개 HTTPS 도메인(`RENDER_EXTERNAL_URL`, `RAILWAY_PUBLIC_DOMAIN`, `FLY_APP_NAME`)을 자동 감지하므로 별도 환경 변수 없이 바로 접속 가능합니다.

상세 절차(영속 볼륨·도메인·Google OAuth 연동)는 [docs/DEPLOY.md](./docs/DEPLOY.md)를 참고하세요.

## Docker Compose 실행

```bash
docker compose up --build -d
```

기본 포트 `http://localhost:4000`에서 API, WebSocket, 프로덕션 웹 클라이언트가 단일 컨테이너로 구동되며 SQLite 데이터는 `boardgame_data` 볼륨에 영속 저장됩니다.

## 테스트 및 검증

```bash
npm run typecheck   # 전 워크스페이스 TypeScript 정적 검사
npm run test        # platform-core + Brass 규칙 엔진 + 서버 통합 테스트 (Vitest)
npm run test:e2e    # Playwright 브라우저 E2E 및 시각 레이아웃 검증
```
