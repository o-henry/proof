FROM node:24.18.0-bookworm-slim AS build

ENV PNPM_HOME=/pnpm
ENV PATH=/pnpm:$PATH
WORKDIR /workspace

RUN corepack enable && corepack prepare pnpm@10.33.0 --activate

COPY . .
RUN pnpm install --frozen-lockfile
RUN pnpm --filter @nowproof/api... build
RUN pnpm --filter @nowproof/api deploy --prod --legacy /opt/nowproof-api

FROM node:24.18.0-bookworm-slim AS runtime

ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=8787
WORKDIR /app

COPY --from=build --chown=node:node /opt/nowproof-api ./apps/api
COPY --from=build --chown=node:node /workspace/registries ./registries
COPY --from=build --chown=node:node /workspace/infra/migrations ./infra/migrations
COPY --chown=node:node infra/docker/api-healthcheck.mjs ./infra/docker/api-healthcheck.mjs

USER node
EXPOSE 8787
CMD ["node", "apps/api/dist/server.js"]
