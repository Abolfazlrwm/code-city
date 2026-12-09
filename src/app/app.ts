import { buildDependencyGraph } from '../analysis/dependencyGraph.ts';
import { ImportResolver } from '../analysis/resolve.ts';
import { browserStorage, TieredCache } from '../github/cache.ts';
import { GitHubClient } from '../github/client.ts';
import type { RepoRef } from '../github/repoRef.ts';
import { formatRepo, parseRepoInput, sameRepo } from '../github/repoRef.ts';
import type { StringKey } from '../i18n/en.ts';
import { t, tn } from '../i18n/i18n.ts';
import { DEFAULT_LAYOUT, layoutCity } from '../layout/cityLayout.ts';
import { NO_ACTIVITY } from '../model/activity.ts';
import type { Building, CityModel } from '../model/cityModel.ts';
import { buildCityModel, DEFAULT_MAX_BUILDINGS } from '../model/cityModel.ts';
import type { HeightScale } from '../model/metrics.ts';
import { buildingRows, fileUrl } from '../ui/buildingInfo.ts';
import { h } from '../ui/dom.ts';
import type { ErrorContext } from '../ui/errorMessages.ts';
import { describeError, InvalidInputError } from '../ui/errorMessages.ts';
import { RateIndicator } from '../ui/rateIndicator.ts';
import { SelectionCard } from '../ui/selectionCard.ts';
import { StatusCard } from '../ui/statusCard.ts';
import { SummaryCard } from '../ui/summaryCard.ts';
import { TokenDialog } from '../ui/tokenDialog.ts';
import { CityScene } from './cityScene.ts';
import { loadActivity, planActivityBudget } from './loadActivity.ts';
import type { AnalysisResult } from './loadAnalysis.ts';
import { loadAnalysis } from './loadAnalysis.ts';
import type { LoadStep, RepoData } from './loadRepository.ts';
import { loadRepository } from './loadRepository.ts';
import { loadPreferences, savePreferences } from './preferences.ts';
import { formatRoute, parseRoute } from './router.ts';

const STEP_MESSAGES: Record<LoadStep, StringKey> = {
  repo: 'load.repo',
  commits: 'load.commits',
  tree: 'load.tree',
  languages: 'load.languages',
};

/** Coarse pointers usually mean phones/tablets: keep the building count lower there. */
function maxBuildingsForDevice(): number {
  return window.matchMedia('(pointer: coarse)').matches ? 12_000 : DEFAULT_MAX_BUILDINGS;
}

/** Run `work` inside a User Timing measure (visible in the browser's performance panel). */
function measure<T>(name: string, work: () => T): T {
  const start = performance.now();
  try {
    return work();
  } finally {
    performance.measure(name, { start, end: performance.now() });
  }
}

interface LoadedCity {
  readonly data: RepoData;
  readonly model: CityModel;
}

/** Top-level controller: owns the GitHub client, the 3D scene and the UI chrome. */
export class App {
  private readonly cache = new TieredCache({ storage: browserStorage() });
  private readonly client: GitHubClient;
  /** Exposed for debugging and tests. */
  readonly scene: CityScene;
  private readonly status = new StatusCard();
  private readonly summary = new SummaryCard();
  private readonly selection = new SelectionCard();
  private readonly rate = new RateIndicator();
  private readonly tokenDialog: TokenDialog;
  private readonly input: HTMLInputElement;
  private readonly preferences = loadPreferences();
  private currentLoad: AbortController | null = null;
  private currentRepo: RepoRef | null = null;
  private city: LoadedCity | null = null;

