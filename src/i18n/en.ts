/** English UI strings. Keys are shared by every locale; `{name}` marks a parameter. */
export const en = {
  'app.name': 'Code City',
  'app.tagline': 'Any public GitHub repository as an interactive 3D city',

  'form.label': 'GitHub repository',
  'form.placeholder': 'owner/repo or github.com URL',
  'form.submit': 'Build city',
  'form.invalid': 'Use owner/name (for example vitejs/vite) or a github.com URL.',

  'token.button': 'Token',
  'token.title': 'GitHub token (optional)',
  'token.explain':
    'Anonymous visitors get 60 GitHub API requests per hour. A personal access token raises that to 5,000. It stays in this tab’s memory only — never saved, never sent anywhere except api.github.com — and is gone when you reload.',
  'token.placeholder': 'github_pat_… or ghp_…',
  'token.save': 'Use token',
  'token.clear': 'Forget token',
  'token.active': 'Token active (memory only)',
  'token.none': 'No token — anonymous access',

  'rate.label': 'GitHub API',
  'rate.remaining': '{remaining}/{limit} requests left',
  'rate.resets': 'resets {when}',
  'rate.unknown': 'quota not checked yet',

  'load.repo': 'Reading repository…',
  'load.commits': 'Reading recent commits…',
  'load.tree': 'Reading file tree…',
  'load.languages': 'Reading languages…',
  'load.done': 'Loaded {files} files from {repo}',
  'load.cached': 'Loaded from cache — no API requests used',
  'load.stale': 'Showing cached data: GitHub could not be reached',
  'load.truncated':
    'GitHub truncated this tree (very large repository); some files are missing from the city.',

  'summary.files.one': '{count} file',
  'summary.files.other': '{count} files',
  'summary.languages.one': '{count} language',
  'summary.languages.other': '{count} languages',
  'summary.stars.one': '{count} star',
  'summary.stars.other': '{count} stars',
  'summary.requests.one': '{count} API request used',
  'summary.requests.other': '{count} API requests used',

  'error.invalid-input.title': 'That is not a repository name',
  'error.invalid-input.body':
    'Type owner/name (for example vitejs/vite) or paste a github.com link.',
  'error.rate-limited.title': 'GitHub’s hourly limit is used up',
  'error.rate-limited.body.anon':
    'Anonymous visitors get {limit} GitHub API requests per hour per IP address, and they are all used. The limit resets {when}.',
  'error.rate-limited.body.token':
    'Your token’s hourly quota of {limit} requests is used up. It resets {when}.',
  'error.rate-limited.hint.gallery': 'Explore the gallery — it needs no API requests.',
  'error.rate-limited.hint.token':
    'Add a personal access token (kept in memory only) for 5,000 requests per hour.',
  'error.rate-limited.hint.cache': 'Cities you already built still open instantly from cache.',
  'error.secondary-rate-limit.title': 'GitHub asked us to slow down',
  'error.secondary-rate-limit.body':
    'Too many requests in a short time triggered GitHub’s abuse protection. Try again {when}.',
  'error.not-found.title': 'Repository not found',
  'error.not-found.body':
    'Check the spelling. Private repositories cannot be shown — GitHub reports them as missing.',
  'error.private-repository.title': 'Private repository',
  'error.private-repository.body': 'Code City only visualizes public repositories.',
  'error.bad-token.title': 'GitHub rejected the token',
  'error.bad-token.body': 'The token is invalid or expired. Remove it or paste a new one.',
  'error.forbidden.title': 'Access denied',
  'error.forbidden.body': 'GitHub refused the request: {message}',
  'error.unavailable.title': 'Repository unavailable',
  'error.unavailable.body': 'GitHub blocks access to this repository (HTTP 451).',
  'error.empty-repository.title': 'Empty repository',
  'error.empty-repository.body':
    'This repository has no commits yet, so there is nothing to build.',
  'error.network.title': 'Cannot reach GitHub',
  'error.network.body':
    'Check your internet connection or any content blocker that may block api.github.com, then try again.',
  'error.server.title': 'GitHub is having trouble',
  'error.server.body': 'GitHub answered with a server error. Try again in a minute.',
  'error.aborted.title': 'Cancelled',
  'error.aborted.body': 'The request was cancelled.',
  'error.unknown.title': 'Something went wrong',
  'error.unknown.body': '{message}',
  'error.retry': 'Try again',

  'info.block': 'Block of',
  'info.language': 'Language',
  'info.size': 'Size',
  'info.lines': 'Lines',
  'info.linesAverage': 'Lines (average)',
  'info.estimated': '~{value} (estimated from size)',
  'info.lastChange': 'Last change',
  'info.lastChange.after': 'after {date}',
  'info.lastChange.before': 'before {date}',
  'info.unknown': 'unknown',
  'info.lastCommit': 'Last commit',
  'info.commits': 'Sampled commits',
  'info.fixes': 'Bug-fix commits',
  'info.files': 'Files',
  'info.folder': 'Folder',
  'info.root': 'Repository root',
  'info.openOnGitHub': 'Open on GitHub',
  'info.close': 'Close',

  'city.legend': 'Buildings by language',
  'height.label': 'Building height',
  'height.sqrt': '√ lines',
  'height.linear': 'Lines',
  'height.log': 'log lines',
  'summary.bytes': 'Language breakdown by bytes (GitHub Linguist)',
  'city.blocks': '{count} small files merged into blocks to keep the city smooth',
  'load.activity': 'Reading recent commit activity…',
  'load.activityDone': 'Activity from {count} sampled commits',
  'load.activityPartial': 'Activity is partial: the API quota ran low',
  'load.analysis': 'Reading source files for exact lines and imports… {done}/{total}',
  'load.analysisFailed':
    'Source files could not be downloaded from raw.githubusercontent.com, so heights are estimated from file sizes.',
  'roads.toggle': 'Dependency roads',
  'roads.summary': '{edges} dependency roads from {files} analyzed files',
  'roads.none': 'No imports between files of this repository were found in the analyzed files.',
  'roads.legend': 'Roads run from the importing file (cyan) to the imported one (amber).',

  'time.button': '⏳ Time travel',
  'time.hint':
    'Replay the city from its first commit (about {count} API requests, fewer when cached)',
  'time.title': 'Time travel',
  'time.slider': 'Position in history',
  'time.speed': 'Playback speed',
  'time.play': 'Play',
  'time.pause': 'Pause',
  'time.exit': 'Back to now',
  'time.loading': 'Reconstructing history… {done}/{total}',
  'time.noQuota.title': 'Not enough API quota for time travel',
  'time.noQuota.body':
    'Replaying history needs about {count} GitHub API requests. Add a token, or try again {when}.',
  'time.tooShort': 'This repository has too little history to replay.',
  'time.partial': 'Some moments of history could not be loaded; the replay skips them.',
  'time.ready': 'History: {count} moments from {from} to {to}',
} as const;

export type StringKey = keyof typeof en;
export type StringTable = Record<StringKey, string>;
