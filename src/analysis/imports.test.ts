import { describe, expect, it } from 'vitest';
import { countLines, extractImports, looksBinary, stripComments } from './imports.ts';

const specs = (refs: { specifier: string }[]) => refs.map((ref) => ref.specifier);

describe('stripComments', () => {
  it('removes C-style comments but keeps strings and line breaks', () => {
    const source = 'a // x\nb /* y\nz */ c\nd = "http://not-a-comment"';
    // Block comments become spaces so columns and line numbers are preserved.
    expect(stripComments(source, 'c')).toBe('a \nb     \n     c\nd = "http://not-a-comment"');
  });

  it('removes hash comments and keeps triple-quoted strings', () => {
    expect(stripComments('x = 1  # note\ns = """# not a comment"""', 'hash')).toBe(
      'x = 1  \ns = """# not a comment"""',
    );
  });
});

describe('extractImports: JavaScript / TypeScript', () => {
  it('finds static, re-export, side-effect, require and dynamic imports', () => {
    const source = `
      import React from 'react';
      import { a, b } from "./utils";
      import * as path from 'node:path';
      import type { Props } from '../types';
      import './styles.css';
      export { x } from './x.js';
      export * from "./all";
      const fs = require('fs');
      const lazy = await import('./lazy');
      import {
        one,
        two,
      } from './multi-line';
    `;
    expect(specs(extractImports(source, 'js'))).toEqual([
      'react',
      './utils',
      'node:path',
      '../types',
      './styles.css',
      './x.js',
      './all',
      './multi-line',
      'fs',
      './lazy',
    ]);
  });

  it('ignores commented-out imports and import-like text in strings', () => {
    const source = `
      // import nope from './commented';
      /* import alsoNope from './block'; */
      const text = "import fake from './in-string'";
      import real from './real';
    `;
    expect(specs(extractImports(source, 'js'))).toEqual(['./real']);
  });

  it('works inside Vue single-file components', () => {
    const source =
      '<template><div/></template>\n<script setup>\nimport Child from "./Child.vue"\n</script>';
    expect(specs(extractImports(source, 'js'))).toEqual(['./Child.vue']);
  });
});

describe('extractImports: Python', () => {
  it('handles plain, aliased and multiple imports', () => {
    const refs = extractImports('import os\nimport numpy as np, pkg.sub\n', 'python');
    expect(refs).toEqual([{ specifier: 'os' }, { specifier: 'numpy' }, { specifier: 'pkg.sub' }]);
  });

  it('handles from-imports, relative levels and parenthesised lists', () => {
    const source = [
      'from flask import Flask, request as req',
      'from . import views',
      'from ..models import (',
      '    User,',
      '    Group,  # trailing comment',
      ')',
      'from __future__ import annotations',
    ].join('\n');
    expect(extractImports(source, 'python')).toEqual([
      { specifier: 'flask', level: 0, names: ['Flask', 'request'] },
      { specifier: '', level: 1, names: ['views'] },
      { specifier: 'models', level: 2, names: ['User', 'Group'] },
    ]);
  });

  it('ignores imports mentioned in comments', () => {
    expect(extractImports('# import secret\nx = 1', 'python')).toEqual([]);
  });
});

describe('extractImports: C / C++', () => {
  it('separates local and system includes', () => {
    const source =
      '#include <stdio.h>\n#  include "core/util.h"\n// #include "gone.h"\n#import "objc.h"';
    expect(extractImports(source, 'c')).toEqual([
      { specifier: 'stdio.h', system: true },
      { specifier: 'core/util.h', system: false },
      { specifier: 'objc.h', system: false },
    ]);
  });
});

describe('extractImports: Go', () => {
  it('handles single imports and grouped imports with aliases', () => {
    const source = `package main

import "fmt"
import str "strings"

import (
\t"net/http"
\tlog "github.com/sirupsen/logrus"
\t_ "embed"
\t. "github.com/acme/app/internal/dsl" // dot import
)
`;
    expect(specs(extractImports(source, 'go'))).toEqual([
      'fmt',
      'strings',
      'net/http',
      'github.com/sirupsen/logrus',
      'embed',
      'github.com/acme/app/internal/dsl',
    ]);
  });
});

describe('helpers', () => {
  it('counts lines like editors do', () => {
    expect(countLines('')).toBe(0);
    expect(countLines('one')).toBe(1);
    expect(countLines('one\n')).toBe(1);
    expect(countLines('one\ntwo')).toBe(2);
    expect(countLines('one\ntwo\n\n')).toBe(3);
  });

  it('spots binary content', () => {
    expect(looksBinary('PNG\u0000\u0001')).toBe(true);
    expect(looksBinary('plain text')).toBe(false);
  });
});
