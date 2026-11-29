# syntax=docker/dockerfile:1
FROM node:24-slim@sha256:873f586f3794f52281bd039bf02c048a0be08fde619338f9941bad1eb6b34530 AS build

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build
RUN node --input-type=module -e "import { readFileSync, writeFileSync } from 'node:fs'; const { name, version } = JSON.parse(readFileSync('package.json', 'utf8')); writeFileSync('package.runtime.json', JSON.stringify({ name, version, private: true, type: 'module' }) + '\n');"

FROM node:24-slim@sha256:873f586f3794f52281bd039bf02c048a0be08fde619338f9941bad1eb6b34530 AS runtime

ENV NODE_ENV=production \
    ACADEMY_DATA=/var/lib/klever-academy \
    ACADEMY_HOST=0.0.0.0 \
    ACADEMY_PORT=8080

WORKDIR /app
RUN groupadd --gid 10001 academy \
    && useradd --uid 10001 --gid 10001 --no-create-home --shell /usr/sbin/nologin academy \
    && mkdir -p /var/lib/klever-academy \
    && chown 10001:10001 /var/lib/klever-academy

COPY --from=build --chown=10001:10001 /app/dist ./dist
COPY --from=build --chown=10001:10001 /app/package.runtime.json ./package.json
COPY --from=build --chown=10001:10001 /app/data/library.json ./data/library.json
COPY --from=build --chown=10001:10001 /app/src/model.ts ./src/model.ts
COPY --from=build --chown=10001:10001 /app/server/db.ts /app/server/index.ts /app/server/sync.ts ./server/

USER 10001:10001
EXPOSE 8080
CMD ["node", "server/index.ts"]
