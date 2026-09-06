import { defineConfig, devices } from "@playwright/test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";

const baseURL = "http://127.0.0.1:3100";
const databaseDirectory = process.env.ECOMMERCE_E2E_DIRECTORY
  ?? mkdtempSync(join(tmpdir(), "commerce-e2e-"));
if (dirname(databaseDirectory) !== tmpdir() || !basename(databaseDirectory).startsWith("commerce-e2e-")) {
  throw new Error("E2E는 전용 임시 디렉터리에서만 실행할 수 있습니다.");
}
process.env.ECOMMERCE_E2E_DIRECTORY = databaseDirectory;
const databasePath = join(databaseDirectory, "commerce.sqlite");

export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.spec.ts",
  retries: 0,
  workers: 1,
  metadata: { databasePath },
  globalTeardown: "./e2e/cleanup.ts",
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL,
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: {
    command:
      "npm run build && npm run start -- --hostname 127.0.0.1 --port 3100",
    url: baseURL,
    env: { ECOMMERCE_DB_PATH: databasePath },
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
