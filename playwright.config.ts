import { defineConfig } from "@playwright/test";
import { parseEnv } from "node:util";
import { readFileSync } from "node:fs";
const { PORT } = parseEnv(readFileSync(".env.development.local", "utf8"));
const baseURL = "http://127.0.0.1:" + Number(PORT);
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60000,
  use: { baseURL, trace: "retain-on-failure", screenshot: "only-on-failure" },
  webServer: { command: "pnpm dev", url: baseURL, timeout: 120000 },
});
