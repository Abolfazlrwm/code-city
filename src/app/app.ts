import { buildDependencyGraph } from '../analysis/dependencyGraph.ts';
import { ImportResolver } from '../analysis/resolve.ts';
import { browserStorage, TieredCache } from '../github/cache.ts';
import { GitHubClient } from '../github/client.ts';
import type { RepoRef } from '../github/repoRef.ts';
import { formatRepo, parseRepoInput, sameRepo } from '../github/repoRef.ts';
import type { StringKey } from '../i18n/en.ts';
import { formatDate, formatRelativeTime, t, tn } from '../i18n/i18n.ts';
import { DEFAULT_LAYOUT, layoutCity } from '../layout/cityLayout.ts';
import type { ActivityData } from '../model/activity.ts';
import type { AgeInfo } from '../model/age.ts';
import { compareWithProbe } from '../model/age.ts';
import type { CiStatus } from '../model/ci.ts';
import { weatherFor } from '../model/ci.ts';
import { NO_ACTIVITY } from '../model/activity.ts';
import type { Building, CityModel } from '../model/cityModel.ts';
import { buildCityModel, DEFAULT_MAX_BUILDINGS } from '../model/cityModel.ts';
import type { HeightScale } from '../model/metrics.ts';
import { buildTimeline, unionFiles } from '../model/timeline.ts';
import { buildingRows, fileUrl, historyUrl } from '../ui/buildingInfo.ts';
import { h } from '../ui/dom.ts';
import type { ErrorContext } from '../ui/errorMessages.ts';
import { describeError, InvalidInputError } from '../ui/errorMessages.ts';
import { RateIndicator } from '../ui/rateIndicator.ts';
import { SelectionCard } from '../ui/selectionCard.ts';
import { StatusCard } from '../ui/statusCard.ts';
import { SummaryCard } from '../ui/summaryCard.ts';
import { TimeBar } from '../ui/timeBar.ts';
import { TokenDialog } from '../ui/tokenDialog.ts';
import type { CityInstance } from './cityInstance.ts';
import { CityScene } from './cityScene.ts';
import { loadActivity, planActivityBudget } from './loadActivity.ts';
import { loadCiStatus } from './loadCi.ts';
import type { AnalysisResult } from './loadAnalysis.ts';
import { loadAnalysis } from './loadAnalysis.ts';
import type { HistoryResult } from './loadHistory.ts';
import { historyCost, loadHistory, planHistorySamples } from './loadHistory.ts';
import type { LoadStep, RepoData } from './loadRepository.ts';
import { loadRepository } from './loadRepository.ts';
import { loadPreferences, savePreferences } from './preferences.ts';
import { formatRoute, parseRoute } from './router.ts';
import { TimeTravel } from './timeTravel.ts';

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

/** Everything known about the city currently on screen. */
interface LoadedCity {
  readonly data: RepoData;
  /** Today's files, or every file that ever existed once time travel has run. */
  model: CityModel;
  activity: ActivityData | null;
  analysis: AnalysisResult | null;
  history: HistoryResult | null;
  ci: CiStatus | null;
  /** The city on the stage (set once shown). */
  instance: CityInstance | null;
  readonly age: AgeInfo;
  readonly baseNotes: string[];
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
  private readonly timeBar: TimeBar;
  private timeTravel: TimeTravel | null = null;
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

