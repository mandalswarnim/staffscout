import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: ".",
  workers: 1,
  projects: [
    { name: "pixel-360", use: { ...devices["Pixel 7"], viewport: { width: 360, height: 800 }, browserName: "chromium" } },
    { name: "iphone-390", use: { ...devices["iPhone 13"], browserName: "webkit" } },
    { name: "iphone-430", use: { ...devices["iPhone 14 Pro Max"], viewport: { width: 430, height: 932 }, browserName: "webkit" } },
  ],
});
