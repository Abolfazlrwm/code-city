import type { ImportFamily } from '../model/languages.ts';
import type { ImportRef } from './imports.ts';

/** A Go module declared by a go.mod file. */
export interface GoModule {
  /** Folder containing go.mod (`''` for the repository root). */
  readonly dir: string;
  /** Module path, e.g. `github.com/acme/app`. */
  readonly module: string;
}

/** A JavaScript package declared by a package.json file (for monorepos). */
export interface JsPackage {
  readonly dir: string;
  readonly name: string;
  /** Entry file relative to the repository root, when package.json names one. */
  readonly entry: string | null;
}

export interface ResolverContext {
  readonly paths: readonly string[];
  readonly goModules?: readonly GoModule[];
  readonly jsPackages?: readonly JsPackage[];
}

const JS_EXTENSIONS = [
  '.ts',
  '.tsx',
  '.d.ts',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.mts',
  '.cts',
  '.vue',
  '.svelte',
  '.json',
];

export function dirname(path: string): string {
  const slash = path.lastIndexOf('/');
  return slash < 0 ? '' : path.slice(0, slash);
}

/** Join and normalize; returns null when the path climbs above the repository root. */
export function joinPath(dir: string, relative: string): string | null {
  const parts = dir === '' ? [] : dir.split('/');
  for (const segment of relative.split('/')) {
    if (segment === '' || segment === '.') {
      continue;
    }
    if (segment === '..') {
      if (parts.length === 0) {
        return null;
      }
      parts.pop();
    } else {
      parts.push(segment);
    }
  }
  return parts.join('/');
}

/** Length of the shared leading folder path of two files. */
function sharedPrefix(a: string, b: string): number {
  const left = a.split('/');
  const right = b.split('/');
  let count = 0;
  while (count < left.length - 1 && count < right.length - 1 && left[count] === right[count]) {
    count++;
  }
  return count;
}

/** Pick the candidate closest to the importing file (then the shortest path). */
function closest(from: string, candidates: readonly string[]): string | null {
  let best: string | null = null;
  let bestScore = Number.NEGATIVE_INFINITY;
  for (const candidate of candidates) {
    const score = sharedPrefix(from, candidate) * 1000 - candidate.length;
    if (score > bestScore) {
      best = candidate;
      bestScore = score;
    }
  }
  return best;
}

/**
 * Maps import specifiers to repository files using only the file list (plus
 * go.mod / package.json metadata). Imports of third-party code resolve to
 * nothing, which is what we want: roads only connect buildings in this city.
 */
export class ImportResolver {
  private readonly files: ReadonlySet<string>;
  private readonly byBasename = new Map<string, string[]>();
  private readonly pythonModules = new Map<string, string[]>();
  private readonly goPackages = new Map<string, string[]>();
  private readonly goModules: GoModule[];
  private readonly jsPackages: JsPackage[];

  constructor(context: ResolverContext) {
    this.files = new Set(context.paths);
    this.goModules = [...(context.goModules ?? [])].sort(
      (a, b) => b.module.length - a.module.length,
    );
    this.jsPackages = [...(context.jsPackages ?? [])].sort((a, b) => b.name.length - a.name.length);

    for (const path of context.paths) {
      const base = path.slice(path.lastIndexOf('/') + 1);
      this.push(this.byBasename, base, path);

      if (/\.pyi?$/.test(path)) {
        const parts = path.replace(/\.pyi?$/, '').split('/');
        if (parts[parts.length - 1] === '__init__') {
          parts.pop();
        }
        for (let k = 0; k < parts.length; k++) {
          this.push(this.pythonModules, parts.slice(k).join('.'), path);
        }
      } else if (path.endsWith('.go') && !path.endsWith('_test.go')) {
        this.push(this.goPackages, dirname(path), path);
      }
    }
    for (const [dir, files] of this.goPackages) {
      const name = dir.slice(dir.lastIndexOf('/') + 1);
      // Representative file of a package: the one named after it, never doc.go if avoidable.
      files.sort((a, b) => goRank(a, name) - goRank(b, name) || a.localeCompare(b));
    }
  }

