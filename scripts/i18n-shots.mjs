import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";

const baseUrl = process.argv[2] ?? "http://127.0.0.1:4173";
const outDir = "/tmp/sunscreen-i18n";
mkdirSync(outDir, { recursive: true });
const languages = ["zh-TW", "es-ES", "fr-FR", "de-DE", "hi-IN", "bn-BD", "te-IN", "ar-SA", "ur-PK", "ja-JP", "ko-KR", "vi-VN", "pcm-NG", "sw-KE", "ha-NG", "ru-RU", "id-ID", "pt-BR", "mr-IN", "ar-EG"];

const browser = await chromium.launch({ channel: "chrome", headless: true });
const errors = [];

for (const language of languages) {
  const context = await browser.newContext({ viewport: { width: 1240, height: 900 } });
  const page = await context.newPage();
  page.on("pageerror", (error) => errors.push(`${language}: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`${language}: ${message.text()}`);
  });
  await page.goto(`${baseUrl}/#/`, { waitUntil: "networkidle" });
  await page.waitForTimeout(700);
  await page.evaluate((code) => {
    const raw = localStorage.getItem("sunscreen-mock-db-v1");
    const db = raw ? JSON.parse(raw) : null;
    if (db) {
      db.settings.language = code;
      db.settings.theme = "dark";
      localStorage.setItem("sunscreen-mock-db-v1", JSON.stringify(db));
    }
  }, language);
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(900);
  const meta = await page.evaluate(() => ({
    lang: document.documentElement.lang,
    dir: document.documentElement.dir,
    heading: document.querySelector("h1")?.textContent ?? "",
  }));
  await page.screenshot({ path: `${outDir}/${language}.png` });
  if (language === "ar-SA" || language === "hi-IN") {
    await page.goto(`${baseUrl}/#/settings`, { waitUntil: "networkidle" });
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${outDir}/${language}-settings.png` });
  }
  if (language === "ja-JP" || language === "zh-TW") {
    await page.goto(`${baseUrl}/#/eye-care`, { waitUntil: "networkidle" });
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${outDir}/${language}-eye-care.png` });
  }
  if (language === "de-DE") {
    await page.evaluate(() => {
      const db = JSON.parse(localStorage.getItem("sunscreen-mock-db-v1"));
      const modes = ["sys-warm", "sys-coding", "sys-reading", "custom"];
      db.usage = [];
      const now = new Date();
      for (let day = 6; day >= 0; day -= 1) {
        for (let slot = 0; slot < 3; slot += 1) {
          const start = new Date(now);
          start.setDate(start.getDate() - day);
          start.setHours(9 + slot * 2, 0, 0, 0);
          const duration = 1200 + slot * 700 + day * 100;
          db.usage.push({
            id: `de-${day}-${slot}`,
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
    await page.waitForTimeout(800);
    await page.goto(`${baseUrl}/#/statistics`, { waitUntil: "networkidle" });
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${outDir}/${language}-statistics.png` });
  }
  console.log(`${language}: lang=${meta.lang} dir=${meta.dir} h1=${meta.heading}`);
  await context.close();
}

await browser.close();
console.log(errors.length ? `ERRORS:\n${errors.join("\n")}` : "No console errors.");
if (errors.length) process.exitCode = 1;
