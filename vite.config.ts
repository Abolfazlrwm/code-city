import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relative base so the same build works on GitHub Pages (/code-city/) and locally.
  base: './',
  build: {
    target: 'es2022',
    sourcemap: true,
    // three.js alone is ~550 kB minified (~140 kB gzip); it lives in its own cacheable chunk.
    chunkSizeWarningLimit: 700,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [{ name: 'three', test: /node_modules[\\/]three[\\/]/ }],
        },
      },
    },
  },
  test: {
    environment: 'node',
    // Avoid timing the 10k-file layout while dozens of workers fight over the CPU.
    // Keep test isolation and the performance thresholds unchanged.
    maxWorkers: 4,
    include: ['src/**/*.test.ts', 'scripts/**/*.test.ts'],
  },
});
