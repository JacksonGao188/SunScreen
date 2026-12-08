// End-to-end smoke test against the browser preview + mock backend.
import { chromium } from "playwright-core";

const baseUrl = process.argv[2] ?? "http://127.0.0.1:4173";
const browser = await chromium.launch({ channel: "chrome", headless: true });
const context = await browser.newContext({
  viewport: { width: 1240, height: 900 },
});
const page = await context.newPage();
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));
page.on("console", (message) => {
  if (message.type() === "error") errors.push(message.text());
});

const results = [];
async function step(name, fn) {
  try {
    await fn();
    results.push(`PASS ${name}`);
  } catch (error) {
    results.push(`FAIL ${name}: ${error.message}`);
  }
}

const expect = (condition, message) => {
  if (!condition) throw new Error(message);
};

await page.goto(`${baseUrl}/#/`, { waitUntil: "networkidle" });
await page.waitForTimeout(900);

await step("apply a quick preset", async () => {
  await page.getByRole("button", { name: "暖光模式" }).first().click();
  await page.waitForTimeout(900);
  const temperature = await page
    .locator('input[aria-label="色温"]')
    .first()
    .inputValue();
  expect(temperature === "4000", `temperature is ${temperature}`);
  await page.getByText("护眼已开启").first().waitFor({ timeout: 3000 });
});

await step("master switch restores defaults state", async () => {
  const hero = page
    .getByText("护眼总开关")
    .locator("xpath=ancestor::div[contains(@class,'min-w-[168px]')]");
  await hero.getByRole("switch").click();
  await page.waitForTimeout(700);
  await page.getByText("护眼已关闭").first().waitFor({ timeout: 3000 });
});

await step("per-display brightness persists", async () => {
  await page.getByRole("navigation").getByRole("link", { name: "显示器" }).click();
  await page.waitForTimeout(600);
  const brightness = page.locator('input[aria-label="亮度"]').first();
  await brightness.fill("60");
  await brightness.press("Enter");
  await page.waitForTimeout(700);
  const stored = await page.evaluate(() => {
    const raw = localStorage.getItem("sunscreen-mock-db-v1");
    if (!raw) return null;
    const db = JSON.parse(raw);
    const values = Object.values(db.displaySettings ?? {});
    return values[0]?.brightness ?? null;
  });
  expect(stored === 60, `stored brightness is ${stored}`);
});

await step("display action box stays the same size when active", async () => {
  const card = page
    .getByText("LG Display")
    .first()
    .locator("xpath=ancestor::div[contains(@class,'rounded-2xl')][1]");
  const button = card.getByRole("button", { name: "设为当前" });
  const beforeCard = await card.boundingBox();
  const beforeButton = await button.boundingBox();
  await button.click();
  await page.waitForTimeout(700);
  const afterCard = await card.boundingBox();
  const currentButton = card.getByRole("button", { name: "当前使用" });
  const afterButton = await currentButton.boundingBox();
  expect(beforeCard && afterCard, "card not visible");
  expect(beforeButton && afterButton, "action button not visible");
  expect(
    Math.abs(beforeCard.width - afterCard.width) <= 1 &&
      Math.abs(beforeCard.height - afterCard.height) <= 1,
    `card resized ${beforeCard.width}x${beforeCard.height} -> ${afterCard.width}x${afterCard.height}`,
  );
  expect(
    Math.abs(beforeButton.width - afterButton.width) <= 1 &&
      Math.abs(beforeButton.height - afterButton.height) <= 1,
    `action button resized ${beforeButton.width}x${beforeButton.height} -> ${afterButton.width}x${afterButton.height}`,
  );
});

await step("apply a preset to one display", async () => {
  await page.getByRole("combobox").first().click();
  await page.getByRole("option", { name: "暖光模式" }).click();
  await page.waitForTimeout(900);
  const state = await page.evaluate(() => {
    const raw = localStorage.getItem("sunscreen-mock-db-v1");
    if (!raw) return null;
    const db = JSON.parse(raw);
    const values = Object.values(db.displaySettings ?? {});
    return {
      enabled: db.settings.eye_care_enabled,
      temperatures: values.map((value) => value.colorTemperature),
    };
  });
  expect(state?.enabled === "true", "eye care did not turn on");
  expect(
    state?.temperatures?.includes(4000),
    "preset was not applied to the display",
  );
});

