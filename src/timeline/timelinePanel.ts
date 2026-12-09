import './timeline.css';
import type { CommitSummary } from '../github/types.ts';
import {
  formatDate,
  formatNumber,
  formatRelativeTime,
  joinList,
  t,
  textDirection,
  tn,
} from '../i18n/i18n.ts';
import type { ActivityData } from '../model/activity.ts';
import type { CityDiff } from '../model/cityDiff.ts';
import { reducedMotion } from '../render/motion.ts';
import { h, icon, replaceChildren } from '../ui/dom.ts';
import type { Timeline, TimelineCommit } from './timeline.ts';
import { buildTimeline, changedSince, standingFiles } from './timeline.ts';

export interface TimelineCity {
  readonly repo: string;
  readonly snapshot: boolean;
  readonly activity: ActivityData | null;
  /** Recent commit summaries (live cities list up to 100; snapshots only the head). */
  readonly recent: readonly CommitSummary[];
  readonly exists: (path: string) => boolean;
}

/** The result of checking GitHub for news (see App.refreshCity). */
export interface ChangeReport {
  readonly checkedAt: number;
  /** API requests the check used. */
  readonly requests: number;
  /** Null when the head commit had not moved. */
  readonly diff: CityDiff | null;
}

export interface TimelineHost {
  /**
   * Light up these files (null: show the whole city again); `frame` flies the
   * camera to them; `links` are import links to draw on top of the roads.
   */
  light(
    paths: readonly string[] | null,
    frame: boolean,
    links?: readonly (readonly [string, string])[],
  ): void;
  selectFile(path: string): void;
  close(): void;
}

const FILES_SHOWN = 10;
const STEP_MS = 1800;

/**
 * Recent commits on a time axis. Selecting one lights up the files it
 * changed; replay walks through them oldest to newest. Only commits whose
 * file lists were actually fetched can light anything.
 */
export class TimelinePanel {
  readonly element: HTMLElement;
  private readonly host: TimelineHost;
  private readonly summary = h('p', { class: 'timeline-summary' });
  private readonly track = h('div', {
    class: 'timeline-track',
    attrs: { role: 'listbox' },
    i18nAttrs: { 'aria-label': 'timeline.label' },
  });
  private readonly detail = h('div', {
    class: 'timeline-detail',
    attrs: { 'aria-live': 'polite' },
  });
  private readonly changes = h('div', {
    class: 'timeline-changes',
    attrs: { 'aria-live': 'polite' },
  });
  private report: ChangeReport | null = null;
  private readonly playButton: HTMLButtonElement;
  private readonly recentButton: HTMLButtonElement;
  private city: TimelineCity | null = null;
  private timeline: Timeline | null = null;
  private selected: string | null = null;
  private recentOn = false;
  private timer: number | null = null;

  constructor(host: TimelineHost) {
    this.host = host;
    this.playButton = h('button', {
      class: 'button ghost timeline-play',
      attrs: { type: 'button', 'aria-pressed': 'false' },
      on: {
        click: () => {
          this.togglePlay();
        },
      },
    });
    this.recentButton = h('button', {
      class: 'toggle timeline-recent',
      i18n: 'timeline.recent',
      i18nAttrs: { title: 'timeline.recentTitle' },
      attrs: { type: 'button', 'aria-pressed': 'false' },
      on: {
        click: () => {
          this.setRecent(!this.recentOn);
        },
      },
    });
    this.track.addEventListener('keydown', (event) => {
      this.onKey(event);
    });
    this.element = h(
      'aside',
      {
        class: 'timeline-panel',
        id: 'timeline-panel',
        attrs: { 'aria-labelledby': 'timeline-title', tabindex: '-1' },
        on: {
          keydown: (event) => {
            if (event.key === 'Escape') {
              event.preventDefault();
              event.stopPropagation();
              this.host.close();
            }
          },
        },
      },
      h(
        'header',
        { class: 'timeline-head' },
        h(
          'div',
          { class: 'timeline-heading' },
          h('p', { class: 'atlas-eyebrow', id: 'timeline-title', i18n: 'timeline.eyebrow' }),
          this.summary,
        ),
        h('div', { class: 'timeline-controls' }, this.recentButton, this.playButton),
        h(
          'button',
          {
            class: 'button ghost icon-only',
            attrs: { type: 'button' },
            i18nAttrs: { title: 'timeline.close', 'aria-label': 'timeline.close' },
            on: {
              click: () => {
                this.host.close();
              },
            },
          },
          icon('close'),
        ),
      ),
      this.changes,
      this.track,
      this.detail,
    );
    this.changes.hidden = true;
    this.element.hidden = true;
  }

