import { defineConfig } from 'vitest/config';

// Backend test config. Replaces Jest: Jest's vm sandbox broke the MongoDB driver
// handshake ("Missing required sub-document 'driver'"); see DEVELOPMENT_LOG.md.
export default defineConfig({
  test: {
    environment: 'node',
    globals: true, // describe / test / expect without imports, as with Jest
    pool: 'forks', // each test file in a child process, no vm sandbox
    fileParallelism: false, // one file at a time, like jest --runInBand
    setupFiles: ['src/tests/setupEnv.js'],
    include: ['src/tests/**/*.test.js'],
    testTimeout: 15000,
    // Long: on a fresh machine the first beforeAll downloads the mongod binary (~880 MB).
    hookTimeout: 300000,
  },
});