await step("design mode applies without resizing the card", async () => {
  await page.getByRole("navigation").getByRole("link", { name: "护眼模式" }).click();
  await page.waitForTimeout(700);
  const card = page
    .getByText("设计模式")
    .first()
    .locator("xpath=ancestor::div[contains(@class,'group relative')][1]");
  const before = await card.boundingBox();
  await card.getByRole("button", { name: "应用" }).click();
  await page.waitForTimeout(900);
  const after = await card.boundingBox();
  expect(before && after, "card is not visible");
  expect(
    Math.abs(before.width - after.width) <= 1 &&
      Math.abs(before.height - after.height) <= 1,
    `card resized from ${before.width}x${before.height} to ${after.width}x${after.height}`,
  );
  await card.getByRole("button", { name: "当前使用" }).waitFor({ timeout: 2000 });
});

await step("reset-all shortcut is listed in settings", async () => {
  await page.getByRole("navigation").getByRole("link", { name: "设置" }).click();
  await page.waitForTimeout(500);
  await page.getByText("重置所有显示器").first().waitFor({ timeout: 2000 });
});

await step("preset editor previews live and cancel restores", async () => {
  await page.getByRole("navigation").getByRole("link", { name: "护眼模式" }).click();
  await page.waitForTimeout(600);
  const before = await page.evaluate(() => {
    const db = JSON.parse(localStorage.getItem("sunscreen-mock-db-v1"));
    const active = db.settings.active_display;
    return {
      active,
      applied: db.applied?.[active]?.colorTemperature ?? null,
      saved: db.displaySettings?.[active]?.colorTemperature ?? null,
    };
  });
  expect(before.applied != null, "no applied configuration for active display");
  await page.getByRole("button", { name: "新建预设" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.waitFor({ timeout: 2000 });
  const temperature = dialog.locator('input[aria-label="色温"]');
  await temperature.fill("3300");
  await temperature.press("Enter");
  await page.waitForTimeout(500);
  const preview = await page.evaluate((active) => {
    const db = JSON.parse(localStorage.getItem("sunscreen-mock-db-v1"));
    return {
      applied: db.applied?.[active]?.colorTemperature ?? null,
      saved: db.displaySettings?.[active]?.colorTemperature ?? null,
    };
  }, before.active);
  expect(preview.applied === 3300, `preview not applied: ${preview.applied}`);
  expect(
    preview.saved !== 3300,
    `preview must not overwrite saved settings: ${preview.saved}`,
  );
  await dialog.getByRole("button", { name: "取消" }).click();
  await page.waitForTimeout(700);
  const after = await page.evaluate((active) => {
    const db = JSON.parse(localStorage.getItem("sunscreen-mock-db-v1"));
    return {
      applied: db.applied?.[active]?.colorTemperature ?? null,
      dialogOpen: Boolean(document.querySelector('[role="dialog"]')),
    };
  }, before.active);
  expect(after.applied === before.applied, `screen was not restored: ${after.applied}`);
  expect(!after.dialogOpen, "dialog did not close");
});

await step("create, duplicate and delete a preset", async () => {
  await page.getByRole("navigation").getByRole("link", { name: "护眼模式" }).click();
  await page.waitForTimeout(600);
  await page.getByRole("button", { name: "新建预设" }).first().click();
  await page.getByLabel("预设名称").fill("测试预设");
  const dialog = page.getByRole("dialog");
  await dialog.locator('input[aria-label="色温"]').fill("3200");
  await dialog.locator('input[aria-label="色温"]').press("Enter");
  await page.waitForTimeout(400);
  await page.getByRole("button", { name: "保存预设" }).click();
  await page.waitForTimeout(800);
  await page.getByText("测试预设").first().waitFor({ timeout: 3000 });
  const savedState = await page.evaluate(() => {
    const db = JSON.parse(localStorage.getItem("sunscreen-mock-db-v1"));
    const active = db.settings.active_display;
    return {
      applied: db.applied?.[active]?.colorTemperature ?? null,
      saved: db.displaySettings?.[active]?.colorTemperature ?? null,
    };
  });
  expect(savedState.applied === 3200, `saved preset was not applied: ${savedState.applied}`);
  expect(savedState.saved === 3200, `saved settings missing: ${savedState.saved}`);

  const card = page
    .getByText("测试预设")
    .first()
    .locator("xpath=ancestor::div[contains(@class,'group relative')][1]");
  await card.getByRole("button", { name: "删除预设" }).click();
  await page.getByRole("button", { name: "确认" }).click();
  await page.waitForTimeout(800);
  const stillThere = await page.evaluate(() => {
    const raw = localStorage.getItem("sunscreen-mock-db-v1");
    if (!raw) return true;
    const db = JSON.parse(raw);
    return (db.presets ?? []).some((preset) => preset.name === "测试预设");
  });
  expect(!stillThere, "preset was not deleted");
});

await step("create and delete a schedule", async () => {
  await page.getByRole("navigation").getByRole("link", { name: "自动调节" }).click();
  await page.waitForTimeout(600);
  await page.getByRole("button", { name: "添加任务" }).first().click();
  await page.getByLabel("任务名称").fill("测试任务");
  await page.getByRole("button", { name: "保存任务" }).click();
  await page.waitForTimeout(800);
  await page.getByText("测试任务").first().waitFor({ timeout: 3000 });

  const row = page
    .getByText("测试任务")
    .first()
    .locator("xpath=ancestor::div[contains(@class,'rounded-xl border p-3')][1]");
  await row.getByRole("button").last().click();
  await page.getByRole("button", { name: "确认" }).click();
  await page.waitForTimeout(800);
});

await step("theme switches to light and back", async () => {
  await page.getByRole("navigation").getByRole("link", { name: "设置" }).click();
  await page.waitForTimeout(500);
  await page.getByRole("button", { name: "浅色" }).last().click();
  await page.waitForTimeout(400);
  const light = await page.evaluate(
    () => !document.documentElement.classList.contains("dark"),
  );
  expect(light, "document is still dark");
  await page.getByRole("button", { name: "深色" }).last().click();
  await page.waitForTimeout(400);
});

await step("language selector updates UI and RTL direction", async () => {
  await page.getByRole("navigation").getByRole("link", { name: "设置" }).click();
  await page.waitForTimeout(500);
  await page.getByRole("combobox").first().click();
  await page.getByRole("option", { name: /Español/ }).click();
  await page.waitForTimeout(600);
  let meta = await page.evaluate(() => ({
    lang: document.documentElement.lang,
    dir: document.documentElement.dir,
  }));
  expect(meta.lang === "es-ES" && meta.dir === "ltr", JSON.stringify(meta));

  await page.getByRole("combobox").first().click();
  await page.getByRole("option", { name: /العربية/ }).first().click();
  await page.waitForTimeout(600);
  meta = await page.evaluate(() => ({
    lang: document.documentElement.lang,
    dir: document.documentElement.dir,
  }));
  expect(meta.lang === "ar-SA" && meta.dir === "rtl", JSON.stringify(meta));

  const switchGeometry = await page
    .locator('[role="switch"]')
    .first()
    .evaluate((root) => {
      const thumb = root.querySelector("span");
      const r = root.getBoundingClientRect();
      const t = thumb.getBoundingClientRect();
      return { root: [r.x, r.right], thumb: [t.x, t.right] };
    });
  expect(
    switchGeometry.thumb[0] >= switchGeometry.root[0] &&
      switchGeometry.thumb[1] <= switchGeometry.root[1],
    `switch thumb outside track: ${JSON.stringify(switchGeometry)}`,
  );

  await page.getByRole("combobox").first().click();
  await page.getByRole("option", { name: /简体中文/ }).click();
  await page.waitForTimeout(600);
  meta = await page.evaluate(() => ({
    lang: document.documentElement.lang,
    dir: document.documentElement.dir,
  }));
  expect(meta.lang === "zh-CN" && meta.dir === "ltr", JSON.stringify(meta));
});

await step("break timer pause and resume", async () => {
  await page.getByRole("navigation").getByRole("link", { name: "休息提醒" }).click();
  await page.waitForTimeout(500);
  await page.getByRole("button", { name: "暂停" }).click();
  await page.waitForTimeout(300);
  await page.getByRole("button", { name: "继续" }).waitFor({ timeout: 2000 });
});

console.log(results.join("\n"));
if (errors.length) {
  console.log("\nBrowser errors:");
  console.log(errors.join("\n"));
}
const failed = results.filter((result) => result.startsWith("FAIL"));
await browser.close();
if (failed.length > 0 || errors.length > 0) process.exitCode = 1;
