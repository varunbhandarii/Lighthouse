import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const hexColorPattern = /#[0-9a-fA-F]{6}/g;

describe('client design tokens', () => {
  it('keeps raw hex colors in theme.ts only', () => {
    const clientRoot = join(process.cwd(), 'src', 'client');
    const offenders = walk(clientRoot)
      .filter((path) => /\.(css|html|ts|tsx)$/.test(path))
      .flatMap((path) => {
        const matches = readFileSync(path, 'utf8').match(hexColorPattern) ?? [];
        const rel = relative(clientRoot, path);
        return rel === 'theme.ts' ? [] : matches.map((match) => `${rel}:${match}`);
      });

    expect(offenders).toEqual([]);
  });
});

function walk(root: string): string[] {
  return readdirSync(root).flatMap((entry) => {
    const fullPath = join(root, entry);
    return statSync(fullPath).isDirectory() && !fullPath.split(sep).includes('node_modules')
      ? walk(fullPath)
      : [fullPath];
  });
}
