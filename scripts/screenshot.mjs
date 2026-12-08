// Captures every page in both themes using the locally installed Chrome.
// Usage: node scripts/screenshot.mjs [baseUrl]
import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";

const baseUrl = process.argv[2] ?? "http://127.0.0.1:4173";
const outDir = "/tmp/sunscreen-shots";
mkdirSync(outDir, { recursive: true });

const pages = [
  ["dashboard", "/#/"],
  ["displays", "/#/displays"],
  ["eye-care", "/#/eye-care"],
  ["automation", "/#/automation"],
  ["breaks", "/#/breaks"],
  ["statistics", "/#/statistics"],
  ["settings", "/#/settings"],
];

const browser = await chromium.launch({
  channel: "chrome",
  headless: true,
});

const errors = [];

for (const theme of ["dark", "light"]) {
  const context = await browser.newContext({
    viewport: { width: 1240, height: 860 },
    deviceScaleFactor: 1,
    colorScheme: theme,
  });
  await context.addInitScript((themeValue) => {
    try {
      localStorage.setItem("sunscreen-theme", themeValue);
      const raw = localStorage.getItem("sunscreen-mock-db-v1");
      if (raw) {
        const db = JSON.parse(raw);
        db.settings = { ...(db.settings ?? {}), theme: themeValue };
        localStorage.setItem("sunscreen-mock-db-v1", JSON.stringify(db));
      }
    } catch {
      // ignore
    }
  }, theme);

  const page = await context.newPage();
  if (theme === "light") {
    await page.goto(`${baseUrl}/#/`, { waitUntil: "networkidle" });
    await page.waitForTimeout(800);
    await page.getByRole("button", { name: "浅色" }).click();
    await page.waitForTimeout(500);
  }
  page.on("console", (message) => {
    if (message.type() === "error") {
      errors.push(`[console ${theme}] ${message.text()}`);
    }
  });
  page.on("pageerror", (error) => {
    errors.push(`[pageerror ${theme}] ${error.message}`);
  });

  for (const [name, path] of pages) {
    await page.goto(`${baseUrl}${path}`, { waitUntil: "networkidle" });
    await page.waitForTimeout(900);
    await page.screenshot({
      path: `${outDir}/${name}-${theme}.png`,
    });
    const blank = await page.evaluate(() => {
      const main = document.querySelector("main");
      return !main || main.innerText.trim().length < 20;
    });
    if (blank) errors.push(`[blank ${theme}] ${name}`);
    console.log(`captured ${name}-${theme}`);
  }

  if (theme === "dark") {
    await page.goto(`${baseUrl}/#/`, { waitUntil: "networkidle" });
    await page.waitForTimeout(700);
    await page.evaluate(() => {
      const raw = localStorage.getItem("sunscreen-mock-db-v1");
      if (!raw) return;
      const db = JSON.parse(raw);
      const modes = ["sys-warm", "sys-coding", "sys-reading", "custom", "sys-night"];
      const now = new Date();
      db.usage = [];
      for (let day = 6; day >= 0; day -= 1) {
        for (let slot = 0; slot < 4; slot += 1) {
          const start = new Date(now);
          start.setDate(start.getDate() - day);
          start.setHours(9 + slot * 2, 10, 0, 0);
          const duration = (slot + 1) * 900 + day * 140 + 300;
          db.usage.push({
            id: `seed-${day}-${slot}`,
            mode: modes[(day + slot) % modes.length],
            startedAt: start.toISOString(),
            endedAt: new Date(start.getTime() + duration * 1000).toISOString(),
            duration,
          });
        }
      }
      db.settings.eye_care_enabled = "true";
      localStorage.setItem("sunscreen-mock-db-v1", JSON.stringify(db));
    });
    await page.reload({ waitUntil: "networkidle" });
    await page.waitForTimeout(1200);
    await page.screenshot({ path: `${outDir}/dashboard-enabled-dark.png` });
    await page.goto(`${baseUrl}/#/statistics`, { waitUntil: "networkidle" });
    await page.waitForTimeout(900);
    await page.screenshot({ path: `${outDir}/statistics-populated-dark.png` });
    await page.getByRole("button", { name: "浅色" }).first().click();
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${outDir}/statistics-populated-light.png` });
    await page.getByRole("button", { name: "深色" }).first().click();
    await page.goto(`${baseUrl}/#/eye-care`, { waitUntil: "networkidle" });
    await page.waitForTimeout(600);
    await page.getByRole("button", { name: "新建预设" }).first().click();
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${outDir}/preset-dialog-dark.png` });
    await page.keyboard.press("Escape");
    await page.goto(`${baseUrl}/#/automation`, { waitUntil: "networkidle" });
    await page.waitForTimeout(500);
    await page.getByRole("button", { name: "添加任务" }).first().click();
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${outDir}/schedule-dialog-dark.png` });
    await page.keyboard.press("Escape");
    await page.goto(`${baseUrl}/#/eye-care`, { waitUntil: "networkidle" });
    await page.waitForTimeout(500);
    const designCard = page
      .getByText("设计模式")
      .first()
      .locator("xpath=ancestor::div[contains(@class,'group relative')][1]");
    await designCard.getByRole("button", { name: "应用" }).click();
    await page.waitForTimeout(800);
    await page.screenshot({ path: `${outDir}/eye-care-design-dark.png` });
    console.log("captured populated and dialog screenshots");
  }

  await context.close();
}

await browser.close();

if (errors.length) {
  console.log("\nERRORS:");
  for (const error of errors) console.log(error);
  process.exitCode = 1;
} else {
  console.log("\nNo console errors.");
}
