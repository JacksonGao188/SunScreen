// Validates every locale against en-US: keys, placeholders, arrays, nativeMenu.
import { readFileSync } from "node:fs";

const locales = [
  "en-US", "zh-CN", "hi-IN", "es-ES", "ar-SA", "fr-FR", "bn-BD", "pt-BR",
  "id-ID", "ur-PK", "ru-RU", "de-DE", "ja-JP", "pcm-NG", "ar-EG", "mr-IN",
  "vi-VN", "te-IN", "sw-KE", "ha-NG", "ko-KR", "zh-TW",
];

const read = (code) =>
  JSON.parse(readFileSync(`src/locales/${code}.json`, "utf8"));

function leaves(value, prefix = "", out = new Map()) {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    for (const [key, child] of Object.entries(value)) {
      leaves(child, prefix ? `${prefix}.${key}` : key, out);
    }
  } else {
    out.set(prefix, value);
  }
  return out;
}

const placeholders = (text) =>
  [...String(text).matchAll(/\{\{[^}]+\}\}/g)].map((m) => m[0]).sort().join(",");

const base = leaves(read("en-US"));
let failures = 0;

for (const code of locales) {
  let data;
  try {
    data = read(code);
  } catch (error) {
    console.error(`✗ ${code}: ${error.message}`);
    failures += 1;
    continue;
  }
  const current = leaves(data);
  const missing = [...base.keys()].filter((key) => !current.has(key));
  const extra = [...current.keys()].filter((key) => !base.has(key));
  if (missing.length) {
    console.error(`✗ ${code}: missing ${missing.length} keys (${missing.slice(0, 4).join(", ")})`);
    failures += 1;
  }
  if (extra.length) {
    console.error(`✗ ${code}: extra ${extra.length} keys (${extra.slice(0, 4).join(",")})`);
    failures += 1;
  }
  for (const [key, value] of base) {
    if (!current.has(key)) continue;
    const translated = current.get(key);
    if (typeof value === "string" && placeholders(value) !== placeholders(translated)) {
      console.error(`✗ ${code}: placeholder mismatch at ${key} (${JSON.stringify(translated)})`);
      failures += 1;
    }
    if (Array.isArray(value)) {
      const array = translated;
      if (!Array.isArray(array) || array.length !== value.length) {
        console.error(`✗ ${code}: array length mismatch at ${key}`);
        failures += 1;
      }
    }
  }
  if (!data.nativeMenu?.tray?.open) {
    console.error(`✗ ${code}: missing nativeMenu.tray labels`);
    failures += 1;
  }
  const expectedChineseName = code === "zh-CN" || code === "zh-TW" ? "晴幕" : "SunScreen";
  if (
    data.app?.name !== "SunScreen" ||
    data.app?.chineseName !== expectedChineseName
  ) {
    console.error(`✗ ${code}: product names must stay "SunScreen"/"晴幕"`);
    failures += 1;
  }
  const tooltip = data.nativeMenu?.tray?.tooltipOn ?? "";
  if (!String(tooltip).startsWith("SunScreen · ")) {
    console.error(`✗ ${code}: tray tooltip must start with "SunScreen · "`);
    failures += 1;
  }
  if (!missing.length && !extra.length) console.log(`✓ ${code} (${current.size} keys)`);
}

if (failures) {
  console.error(`\n${failures} locale problem(s)`);
  process.exit(1);
}
console.log("\nAll locales valid.");
