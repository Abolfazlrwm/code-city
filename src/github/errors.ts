import { parseRateLimitHeaders, parseRetryAfter } from './rateLimit.ts';

export type GitHubErrorKind =
  /** The hourly primary quota is used up. */
  | 'rate-limited'
  /** GitHub's abuse protection kicked in (too many requests too quickly). */
  | 'secondary-rate-limit'
  /** The repository does not exist, or it is private. */
  | 'not-found'
  /** A token was supplied but GitHub rejected it. */
  | 'bad-token'
  | 'forbidden'
  /** Blocked for legal reasons (HTTP 451). */
  | 'unavailable'
  /** The repository has no commits yet (HTTP 409). */
  | 'empty-repository'
  /** Private repositories are deliberately unsupported. */
  | 'private-repository'
  /** Offline, DNS failure, CORS rejection… */
  | 'network'
  | 'server'
  | 'aborted'
  | 'unknown';

export interface GitHubErrorDetails {
  status?: number;
  /** Epoch ms when a primary rate limit resets. */
  resetAt?: number;
  retryAfterSeconds?: number;
  cause?: unknown;
}

export class GitHubError extends Error {
  override readonly name = 'GitHubError';
  readonly kind: GitHubErrorKind;
  readonly status: number | undefined;
  readonly resetAt: number | undefined;
  readonly retryAfterSeconds: number | undefined;

  constructor(kind: GitHubErrorKind, message: string, details: GitHubErrorDetails = {}) {
    super(message, details.cause === undefined ? undefined : { cause: details.cause });
    this.kind = kind;
    this.status = details.status;
    this.resetAt = details.resetAt;
    this.retryAfterSeconds = details.retryAfterSeconds;
  }

  get isRateLimit(): boolean {
    return this.kind === 'rate-limited' || this.kind === 'secondary-rate-limit';
  }
}

export function isGitHubError(value: unknown): value is GitHubError {
  return value instanceof GitHubError;
}

/** Map a failed GitHub response to a typed error. */
export function classifyErrorResponse(
  status: number,
  headers: Headers,
  bodyMessage: string,
  now: number,
): GitHubError {
  const message = bodyMessage || `GitHub responded with HTTP ${status}`;

  if (status === 401) {
    return new GitHubError('bad-token', message, { status });
  }
  if (status === 403 || status === 429) {
    const retryAfter = parseRetryAfter(headers, now);
    const rate = parseRateLimitHeaders(headers);
    if (/secondary rate limit|abuse/i.test(bodyMessage) || retryAfter !== null) {
      return new GitHubError('secondary-rate-limit', message, {
        status,
        retryAfterSeconds: retryAfter ?? 60,
      });
    }
    if (rate?.remaining === 0 || /rate limit/i.test(bodyMessage)) {
      return new GitHubError('rate-limited', message, {
        status,
        ...(rate ? { resetAt: rate.resetAt } : {}),
      });
    }
    return new GitHubError('forbidden', message, { status });
  }
  if (status === 404) {
    return new GitHubError('not-found', message, { status });
  }
  if (status === 409) {
    return new GitHubError('empty-repository', message, { status });
  }
  if (status === 451) {
    return new GitHubError('unavailable', message, { status });
  }
  if (status >= 500) {
    return new GitHubError('server', message, { status });
  }
  return new GitHubError('unknown', message, { status });
}

/** Wrap a thrown fetch failure (network error or abort) in a GitHubError. */
export function wrapFetchFailure(error: unknown): GitHubError {
  if (error instanceof GitHubError) {
    return error;
  }
  if (error instanceof DOMException && error.name === 'AbortError') {
    return new GitHubError('aborted', 'Request was cancelled', { cause: error });
  }
  const message = error instanceof Error ? error.message : String(error);
  return new GitHubError('network', message, { cause: error });
}
