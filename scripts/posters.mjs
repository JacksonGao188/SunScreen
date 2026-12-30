// Generates the Xiaohongshu promo poster set (1080×1440) from live app UI.
// Usage: pnpm dev (or preview) on 127.0.0.1:4173, then:
//   node scripts/posters.mjs [baseUrl] [--capture-only]
// Output: docs/posters/xiaohongshu/poster-01..06.png
import { chromium } from "playwright-core";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, "..");
const args = process.argv.slice(2);
const captureOnly = args.includes("--capture-only");
const renderOnly = args.includes("--render-only");
const baseUrl =
  args.find((arg) => !arg.startsWith("--")) ?? "http://127.0.0.1:4173";

const outDir = resolve(root, "docs/posters/xiaohongshu");
const rawDir = resolve(outDir, ".raw");
mkdirSync(rawDir, { recursive: true });

const HIDE_PREVIEW_CSS =
  "aside .border-amber-400\\/20 { display: none !important; }";

const browser = await chromium.launch({ channel: "chrome", headless: true });
const errors = [];

// ---------------------------------------------------------------------------
// 1. Capture product screenshots from the browser preview (mock backend)
// ---------------------------------------------------------------------------
async function captureScreens() {
  const context = await browser.newContext({
    viewport: { width: 1240, height: 860 },
    deviceScaleFactor: 2,
    colorScheme: "dark",
  });
  const page = await context.newPage();
  page.on("pageerror", (error) => errors.push(`[pageerror] ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`[console] ${message.text()}`);
  });

  const goto = async (hash) => {
    await page.goto(`${baseUrl}/#${hash}`, { waitUntil: "networkidle" });
    await page.waitForTimeout(800);
  };
  const reload = async () => {
    await page.reload({ waitUntil: "networkidle" });
    await page.waitForTimeout(900);
  };
  const patchDb = async (patch) => {
    await page.evaluate((value) => {
      const key = "sunscreen-mock-db-v1";
      const db = JSON.parse(localStorage.getItem(key) ?? "{}");
      if (value.settings) {
        db.settings = { ...(db.settings ?? {}), ...value.settings };
      }
      if (value.schedules) db.schedules = value.schedules;
      if (value.usage) db.usage = value.usage;
      localStorage.setItem(key, JSON.stringify(db));
    }, patch);
  };
  const shot = async (name) => {
    await page.addStyleTag({ content: HIDE_PREVIEW_CSS });
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${rawDir}/${name}.png` });
    console.log(`captured ${name}`);
  };

  await page.goto(baseUrl, { waitUntil: "networkidle" });
  await page.evaluate(() => localStorage.clear());
  await reload();
  await patchDb({
    settings: { theme: "dark", language: "zh-CN", eye_care_enabled: "false" },
  });
  await reload();

  const waitToastGone = async () => {
    await page
      .locator("[data-sonner-toast]")
      .first()
      .waitFor({ state: "detached", timeout: 8000 })
      .catch(() => {});
    await page.waitForTimeout(300);
  };

  // Dashboard hero with warm light mode active
  await page.getByRole("button", { name: "暖光模式" }).first().click();
  await page.waitForTimeout(1100);
  await waitToastGone();
  await shot("dashboard-warm");

  // Eye-care presets, warm mode highlighted as in use
  await goto("/eye-care");
  await shot("eye-care");

  // Displays with per-monitor tuning
  await goto("/displays");
  const brightness = page.locator('input[aria-label="亮度"]');
  const temperature = page.locator('input[aria-label="色温"]');
  await brightness.nth(1).fill("85");
  await brightness.nth(1).press("Enter");
  await page.waitForTimeout(500);
  await temperature.nth(1).fill("4500");
  await temperature.nth(1).press("Enter");
  await page.waitForTimeout(500);
  await brightness.nth(2).fill("75");
  await brightness.nth(2).press("Enter");
  await page.waitForTimeout(500);
  await temperature.nth(2).fill("5500");
  await temperature.nth(2).press("Enter");
  await page.waitForTimeout(600);
  await shot("displays");

  // Settings scrolled to the smart brightness section
  await goto("/settings");
  await page.getByText("调节力度").first().evaluate((el) => {
    el.scrollIntoView({ block: "center" });
  });
  await page.waitForTimeout(700);
  await shot("settings-smart");

  // Settings scrolled to the crash-recovery switch
  await page.getByText("异常退出后自动恢复").first().evaluate((el) => {
    el.scrollIntoView({ block: "center" });
  });
  await page.waitForTimeout(700);
  await shot("settings-safety");

  // Settings scrolled to local data + offline badge
  await page.evaluate(() => {
    const scroller = document.querySelector("main .overflow-y-auto");
    if (scroller) scroller.scrollTop = scroller.scrollHeight;
  });
  await page.waitForTimeout(700);
  await shot("settings-privacy");

  // Automation: seeded weekly schedules + sunrise/sunset location
  await patchDb({
    settings: {
      theme: "dark",
      auto_enabled: "true",
      auto_sun_enabled: "true",
      auto_tasks_enabled: "true",
      location_lat: "30.2741",
      location_lon: "120.1551",
      location_label: "杭州",
      transition_minutes: "30",
    },
    schedules: [
      {
        id: "sched-morning",
        name: "工作日上午 · 编程模式",
        presetId: "sys-coding",
        startTime: "09:00",
        endTime: "12:00",
        weekdays: [1, 2, 3, 4, 5],
        enabled: true,
        createdAt: new Date().toISOString(),
      },
      {
        id: "sched-afternoon",
        name: "工作日下午 · 阅读模式",
        presetId: "sys-reading",
        startTime: "14:00",
        endTime: "18:00",
        weekdays: [1, 2, 3, 4, 5],
        enabled: true,
        createdAt: new Date().toISOString(),
      },
      {
        id: "sched-night",
        name: "每晚 · 夜间模式",
        presetId: "sys-night",
        startTime: "20:00",
        endTime: "23:30",
        weekdays: [1, 2, 3, 4, 5, 6, 7],
        enabled: true,
        createdAt: new Date().toISOString(),
      },
    ],
  });
  await reload();
  await goto("/automation");
  await shot("automation");

  // Breaks: reminder running
  await patchDb({ settings: { reminder_enabled: "true" } });
  await reload();
  await goto("/breaks");
  await page.waitForTimeout(1200);
  await shot("breaks");

  // Statistics: populated 7-day usage
  await page.evaluate(() => {
    const key = "sunscreen-mock-db-v1";
    const db = JSON.parse(localStorage.getItem(key) ?? "{}");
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
    localStorage.setItem(key, JSON.stringify(db));
  });
  await reload();
  await goto("/statistics");
  await shot("statistics");

  // Light theme dashboard for the closing card
  await patchDb({
    settings: { theme: "light", reminder_enabled: "false" },
  });
  await reload();
  await goto("/");
  await page.getByRole("button", { name: "阅读模式" }).first().click();
  await page.waitForTimeout(1100);
  await waitToastGone();
  await shot("dashboard-light");

  await context.close();
}

if (!renderOnly) await captureScreens();
await browser.close();

if (errors.length) {
  console.log("ERRORS:");
  for (const error of errors) console.log(error);
  process.exitCode = 1;
}

if (captureOnly) process.exit(errors.length ? 1 : 0);

// ---------------------------------------------------------------------------
// 2. Compose 1080×1440 posters from the captured UI and render with Chrome
// ---------------------------------------------------------------------------
const ICON = {
  github:
    '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12"/></svg>',
  star: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2.6l2.85 5.98 6.55.92-4.77 4.55 1.16 6.51L12 17.45l-5.79 3.11 1.16-6.51L2.6 9.5l6.55-.92z"/></svg>',
  check:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>',
  sunrise:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2v6"/><path d="m8 6 4-4 4 4"/><path d="m4.93 10.93 1.41 1.41"/><path d="M2 18h2"/><path d="M20 18h2"/><path d="m19.07 10.93-1.41 1.41"/><path d="M22 22H2"/><path d="M16 18a4 4 0 0 0-8 0"/></svg>',
  coffee:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 2v2"/><path d="M14 2v2"/><path d="M16 8a1 1 0 0 1 1 1v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1h14a4 4 0 1 1 0 8h-1"/><path d="M6 2v2"/></svg>',
  shield:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/></svg>',
};

function sunRays() {
  const rays = Array.from({ length: 12 }, (_, i) => {
    const a = ((i * 30 + 15) * Math.PI) / 180;
    const x1 = (300 + Math.cos(a) * 184).toFixed(1);
    const y1 = (300 + Math.sin(a) * 184).toFixed(1);
    const x2 = (300 + Math.cos(a) * 234).toFixed(1);
    const y2 = (300 + Math.sin(a) * 234).toFixed(1);
    return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
  }).join("");
  return `<svg class="sunrays" viewBox="0 0 600 600" aria-hidden="true"><defs><linearGradient id="ag" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#F7C58F" stop-opacity=".7"/><stop offset="1" stop-color="#F09A49" stop-opacity=".1"/></linearGradient></defs><g stroke="url(#ag)" fill="none" stroke-width="2" stroke-linecap="round"><circle cx="300" cy="300" r="104"/><circle cx="300" cy="300" r="148" opacity=".4"/>${rays}</g></svg>`;
}

function win(file, title, { light = false, cls = "", style = "" } = {}) {
  return `<div class="win ${cls}" style="${style}">
    <div class="win-bar"><span class="dot r"></span><span class="dot y"></span><span class="dot g"></span><span class="win-title">${title}</span></div>
    <img src=".raw/${file}.png" alt="" />
  </div>`;
}

function header(meta) {
  return `<header class="top">
    <div class="brand">
      <img class="brand-icon" src="../../../public/sun.svg" alt="" />
      <div class="brand-name">SunScreen<small>晴幕</small></div>
    </div>
    <span class="top-meta">${meta}</span>
  </header>`;
}

function footer({
  left,
  right = "本地优先 · 完全离线 · 开源 MIT",
  hideRepo = false,
} = {}) {
  const leftHtml = hideRepo
    ? `<span class="foot-right">${left ?? ""}</span>`
    : `<span class="repo">${ICON.github} github.com/JacksonGao188/SunScreen</span>`;
  return `<footer class="foot">${leftHtml}<span class="foot-right">${right}</span></footer>`;
}

function repoStrip() {
  return `<div class="repo-strip">
    <span class="repo-ico">${ICON.github}</span>
    <div class="repo-copy">
      <div class="repo-line"><b>开源在 GitHub</b> · MIT License · 欢迎 Star、Issue、PR</div>
      <div class="repo-url">github.com/JacksonGao188/SunScreen</div>
    </div>
    <span class="star-btn">${ICON.star} Star</span>
  </div>`;
}

const CSS = `
*{box-sizing:border-box;margin:0;padding:0}
html,body{background:#05070b;-webkit-font-smoothing:antialiased;text-rendering:geometricPrecision}
body{font-family:"PingFang SC","Hiragino Sans GB","SF Pro Display","Helvetica Neue",sans-serif;color:#fff}
.poster{position:relative;width:1080px;height:1440px;overflow:hidden;display:flex;flex-direction:column;padding:52px 64px 40px;
  background:radial-gradient(760px 560px at 90% -8%,rgba(244,166,93,.27),transparent 62%),
    radial-gradient(680px 520px at -10% 106%,rgba(244,166,93,.13),transparent 62%),
    linear-gradient(158deg,#121621 0%,#171B25 48%,#1A1F2D 100%)}
.poster::before{content:"";position:absolute;inset:0;pointer-events:none;
  background-image:linear-gradient(rgba(255,255,255,.028) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.028) 1px,transparent 1px);
  background-size:120px 120px;
  -webkit-mask-image:radial-gradient(90% 80% at 50% 40%,#000 20%,transparent 78%);mask-image:radial-gradient(90% 80% at 50% 40%,#000 20%,transparent 78%)}
.poster::after{content:"";position:absolute;inset:0;pointer-events:none;opacity:.055;mix-blend-mode:overlay;
  background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='200' height='200'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='200' height='200' filter='url(%23n)'/%3E%3C/svg%3E")}
.poster.light-base{background:radial-gradient(760px 560px at 90% -8%,rgba(244,166,93,.3),transparent 62%),linear-gradient(158deg,#121621 0%,#171B25 50%,#241F26 100%)}
.sunrays{position:absolute;right:-170px;top:-190px;width:660px;height:660px;pointer-events:none;z-index:0}
.ghost{position:absolute;right:44px;top:66px;font-family:"SF Pro Display",-apple-system,sans-serif;font-weight:700;font-size:280px;line-height:1;letter-spacing:-.06em;color:rgba(255,255,255,.04);z-index:0;pointer-events:none}
.top{position:relative;z-index:2;display:flex;align-items:center;justify-content:space-between;height:46px;flex:none}
.brand{display:flex;align-items:center;gap:13px}
.brand-icon{width:44px;height:44px;border-radius:12px;border:1px solid rgba(244,166,93,.28);box-shadow:0 6px 22px -6px rgba(244,166,93,.55)}
.brand-name{font-size:23px;font-weight:600;letter-spacing:-.01em;display:flex;align-items:baseline}
.brand-name small{font-size:19px;font-weight:500;color:#AEB6C6;margin-left:9px;letter-spacing:.06em}
.top-meta{font-family:"SF Mono",Menlo,monospace;font-size:15px;letter-spacing:.17em;color:#8A93A5;text-transform:uppercase}
.main{position:relative;z-index:2;flex:1;display:flex;flex-direction:column;min-height:0;padding-top:26px}
.eyebrow{display:inline-flex;align-items:center;gap:12px;font-size:19px;letter-spacing:.14em;color:#F4A65D;font-weight:500;flex:none}
.eyebrow::before{content:"";width:34px;height:2px;border-radius:2px;background:linear-gradient(90deg,#F4A65D,transparent)}
h1{font-size:100px;line-height:1.1;font-weight:600;letter-spacing:-.04em;margin-top:14px}
h2{font-size:70px;line-height:1.17;font-weight:600;letter-spacing:-.035em;margin-top:14px}
h2.sm{font-size:64px}
.grad{background:linear-gradient(112deg,#FDE8CF 0%,#F6B67A 46%,#F09A49 100%);-webkit-background-clip:text;background-clip:text;color:transparent}
.lead{font-size:23.5px;line-height:1.66;color:#B6BECE;margin-top:16px;max-width:930px;flex:none}
.lead b{color:#fff;font-weight:500}
.chips{display:flex;flex-wrap:wrap;gap:11px;margin-top:20px;flex:none}
.chip{display:inline-flex;align-items:center;gap:9px;height:46px;padding:0 19px;border-radius:999px;border:1px solid rgba(255,255,255,.13);background:rgba(255,255,255,.045);font-size:19.5px;color:#DEE4EE}
.chip i{width:7px;height:7px;border-radius:50%;background:#F4A65D;box-shadow:0 0 10px rgba(244,166,93,.95)}
.win{position:relative;border-radius:24px;overflow:hidden;background:#0f131d;border:1px solid rgba(255,255,255,.13);flex:none;
  box-shadow:0 48px 90px -34px rgba(0,0,0,.85),0 0 0 1px rgba(255,255,255,.04),0 0 110px -28px rgba(244,166,93,.4)}
.win-bar{height:38px;display:flex;align-items:center;gap:8px;padding:0 18px;background:linear-gradient(180deg,#252B3A,#1D2331);border-bottom:1px solid rgba(255,255,255,.07);position:relative}
.dot{width:11px;height:11px;border-radius:50%;flex:none}
.dot.r{background:#FF5F57}.dot.y{background:#FEBC2E}.dot.g{background:#28C840}
.win-title{position:absolute;left:0;right:0;text-align:center;font-size:15px;color:rgba(255,255,255,.42);letter-spacing:.02em}
.win img{display:block;width:100%;height:auto}
.win.light .win-bar{background:linear-gradient(180deg,#F3F5F8,#EAEDF2);border-bottom-color:rgba(0,0,0,.07)}
.win.light .win-title{color:rgba(20,26,38,.45)}
.hero-wrap{margin-top:20px;flex:none}
.feat-row .win{width:590px}
.spacer{flex:1;min-height:12px}
.foot{position:relative;z-index:2;display:flex;align-items:center;justify-content:space-between;margin-top:18px;font-size:17px;color:#7F8899;flex:none}
.foot .repo{display:flex;align-items:center;gap:8px;font-family:"SF Mono",Menlo,monospace;color:#A9B2C3;letter-spacing:.005em;font-size:16.5px}
.foot .repo svg{width:17px;height:17px;color:#C6CEDC}
.foot-right{letter-spacing:.04em}
.repo-strip{margin-top:auto;display:flex;align-items:center;gap:16px;height:76px;padding:0 22px 0 24px;border-radius:22px;flex:none;
  border:1px solid rgba(244,166,93,.3);background:linear-gradient(90deg,rgba(244,166,93,.15),rgba(244,166,93,.05))}
.repo-ico{width:26px;height:26px;color:#F4A65D;display:flex;flex:none}
.repo-ico svg{width:26px;height:26px}
.repo-copy{line-height:1.3}
.repo-line{font-size:16.5px;color:#C9B49C;letter-spacing:.01em}
.repo-line b{color:#FFE3C4;font-weight:500}
.repo-url{font-family:"SF Mono",Menlo,monospace;font-size:22px;color:#FFEBD5;margin-top:3px;letter-spacing:.005em}
.star-btn{margin-left:auto;display:inline-flex;align-items:center;gap:8px;height:44px;padding:0 20px;border-radius:999px;background:linear-gradient(120deg,#F8C792,#F09A49);color:#1B1306;font-weight:600;font-size:19px;box-shadow:0 10px 26px -8px rgba(244,166,93,.75)}
.star-btn svg{width:19px;height:19px}
.metrics{display:grid;grid-template-columns:repeat(4,1fr);gap:13px;margin-top:22px;flex:none}
.metric{padding:16px 18px 15px;border-radius:18px;border:1px solid rgba(255,255,255,.09);background:rgba(255,255,255,.04)}
.metric .v{font-family:"SF Pro Display",-apple-system,sans-serif;font-size:39px;font-weight:700;letter-spacing:-.02em;line-height:1.1;
  background:linear-gradient(120deg,#FFFFFF 10%,#F6B97E 95%);-webkit-background-clip:text;background-clip:text;color:transparent;white-space:nowrap}
.metric .v small{font-size:21px;font-weight:600}
.metric .k{margin-top:8px;font-size:16.5px;color:#98A2B4;line-height:1.42}
.formula{display:flex;align-items:center;gap:14px;margin-top:13px;padding:13px 20px;border-radius:16px;flex:none;
  border:1px solid rgba(244,166,93,.22);background:rgba(244,166,93,.075)}
.formula .f{font-family:"SF Mono",Menlo,monospace;font-size:21px;color:#FFE5C8;letter-spacing:.01em}
.formula .f b{color:#F6B67A;font-weight:600}
.formula .d{margin-left:auto;font-size:17px;color:#A9B2C3}
.note{margin-top:12px;font-size:16.5px;color:#8791A4;line-height:1.55;flex:none}
.note b{color:#C4CCDA;font-weight:500}
.feat-rows{display:flex;flex-direction:column;gap:28px;margin-top:14px}
.feat-row{display:flex;align-items:center;gap:26px;flex:none}
.feat-row.rev{flex-direction:row-reverse}
.feat-text{flex:1;min-width:0}
.feat-ico{width:50px;height:50px;border-radius:15px;display:flex;align-items:center;justify-content:center;color:#F4A65D;
  border:1px solid rgba(244,166,93,.34);background:linear-gradient(135deg,rgba(244,166,93,.24),rgba(244,166,93,.07));box-shadow:0 10px 26px -12px rgba(244,166,93,.6)}
.feat-ico svg{width:26px;height:26px}
.feat-text h3{font-size:35px;font-weight:600;letter-spacing:-.02em;margin-top:14px}
.feat-text ul{list-style:none;margin-top:14px;display:flex;flex-direction:column;gap:10px}
.feat-text li{position:relative;padding-left:20px;font-size:18px;line-height:1.5;color:#B2BBCC}
.feat-text li::before{content:"";position:absolute;left:0;top:9px;width:7px;height:7px;border-radius:50%;background:#F4A65D;box-shadow:0 0 8px rgba(244,166,93,.8)}
.modes{display:grid;grid-template-columns:repeat(4,1fr);gap:11px;margin-top:22px;flex:none}
.mode{height:90px;border-radius:18px;border:1px solid rgba(255,255,255,.09);background:rgba(255,255,255,.04);padding:13px 17px;display:flex;flex-direction:column;justify-content:center;gap:5px}
.mode .n{font-size:24px;font-weight:600;letter-spacing:-.01em}
.mode .s{font-size:15px;color:#8B95A8;letter-spacing:.01em;white-space:nowrap}
.mode.on{background:linear-gradient(135deg,rgba(244,166,93,.26),rgba(244,166,93,.08));border-color:rgba(244,166,93,.58);box-shadow:0 14px 34px -16px rgba(244,166,93,.75)}
.mode.on .s{color:#F8CE9F}
.caption{display:flex;align-items:center;gap:11px;margin-top:16px;padding:15px 20px;border-radius:16px;flex:none;
  border:1px solid rgba(255,255,255,.085);background:rgba(255,255,255,.04);font-size:18.5px;color:#B6BECE;line-height:1.5}
.caption svg{width:20px;height:20px;color:#F4A65D;flex:none}
.caption b{color:#FFE2C2;font-weight:500}
.params{display:grid;grid-template-columns:repeat(3,1fr);gap:11px;margin-top:20px;flex:none}
.param{padding:14px 18px;border-radius:17px;border:1px solid rgba(255,255,255,.09);background:rgba(255,255,255,.04)}
.param .n{font-size:22px;font-weight:600;letter-spacing:-.01em}
.param .d{font-size:15.5px;color:#8F99AC;margin-top:3px}
.pillars{display:flex;gap:11px;margin-top:14px;flex:none}
.pillar{flex:1;display:flex;align-items:center;gap:8px;height:48px;padding:0 14px;border-radius:14px;font-size:17px;color:#D3DAE6;white-space:nowrap;
  border:1px solid rgba(255,255,255,.085);background:rgba(255,255,255,.04)}
.pillar svg{width:17px;height:17px;color:#F4A65D;flex:none}
.privacy-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:11px;margin-top:20px;flex:none}
.ptile{display:flex;gap:14px;padding:15px 18px;border-radius:18px;border:1px solid rgba(255,255,255,.09);background:rgba(255,255,255,.04)}
.ptile .ico{width:38px;height:38px;border-radius:11px;flex:none;display:flex;align-items:center;justify-content:center;color:#F4A65D;
  background:rgba(244,166,93,.13);border:1px solid rgba(244,166,93,.25)}
.ptile .ico svg{width:20px;height:20px}
.ptile .t{font-size:20px;font-weight:500;letter-spacing:-.005em;line-height:1.3}
.ptile .d{font-size:15.5px;color:#8F99AC;margin-top:4px;line-height:1.42}
.cta-wrap{display:flex;flex-direction:column;align-items:center;text-align:center;flex:1;min-height:0;padding-top:20px}
.cta-icon{width:96px;height:96px;border-radius:26px;border:1px solid rgba(244,166,93,.35);box-shadow:0 20px 50px -14px rgba(244,166,93,.65),0 0 0 8px rgba(244,166,93,.06)}
.cta-name{font-size:54px;font-weight:600;letter-spacing:-.03em;margin-top:21px;line-height:1.1}
.cta-name small{font-size:40px;font-weight:500;color:#D6C3AE;margin-left:12px;letter-spacing:.05em}
.cta-slogan{font-size:40px;font-weight:500;letter-spacing:-.02em;margin-top:12px;color:#E8EBF1}
.cta-card{width:952px;margin-top:auto;display:flex;align-items:center;gap:20px;padding:24px 28px;border-radius:26px;flex:none;
  border:1px solid rgba(244,166,93,.36);background:linear-gradient(120deg,rgba(244,166,93,.18),rgba(244,166,93,.055));
  box-shadow:0 28px 64px -28px rgba(244,166,93,.45)}
.cta-kicker{display:flex;align-items:center;gap:8px;font-family:"SF Mono",Menlo,monospace;font-size:15px;letter-spacing:.16em;color:#F0AF70}
.cta-kicker svg{width:17px;height:17px}
.cta-title{font-size:29px;font-weight:600;letter-spacing:-.015em;margin-top:9px}
.cta-title span{color:#F6B67A}
.cta-url{font-family:"SF Mono",Menlo,monospace;font-size:24px;color:#FFE6CB;margin-top:8px;letter-spacing:.005em}
.cta-btn{margin-left:auto;flex:none;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:5px;width:132px;height:94px;border-radius:20px;
  background:linear-gradient(135deg,#F9CDA0,#F09A49);color:#1B1306;font-weight:700;font-size:23px;letter-spacing:.01em;box-shadow:0 16px 34px -12px rgba(244,166,93,.8)}
.cta-btn svg{width:28px;height:28px}
.cta-store{display:flex;align-items:center;justify-content:center;gap:12px;margin-top:16px;font-size:20px;color:#C7CEDB;flex:none}
.cta-store b{color:#fff;font-weight:500}
.cta-store .sep{width:1px;height:18px;background:rgba(255,255,255,.22)}
.cta-links{display:flex;gap:10px;margin-top:16px;flex:none}
.cta-link{display:inline-flex;align-items:center;gap:8px;height:40px;padding:0 16px;border-radius:999px;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.045);font-size:17px;color:#C7CEDB}
.cta-link svg{width:16px;height:16px;color:#F4A65D}
`;

const posters = [
  {
    name: "poster-01-cover",
    html: `<div class="poster">
      ${sunRays()}
      ${header("OPEN SOURCE · MIT")}
      <div class="main">
        <div class="eyebrow">本地优先的屏幕护眼与色彩管理</div>
        <h1>让每一块屏幕<br>都更<span class="grad">舒适</span>。</h1>
        <p class="lead">色温、亮度、多屏独立调校，8 种护眼模式一键切换。<br>不登录 · 不联网 · 无遥测，数据只留在这台电脑上。</p>
        <div class="chips">
          <span class="chip"><i></i>智能亮度</span>
          <span class="chip"><i></i>日出日落自动调节</span>
          <span class="chip"><i></i>多显示器</span>
          <span class="chip"><i></i>20-20-20 休息提醒</span>
          <span class="chip"><i></i>完全离线</span>
        </div>
        <div class="hero-wrap" style="width:900px;align-self:center">${win("dashboard-warm", "SunScreen 晴幕 — 首页")}</div>
        <div class="spacer"></div>
        ${repoStrip()}
      </div>
      ${footer({ left: "本地优先 · 完全离线 · 无账号 · 无遥测", right: "macOS · GitHub Releases 下载 .dmg · 开源 MIT", hideRepo: true })}
    </div>`,
  },
  {
    name: "poster-02-smart-brightness",
    html: `<div class="poster">
      ${sunRays()}
      <span class="ghost">01</span>
      ${header("01 / 06 · 智能亮度")}
      <div class="main">
        <div class="eyebrow">特色功能 · 智能亮度</div>
        <h2 class="sm">屏幕有多亮，<br>它就替你调多<span class="grad">柔</span>。</h2>
        <p class="lead">每 <b>1.5 秒</b>在本机采样一次画面明暗，综合平均亮度、浅色与高光占比、对比度算出舒适度，只在该模式亮度基础上平滑下调——亮白画面不刺眼，暗画面不突兀。</p>
        <div class="metrics">
          <div class="metric"><div class="v">1.5<small>s</small></div><div class="k">画面明暗采样间隔</div></div>
          <div class="metric"><div class="v">≤60<small>%</small></div><div class="k">亮白画面默认最多下调</div></div>
          <div class="metric"><div class="v">0.5<small>s</small></div><div class="k">亮度平滑过渡</div></div>
          <div class="metric"><div class="v">0</div><div class="k">截图保存与上传</div></div>
        </div>
        <div class="formula">
          <span class="f">S = <b>0.4</b>L + <b>0.3</b>W + <b>0.2</b>H + <b>0.1</b>C</span>
          <span class="d">综合舒适度 · 越高说明画面越亮、越刺眼</span>
        </div>
        <div class="spacer"></div>
        ${win("settings-smart", "SunScreen 晴幕 — 设置 · 智能亮度")}
        <div class="note"><b>只调亮度</b>，色温 / RGB / Gamma / 对比度 / 饱和度不变 · 力度 0–10 可调 · 默认关闭 · macOS 14+ 需「屏幕录制」权限</div>
      </div>
      ${footer()}
    </div>`,
  },
  {
    name: "poster-03-automation-breaks",
    html: `<div class="poster">
      ${sunRays()}
      <span class="ghost">02</span>
      ${header("02 / 06 · 自动调节 · 休息提醒")}
      <div class="main">
        <div class="eyebrow">让屏幕跟着一天的节奏走</div>
        <h2 class="sm">跟着日出日落，<br>也提醒你<span class="grad">歇一歇</span>。</h2>
        <div class="feat-rows">
          <div class="feat-row">
            <div class="feat-text">
              <div class="feat-ico">${ICON.sunrise}</div>
              <h3>自动调节</h3>
              <ul>
                <li>按星期与时间段自动切换预设</li>
                <li>系统定位或手动经纬度计算日出日落</li>
                <li>过渡时间内平滑混合日间 / 夜间</li>
              </ul>
            </div>
            ${win("automation", "SunScreen 晴幕 — 自动调节")}
          </div>
          <div class="feat-row rev">
            <div class="feat-text">
              <div class="feat-ico">${ICON.coffee}</div>
              <h3>休息提醒</h3>
              <ul>
                <li>20-20-20：每 20 分钟远眺 20 秒</li>
                <li>桌面通知 · 提示音 · 多屏全屏休息提醒</li>
                <li>仅在应用运行时计时，不采集屏幕内容</li>
              </ul>
            </div>
            ${win("breaks", "SunScreen 晴幕 — 休息提醒")}
          </div>
        </div>
      </div>
      ${footer()}
    </div>`,
  },
  {
    name: "poster-04-presets",
    html: `<div class="poster">
      ${sunRays()}
      <span class="ghost">03</span>
      ${header("03 / 06 · 护眼模式")}
      <div class="main">
        <div class="eyebrow">8 种内置场景 + 自定义预设</div>
        <h2 class="sm">8 种场景模式，<br>一键切换你的<span class="grad">光</span>。</h2>
        <div class="modes">
          <div class="mode"><div class="n">日间模式</div><div class="s">6500K · 标准日光</div></div>
          <div class="mode on"><div class="n">暖光模式</div><div class="s">4000K · 柔和暖色</div></div>
          <div class="mode"><div class="n">夜间模式</div><div class="s">3000K · 夜间工作</div></div>
          <div class="mode"><div class="n">阅读模式</div><div class="s">4500K · 类纸暖色</div></div>
          <div class="mode"><div class="n">编程模式</div><div class="s">5500K · 长时间开发</div></div>
          <div class="mode"><div class="n">设计模式</div><div class="s">6500K · 准确显色</div></div>
          <div class="mode"><div class="n">观影模式</div><div class="s">5500K · 高对比高饱和</div></div>
          <div class="mode"><div class="n">睡前模式</div><div class="s">2500K · 极暖低亮</div></div>
        </div>
        <div class="spacer"></div>
        ${win("eye-care", "SunScreen 晴幕 — 护眼模式")}
        <div class="caption">${ICON.check}<span><b>自定义预设</b>：新建、编辑、复制、删除；编辑时实时应用到屏幕，取消或关闭自动恢复原状态，保存后默认应用。</span></div>
      </div>
      ${footer()}
    </div>`,
  },
  {
    name: "poster-05-displays",
    html: `<div class="poster">
      ${sunRays()}
      <span class="ghost">04</span>
      ${header("04 / 06 · 多显示器")}
      <div class="main">
        <div class="eyebrow">多显示器独立调校</div>
        <h2 class="sm">每块屏幕，<br>都有自己的<span class="grad">舒适参数</span>。</h2>
        <div class="params">
          <div class="param"><div class="n">亮度</div><div class="d">25–100% 独立调节</div></div>
          <div class="param"><div class="n">色温</div><div class="d">2500K–6500K 连续可调</div></div>
          <div class="param"><div class="n">RGB 三通道</div><div class="d">红 / 绿 / 蓝独立校准</div></div>
          <div class="param"><div class="n">Gamma</div><div class="d">独立传输曲线</div></div>
          <div class="param"><div class="n">对比度</div><div class="d">按屏幕单独设置</div></div>
          <div class="param"><div class="n">饱和度</div><div class="d">逐通道软件近似效果</div></div>
        </div>
        <div class="spacer"></div>
        ${win("displays", "SunScreen 晴幕 — 显示器")}
        <div class="pillars">
          <span class="pillar">${ICON.check}每台显示器独立保存</span>
          <span class="pillar">${ICON.check}支持一键同步所有显示器</span>
          <span class="pillar">${ICON.check}一键恢复原始色彩</span>
        </div>
      </div>
      ${footer()}
    </div>`,
  },
  {
    name: "poster-06-privacy",
    html: `<div class="poster">
      ${sunRays()}
      <span class="ghost">05</span>
      ${header("05 / 06 · 本地优先与安全恢复")}
      <div class="main">
        <div class="eyebrow">本地优先 · 完全离线</div>
        <h2 class="sm">你的屏幕数据，<br>只留在<span class="grad">这台电脑</span>。</h2>
        <p class="lead">不登录、不联网、无遥测、无远端数据库。设置与统计保存在本地 SQLite，每天首次启动自动生成一份本地备份，仅保留最近 7 份。</p>
        <div class="privacy-grid">
          <div class="ptile"><div class="ico">${ICON.check}</div><div><div class="t">完全离线可用</div><div class="d">核心功能不需要网络连接</div></div></div>
          <div class="ptile"><div class="ico">${ICON.check}</div><div><div class="t">本地 SQLite 存储</div><div class="d">数据只写在这台设备上</div></div></div>
          <div class="ptile"><div class="ico">${ICON.check}</div><div><div class="t">无账号 · 无遥测</div><div class="d">没有后台上报，也不上传配置</div></div></div>
          <div class="ptile"><div class="ico">${ICON.shield}</div><div><div class="t">异常退出自动恢复</div><div class="d">下次启动自动还原 ColorSync 默认色彩</div></div></div>
          <div class="ptile"><div class="ico">${ICON.shield}</div><div><div class="t">安全恢复兜底</div><div class="d">退出、关闭或切换失败时精确恢复原始 Gamma</div></div></div>
          <div class="ptile"><div class="ico">${ICON.check}</div><div><div class="t">智能亮度仅内存统计</div><div class="d">不保存截图，不上传任何像素数据</div></div></div>
        </div>
        <div class="spacer"></div>
        ${win("settings-safety", "SunScreen 晴幕 — 设置 · 安全恢复", { style: "width:850px" })}
      </div>
      ${footer()}
    </div>`,
  },
  {
    name: "poster-07-cta",
    html: `<div class="poster light-base">
      ${sunRays()}
      ${header("06 / 06 · 开源与获取")}
      <div class="cta-wrap">
        <img class="cta-icon" src="../../../public/sun.svg" alt="" />
        <div class="cta-name">SunScreen<small>晴幕</small></div>
        <div class="cta-slogan">让每一块屏幕，都更<span class="grad">舒适</span>。</div>
        <div class="hero-wrap" style="width:820px;margin-top:24px">${win("dashboard-light", "SunScreen 晴幕 — 首页 · 浅色", { light: true, cls: "light" })}</div>
        <div class="spacer"></div>
        <div class="cta-card">
          <div>
            <div class="cta-kicker">${ICON.github} OPEN SOURCE · MIT LICENSE</div>
            <div class="cta-title">喜欢这个项目？去 GitHub 点个 <span>Star</span></div>
            <div class="cta-url">github.com/JacksonGao188/SunScreen</div>
          </div>
          <div class="cta-btn">${ICON.star}<span>Star</span></div>
        </div>
        <div class="cta-store"><span><b>直接下载</b></span><span class="sep"></span><span>GitHub Releases → <b>SunScreen_1.1.0_aarch64.dmg</b> · macOS（Apple Silicon）</span></div>
      </div>
      ${footer({ left: "本地优先 · 完全离线 · 开源 MIT", right: "欢迎 Star / Watch / Issue / PR", hideRepo: true })}
    </div>`,
  },
];

async function renderPosters() {
  const htmlPath = resolve(outDir, "_posters.html");
  const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8" />
  <title>SunScreen 晴幕 — 小红书海报</title><style>${CSS}</style></head>
  <body>${posters.map((p) => p.html).join("\n")}</body></html>`;
  writeFileSync(htmlPath, html, "utf8");

  const renderBrowser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await renderBrowser.newPage({
    viewport: { width: 1080, height: 1440 },
    deviceScaleFactor: 1,
  });
  page.on("pageerror", (error) => errors.push(`[render] ${error.message}`));
  await page.goto(`file://${htmlPath}`, { waitUntil: "load" });
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(
      Array.from(document.images).map((img) =>
        img.complete
          ? Promise.resolve()
          : new Promise((resolve) => {
              img.onload = resolve;
              img.onerror = resolve;
            }),
      ),
    );
  });
  await page.waitForTimeout(500);

  const elements = await page.locator(".poster").all();
  for (let i = 0; i < elements.length; i += 1) {
    const path = resolve(outDir, `${posters[i].name}.png`);
    await elements[i].screenshot({ path });
    console.log(`rendered ${posters[i].name}.png`);
  }
  await renderBrowser.close();
  rmSync(htmlPath, { force: true });
}

await renderPosters();
if (errors.length) {
  console.log("ERRORS:");
  for (const error of errors) console.log(error);
  process.exitCode = 1;
}
