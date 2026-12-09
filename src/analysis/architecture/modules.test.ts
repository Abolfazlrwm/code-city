import { describe, expect, it } from 'vitest';
import { chooseModules, moduleLookup } from './modules.ts';

describe('chooseModules', () => {
  it('starts from the top-level folders and keeps root files apart', () => {
    expect(chooseModules(['index.js', 'lib/a.js', 'lib/b.js', 'test/a.js', 'test/b.js'])).toEqual([
      '',
      'lib',
      'test',
    ]);
  });

  it('splits a folder that holds most of the code into its sub-folders', () => {
    const modules = chooseModules([
      'src/main.ts',
      'src/core/a.ts',
      'src/core/b.ts',
      'src/ui/c.ts',
      'src/ui/d.ts',
      'src/ui/deep/e.ts',
      'test/a.test.ts',
    ]);
    // `src` keeps its own file; `src/ui/deep` stays inside `src/ui` (no longer dominant).
    expect(modules).toEqual(['src', 'src/core', 'src/ui', 'test']);
  });

  it('walks down single-folder chains such as src/main/java', () => {
    const modules = chooseModules([
      'src/main/java/org/app/a/A.java',
      'src/main/java/org/app/a/B.java',
      'src/main/java/org/app/b/C.java',
      'src/main/java/org/app/b/D.java',
    ]);
    expect(modules).toEqual(['src/main/java/org/app/a', 'src/main/java/org/app/b']);
  });

  it('splits containers such as packages/ even when they are not dominant', () => {
    const paths = [
      ...Array.from({ length: 4 }, (_, i) => `packages/core/src/f${i}.ts`),
      ...Array.from({ length: 3 }, (_, i) => `packages/dom/src/f${i}.ts`),
      ...Array.from({ length: 9 }, (_, i) => `docs/site/p${i}.ts`),
      ...Array.from({ length: 9 }, (_, i) => `compiler/c${i}.ts`),
    ];
    // packages/ holds 7 of 25 files (28%): not dominant, but a container.
    expect(chooseModules(paths)).toEqual([
      'compiler',
      'docs/site',
      'packages/core/src',
      'packages/dom/src',
    ]);
  });

  it('never splits folders of tests, and lets single-folder chains give way', () => {
    const paths = [
      'src/flask/app.py',
      'src/flask/cli.py',
      'src/flask/json/tag.py',
      'tests/test_a.py',
      'tests/unit/test_b.py',
      'tests/unit/test_c.py',
      'tests/e2e/test_d.py',
      'tests/e2e/test_e.py',
      'tests/e2e/test_f.py',
    ];
    const isTest = (path: string): boolean => path.startsWith('tests/');
    expect(chooseModules(paths, isTest)).toEqual(['src/flask', 'tests']);
  });

  it('handles empty input and flat repositories', () => {
    expect(chooseModules([])).toEqual([]);
    expect(chooseModules(['a.c', 'b.c'])).toEqual(['']);
  });
});

describe('moduleLookup', () => {
  it('finds the deepest module that contains a file', () => {
    const lookup = moduleLookup(['', 'src', 'src/ui']);
    expect(lookup('src/ui/deep/x.ts')).toBe('src/ui');
    expect(lookup('src/main.ts')).toBe('src');
    expect(lookup('README.md')).toBe('');
    expect(lookup('docs/guide.md')).toBe('');
  });
});