    this.timeBar = new TimeBar({
      onSeek: (fraction) => {
        this.timeTravel?.pause();
        this.timeTravel?.seek(fraction);
      },
      onTogglePlay: () => {
        this.timeTravel?.togglePlay();
      },
      onSpeed: (speed) => {
        this.timeTravel?.setSpeed(speed);
      },
      onExit: () => {
        this.exitTimeTravel();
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
      this.timeBar.element,
      this.tokenDialog.element,
    );

    this.scene = new CityScene(viewport);
    this.scene.onSelect = (_instance, building) => {
      this.showSelection(building);
    };
    this.scene.setRoadsVisible(this.preferences.roads);
    this.scene.setLifeEffects(this.preferences.life);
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
        this.scene.select(null, null);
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
    this.exitTimeTravel();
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
      // Files that existed a year ago but not any more get lots too: they become ruins.
      const headPaths = new Set(data.tree.files.map((file) => file.path));
      const ghosts = (data.probe?.files ?? [])
        .filter((file) => !headPaths.has(file.path))
        .map((file) => ({ ...file, sha: '' }));
      const model = measure('codecity:model', () =>
        buildCityModel(data.ref, [...data.tree.files, ...ghosts], {
          maxBuildings: maxBuildingsForDevice(),
        }),
      );
      const city: LoadedCity = {
        data,
        model,
        activity: null,
        analysis: null,
        history: null,
        ci: null,
        instance: null,
        age: compareWithProbe(data.tree.files, data.probe),
        baseNotes: [],
      };
      this.city = city;
      this.presentCity(city);
      this.status.hide();
      document.title = `${data.info.fullName} · ${t('app.name')}`;

      if (data.tree.truncated) {
        city.baseNotes.push(t('load.truncated'));
      }
      if (model.aggregatedFiles > 0) {
        city.baseNotes.push(t('city.blocks', { count: model.aggregatedFiles }));
      }
      // Commit activity (API) and source analysis (raw downloads) run side by side.
      let activityNote = t('load.activity');
      let analysisNote = t('load.analysis', { done: 0, total: '…' });
      let requestsNote = '';
      let lifeNote = '';
      const refreshNotes = () => {
        this.summary.setNotes(
          [...city.baseNotes, activityNote, analysisNote, lifeNote, requestsNote].filter(
            (note) => note !== '',
          ),
        );
      };
      const requestsBefore = this.client.networkRequests - data.apiRequests;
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
        city.activity = activity.data;
        city.instance?.setActivity(activity.data);
        this.scene.refresh();
        // A building selected while activity was loading gets its "last change" now.
        this.showSelection(city.instance?.selectedBuilding ?? null);
        activityNote = t(activity.truncated ? 'load.activityPartial' : 'load.activityDone', {
          count: activity.data.sampledCommits,
        });
        lifeNote = city.instance ? t('age.summary', city.instance.lifeStats) : '';
        refreshNotes();
      });

      this.summary.setCi(null);
      const ciTask = loadCiStatus(
        this.client,
        data.ref,
        data.head.sha,
        data.info.defaultBranch,
        signal,
      ).then((status) => {
        if (cancelled()) {
          return;
        }
        city.ci = status;
        this.summary.setCi(status);
        this.scene.setWeather(weatherFor(status.state));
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
        city.analysis = analysis;
        analysisNote = this.applyAnalysis(city);
        this.showSelection(city.instance?.selectedBuilding ?? null);
        refreshNotes();
      });

      await Promise.all([activityTask, analysisTask, ciTask]);
      if (!cancelled()) {
        const requests = this.client.networkRequests - requestsBefore;
        requestsNote = requests === 0 ? t('load.cached') : tn('summary.requests', requests);
        refreshNotes();
      }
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

