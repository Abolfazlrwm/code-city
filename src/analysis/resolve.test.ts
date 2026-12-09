import { describe, expect, it } from 'vitest';
import { ImportResolver, joinPath, parseGoModule, parsePackageJson } from './resolve.ts';

describe('joinPath', () => {
  it('normalizes . and .. and refuses to leave the repository', () => {
    expect(joinPath('src/ui', '../core/x')).toBe('src/core/x');
    expect(joinPath('', './a/./b')).toBe('a/b');
    expect(joinPath('src', '../../x')).toBeNull();
  });
});

describe('ImportResolver: JavaScript / TypeScript', () => {
  const resolver = new ImportResolver({
    paths: [
      'src/main.ts',
      'src/utils.ts',
      'src/ui/index.tsx',
      'src/ui/Button.vue',
      'src/esm.ts',
      'src/data.json',
      'packages/core/package.json',
      'packages/core/src/index.ts',
      'packages/core/src/helpers/strings.ts',
      'packages/plugin/lib/entry.js',
    ],
    jsPackages: [
      { dir: 'packages/core', name: '@acme/core', entry: null },
      { dir: 'packages/plugin', name: 'acme-plugin', entry: 'packages/plugin/lib/entry.js' },
    ],
  });
  const js = (from: string, specifier: string) => resolver.resolve(from, { specifier }, 'js');

  it('resolves relative paths with extension and index probing', () => {
    expect(js('src/main.ts', './utils')).toEqual(['src/utils.ts']);
    expect(js('src/main.ts', './ui')).toEqual(['src/ui/index.tsx']);
    expect(js('src/ui/index.tsx', './Button.vue')).toEqual(['src/ui/Button.vue']);
    expect(js('src/ui/index.tsx', '../data.json')).toEqual(['src/data.json']);
  });

  it('maps TypeScript ESM .js specifiers to .ts files and strips Vite queries', () => {
    expect(js('src/main.ts', './esm.js')).toEqual(['src/esm.ts']);
    expect(js('src/main.ts', './utils?worker')).toEqual(['src/utils.ts']);
  });

  it('resolves @/ aliases and workspace packages', () => {
    expect(js('src/ui/index.tsx', '@/utils')).toEqual(['src/utils.ts']);
    expect(js('src/main.ts', '@acme/core')).toEqual(['packages/core/src/index.ts']);
    expect(js('src/main.ts', '@acme/core/helpers/strings')).toEqual([
      'packages/core/src/helpers/strings.ts',
    ]);
    expect(js('src/main.ts', 'acme-plugin')).toEqual(['packages/plugin/lib/entry.js']);
  });

  it('ignores third-party packages and missing files', () => {
    expect(js('src/main.ts', 'react')).toEqual([]);
    expect(js('src/main.ts', './missing')).toEqual([]);
    expect(js('src/main.ts', '../../outside')).toEqual([]);
  });
});

describe('ImportResolver: Python', () => {
  const resolver = new ImportResolver({
    paths: [
      'src/app/__init__.py',
      'src/app/views.py',
      'src/app/models/__init__.py',
      'src/app/models/user.py',
      'src/app/api/routes.py',
      'tests/test_views.py',
    ],
  });
  const py = (from: string, specifier: string, level = 0, names?: string[]) =>
    resolver.resolve(from, { specifier, level, ...(names ? { names } : {}) }, 'python');

  it('resolves absolute imports from any source root', () => {
    expect(py('tests/test_views.py', 'app.views')).toEqual(['src/app/views.py']);
    expect(py('tests/test_views.py', 'app')).toEqual(['src/app/__init__.py']);
    expect(py('tests/test_views.py', 'app.views.helpers')).toEqual(['src/app/views.py']);
  });

  it('prefers sub-modules named in from-imports', () => {
    expect(py('tests/test_views.py', 'app.models', 0, ['user'])).toEqual([
      'src/app/models/user.py',
    ]);
    expect(py('tests/test_views.py', 'app.models', 0, ['User'])).toEqual([
      'src/app/models/__init__.py',
    ]);
  });

  it('resolves relative imports by level', () => {
    expect(py('src/app/api/routes.py', '', 1, ['missing'])).toEqual([]);
    expect(py('src/app/api/routes.py', 'models', 2, ['user'])).toEqual(['src/app/models/user.py']);
    expect(py('src/app/models/user.py', '', 2, ['views'])).toEqual(['src/app/views.py']);
  });

  it('ignores the standard library', () => {
    expect(py('src/app/views.py', 'os.path')).toEqual([]);
  });
});

