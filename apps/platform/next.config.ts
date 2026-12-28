import type { NextConfig } from 'next';

const config: NextConfig = {
  output: 'standalone',
  outputFileTracingRoot: new URL('../..', import.meta.url).pathname,
  outputFileTracingIncludes: { '/**': ['./src/db/migrations/*.sql'] },
  transpilePackages: ['@guardian/core', '@guardian/demo', '@guardian/ui'],
  serverExternalPackages: ['@electric-sql/pglite', 'pg', 'pino', '@react-pdf/renderer'],
  poweredByHeader: false,
  devIndicators: false,
  agentRules: false,
};
export default config;
