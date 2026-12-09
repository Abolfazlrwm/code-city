import './quests.css';
import { reportFor } from '../analysis/architecture/cache.ts';
import type { CityAnalysis } from '../analysis/cityAnalysis.ts';
import { moduleName } from '../explorer/findingText.ts';
import type { TreeFile } from '../github/types.ts';
import type { StringKey } from '../i18n/en.ts';
import { t } from '../i18n/i18n.ts';
import type { ActivityData } from '../model/activity.ts';
import type { CityModel } from '../model/cityModel.ts';
import { h, icon, replaceChildren } from '../ui/dom.ts';
import type { Quest, QuestId, QuestProgress } from './quests.ts';
import { checkQuest, parseStoredQuests, planQuests } from './quests.ts';

/** The city the quests are about. */
export interface QuestCity {
  readonly repo: string;
  readonly model: CityModel;
  readonly files: readonly TreeFile[];
  readonly analysis: CityAnalysis | null;
  readonly activity: ActivityData | null;
}

export interface QuestHost {
  /** Single out files in the city and fly to them ("show me"). */
  showMe(paths: readonly string[]): void;
  clearCity(): void;
  close(): void;
}

const STORAGE_PREFIX = 'codecity:quests:';

function storage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** The last part of a path, for short feedback lines. */
function fileName(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1);
}

/**
 * City Quests: one challenge at a time, answered by selecting buildings in
 * the city. Hints come one by one; "show me" lights the answer up. Progress
 * is kept per repository in this browser.
 */
export class QuestPanel {
  readonly element: HTMLElement;
  private readonly host: QuestHost;
  private readonly progressLine = h('span', { class: 'quest-progress' });
  private readonly list = h('div', {
    class: 'quest-list',
    attrs: { role: 'group' },
    i18nAttrs: { 'aria-label': 'quest.list' },
  });
  private readonly body = h('div', { class: 'quest-body' });
  private readonly feedback = h('p', { class: 'quest-feedback', attrs: { 'aria-live': 'polite' } });
  private city: QuestCity | null = null;
  private quests: Quest[] = [];
  private progress = new Map<QuestId, QuestProgress>();
  private hints = new Map<QuestId, number>();
  private active: QuestId | null = null;
  private token = 0;

  constructor(host: QuestHost) {
    this.host = host;
    this.element = h(
      'aside',
      {
        class: 'quest-panel',
        id: 'quest-panel',
        attrs: { 'aria-labelledby': 'quest-title', tabindex: '-1' },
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
        { class: 'quest-head' },
        h(
          'div',
          {},
          h('p', { class: 'atlas-eyebrow', id: 'quest-title', i18n: 'quest.eyebrow' }),
          this.progressLine,
        ),
        h(
          'button',
          {
            class: 'button ghost icon-only',
            attrs: { type: 'button' },
            i18nAttrs: { title: 'quest.close', 'aria-label': 'quest.close' },
            on: {
              click: () => {
                this.host.close();
              },
            },
          },
          icon('close'),
        ),
      ),
      this.list,
      this.body,
    );
    this.element.hidden = true;
  }

  get visible(): boolean {
    return !this.element.hidden;
  }

  async show(city: QuestCity): Promise<void> {
    this.element.hidden = false;
    const token = ++this.token;
    if (this.city?.repo !== city.repo) {
      this.city = city;
      this.quests = [];
      replaceChildren(this.body, h('p', { class: 'quest-note', i18n: 'quest.loading' }));
      replaceChildren(this.list);
      this.progressLine.textContent = '';
    }
    this.city = city;
    const report = await reportFor({
      files: city.files,
      analysis: city.analysis,
      activity: city.activity,
    });
    if (token !== this.token) return;
    this.quests = planQuests({ model: city.model, report, activity: city.activity });
    const done = new Set(
      parseStoredQuests(storage()?.getItem(STORAGE_PREFIX + city.repo) ?? null).done,
    );
    for (const quest of this.quests) {
      const known = this.progress.get(quest.id);
      if (done.has(quest.id))
        this.progress.set(quest.id, { step: quest.targets.length, done: true });
      else if (!known || known.done) this.progress.set(quest.id, { step: 0, done: false });
    }
    if (this.active === null || !this.quests.some((quest) => quest.id === this.active)) {
      this.active =
        this.quests.find((quest) => !this.progressOf(quest).done)?.id ?? this.quests[0]?.id ?? null;
    }
    this.render();
  }

  hide(): void {
    this.token++;
    this.element.hidden = true;
    this.host.clearCity();
  }

  refresh(): void {
    if (this.visible) this.render();
  }

  /** The visitor selected a building (null: the selection was cleared). */
  check(path: string | null): void {
    const quest = this.activeQuest();
    if (!this.visible || !quest || path === null) return;
    const before = this.progressOf(quest);
    if (before.done) return;
    const after = checkQuest(quest, before, path);
    this.progress.set(quest.id, after);
    if (after.done) {
      this.save();
      this.host.clearCity();
      this.feedback.textContent = '';
      this.render();
      this.body.querySelector<HTMLElement>('.quest-next')?.focus({ preventScroll: true });
      return;
    }
    this.render();
    this.feedback.textContent =
      after.step > before.step
        ? t('quest.found', { file: fileName(path) })
        : t('quest.wrong', { file: fileName(path) });
  }

  private activeQuest(): Quest | undefined {
    return this.quests.find((quest) => quest.id === this.active);
  }

  private progressOf(quest: Quest): QuestProgress {
    return this.progress.get(quest.id) ?? { step: 0, done: false };
  }

