/**
 * Modules: the folders a repository is divided into for architecture
 * analysis. Top-level folders to start with, then three refinements:
 *
 * - a module that holds more than half of the code is split into its sub-folders;
 * - a "container" (several sub-folders, hardly any files of its own, e.g.
 *   `packages/` or `src/`) holding at least a tenth of the code is split too;
 * - a folder whose only content is one sub-folder gives way to it (`src` → `src/flask`).
 *
 * Folders of tests, examples or tooling are never split: they stay one module.
 */
export const MODULE_RULES = {
  /** A module holding more than this share of the code files is split into its sub-folders. */
  splitShare: 0.5,
  /** Containers are split from this share of the code files. */
  containerShare: 0.1,
  /** A container's own files are at most this share of its files (or `containerOwnFiles`). */
  containerOwnShare: 0.2,
  containerOwnFiles: 2,
  /** A module of mostly support files (tests, examples…) is never split. */
  supportShare: 0.8,
  maxSplits: 48,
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

interface Census {
  files: number;
  own: number;
  support: number;
  children: Set<string>;
}

/**
 * Choose modules for a set of (code) file paths. Returns folder paths,
 * sorted, each holding at least one of the files; `''` stands for files at
 * the root of the repository.
 */
export function chooseModules(
  paths: readonly string[],
  isSupport: (path: string) => boolean = () => false,
): string[] {
  if (paths.length === 0) return [];
  const rules = MODULE_RULES;
  const total = paths.length;
  const modules = new Set<string>(['']);
  const split = new Set<string>();
  let lookup = moduleLookup(modules);
  for (let round = 0; round < rules.maxSplits; round++) {
    const census = new Map<string, Census>();
    for (const path of paths) {
      const module = lookup(path);
      let entry = census.get(module);
      if (!entry) {
        entry = { files: 0, own: 0, support: 0, children: new Set() };
        census.set(module, entry);
      }
      entry.files++;
      if (isSupport(path)) entry.support++;
      const child = childFolder(module, path);
      if (child === null) entry.own++;
      else entry.children.add(child);
    }
    let target: string | null = split.has('') ? null : '';
    let best = -1;
    for (const [module, entry] of census) {
      if (target === '' || split.has(module) || entry.children.size === 0) continue;
      if (entry.support >= rules.supportShare * entry.files) continue;
      const dominant = entry.files > rules.splitShare * total;
      const container =
        entry.children.size >= 2 &&
        entry.own <= Math.max(rules.containerOwnFiles, rules.containerOwnShare * entry.files) &&
        entry.files >= rules.containerShare * total;
      const chain = entry.children.size === 1 && entry.own === 0;
      if ((dominant || container || chain) && entry.files > best) {
        best = entry.files;
        target = module;
      }
    }
    if (target === null) break;
    split.add(target);
    for (const child of census.get(target)?.children ?? []) modules.add(child);
    if (target !== '' && (census.get(target)?.own ?? 0) === 0) modules.delete(target);
    lookup = moduleLookup(modules);
  }
  const used = new Set(paths.map(lookup));
  return [...modules].filter((module) => used.has(module)).sort();
}
