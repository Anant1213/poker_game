#!/usr/bin/env sh
set -eu

pnpm install
pnpm build
pnpm --filter @poker/engine start &
pnpm --filter @poker/agent-runner start &
pnpm --filter @poker/orchestrator start &
pnpm --filter @poker/api start &
pnpm --filter @poker/web start
