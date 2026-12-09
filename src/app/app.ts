import { browserStorage, TieredCache } from '../github/cache.ts';
import { GitHubClient } from '../github/client.ts';
import type { RepoRef } from '../github/repoRef.ts';
import { formatRepo, parseRepoInput, sameRepo } from '../github/repoRef.ts';
import type { StringKey } from '../i18n/en.ts';
import { t, tn } from '../i18n/i18n.ts';
import { createPlaceholderSkyline } from '../render/placeholder.ts';
import { Stage } from '../render/stage.ts';
import { h } from '../ui/dom.ts';
import type { ErrorContext } from '../ui/errorMessages.ts';
import { describeError, InvalidInputError } from '../ui/errorMessages.ts';
import { RateIndicator } from '../ui/rateIndicator.ts';
import { StatusCard } from '../ui/statusCard.ts';
import { TokenDialog } from '../ui/tokenDialog.ts';
import type { LoadStep } from './loadRepository.ts';
import { loadRepository } from './loadRepository.ts';
import { formatRoute, parseRoute } from './router.ts';

const STEP_MESSAGES: Record<LoadStep, StringKey> = {
  repo: 'load.repo',
  commits: 'load.commits',
  tree: 'load.tree',
  languages: 'load.languages',
};

/** Top-level controller: owns the GitHub client, the 3D stage and the UI chrome. */
export class App {
  private readonly client: GitHubClient;
  private readonly stage: Stage;
  private readonly status = new StatusCard();
  private readonly rate = new RateIndicator();
  private readonly tokenDialog: TokenDialog;
  private readonly input: HTMLInputElement;
  private currentLoad: AbortController | null = null;
  private currentRepo: RepoRef | null = null;

  constructor(root: HTMLElement) {
    this.client = new GitHubClient({ cache: new TieredCache({ storage: browserStorage() }) });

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
      h('aside', { class: 'side-panel' }, this.status.element),
      this.tokenDialog.element,
    );

    this.stage = new Stage(viewport);
    this.stage.scene.add(createPlaceholderSkyline());
    this.stage.controls.autoRotate = true;
    this.stage.controls.autoRotateSpeed = 0.4;
  }

  start(): void {
    this.client.onRateLimitChange((info) => {
      this.rate.update(info, this.client.hasToken);
    });
    window.addEventListener('hashchange', () => {
      this.applyRoute();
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

  private async load(ref: RepoRef): Promise<void> {
    this.currentLoad?.abort();
    const controller = new AbortController();
    this.currentLoad = controller;
    this.currentRepo = ref;
    try {
      const data = await loadRepository(this.client, ref, {
        signal: controller.signal,
        onStep: (step) => {
          this.status.showProgress(t(STEP_MESSAGES[step]));
        },
      });
      if (controller.signal.aborted) {
        return;
      }
      const notes = [
        data.apiRequests === 0 ? t('load.cached') : tn('summary.requests', data.apiRequests),
      ];
      if (data.tree.truncated) {
        notes.push(t('load.truncated'));
      }
      this.status.showSummary(data, notes);
      document.title = `${data.info.fullName} · ${t('app.name')}`;
    } catch (error) {
      if (controller.signal.aborted) {
        return;
      }
      this.currentRepo = null;
      this.status.showError(describeError(error, this.errorContext()), () => {
        void this.load(ref);
      });
    }
  }
}