  /** Show what a refresh found (null hides the report). */
  showChanges(report: ChangeReport | null): void {
    this.report = report;
    this.render();
  }

  get visible(): boolean {
    return !this.element.hidden;
  }

  show(city: TimelineCity): void {
    const changed = city.activity !== this.city?.activity || city.repo !== this.city.repo;
    this.city = city;
    if (changed) {
      this.timeline = buildTimeline(city.activity, city.recent);
      this.selected = null;
      this.recentOn = false;
    }
    this.element.hidden = false;
    this.render();
  }

  hide(): void {
    this.stop();
    this.element.hidden = true;
    this.host.light(null, false);
  }

  refresh(): void {
    if (this.visible) this.render();
  }

  private sampled(): TimelineCommit[] {
    return (this.timeline?.commits ?? []).filter((commit) => commit.files !== null);
  }

  private render(): void {
    const timeline = this.timeline;
    const city = this.city;
    if (!timeline || !city) return;
    this.renderControls();
    this.renderChanges();
    if (timeline.commits.length === 0 || timeline.sampled === 0) {
      this.summary.textContent = '';
      replaceChildren(this.track);
      replaceChildren(
        this.detail,
        h('p', {
          class: 'timeline-note',
          i18n: city.snapshot ? 'timeline.noneSnapshot' : 'timeline.none',
        }),
      );
      this.playButton.disabled = true;
      this.recentButton.disabled = true;
      return;
    }
    this.playButton.disabled = false;
    this.recentButton.disabled = false;
    this.summary.textContent = t('timeline.summary', {
      sampled: timeline.sampled,
      total: timeline.commits.length,
      from: formatDate(timeline.start),
      to: formatDate(timeline.end),
    });
    const maxFiles = Math.max(1, ...this.sampled().map((commit) => commit.files?.length ?? 0));
    this.track.style.setProperty('--commits', String(timeline.commits.length));
    replaceChildren(
      this.track,
      h('i', { class: 'timeline-axis', attrs: { 'aria-hidden': 'true' } }),
      ...timeline.commits.map((commit) => this.tick(commit, maxFiles)),
    );
    this.renderDetail();
  }

  private renderControls(): void {
    const playing = this.timer !== null;
    replaceChildren(
      this.playButton,
      icon(playing ? 'pause' : 'play', 14),
      h('span', { text: t(playing ? 'timeline.pause' : 'timeline.play') }),
    );
    this.playButton.setAttribute('aria-pressed', playing ? 'true' : 'false');
    this.recentButton.setAttribute('aria-pressed', this.recentOn ? 'true' : 'false');
  }

