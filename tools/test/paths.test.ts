import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

const root = fileURLToPath(new URL('../../', import.meta.url));

// The pathname of a file URL is "/C:/..." on Windows and has %20 for a space. Both broke the build.
it('turns file URLs into paths with fileURLToPath', () => {
  const files = execFileSync('git', ['ls-files', '*.ts', '*.tsx', '*.mjs'], { cwd: root, encoding: 'utf8' }).split('\n').filter((f) => f && existsSync(join(root, f)));
  expect(files.length).toBeGreaterThan(50);
  expect(files.filter((f) => /import\.meta\.url\)\.pathname/.test(readFileSync(join(root, f), 'utf8')))).toEqual([]);
});
