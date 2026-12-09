import { describe, expect, it } from 'vitest';
import expressJson from '../../../public/gallery/expressjs__express.json?raw';
import flaskJson from '../../../public/gallery/pallets__flask.json?raw';
import ginJson from '../../../public/gallery/gin-gonic__gin.json?raw';
import redisJson from '../../../public/gallery/redis__redis.json?raw';
import tokioJson from '../../../public/gallery/tokio-rs__tokio.json?raw';
import { readSnapshot } from '../../snapshot/snapshot.ts';
import type { ArchitectureReport } from './architecture.ts';
import { analyzeArchitecture } from './architecture.ts';

/** Real gallery cities, analyzed end to end the way the explorer does it. */
function analyze(json: string): {
  report: ArchitectureReport;
  paths: Set<string>;
  edges: Set<string>;
} {
  const city = readSnapshot(JSON.parse(json));
  const report = analyzeArchitecture({
    files: city.data.tree.files,
    analysis: city.analysis,
    activity: city.activity,
  });
  return {
    report,
    paths: new Set(city.data.tree.files.map((file) => file.path)),
    edges: new Set((city.analysis?.edges ?? []).map(([from, to]) => `${from}>${to}`)),
  };
}

const cities = {
  express: analyze(expressJson),
  flask: analyze(flaskJson),
  gin: analyze(ginJson),
  redis: analyze(redisJson),
  tokio: analyze(tokioJson),
};

describe('architecture analysis of gallery snapshots', () => {
  it.each(Object.entries(cities))(
    '%s: every finding points at real files and real links',
    (_, city) => {
      const { report, paths, edges } = city;
      expect(new Set(report.findings.map((finding) => finding.id)).size).toBe(
        report.findings.length,
      );
      for (const finding of report.findings) {
        for (const path of finding.files) expect(paths.has(path), path).toBe(true);
        for (const metric of finding.metrics) expect(Number.isFinite(metric.value)).toBe(true);
        for (const [from, to] of finding.links) expect(edges.has(`${from}>${to}`)).toBe(true);
        if (finding.kind === 'cycle' || finding.kind === 'chain') {
          // Consecutive files of a cycle or chain are real import links.
          for (let i = 0; i + 1 < finding.chain.length; i++) {
            expect(edges.has(`${finding.chain[i] ?? ''}>${finding.chain[i + 1] ?? ''}`)).toBe(true);
          }
        }
      }
    },
  );

  it('express: lib is the foundation the root entry point builds on', () => {
    const { report } = cities.express;
    expect(report.layers).toEqual([['lib'], ['']]);
    const chain = report.findings.find((finding) => finding.kind === 'chain');
    expect(chain?.chain).toEqual([
      'index.js',
      'lib/express.js',
      'lib/application.js',
      'lib/utils.js',
    ]);
    expect(report.coverage).toMatchObject({ analyzedFiles: 142, importableFiles: 142 });
  });

  it('flask: the application module sits in an import cycle', () => {
    const { report } = cities.flask;
    const cycle = report.findings.find((finding) => finding.kind === 'cycle');
    expect(cycle?.files).toContain('src/flask/app.py');
    expect(cycle?.caveats).toContain('python-imports');
    expect(report.summary.fileCycles).toBeGreaterThan(0);
  });

  it('gin: Go packages layer cleanly, without file-level cycles', () => {
    const { report } = cities.gin;
    expect(report.summary.fileCycles).toBe(0);
    expect(report.layers.length).toBeGreaterThanOrEqual(3);
    expect(report.findings.some((finding) => finding.kind === 'isolated-files')).toBe(false);
  });

  it('redis: server.h is a hub and vendored deps stay out of the product', () => {
    const { report } = cities.redis;
    const hub = report.findings.find((finding) => finding.kind === 'hub');
    expect(hub?.subject).toBe('src/server.h');
    expect(hub?.caveats).toContain('c-includes');
    expect(report.modules.some((module) => module.id.startsWith('deps'))).toBe(false);
  });

  it('tokio: says so when the language’s imports cannot be read', () => {
    const { report } = cities.tokio;
    expect(report.coverage.importableFiles).toBe(0);
    expect(report.coverage.unsupportedFiles).toBeGreaterThan(500);
    expect(
      report.findings.some((finding) => finding.kind === 'cycle' || finding.kind === 'hub'),
    ).toBe(false);
  });
});
