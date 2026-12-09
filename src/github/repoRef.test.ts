import { describe, expect, it } from 'vitest';
import { formatRepo, parseRepoInput, repoKey, sameRepo } from './repoRef.ts';

describe('parseRepoInput', () => {
  it.each([
    ['vitejs/vite', 'vitejs', 'vite'],
    ['  vitejs/vite  ', 'vitejs', 'vite'],
    ['https://github.com/vitejs/vite', 'vitejs', 'vite'],
    ['http://www.github.com/vitejs/vite/', 'vitejs', 'vite'],
    ['github.com/vitejs/vite', 'vitejs', 'vite'],
    ['https://github.com/vitejs/vite.git', 'vitejs', 'vite'],
    ['https://github.com/vitejs/vite/tree/main/packages/vite', 'vitejs', 'vite'],
    ['https://github.com/vitejs/vite/blob/main/README.md#usage', 'vitejs', 'vite'],
    ['https://github.com/vitejs/vite?tab=readme-ov-file', 'vitejs', 'vite'],
    ['git@github.com:mrdoob/three.js.git', 'mrdoob', 'three.js'],
    ['ssh://git@github.com/mrdoob/three.js', 'mrdoob', 'three.js'],
    ['Some-User/repo_name.v2', 'Some-User', 'repo_name.v2'],
  ])('parses %s', (input, owner, name) => {
    expect(parseRepoInput(input)).toEqual({ owner, name });
  });

  it.each([
    '',
    '   ',
    'vitejs',
    'https://github.com/vitejs',
    'https://gitlab.com/group/project',
    'gitlab.com/group/project',
    '-bad/owner',
    'bad-/owner',
    'double--hyphen/repo',
    'owner/..',
    'owner/has space',
    `${'a'.repeat(40)}/repo`,
  ])('rejects %j', (input) => {
    expect(parseRepoInput(input)).toBeNull();
  });
});

describe('repo helpers', () => {
  it('formats and compares case-insensitively', () => {
    const a = { owner: 'Vitejs', name: 'Vite' };
    const b = { owner: 'vitejs', name: 'vite' };
    expect(formatRepo(a)).toBe('Vitejs/Vite');
    expect(repoKey(a)).toBe('vitejs/vite');
    expect(sameRepo(a, b)).toBe(true);
    expect(sameRepo(a, { owner: 'vitejs', name: 'vitest' })).toBe(false);
  });
});
