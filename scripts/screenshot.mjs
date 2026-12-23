// Captures every page in both themes using the locally installed Chrome.
// Usage: node scripts/screenshot.mjs [baseUrl] [language] [outDir]
//   language defaults to zh-CN; en-US is also supported.
import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";

const baseUrl = process.argv[2] ?? "http://127.0.0.1:4173";
const language = process.argv[3] ?? "zh-CN";
const outDir = process.argv[4] ?? "/tmp/sunscreen-shots";
mkdirSync(outDir, { recursive: true });

const labels = {
  "zh-CN": {
    light: "浅色",
    dark: "深色",
    createPreset: "新建预设",
    addTask: "添加任务",
    designMode: "设计模式",
    apply: "应用",
  },
  "en-US": {
    light: "Light",
    dark: "Dark",
    createPreset: "New preset",
    addTask: "Add task",
    designMode: "Design",
    apply: "Apply",
  },
}[language];
if (!labels) {
  console.error(`Unsupported language: ${language}`);
  process.exit(1);
}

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

async function patchSettings(page, patch) {
  await page.evaluate((patchValue) => {
    try {
      const key = "sunscreen-mock-db-v1";
      const raw = localStorage.getItem(key);
      if (!raw) return;
      const db = JSON.parse(raw);
      db.settings = { ...(db.settings ?? {}), ...patchValue };
      localStorage.setItem(key, JSON.stringify(db));
    } catch {
      // ignore
    }
  }, patch);
}

for (const theme of ["dark", "light"]) {
  const context = await browser.newContext({
    viewport: { width: 1240, height: 860 },
    deviceScaleFactor: 1,
    colorScheme: theme,
  });

  const page = await context.newPage();
  page.on("console", (message) => {
    if (message.type() === "error") {
      errors.push(`[console ${theme}] ${message.text()}`);
    }
  });
  page.on("pageerror", (error) => {
    errors.push(`[pageerror ${theme}] ${error.message}`);
  });

  await page.goto(`${baseUrl}/#/`, { waitUntil: "networkidle" });
  await page.waitForTimeout(500);
  await patchSettings(page, { theme, language, eye_care_enabled: "false" });
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(800);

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
    await page.evaluate((lang) => {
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
      db.settings.language = lang;
      localStorage.setItem("sunscreen-mock-db-v1", JSON.stringify(db));
    }, language);
    await page.reload({ waitUntil: "networkidle" });
    await page.waitForTimeout(1200);
    await page.screenshot({ path: `${outDir}/dashboard-enabled-dark.png` });
    await page.goto(`${baseUrl}/#/statistics`, { waitUntil: "networkidle" });
    await page.waitForTimeout(900);
    await page.screenshot({ path: `${outDir}/statistics-populated-dark.png` });
    await patchSettings(page, { theme: "light" });
    await page.reload({ waitUntil: "networkidle" });
    await page.waitForTimeout(900);
    await page.screenshot({ path: `${outDir}/statistics-populated-light.png` });
    await patchSettings(page, { theme: "dark" });
    await page.reload({ waitUntil: "networkidle" });
    await page.waitForTimeout(600);
    await page.goto(`${baseUrl}/#/eye-care`, { waitUntil: "networkidle" });
    await page.waitForTimeout(600);
    await page.getByRole("button", { name: labels.createPreset }).first().click();
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${outDir}/preset-dialog-dark.png` });
    await page.keyboard.press("Escape");
    await page.goto(`${baseUrl}/#/automation`, { waitUntil: "networkidle" });
    await page.waitForTimeout(500);
    await page.getByRole("button", { name: labels.addTask }).first().click();
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${outDir}/schedule-dialog-dark.png` });
    await page.keyboard.press("Escape");
    await page.goto(`${baseUrl}/#/eye-care`, { waitUntil: "networkidle" });
    await page.waitForTimeout(500);
    const designCard = page
      .getByText(labels.designMode, { exact: true })
      .first()
      .locator("xpath=ancestor::div[contains(@class,'group relative')][1]");
    await designCard.getByRole("button", { name: labels.apply }).click();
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
