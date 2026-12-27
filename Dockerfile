# syntax=docker/dockerfile:1

FROM node:24-slim AS builder
WORKDIR /app

COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/platform-core/package.json packages/platform-core/tsconfig.json ./packages/platform-core/
COPY packages/game-brass-birmingham/package.json packages/game-brass-birmingham/tsconfig.json ./packages/game-brass-birmingham/
COPY apps/server/package.json apps/server/tsconfig.json ./apps/server/
COPY apps/web/package.json apps/web/tsconfig.json apps/web/vite.config.ts apps/web/index.html ./apps/web/

RUN npm ci

COPY packages ./packages
COPY apps ./apps

RUN npm run build -w @boardgame/platform-core \
  && npm run build -w @boardgame/game-brass-birmingham \
  && npm run build -w @boardgame/server \
  && npm run build -w @boardgame/web

FROM node:24-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=4000
ENV HOST=0.0.0.0
ENV SQLITE_PATH=/app/data/boardgame.db

COPY package.json package-lock.json ./
COPY packages/platform-core/package.json ./packages/platform-core/
COPY packages/game-brass-birmingham/package.json ./packages/game-brass-birmingham/
COPY apps/server/package.json ./apps/server/
COPY apps/web/package.json ./apps/web/

RUN npm ci --omit=dev

COPY --from=builder /app/packages/platform-core/dist ./packages/platform-core/dist
COPY --from=builder /app/packages/game-brass-birmingham/dist ./packages/game-brass-birmingham/dist
COPY --from=builder /app/apps/server/dist ./apps/server/dist
COPY --from=builder /app/apps/web/dist ./apps/web/dist

RUN mkdir -p /app/data && chown -R node:node /app/data
USER node

EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "const port = process.env.PORT || 4000; fetch('http://127.0.0.1:' + port + '/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "apps/server/dist/index.js"]