  /** Repository files an import refers to (usually zero or one). */
  resolve(from: string, ref: ImportRef, family: ImportFamily): string[] {
    let targets: (string | null)[];
    switch (family) {
      case 'js':
        targets = [this.resolveJs(from, ref.specifier)];
        break;
      case 'python':
        targets = this.resolvePython(from, ref);
        break;
      case 'c':
        targets = [this.resolveC(from, ref)];
        break;
      case 'go':
        targets = [this.resolveGo(ref.specifier)];
        break;
    }
    return [...new Set(targets.filter((t): t is string => t !== null && t !== from))];
  }

  private push(map: Map<string, string[]>, key: string, value: string): void {
    const list = map.get(key);
    if (list) {
      list.push(value);
    } else {
      map.set(key, [value]);
    }
  }

  private firstExisting(candidates: readonly (string | null)[]): string | null {
    for (const candidate of candidates) {
      if (candidate !== null && this.files.has(candidate)) {
        return candidate;
      }
    }
    return null;
  }

  private jsCandidates(base: string): string[] {
    const candidates = [base];
    const stripped = base.replace(/\.(?:js|jsx|mjs|cjs)$/, '');
    if (stripped !== base) {
      // TypeScript ESM style: `import './x.js'` refers to x.ts.
      candidates.push(`${stripped}.ts`, `${stripped}.tsx`, `${stripped}.mts`, `${stripped}.cts`);
    }
    for (const extension of JS_EXTENSIONS) {
      candidates.push(base + extension);
    }
    for (const extension of JS_EXTENSIONS) {
      candidates.push(`${base}/index${extension}`);
    }
    return candidates;
  }

