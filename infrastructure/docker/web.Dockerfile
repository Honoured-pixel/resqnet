# ---- Stage 1: Base ----
FROM node:22-alpine AS base
RUN corepack enable && corepack prepare pnpm@10.0.0 --activate
WORKDIR /app

# ---- Stage 2: Builder ----
FROM base AS builder
COPY pnpm-workspace.yaml package.json pnpm-lock.yaml* .npmrc tsconfig.base.json ./
COPY packages ./packages
COPY apps/web ./apps/web

RUN pnpm install --frozen-lockfile || pnpm install
RUN pnpm build:packages
RUN pnpm --filter @resqnet/web build

# ---- Stage 3: Development Target ----
FROM base AS development
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages ./packages
COPY --from=builder /app/apps/web ./apps/web
COPY pnpm-workspace.yaml package.json tsconfig.base.json ./
EXPOSE 5173
CMD ["pnpm", "--filter", "@resqnet/web", "dev", "--", "--host", "0.0.0.0"]

# ---- Stage 4: Production Static Server ----
FROM nginx:1.27-alpine AS production
COPY --from=builder /app/apps/web/dist /usr/share/nginx/html
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
