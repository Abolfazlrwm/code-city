/** A folder in the repository hierarchy (a neighborhood in the city). */
export interface DirNode {
  readonly kind: 'dir';
  /** Display name; collapsed chains read like `src/main/java`. */
  name: string;
  /** Full folder path without trailing slash; `''` for the repository root. */
  path: string;
  readonly children: TreeNode[];
}

/** A file (a building in the city). */
export interface FileNode {
  readonly kind: 'file';
  readonly name: string;
  readonly path: string;
  /** Index into the caller's file array. */
  readonly index: number;
}

export type TreeNode = DirNode | FileNode;

/**
 * Build a folder hierarchy from flat file paths. Children are kept in input
 * order; `index` refers back to the position in `paths`.
 */
export function buildFileTree(paths: readonly string[]): DirNode {
  const root: DirNode = { kind: 'dir', name: '', path: '', children: [] };
  const dirs = new Map<string, DirNode>([['', root]]);

  const ensureDir = (path: string): DirNode => {
    const existing = dirs.get(path);
    if (existing) {
      return existing;
    }
    const slash = path.lastIndexOf('/');
    const parent = ensureDir(slash < 0 ? '' : path.slice(0, slash));
    const dir: DirNode = { kind: 'dir', name: path.slice(slash + 1), path, children: [] };
    parent.children.push(dir);
    dirs.set(path, dir);
    return dir;
  };

  paths.forEach((path, index) => {
    const slash = path.lastIndexOf('/');
    const parent = ensureDir(slash < 0 ? '' : path.slice(0, slash));
    parent.children.push({ kind: 'file', name: path.slice(slash + 1), path, index });
  });
  return root;
}

/**
 * Merge chains of folders that contain exactly one sub-folder and nothing
 * else (`src` → `main` → `java`) into a single district named `src/main/java`.
 * The root itself is never merged away.
 */
export function collapseSingleChildChains(root: DirNode): DirNode {
  const visit = (dir: DirNode): void => {
    for (let i = 0; i < dir.children.length; i++) {
      const child = dir.children[i];
      if (child?.kind !== 'dir') {
        continue;
      }
      let merged = child;
      while (merged.children.length === 1 && merged.children[0]?.kind === 'dir') {
        const only = merged.children[0];
        merged = { ...only, name: `${merged.name}/${only.name}` };
      }
      dir.children[i] = merged;
      visit(merged);
    }
  };
  visit(root);
  return root;
}

/** Depth-first iteration over every folder, parents before children. */
export function* walkDirs(root: DirNode): Generator<DirNode> {
  const stack: DirNode[] = [root];
  while (stack.length > 0) {
    const dir = stack.pop();
    if (!dir) {
      break;
    }
    yield dir;
    for (let i = dir.children.length - 1; i >= 0; i--) {
      const child = dir.children[i];
      if (child?.kind === 'dir') {
        stack.push(child);
      }
    }
  }
}

/** Number of files below `dir` (recursively). */
export function countFiles(dir: DirNode): number {
  let count = 0;
  for (const child of dir.children) {
    count += child.kind === 'file' ? 1 : countFiles(child);
  }
  return count;
}