  private renderChanges(): void {
    const report = this.report;
    this.changes.hidden = report === null;
    if (!report) return;
    const requests = tn('refresh.requests', report.requests);
    const diff = report.diff;
    if (!diff) {
      replaceChildren(
        this.changes,
        h('p', {
          text: t('refresh.upToDate', {
            when: formatRelativeTime(report.checkedAt, Date.now()),
            requests,
          }),
        }),
      );
      return;
    }
    const parts = [
      tn('refresh.commits', diff.newCommits.length),
      diff.added.length > 0 ? tn('refresh.added', diff.added.length) : '',
      diff.modified.length > 0 ? tn('refresh.modified', diff.modified.length) : '',
      diff.removed.length > 0 ? tn('refresh.removed', diff.removed.length) : '',
      diff.addedLinks.length + diff.removedLinks.length > 0
        ? t('refresh.links', { added: diff.addedLinks.length, removed: diff.removedLinks.length })
        : '',
      requests,
    ];
    replaceChildren(
      this.changes,
      h('p', { text: t('refresh.changed', { summary: joinList(parts) }) }),
      diff.beyondWindow ? h('p', { class: 'timeline-note', i18n: 'refresh.beyond' }) : null,
      diff.added.length + diff.modified.length > 0
        ? h('button', {
            class: 'button ghost timeline-show',
            i18n: 'refresh.show',
            attrs: { type: 'button' },
            on: {
              click: () => {
                this.stop();
                this.selected = null;
                this.setRecent(false, false);
                const city = this.city;
                const paths = [...diff.added, ...diff.modified].filter(
                  (path) => city?.exists(path) === true,
                );
                this.host.light(paths, true, diff.addedLinks);
                this.render();
              },
            },
          })
        : null,
    );
  }

  private tick(commit: TimelineCommit, maxFiles: number): HTMLElement {
    const sampled = commit.files !== null;
    const fresh = this.report?.diff?.newCommits.some((item) => item.sha === commit.sha) === true;
    const size = commit.files === null ? 6 : 10 + 18 * Math.sqrt(commit.files.length / maxFiles);
    const selected = commit.sha === this.selected;
    const label = `${formatDate(commit.date)} · ${commit.message}`;
    return h('button', {
      class: `timeline-tick${sampled ? '' : ' unsampled'}${commit.fix ? ' fix' : ''}${fresh ? ' new' : ''}`,
      attrs: {
        type: 'button',
        role: 'option',
        'aria-selected': selected ? 'true' : 'false',
        'aria-label': label,
        title: label,
        tabindex: selected || (this.selected === null && commit === this.sampled().at(-1)) ? 0 : -1,
        style: `inset-inline-start:${(commit.at * 100).toFixed(3)}%;block-size:${size.toFixed(1)}px`,
      },
      dataset: { sha: commit.sha },
      on: {
        click: () => {
          this.stop();
          this.choose(commit, true);
        },
      },
    });
  }

  private choose(commit: TimelineCommit, frame: boolean): void {
    this.selected = commit.sha;
    this.setRecent(false, false);
    const city = this.city;
    if (city && commit.files !== null) {
      const lit = standingFiles(commit, city.exists);
      this.host.light(lit, frame && lit.length > 0);
    } else {
      this.host.light(null, false);
    }
    this.render();
    this.track
      .querySelector<HTMLElement>(`[data-sha="${CSS.escape(commit.sha)}"]`)
      ?.focus({ preventScroll: true });
  }

