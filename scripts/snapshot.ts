/**
 * Freeze public repositories into gallery snapshots, so the demo works
 * without touching the GitHub API:
 *
 *   npm run snapshot -- expressjs/express pallets/flask
 *   npm run snapshot          (only rebuild public/gallery/index.json)
 *
 * Set GITHUB_TOKEN for 5,000 requests an hour instead of 60 (PowerShell:
 * `$env:GITHUB_TOKEN = gh auth token`). The token is read from the
 * environment, kept in memory and never written anywhere.
 */
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  applyExactLines,
  graphFromEdges,
  summarizeAnalysis,
} from '../src/analysis/cityAnalysis.ts';
import type { ActivityBudget } from '../src/app/loadActivity.ts';
import { loadActivity, planActivityBudget } from '../src/app/loadActivity.ts';
import { DEFAULT_ANALYSIS, loadAnalysis } from '../src/app/loadAnalysis.ts';
import { loadCiStatus } from '../src/app/loadCi.ts';
import { loadHistory, planHistorySamples } from '../src/app/loadHistory.ts';
import { loadRepository } from '../src/app/loadRepository.ts';
import { TieredCache } from '../src/github/cache.ts';
import { GitHubClient } from '../src/github/client.ts';
import type { RepoRef } from '../src/github/repoRef.ts';
import { formatRepo, parseRepoInput } from '../src/github/repoRef.ts';
import { NO_ACTIVITY } from '../src/model/activity.ts';
import { compareWithProbe, deletedSinceProbe } from '../src/model/age.ts';
import { computeCityStats } from '../src/model/awards.ts';
import { buildCityModel, DEFAULT_MAX_BUILDINGS } from '../src/model/cityModel.ts';
import type { GalleryCategory, GalleryEntry, GalleryIndex } from '../src/snapshot/gallery.ts';
import {
  commitPace,
  GALLERY_CATEGORIES,
  gallerySlug,
  readGalleryIndex,
  skyline,
  topLanguages,
} from '../src/snapshot/gallery.ts';
import { createSnapshot, readSnapshot } from '../src/snapshot/snapshot.ts';

const GALLERY_DIR = join(import.meta.dirname, '..', 'public', 'gallery');
const INDEX_FILE = join(GALLERY_DIR, 'index.json');
const CATALOG_FILE = join(import.meta.dirname, 'gallery-catalog.json');

interface CatalogEntry {
  readonly category?: GalleryCategory;
  readonly featured?: boolean;
}

/** The curated shelves and picks (editorial only: no statistics live there). */
async function readCatalog(): Promise<Map<string, CatalogEntry>> {
  const raw = JSON.parse(await readFile(CATALOG_FILE, 'utf8')) as {
    repos?: Record<string, { category?: unknown; featured?: unknown }>;
  };
  const catalog = new Map<string, CatalogEntry>();
  for (const [name, value] of Object.entries(raw.repos ?? {})) {
    const category = GALLERY_CATEGORIES.find((known) => known === value.category);
    if (value.category !== undefined && !category) {
      throw new Error(`gallery-catalog.json: unknown category for ${name}`);
    }
    catalog.set(name.toLowerCase(), {
      ...(category ? { category } : {}),
      ...(value.featured === true ? { featured: true } : {}),
    });
  }
  return catalog;
}

/** Shelf, pick and recent pace for an entry, from the catalog and its own snapshot. */
function enrich(
  entry: GalleryEntry,
  catalog: ReadonlyMap<string, CatalogEntry>,
  activity: { windowStart: number | null; windowCommits: number } | null,
  headDate: string,
): GalleryEntry {
  const { category: _category, featured: _featured, ...rest } = entry;
  return {
    ...rest,
    ...catalog.get(entry.fullName.toLowerCase()),
    pace: activity
      ? commitPace(activity.windowCommits, activity.windowStart, Date.parse(headDate))
      : null,
  };
}

/** With a token a snapshot can afford more than a visitor's browser does. */
const TOKEN_ACTIVITY: ActivityBudget = { detailed: 40, fixes: 30, window: true };
const TOKEN_ANALYSIS = { ...DEFAULT_ANALYSIS, maxFiles: 2000 };
const TOKEN_HISTORY_SAMPLES = 24;

interface Frozen {
  readonly entry: GalleryEntry;
  readonly json: string;
}