  constructor(root: HTMLElement) {
    this.client = new GitHubClient({ cache: this.cache });

    this.input = h('input', {
      class: 'text-input repo-input',
      id: 'repo-input',
      attrs: {
        type: 'text',
        placeholder: t('form.placeholder'),
        autocomplete: 'off',
        autocapitalize: 'off',
        spellcheck: 'false',
        enterkeyhint: 'go',
      },
    });
    this.tokenDialog = new TokenDialog({
      hasToken: () => this.client.hasToken,
      onClear: () => {
        this.client.setToken(null);
        void this.refreshQuota();
      },
      onSubmit: async (token) => {
        this.client.setToken(token);
        try {
          await this.client.refreshRateLimit();
        } catch (error) {
          this.client.setToken(null);
          throw new Error(describeError(error, this.errorContext()).title, { cause: error });
        }
      },
    });

    const viewport = h('main', { class: 'viewport', id: 'viewport' });
    root.replaceChildren(
      h(
        'header',
        { class: 'topbar' },
        h(
          'h1',
          { class: 'brand' },
          t('app.name'),
          h('span', { class: 'brand-fa', text: 'شهر کد', attrs: { lang: 'fa' } }),
        ),
        h(
          'form',
          {
            class: 'repo-form',
            attrs: { role: 'search' },
            on: {
              submit: (event) => {
                event.preventDefault();
                this.submit();
              },
            },
          },
          h('label', {
            class: 'visually-hidden',
            text: t('form.label'),
            attrs: { for: 'repo-input' },
          }),
          this.input,
          h('button', {
            class: 'button primary',
            text: t('form.submit'),
            attrs: { type: 'submit' },
          }),
        ),
        h(
          'div',
          { class: 'topbar-actions' },
          h('button', {
            class: 'button ghost',
            text: `🔑 ${t('token.button')}`,
            attrs: { type: 'button', 'aria-haspopup': 'dialog' },
            on: {
              click: () => {
                this.tokenDialog.open();
              },
            },
          }),
          this.rate.element,
        ),
      ),
      viewport,
      h(
        'aside',
        { class: 'side-panel' },
        this.status.element,
        this.summary.element,
        this.selection.element,
      ),
      this.tokenDialog.element,
    );

    this.scene = new CityScene(viewport);
    this.scene.onSelect = (building) => {
      this.showSelection(building);
    };
    this.scene.setRoadsVisible(this.preferences.roads);
  }

