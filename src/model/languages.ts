export type LanguageCategory = 'code' | 'markup' | 'data' | 'docs' | 'config' | 'binary' | 'other';

/** Which regex import extractor understands this language (roads are built from these). */
export type ImportFamily = 'js' | 'python' | 'c' | 'go';

export interface LanguageInfo {
  readonly name: string;
  /** GitHub Linguist color. */
  readonly color: string;
  readonly category: LanguageCategory;
  readonly importFamily: ImportFamily | null;
}

interface Definition {
  color: string;
  category: LanguageCategory;
  extensions?: string[];
  filenames?: string[];
  importFamily?: ImportFamily;
}

// Colors follow github-linguist so the legend matches what people see on GitHub.
const DEFINITIONS: Record<string, Definition> = {
  TypeScript: {
    color: '#3178c6',
    category: 'code',
    extensions: ['ts', 'tsx', 'mts', 'cts'],
    importFamily: 'js',
  },
  JavaScript: {
    color: '#f1e05a',
    category: 'code',
    extensions: ['js', 'jsx', 'mjs', 'cjs'],
    importFamily: 'js',
  },
  Vue: { color: '#41b883', category: 'code', extensions: ['vue'], importFamily: 'js' },
  Svelte: { color: '#ff3e00', category: 'code', extensions: ['svelte'], importFamily: 'js' },
  Astro: { color: '#ff5a03', category: 'code', extensions: ['astro'], importFamily: 'js' },
  Python: {
    color: '#3572a5',
    category: 'code',
    extensions: ['py', 'pyi', 'pyw', 'pyx'],
    importFamily: 'python',
  },
  Go: { color: '#00add8', category: 'code', extensions: ['go'], importFamily: 'go' },
  C: { color: '#555555', category: 'code', extensions: ['c', 'h'], importFamily: 'c' },
  'C++': {
    color: '#f34b7d',
    category: 'code',
    extensions: ['cc', 'cpp', 'cxx', 'c++', 'hh', 'hpp', 'hxx', 'h++', 'ipp', 'tpp', 'inl'],
    importFamily: 'c',
  },
  'Objective-C': { color: '#438eff', category: 'code', extensions: ['m'], importFamily: 'c' },
  'Objective-C++': { color: '#6866fb', category: 'code', extensions: ['mm'], importFamily: 'c' },
  CUDA: { color: '#3a4e3a', category: 'code', extensions: ['cu', 'cuh'], importFamily: 'c' },
  'C#': { color: '#178600', category: 'code', extensions: ['cs', 'csx'] },
  Java: { color: '#b07219', category: 'code', extensions: ['java'] },
  Kotlin: { color: '#a97bff', category: 'code', extensions: ['kt', 'kts'] },
  Scala: { color: '#c22d40', category: 'code', extensions: ['scala', 'sc'] },
  Groovy: { color: '#4298b8', category: 'code', extensions: ['groovy', 'gradle'] },
  Swift: { color: '#f05138', category: 'code', extensions: ['swift'] },
  Rust: { color: '#dea584', category: 'code', extensions: ['rs'] },
  Ruby: {
    color: '#701516',
    category: 'code',
    extensions: ['rb', 'rake', 'gemspec'],
    filenames: ['gemfile', 'rakefile'],
  },
  PHP: { color: '#4f5d95', category: 'code', extensions: ['php', 'phtml'] },
  Dart: { color: '#00b4ab', category: 'code', extensions: ['dart'] },
  Lua: { color: '#000080', category: 'code', extensions: ['lua'] },
  Perl: { color: '#0298c3', category: 'code', extensions: ['pl', 'pm'] },
  R: { color: '#198ce7', category: 'code', extensions: ['r'] },
  Julia: { color: '#a270ba', category: 'code', extensions: ['jl'] },
  Haskell: { color: '#5e5086', category: 'code', extensions: ['hs', 'lhs'] },
  Elixir: { color: '#6e4a7e', category: 'code', extensions: ['ex', 'exs'] },
  Erlang: { color: '#b83998', category: 'code', extensions: ['erl', 'hrl'] },
  Clojure: { color: '#db5855', category: 'code', extensions: ['clj', 'cljs', 'cljc', 'edn'] },
  'F#': { color: '#b845fc', category: 'code', extensions: ['fs', 'fsi', 'fsx'] },
  OCaml: { color: '#ef7a08', category: 'code', extensions: ['ml', 'mli'] },
  Elm: { color: '#60b5cc', category: 'code', extensions: ['elm'] },
  Zig: { color: '#ec915c', category: 'code', extensions: ['zig'] },
  Nim: { color: '#ffc200', category: 'code', extensions: ['nim'] },
  Solidity: { color: '#aa6746', category: 'code', extensions: ['sol'] },
  Assembly: { color: '#6e4c13', category: 'code', extensions: ['asm', 's'] },
  Fortran: { color: '#4d41b1', category: 'code', extensions: ['f', 'f90', 'f95', 'for'] },
  'Visual Basic': { color: '#945db7', category: 'code', extensions: ['vb', 'bas'] },
  CoffeeScript: { color: '#244776', category: 'code', extensions: ['coffee'] },
  GLSL: {
    color: '#5686a5',
    category: 'code',
    extensions: ['glsl', 'vert', 'frag', 'wgsl', 'hlsl'],
  },
  Shell: {
    color: '#89e051',
    category: 'code',
    extensions: ['sh', 'bash', 'zsh', 'fish', 'ksh'],
  },
  PowerShell: { color: '#012456', category: 'code', extensions: ['ps1', 'psm1', 'psd1'] },
  Batchfile: { color: '#c1f12e', category: 'code', extensions: ['bat', 'cmd'] },
  SQL: { color: '#e38c00', category: 'code', extensions: ['sql'] },
  'Vim Script': { color: '#199f4b', category: 'code', extensions: ['vim'] },
  'Emacs Lisp': { color: '#c065db', category: 'code', extensions: ['el'] },
  'Jupyter Notebook': { color: '#da5b0b', category: 'code', extensions: ['ipynb'] },
  HTML: { color: '#e34c26', category: 'markup', extensions: ['html', 'htm', 'xhtml'] },
  EJS: { color: '#a91e50', category: 'markup', extensions: ['ejs'] },
  Handlebars: { color: '#f7931e', category: 'markup', extensions: ['hbs', 'handlebars'] },
  Pug: { color: '#a86454', category: 'markup', extensions: ['pug', 'jade'] },
  Mustache: { color: '#724b3b', category: 'markup', extensions: ['mustache'] },
  Liquid: { color: '#67b8de', category: 'markup', extensions: ['liquid'] },
  Jinja: { color: '#a52a22', category: 'markup', extensions: ['jinja', 'jinja2', 'j2'] },
  Twig: { color: '#c1d026', category: 'markup', extensions: ['twig'] },
  CSS: { color: '#563d7c', category: 'markup', extensions: ['css'] },
  SCSS: { color: '#c6538c', category: 'markup', extensions: ['scss', 'sass'] },
  Less: { color: '#1d365d', category: 'markup', extensions: ['less'] },
  SVG: { color: '#ff9900', category: 'markup', extensions: ['svg'] },
  XML: { color: '#0060ac', category: 'data', extensions: ['xml', 'xsd', 'xsl', 'plist'] },
  JSON: {
    color: '#292929',
    category: 'data',
    extensions: ['json', 'jsonc', 'json5', 'geojson', 'webmanifest'],
  },
  YAML: { color: '#cb171e', category: 'config', extensions: ['yml', 'yaml'] },
  TOML: { color: '#9c4221', category: 'config', extensions: ['toml'] },
  INI: { color: '#d1dbe0', category: 'config', extensions: ['ini', 'cfg', 'conf', 'properties'] },
  GraphQL: { color: '#e10098', category: 'code', extensions: ['graphql', 'gql'] },
  'Protocol Buffer': { color: '#4a90d9', category: 'data', extensions: ['proto'] },
  HCL: { color: '#844fba', category: 'config', extensions: ['tf', 'hcl', 'tfvars'] },
  Nix: { color: '#7e7eff', category: 'config', extensions: ['nix'] },
  Dockerfile: {
    color: '#384d54',
    category: 'config',
    extensions: ['dockerfile'],
    filenames: ['dockerfile', 'containerfile'],
  },
  Makefile: {
    color: '#427819',
    category: 'config',
    extensions: ['mk', 'mak'],
    filenames: ['makefile', 'gnumakefile'],
  },
  CMake: {
    color: '#da3434',
    category: 'config',
    extensions: ['cmake'],
    filenames: ['cmakelists.txt'],
  },
  Markdown: { color: '#083fa1', category: 'docs', extensions: ['md', 'markdown', 'mdown'] },
  MDX: { color: '#fcb32c', category: 'docs', extensions: ['mdx'] },
  reStructuredText: { color: '#141414', category: 'docs', extensions: ['rst'] },
  TeX: { color: '#3d6117', category: 'docs', extensions: ['tex', 'sty', 'cls', 'bib'] },
  Text: {
    color: '#a0a8b8',
    category: 'docs',
    extensions: ['txt', 'text', 'csv', 'tsv', 'log', 'tmpl', 'tpl'],
    filenames: [
      ...['license', 'licence', 'copying', 'authors', 'notice', 'changelog', 'readme'],
      ...['contributors', 'maintainers', 'codeowners', '.gitkeep', '.keep'],
    ],
  },
  EditorConfig: { color: '#fff1f2', category: 'config', filenames: ['.editorconfig'] },
  'NPM Config': { color: '#cb3837', category: 'config', filenames: ['.npmrc', '.yarnrc'] },
  Dotenv: {
    color: '#e5d559',
    category: 'config',
    filenames: ['.env', '.env.example', '.env.sample', '.env.local', '.env.template'],
  },
  'Git Config': {
    color: '#f44d27',
    category: 'config',
    filenames: ['.gitattributes', '.gitmodules', '.gitconfig', '.mailmap'],
  },
  'Ignore List': {
    color: '#000000',
    category: 'config',
    filenames: ['.gitignore', '.npmignore', '.dockerignore', '.prettierignore', '.eslintignore'],
  },
  Binary: {
    color: '#6e7681',
    category: 'binary',
    extensions: [
      ...['png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'ico', 'bmp', 'tif', 'tiff', 'psd'],
      ...['pdf', 'zip', 'gz', 'tgz', 'bz2', 'xz', '7z', 'rar', 'jar', 'war', 'class'],
      ...['o', 'a', 'so', 'dll', 'dylib', 'exe', 'bin', 'dat', 'pyc', 'wasm', 'node'],
      ...['woff', 'woff2', 'ttf', 'otf', 'eot', 'mp3', 'mp4', 'wav', 'ogg', 'webm'],
      ...['mov', 'avi', 'flac', 'glb', 'fbx', 'blend', 'db', 'sqlite', 'pkl', 'npy'],
      ...['ktx2', 'hdr', 'exr', 'dds', 'tga', 'pack', 'idx', 'keystore', 'p12'],
    ],
  },
};

const OTHER: LanguageInfo = {
  name: 'Other',
  color: '#8b949e',
  category: 'other',
  importFamily: null,
};

const byExtension = new Map<string, LanguageInfo>();
const byFilename = new Map<string, LanguageInfo>();
const byName = new Map<string, LanguageInfo>();

for (const [name, definition] of Object.entries(DEFINITIONS)) {
  const info: LanguageInfo = {
    name,
    color: definition.color,
    category: definition.category,
    importFamily: definition.importFamily ?? null,
  };
  byName.set(name, info);
  for (const extension of definition.extensions ?? []) {
    byExtension.set(extension, info);
  }
  for (const filename of definition.filenames ?? []) {
    byFilename.set(filename, info);
  }
}
byName.set(OTHER.name, OTHER);

/** Detect a file's language from its name (special filenames first, then extension). */
export function detectLanguage(path: string): LanguageInfo {
  const filename = (path.split('/').pop() ?? path).toLowerCase();
  const special = byFilename.get(filename);
  if (special) {
    return special;
  }
  const dot = filename.lastIndexOf('.');
  if (dot >= 0 && dot < filename.length - 1) {
    const known = byExtension.get(filename.slice(dot + 1));
    if (known) {
      return known;
    }
  }
  // Files like "README" or "LICENSE.old" fall back to their stem.
  const stem = dot > 0 ? filename.slice(0, dot) : filename;
  const byStem = byFilename.get(stem);
  if (byStem) {
    return byStem;
  }
  // LICENSE-MIT, README_zh, CHANGELOG-2020… are prose too.
  if (/^(?:license|licence|copying|readme|changelog|authors|contributing)[-_.]/.test(filename)) {
    return byName.get('Text') ?? OTHER;
  }
  return OTHER;
}

const GENERATED_NAMES = new Set([
  'package-lock.json',
  'npm-shrinkwrap.json',
  'yarn.lock',
  'pnpm-lock.yaml',
  'bun.lockb',
  'composer.lock',
  'gemfile.lock',
  'cargo.lock',
  'poetry.lock',
  'pipfile.lock',
  'uv.lock',
  'go.sum',
  'flake.lock',
  'mix.lock',
  'pubspec.lock',
  'podfile.lock',
]);

/**
 * Lockfiles, minified bundles and source maps: machine-written files that
 * should not win "tallest tower" awards.
 */
export function isGeneratedFile(path: string): boolean {
  const filename = (path.split('/').pop() ?? path).toLowerCase();
  return (
    GENERATED_NAMES.has(filename) ||
    filename.endsWith('.lock') ||
    /\.min\.(?:js|css|mjs)$/.test(filename) ||
    filename.endsWith('.map')
  );
}

/** Look up a language by its display name (e.g. from GitHub's languages endpoint). */
export function languageByName(name: string): LanguageInfo | undefined {
  return byName.get(name);
}

/** Typical bytes per line, used to estimate line counts from blob sizes. */
const BYTES_PER_LINE: Record<LanguageCategory, number> = {
  code: 32,
  markup: 40,
  data: 30,
  config: 28,
  docs: 60,
  binary: 0,
  other: 40,
};

/**
 * Estimated line count for a file of `bytes` bytes. Binary files have no
 * lines; for them this returns a size-equivalent figure so they still get a
 * (low, warehouse-like) building.
 */
export function estimateLines(bytes: number, language: LanguageInfo): number {
  if (bytes <= 0) {
    return 0;
  }
  const perLine = BYTES_PER_LINE[language.category] || 400;
  return Math.max(1, Math.round(bytes / perLine));
}
