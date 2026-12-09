import type { ImportFamily } from '../model/languages.ts';

/** An import as written in the source, before resolution to a repository file. */
export interface ImportRef {
  readonly specifier: string;
  /** Python: number of leading dots in a relative import (`from ..x import y` → 2). */
  readonly level?: number;
  /** Python `from X import a, b`: the imported names (may be sub-modules). */
  readonly names?: readonly string[];
  /** C/C++: `#include <…>` rather than `#include "…"`. */
  readonly system?: boolean;
}

/**
 * Remove comments while keeping string literals (and line breaks) intact, so
 * commented-out imports are ignored but `"http://…"` strings survive.
 * Handles C-style comments, or `#` comments for Python.
 */
export function stripComments(source: string, style: 'c' | 'hash'): string {
  let out = '';
  let i = 0;
  const n = source.length;
  while (i < n) {
    const ch = source[i] ?? '';
    const next = source[i + 1] ?? '';
    if (ch === '"' || ch === "'" || ch === '`') {
      // Copy a string literal verbatim (handles escapes; Python triple quotes too).
      const triple = style === 'hash' && source.startsWith(ch.repeat(3), i);
      const quote = triple ? ch.repeat(3) : ch;
      let j = i + quote.length;
      while (j < n && !source.startsWith(quote, j)) {
        if (source[j] === '\\') {
          j++;
        } else if (!triple && ch !== '`' && source[j] === '\n') {
          break; // unterminated single-line string
        }
        j++;
      }
      j = Math.min(n, j + quote.length);
      out += source.slice(i, j);
      i = j;
    } else if (style === 'c' && ch === '/' && next === '/') {
      while (i < n && source[i] !== '\n') {
        i++;
      }
    } else if (style === 'c' && ch === '/' && next === '*') {
      const end = source.indexOf('*/', i + 2);
      const stop = end < 0 ? n : end + 2;
      // Keep line breaks so line-anchored patterns still work.
      out += source.slice(i, stop).replace(/[^\n]/g, ' ');
      i = stop;
    } else if (style === 'hash' && ch === '#') {
      while (i < n && source[i] !== '\n') {
        i++;
      }
    } else {
      out += ch;
      i++;
    }
  }
  return out;
}

const JS_STATIC =
  /(?:^|[;\n}])\s*(?:import|export)\s+(?:type\s+)?(?:[\w*${}\s,]+?\s+from\s*)?["']([^"'\n]+)["']/g;
const JS_CALL = /\b(?:require|import)\s*\(\s*["']([^"'\n]+)["']\s*\)/g;

function extractJs(source: string): ImportRef[] {
  const code = stripComments(source, 'c');
  const found: string[] = [];
  for (const match of code.matchAll(JS_STATIC)) {
    found.push(match[1] ?? '');
  }
  for (const match of code.matchAll(JS_CALL)) {
    found.push(match[1] ?? '');
  }
  return found.filter((spec) => spec !== '').map((specifier) => ({ specifier }));
}

const PY_IMPORT = /^[ \t]*import[ \t]+([\w. \t,]+)/gm;
const PY_FROM = /^[ \t]*from[ \t]+(\.*)([\w.]*)[ \t]+import[ \t]+(\([^)]*\)|[^\n]+)/gm;

function extractPython(source: string): ImportRef[] {
  const code = stripComments(source, 'hash');
  const refs: ImportRef[] = [];
  for (const match of code.matchAll(PY_IMPORT)) {
    for (const part of (match[1] ?? '').split(',')) {
      const module =
        part
          .trim()
          .split(/\s+as\s+/)[0]
          ?.trim() ?? '';
      if (/^[\w.]+$/.test(module)) {
        refs.push({ specifier: module });
      }
    }
  }
  for (const match of code.matchAll(PY_FROM)) {
    const level = (match[1] ?? '').length;
    const module = match[2] ?? '';
    if (module === '__future__') {
      continue;
    }
    const names = (match[3] ?? '')
      .replace(/[()\\]/g, ' ')
      .split(',')
      .map(
        (part) =>
          part
            .trim()
            .split(/\s+as\s+/)[0]
            ?.trim() ?? '',
      )
      .filter((name) => /^\w+$/.test(name));
    refs.push({ specifier: module, level, names });
  }
  return refs;
}

const C_INCLUDE = /^[ \t]*#[ \t]*(?:include|import)[ \t]*(?:"([^"\n]+)"|<([^>\n]+)>)/gm;

function extractC(source: string): ImportRef[] {
  const code = stripComments(source, 'c');
  const refs: ImportRef[] = [];
  for (const match of code.matchAll(C_INCLUDE)) {
    if (match[1] !== undefined) {
      refs.push({ specifier: match[1], system: false });
    } else if (match[2] !== undefined) {
      refs.push({ specifier: match[2], system: true });
    }
  }
  return refs;
}

const GO_SINGLE = /^[ \t]*import[ \t]+(?:[\w.]+[ \t]+)?"([^"\n]+)"/gm;
const GO_BLOCK = /^[ \t]*import[ \t]*\(([^)]*)\)/gm;
const GO_BLOCK_LINE = /^[ \t]*(?:[\w.]+[ \t]+)?"([^"\n]+)"/gm;

function extractGo(source: string): ImportRef[] {
  const code = stripComments(source, 'c');
  const found: string[] = [];
  for (const match of code.matchAll(GO_SINGLE)) {
    found.push(match[1] ?? '');
  }
  for (const block of code.matchAll(GO_BLOCK)) {
    for (const line of (block[1] ?? '').matchAll(GO_BLOCK_LINE)) {
      found.push(line[1] ?? '');
    }
  }
  return found.filter((spec) => spec !== '').map((specifier) => ({ specifier }));
}

/** Extract import statements with lightweight regexes (no parser). */
export function extractImports(source: string, family: ImportFamily): ImportRef[] {
  switch (family) {
    case 'js':
      return dedupe(extractJs(source));
    case 'python':
      return dedupe(extractPython(source));
    case 'c':
      return dedupe(extractC(source));
    case 'go':
      return dedupe(extractGo(source));
  }
}

function dedupe(refs: ImportRef[]): ImportRef[] {
  const seen = new Set<string>();
  return refs.filter((ref) => {
    const key = JSON.stringify(ref);
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
}

/** Number of lines in a text file (a trailing newline does not start a new line). */
export function countLines(text: string): number {
  if (text.length === 0) {
    return 0;
  }
  let lines = 1;
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) === 10) {
      lines++;
    }
  }
  return text.endsWith('\n') ? lines - 1 : lines;
}

/** Heuristic: NUL bytes near the start mean the file is binary. */
export function looksBinary(text: string): boolean {
  return text.slice(0, 8000).includes('\u0000');
}
