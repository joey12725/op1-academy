import { defineConfig } from '@playwright/test'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'

const port = Number(process.env.ACADEMY_TEST_PORT ?? 4397)
const other = process.env.ACADEMY_BROWSER
const portable = other === 'firefox' || other === 'webkit'
const baseURL = 'http://127.0.0.1:' + port
export default defineConfig({
  ...(portable
    ? {
        grep: /@portable|no WebGL|Jam has working scale|go from an existing loop|Endless teaches|invent an answer|a practical skill returns|build a drum groove|independent piece|a creator workshop/,
      }
    : {}),
  testDir: './e2e',
  timeout: 35_000,
  workers: 1,
  reporter: 'list',
  expect: { timeout: 6200 },
  use: {
    baseURL,
    viewport: { width: 1440, height: 960 },
    headless: true,
    screenshot: 'only-on-failure',
    actionTimeout: 5500,
    trace: 'retain-on-failure',
    browserName: portable ? other : 'chromium',
    launchOptions: portable
      ? {
          executablePath: other === 'webkit' ? process.env.WEBKIT_PATH : undefined,
          firefoxUserPrefs: { 'media.autoplay.default': 0 },
        }
      : {
          executablePath:
            process.env.CHROMIUM_PATH ||
            (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
          args: [
            '--use-fake-device-for-media-stream',
            '--use-fake-ui-for-media-stream',
            '--enable-unsafe-swiftshader',
            '--use-angle=swiftshader',
            '--autoplay-policy=no-user-gesture-required',
          ],
        },
  },
  webServer: {
    command: 'node server/index.mjs',
    url: baseURL,
    reuseExistingServer: false,
    env: {
      PORT: String(port),
      OP1_ACADEMY_HOME: resolve('test-results/config'),
      OP1_ACADEMY_GUIDE: resolve('test-results/guide'),
    },
  },
})
