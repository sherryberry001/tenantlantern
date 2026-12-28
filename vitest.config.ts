import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const at = (p: string) => fileURLToPath(new URL(p, import.meta.url));
export default defineConfig({
  resolve: { alias: { '@/': at('./apps/platform/src/'), 'server-only': at('./apps/platform/test/server-only.ts') } },
  test: { include: ['packages/*/test/**/*.test.ts', 'apps/platform/test/**/*.test.ts', 'tools/test/**/*.test.ts'], testTimeout: 20_000 },
});