  private resolveJs(from: string, rawSpecifier: string): string | null {
    const specifier = rawSpecifier.split(/[?#]/)[0] ?? '';
    if (specifier.startsWith('./') || specifier.startsWith('../') || specifier === '.') {
      const base = joinPath(dirname(from), specifier);
      return base === null ? null : this.firstExisting(this.jsCandidates(base));
    }
    if (specifier.startsWith('/')) {
      return this.firstExisting(this.jsCandidates(specifier.slice(1)));
    }
    if (specifier.startsWith('@/') || specifier.startsWith('~/')) {
      const rest = specifier.slice(2);
      return this.firstExisting([...this.jsCandidates(`src/${rest}`), ...this.jsCandidates(rest)]);
    }
    for (const pkg of this.jsPackages) {
      if (specifier === pkg.name) {
        return this.firstExisting([
          pkg.entry,
          ...this.jsCandidates(joinPath(pkg.dir, 'src/index') ?? ''),
          ...this.jsCandidates(joinPath(pkg.dir, 'index') ?? ''),
        ]);
      }
      if (specifier.startsWith(`${pkg.name}/`)) {
        const sub = specifier.slice(pkg.name.length + 1);
        return this.firstExisting([
          ...this.jsCandidates(joinPath(pkg.dir, sub) ?? ''),
          ...this.jsCandidates(joinPath(pkg.dir, `src/${sub}`) ?? ''),
        ]);
      }
    }
    return null;
  }

  private pythonModule(from: string, dotted: string): string | null {
    const candidates = this.pythonModules.get(dotted);
    return candidates ? closest(from, candidates) : null;
  }

  private resolvePython(from: string, ref: ImportRef): (string | null)[] {
    const level = ref.level ?? 0;
    const names = ref.names ?? [];
    if (level > 0) {
      let base: string | null = dirname(from);
      for (let up = 1; up < level && base !== null; up++) {
        base = base === '' ? null : dirname(base);
      }
      if (base === null) {
        return [];
      }
      const moduleDir =
        ref.specifier === '' ? base : joinPath(base, ref.specifier.replace(/\./g, '/'));
      if (moduleDir === null) {
        return [];
      }
      const targets = names.map((name) =>
        this.firstExisting([`${moduleDir}/${name}.py`, `${moduleDir}/${name}/__init__.py`]),
      );
      if (targets.some((target) => target !== null)) {
        return targets;
      }
      return [this.firstExisting([`${moduleDir}.py`, `${moduleDir}/__init__.py`])];
    }

    if (names.length > 0) {
      const submodules = names.map((name) => this.pythonModule(from, `${ref.specifier}.${name}`));
      if (submodules.some((target) => target !== null)) {
        return submodules;
      }
    }
    // `import a.b.c` binds the most specific module that exists.
    const parts = ref.specifier.split('.');
    for (let length = parts.length; length > 0; length--) {
      const target = this.pythonModule(from, parts.slice(0, length).join('.'));
      if (target !== null) {
        return [target];
      }
    }
    return [];
  }

  private resolveC(from: string, ref: ImportRef): string | null {
    const specifier = ref.specifier;
    if (!ref.system) {
      const local = joinPath(dirname(from), specifier);
      if (local !== null && this.files.has(local)) {
        return local;
      }
    }
    const base = specifier.slice(specifier.lastIndexOf('/') + 1);
    const matches = (this.byBasename.get(base) ?? []).filter(
      (path) => path === specifier || path.endsWith(`/${specifier}`),
    );
    if (matches.length === 0) {
      return null;
    }
    // A bare <name.h> only counts when the repository has exactly one such header.
    if (ref.system === true && !specifier.includes('/') && matches.length > 1) {
      return null;
    }
    return closest(from, matches);
  }

  private resolveGo(specifier: string): string | null {
    let dir: string | null = null;
    for (const module of this.goModules) {
      if (module.module === 'std' && !specifier.split('/')[0]?.includes('.')) {
        // golang/go: the standard library module has no module-path prefix.
        const candidate = joinPath(module.dir, specifier);
        if (candidate !== null && this.goPackages.has(candidate)) {
          dir = candidate;
          break;
        }
        continue;
      }
      if (specifier === module.module) {
        dir = module.dir;
        break;
      }
      if (specifier.startsWith(`${module.module}/`)) {
        dir = joinPath(module.dir, specifier.slice(module.module.length + 1));
        break;
      }
    }
    if (dir === null && this.goModules.length === 0) {
      // GOPATH-era repositories: match the longest folder that ends the import path.
      let bestLength = -1;
      for (const packageDir of this.goPackages.keys()) {
        if (
          packageDir !== '' &&
          (specifier === packageDir || specifier.endsWith(`/${packageDir}`)) &&
          packageDir.length > bestLength
        ) {
          dir = packageDir;
          bestLength = packageDir.length;
        }
      }
    }
    return dir === null ? null : (this.goPackages.get(dir)?.[0] ?? null);
  }
}

function goRank(path: string, packageName: string): number {
  const file = path.slice(path.lastIndexOf('/') + 1);
  if (file === `${packageName}.go`) {
    return 0;
  }
  return file === 'doc.go' ? 2 : 1;
}

/** Parse the `module` line of a go.mod file. */
export function parseGoModule(goMod: string): string | null {
  const match = /^\s*module\s+("?)([^\s"]+)\1\s*$/m.exec(goMod);
  return match?.[2] ?? null;
}

/** Name and entry file of a package.json (entry relative to the repository root). */
export function parsePackageJson(dir: string, text: string): JsPackage | null {
  try {
    const json = JSON.parse(text) as {
      name?: unknown;
      main?: unknown;
      module?: unknown;
      source?: unknown;
      types?: unknown;
    };
    if (typeof json.name !== 'string' || json.name === '') {
      return null;
    }
    const entryField = [json.source, json.module, json.main, json.types].find(
      (value): value is string => typeof value === 'string',
    );
    return {
      dir,
      name: json.name,
      entry: entryField === undefined ? null : joinPath(dir, entryField),
    };
  } catch {
    return null;
  }
}
