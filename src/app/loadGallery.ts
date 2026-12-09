import type { RepoRef } from '../github/repoRef.ts';
import { formatRepo } from '../github/repoRef.ts';
import type { GalleryIndex } from '../snapshot/gallery.ts';
import { gallerySlug, isGallerySlug, readGalleryIndex } from '../snapshot/gallery.ts';
import type { RestoredCity } from '../snapshot/snapshot.ts';
import { readSnapshot } from '../snapshot/snapshot.ts';

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/** The repository has no snapshot in the gallery. */
export class NotInGalleryError extends Error {
  override readonly name = 'NotInGalleryError';
  readonly repo: RepoRef;

  constructor(repo: RepoRef) {
    super(`${formatRepo(repo)} is not in the gallery`);
    this.repo = repo;
  }
}

/** The gallery files could not be downloaded (offline, server error). */
export class GalleryUnavailableError extends Error {
  override readonly name = 'GalleryUnavailableError';
}

/**
 * Static gallery files served with the app (public/gallery): the index and
 * one snapshot per city. They cost no GitHub API requests.
 */
export class GalleryLoader {
  private readonly base: string;
  private readonly fetchImpl: FetchLike;
  private index: Promise<GalleryIndex> | null = null;

  /** `base` is the app's base URL (import.meta.env.BASE_URL), ending with a slash. */
  constructor(base: string, fetchImpl: FetchLike = (input, init) => fetch(input, init)) {
    this.base = base.endsWith('/') ? base : `${base}/`;
    this.fetchImpl = fetchImpl;
  }

  /** The gallery index, downloaded once per page load. */
  loadIndex(): Promise<GalleryIndex> {
    this.index ??= this.fetchJson('index.json')
      .then(readGalleryIndex)
      .catch((error: unknown) => {
        this.index = null; // let a later visit try again
        throw error;
      });
    return this.index;
  }

  /** A gallery city, ready to present. */
  async loadCity(repo: RepoRef, signal?: AbortSignal): Promise<RestoredCity> {
    const slug = gallerySlug(repo.owner, repo.name);
    if (!isGallerySlug(slug)) {
      throw new NotInGalleryError(repo);
    }
    const json = await this.fetchJson(`${slug}.json`, signal);
    if (json === null) {
      throw new NotInGalleryError(repo);
    }
    return readSnapshot(json);
  }

  /** Parsed JSON, or null when the file does not exist. */
  private async fetchJson(file: string, signal?: AbortSignal): Promise<unknown> {
    let response: Response;
    try {
      response = await this.fetchImpl(`${this.base}gallery/${file}`, {
        signal: signal ?? null,
      });
    } catch (error) {
      if (signal?.aborted === true) {
        throw error;
      }
      throw new GalleryUnavailableError('The gallery could not be downloaded', { cause: error });
    }
    if (response.status === 404) {
      return null;
    }
    if (!response.ok) {
      throw new GalleryUnavailableError(`The gallery answered HTTP ${response.status}`);
    }
    // Development servers answer unknown paths with the app's HTML page.
    if (!(response.headers.get('content-type') ?? '').includes('json')) {
      return null;
    }
    return response.json();
  }
}