async function freeze(
  client: GitHubClient,
  cache: TieredCache,
  ref: RepoRef,
  catalog: ReadonlyMap<string, CatalogEntry>,
): Promise<Frozen> {
  const log = (message: string): void => {
    console.info(`${formatRepo(ref)}: ${message}`);
  };
  const rich = client.hasToken;

  const data = await loadRepository(client, ref, {
    onStep: (step) => {
      log(`loading ${step}`);
    },
  });
  const ghosts = deletedSinceProbe(data.tree.files, data.probe);
  const model = buildCityModel(data.ref, [...data.tree.files, ...ghosts], {
    maxBuildings: DEFAULT_MAX_BUILDINGS,
  });
  const age = compareWithProbe(data.tree.files, data.probe);
  log(`${data.tree.files.length} files, ${ghosts.length} deleted this year`);

  log('loading activity, sources and CI');
  let lastReport = 0;
  const [activity, analysis, ci] = await Promise.all([
    loadActivity(
      client,
      data.ref,
      data.recentCommits,
      rich ? TOKEN_ACTIVITY : planActivityBudget(client.rateLimit, false),
    ),
    loadAnalysis({
      client,
      cache,
      repo: data.ref,
      commitSha: data.head.sha,
      files: data.tree.files,
      model,
      activity: NO_ACTIVITY,
      options: rich ? TOKEN_ANALYSIS : DEFAULT_ANALYSIS,
      onProgress: (done, total) => {
        if (done - lastReport >= 250 || done === total) {
          lastReport = done;
          log(`analyzed ${done}/${total} files`);
        }
      },
    }),
    loadCiStatus(client, data.ref, data.head.sha, data.info.defaultBranch),
  ]);
  if (activity.truncated) {
    log('warning: the activity sample is incomplete');
  }
  const cityAnalysis = summarizeAnalysis(
    analysis,
    data.tree.files.map((file) => file.path),
  );

  const samples = rich
    ? TOKEN_HISTORY_SAMPLES
    : planHistorySamples(client.rateLimit, client.hasToken);
  const history =
    samples > 0
      ? await loadHistory(client, data.ref, data, samples, {
          onProgress: (done, total) => {
            if (done === total) {
              log(`history: ${total} steps`);
            }
          },
        })
      : null;
  if (history?.partial === true) {
    log('warning: some history samples are missing');
  }

  const snapshot = createSnapshot({
    data,
    ghosts,
    analysis: cityAnalysis,
    activity: activity.data,
    age,
    ci,
    history,
    createdAt: new Date(),
  });
  const json = JSON.stringify(snapshot);
  // Fail now rather than in a visitor's browser.
  readSnapshot(JSON.parse(json));

  applyExactLines(model, cityAnalysis.lines);
  const graph = graphFromEdges(model, cityAnalysis.edges);
  const stats = computeCityStats({
    model,
    activity: activity.data,
    age,
    languages: data.languages,
    graph,
  });
  const entry: GalleryEntry = enrich(
    {
      slug: gallerySlug(data.ref.owner, data.ref.name),
      fullName: data.info.fullName,
      description: data.info.description,
      stars: data.info.stars,
      files: stats.files,
      lines: Math.round(stats.lines),
      roads: graph.edges.length,
      ci: ci.state,
      languages: topLanguages(data.languages),
      skyline: skyline(model),
      headDate: data.head.date,
      snapshotDate: snapshot.createdAt,
      bytes: Buffer.byteLength(json),
    },
    catalog,
    activity.data,
    data.head.date,
  );
  log(
    `${entry.files} files, ${entry.roads} roads, ${history?.snapshots.length ?? 0} moments, ` +
      `CI ${ci.state}, ${(entry.bytes / 1024).toFixed(0)} KB`,
  );
  return { entry, json };
}

/**
 * The current index: entries whose snapshot file still exists, with its
 * current size, catalog shelf and pace (read from the snapshot, no requests).
 */
async function readIndex(catalog: ReadonlyMap<string, CatalogEntry>): Promise<GalleryEntry[]> {
  let index: GalleryIndex;
  try {
    index = readGalleryIndex(JSON.parse(await readFile(INDEX_FILE, 'utf8')));
  } catch {
    return [];
  }
  const files = new Set(await readdir(GALLERY_DIR));
  const kept = index.repos.filter((entry) => files.has(`${entry.slug}.json`));
  return Promise.all(
    kept.map(async (entry) => {
      const path = join(GALLERY_DIR, `${entry.slug}.json`);
      const snapshot = readSnapshot(JSON.parse(await readFile(path, 'utf8')));
      return enrich(
        { ...entry, bytes: (await stat(path)).size },
        catalog,
        snapshot.activity,
        snapshot.data.head.date,
      );
    }),
  );
}

async function main(): Promise<void> {
  const refs = process.argv.slice(2).map((arg) => {
    const ref = parseRepoInput(arg);
    if (!ref) {
      throw new Error(`Not a repository: ${arg} (expected owner/name)`);
    }
    return ref;
  });

  const cache = new TieredCache();
  const client = new GitHubClient({ cache });
  const token = process.env.GITHUB_TOKEN ?? '';
  if (token !== '') {
    client.setToken(token);
  } else if (refs.length > 0) {
    console.warn('No GITHUB_TOKEN: using the anonymous quota (60 requests an hour).');
  }

  await mkdir(GALLERY_DIR, { recursive: true });
  const catalog = await readCatalog();
  const entries = new Map((await readIndex(catalog)).map((entry) => [entry.slug, entry]));
  let failures = 0;
  for (const ref of refs) {
    try {
      const { entry, json } = await freeze(client, cache, ref, catalog);
      await writeFile(join(GALLERY_DIR, `${entry.slug}.json`), json);
      entries.set(entry.slug, entry);
    } catch (error) {
      failures++;
      console.error(
        `${formatRepo(ref)}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  const index: GalleryIndex = {
    generatedAt: new Date().toISOString(),
    repos: [...entries.values()].sort((a, b) => b.stars - a.stars || a.slug.localeCompare(b.slug)),
  };
  await writeFile(INDEX_FILE, `${JSON.stringify(index, null, 2)}\n`);
  const rate = client.rateLimit;
  console.info(
    `Gallery: ${index.repos.length} cities.` +
      (rate ? ` API quota left: ${rate.remaining}/${rate.limit}.` : ''),
  );
  if (failures > 0) {
    process.exitCode = 1;
  }
}

await main();
