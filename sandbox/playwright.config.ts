import { defineConfig } from '@playwright/test'

const targets =
  process.env.AQE_TARGET === 'toolshop'
    ? ['toolshop']
    : [
        'base-1',
        'base-2',
        ...Array.from({ length: 10 }, (_, i) =>
          process.env.AQE_TARGET === 'holdout' && i === 1
            ? 'H11'
            : (process.env.AQE_TARGET === 'holdout' ? 'H' : 'M') + String(i + 1).padStart(2, '0'),
        ),
      ]
export default defineConfig({
  testDir: __dirname,
  testMatch: 'generated.spec.ts',
  outputDir: '/tmp/results',
  projects: targets.map((name) => ({ name })),
  workers: 2,
  forbidOnly: true,
  retries: 0,
  timeout: 12000,
  globalTimeout: 135000,
  reporter: [['./reporter.cjs']],
})
