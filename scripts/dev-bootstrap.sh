#!/usr/bin/env bash
set -euo pipefail

if [ ! -f ".env" ]; then
  cp .env.example .env
  echo "[bootstrap] Created .env from .env.example"
fi

docker compose up -d postgres redis
pnpm install
pnpm build:packages
pnpm --filter @resqnet/api prisma:generate
pnpm --filter @resqnet/api prisma:migrate:deploy
pnpm --filter @resqnet/api prisma:seed
echo "[bootstrap] ResQNet Phase 1 environment ready. Run 'pnpm dev' to start API and Web."
