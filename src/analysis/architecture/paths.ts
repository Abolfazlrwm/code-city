import { isTestPath } from '../../model/insights.ts';
import { isGeneratedFile } from '../../model/languages.ts';

/**
 * What a file is for, judged from its path alone. Architecture findings are
 * about the product: tests, examples, vendored libraries and repository
 * tooling are kept out of layers, hubs and coupling.
 */
export type PathRole = 'product' | 'test' | 'example' | 'vendor' | 'tooling';

const EXAMPLE_DIR =
  /(?:^|\/)(?:examples?|samples?|demos?|playgrounds?|benchmarks?|bench|fixtures?|__fixtures__|testdata|__mocks__|mocks?)\//i;
const VENDOR_DIR =
  /(?:^|\/)(?:vendor|vendored|third[_-]party|external|deps|node_modules|bower_components)\//i;
const TOOLING =
  /^(?:scripts?|tools?|hack)\/|(?:^|\/)[^/]*\.config\.[cm]?[jt]sx?$|(?:^|\/)(?:dangerfile|gulpfile|gruntfile|jakefile)\.[cm]?[jt]s$|(?:^|\/)(?:setup|noxfile|fabfile|conftest|tasks)\.py$/i;

export function pathRole(path: string): PathRole {
  if (VENDOR_DIR.test(path)) return 'vendor';
  if (isTestPath(path)) return 'test';
  if (EXAMPLE_DIR.test(path)) return 'example';
  if (TOOLING.test(path)) return 'tooling';
  return 'product';
}

/** Tests, examples, vendored code and tooling: code around the product rather than the product. */
export function isSupportPath(path: string): boolean {
  return pathRole(path) !== 'product';
}

const GENERATED_SOURCE =
  /(?:^|\/)(?:generated|__generated__)\/|\.pb\.(?:go|cc|h|ts|js)$|_pb2(?:_grpc)?\.pyi?$|[._-](?:generated|gen)\.[a-z]+$|(?:^|\/)zz_generated[^/]*$|(?:^|\/)z(?:errors|syscall|sysnum|types)_[^/]+\.go$/i;

/** Machine-written by its name: lockfiles, minified bundles, protobuf output, `*_gen.go`… */
export function looksGenerated(path: string): boolean {
  return isGeneratedFile(path) || GENERATED_SOURCE.test(path);
}

/** Files that are normally imported by nothing: entry points, package markers, tool configs. */
const ENTRY_POINT =
  /(?:^|\/)(?:index|main|cli|app|server|setup|manage|__main__|__init__|conftest|wsgi|asgi|run|start)\.[a-z0-9]+$|(?:^|\/)[^/]*\.(?:config|conf)\.[a-z]+$/i;

export function isEntryPoint(path: string): boolean {
  return ENTRY_POINT.test(path);
}
