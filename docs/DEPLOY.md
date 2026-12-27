# 클라우드 PaaS 배포 가이드 (Render · Railway · Fly.io)

본 프로젝트는 단일 컨테이너([Dockerfile](../Dockerfile)) 안에서 **Fastify API + WebSocket 멀티플레이 + Drizzle SQLite(`node:sqlite`) + 프로덕션 React 웹 클라이언트**를 함께 서빙합니다.

또한 서버([apps/server/src/config.ts](../apps/server/src/config.ts))가 아래 플랫폼 환경 변수를 자동 감지하여 HTTPS 오리진, `Secure` 쿠키, `trustProxy`, Google OAuth 콜백 URL을 자동 구성합니다.

- **Render**: `RENDER_EXTERNAL_URL`
- **Railway**: `RAILWAY_PUBLIC_DOMAIN`
- **Fly.io**: `FLY_APP_NAME` (`https://<app>.fly.dev`)

---

## 1. Render (가장 빠른 1클릭 배포 — 무료 티어 가능)

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/hugeson0235/boardgame)

1. 위 **Deploy to Render** 버튼을 클릭하거나 Render Dashboard에서 **New → Blueprint**를 선택하고 `hugeson0235/boardgame`을 연결합니다.
2. [render.yaml](../render.yaml)이 자동으로 `SESSION_SECRET`을 생성하고 Docker 빌드를 시작합니다.
3. 배포 완료 후 발급된 `https://<service-name>.onrender.com`으로 바로 접속해 자체 로그인·게스트·온라인 방·관전·핫시트·샌드박스를 사용할 수 있습니다.
4. **영속 DB 유지(선택)**: Render Free 플랜은 슬립/재배포 시 파일시스템이 초기화됩니다. 매치 기록·계정을 영속 보관하려면 Render Starter 플랜으로 전환한 뒤 `render.yaml` 하단의 `disk` 블록 주석을 해제하세요.

---

## 2. Railway (1클릭 Docker 배포 + 영속 볼륨)

1. [Railway](https://railway.com)에서 **New Project → Deploy from GitHub repo** → `hugeson0235/boardgame` 선택.
2. [railway.json](../railway.json)이 자동으로 `Dockerfile` 빌드 및 `/api/health` 헬스체크를 설정합니다.
3. **Settings → Networking → Generate Domain**으로 공개 HTTPS 도메인을 생성합니다(`RAILWAY_PUBLIC_DOMAIN` 자동 주입).
4. **Variables** 탭에 아래 2개만 추가합니다.
   - `SESSION_SECRET`: 32바이트 이상 랜덤 문자열 (예: `openssl rand -hex 32`)
   - `SQLITE_PATH`: `/app/data/boardgame.db`
5. **Volumes → Add Volume**으로 마운트 경로 `/app/data`를 연결하면 재배포 후에도 SQLite DB가 유지됩니다.

---

## 3. Fly.io (도쿄 `nrt` 리전 저지연 + 1GB 영속 볼륨 + GitHub Actions 자동 배포)

[fly.toml](../fly.toml)이 한국에서 지연이 가장 낮은 도쿄(`nrt`) 리전, 1GB 영속 볼륨(`/app/data`), 자동 HTTPS, 유휴 시 자동 절전(`auto_stop_machines`)까지 구성되어 있습니다.

### 초기 1회 설정 (로컬 또는 CLI)
```bash
# 1. Fly CLI 설치 및 로그인
fly auth login

# 2. 앱 이름 충돌 시 fly.toml의 app 값만 고유 이름으로 변경 후 배포
fly apps create hugeson0235-boardgame
fly secrets set SESSION_SECRET="$(openssl rand -hex 32)"
fly deploy
```

### GitHub Actions 자동 배포 연동 (`.github/workflows/deploy-fly.yml`)
```bash
fly tokens create deploy -x 999999h
```
발급된 토큰을 GitHub 저장소의 **Settings → Secrets and variables → Actions → New repository secret**에 `FLY_API_TOKEN`으로 등록하면:
- GitHub Actions 탭의 **Deploy to Fly.io → Run workflow** 버튼 클릭, 또는
- `git tag v1.0.0 && git push origin v1.0.0` 태그 푸시 시 자동 배포됩니다.

---

## 4. 추후 Google OAuth 2.0 및 커스텀 도메인 연동

자체 이메일/비밀번호 로그인과 게스트 모드는 추가 키 없이 즉시 동작합니다. 추후 Google 로그인을 활성화하려면:

1. [Google Cloud Console](https://console.cloud.google.com/apis/credentials) → **OAuth 2.0 클라이언트 ID (웹 애플리케이션)** 생성.
2. **승인된 리디렉션 URI**에 배포 주소 기준 콜백 등록:
   - 예: `https://<your-domain>/api/auth/google/callback`
3. 배포 플랫폼 환경 변수에 아래 값 추가 후 재시작:
   ```env
   GOOGLE_CLIENT_ID=xxxx.apps.googleusercontent.com
   GOOGLE_CLIENT_SECRET=GOCSPX-xxxx
   # 커스텀 도메인을 붙인 경우에만 아래 3개 추가:
   APP_ORIGIN=https://play.yourdomain.com
   SERVER_ORIGIN=https://play.yourdomain.com
   GOOGLE_CALLBACK_URL=https://play.yourdomain.com/api/auth/google/callback
   ```
4. 서버가 `/api/auth/providers`에서 `google: true`를 반환하며 로그인 모달의 **Google로 계속하기** 버튼이 즉시 활성화됩니다.
