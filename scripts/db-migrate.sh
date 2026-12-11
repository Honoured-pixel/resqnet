#!/usr/bin/env bash
set -euo pipefail

pnpm --filter @resqnet/api prisma:generate
pnpm --filter @resqnet/api prisma:migrate:deploy
pnpm --filter @resqnet/api prisma:seed
