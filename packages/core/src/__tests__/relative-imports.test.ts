import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const SRC = dirname(dirname(fileURLToPath(import.meta.url)));

/** The TypeScript files under `dir`, without tests. */
function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === '__tests__' ? [] : sources(path);
    return entry.name.endsWith('.ts') ? [path] : [];
  });
}

describe("core's sources", () => {
  it('give every relative import the .js extension', () => {
    const missing = sources(SRC).flatMap((path) =>
      [...readFileSync(path, 'utf-8').matchAll(/from '(\.{1,2}\/[^']*)'/g)]
        .filter(([, specifier]) => !specifier!.endsWith('.js'))
        .map(([, specifier]) => `${relative(SRC, path)}: ${specifier}`)
    );
    expect(missing).toEqual([]);
  });
});
