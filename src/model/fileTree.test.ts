import { describe, expect, it } from 'vitest';
import type { DirNode, TreeNode } from './fileTree.ts';
import { buildFileTree, collapseSingleChildChains, countFiles, walkDirs } from './fileTree.ts';

function shape(node: TreeNode): unknown {
  return node.kind === 'file' ? node.name : { [node.name]: node.children.map(shape) };
}

describe('buildFileTree', () => {
  it('nests files under their folders and keeps indices', () => {
    const tree = buildFileTree(['README.md', 'src/index.ts', 'src/ui/button.ts', 'src/ui/x.css']);
    expect(shape(tree)).toEqual({
      '': ['README.md', { src: ['index.ts', { ui: ['button.ts', 'x.css'] }] }],
    });
    const ui = [...walkDirs(tree)].find((dir) => dir.path === 'src/ui');
    expect(ui?.children.map((child) => (child.kind === 'file' ? child.index : -1))).toEqual([2, 3]);
  });

  it('handles an empty list', () => {
    expect(buildFileTree([]).children).toEqual([]);
  });

  it('creates intermediate folders that only contain folders', () => {
    const tree = buildFileTree(['a/b/c/d.txt']);
    expect([...walkDirs(tree)].map((dir) => dir.path)).toEqual(['', 'a', 'a/b', 'a/b/c']);
  });
});

describe('collapseSingleChildChains', () => {
  it('merges folder chains into one district', () => {
    const tree = collapseSingleChildChains(
      buildFileTree([
        'src/main/java/com/acme/App.java',
        'src/main/java/com/acme/util/Strings.java',
        'pom.xml',
      ]),
    );
    expect(shape(tree)).toEqual({
      '': [{ 'src/main/java/com/acme': ['App.java', { util: ['Strings.java'] }] }, 'pom.xml'],
    });
    const merged = tree.children[0] as DirNode;
    expect(merged.path).toBe('src/main/java/com/acme');
  });

  it('keeps folders that contain files or several sub-folders', () => {
    const tree = collapseSingleChildChains(buildFileTree(['a/x.ts', 'a/b/y.ts', 'a/c/z.ts']));
    expect(shape(tree)).toEqual({ '': [{ a: ['x.ts', { b: ['y.ts'] }, { c: ['z.ts'] }] }] });
  });

  it('never collapses the root', () => {
    const tree = collapseSingleChildChains(buildFileTree(['only/dir/file.ts']));
    expect(tree.path).toBe('');
    expect(tree.children).toHaveLength(1);
    expect((tree.children[0] as DirNode).name).toBe('only/dir');
  });
});

describe('countFiles', () => {
  it('counts recursively', () => {
    expect(countFiles(buildFileTree(['a', 'b/c', 'b/d/e', 'b/d/f']))).toBe(4);
  });
});
