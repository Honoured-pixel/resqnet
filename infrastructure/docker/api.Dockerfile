# ---- Stage 1: Base ----
FROM node:22-alpine AS base
RUN corepack enable && corepack prepare pnpm@10.0.0 --activate
WORKDIR /app

# ---- Stage 2: Dependencies & Build ----
FROM base AS builder
COPY pnpm-workspace.yaml package.json pnpm-lock.yaml* .npmrc tsconfig.base.json ./
COPY packages ./packages
COPY apps/api ./apps/api

RUN pnpm install --frozen-lockfile || pnpm install
RUN pnpm build:packages
RUN pnpm --filter @resqnet/api prisma:generate
RUN pnpm --filter @resqnet/api build

# ---- Stage 3: Development Target ----
FROM base AS development
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages ./packages
COPY --from=builder /app/apps/api ./apps/api
COPY pnpm-workspace.yaml package.json tsconfig.base.json ./
EXPOSE 4000
CMD ["pnpm", "--filter", "@resqnet/api", "dev"]

# ---- Stage 4: Production Runtime ----
FROM node:22-alpine AS production
WORKDIR /app
ENV NODE_ENV=production
RUN addgroup -S resqnet && adduser -S resqnet -G resqnet

COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages ./packages
COPY --from=builder /app/apps/api/dist ./apps/api/dist
COPY --from=builder /app/apps/api/prisma ./apps/api/prisma
COPY --from=builder /app/apps/api/package.json ./apps/api/package.json

USER resqnet
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://localhost:4000/api/v1/health || exit 1
CMD ["node", "apps/api/dist/main.js"]