  private renderDetail(): void {
    const commit = this.timeline?.commits.find((item) => item.sha === this.selected);
    const city = this.city;
    if (this.recentOn && this.timeline && city) {
      const lit = changedSince(this.timeline, this.timeline.start).filter(city.exists);
      replaceChildren(
        this.detail,
        h('p', { class: 'timeline-note', text: tn('timeline.recentNote', lit.length) }),
      );
      return;
    }
    if (!commit || !city) {
      replaceChildren(this.detail, h('p', { class: 'timeline-note', i18n: 'timeline.pick' }));
      return;
    }
    const files = commit.files;
    const lines = (files ?? []).reduce((sum, file) => sum + file.changes, 0);
    const lit = files ? standingFiles(commit, city.exists).length : 0;
    replaceChildren(
      this.detail,
      h(
        'p',
        { class: 'timeline-meta' },
        h('span', { text: formatDate(commit.date) }),
        commit.author ? h('span', { text: t('timeline.by', { author: commit.author }) }) : null,
        commit.fix ? h('span', { class: 'timeline-fix', i18n: 'timeline.fix' }) : null,
        h('code', { class: 'timeline-sha', text: commit.sha.slice(0, 7), attrs: { dir: 'ltr' } }),
      ),
      h(
        'p',
        { class: 'timeline-message' },
        h('bdi', { text: commit.message, attrs: { dir: 'auto' } }),
      ),
      files === null
        ? h('p', { class: 'timeline-note', i18n: 'timeline.unsampled' })
        : h(
            'div',
            { class: 'timeline-files' },
            h('p', {
              class: 'timeline-note',
              text: [
                tn('timeline.files', files.length),
                t('timeline.lines', { count: lines }),
                tn('timeline.lit', lit),
              ].join(' · '),
            }),
            h(
              'ul',
              {},
              ...files.slice(0, FILES_SHOWN).map((file) =>
                h(
                  'li',
                  {},
                  h(
                    'button',
                    {
                      class: 'arch-file',
                      attrs: {
                        type: 'button',
                        disabled: !city.exists(file.path),
                        title: file.path,
                      },
                      on: {
                        click: () => {
                          this.host.selectFile(file.path);
                        },
                      },
                    },
                    h('bdi', {
                      text: file.path.slice(file.path.lastIndexOf('/') + 1),
                      attrs: { dir: 'ltr' },
                    }),
                  ),
                  file.status === 'added' || file.status === 'removed' || file.status === 'renamed'
                    ? h('small', {
                        class: `timeline-status ${file.status}`,
                        i18n: `timeline.status.${file.status}`,
                      })
                    : null,
                  h('small', { class: 'timeline-changes', text: `±${formatNumber(file.changes)}` }),
                ),
              ),
              files.length > FILES_SHOWN
                ? h('li', {
                    class: 'timeline-note',
                    text: t('timeline.more', { count: files.length - FILES_SHOWN }),
                  })
                : null,
            ),
          ),
    );
  }

  private setRecent(on: boolean, apply = true): void {
    this.recentOn = on;
    if (apply) {
      this.stop();
      const timeline = this.timeline;
      const city = this.city;
      if (on && timeline && city) {
        this.selected = null;
        this.host.light(changedSince(timeline, timeline.start).filter(city.exists), false);
      } else {
        this.host.light(null, false);
      }
      this.render();
    }
  }

  private togglePlay(): void {
    if (this.timer !== null) {
      this.stop();
      this.renderControls();
      return;
    }
    const commits = this.sampled();
    if (commits.length === 0) return;
    let index = commits.findIndex((commit) => commit.sha === this.selected);
    if (index < 0 || index >= commits.length - 1) index = -1;
    const step = (): void => {
      index++;
      const commit = commits[index];
      if (!commit) {
        this.stop();
        this.setRecent(true);
        return;
      }
      this.choose(commit, false);
      this.timer = window.setTimeout(step, reducedMotion() ? STEP_MS * 1.5 : STEP_MS);
      this.renderControls();
    };
    this.timer = window.setTimeout(step, 0);
    this.renderControls();
  }

  private stop(): void {
    if (this.timer !== null) window.clearTimeout(this.timer);
    this.timer = null;
  }

  private onKey(event: KeyboardEvent): void {
    const commits = this.sampled();
    if (commits.length === 0) return;
    const index = commits.findIndex((commit) => commit.sha === this.selected);
    const rtl = textDirection() === 'rtl';
    let next = -1;
    if (event.key === (rtl ? 'ArrowLeft' : 'ArrowRight'))
      next = Math.min(commits.length - 1, index + 1);
    else if (event.key === (rtl ? 'ArrowRight' : 'ArrowLeft')) next = Math.max(0, index - 1);
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = commits.length - 1;
    const commit = commits[next];
    if (!commit) return;
    event.preventDefault();
    event.stopPropagation();
    this.stop();
    this.choose(commit, true);
  }
}
