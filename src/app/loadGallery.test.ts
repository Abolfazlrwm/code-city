import { describe, expect, it, vi } from 'vitest';
import { createSnapshot } from '../snapshot/snapshot.ts';
import { GalleryLoader, GalleryUnavailableError, NotInGalleryError } from './loadGallery.ts';

const head = { sha: 'h', treeSha: 't', message: 'init', date: '2026-01-01T00:00:00Z', author: 'a' };
const snapshot = createSnapshot({
  data: {
    ref: { owner: 'octo', name: 'city' },
    info: {
      owner: 'octo',
      name: 'city',
      fullName: 'octo/city',
      description: null,
      defaultBranch: 'main',
      stars: 1,
      forks: 0,
      openIssues: 0,
      htmlUrl: 'https://github.com/octo/city',
      createdAt: '2020-01-01T00:00:00Z',
      pushedAt: '2026-01-01T00:00:00Z',
      sizeKb: 1,
      isPrivate: false,
      isFork: false,
      isArchived: false,
      primaryLanguage: null,
    },
    head,
    recentCommits: [head],
    commitPages: 1,
    tree: { sha: 't', truncated: false, files: [{ path: 'a.ts', size: 10, sha: 'x' }] },
    languages: {},
    probe: null,
    apiRequests: 3,
  },
  ghosts: [],
  analysis: null,
  activity: null,
  age: { abandoned: new Set(), deleted: new Set(), probeDate: null },
  ci: null,
  history: null,
  createdAt: new Date(0),
});

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('GalleryLoader', () => {
  it('loads a city snapshot from the gallery folder under the base URL', async () => {
    const fetch = vi.fn(() => Promise.resolve(json(snapshot)));
    const loader = new GalleryLoader('/code-city/', fetch);
    const city = await loader.loadCity({ owner: 'Octo', name: 'City' });
    expect(fetch).toHaveBeenCalledWith('/code-city/gallery/octo__city.json', { signal: null });
    expect(city.data.info.fullName).toBe('octo/city');
    expect(city.data.apiRequests).toBe(0);
  });

  it('reports repositories without a snapshot', async () => {
    const missing = new GalleryLoader('/', () =>
      Promise.resolve(new Response('', { status: 404 })),
    );
    await expect(missing.loadCity({ owner: 'a', name: 'b' })).rejects.toBeInstanceOf(
      NotInGalleryError,
    );
    // The dev server answers unknown files with the app's HTML page.
    const html = new GalleryLoader('/', () =>
      Promise.resolve(
        new Response('<!doctype html>', { headers: { 'content-type': 'text/html' } }),
      ),
    );
    await expect(html.loadCity({ owner: 'a', name: 'b' })).rejects.toBeInstanceOf(
      NotInGalleryError,
    );
  });

  it('turns network and server failures into GalleryUnavailableError', async () => {
    const offline = new GalleryLoader('/', () => Promise.reject(new TypeError('Failed to fetch')));
    await expect(offline.loadCity({ owner: 'a', name: 'b' })).rejects.toBeInstanceOf(
      GalleryUnavailableError,
    );
    const broken = new GalleryLoader('/', () => Promise.resolve(json({}, 500)));
    await expect(broken.loadIndex()).rejects.toBeInstanceOf(GalleryUnavailableError);
  });

  it('downloads the index once, but retries after a failure', async () => {
    const index = { generatedAt: 'now', repos: [] };
    const fetch = vi
      .fn<(input: string) => Promise<Response>>()
      .mockResolvedValueOnce(json({}, 503))
      .mockResolvedValue(json(index));
    const loader = new GalleryLoader('/', fetch);
    await expect(loader.loadIndex()).rejects.toThrow();
    await expect(loader.loadIndex()).resolves.toEqual(index);
    await loader.loadIndex();
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});
