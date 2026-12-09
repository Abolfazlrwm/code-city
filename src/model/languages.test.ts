import { describe, expect, it } from 'vitest';
import { detectLanguage, estimateLines, isGeneratedFile, languageByName } from './languages.ts';

describe('detectLanguage', () => {
  it.each([
    ['src/index.ts', 'TypeScript'],
    ['types/global.d.ts', 'TypeScript'],
    ['components/App.TSX', 'TypeScript'],
    ['dist/app.min.js', 'JavaScript'],
    ['lib/server.mjs', 'JavaScript'],
    ['pkg/http/server.go', 'Go'],
    ['tools/build.py', 'Python'],
    ['src/core.c', 'C'],
    ['include/core.h', 'C'],
    ['src/engine.cpp', 'C++'],
    ['README.md', 'Markdown'],
    ['package.json', 'JSON'],
    ['.github/workflows/ci.yml', 'YAML'],
    ['Dockerfile', 'Dockerfile'],
    ['docker/api.Dockerfile', 'Dockerfile'],
    ['Makefile', 'Makefile'],
    ['CMakeLists.txt', 'CMake'],
    ['LICENSE', 'Text'],
    ['.gitignore', 'Ignore List'],
    ['.editorconfig', 'EditorConfig'],
    ['.npmrc', 'NPM Config'],
    ['.env.example', 'Dotenv'],
    ['.gitattributes', 'Git Config'],
    ['views/index.ejs', 'EJS'],
    ['views/list.hbs', 'Handlebars'],
    ['test/fixtures/name.tmpl', 'Text'],
    ['test/fixtures/.gitkeep', 'Text'],
    ['LICENSE-MIT', 'Text'],
    ['README_zh-CN.md', 'Markdown'],
    ['assets/logo.png', 'Binary'],
    ['assets/logo.svg', 'SVG'],
    ['weird.unknownext', 'Other'],
    ['noextension', 'Other'],
    ['trailingdot.', 'Other'],
  ])('%s → %s', (path, language) => {
    expect(detectLanguage(path).name).toBe(language);
  });

  it('assigns import extractor families', () => {
    expect(detectLanguage('a.tsx').importFamily).toBe('js');
    expect(detectLanguage('a.vue').importFamily).toBe('js');
    expect(detectLanguage('a.py').importFamily).toBe('python');
    expect(detectLanguage('a.hpp').importFamily).toBe('c');
    expect(detectLanguage('a.go').importFamily).toBe('go');
    expect(detectLanguage('a.rs').importFamily).toBeNull();
  });

  it('uses Linguist colors', () => {
    expect(detectLanguage('x.ts').color).toBe('#3178c6');
    expect(languageByName('Python')?.color).toBe('#3572a5');
    expect(languageByName('Nope')).toBeUndefined();
  });
});

describe('isGeneratedFile', () => {
  it.each([
    ['package-lock.json', true],
    ['web/pnpm-lock.yaml', true],
    ['uv.lock', true],
    ['go.sum', true],
    ['dist/app.min.js', true],
    ['dist/app.js.map', true],
    ['src/lock.ts', false],
    ['package.json', false],
  ])('%s → %s', (path, generated) => {
    expect(isGeneratedFile(path)).toBe(generated);
  });
});

describe('estimateLines', () => {
  it('scales with size per category', () => {
    expect(estimateLines(0, detectLanguage('a.ts'))).toBe(0);
    expect(estimateLines(3200, detectLanguage('a.ts'))).toBe(100);
    expect(estimateLines(6000, detectLanguage('a.md'))).toBe(100);
    expect(estimateLines(10, detectLanguage('a.ts'))).toBe(1);
  });

  it('gives binaries a size-equivalent figure', () => {
    expect(estimateLines(40_000, detectLanguage('a.png'))).toBe(100);
  });
});
