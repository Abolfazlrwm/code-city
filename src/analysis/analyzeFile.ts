import { detectLanguage } from '../model/languages.ts';
import type { FileAnalysis } from './dependencyGraph.ts';
import { countLines, extractImports, looksBinary } from './imports.ts';

/** Exact line count and imports of a downloaded file; null for binary content. */
export function analyzeFile(path: string, text: string): FileAnalysis | null {
  if (looksBinary(text)) {
    return null;
  }
  const family = detectLanguage(path).importFamily;
  return { lines: countLines(text), imports: family === null ? [] : extractImports(text, family) };
}
