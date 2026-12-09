import { detectLanguage } from '../model/languages.ts';
import { countBranches } from './branches.ts';
import type { FileAnalysis } from './dependencyGraph.ts';
import { countLines, extractImports, looksBinary } from './imports.ts';

/** Exact line count, imports and approximate branches of a downloaded file; null for binary content. */
export function analyzeFile(path: string, text: string): FileAnalysis | null {
  if (looksBinary(text)) {
    return null;
  }
  const family = detectLanguage(path).importFamily;
  const branches = countBranches(path, text);
  return {
    lines: countLines(text),
    imports: family === null ? [] : extractImports(text, family),
    ...(branches === null ? {} : { branches }),
  };
}