  /** Lay out the city's current model, show it and re-apply what is known about it. */
  private presentCity(city: LoadedCity): void {
    const { data, model } = city;
    const layout = measure('codecity:layout', () =>
      layoutCity(model.tree, model.buildings.length, {
        ...DEFAULT_LAYOUT,
        footprint: (index) => model.buildings[index]?.footprint ?? 1,
      }),
    );
    const instance = measure('codecity:scene', () =>
      this.scene.showCity(model, layout, this.preferences.heightScale),
    );
    city.instance = instance;
    instance.setAge(city.age);
    if (city.activity) {
      instance.setActivity(city.activity);
    }
    if (city.analysis) {
      this.applyAnalysis(city);
    }
    if (city.ci) {
      this.scene.setWeather(weatherFor(city.ci.state));
    }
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
        this.scene.setRoadsVisible(visible && !this.timeTravel);
      },
      lifeEffects: this.preferences.life,
      onLifeEffects: (enabled) => {
        this.preferences.life = enabled;
        savePreferences(this.preferences);
        this.scene.setLifeEffects(enabled);
      },
      actions: [
        {
          id: 'time',
          label: t('time.button'),
          title: t('time.hint', {
            count: historyCost(planHistorySamples(this.client.rateLimit, this.client.hasToken)),
          }),
          onClick: () => {
            void this.startTimeTravel();
          },
        },
      ],
    });
    this.summary.setCi(city.ci);
  }

  /** Use exact line counts and build the dependency roads; returns a summary note. */
  private applyAnalysis(city: LoadedCity): string {
    const { data, model, analysis } = city;
    if (!analysis) {
      return '';
    }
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
    city.instance?.refreshHeights();
    city.instance?.setDependencies(graph);
    this.scene.refresh();
    return graph.edges.length === 0
      ? t('roads.none')
      : t('roads.summary', { edges: graph.edges.length, files: analysis.analyses.size });
  }

  /** Load sampled history, rebuild the city over every file that ever existed and play it. */
  private async startTimeTravel(): Promise<void> {
    const city = this.city;
    if (!city || this.timeTravel) {
      return;
    }
    const samples = planHistorySamples(this.client.rateLimit, this.client.hasToken);
    const signal = this.currentLoad?.signal;
    if (samples === 0) {
      const resetAt = this.client.rateLimit?.resetAt ?? Date.now() + 3600_000;
      this.status.showError({
        kind: 'time-quota',
        title: t('time.noQuota.title'),
        body: t('time.noQuota.body', {
          count: historyCost(3),
          when: formatRelativeTime(resetAt, Date.now()),
        }),
        hints: [],
      });
      return;
    }
    this.summary.setActionBusy('time', true);
    try {
      const history =
        city.history ??
        (await loadHistory(this.client, city.data.ref, city.data, samples, {
          ...(signal ? { signal } : {}),
          onProgress: (done, total) => {
            this.status.showProgress(t('time.loading', { done, total }));
          },
        }));
      if (signal?.aborted === true || this.city !== city) {
        return;
      }
      city.history = history;
      this.status.hide();
      if (history.snapshots.length < 2) {
        this.summary.setNotes([...city.baseNotes, t('time.tooShort')]);
        return;
      }

      // Lay out every file that ever existed so nothing moves while history plays.
      city.model = buildCityModel(city.data.ref, unionFiles(history.snapshots), {
        maxBuildings: maxBuildingsForDevice(),
      });
      this.selection.hide();
      this.presentCity(city);
      const instance = city.instance;
      if (!instance) {
        return;
      }
      const sizes = new Map(city.data.tree.files.map((file) => [file.path, file.size]));
      const ratios = new Map<string, number>();
      for (const [path, analysis] of city.analysis?.analyses ?? []) {
        const size = sizes.get(path) ?? 0;
        if (size > 0) {
          ratios.set(path, analysis.lines / size);
        }
      }
      const timeline = buildTimeline(city.model, history.snapshots, ratios);
      instance.setTimeTravelActive(true);
      this.timeTravel = new TimeTravel(this.scene.stage, instance.view, timeline, this.timeBar);
      this.timeBar.show();
      this.timeTravel.play();
      const first = history.snapshots[0];
      const last = history.snapshots[history.snapshots.length - 1];
      this.summary.setNotes([
        ...city.baseNotes,
        t('time.ready', {
          count: history.snapshots.length,
          from: formatDate(first?.date ?? 0),
          to: formatDate(last?.date ?? 0),
        }),
        ...(history.partial ? [t('time.partial')] : []),
        tn('summary.requests', history.apiRequests),
      ]);
    } catch (error) {
      this.status.showError(describeError(error, this.errorContext()));
    } finally {
      this.summary.setActionBusy('time', false);
    }
  }

  /** Leave time travel and show the city as it is today. */
  private exitTimeTravel(): void {
    if (!this.timeTravel) {
      return;
    }
    this.timeTravel.dispose();
    this.timeTravel = null;
    this.timeBar.hide();
    const instance = this.city?.instance;
    instance?.view.clearTimeState();
    instance?.setTimeTravelActive(false);
    this.scene.refresh();
  }

  private showSelection(building: Building | null): void {
    const city = this.city;
    if (!building || !city) {
      this.selection.hide();
      return;
    }
    const { owner, name } = city.data.ref;
    this.selection.show(
      {
        title: building.fileCount > 1 ? tn('summary.files', building.fileCount) : building.name,
        subtitle: building.fileCount > 1 ? `${building.dir}/` : building.path,
        rows: buildingRows(
          building,
          city.instance?.describe(building) ?? {
            activity: undefined,
            windowStart: null,
            now: Date.now(),
          },
        ),
        url:
          building.fileCount > 1
            ? `https://github.com/${owner}/${name}/tree/${city.data.head.sha}/${building.dir}`
            : building.atHead
              ? fileUrl(owner, name, city.data.head.sha, building.path)
              : historyUrl(owner, name, city.data.head.sha, building.path),
      },
      () => {
        this.scene.select(null, null);
      },
    );
  }
}
