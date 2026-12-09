import { detectLanguage } from '../model/languages.ts';
import { stripComments } from './imports.ts';

/**
 * Approximate decision points of a source file: the branches a reader has to
 * follow (if, loops, case labels, catch, && and ||…), counted with keyword
 * patterns after comments and string literals are removed. It approximates
 * cyclomatic complexity summed over a file; it is not a parser, so macros,
 * regular-expression literals and unusual syntax can skew it a little.
 */
interface BranchRules {
  readonly comments: 'c' | 'hash';
  readonly keywords: readonly string[];
  /** Operators that branch (`&&`, `||`, `??`, Rust's match arms `=>`…). */
  readonly operators: readonly string[];
  /** Count `cond ? a : b` (a `?` followed by whitespace, not `?.` or `??`). */
  readonly ternary: boolean;
  /** `'…'` is a string (not a one-character literal or a Rust lifetime). */
  readonly singleQuoteStrings: boolean;
}

const C_LIKE: BranchRules = {
  comments: 'c',
  keywords: ['if', 'for', 'while', 'case', 'catch'],
  operators: ['&&', '||'],
  ternary: true,
  singleQuoteStrings: false,
};

const RULES: Readonly<Record<string, BranchRules>> = {
  JavaScript: { ...C_LIKE, operators: ['&&', '||', '??'], singleQuoteStrings: true },
  TypeScript: { ...C_LIKE, operators: ['&&', '||', '??'], singleQuoteStrings: true },
  Vue: { ...C_LIKE, operators: ['&&', '||', '??'], singleQuoteStrings: true },
  Svelte: { ...C_LIKE, operators: ['&&', '||', '??'], singleQuoteStrings: true },
  C: C_LIKE,
  'C++': C_LIKE,
  'Objective-C': C_LIKE,
  'Objective-C++': C_LIKE,
  CUDA: C_LIKE,
  'C#': { ...C_LIKE, keywords: [...C_LIKE.keywords, 'foreach'], operators: ['&&', '||', '??'] },
  Java: C_LIKE,
  Kotlin: { ...C_LIKE, ternary: false },
  Scala: { ...C_LIKE, ternary: false },
  Groovy: { ...C_LIKE, singleQuoteStrings: true },
  Dart: { ...C_LIKE, operators: ['&&', '||', '??'], singleQuoteStrings: true },
  Swift: { ...C_LIKE, keywords: [...C_LIKE.keywords, 'guard'], operators: ['&&', '||', '??'] },
  PHP: {
    ...C_LIKE,
    keywords: [...C_LIKE.keywords, 'foreach', 'elseif'],
    operators: ['&&', '||', '??'],
    singleQuoteStrings: true,
  },
  Go: { ...C_LIKE, keywords: ['if', 'for', 'case'], ternary: false },
  Rust: {
    ...C_LIKE,
    keywords: ['if', 'for', 'while'],
    operators: ['&&', '||', '=>'],
    ternary: false,
  },
  Python: {
    comments: 'hash',
    keywords: ['if', 'elif', 'for', 'while', 'except', 'and', 'or'],
    operators: [],
    ternary: false,
    singleQuoteStrings: true,
  },
  Ruby: {
    comments: 'hash',
    keywords: ['if', 'elsif', 'unless', 'while', 'until', 'for', 'when', 'rescue', 'and', 'or'],
    operators: ['&&', '||'],
    ternary: true,
    singleQuoteStrings: true,
  },
};

const TRIPLE_QUOTED = /"""[\s\S]*?"""|'''[\s\S]*?'''/g;
const DOUBLE_QUOTED = /"(?:[^"\\\n]|\\.)*"/g;
const SINGLE_QUOTED = /'(?:[^'\\\n]|\\.)*'/g;
const CHAR_LITERAL = /'(?:[^'\\\n]|\\.[^'\n]{0,5})'/g;
const TEMPLATE = /`(?:[^`\\]|\\[\s\S])*`/g;

const patterns = new Map<BranchRules, RegExp>();

function patternFor(rules: BranchRules): RegExp {
  let pattern = patterns.get(rules);
  if (!pattern) {
    const parts = rules.keywords.map((word) => `\\b${word}\\b`);
    for (const operator of rules.operators) {
      parts.push(operator.replace(/[|?&=>]/g, (ch) => `\\${ch}`));
    }
    if (rules.ternary) parts.push('(?<=\\s)\\?(?=\\s)');
    pattern = new RegExp(parts.join('|'), 'g');
    patterns.set(rules, pattern);
  }
  return pattern;
}

/** Approximate decision points in a file, or null for languages without rules. */
export function countBranches(path: string, text: string): number | null {
  const rules = RULES[detectLanguage(path).name];
  if (!rules) return null;
  let code = stripComments(text, rules.comments);
  if (rules.comments === 'hash') code = code.replace(TRIPLE_QUOTED, '""');
  code = code.replace(TEMPLATE, '``').replace(DOUBLE_QUOTED, '""');
  code = code.replace(rules.singleQuoteStrings ? SINGLE_QUOTED : CHAR_LITERAL, "''");
  let count = 0;
  for (const _match of code.matchAll(patternFor(rules))) count++;
  return count;
}