  private save(): void {
    const city = this.city;
    if (!city) return;
    const done = this.quests
      .filter((quest) => this.progressOf(quest).done)
      .map((quest) => quest.id);
    try {
      storage()?.setItem(STORAGE_PREFIX + city.repo, JSON.stringify({ done }));
    } catch {
      // Private mode or a full storage: progress lasts for this visit only.
    }
  }

  private render(): void {
    const quests = this.quests;
    if (quests.length === 0) {
      this.progressLine.textContent = '';
      replaceChildren(this.list);
      replaceChildren(this.body, h('p', { class: 'quest-note', i18n: 'quest.none' }));
      return;
    }
    const solved = quests.filter((quest) => this.progressOf(quest).done).length;
    this.progressLine.textContent = t('quest.progress', { done: solved, total: quests.length });
    replaceChildren(
      this.list,
      ...quests.map((quest, index) => {
        const done = this.progressOf(quest).done;
        return h(
          'button',
          {
            class: 'quest-chip',
            attrs: {
              type: 'button',
              'aria-pressed': quest.id === this.active ? 'true' : 'false',
              title: t(`quest.${quest.id}.title`),
            },
            dataset: { done: done ? 'true' : 'false' },
            on: {
              click: () => {
                this.active = quest.id;
                this.feedback.textContent = '';
                this.host.clearCity();
                this.render();
              },
            },
          },
          h('span', {
            class: 'quest-mark',
            text: done ? '✓' : String(index + 1),
            attrs: { 'aria-hidden': 'true' },
          }),
          h('span', { class: 'quest-chip-label', text: t(`quest.${quest.id}.title`) }),
          done ? h('span', { class: 'visually-hidden', i18n: 'quest.solved' }) : null,
        );
      }),
    );
    const quest = this.activeQuest();
    if (!quest) return;
    const progress = this.progressOf(quest);
    replaceChildren(
      this.body,
      h('h3', { class: 'quest-title', text: t(`quest.${quest.id}.title`) }),
      h('p', { class: 'quest-prompt', text: this.text(quest, 'prompt') }),
      quest.ordered && !progress.done
        ? h('p', {
            class: 'quest-step',
            text: t('quest.step', { step: progress.step + 1, total: quest.targets.length }),
          })
        : null,
      progress.done ? this.solved(quest, solved === quests.length) : this.playing(quest),
      this.feedback,
    );
  }

  private playing(quest: Quest): HTMLElement {
    const shown = this.hints.get(quest.id) ?? 0;
    return h(
      'div',
      { class: 'quest-play' },
      shown > 0
        ? h(
            'ul',
            { class: 'quest-hints' },
            ...Array.from({ length: shown }, (_, i) =>
              h('li', { text: this.text(quest, i === 0 ? 'hint1' : 'hint2') }),
            ),
          )
        : null,
      h(
        'div',
        { class: 'quest-actions' },
        shown < 2
          ? h('button', {
              class: 'button ghost',
              i18n: shown === 0 ? 'quest.hint' : 'quest.hintMore',
              attrs: { type: 'button' },
              on: {
                click: () => {
                  this.hints.set(quest.id, shown + 1);
                  this.render();
                },
              },
            })
          : null,
        h('button', {
          class: 'button ghost',
          i18n: 'quest.reveal',
          attrs: { type: 'button' },
          on: {
            click: () => {
              const step = this.progressOf(quest).step;
              this.host.showMe(quest.ordered ? quest.targets.slice(step, step + 1) : quest.targets);
              this.feedback.textContent = t('quest.revealed');
            },
          },
        }),
      ),
    );
  }

  private solved(quest: Quest, all: boolean): HTMLElement {
    const next = this.quests.find((other) => !this.progressOf(other).done);
    return h(
      'div',
      { class: 'quest-solved' },
      h('p', { class: 'quest-badge', i18n: 'quest.solved' }),
      h('p', { class: 'quest-explanation', text: this.text(quest, 'done') }),
      h(
        'div',
        { class: 'quest-actions' },
        next
          ? h('button', {
              class: 'button primary quest-next',
              i18n: 'quest.next',
              attrs: { type: 'button' },
              on: {
                click: () => {
                  this.active = next.id;
                  this.feedback.textContent = '';
                  this.render();
                },
              },
            })
          : h('p', { class: 'quest-note', i18n: 'quest.all' }),
        all
          ? h('button', {
              class: 'button ghost',
              i18n: 'quest.reset',
              attrs: { type: 'button' },
              on: {
                click: () => {
                  for (const item of this.quests)
                    this.progress.set(item.id, { step: 0, done: false });
                  this.hints.clear();
                  this.active = this.quests[0]?.id ?? null;
                  this.save();
                  this.render();
                },
              },
            })
          : null,
      ),
    );
  }

  /** A quest's prompt, hint or explanation with its facts filled in. */
  private text(quest: Quest, part: 'prompt' | 'hint1' | 'hint2' | 'done'): string {
    const facts: Record<string, string | number> = { ...quest.facts, area: moduleName(quest.area) };
    if (typeof facts.module === 'string') facts.module = moduleName(facts.module);
    if (quest.id === 'chain') {
      facts.next = quest.targets[this.progressOf(quest).step] ?? quest.targets[0] ?? '';
    }
    let key = `quest.${quest.id}.${part}` as StringKey;
    if (quest.id === 'largest-module' && part === 'done' && facts.layer === -1) {
      key = 'quest.largest-module.doneNoLayer';
    }
    return t(key, facts);
  }
}
