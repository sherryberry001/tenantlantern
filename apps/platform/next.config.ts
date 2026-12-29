import { fileURLToPath } from 'node:url';
import type { NextConfig } from 'next';

const config: NextConfig = {
  output: 'standalone',
  outputFileTracingRoot: fileURLToPath(new URL('../..', import.meta.url)),
  outputFileTracingIncludes: { '/**': ['./src/db/migrations/*.sql'] },
  transpilePackages: ['@lantern/core', '@lantern/demo', '@lantern/ui'],
  serverExternalPackages: ['@electric-sql/pglite', 'pg', 'pino', '@react-pdf/renderer'],
  poweredByHeader: false,
  devIndicators: false,
  agentRules: false,
};
export default config;
