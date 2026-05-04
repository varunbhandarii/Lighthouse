import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    coverage: {
      include: ['src/server/detection/stage1/util/**/*.ts'],
      provider: 'v8',
      thresholds: {
        branches: 90,
        functions: 90,
        lines: 90,
        statements: 90,
      },
    },
    environment: 'node',
    include: ['test/**/*.{test,spec}.ts'],
    server: {
      deps: {
        inline: [/scripts\/benchmark/],
      },
    },
    passWithNoTests: true,
  },
});
