import type { NextConfig } from 'next';

const config: NextConfig = {
  output: 'export', images: { unoptimized: true }, poweredByHeader: false, devIndicators: false, agentRules: false,
  outputFileTracingRoot: new URL('../..', import.meta.url).pathname,
  transpilePackages: ['@guardian/core', '@guardian/demo', '@guardian/ui'],
};
export default config;
