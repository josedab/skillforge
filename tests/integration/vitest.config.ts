import { defineConfig } from 'vitest/config';
import path from 'path';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['**/*.integration.test.ts'],
    testTimeout: 30000,
    hookTimeout: 30000,
    deps: {
      inline: [/^@skillforge/],
    },
  },
  resolve: {
    alias: {
      '@skillforge/shared': path.resolve(__dirname, '../../packages/shared/src'),
      '@skillforge/database': path.resolve(__dirname, '../../packages/database/src'),
      'ws': path.resolve(__dirname, '../../node_modules/ws'),
    },
  },
});
