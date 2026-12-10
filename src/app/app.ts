import type * as SceneRuntime from './sceneRuntime.ts';
import type { CityAnalysis } from '../analysis/cityAnalysis.ts';
import { applyExactLines, graphFromEdges, summarizeAnalysis } from '../analysis/cityAnalysis.ts';
import { browserStorage, TieredCache } from '../github/cache.ts';
import { fetchCommitPage } from '../github/api.ts';
import { GitHubClient } from '../github/client.ts';
import type { RepoRef } from '../github/repoRef.ts';
import { formatRepo, parseRepoInput, repoKey } from '../github/repoRef.ts';
import type { TreeFile } from '../github/types.ts';
import type { StringKey } from '../i18n/en.ts';
import type { Locale } from '../i18n/i18n.ts';
import {
  formatDate,
  formatNumber,
  formatRelativeTime,
  getLocale,
  joinList,
  loadLocale,
  t,
  tn,
} from '../i18n/i18n.ts';
import { DEFAULT_LAYOUT, layoutCity } from '../layout/cityLayout.ts';
import type { CityLayout } from '../layout/cityLayout.ts';
import type { ActivityData } from '../model/activity.ts';
import { NO_ACTIVITY } from '../model/activity.ts';
import type { AgeInfo } from '../model/age.ts';
import { compareWithProbe, deletedSinceProbe } from '../model/age.ts';
import type { CityStats } from '../model/awards.ts';
import { cityAwards, computeCityStats } from '../model/awards.ts';
import type { CityInsights } from '../model/insights.ts';
import { computeInsights } from '../model/insights.ts';
import type { TourStop } from '../model/tour.ts';
import { planTour } from '../model/tour.ts';
import { dwellFor, narrate } from '../ui/tourNarration.ts';
import type { CiState, CiStatus } from '../model/ci.ts';
import { NO_CI, weatherFor } from '../model/ci.ts';
import type { Building, CityModel } from '../model/cityModel.ts';
import { buildCityModel } from '../model/cityModel.ts';
import type { HeightScale } from '../model/metrics.ts';
import { HEIGHT_SCALES } from '../model/metrics.ts';
import { buildTimeline, unionFiles } from '../model/timeline.ts';
import { diffCities } from '../model/cityDiff.ts';
import { compareMoments, comparisonColors } from '../model/compareMoments.ts';
import { growIn } from '../render/growIn.ts';
import { NO_INSETS, panelInsets } from '../render/insets.ts';
import { buildingRows, fileUrl, historyUrl } from '../ui/buildingInfo.ts';
import { CardDialog } from '../ui/cardDialog.ts';
import { CompareCard } from '../ui/compareCard.ts';
import type { CompareSide } from '../ui/compareCard.ts';
import { CompareDialog } from '../ui/compareDialog.ts';
import { GalleryPage } from '../ui/galleryPage.ts';
import { h, icon, relabel, replaceChildren } from '../ui/dom.ts';
import type { ErrorContext } from '../ui/errorMessages.ts';
import { describeError, InvalidInputError } from '../ui/errorMessages.ts';
import { RateIndicator } from '../ui/rateIndicator.ts';
import { RecordingBar } from '../ui/recordingBar.ts';
import type { FileChoice } from '../ui/selectionCard.ts';
import { FileFinder, SelectionCard } from '../ui/selectionCard.ts';
import { ShortcutsDialog } from '../ui/shortcutsDialog.ts';
import { shortcutFor } from './shortcuts.ts';
import { StatusCard } from '../ui/statusCard.ts';
import type { CameraBookmark } from '../render/cameraRig.ts';
import { TourPanel } from '../ui/tourPanel.ts';
import { InsightsPanel } from '../ui/insightsPanel.ts';
import type { CoachStep } from '../ui/onboarding.ts';
import { Onboarding, onboardingDone } from '../ui/onboarding.ts';
import type { ShareDialog } from '../ui/shareDialog.ts';
import type { SummaryAction } from '../ui/summaryCard.ts';
import { SummaryCard } from '../ui/summaryCard.ts';
import { TimeBar } from '../ui/timeBar.ts';
import { TokenDialog } from '../ui/tokenDialog.ts';
import { WelcomeCard } from '../ui/welcomeCard.ts';
import type { CityInstance } from './cityInstance.ts';
import type { Density } from '../render/look.ts';
import { buildingBudget } from '../render/look.ts';
import { reducedMotion, setMotionMode } from '../render/motion.ts';
import type { SettingsState } from '../ui/settingsDialog.ts';
import { SettingsDialog } from '../ui/settingsDialog.ts';
import type { CityScene } from './cityScene.ts';
import type { ExplorerTarget } from './explorerControl.ts';
import { ExplorerControl } from './explorerControl.ts';
import type { QuestTarget } from './questControl.ts';
import { QuestControl } from './questControl.ts';
import type { TimelineTarget } from './timelineControl.ts';
import { TimelineControl } from './timelineControl.ts';
import type { PhotoControl } from './photoControl.ts';
import type { SessionCity } from './sessionControl.ts';
import type { SessionControl } from './sessionControl.ts';
import { loadActivity, planActivityBudget } from './loadActivity.ts';
import { loadAnalysis } from './loadAnalysis.ts';
import { loadCiStatus } from './loadCi.ts';
import type { GalleryEntry } from '../snapshot/gallery.ts';
import { GalleryLoader, NotInGalleryError } from './loadGallery.ts';
import { useLocale } from './locale.ts';
import type { HistoryResult } from './loadHistory.ts';
import { historyCost, loadHistory, planHistorySamples } from './loadHistory.ts';
import type { LoadStep, RepoData } from './loadRepository.ts';
import { loadRepository } from './loadRepository.ts';
import { loadPreferences, savePreferences } from './preferences.ts';
import type { Route } from './router.ts';
import type { CameraView } from './router.ts';
import { formatRoute, isEmbed, parseRoute, parseView, TIME_SUFFIX } from './router.ts';
import { TimeTravel } from './timeTravel.ts';

const STEP_MESSAGES: Record<LoadStep, StringKey> = {
  repo: 'load.repo',
  commits: 'load.commits',
  tree: 'load.tree',
  languages: 'load.languages',
};

/** Title of the start screen (the Persian name is part of the brand). */
const HOME_TITLE = 'Code City · شهر کد';

/** Worst first: a failing build anywhere makes the shared sky stormy. */
const CI_SEVERITY: readonly CiState[] = ['failing', 'running', 'passing', 'none'];

