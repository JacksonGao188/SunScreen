import type { ThemeMode } from "@/types";

const THEME_KEY = "sunscreen-theme";

export function resolveDark(theme: ThemeMode): boolean {
  if (theme === "system") {
    return window.matchMedia("(prefers-color-scheme: dark)").matches;
  }
  return theme === "dark";
}

export function applyTheme(theme: ThemeMode) {
  document.documentElement.classList.toggle("dark", resolveDark(theme));
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // Storage can be unavailable; the in-memory theme still works.
  }
}

export function watchSystemTheme(onChange: () => void): () => void {
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  const handler = () => onChange();
  media.addEventListener("change", handler);
  return () => media.removeEventListener("change", handler);
}
