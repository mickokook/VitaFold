FROM node:22-bookworm-slim AS build

WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/render/package.json apps/render/package.json
COPY packages ./packages
RUN pnpm install --frozen-lockfile --network-concurrency=4 --fetch-retries=6 --fetch-timeout=300000 --filter @vitafold/render...
COPY apps/render ./apps/render
RUN pnpm --filter @vitafold/render... -r build

FROM node:22-bookworm-slim AS runtime

ENV NODE_ENV=production \
    RENDER_PORT=4100 \
    PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/usr/bin/chromium
WORKDIR /app
RUN --mount=type=cache,target=/var/cache/apt,sharing=shared \
    --mount=type=cache,target=/var/lib/apt/lists,sharing=shared \
    sed -i -e 's|http://deb.debian.org/debian-security|http://mirrors.tuna.tsinghua.edu.cn/debian-security|g' -e 's|http://deb.debian.org/debian|http://mirrors.tuna.tsinghua.edu.cn/debian|g' /etc/apt/sources.list.d/debian.sources \
    && apt-get -o Acquire::Retries=10 update \
    && apt-get -o Acquire::Retries=10 install -y --no-install-recommends --fix-missing chromium fonts-liberation fonts-noto-cjk
COPY --from=build /app /app
USER node
EXPOSE 4100
CMD ["node", "apps/render/dist/server.js"]
