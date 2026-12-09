import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/**/*.test.ts'],
    // The unit tests answer requests with a fake fetch or a loopback server.
    // Nothing here talks to the network; the contract suite (npm run test:contract)
    // is the one that reaches a real Backend.
    testTimeout: 30_000,
  },
})
