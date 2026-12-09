import { describe, expect, it } from 'vitest';
import { countBranches } from './branches.ts';

describe('countBranches', () => {
  it('counts decision points in TypeScript, ignoring comments and strings', () => {
    const source = [
      '// if (commented) { for (;;) {} }',
      "const label = 'if while for';",
      'const note = "case catch && ||";',
      'const t = `if ${"x"}`;',
      'export function f(a?: number, b = a ?? 1): number {',
      '  if (a && b > 1) return 1;', // if, &&
      '  for (const x of [1]) {}', // for
      '  while (false) {}', // while
      '  switch (b) { case 1: break; case 2: break; }', // case ×2
      '  try { g?.(); } catch { return 0; }', // catch (not ?.)
      '  const c = a',
      '    ? 1', // multi-line ternary
      '    : 2;',
      '  return a || c ? 3 : 4;', // ||, ternary
      '}',
    ].join('\n');
    // if, &&, ??, for, while, case, case, catch, ?, ||, ?
    expect(countBranches('src/f.ts', source)).toBe(11);
  });

  it('understands Python keywords and docstrings', () => {
    const source = [
      'def f(xs):',
      '    """if this were code it would count: for while"""',
      '    # if commented',
      '    if xs and len(xs) > 1:',
      '        return [x for x in xs if x]',
      '    elif not xs or xs is None:',
      '        pass',
      '    try:',
      '        pass',
      '    except ValueError:',
      '        pass',
      "    return 'if' if xs else 'or'",
    ].join('\n');
    // if, and, for, if, elif, or, except, if
    expect(countBranches('pkg/f.py', source)).toBe(8);
  });

  it('handles Go, C and Rust syntax', () => {
    const go =
      'func f(x int) int {\n\tif x > 0 && x < 9 {\n\t\treturn 1\n\t}\n\tswitch x {\n\tcase 1:\n\t}\n\treturn 0\n}\n';
    expect(countBranches('x/f.go', go)).toBe(3);
    const c = "int f(int x) { char q = '\\''; return x > 0 ? (x == 1 || x == 2) : 0; }\n";
    expect(countBranches('src/f.c', c)).toBe(2);
    const rust = 'fn f<\'a>(x: &\'a str) -> u8 {\n    match x { "a" => 1, _ => 2 }\n}\n';
    expect(countBranches('src/f.rs', rust)).toBe(2);
  });

  it('returns null for languages without rules', () => {
    expect(countBranches('README.md', '# if')).toBeNull();
    expect(countBranches('run.sh', 'if true; then echo; fi')).toBeNull();
  });
});