describe('ImportResolver: C / C++', () => {
  const resolver = new ImportResolver({
    paths: [
      'src/core/util.h',
      'src/core/util.c',
      'src/main.c',
      'include/acme/api.h',
      'third_party/a/config.h',
      'third_party/b/config.h',
      'src/string.h',
    ],
  });
  const c = (from: string, specifier: string, system = false) =>
    resolver.resolve(from, { specifier, system }, 'c');

  it('resolves quoted includes next to the file, then by path suffix', () => {
    expect(c('src/core/util.c', 'util.h')).toEqual(['src/core/util.h']);
    expect(c('src/main.c', 'core/util.h')).toEqual(['src/core/util.h']);
    expect(c('src/main.c', 'acme/api.h')).toEqual(['include/acme/api.h']);
  });

  it('picks the closest of several candidates', () => {
    expect(c('third_party/b/x.c', 'config.h')).toEqual(['third_party/b/config.h']);
  });

  it('only resolves bare system headers that are unique in the repository', () => {
    expect(c('src/main.c', 'stdio.h', true)).toEqual([]);
    expect(c('src/main.c', 'string.h', true)).toEqual(['src/string.h']);
    expect(c('src/main.c', 'config.h', true)).toEqual([]);
  });
});

describe('ImportResolver: Go', () => {
  it('maps module import paths to a representative file of the package', () => {
    const resolver = new ImportResolver({
      paths: [
        'go.mod',
        'main.go',
        'internal/http/doc.go',
        'internal/http/http.go',
        'internal/http/server.go',
        'internal/http/http_test.go',
      ],
      goModules: [{ dir: '', module: 'github.com/acme/app' }],
    });
    expect(
      resolver.resolve('main.go', { specifier: 'github.com/acme/app/internal/http' }, 'go'),
    ).toEqual(['internal/http/http.go']);
    expect(resolver.resolve('main.go', { specifier: 'fmt' }, 'go')).toEqual([]);
  });

  it('understands the std module of the Go repository itself', () => {
    const resolver = new ImportResolver({
      paths: ['src/go.mod', 'src/fmt/print.go', 'src/net/http/server.go', 'src/cmd/go/main.go'],
      goModules: [
        { dir: 'src', module: 'std' },
        { dir: 'src/cmd', module: 'cmd' },
      ],
    });
    expect(resolver.resolve('src/net/http/server.go', { specifier: 'fmt' }, 'go')).toEqual([
      'src/fmt/print.go',
    ]);
    expect(resolver.resolve('src/cmd/go/main.go', { specifier: 'net/http' }, 'go')).toEqual([
      'src/net/http/server.go',
    ]);
  });

  it('falls back to folder suffixes without go.mod', () => {
    const resolver = new ImportResolver({ paths: ['pkg/store/store.go', 'cmd/main.go'] });
    expect(
      resolver.resolve('cmd/main.go', { specifier: 'github.com/old/repo/pkg/store' }, 'go'),
    ).toEqual(['pkg/store/store.go']);
  });
});

describe('metadata parsers', () => {
  it('reads go.mod module paths', () => {
    expect(parseGoModule('module github.com/acme/app\n\ngo 1.22\n')).toBe('github.com/acme/app');
    expect(parseGoModule('// comment\nmodule "example.com/x"\n')).toBe('example.com/x');
    expect(parseGoModule('go 1.22')).toBeNull();
  });

  it('reads package.json names and entries', () => {
    expect(parsePackageJson('packages/a', '{"name":"@x/a","main":"./dist/index.js"}')).toEqual({
      dir: 'packages/a',
      name: '@x/a',
      entry: 'packages/a/dist/index.js',
    });
    expect(parsePackageJson('', '{"private":true}')).toBeNull();
    expect(parsePackageJson('', 'not json')).toBeNull();
  });
});
