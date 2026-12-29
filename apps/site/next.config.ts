import { fileURLToPath } from 'node:url';
import type { NextConfig } from 'next';

const config: NextConfig = {
  output: 'export', images: { unoptimized: true }, poweredByHeader: false, devIndicators: false, agentRules: false,
  outputFileTracingRoot: fileURLToPath(new URL('../..', import.meta.url)),
  transpilePackages: ['@lantern/core', '@lantern/demo', '@lantern/ui'],
};
export default config;
