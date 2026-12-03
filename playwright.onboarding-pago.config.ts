import { defineConfig } from "@playwright/test";

/**
 * E2E REAL del onboarding y el pago (backend local real + Flow sandbox real, sin simulacros).
 * Necesita el frontend corriendo: ONBOARDING_E2E_URL (por defecto http://localhost:3095).
 */
export default defineConfig({
  testDir: "./e2e/onboarding-pago",
  testMatch: /.*\.e2e\.ts/,
  timeout: 120_000,
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL: process.env.ONBOARDING_E2E_URL ?? "http://localhost:3095",
    viewport: { width: 1280, height: 900 },
    trace: "off",
  },
});
