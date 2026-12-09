/**
 * Modules: the folders a repository is divided into for architecture
 * analysis. Top-level folders to start with; any module that still holds
 * more than half of the code is split into its sub-folders, so `src/` or
 * `packages/` give way to what is inside them.
 */

export const MODULE_RULES = {
  /** A module holding more than this share of the code files is split into its sub-folders. */
  splitShare: 0.5,
  /** Upper bound on splits (single-child chains like `src/main/java` take one each). */
  maxSplits: 16,
} as const;

function parentDir(path: string): string {
  const slash = path.lastIndexOf('/');
  return slash < 0 ? '' : path.slice(0, slash);
}

/** The deepest module containing `path` (the root module `''` contains everything). */
export function moduleLookup(modules: Iterable<string>): (path: string) => string {
  const known = new Set(modules);
  return (path) => {
    let dir = parentDir(path);
    while (dir !== '') {
      if (known.has(dir)) return dir;
      dir = parentDir(dir);
    }
    return '';
  };
}

/** The sub-folder of `module` that holds `path`, or null when the file sits in `module` itself. */
function childFolder(module: string, path: string): string | null {
  const rest = module === '' ? path : path.slice(module.length + 1);
  const slash = rest.indexOf('/');
  if (slash < 0) return null;
  return module === '' ? rest.slice(0, slash) : `${module}/${rest.slice(0, slash)}`;
}

/**
 * Choose modules for a set of (code) file paths. Returns folder paths,
 * sorted, each holding at least one of the files; `''` stands for files at
 * the root of the repository (or directly inside no other module).
 */
export function chooseModules(paths: readonly string[]): string[] {
  if (paths.length === 0) return [];
  const modules = new Set<string>(['']);
  const split = new Set<string>();
  let lookup = moduleLookup(modules);
  for (let round = 0; round < MODULE_RULES.maxSplits; round++) {
    const counts = new Map<string, number>();
    for (const path of paths) {
      const module = lookup(path);
      counts.set(module, (counts.get(module) ?? 0) + 1);
    }
    let target: string | null = null;
    if (!split.has('')) {
      target = '';
    } else {
      let best = 0;
      for (const [module, count] of counts) {
        if (!split.has(module) && count > best) {
          best = count;
          target = module;
        }
      }
      if (best <= MODULE_RULES.splitShare * paths.length) target = null;
    }
    if (target === null) break;
    split.add(target);
    for (const path of paths) {
      if (lookup(path) !== target) continue;
      const child = childFolder(target, path);
      if (child !== null) modules.add(child);
    }
    lookup = moduleLookup(modules);
  }
  const used = new Set(paths.map(lookup));
  return [...modules].filter((module) => used.has(module)).sort();
}