  start(): void {
    this.client.onRateLimitChange((info) => {
      this.rate.update(info, this.client.hasToken);
    });
    window.addEventListener('hashchange', () => {
      this.applyRoute();
    });
    window.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && !this.tokenDialog.element.open) {
        this.scene.select(null);
      }
    });
    void this.refreshQuota();
    this.applyRoute();
  }

  private async refreshQuota(): Promise<void> {
    try {
      await this.client.refreshRateLimit();
    } catch {
      // Offline or blocked: the pill simply stays "unknown".
    }
  }

  private errorContext(): ErrorContext {
    return {
      now: Date.now(),
      hasToken: this.client.hasToken,
      limit: this.client.rateLimit?.limit,
    };
  }

  private applyRoute(): void {
    const route = parseRoute(window.location.hash);
    if (route.kind !== 'repo') {
      return;
    }
    this.input.value = formatRepo(route.repo);
    if (!this.currentRepo || !sameRepo(route.repo, this.currentRepo)) {
      void this.load(route.repo);
    }
  }

  private submit(): void {
    const ref = parseRepoInput(this.input.value);
    if (!ref) {
      this.status.showError(
        describeError(new InvalidInputError(this.input.value), this.errorContext()),
      );
      this.input.focus();
      return;
    }
    const hash = formatRoute({ kind: 'repo', repo: ref });
    if (window.location.hash === hash) {
      void this.load(ref);
    } else {
      window.location.hash = hash;
    }
  }

  private setHeightScale(scale: HeightScale): void {
    this.preferences.heightScale = scale;
    savePreferences(this.preferences);
    this.scene.setHeightScale(scale);
  }

  private async load(ref: RepoRef): Promise<void> {
    this.currentLoad?.abort();
    const controller = new AbortController();
    const { signal } = controller;
    // A function call is not narrowed by TypeScript, so checks after each await stay honest.
    const cancelled = (): boolean => signal.aborted;
    this.currentLoad = controller;
    this.currentRepo = ref;
    this.selection.hide();
    try {
      const data = await loadRepository(this.client, ref, {
        signal,
        onStep: (step) => {
          this.status.showProgress(t(STEP_MESSAGES[step]));
        },
      });
      if (cancelled()) {
        return;
      }
      const model = measure('codecity:model', () =>
        buildCityModel(data.ref, data.tree.files, { maxBuildings: maxBuildingsForDevice() }),
      );
      const layout = measure('codecity:layout', () =>
        layoutCity(model.tree, model.buildings.length, {
          ...DEFAULT_LAYOUT,
          footprint: (index) => model.buildings[index]?.footprint ?? 1,
        }),
      );
      this.city = { data, model };
      measure('codecity:scene', () =>
        this.scene.showCity(model, layout, this.preferences.heightScale),
      );
      this.status.hide();
      this.summary.show({
        data,
        model,
        heightScale: this.preferences.heightScale,
        onHeightScale: (scale) => {
          this.setHeightScale(scale);
        },
        roadsVisible: this.preferences.roads,
        onRoadsVisible: (visible) => {
          this.preferences.roads = visible;
          savePreferences(this.preferences);
          this.scene.setRoadsVisible(visible);
        },
      });
      document.title = `${data.info.fullName} · ${t('app.name')}`;

      const baseNotes: string[] = [];
      if (data.tree.truncated) {
        baseNotes.push(t('load.truncated'));
      }
      if (model.aggregatedFiles > 0) {
        baseNotes.push(t('city.blocks', { count: model.aggregatedFiles }));
      }
      // Commit activity (API) and source analysis (raw downloads) run side by side.
      let activityNote = t('load.activity');
      let analysisNote = t('load.analysis', { done: 0, total: '…' });
      let requestsNote = '';
      const refreshNotes = () => {
        this.summary.setNotes(
          [...baseNotes, activityNote, analysisNote, requestsNote].filter((note) => note !== ''),
        );
      };
      refreshNotes();

      const activityTask = loadActivity(
        this.client,
        data.ref,
        data.recentCommits,
        planActivityBudget(this.client.rateLimit, this.client.hasToken),
        signal,
      ).then((activity) => {
        if (cancelled()) {
          return;
        }
        this.scene.setActivity(activity.data);
        // A building selected while activity was loading gets its "last change" now.
        this.showSelection(this.scene.selectedBuilding);
        const requests = data.apiRequests + activity.apiRequests;
        activityNote = t(activity.truncated ? 'load.activityPartial' : 'load.activityDone', {
          count: activity.data.sampledCommits,
        });
        requestsNote = requests === 0 ? t('load.cached') : tn('summary.requests', requests);
        refreshNotes();
      });

      const analysisTask = loadAnalysis({
        client: this.client,
        cache: this.cache,
        repo: data.ref,
        commitSha: data.head.sha,
        files: data.tree.files,
        model,
        activity: NO_ACTIVITY,
        signal,
        onProgress: (done, total) => {
          if (!cancelled()) {
            analysisNote = t('load.analysis', { done, total });
            refreshNotes();
          }
        },
      }).then((analysis) => {
        if (cancelled()) {
          return;
        }
        analysisNote = this.applyAnalysis(data, model, analysis);
        this.showSelection(this.scene.selectedBuilding);
        refreshNotes();
      });

      await Promise.all([activityTask, analysisTask]);
    } catch (error) {
      if (cancelled()) {
        return;
      }
      if (!this.city || !sameRepo(this.city.data.ref, ref)) {
        this.currentRepo = null;
        this.summary.hide();
      }
      this.status.showError(describeError(error, this.errorContext()), () => {
        this.currentRepo = null;
        void this.load(ref);
      });
    }
  }

  /** Use exact line counts and build the dependency roads; returns a summary note. */
  private applyAnalysis(data: RepoData, model: CityModel, analysis: AnalysisResult): string {
    if (analysis.analyses.size === 0 && analysis.failed > 0) {
      return t('load.analysisFailed');
    }
    for (const [path, fileAnalysis] of analysis.analyses) {
      const building = model.buildingByPath.get(path);
      if (building?.fileCount === 1) {
        building.lines = fileAnalysis.lines;
        building.linesExact = true;
      }
    }
    const resolver = new ImportResolver({
      paths: data.tree.files.map((file) => file.path),
      goModules: analysis.goModules,
      jsPackages: analysis.jsPackages,
    });
    const graph = buildDependencyGraph(model, analysis.analyses, resolver);
    this.scene.refreshHeights();
    this.scene.setDependencies(graph);
    return graph.edges.length === 0
      ? t('roads.none')
      : t('roads.summary', { edges: graph.edges.length, files: analysis.analyses.size });
  }

  private showSelection(building: Building | null): void {
    const city = this.city;
    if (!building || !city) {
      this.selection.hide();
      return;
    }
    const { owner, name } = city.data.ref;
    const activity = this.scene.activityData;
    this.selection.show(
      {
        title: building.fileCount > 1 ? tn('summary.files', building.fileCount) : building.name,
        subtitle: building.fileCount > 1 ? `${building.dir}/` : building.path,
        rows: buildingRows(building, {
          activity: activity.byPath.get(building.path),
          windowStart: activity.windowStart,
          now: Date.now(),
        }),
        url:
          building.fileCount > 1
            ? `https://github.com/${owner}/${name}/tree/${city.data.head.sha}/${building.dir}`
            : fileUrl(owner, name, city.data.head.sha, building.path),
      },
      () => {
        this.scene.select(null);
      },
    );
  }
}