/** Coarse pointers usually mean phones/tablets: keep the building count lower there. */
function maxBuildingsForDevice(density: Density): number {
  return buildingBudget(density, window.matchMedia('(pointer: coarse)').matches);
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

function routeKey(route: Route): string {
  switch (route.kind) {
    case 'home':
      return 'home';
    case 'repo':
      return `repo:${repoKey(route.repo)}`;
    case 'compare':
      return `compare:${repoKey(route.left)}|${repoKey(route.right)}`;
    case 'gallery':
      return route.repo ? `gallery:${repoKey(route.repo)}${route.tour ? ':tour' : ''}` : 'gallery';
  }
}

/** When the data on show was taken: a snapshot's date, or when a live city was loaded. */
function dataDate(city: LoadedCity): number {
  const snapshot = city.snapshotDate === null ? Number.NaN : Date.parse(city.snapshotDate);
  return Number.isFinite(snapshot) ? snapshot : city.loadedAt;
}

/** A line of the summary notes, re-evaluated when the language changes. */
type Note = () => string;

const NO_NOTE: Note = () => '';

/** The phone layout: panels become bottom sheets (same query as the stylesheet). */
function compactLayout(): boolean {
  return window.matchMedia('(max-width: 800px), (max-height: 540px) and (pointer: coarse)').matches;
}

/** Everything known about a city on screen. */
interface LoadedCity {
  readonly data: RepoData;
  /** Today's files (plus ghosts of deleted ones), or every file ever once time travel ran. */
  model: CityModel;
  activity: ActivityData | null;
  analysis: CityAnalysis | null;
  history: HistoryResult | null;
  ci: CiStatus | null;
  /** The city on the stage (set once shown). */
  instance: CityInstance | null;
  readonly age: AgeInfo;
  /** When the gallery snapshot was taken (null for cities loaded live). */
  readonly snapshotDate: string | null;
  /** When this city's data was loaded into the page (epoch ms). */
  readonly loadedAt: number;
  /** Files deleted since the age probe; they stand as ruins. */
  readonly ghosts: readonly TreeFile[];
  readonly notes: {
    base: Note[];
    activity: Note;
    analysis: Note;
    life: Note;
    requests: Note;
    /** Replaces the notes above while time travel runs. */
    time: Note[] | null;
  };
}

/** Top-level controller: owns the GitHub client, the 3D scene and the UI chrome. */
export class App {
  private readonly cache = new TieredCache({ storage: browserStorage() });
  private readonly client: GitHubClient;
  private sceneRef: CityScene | null = null;
  private readonly viewport: HTMLElement;
  private readonly panel: HTMLElement;
  private readonly panelToggle: HTMLButtonElement;
  private readonly status = new StatusCard();
  private readonly summary = new SummaryCard();
  private readonly compareCard = new CompareCard();
  private readonly selection = new SelectionCard();
  private readonly finder = new FileFinder();
  private readonly rate = new RateIndicator();
  private readonly tokenDialog: TokenDialog;
  private readonly compareDialog = new CompareDialog();
  private readonly cardDialog = new CardDialog();
  /** Created on first use, with its export modules. */
  private shareDialog: ShareDialog | null = null;
  private readonly recordingBar = new RecordingBar();
  private readonly help = new ShortcutsDialog(() => {
    this.help.element.close();
    this.startOnboarding(true);
  });
  private readonly onboarding = new Onboarding(browserStorage());
  private readonly settings = new SettingsDialog();
  private pendingHistory: LoadedCity | null = null;
  private headModel: CityModel | null = null;
  private readonly gallery = new GalleryLoader(import.meta.env.BASE_URL);
  private readonly galleryPage: GalleryPage;
  private readonly welcome: WelcomeCard;
  private readonly insights: InsightsPanel;
  private insightsOpen = false;
  // Built with the 3D stage by start().
  private explorer!: ExplorerControl;
  private quests!: QuestControl;
  private timeline!: TimelineControl;
  private photo!: PhotoControl;
  private session!: SessionControl;
  /** Panels docked along the bottom edge; the side columns end above the tallest one. */
  private readonly docked = new Set<HTMLElement>();
  private readonly dockObserver = new ResizeObserver(() => {
    this.updateDock();
  });
  /** The map and the panels along its edges; the city centres between them. */
  private readonly sideObserver = new ResizeObserver(() => {
    this.updateViewInsets();
  });
  /** What the status card shows for a failed download, while it shows that. */
  private loadErrorPresenter: (() => void) | null = null;
  /** Embed mode (`?embed`): only the city, with a badge naming it and its data date. */
  private embed = false;
  /** The visitor took the camera in an embedded city: it stops turning by itself. */
  private embedTouched = false;
  private readonly embedBadge: HTMLAnchorElement;
  /** A camera view from a shared link, applied once the city stands. */
  private pendingView: CameraView | null = null;
  /** A refresh is checking GitHub or rebuilding the city. */
  private refreshing = false;
  private readonly insightsCache = new WeakMap<
    LoadedCity,
    { deps: readonly unknown[]; value: CityInsights }
  >();
  /** The browser took the WebGL context away; a status card says so until it returns. */
  private graphicsLost = false;
  private readonly root: HTMLElement;
  /** Increments per landing preview so a slow download cannot replace a newer one. */
  private landingToken = 0;
  private landingPhaseSet = false;
  /** Where closing the gallery returns to. */
  private galleryReturn = '#/';
  /** Redraw the current progress or error in another language without restarting its load. */
  private statusPresenter: (() => void) | null = null;
  private recording: AbortController | null = null;
  private readonly input: HTMLInputElement;
  private readonly preferences = loadPreferences();
  private readonly timeBar: TimeBar;
  private timeTravel: TimeTravel | null = null;
  private currentLoad: AbortController | null = null;
  private currentRoute: string | null = null;
  private cities: LoadedCity[] = [];

  private tour: {
    stops: { city: LoadedCity; stop: TourStop }[];
    index: number;
    bookmark: CameraBookmark;
    playing: boolean;
    timer: number | null;
    /** Reading time of the current stop (ms). */
    dwell: number;
  } | null = null;
  private readonly tourPanel = new TourPanel({
    step: (direction) => {
      this.stepTour(direction);
    },
    playPause: () => {
      this.toggleTourPlayback();
    },
    exit: () => {
      this.endTour(true);
    },
    jump: (index) => {
      this.jumpTour(index);
    },
  });

  constructor(root: HTMLElement) {
    this.root = root;
    this.welcome = new WelcomeCard({
      onScreening: (open) => {
        this.sceneRef?.setCovered(open || this.galleryPage.visible);
      },
      onSubmit: (value) => {
        const repo = parseRepoInput(value);
        if (!repo) return t('form.invalid');
        window.location.hash = formatRoute({ kind: 'repo', repo });
        return null;
      },
      onPreview: (entry) => {
        void this.showLandingCity(entry);
      },
    });
    this.insights = new InsightsPanel({
      onFocusBuilding: (path) => {
        const city = this.cities.length === 1 ? this.cities[0] : undefined;
        const building = city?.model.buildingByPath.get(path);
        if (!city?.instance || !building) return;
        if (compactLayout()) this.closeInsights();
        this.scene.select(city.instance, building);
      },
      onFocusDistrict: (path) => {
        const city = this.cities.length === 1 ? this.cities[0] : undefined;
        if (!city?.instance) return;
        if (compactLayout()) this.closeInsights();
        this.scene.focusDistrict(city.instance, path);
      },
      onClose: () => {
        this.closeInsights(true);
      },
    });
    this.client = new GitHubClient({ cache: this.cache });

    this.input = h('input', {
      class: 'text-input repo-input',
      id: 'repo-input',
      attrs: {
        type: 'text',
        autocomplete: 'off',
        autocapitalize: 'off',
        spellcheck: 'false',
        enterkeyhint: 'go',
        dir: 'auto',
      },
      i18nAttrs: { placeholder: 'form.placeholder' },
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
      onCompare: (moments) => {
        this.compareMomentsOnCity(moments);
      },
      onComparePlay: (from, to) => {
        this.timeTravel?.transitionBetween(from, to, reducedMotion() ? 0 : 4);
      },
    });

    this.galleryPage = new GalleryPage(() => {
      this.closeGallery();
    });

    // A real link from the start (the city's own address replaces it in embeds).
    this.embedBadge = h('a', {
      class: 'embed-badge',
      attrs: { href: './', target: '_blank', rel: 'noopener' },
    });
    this.embedBadge.hidden = true;
    const viewport = h('main', { class: 'viewport', id: 'viewport' });
    this.viewport = viewport;
    this.panelToggle = h('button', {
      class: 'sheet-handle',
      attrs: { type: 'button', 'aria-controls': 'panel-body', 'aria-expanded': 'true' },
      i18n: 'sheet.label',
      i18nAttrs: { title: 'sheet.toggle' },
      on: {
        click: () => {
          this.setPanelOpen(this.panel.dataset.open !== 'true');
        },
      },
    });
    this.panel = h(
      'aside',
      { class: 'side-panel', dataset: { open: 'true' } },
      this.panelToggle,
      h(
        'div',
        { class: 'panel-body', id: 'panel-body' },
        this.status.element,
        this.selection.element,
        this.summary.element,
        this.compareCard.element,
      ),
    );
    root.replaceChildren(
      h(
        'header',
        { class: 'topbar' },
        h(
          'h1',
          { class: 'brand' },
          h(
            'a',
            { class: 'brand-link', attrs: { href: '#/' } },
            h('span', { class: 'brand-mark', attrs: { 'aria-hidden': 'true' } }, icon('atlas', 22)),
            h('span', { text: 'Code City', attrs: { lang: 'en' } }),
            h('span', { class: 'brand-fa', text: 'شهر کد', attrs: { lang: 'fa' } }),
          ),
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
            i18n: 'form.label',
            attrs: { for: 'repo-input' },
          }),
          this.input,
          h('button', {
            class: 'button primary',
            i18n: 'form.submit',
            attrs: { type: 'submit' },
          }),
        ),
        h(
          'div',
          { class: 'topbar-actions' },
          h(
            'a',
            { class: 'button ghost', attrs: { href: '#/gallery' } },
            icon('gallery'),
            h('span', { i18n: 'gallery.button' }),
          ),
          h('button', {
            class: 'button ghost locale-button',
            i18n: 'locale.other',
            i18nAttrs: { title: 'locale.switch', lang: 'locale.otherCode' },
            attrs: { type: 'button' },
            on: {
              click: () => {
                void this.switchLocale();
              },
            },
          }),
          h('button', {
            class: 'button ghost',
            i18n: 'token.button',
            attrs: { type: 'button', 'aria-haspopup': 'dialog' },
            on: {
              click: () => {
                this.tokenDialog.open();
              },
            },
          }),
          h(
            'button',
            {
              class: 'button ghost icon-only',
              dataset: { coach: 'settings' },
              attrs: { type: 'button', 'aria-haspopup': 'dialog', 'aria-keyshortcuts': 'S' },
              i18nAttrs: { title: 'settings.button', 'aria-label': 'settings.button' },
              on: {
                click: () => {
                  this.openSettings();
                },
              },
            },
            icon('gear'),
          ),
          h('button', {
            class: 'button ghost help-button',
            text: '?',
            attrs: { type: 'button', 'aria-haspopup': 'dialog', 'aria-keyshortcuts': '?' },
            i18nAttrs: { title: 'shortcuts.button', 'aria-label': 'shortcuts.button' },
            on: {
              click: () => {
                this.help.open();
              },
            },
          }),
        ),
        this.rate.element,
      ),
      viewport,
      this.welcome.element,
      this.galleryPage.element,
      this.panel,
      this.insights.element,
      this.onboarding.element,
      this.timeBar.element,
      this.tourPanel.element,
      this.recordingBar.element,
      this.tokenDialog.element,
      this.compareDialog.element,
      this.cardDialog.element,
      this.help.element,
      this.settings.element,
      this.finder.element,
      this.embedBadge,
    );

    // Measure wrapped chrome instead of guessing its height (language, zoom, safe areas).
    // The observer reports the size, so writing one height does not force a layout to read the next.
    const chrome = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const key = entry.target === this.timeBar.element ? '--time-height' : '--topbar-height';
        const height =
          entry.borderBoxSize[0]?.blockSize ?? entry.target.getBoundingClientRect().height;
        root.style.setProperty(key, `${String(height)}px`);
      }
    });
    const header = root.querySelector('header');
    if (header instanceof HTMLElement) {
      // Toolbar commands use scene controllers. The landing form and its links
      // already work: start() will pick up their route when the renderer arrives.
      header.inert = true;
      chrome.observe(header);
    }
    chrome.observe(this.timeBar.element);
    this.dock(this.timeBar.element);
    this.dock(this.tourPanel.element);
    // Until start() builds the 3D stage, show what the address asks for: the
    // start screen's hero at once, or nothing for a city that is about to load.
    if (parseRoute(window.location.hash).kind === 'home') {
      this.welcome.show();
      this.panel.hidden = true;
      root.dataset.view = 'home';
    }
  }

  /**
   * The 3D stage and everything that works on it. Built by start(), after the
   * interface has painted: creating a WebGL context takes a while on slow devices.
   */
  private attachScene({ CityScene, PhotoControl, SessionControl }: typeof SceneRuntime): void {
    const root = this.root;
    this.sceneRef = new CityScene(this.viewport);
    const header = root.querySelector('header');
    for (const element of [this.viewport, this.panel, this.insights.element, header]) {
      if (element) this.sideObserver.observe(element);
    }
    this.explorer = new ExplorerControl({
      mount: (element) => {
        root.append(element);
        this.sideObserver.observe(element);
      },
      scene: this.scene,
      target: () => this.explorerTarget(),
      onToggle: (open, restoreFocus) => {
        this.summary.setActionExpanded('architecture', open, this.explorer.elementId);
        if (open) {
          this.clearLoadError();
          if (this.tour) this.endTour(false);
          this.closeInsights();
          if (compactLayout()) {
            this.setPanelOpen(false);
            this.quests.close();
          }
        } else if (restoreFocus) {
          this.summary.focusAction('architecture');
        }
      },
      compact: compactLayout,
      onLoadError: (error) => {
        this.showLoadError(error);
      },
    });
    this.quests = new QuestControl({
      mount: (element) => {
        root.append(element);
        this.dock(element);
      },
      scene: this.scene,
      target: () => this.questTarget(),
      onToggle: (open, restoreFocus) => {
        this.summary.setActionExpanded('quests', open, this.quests.elementId);
        if (open) {
          this.clearLoadError();
          if (this.tour) this.endTour(false);
          this.timeline.close();
          if (compactLayout()) {
            this.setPanelOpen(false);
            this.closeInsights();
            this.explorer.close();
          }
        } else if (restoreFocus) {
          this.summary.focusAction('quests');
        }
      },
      onLoadError: (error) => {
        this.showLoadError(error);
      },
    });
    this.timeline = new TimelineControl({
      mount: (element) => {
        root.append(element);
        this.dock(element);
      },
      scene: this.scene,
      target: () => this.timelineTarget(),
      onToggle: (open, restoreFocus) => {
        this.summary.setActionExpanded('timeline', open, this.timeline.elementId);
        if (open) {
          this.clearLoadError();
          if (this.tour) this.endTour(false);
          // Both live along the bottom edge.
          this.quests.close();
          if (compactLayout()) {
            this.setPanelOpen(false);
            this.closeInsights();
            this.explorer.close();
          }
        } else if (restoreFocus) {
          this.summary.focusAction('timeline');
        }
      },
      onLoadError: (error) => {
        this.showLoadError(error);
      },
    });
    this.photo = new PhotoControl({
      root,
      scene: this.scene,
      target: () => {
        const city = this.insightsCity();
        if (!city?.instance) return null;
        return { repo: city.data.info.fullName, date: dataDate(city), instance: city.instance };
      },
      look: () => this.preferences.look,
      onToggle: (open) => {
        this.summary.setActionExpanded('photo', open, 'photo-bar');
        if (!open) {
          this.summary.focusAction('photo');
          return;
        }
        this.clearLoadError();
        if (this.tour) this.endTour(false);
        this.closeInsights();
        this.explorer.close();
        this.quests.close();
        this.timeline.close();
        this.onboarding.stop();
        this.selection.hide();
        this.scene.select(null, null);
      },
      shareHash: () => this.shareHash(),
      showImage: (blob, fileName, repo) => {
        this.cardDialog.openImage(blob, fileName, t('photo.alt', { repo }), t('photo.title'));
      },
      onLoadError: (error) => {
        this.showLoadError(error);
      },
    });
    this.session = new SessionControl({
      mount: (card) => {
        this.selection.element.after(card);
      },
      overlay: (banner) => {
        root.append(banner);
      },
      scene: this.scene,
      city: () => this.sessionCity(),
      selected: () => this.selectedFile(),
      shareHash: () => this.shareHash(),
      showFile: (path) => {
        this.showFile(path);
      },
      onChange: (active) => {
        if (active) this.clearLoadError();
        this.summary.setActionExpanded('together', active, 'session-card');
      },
      reveal: () => {
        this.setPanelOpen(true);
      },
      onLoadError: (error) => {
        this.showLoadError(error);
      },
    });
    this.scene.stage.controls.addEventListener('start', () => {
      this.pauseTour();
      if (this.embed) {
        this.embedTouched = true;
        this.scene.stage.controls.autoRotate = false;
      }
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.pauseTour();
    });
    this.scene.onSelect = (instance, building) => {
      if (this.tour) this.endTour(false, false);
      this.showSelection(this.cityOf(instance), building);
      this.explorer.reveal(building?.fileCount === 1 ? building.path : null);
      this.quests.check(building?.fileCount === 1 ? building.path : null);
      // Picking a building means looking around on one's own.
      if (building) this.session.stopFollowing();
      this.session.selectionChanged();
    };
    this.scene.stage.onContextChange((available) => {
      if (available) {
        if (this.graphicsLost) this.hideStatus();
        this.graphicsLost = false;
        this.scene.refresh();
        return;
      }
      this.graphicsLost = true;
      this.showStatusError(() => {
        this.status.showError(
          {
            kind: 'graphics-lost',
            title: t('webgl.lost.title'),
            body: t('webgl.lost.body'),
            hints: [],
          },
          () => {
            window.location.reload();
          },
        );
      });
    });
    this.scene.setRoadsVisible(this.preferences.roads);
    this.scene.setLifeEffects(this.preferences.life);
    setMotionMode(this.preferences.look.motion);
    this.scene.setLook(this.preferences.look);
  }

  /** The 3D scene (built by start()). Exposed for debugging and tests. */
  get scene(): CityScene {
    if (!this.sceneRef) throw new Error('The 3D scene is built by start()');
    return this.sceneRef;
  }

  /** Build the 3D stage and follow the address. Throws WebGLUnavailableError without WebGL 2. */
  start(runtime: typeof SceneRuntime): void {
    this.attachScene(runtime);
    const header = this.root.querySelector('header');
    if (header) header.inert = false;
    this.client.onRateLimitChange((info) => {
      this.rate.update(info, this.client.hasToken);
    });
    window.addEventListener('hashchange', () => {
      this.applyRoute();
    });
    window.addEventListener('keydown', (event) => {
      this.handleKey(event);
    });
    // Home and gallery stay entirely on this origin. Live responses carry quota headers.
    this.gallery.loadIndex().then(
      (index) => {
        this.welcome.setGallery(index.repos);
        const current = this.welcome.current;
        if (this.welcome.visible && current && this.cities.length === 0)
          void this.showLandingCity(current);
      },
      () => {
        // Without the index the welcome card simply offers no examples.
      },
    );
    this.applyRoute();
  }

  private handleKey(event: KeyboardEvent): void {
    if (event.isComposing || event.defaultPrevented) return;
    const target = event.target instanceof HTMLElement ? event.target : null;
    const action = shortcutFor({
      key: event.key,
      code: event.code,
      shiftKey: event.shiftKey,
      ctrlKey: event.ctrlKey,
      altKey: event.altKey,
      metaKey: event.metaKey,
      typing:
        !!target?.matches('input:not([type=range]), textarea, select') ||
        target?.isContentEditable === true,
      onControl: !!target?.closest('a, button, input, textarea, select, summary'),
      dialogOpen: document.querySelector('dialog[open]') !== null,
    });
    if (!action) return;
    // An embedded city only answers camera keys.
    if (
      this.embed &&
      ![
        'orbit-left',
        'orbit-right',
        'tilt-up',
        'tilt-down',
        'zoom-in',
        'zoom-out',
        'reset',
        'escape',
      ].includes(action)
    )
      return;
    if (this.recording) {
      if (action === 'escape') this.recording.abort();
      return;
    }
    if (
      event.repeat &&
      !['orbit-left', 'orbit-right', 'tilt-up', 'tilt-down', 'zoom-in', 'zoom-out'].includes(action)
    )
      return;
    if (
      (this.galleryPage.visible || this.welcome.visible) &&
      !['gallery', 'escape', 'search', 'help', 'language'].includes(action)
    )
      return;
    if (
      this.tour &&
      ['orbit-left', 'orbit-right', 'tilt-up', 'tilt-down', 'zoom-in', 'zoom-out', 'help'].includes(
        action,
      )
    )
      this.pauseTour();
    if (
      [
        'orbit-left',
        'orbit-right',
        'tilt-up',
        'tilt-down',
        'zoom-in',
        'zoom-out',
        'reset',
      ].includes(action)
    )
      this.session.stopFollowing();
    if (
      this.tour &&
      ['reset', 'time', 'find', 'architecture', 'quests', 'timeline', 'photo'].includes(action)
    )
      this.endTour(false);
    const [city] = this.cities;
    switch (action) {
      case 'search':
        this.input.focus();
        this.input.select();
        break;
      case 'escape':
        if (this.photo.open) this.photo.close();
        else if (this.tour) this.endTour(true);
        else if (this.galleryPage.visible) this.closeGallery();
        else if (target === this.input) this.scene.stage.renderer.domElement.focus();
        // The first Escape clears the selection, the next ones close open panels.
        else if (!this.selection.element.hidden) this.scene.select(null, null);
        else if (!this.closePanelOnTop()) this.scene.select(null, null);
        break;
      case 'gallery':
        if (this.galleryPage.visible) this.closeGallery();
        else window.location.hash = '#/gallery';
        break;
      case 'language':
        void this.switchLocale();
        break;
      case 'tour':
        if (this.tour) this.endTour(true);
        else this.startTour();
        break;
      case 'find':
        this.findBuilding();
        break;
      case 'insights':
        if (!city) return;
        this.toggleInsights();
        break;
      case 'architecture':
        if (!city) return;
        this.leaveTimeTravel();
        this.explorer.toggle();
        break;
      case 'quests':
        if (!city) return;
        this.leaveTimeTravel();
        this.quests.toggle();
        break;
      case 'timeline':
        if (!city) return;
        this.leaveTimeTravel();
        this.timeline.toggle();
        break;
      case 'photo':
        if (!city) return;
        this.leaveTimeTravel();
        this.photo.toggle();
        break;
      case 'together':
        if (!city) return;
        this.session.toggle();
        break;
      case 'settings':
        this.openSettings();
        break;
      case 'help':
        this.help.open();
        break;
      case 'reset':
        this.scene.resetCamera();
        break;
      case 'orbit-left':
        this.scene.rig.nudge(-0.12, 0);
        break;
      case 'orbit-right':
        this.scene.rig.nudge(0.12, 0);
        break;
      case 'tilt-up':
        this.scene.rig.nudge(0, -0.08);
        break;
      case 'tilt-down':
        this.scene.rig.nudge(0, 0.08);
        break;
      case 'zoom-in':
        this.scene.rig.nudge(0, 0, 0.88);
        break;
      case 'zoom-out':
        this.scene.rig.nudge(0, 0, 1 / 0.88);
        break;
      case 'time':
        if (this.timeTravel) this.exitTimeTravel();
        else void this.startTimeTravel();
        break;
      case 'play':
        if (this.tour) this.toggleTourPlayback();
        else if (this.timeTravel) this.timeTravel.togglePlay();
        else return;
        break;
      case 'step-back':
      case 'step-forward':
        if (this.tour) this.stepTour(action === 'step-back' ? -1 : 1);
        else if (this.timeTravel) this.timeTravel.step(action === 'step-back' ? -1 : 1);
        else return;
        break;
      case 'roads':
      case 'life':
      case 'height':
        if (!city) return;
        if (action === 'roads') {
          this.preferences.roads = !this.preferences.roads;
          this.scene.setRoadsVisible(this.preferences.roads);
        } else if (action === 'life') {
          this.preferences.life = !this.preferences.life;
          this.scene.setLifeEffects(this.preferences.life);
        } else {
          const index = HEIGHT_SCALES.indexOf(this.preferences.heightScale);
          this.setHeightScale(HEIGHT_SCALES[(index + 1) % HEIGHT_SCALES.length] ?? 'sqrt');
        }
        if (action !== 'height') savePreferences(this.preferences);
        if (this.cities.length === 1) this.showSummary(city);
        break;
    }
    event.preventDefault();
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
      galleryAvailable: true,
    };
  }

  private cityOf(instance: CityInstance | null): LoadedCity | null {
    return this.cities.find((city) => city.instance === instance) ?? null;
  }

  private applyRoute(): void {
    const route = parseRoute(window.location.hash);
    this.setEmbed(
      isEmbed(window.location.hash) &&
        (route.kind === 'repo' ||
          route.kind === 'compare' ||
          (route.kind === 'gallery' && route.repo !== null)),
    );
    // A shared session stays in the address wherever the explorer goes (embeds have none).
    if (!this.embed) this.session.routeChanged();
    if (this.tour) this.endTour(false);
    if (route.kind === 'gallery' && route.repo === null) {
      this.openGallery();
      return;
    }
    if (this.galleryPage.visible) {
      this.panel.hidden = false;
      this.scene.stage.renderer.domElement.inert = false;
      this.galleryPage.hide();
      this.updateTitle();
    }
    this.galleryReturn = window.location.hash || '#/';
    if (route.kind === 'home') {
      this.showHome();
      return;
    }
    this.panel.hidden = false;
    this.scene.setCovered(false);
    this.scene.setShowcase(false);
    this.landingToken++;
    this.root.dataset.view = 'explore';
    const key = routeKey(route);
    if (key === this.currentRoute) {
      return;
    }
    this.currentRoute = key;
    this.pendingView = parseView(window.location.hash);
    this.welcome.hide();
    switch (route.kind) {
      case 'repo':
        this.input.value = formatRepo(route.repo);
        void this.loadCities([route.repo]);
        break;
      case 'compare':
        this.input.value = formatRepo(route.left);
        void this.loadCities([route.left, route.right]);
        break;
      case 'gallery':
        if (route.repo) {
          this.input.value = formatRepo(route.repo);
          void this.loadGalleryCity(route.repo, route.tour === true && !this.embed);
        }
        break;
    }
  }

  private setPanelOpen(open: boolean): void {
    this.panel.dataset.open = String(open);
    this.panelToggle.setAttribute('aria-expanded', String(open));
  }

  private openSettings(): void {
    const { look, heightScale, roads, life } = this.preferences;
    this.settings.open({ look, heightScale, roads, life }, (next) => {
      this.applySettings(next);
    });
  }

  /** Apply settings live; density needs the cities rebuilt with a new building budget. */
  private applySettings(next: SettingsState): void {
    const before = this.preferences;
    const rebuild = before.look.density !== next.look.density;
    if (before.heightScale !== next.heightScale) this.setHeightScale(next.heightScale);
    if (before.roads !== next.roads) this.scene.setRoadsVisible(next.roads);
    if (before.life !== next.life) this.scene.setLifeEffects(next.life);
    this.preferences.look = next.look;
    this.preferences.roads = next.roads;
    this.preferences.life = next.life;
    savePreferences(this.preferences);
    setMotionMode(next.look.motion);
    this.scene.setLook(next.look);
    if (rebuild) {
      this.rebuildCities();
    } else if (this.cities.length === 1 && this.cities[0]) {
      this.showSummary(this.cities[0]);
    }
  }

  /** Rebuild every city on stage with the current building budget. */
  private rebuildCities(): void {
    if (this.cities.length === 0) return;
    if (this.tour) this.endTour(false);
    this.exitTimeTravel(false);
    for (const city of this.cities) {
      city.model = buildCityModel(city.data.ref, [...city.data.tree.files, ...city.ghosts], {
        maxBuildings: maxBuildingsForDevice(this.preferences.look.density),
      });
    }
    this.selection.hide();
    if (this.cities.length > 1) this.presentCompare();
    else if (this.cities[0]) this.presentCity(this.cities[0]);
    this.cityUpdated();
  }

  /** The start screen: the demo skyline and the welcome card. */
  private showHome(): void {
    this.currentLoad?.abort();
    this.currentLoad = null;
    this.currentRoute = null;
    this.exitTimeTravel(false);
    if (this.cities.length > 0) {
      this.cities = [];
      this.scene.clearCity();
      this.updateWeather();
    }
    this.summary.hide();
    this.closeInsights();
    this.explorer.close();
    this.quests.close();
    this.timeline.close();
    this.onboarding.stop();
    this.compareCard.hide();
    this.selection.hide();
    this.hideStatus();
    this.input.value = '';
    this.welcome.show();
    this.panel.hidden = true;
    this.root.dataset.view = 'home';
    this.scene.setCovered(false);
    this.setPanelOpen(true);
    this.updateTitle();
    this.session.cityChanged();
    const current = this.welcome.current;
    if (current) void this.showLandingCity(current);
  }

  /** A gallery city turning slowly behind the start screen (no GitHub requests). */
  private async showLandingCity(entry: GalleryEntry): Promise<void> {
    const repo = parseRepoInput(entry.fullName);
    if (!repo) return;
    const token = ++this.landingToken;
    try {
      const restored = await this.gallery.loadCity(repo);
      if (token !== this.landingToken || !this.welcome.visible || this.cities.length > 0) return;
      const model = buildCityModel(
        restored.data.ref,
        [...restored.data.tree.files, ...restored.ghosts],
        {
          maxBuildings: maxBuildingsForDevice(this.preferences.look.density),
        },
      );
      const analysis = restored.analysis;
      if (analysis && !analysis.failed) applyExactLines(model, analysis.lines);
      const instance = this.scene.showCity(
        model,
        this.layoutOf(model),
        this.preferences.heightScale,
      );
      instance.setAge(restored.age);
      if (restored.activity) instance.setActivity(restored.activity);
      if (analysis && !analysis.failed) {
        instance.setDependencies(graphFromEdges(model, analysis.edges));
      }
      this.scene.setWeather(weatherFor(restored.ci?.state ?? 'none'));
      this.scene.setShowcase(true);
      this.composeLandingView();
      if (!this.landingPhaseSet) {
        this.landingPhaseSet = true;
        this.scene.setDayPhase(0.565);
      }
    } catch {
      // The hero still works without its background city.
    }
  }

  /** Show the gallery over whatever is on stage. */
  private openGallery(): void {
    this.panel.hidden = true;
    this.closeInsights();
    this.explorer.close();
    this.quests.close();
    this.timeline.close();
    this.onboarding.stop();
    this.scene.setCovered(true);
    this.welcome.hide();
    this.galleryPage.open();
    this.updateTitle();
    this.gallery.loadIndex().then(
      (index) => {
        this.galleryPage.showIndex(index);
      },
      () => {
        this.galleryPage.showError(() => {
          this.openGallery();
        });
      },
    );
  }

  private closeGallery(): void {
    window.location.hash = this.galleryReturn;
  }

  /** Open a precomputed city from the gallery: no GitHub API requests at all. */
  private async loadGalleryCity(ref: RepoRef, enterTour = false): Promise<void> {
    this.currentLoad?.abort();
    this.exitTimeTravel(false);
    const controller = new AbortController();
    const { signal } = controller;
    const cancelled = (): boolean => signal.aborted;
    this.currentLoad = controller;
    this.selection.hide();
    this.showProgress(() => t('gallery.city.loading', { repo: formatRepo(ref) }));
    try {
      const restored = await this.gallery.loadCity(ref, signal);
      if (cancelled()) {
        return;
      }
      const city = this.prepareCity(restored.data, {
        ghosts: restored.ghosts,
        age: restored.age,
        snapshotDate: restored.createdAt,
      });
      city.activity = restored.activity;
      city.analysis = restored.analysis;
      city.ci = restored.ci ?? NO_CI;
      city.history = restored.history;
      const sampled = restored.activity?.sampledCommits ?? null;
      city.notes.activity =
        sampled === null ? NO_NOTE : () => t('load.activityDone', { count: sampled });
      city.notes.requests = () => this.snapshotNote(city);
      city.notes.life = () => this.lifeNote(city);
      this.replaceCities([city]);
      this.presentCity(city);
      this.hideStatus();
      this.updateTitle();
      this.cityUpdated();
      if (enterTour) this.startTour();
      else this.startOnboarding(false);
    } catch (error) {
      if (cancelled()) {
        return;
      }
      this.currentRoute = null;
      if (error instanceof NotInGalleryError) {
        this.showStatusError(() => {
          this.status.showError(
            {
              kind: 'gallery-missing',
              title: t('gallery.missing.title'),
              body: t('gallery.missing.body', { repo: formatRepo(ref) }),
              hints: [],
            },
            undefined,
            [
              { label: t('gallery.city.live'), href: formatRoute({ kind: 'repo', repo: ref }) },
              { label: t('gallery.button'), href: formatRoute({ kind: 'gallery', repo: null }) },
            ],
          );
        });
        return;
      }
      this.showStatusError(() => {
        this.status.showError(
          {
            kind: 'gallery-unavailable',
            title: t('gallery.unavailable.title'),
            body: t('gallery.unavailable'),
            hints: [],
          },
          () => {
            void this.loadGalleryCity(ref, enterTour);
          },
        );
      });
    }
  }

  private showProgress(message: Note): void {
    this.setPanelOpen(true);
    this.statusPresenter = () => {
      this.status.showProgress(message());
    };
    this.statusPresenter();
    this.revealStatus();
  }

  private showStatusError(render: () => void): void {
    this.panel.hidden = this.galleryPage.visible;
    this.setPanelOpen(true);
    this.statusPresenter = render;
    render();
    this.revealStatus();
  }

  /** A feature's code did not download (a dropped connection, a new deployment). */
  private showLoadError(error: unknown): void {
    console.warn('Code City: a part of the app could not be loaded.', error);
    const render = (): void => {
      this.status.showError({
        kind: 'download',
        title: t('error.download.title'),
        body: t('error.download.body'),
        hints: [t('error.download.hint')],
      });
    };
    this.loadErrorPresenter = render;
    this.showStatusError(render);
  }

  /** Trying again clears a failed-download message (a new one appears if it fails again). */
  private clearLoadError(): void {
    if (this.loadErrorPresenter && this.statusPresenter === this.loadErrorPresenter) {
      this.hideStatus();
    }
    this.loadErrorPresenter = null;
  }

  /** Code loaded on first use, or null (with a message) when it could not be downloaded. */
  private async loadFeature<T>(load: () => Promise<T>): Promise<T | null> {
    this.clearLoadError();
    try {
      return await load();
    } catch (error) {
      this.showLoadError(error);
      return null;
    }
  }

  /** The status card leads the side panel: scroll back to it, however far down it was. */
  private revealStatus(): void {
    this.panel.scrollTop = 0;
    const body = this.panel.querySelector('.panel-body');
    if (body) body.scrollTop = 0;
  }

  private hideStatus(): void {
    this.statusPresenter = null;
    this.status.hide();
  }

  /** The tab title follows what is on screen (and the language). */
  private updateTitle(): void {
    const [left, right] = this.cities;
    const name =
      left && right
        ? t('a11y.compare', { left: left.data.info.fullName, right: right.data.info.fullName })
        : left
          ? t('a11y.city', { repo: left.data.info.fullName, files: left.model.buildings.length })
          : t('a11y.home');
    const canvas = this.scene.stage.renderer.domElement;
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', name);
    if (this.galleryPage.visible) {
      document.title = `${t('gallery.title')} · ${t('app.name')}`;
    } else if (this.cities.length > 0) {
      const names = this.cities.map((city) => city.data.info.fullName).join(' vs ');
      document.title = `${names} · ${t('app.name')}`;
    } else {
      document.title = HOME_TITLE;
    }
  }

  /** Switch between English and Persian in place: no reload, the token and the city stay. */
  /** The other language: its strings load on first use (a moment's wait), then everything relabels. */
  private async switchLocale(): Promise<void> {
    const next: Locale = getLocale() === 'fa' ? 'en' : 'fa';
    try {
      await loadLocale(next);
    } catch {
      return; // Offline and never loaded: stay in the current language.
    }
    if (getLocale() === next) return;
    useLocale(next);
    this.preferences.locale = next;
    savePreferences(this.preferences);
    relabel(document.body);
    this.rate.refresh();
    this.welcome.refresh();
    this.settings.refresh();
    this.timeBar.refresh();
    this.onboarding.refresh();
    this.showTourStop(false);
    this.galleryPage.refresh();
    this.statusPresenter?.();
    const [first] = this.cities;
    if (this.cities.length > 1) {
      this.refreshCompareCard();
    } else if (first) {
      this.showSummary(first);
    }
    const selected = this.cities.find((city) => city.instance?.selectedBuilding);
    if (selected) {
      this.showSelection(selected, selected.instance?.selectedBuilding ?? null);
    }
    this.explorer.refresh();
    this.quests.refresh();
    this.timeline.refresh();
    this.session.refresh();
    this.updateEmbedBadge();
    this.updateTitle();
    // The panels changed sides with the reading direction (no resize to observe).
    this.updateViewInsets();
  }

  /** "Gallery snapshot of <date>" for a frozen city ('' for live ones). */
  private snapshotNote(city: LoadedCity): string {
    if (city.snapshotDate === null) {
      return '';
    }
    const time = Date.parse(city.snapshotDate);
    return t('gallery.city.note', {
      date: Number.isNaN(time) ? city.snapshotDate : formatDate(time),
    });
  }

  private submit(): void {
    const ref = parseRepoInput(this.input.value);
    if (!ref) {
      const input = this.input.value;
      this.showStatusError(() => {
        this.status.showError(describeError(new InvalidInputError(input), this.errorContext()));
      });
      this.input.focus();
      return;
    }
    const hash = formatRoute({ kind: 'repo', repo: ref });
    if (window.location.hash === hash) {
      this.currentRoute = null;
      this.applyRoute();
    } else {
      window.location.hash = hash;
    }
  }

  private setHeightScale(scale: HeightScale): void {
    this.preferences.heightScale = scale;
    savePreferences(this.preferences);
    this.scene.setHeightScale(scale);
  }

  /** Load one city, or two side by side, and enrich them in the background. */
  private async loadCities(
    refs: readonly RepoRef[],
    refresh?: { readonly earlierLines: ReadonlyMap<string, number> },
  ): Promise<void> {
    this.currentLoad?.abort();
    this.exitTimeTravel(false);
    const controller = new AbortController();
    const { signal } = controller;
    // A function call is not narrowed by TypeScript, so checks after each await stay honest.
    const cancelled = (): boolean => signal.aborted;
    this.currentLoad = controller;
    this.selection.hide();
    const compare = refs.length > 1;
    const requestsBefore = this.client.networkRequests;
    try {
      const loaded: RepoData[] = [];
      for (const [index, ref] of refs.entries()) {
        const data = await loadRepository(this.client, ref, {
          signal,
          onStep: (step) => {
            if (cancelled()) return;
            this.showProgress(() => {
              const steps = Object.keys(STEP_MESSAGES);
              const message = joinList([
                t('load.step', { current: steps.indexOf(step) + 1, total: steps.length }),
                t(STEP_MESSAGES[step]),
              ]);
              return compare
                ? t('compare.loading', {
                    repo: formatRepo(ref),
                    current: index + 1,
                    total: refs.length,
                    step: message,
                  })
                : message;
            });
          },
        });
        if (cancelled()) {
          return;
        }
        loaded.push(data);
      }

      this.replaceCities(loaded.map((data) => this.prepareCity(data)));
      if (compare) {
        this.presentCompare();
      } else if (this.cities[0]) {
        this.presentCity(this.cities[0]);
        if (refresh) this.animateRefresh(this.cities[0], refresh.earlierLines);
      }
      this.hideStatus();
      this.updateTitle();
      this.startOnboarding(false);

      await Promise.all(this.cities.map((city) => this.enrichCity(city, signal, compare)));
      if (!cancelled()) {
        const requests = this.client.networkRequests - requestsBefore;
        const note: Note = () =>
          requests === 0 ? t('load.cached') : tn('summary.requests', requests);
        for (const city of this.cities) {
          city.notes.requests = note;
        }
        this.cityUpdated();
      }
    } catch (error) {
      if (cancelled()) {
        return;
      }
      this.currentRoute = null;
      if (this.cities.length === 0) {
        this.summary.hide();
        this.compareCard.hide();
      }
      this.showStatusError(() => {
        const described = describeError(error, this.errorContext());
        this.status.showError(
          described,
          () => {
            void this.loadCities(refs);
          },
          described.kind === 'rate-limited'
            ? [{ label: t('gallery.browse'), href: formatRoute({ kind: 'gallery', repo: null }) }]
            : [],
        );
      });
    }
  }

  /**
   * Build the model (today's files plus ghosts of files deleted this year)
   * and age data; gallery snapshots bring both precomputed.
   */
  private prepareCity(
    data: RepoData,
    frozen?: { ghosts: readonly TreeFile[]; age: AgeInfo; snapshotDate: string },
  ): LoadedCity {
    // Files that existed a year ago but not any more get lots too: they become ruins.
    const ghosts = frozen?.ghosts ?? deletedSinceProbe(data.tree.files, data.probe);
    const model = measure('codecity:model', () =>
      buildCityModel(data.ref, [...data.tree.files, ...ghosts], {
        maxBuildings: maxBuildingsForDevice(this.preferences.look.density),
      }),
    );
    const base: Note[] = [];
    if (data.stale) base.push(() => t('load.stale'));
    if (data.tree.truncated) {
      base.push(() => t('load.truncated'));
    }
    const city: LoadedCity = {
      data,
      model,
      ghosts,
      activity: null,
      analysis: null,
      history: null,
      ci: null,
      instance: null,
      age: frozen?.age ?? compareWithProbe(data.tree.files, data.probe),
      snapshotDate: frozen?.snapshotDate ?? null,
      loadedAt: Date.now(),
      notes: {
        base,
        activity: () => t('load.activity'),
        analysis: () => t('load.analysis', { done: 0, total: '…' }),
        life: NO_NOTE,
        requests: NO_NOTE,
        time: null,
      },
    };
    // The building budget can change later (density setting): read it when shown.
    base.push(() =>
      city.model.aggregatedFiles > 0 ? t('city.blocks', { count: city.model.aggregatedFiles }) : '',
    );
    return city;
  }

  private layoutOf(model: CityModel): CityLayout {
    return measure('codecity:layout', () =>
      layoutCity(model.tree, model.buildings.length, {
        ...DEFAULT_LAYOUT,
        footprint: (index) => model.buildings[index]?.footprint ?? 1,
      }),
    );
  }

  /** Re-apply everything already known about a city to its (new) instance. */
  private applyKnown(city: LoadedCity): void {
    const instance = city.instance;
    if (!instance) {
      return;
    }
    instance.setAge(city.age);
    if (city.activity) {
      instance.setActivity(city.activity);
    }
    if (city.analysis) {
      city.notes.analysis = this.applyAnalysis(city);
    }
  }

  /** Single-city mode: one city with the full summary card. */
  private presentCity(city: LoadedCity): void {
    this.photo.close();
    this.explorer.close();
    this.quests.close();
    this.timeline.close();
    this.setPanelOpen(false);
    this.compareCard.hide();
    // Panels just closed: frame the city for the space they leave free.
    this.updateViewInsets();
    const layout = this.layoutOf(city.model);
    city.instance = measure('codecity:scene', () =>
      this.scene.showCity(city.model, layout, this.preferences.heightScale),
    );
    this.applyKnown(city);
    this.updateWeather();
    this.showSummary(city);
    // A shared link can carry the exact camera view it was made from.
    const view = this.pendingView;
    if (view) {
      this.pendingView = null;
      this.scene.rig.goToView(view, false);
    }
    this.session.cityChanged();
    this.updateEmbedBadge();
  }

  /** The summary card of a single city (redrawn when the language changes). */
  private showSummary(city: LoadedCity): void {
    this.summary.show({
      snapshotDate: city.snapshotDate,
      data: city.data,
      model: city.model,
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
          title:
            city.snapshotDate === null
              ? t('time.hint', {
                  count: historyCost(
                    planHistorySamples(this.client.rateLimit, this.client.hasToken),
                  ),
                })
              : t('time.hintGallery'),
          onClick: () => {
            void this.startTimeTravel();
          },
        },
        ...this.cityActions(),
        {
          id: 'insights',
          label: t('insights.button'),
          title: t('insights.buttonTitle'),
          onClick: () => {
            this.toggleInsights();
          },
        },
        {
          id: 'architecture',
          label: t('arch.button'),
          title: t('arch.buttonTitle'),
          onClick: () => {
            this.leaveTimeTravel();
            this.explorer.toggle();
          },
        },
        {
          id: 'quests',
          label: t('quest.button'),
          title: t('quest.buttonTitle'),
          onClick: () => {
            this.leaveTimeTravel();
            this.quests.toggle();
          },
        },
        {
          id: 'timeline',
          label: t('timeline.button'),
          title: t('timeline.buttonTitle'),
          onClick: () => {
            this.leaveTimeTravel();
            this.timeline.toggle();
          },
        },
        {
          id: 'photo',
          label: t('photo.button'),
          title: t('photo.buttonTitle'),
          onClick: () => {
            this.leaveTimeTravel();
            void this.photo.show();
          },
        },
        {
          id: 'together',
          label: t('together.button'),
          title: t('together.buttonTitle'),
          onClick: () => {
            this.session.toggle();
          },
        },
        ...(city.snapshotDate === null
          ? [
              {
                id: 'refresh',
                label: t('refresh.button'),
                title: t('refresh.buttonTitle'),
                onClick: () => {
                  void this.refreshCity();
                },
              },
            ]
          : []),
        {
          id: 'compare',
          label: t('compare.button'),
          title: t('compare.title'),
          onClick: () => {
            this.compareDialog.open((other) => {
              window.location.hash = formatRoute({
                kind: 'compare',
                left: city.data.ref,
                right: other,
              });
            });
          },
        },
        ...(city.snapshotDate === null
          ? []
          : [
              {
                id: 'live',
                label: t('gallery.city.live'),
                title: t('gallery.city.liveTitle'),
                onClick: () => {
                  window.location.hash = formatRoute({ kind: 'repo', repo: city.data.ref });
                },
              },
            ]),
      ],
    });
    this.summary.setCi(city.ci);
    this.summary.setActionExpanded('insights', this.insightsOpen, this.insights.element.id);
    this.summary.setActionExpanded('architecture', this.explorer.open, this.explorer.elementId);
    this.summary.setActionExpanded('quests', this.quests.open, this.quests.elementId);
    this.summary.setActionExpanded('timeline', this.timeline.open, this.timeline.elementId);
    this.summary.setActionExpanded('together', this.session.active, 'session-card');
    this.refreshNotes(city);
    this.refreshInsights();
  }

  /** The interface, explained once: on the first city, or again from the help dialog. */
  private startOnboarding(replay: boolean): void {
    if (
      this.embed ||
      this.cities.length !== 1 ||
      this.tour ||
      this.timeTravel ||
      this.galleryPage.visible
    )
      return;
    if (!replay && onboardingDone(browserStorage())) return;
    window.setTimeout(() => {
      if (this.cities.length === 1 && !this.tour && !this.galleryPage.visible) {
        this.onboarding.start(this.coachSteps());
      }
    }, 400);
  }

  private coachSteps(): CoachStep[] {
    // On phones the city's controls live in the Details sheet: open it so the
    // control being explained is on screen.
    const action = (id: string) => (): HTMLElement | null => {
      if (compactLayout()) this.setPanelOpen(true);
      return this.panel.querySelector<HTMLElement>(`[data-action="${id}"]`);
    };
    return [
      { target: () => null, title: 'coach.city.title', body: 'coach.city.body' },
      { target: action('insights'), title: 'coach.insights.title', body: 'coach.insights.body' },
      {
        target: action('architecture'),
        title: 'coach.architecture.title',
        body: 'coach.architecture.body',
      },
      { target: action('tour'), title: 'coach.tour.title', body: 'coach.tour.body' },
      { target: action('card'), title: 'coach.share.title', body: 'coach.share.body' },
      {
        target: () => this.root.querySelector<HTMLElement>('[data-coach="settings"]'),
        title: 'coach.settings.title',
        body: 'coach.settings.body',
      },
    ];
  }

  /**
   * Centre the city in the part of the map the panels leave free: the side
   * panel, insights and the explorer stand along the sides (along the bottom
   * on phones, as sheets); the toolbar and docked panels lie along the top
   * and bottom. Not on the start screen, in embeds, in photo mode or while a
   * video is recorded: those show the whole canvas.
   */
  private composeLandingView(): void {
    const wide = window.innerWidth >= 900 || window.innerWidth > window.innerHeight;
    const rtl = document.documentElement.dir === 'rtl';
    this.sceneRef?.stage.setViewShift(wide ? (rtl ? -0.19 : 0.19) : 0, wide ? 0 : 0.15);
  }

  private updateViewInsets(animate = true): void {
    const scene = this.sceneRef;
    if (!scene) return;
    const whole =
      this.embed ||
      this.recording !== null ||
      this.root.dataset.photo === 'on' ||
      this.welcome.visible;
    if (whole) {
      if (this.welcome.visible) this.composeLandingView();
      scene.setViewInsets(NO_INSETS, animate);
      return;
    }
    const measure = (element: Element | null): DOMRect[] =>
      element instanceof HTMLElement && element.isConnected && !element.hidden
        ? [element.getBoundingClientRect()]
        : [];
    const panels = [
      this.panel,
      this.insights.element,
      this.root.querySelector('.explorer-panel'),
    ].flatMap(measure);
    const bars = [this.root.querySelector('header'), ...this.docked].flatMap(measure);
    const compact = compactLayout();
    scene.setViewInsets(
      panelInsets(
        this.viewport.getBoundingClientRect(),
        compact ? [] : panels,
        compact ? [...bars, ...panels] : bars,
      ),
      animate,
    );
  }

  private dock(element: HTMLElement): void {
    this.docked.add(element);
    this.dockObserver.observe(element);
  }

  /** How much of the bottom edge docked panels take (0 when none is open). */
  private updateDock(): void {
    let height = 0;
    for (const element of this.docked) {
      if (element.hidden || !element.isConnected) continue;
      const rect = element.getBoundingClientRect();
      if (rect.height > 0) height = Math.max(height, window.innerHeight - rect.top);
    }
    // Measure everything before writing, so the write does not force another layout.
    this.updateViewInsets();
    this.root.style.setProperty('--dock-height', `${String(Math.round(height))}px`);
  }

  private setEmbed(on: boolean): void {
    if (on === this.embed) return;
    this.embed = on;
    if (on) this.root.dataset.embed = 'on';
    else delete this.root.dataset.embed;
    // Shown once a city names it, not as an empty pill while it loads.
    if (!on) this.embedBadge.hidden = true;
    this.updateViewInsets(false);
  }

  /** Name the embedded city and the date of its data; link to the full app. */
  private updateEmbedBadge(): void {
    const cities = this.cities;
    if (!this.embed || cities.length === 0) return;
    const repo = cities.map((city) => city.data.info.fullName).join(' vs ');
    const date = formatDate(Math.min(...cities.map(dataDate)));
    const snapshot = cities.every((city) => city.snapshotDate !== null);
    this.embedBadge.href = this.appUrl(this.shareHash());
    // The visible text names the link; a hidden note says where it opens.
    this.embedBadge.title = t('embed.openLabel', { repo });
    replaceChildren(
      this.embedBadge,
      h('span', { class: 'embed-badge-mark', attrs: { 'aria-hidden': 'true' } }, icon('atlas', 18)),
      h(
        'span',
        { class: 'embed-badge-text' },
        h('span', { class: 'embed-badge-repo', text: repo, attrs: { dir: 'ltr' } }),
        h('span', {
          class: 'embed-badge-date',
          text: t(snapshot ? 'embed.snapshot' : 'embed.live', { date }),
        }),
      ),
      h('span', { class: 'embed-badge-open', text: t('embed.open') }),
      h('span', { class: 'visually-hidden', text: ` (${t('embed.newTab')})` }),
    );
    this.embedBadge.hidden = false;
    this.startEmbedDrift();
  }

  /** An embedded city turns slowly once it has been framed, until the visitor takes over. */
  private startEmbedDrift(): void {
    if (this.embedTouched || reducedMotion()) return;
    const { stage, rig } = this.scene;
    const stop = stage.onFrame(() => {
      if (rig.isFlying) return true;
      stop();
      if (this.embed && !this.embedTouched && !reducedMotion()) {
        stage.controls.autoRotate = true;
        stage.controls.autoRotateSpeed = 0.45;
      }
      return false;
    });
  }

  /**
   * Newly loaded cities take the stage. Time travel or a tour started on the
   * old city while they loaded ends first: it belongs to a city that is gone.
   */
  private replaceCities(cities: LoadedCity[]): void {
    this.exitTimeTravel(false);
    if (this.tour) this.endTour(false);
    this.cities = cities;
  }

  /**
   * The city on stage as a shared session sees it: the route of the loaded
   * cities (not of the address, which runs ahead while a new city loads).
   */
  private sessionCity(): SessionCity | null {
    const [first, second] = this.cities;
    if (!first?.instance || this.welcome.visible) return null;
    const route = (city: LoadedCity): Route =>
      city.snapshotDate === null
        ? { kind: 'repo', repo: city.data.ref }
        : { kind: 'gallery', repo: city.data.ref };
    let key: string;
    if (second) {
      if (!second.instance) return null;
      key = formatRoute({ kind: 'compare', left: first.data.ref, right: second.data.ref });
    } else {
      key = formatRoute(route(first));
    }
    return {
      key: this.timeTravel ? `${key}${TIME_SUFFIX}` : key,
      instance: second ? null : first.instance,
    };
  }

  /** The selected file (not an aggregated block), if any. */
  private selectedFile(): string | null {
    for (const city of this.cities) {
      const building = city.instance?.selectedBuilding;
      if (building?.fileCount === 1) return building.path;
    }
    return null;
  }

  /** Select a file's building in the single city on stage and fly to it. */
  private showFile(path: string): void {
    const city = this.cities.length === 1 ? this.cities[0] : undefined;
    const building = city?.model.buildingForFile.get(path) ?? city?.model.buildingByPath.get(path);
    if (!city?.instance || !building) return;
    this.scene.select(city.instance, building);
  }

  /** The architecture explorer describes a single city as it is today. */
  private explorerTarget(): ExplorerTarget | null {
    const city = this.insightsCity();
    if (!city?.instance) return null;
    return {
      instance: city.instance,
      city: {
        repo: city.data.info.fullName,
        date: dataDate(city),
        snapshot: city.snapshotDate !== null,
        model: city.model,
        layout: city.instance.layout,
        files: city.data.tree.files,
        analysis: city.analysis && !city.analysis.failed ? city.analysis : null,
        activity: city.activity,
      },
    };
  }

  /** Quests, like the explorer, are about a single city as it is today. */
  private questTarget(): QuestTarget | null {
    const target = this.explorerTarget();
    if (!target) return null;
    const { repo, model, files, analysis, activity } = target.city;
    return { instance: target.instance, city: { repo, model, files, analysis, activity } };
  }

  /**
   * Ask GitHub whether anything changed since the city was loaded. One
   * request when nothing did (none with a token and an unchanged ETag);
   * otherwise the city is rebuilt (unchanged trees and analyses come from the
   * cache), new buildings rise, and the timeline reports what changed.
   */
  private async refreshCity(): Promise<void> {
    const city = this.cities.length === 1 ? this.cities[0] : undefined;
    // Gallery snapshots are frozen; their live version is one click away.
    if (city?.snapshotDate !== null || this.refreshing || this.timeTravel) return;
    this.refreshing = true;
    this.summary.setActionBusy('refresh', true);
    const before = {
      head: city.data.head,
      recentCommits: city.data.recentCommits,
      files: city.data.tree.files,
      analysis: city.analysis && !city.analysis.failed ? city.analysis : null,
    };
    const earlierLines = new Map(
      city.model.buildings.filter((b) => b.atHead).map((b) => [b.path, b.lines]),
    );
    const requestsBefore = this.client.networkRequests;
    this.client.revalidate();
    try {
      this.showProgress(() => t('refresh.checking'));
      const page = await fetchCommitPage(this.client, city.data.ref, city.data.info.defaultBranch);
      if (!this.cities.includes(city)) return;
      const head = page.commits[0];
      if (!head || head.sha === city.data.head.sha) {
        this.hideStatus();
        await this.timeline.report({
          checkedAt: Date.now(),
          requests: this.client.networkRequests - requestsBefore,
          diff: null,
        });
        return;
      }
      await this.loadCities([city.data.ref], { earlierLines });
      const next = this.cities.length === 1 ? this.cities[0] : undefined;
      if (!next || next === city || next.data.ref.name !== city.data.ref.name) return;
      const diff = diffCities(before, {
        head: next.data.head,
        recentCommits: next.data.recentCommits,
        files: next.data.tree.files,
        analysis: next.analysis && !next.analysis.failed ? next.analysis : null,
      });
      await this.timeline.report({
        checkedAt: Date.now(),
        requests: this.client.networkRequests - requestsBefore,
        diff,
      });
    } catch (error) {
      this.showStatusError(() => {
        this.status.showError(describeError(error, this.errorContext()));
      });
    } finally {
      this.refreshing = false;
      this.summary.setActionBusy('refresh', false);
    }
  }

  /** New buildings rise and changed ones resize, unless the visitor asked for less motion. */
  private animateRefresh(city: LoadedCity, earlierLines: ReadonlyMap<string, number>): void {
    const instance = city.instance;
    if (!instance || reducedMotion()) return;
    const count = city.model.buildings.length;
    const lines = new Float32Array(count);
    const presence = new Float32Array(count);
    for (const building of city.model.buildings) {
      const earlier = earlierLines.get(building.path);
      lines[building.id] = earlier ?? 0;
      presence[building.id] = building.atHead && earlier !== undefined ? 1 : 0;
    }
    growIn(this.scene.stage, instance.view, { lines, presence });
  }

  /** The commit timeline lights up today's city. */
  private timelineTarget(): TimelineTarget | null {
    const city = this.insightsCity();
    const instance = city?.instance;
    if (!city || !instance) return null;
    return {
      instance,
      city: {
        repo: city.data.info.fullName,
        snapshot: city.snapshotDate !== null,
        activity: city.activity,
        recent: city.data.recentCommits,
        exists: (path) => instance.model.buildingByPath.get(path)?.atHead === true,
      },
    };
  }

  /** The insights panel belongs to a single city shown as it is today. */
  private insightsCity(): LoadedCity | null {
    const city = this.cities.length === 1 ? this.cities[0] : undefined;
    return city?.instance && !this.timeTravel ? city : null;
  }

  /**
   * Views of today's city (architecture, quests, commits, photos) bring the
   * visitor back from time travel, as Insights does.
   */
  private leaveTimeTravel(): void {
    if (this.timeTravel) this.exitTimeTravel();
  }

  private toggleInsights(): void {
    if (this.insightsOpen) this.closeInsights(true);
    else this.openInsights();
  }

  private openInsights(): void {
    if (this.tour) this.endTour(false);
    if (this.timeTravel) this.exitTimeTravel();
    const city = this.insightsCity();
    if (!city) return;
    this.explorer.close();
    this.insightsOpen = true;
    this.renderInsights(city);
    this.summary.setActionExpanded('insights', true, this.insights.element.id);
    if (compactLayout()) this.setPanelOpen(false);
    this.insights.element.focus({ preventScroll: true });
  }

  /**
   * Escape on the map with nothing selected closes the open panel, one per
   * press. Returns false when no panel was open.
   */
  private closePanelOnTop(): boolean {
    if (this.explorer.open) this.explorer.close();
    else if (this.insightsOpen) this.closeInsights();
    else if (this.quests.open) this.quests.close();
    else if (this.timeline.open) this.timeline.close();
    else return false;
    return true;
  }

  private closeInsights(restoreFocus = false): void {
    if (!this.insightsOpen) return;
    this.insightsOpen = false;
    this.insights.hide();
    this.summary.setActionExpanded('insights', false, this.insights.element.id);
    if (restoreFocus) this.summary.focusAction('insights');
  }

  /** Recompute after new data (activity, analysis, CI) or a language switch. */
  private refreshInsights(): void {
    if (!this.insightsOpen) return;
    const city = this.insightsCity();
    if (city) this.renderInsights(city);
    else this.closeInsights();
  }

  private headTime(city: LoadedCity): number | null {
    const head = Date.parse(city.data.head.date);
    return Number.isFinite(head) ? head : null;
  }

  private insightsOf(city: LoadedCity): CityInsights {
    // Re-renders (settings, language, panels) reuse the result until the data changes.
    const deps = [city.model, city.activity, city.analysis, city.ci, city.instance?.dependencies];
    const cached = this.insightsCache.get(city);
    if (cached?.deps.every((dep, index) => dep === deps[index])) return cached.value;
    const value = this.computeCityInsights(city);
    this.insightsCache.set(city, { deps, value });
    return value;
  }

  private computeCityInsights(city: LoadedCity): CityInsights {
    const snapshot = city.snapshotDate === null ? Number.NaN : Date.parse(city.snapshotDate);
    return measure('codecity:insights', () =>
      computeInsights({
        model: city.model,
        files: city.data.tree.files,
        activity: city.activity,
        age: city.age,
        graph:
          city.analysis && !city.analysis.failed ? (city.instance?.dependencies ?? null) : null,
        ci: city.ci,
        headTime: this.headTime(city),
        now: Number.isFinite(snapshot) ? snapshot : Date.now(),
        archived: city.data.info.isArchived,
        languages: city.data.languages,
      }),
    );
  }

  private renderInsights(city: LoadedCity): void {
    this.insights.show(this.insightsOf(city), {
      repo: city.data.info.fullName,
      ci: city.ci,
      headTime: this.headTime(city),
    });
  }

  /** Compare mode: two cities side by side on one stage, with a comparison table. */
  private presentCompare(): void {
    this.explorer.close();
    this.quests.close();
    this.timeline.close();
    this.setPanelOpen(false);
    this.summary.hide();
    this.closeInsights();
    this.updateViewInsets();
    const placements = this.cities.map((city) => ({
      model: city.model,
      layout: this.layoutOf(city.model),
      label: city.data.info.fullName,
    }));
    const instances = this.scene.showCities(placements, this.preferences.heightScale);
    this.cities.forEach((city, index) => {
      city.instance = instances[index] ?? null;
      this.applyKnown(city);
    });
    this.updateWeather();
    this.refreshCompareCard();
    this.session.cityChanged();
    this.updateEmbedBadge();
  }

  /** Activity, source analysis and CI, each applied as soon as it arrives. */
  private async enrichCity(city: LoadedCity, signal: AbortSignal, compare: boolean): Promise<void> {
    const cancelled = (): boolean => signal.aborted || !this.cities.includes(city);
    const { data } = city;
    const budget = planActivityBudget(this.client.rateLimit, this.client.hasToken);
    // Two cities share the quota: each samples half as many commits.
    const share = compare
      ? { ...budget, detailed: Math.ceil(budget.detailed / 2), fixes: Math.ceil(budget.fixes / 2) }
      : budget;

    const activityTask = loadActivity(
      this.client,
      data.ref,
      data.recentCommits,
      share,
      signal,
    ).then((activity) => {
      if (cancelled()) {
        return;
      }
      city.activity = activity.data;
      city.instance?.setActivity(activity.data);
      const count = activity.data.sampledCommits;
      city.notes.activity = () =>
        t(activity.truncated ? 'load.activityPartial' : 'load.activityDone', { count });
      city.notes.life = () => this.lifeNote(city);
      this.cityUpdated();
    });

    const analysisTask = loadAnalysis({
      client: this.client,
      cache: this.cache,
      repo: data.ref,
      commitSha: data.head.sha,
      files: data.tree.files,
      model: city.model,
      activity: NO_ACTIVITY,
      signal,
      onProgress: (done, total) => {
        if (!cancelled()) {
          city.notes.analysis = () => t('load.analysis', { done, total });
          this.refreshNotes(city);
        }
      },
    }).then((analysis) => {
      if (cancelled()) {
        return;
      }
      city.analysis = summarizeAnalysis(
        analysis,
        data.tree.files.map((file) => file.path),
      );
      city.notes.analysis = this.applyAnalysis(city);
      this.cityUpdated();
    });

    if (!compare) {
      this.summary.setCi(null);
    }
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
      this.updateWeather();
      this.cityUpdated();
    });

    await Promise.all([activityTask, analysisTask, ciTask]);
  }

  /** Something arrived for a city: refresh whichever panels show it. */
  private cityUpdated(): void {
    this.scene.refresh();
    if (this.cities.length > 1) {
      this.refreshCompareCard();
      return;
    }
    const city = this.cities[0];
    if (city) {
      this.summary.setCi(city.ci);
      this.summary.setActionBusy('tour', !this.canTour());
      this.refreshNotes(city);
      // A building selected while data was loading gets the new details.
      this.showSelection(city, city.instance?.selectedBuilding ?? null);
      this.refreshInsights();
      this.explorer.refresh();
      this.quests.refresh();
      this.timeline.refresh();
    }
  }

  private refreshNotes(city: LoadedCity): void {
    if (this.cities.length !== 1) {
      return;
    }
    const { base, activity, analysis, life, requests, time } = city.notes;
    const notes = time ? [...base, ...time] : [...base, activity, analysis, life, requests];
    const headline =
      base[0]?.() ??
      time?.[0]?.() ??
      (!city.analysis ? analysis() : !city.activity ? activity() : '');
    this.summary.setNotes(
      notes.map((note) => note()).filter((note) => note !== ''),
      headline,
    );
  }

  /** "12 abandoned buildings · 3 ruins · 2 fires" once activity and age are known. */
  private lifeNote(city: LoadedCity): string {
    return city.instance ? t('age.summary', city.instance.lifeStats) : '';
  }

  private statsOf(city: LoadedCity): CityStats {
    const instance = city.instance;
    return computeCityStats({
      model: city.model,
      activity: city.activity ?? NO_ACTIVITY,
      age: city.age,
      languages: city.data.languages,
      graph: instance?.dependencies ?? {
        edges: [],
        outgoing: new Map(),
        incoming: new Map(),
        internalImports: 0,
        externalImports: 0,
      },
    });
  }

  private refreshCompareCard(): void {
    const [left, right] = this.cities;
    if (!left || !right) {
      return;
    }
    const side = (city: LoadedCity): CompareSide => ({
      title: city.data.info.fullName,
      url: city.data.info.htmlUrl,
      stars: city.data.info.stars,
      stats: this.statsOf(city),
      ci: city.ci,
    });
    this.compareCard.show(
      side(left),
      side(right),
      [
        ...new Set(this.cities.flatMap((city) => city.notes.base.map((note) => note()))),
        this.cities.every((city) => city.notes.requests() !== '')
          ? left.notes.requests()
          : t('load.activity'),
      ],
      this.cityActions(),
    );
  }

  private findBuilding(): void {
    if (!this.cities.length) return;
    this.finder.open((query, limit) => {
      const hits: FileChoice[] = [];
      for (const city of this.cities) {
        const instance = city.instance;
        if (!instance) continue;
        for (const b of city.model.buildings) {
          if (!b.path.toLowerCase().includes(query)) continue;
          if (instance.view.heightOf(b.id) <= 0 && !instance.view.isRuin(b.id)) continue;
          hits.push({
            label: this.cities.length > 1 ? `${city.data.info.fullName}: ${b.path}` : b.path,
            inspect: () => {
              this.scene.select(instance, b);
              this.scene.stage.renderer.domElement.focus();
            },
          });
          if (hits.length === limit) return hits;
        }
      }
      return hits;
    });
  }

  private canTour(): boolean {
    return (
      !this.pendingHistory &&
      this.cities.length > 0 &&
      this.cities.every(
        (city) => city.instance && (city.snapshotDate !== null || (city.activity && city.analysis)),
      )
    );
  }

  private startTour(): void {
    if (this.tour || this.recording || !this.canTour()) return;
    if (this.timeTravel) this.exitTimeTravel();
    // Twin cities each get an overview and their landmarks; the health summary
    // closes a single-city tour.
    const single = this.cities.length === 1;
    const stops = this.cities.flatMap((city) =>
      planTour({
        insights: this.insightsOf(city),
        model: city.model,
        activity: city.activity,
        ci: city.ci?.state ?? null,
        finale: single,
      }).map((stop) => ({ city, stop })),
    );
    if (stops.length === 0) return;
    this.onboarding.stop();
    this.selection.hide();
    this.closeInsights();
    this.explorer.close();
    this.quests.close();
    this.timeline.close();
    this.panel.hidden = true;
    this.tour = {
      stops,
      index: 0,
      bookmark: this.scene.rig.bookmark(),
      playing: false,
      timer: null,
      dwell: 0,
    };
    this.syncTourLink(true);
    this.showTourStop(true);
    // The guide sets off on its own unless the visitor asked for less motion.
    if (!reducedMotion()) this.toggleTourPlayback();
  }

  /** Shareable entry into the tour. In-place mode changes do not cause
   * a hashchange, reload the snapshot, or fill the browser's Back stack. */
  private syncTourLink(active: boolean): void {
    const route = parseRoute(window.location.hash);
    if (route.kind !== 'gallery' || !route.repo || routeKey(route) !== this.currentRoute) return;
    const next: Route = {
      kind: 'gallery',
      repo: route.repo,
      ...(active ? { tour: true as const } : {}),
    };
    if (routeKey(next) === this.currentRoute) return;
    history.replaceState(history.state, '', formatRoute(next));
    this.currentRoute = routeKey(next);
    this.galleryReturn = window.location.hash;
  }

  private showTourStop(fly: boolean): void {
    const session = this.tour;
    const entry = session?.stops[session.index];
    const instance = entry?.city.instance;
    if (!session || !entry || !instance) return;
    const { stop } = entry;
    const narration = narrate(stop);
    session.dwell = dwellFor(narration);
    this.tourPanel.show({
      repo: entry.city.data.info.fullName,
      narration,
      index: session.index,
      labels: session.stops.map((other) => narrate(other.stop).label),
      playing: session.playing,
      dwell: session.dwell,
    });
    // Fly with the tour panel in place (and the side panel gone), so the
    // camera frames each stop in the part of the map that stays free.
    this.updateViewInsets();
    if (fly) {
      if (stop.target === 'city') this.scene.overviewCity(instance);
      else
        this.scene.visitLandmark(
          instance,
          stop.target,
          stop.path,
          formatNumber(session.index + 1, { minimumIntegerDigits: 2 }),
        );
    }
    this.scene.setTourDrift(session.playing);
  }

  /** Jump to a stop from the timeline (manual navigation pauses autoplay). */
  private jumpTour(index: number): void {
    const session = this.tour;
    if (!session) return;
    this.pauseTour();
    session.index = Math.max(0, Math.min(session.stops.length - 1, index));
    this.showTourStop(true);
  }

  private stepTour(direction: -1 | 1): void {
    const session = this.tour;
    if (!session) return;
    this.pauseTour();
    session.index = Math.max(0, Math.min(session.stops.length - 1, session.index + direction));
    this.showTourStop(true);
  }

  private pauseTour(): void {
    const session = this.tour;
    if (!session?.playing) return;
    if (session.timer !== null) window.clearTimeout(session.timer);
    session.timer = null;
    session.playing = false;
    this.showTourStop(false);
  }

  private toggleTourPlayback(): void {
    const session = this.tour;
    if (!session || session.stops.length < 2) return;
    if (session.playing) {
      this.pauseTour();
      return;
    }
    const last = session.stops.length - 1;
    const rewind = session.index === last;
    if (rewind) session.index = 0;
    session.playing = true;
    this.showTourStop(rewind);
    const advance = (): void => {
      if (this.tour !== session || !session.playing) return;
      session.index++;
      session.playing = session.index < last;
      this.showTourStop(true);
      session.timer = session.playing ? window.setTimeout(advance, session.dwell) : null;
    };
    session.timer = window.setTimeout(advance, session.dwell);
  }

  private endTour(restore: boolean, clearSelection = true): void {
    const session = this.tour;
    if (!session) return;
    if (session.timer !== null) window.clearTimeout(session.timer);
    this.tour = null;
    this.syncTourLink(false);
    this.tourPanel.hide();
    this.scene.setTourDrift(false);
    this.scene.clearTourMarker();
    this.panel.hidden = false;
    if (clearSelection) this.scene.select(null, null);
    if (restore) {
      this.scene.rig.returnTo(session.bookmark);
      const button = this.panel.querySelector<HTMLButtonElement>('[data-action="tour"]');
      if (button?.getClientRects().length) button.focus({ preventScroll: true });
      else this.scene.stage.renderer.domElement.focus({ preventScroll: true });
    }
  }

  /** Actions shared by the summary and compare cards. */
  private cityActions(): SummaryAction[] {
    return [
      {
        id: 'tour',
        label: t('tour.button'),
        title: t('tour.hint'),
        disabled: !this.canTour(),
        onClick: () => {
          this.startTour();
        },
      },
      {
        id: 'find',
        label: t('find.button'),
        onClick: () => {
          this.findBuilding();
        },
      },
      {
        id: 'card',
        label: t('share.button'),
        onClick: () => {
          void this.openShare();
        },
      },
      {
        id: 'video',
        label: t('video.button'),
        title: t('video.hint'),
        onClick: () => {
          void this.recordVideo();
        },
      },
    ];
  }

  /** Record one turn around the city (WebM where supported) and offer it for download. */
  private async recordVideo(): Promise<void> {
    if (this.cities.length === 0 || this.recording) {
      return;
    }
    const modules = await this.loadFeature(() =>
      Promise.all([
        import('../export/recorder.ts'),
        import('../export/cityCard.ts'),
        import('../export/caption.ts'),
      ]),
    );
    if (!modules) return;
    const [{ browserVideoFormat, recordOrbit }, { exportFileName }, { drawCaption }] = modules;
    const format = browserVideoFormat();
    if (!format) {
      this.showStatusError(() => {
        this.status.showError({
          kind: 'video',
          title: t('video.unsupported.title'),
          body: t('video.unsupported.body'),
          hints: [],
        });
      });
      return;
    }
    const seconds = 10;
    const recordedCities = this.cities;
    const caption = recordedCities.map((city) => city.data.info.fullName).join(' vs ');
    const captionDate = Math.min(...recordedCities.map(dataDate));
    const controller = new AbortController();
    this.recording = controller;
    // The video shows the whole canvas: the city goes back to its middle.
    this.updateViewInsets(false);
    this.selection.hide();
    this.recordingBar.show(() => {
      controller.abort();
    });
    try {
      const blob = await recordOrbit(this.scene.stage, format, {
        seconds,
        fps: 30,
        signal: controller.signal,
        onProgress: (fraction) => {
          this.recordingBar.update(fraction, seconds);
        },
        overlay: (canvas) => {
          drawCaption(canvas, caption, captionDate);
        },
      });
      if (recordedCities !== this.cities || this.galleryPage.visible) return;
      const titles = recordedCities.map((city) => city.data.info.fullName);
      this.cardDialog.openVideo(blob, exportFileName(titles, format.extension), format.extension);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.showStatusError(() => {
        this.status.showError({
          kind: 'video',
          title: t('video.unsupported.title'),
          body: t('video.failed', { message }),
          hints: [],
        });
      });
    } finally {
      this.recording = null;
      this.recordingBar.hide();
      this.updateViewInsets();
    }
  }

  /** The share sheet: City Passport (or comparison card), link, README badge, exports. */
  private async openShare(): Promise<void> {
    if (this.cities.length === 0 || this.recording) return;
    const cities = this.cities;
    const modules = await this.loadFeature(() =>
      Promise.all([
        import('../ui/shareDialog.ts'),
        import('../export/passport.ts'),
        import('../export/cityCard.ts'),
        import('../export/badge.ts'),
      ]),
    );
    if (!modules || cities !== this.cities) return;
    const [{ ShareDialog }, { drawPassport, passportData }, card, { badgeSvg }] = modules;
    const titles = cities.map((city) => city.data.info.fullName);
    const repoTitle = titles.join(' vs ');
    // A sharper picture than the screen for the card's photo.
    const snapshot = this.scene.stage.captureFrame(1600);
    const single = cities.length === 1 ? cities[0] : undefined;
    const insights = single ? this.insightsOf(single) : null;
    const url = this.shareUrl();
    const canvas =
      single && insights
        ? drawPassport(
            passportData({
              repo: single.data.info.fullName,
              owner: single.data.info.owner,
              description: single.data.info.description,
              insights,
              ci: single.ci?.state ?? null,
              surveyed: dataDate(single),
              commit: single.data.head.sha,
              url,
            }),
            snapshot,
          )
        : card.drawCompareCard({
            snapshot,
            date: Math.min(...cities.map(dataDate)),
            cities: cities.map((city) => {
              const stats = this.statsOf(city);
              return {
                title: city.data.info.fullName,
                stars: city.data.info.stars,
                stats,
                awards: cityAwards(stats),
              };
            }),
            url: url.replace(/^https?:\/\//, ''),
          });
    const image = await card.canvasToPng(canvas);
    if (!this.shareDialog) {
      this.shareDialog = new ShareDialog();
      this.root.append(this.shareDialog.element);
    }
    this.shareDialog.open(
      {
        repoTitle,
        image,
        imageName: card.exportFileName(titles, 'png'),
        imageAlt: t('share.passportAlt', { repo: repoTitle }),
        url,
        embed: {
          url: this.appUrl(`${this.shareHash()}?embed`),
          title: t('share.embedTitle', { repo: repoTitle }),
          live: cities.some((city) => city.snapshotDate === null),
        },
        badge:
          single && insights
            ? {
                svg: badgeSvg({
                  repo: single.data.info.fullName,
                  files: insights.totals.files,
                  language: insights.languages[0]?.info.name ?? null,
                  date: dataDate(single),
                }),
                fileName: card.exportFileName(titles, 'svg'),
                alt: t('share.badgeAlt', { repo: repoTitle }),
              }
            : null,
      },
      {
        screenshot: () => {
          void this.saveScreenshot();
        },
        video: () => {
          void this.recordVideo();
        },
      },
    );
  }

  /**
   * The address to share for what is on screen, without the tour: a gallery
   * city's share page (its own link preview, see scripts/share-pages.mjs),
   * otherwise the app's route.
   */
  private shareUrl(): string {
    const [city, other] = this.cities;
    const route = parseRoute(window.location.hash);
    const snapshot = city !== undefined && city.snapshotDate !== null;
    // The dev server answers every page with the app, so its links stay hash routes.
    if (import.meta.env.PROD && route.kind === 'gallery' && route.repo && snapshot && !other) {
      const { owner, name } = route.repo;
      return new URL(`s/${encodeURIComponent(owner)}/${encodeURIComponent(name)}/`, this.appUrl(''))
        .href;
    }
    return this.appUrl(this.shareHash());
  }

  /** The app itself at a hash route. */
  private appUrl(hash: string): string {
    return `${window.location.origin}${window.location.pathname}${hash}`;
  }

  /** The hash of what is on screen, without the tour (or a camera view). */
  private shareHash(): string {
    const route = parseRoute(window.location.hash);
    const clean: Route =
      route.kind === 'gallery' && route.repo ? { kind: 'gallery', repo: route.repo } : route;
    return formatRoute(clean);
  }

  /** The current view at 4K (2.5K on phones), offered as a PNG. */
  private async saveScreenshot(): Promise<void> {
    if (this.cities.length === 0) return;
    const modules = await this.loadFeature(() =>
      Promise.all([import('../export/cityCard.ts'), import('../export/caption.ts')]),
    );
    if (!modules) return;
    const [{ canvasToPng, exportFileName }, { drawCaption }] = modules;
    const cities = this.cities;
    if (cities.length === 0) return;
    const titles = cities.map((city) => city.data.info.fullName);
    const canvas = this.scene.stage.captureFrame(compactLayout() ? 2560 : 3840);
    drawCaption(canvas, titles.join(' vs '), Math.min(...cities.map(dataDate)));
    const blob = await canvasToPng(canvas);
    this.cardDialog.openImage(
      blob,
      exportFileName(titles, 'png').replace(/\.png$/, `-${String(canvas.width)}px.png`),
      t('share.screenshotAlt', { repo: titles.join(' vs ') }),
      t('share.screenshotTitle'),
    );
  }

  /** The sky shows the worst CI state among the cities on stage. */
  private updateWeather(): void {
    const states = this.cities.map((city) => city.ci?.state ?? 'none');
    const worst = CI_SEVERITY.find((state) => states.includes(state)) ?? 'none';
    this.scene.setWeather(weatherFor(worst));
  }

  /** Use exact line counts and build the dependency roads; returns a summary note. */
  private applyAnalysis(city: LoadedCity): Note {
    const { model, analysis } = city;
    if (!analysis) {
      return NO_NOTE;
    }
    if (analysis.failed) {
      return () => t('load.analysisFailed');
    }
    applyExactLines(model, analysis.lines);
    const graph = graphFromEdges(model, analysis.edges);
    city.instance?.refreshHeights();
    city.instance?.setDependencies(graph);
    this.scene.refresh();
    const edges = graph.edges.length;
    const files = analysis.analyzedFiles;
    return () => (edges === 0 ? t('roads.none') : t('roads.summary', { edges, files }));
  }

  /** Load sampled history, rebuild the city over every file that ever existed and play it. */
  private async startTimeTravel(): Promise<void> {
    const city = this.cities.length === 1 ? this.cities[0] : undefined;
    if (!city || this.timeTravel || this.pendingHistory === city) {
      return;
    }
    // History already loaded (or stored in a gallery snapshot) needs no quota.
    const samples = city.history
      ? 0
      : planHistorySamples(this.client.rateLimit, this.client.hasToken);
    const signal = this.currentLoad?.signal;
    if (city.snapshotDate !== null && !city.history) {
      city.notes.time = [() => t('time.tooShort')];
      this.refreshNotes(city);
      return;
    }
    if (!city.history && samples === 0) {
      const resetAt = this.client.rateLimit?.resetAt ?? Date.now() + 3600_000;
      this.showStatusError(() => {
        this.status.showError({
          kind: 'time-quota',
          title: t('time.noQuota.title'),
          body: t('time.noQuota.body', {
            count: historyCost(3),
            when: formatRelativeTime(resetAt, Date.now()),
          }),
          hints: [],
        });
      });
      return;
    }
    this.pendingHistory = city;
    this.closeInsights();
    this.explorer.close();
    this.quests.close();
    this.timeline.close();
    this.onboarding.stop();
    this.summary.setActionBusy('time', true);
    try {
      const history =
        city.history ??
        (await loadHistory(this.client, city.data.ref, city.data, samples, {
          ...(signal ? { signal } : {}),
          onProgress: (done, total) => {
            if (signal?.aborted || !this.cities.includes(city)) return;
            this.showProgress(() => t('time.loading', { done, total }));
          },
        }));
      if (signal?.aborted === true || !this.cities.includes(city)) {
        return;
      }
      city.history = history;
      this.hideStatus();
      if (history.snapshots.length < 2) {
        city.notes.base.push(() => t('time.tooShort'));
        this.refreshNotes(city);
        return;
      }

      // Lay out every file that ever existed so nothing moves while history plays.
      this.headModel = city.model;
      city.model = buildCityModel(city.data.ref, unionFiles(history.snapshots), {
        maxBuildings: maxBuildingsForDevice(this.preferences.look.density),
      });
      this.selection.hide();
      this.presentCity(city);
      const instance = city.instance;
      if (!instance) {
        return;
      }
      const sizes = new Map(city.data.tree.files.map((file) => [file.path, file.size]));
      const ratios = new Map<string, number>();
      for (const [path, lines] of city.analysis?.lines ?? []) {
        const size = sizes.get(path) ?? 0;
        if (size > 0) {
          ratios.set(path, lines / size);
        }
      }
      const timeline = buildTimeline(city.model, history.snapshots, ratios);
      instance.setTimeTravelActive(true);
      this.timeTravel = new TimeTravel(this.scene.stage, instance.view, timeline, this.timeBar);
      // Time travel lays the city out anew: explorers there meet only each other.
      this.session.cityChanged();
      this.timeBar.setMoments(
        history.snapshots.map((snapshot) => ({
          time: snapshot.date,
          message: snapshot.commit.message,
        })),
      );
      this.timeBar.show();
      // Leave playback at the first moment for reduced-motion visitors. The
      // same controls are available; the visitor decides when to start it.
      if (!reducedMotion()) this.timeTravel.play();
      const from = history.snapshots[0]?.date ?? 0;
      const to = history.snapshots[history.snapshots.length - 1]?.date ?? 0;
      const count = history.snapshots.length;
      city.notes.time = [
        () => t('time.ready', { count, from: formatDate(from), to: formatDate(to) }),
        ...(history.partial ? [() => t('time.partial')] : []),
        () =>
          city.snapshotDate === null
            ? tn('summary.requests', history.apiRequests)
            : this.snapshotNote(city),
      ];
      this.refreshNotes(city);
    } catch (error) {
      if (signal?.aborted || !this.cities.includes(city)) return;
      this.showStatusError(() => {
        this.status.showError(describeError(error, this.errorContext()));
      });
    } finally {
      if (this.pendingHistory === city) {
        this.pendingHistory = null;
        this.summary.setActionBusy('time', false);
      }
    }
  }

  /**
   * Colour the time-travel city by how each building changed between two
   * sampled moments and show the later one (null: back to language colours).
   */
  private compareMomentsOnCity(moments: { from: number; to: number } | null): void {
    const travel = this.timeTravel;
    const instance = this.cities[0]?.instance;
    if (!travel || !instance) return;
    if (!moments) {
      this.scene.setLens(instance, null);
      return;
    }
    const comparison = compareMoments(travel.history, moments.from, moments.to);
    this.scene.setLens(instance, comparisonColors(comparison));
    this.timeBar.showComparison({
      added: comparison.counts.added,
      removed: comparison.counts.removed,
      grew: comparison.counts.grew,
      shrank: comparison.counts.shrank,
      linesBefore: comparison.linesBefore,
      linesAfter: comparison.linesAfter,
    });
    travel.transitionBetween(moments.to, moments.to, 0);
  }

  /** Leave time travel and show the city as it is today. */
  private exitTimeTravel(restoreScene = true): void {
    if (!this.timeTravel) {
      return;
    }
    this.timeTravel.dispose();
    this.timeTravel = null;
    this.timeBar.hide();
    const city = this.cities[0];
    city?.instance?.view.clearTimeState();
    city?.instance?.setTimeTravelActive(false);
    if (city) {
      city.notes.time = null;
      if (this.headModel) city.model = this.headModel;
      // The union uses historic maximum sizes for stable lots during replay.
      // Today's city must use today's sizes, including files that shrank.
      if (restoreScene) this.presentCity(city);
    }
    this.headModel = null;
    this.scene.refresh();
  }

  private showSelection(city: LoadedCity | null, building: Building | null): void {
    const instance = city?.instance;
    if (!building || !city || !instance) {
      this.selection.hide();
      return;
    }
    const { owner, name } = city.data.ref;
    const head = city.data.head.sha;
    this.setPanelOpen(true);
    this.selection.show(
      {
        title: building.fileCount > 1 ? tn('summary.files', building.fileCount) : building.name,
        subtitle: joinList([
          this.cities.length > 1 ? city.data.info.fullName : '',
          building.fileCount > 1 ? `${building.dir}/` : building.path,
        ]),
        rows: buildingRows(building, instance.describe(building)),
        url:
          building.fileCount > 1
            ? `https://github.com/${owner}/${name}/tree/${head}/${building.dir}`
            : building.atHead
              ? fileUrl(owner, name, head, building.path)
              : historyUrl(owner, name, head, building.path),
      },
      () => {
        this.scene.select(null, null);
      },
    );
  }
}
