import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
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
