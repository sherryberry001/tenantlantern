import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { controlsPage, permissionsPage } from '../generate-docs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const files = ['.', 'docs', 'docs/community'].filter((d) => existsSync(join(root, d))).flatMap((d) => readdirSync(join(root, d)).filter((f) => f.endsWith('.md')).map((f) => join(d, f)));

describe('documentation', () => {
  it('has reference pages that match the code', () => {
    expect(readFileSync(join(root, 'docs/permissions.md'), 'utf8')).toBe(permissionsPage());
    expect(readFileSync(join(root, 'docs/controls.md'), 'utf8')).toBe(controlsPage());
  });
  it.each(files)('%s only links to files that exist', (file) => {
    const text = readFileSync(join(root, file), 'utf8').replace(/```[\s\S]*?```/g, '');
    const links = [...text.matchAll(/\]\(([^)\s]+)\)/g)].map((m) => m[1]!).filter((l) => !/^(https?:|mailto:|#)/.test(l));
    expect(links.filter((l) => !existsSync(resolve(root, dirname(file), l.split('#')[0]!)))).toEqual([]);
  });
});
