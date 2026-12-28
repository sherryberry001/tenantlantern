import next from 'eslint-config-next/core-web-vitals';
import ts from 'eslint-config-next/typescript';

export default [
  { ignores: ['**/.next/**', '**/node_modules/**', '**/next-env.d.ts', '**/out/**', 'test-results/**', 'playwright-report/**'] },
  ...next, ...ts,
  { settings: { next: { rootDir: ['apps/platform', 'apps/site'] }, react: { version: '19' } }, rules: { '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }] } },
];
