import { GitHubError } from '../github/errors.ts';
import type { StringKey } from '../i18n/en.ts';
import { formatClock, formatRelativeTime, t } from '../i18n/i18n.ts';

export interface FriendlyError {
  readonly title: string;
  readonly body: string;
  readonly hints: readonly string[];
  /** Epoch ms after which retrying makes sense (rate limits). */
  readonly retryAt?: number;
  readonly kind: string;
}

export interface ErrorContext {
  readonly now: number;
  readonly hasToken: boolean;
  /** Known quota size, for the message (60 anonymous, 5000 with a token). */
  readonly limit?: number | undefined;
  /** Whether the API-free gallery can be suggested as an alternative. */
  readonly galleryAvailable?: boolean;
}

/** Raised for input that cannot name a repository. */
export class InvalidInputError extends Error {
  override readonly name = 'InvalidInputError';
}

function whenText(target: number, now: number): string {
  return `${formatRelativeTime(target, now)} (${formatClock(target)})`;
}

/** Turn any failure into a title/body/hints triple a visitor can act on. */
export function describeError(error: unknown, context: ErrorContext): FriendlyError {
  if (error instanceof InvalidInputError) {
    return {
      kind: 'invalid-input',
      title: t('error.invalid-input.title'),
      body: t('error.invalid-input.body'),
      hints: [],
    };
  }
  if (!(error instanceof GitHubError)) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      kind: 'unknown',
      title: t('error.unknown.title'),
      body: t('error.unknown.body', { message }),
      hints: [],
    };
  }

  const { now } = context;
  switch (error.kind) {
    case 'rate-limited': {
      const resetAt = error.resetAt ?? now + 60 * 60_000;
      const limit = context.limit ?? (context.hasToken ? 5000 : 60);
      const hints: string[] = [];
      if (context.galleryAvailable === true) {
        hints.push(t('error.rate-limited.hint.gallery'));
      }
      if (!context.hasToken) {
        hints.push(t('error.rate-limited.hint.token'));
      }
      hints.push(t('error.rate-limited.hint.cache'));
      return {
        kind: error.kind,
        title: t('error.rate-limited.title'),
        body: t(
          context.hasToken ? 'error.rate-limited.body.token' : 'error.rate-limited.body.anon',
          {
            limit,
            when: whenText(resetAt, now),
          },
        ),
        hints,
        retryAt: resetAt,
      };
    }
    case 'secondary-rate-limit': {
      const retryAt = now + (error.retryAfterSeconds ?? 60) * 1000;
      return {
        kind: error.kind,
        title: t('error.secondary-rate-limit.title'),
        body: t('error.secondary-rate-limit.body', { when: formatRelativeTime(retryAt, now) }),
        hints: [],
        retryAt,
      };
    }
    default: {
      const titleKey = `error.${error.kind}.title` as StringKey;
      const bodyKey = `error.${error.kind}.body` as StringKey;
      return {
        kind: error.kind,
        title: t(titleKey),
        body: t(bodyKey, { message: error.message }),
        hints: [],
      };
    }
  }
}
