#!/usr/bin/env node
/**
 * Capture console screenshots with the system browser (Playwright Core).
 *
 *   node scripts/capture.mjs
 *
 * Requires the app to be running and demo data seeded. Uses Microsoft Edge or
 * Google Chrome already installed on the machine, so no browser download is
 * needed. Override with BROWSER_PATH if neither is in a default location.
 */
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { chromium } from "playwright-core";

const BASE = (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
const PASSWORD = process.env.ADMIN_PASSWORD ?? "flyrank-admin";
const OUT = path.resolve(process.cwd(), "docs", "screenshots");

const CANDIDATES = [
  process.env.BROWSER_PATH,
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
].filter(Boolean);

const executablePath = CANDIDATES.find((candidate) => fs.existsSync(candidate));
if (!executablePath) {
  console.error("No Edge/Chrome binary found. Set BROWSER_PATH.");
  process.exit(1);
}

fs.mkdirSync(OUT, { recursive: true });
console.log(`Using browser: ${executablePath}`);
console.log(`Capturing ${BASE} → ${OUT}\n`);

const browser = await chromium.launch({ executablePath, headless: true });
const context = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 1,
  colorScheme: "dark",
});
const page = await context.newPage();

async function shot(name, options = {}) {
  await page.waitForTimeout(450);
  await page.screenshot({
    path: path.join(OUT, name),
    animations: "disabled",
    ...options,
  });
  console.log(`  ✓ ${name}`);
}

try {
  await page.goto(BASE, { waitUntil: "networkidle" });
  await page.locator("#admin-password").waitFor({ timeout: 20_000 });
  await shot("01-login.png");

  await page.fill("#admin-password", PASSWORD);
  await Promise.all([
    page.waitForURL(`${BASE}/`, { timeout: 20_000 }),
    page.getByRole("button", { name: /open console/i }).click(),
  ]);
  await page.getByText("Token throughput").waitFor({ timeout: 30_000 });
  await page.waitForTimeout(1_200);
  await shot("02-overview.png", { fullPage: true });

  const sidebar = page.locator("aside");
  const nav = (label) => sidebar.getByRole("button", { name: label, exact: true });

  await nav("Requests").click();
  await page.getByText("Metered requests").waitFor({ timeout: 20_000 });
  await page.waitForTimeout(600);
  await shot("03-requests.png", { fullPage: true });

  await nav("API keys").click();
  await page.getByText("Active keys").waitFor({ timeout: 20_000 });
  await shot("04-keys.png", { fullPage: true });

  await nav("Billing").click();
  await page.getByText("Invoice preview").waitFor({ timeout: 20_000 });
  await shot("05-billing.png", { fullPage: true });

  await nav("Playground").click();
  await page.getByText("Compose", { exact: true }).waitFor({ timeout: 20_000 });
  await shot("06-playground.png", { fullPage: true });

  await page.goto(`${BASE}/docs`, { waitUntil: "networkidle" });
  await page.getByText("Metered completions, one API").waitFor({ timeout: 20_000 });
  await shot("07-docs.png", { fullPage: true });

  await page.goto(`${BASE}/`, { waitUntil: "networkidle" });
  await page.getByText("Token throughput").waitFor({ timeout: 20_000 });
  await page.locator("aside").getByRole("button", { name: "Billing", exact: true }).click();
  await page.getByText("Invoice preview").waitFor({ timeout: 20_000 });
  await page.getByRole("button", { name: /^Upgrade/ }).first().click();
  await page.waitForURL(/\/checkout\//, { timeout: 20_000 });
  await page.getByText("Payment details").waitFor({ timeout: 20_000 });
  await shot("08-checkout.png", { fullPage: true });

  await page.setViewportSize({ width: 430, height: 932 });
  await page.goto(`${BASE}/`, { waitUntil: "networkidle" });
  await page.getByText("Token throughput").waitFor({ timeout: 20_000 });
  await page.waitForTimeout(800);
  await shot("09-mobile.png", { fullPage: true });

  console.log("\nScreenshots captured.");
} finally {
  await browser.close();
}
