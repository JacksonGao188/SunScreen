import { NavLink } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  BarChart3,
  Coffee,
  LayoutDashboard,
  Monitor,
  Moon,
  Settings,
  ShieldCheck,
  Sun,
  SunMedium,
  Timer,
  type LucideIcon,
} from "lucide-react";
import { useSettingsStore } from "@/stores/settingsStore";
import { useAppStore } from "@/stores/appStore";
import { SmartBrightnessToggle } from "./SmartBrightnessToggle";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { isTauri } from "@/services/backend";
import type { ThemeMode } from "@/types";

const NAV_ITEMS: { to: string; labelKey: string; icon: LucideIcon }[] = [
  { to: "/", labelKey: "nav.dashboard", icon: LayoutDashboard },
  { to: "/displays", labelKey: "nav.displays", icon: Monitor },
  { to: "/eye-care", labelKey: "nav.eyeCare", icon: SunMedium },
  { to: "/automation", labelKey: "nav.auto", icon: Timer },
  { to: "/breaks", labelKey: "nav.breaks", icon: Coffee },
  { to: "/statistics", labelKey: "nav.statistics", icon: BarChart3 },
  { to: "/settings", labelKey: "nav.settings", icon: Settings },
];

function ThemeButton({
  mode,
  icon: Icon,
  label,
}: {
  mode: ThemeMode;
  icon: LucideIcon;
  label: string;
}) {
  const theme = useSettingsStore((state) => state.theme);
  const setTheme = useSettingsStore((state) => state.setTheme);
  const active = theme === mode;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          onClick={() => void setTheme(mode)}
          aria-label={label}
          aria-pressed={active}
          className={cn(
            "flex h-7 w-7 items-center justify-center rounded-md transition-colors",
            active
              ? "bg-white/[0.09] text-foreground shadow-sm"
              : "text-muted-foreground/70 hover:text-foreground",
          )}
        >
          <Icon className="h-3.5 w-3.5" />
        </button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

export function Sidebar() {
  const { t } = useTranslation();
  const info = useAppStore((state) => state.info);
  const localFirst = t("app.localFirstShort");

  return (
    <aside className="flex w-[230px] shrink-0 flex-col border-r border-white/[0.055] bg-[hsl(var(--sidebar))] backdrop-blur-2xl">
      <div className="app-drag-region h-8 shrink-0" />
      <div className="flex items-center gap-3 px-5 pb-7 pt-2">
        <div className="flex h-9 w-9 items-center justify-center rounded-[11px] bg-gradient-to-br from-brand-200 to-brand-500 text-ink-900 shadow-glow">
          <Sun className="h-[18px] w-[18px]" strokeWidth={2.2} />
        </div>
        <div className="min-w-0">
          <div className="text-[14.5px] font-semibold leading-tight tracking-tight text-foreground">
            SunScreen
          </div>
          <div className="text-[10.5px] tracking-[0.08em] text-muted-foreground/80">
            晴幕 · {localFirst}
          </div>
        </div>
      </div>

      <nav className="flex flex-1 flex-col gap-0.5 px-3">
        {NAV_ITEMS.map(({ to, labelKey, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            end={to === "/"}
            className={({ isActive }) =>
              cn(
                "group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13px] font-medium transition-all duration-200",
                isActive
                  ? "bg-primary/[0.11] text-primary"
                  : "text-muted-foreground hover:bg-white/[0.045] hover:text-foreground",
              )
            }
          >
            {({ isActive }) => (
              <>
                <span
                  className={cn(
                    "absolute left-0 top-1/2 h-4 w-[2.5px] -translate-y-1/2 rounded-full bg-primary transition-opacity",
                    isActive ? "opacity-100" : "opacity-0",
                  )}
                />
                <Icon
                  className={cn(
                    "h-[17px] w-[17px] shrink-0 transition-colors",
                    isActive
                      ? "text-primary"
                      : "text-muted-foreground/75 group-hover:text-foreground/90",
                  )}
                  strokeWidth={1.8}
                />
                <span className="truncate">{t(labelKey)}</span>
              </>
            )}
          </NavLink>
        ))}
      </nav>

      <div className="mt-auto space-y-3 px-3 pb-4">
        <div className="rounded-xl border border-white/[0.055] bg-white/[0.025] p-2.5">
          <div className="mb-2 flex items-center gap-1.5 px-1 text-[10.5px] font-medium text-muted-foreground/80">
            <ShieldCheck className="h-3 w-3 text-emerald-400/80" />
            {t("app.localFirst")}
          </div>
          <div className="flex items-center gap-1 rounded-lg bg-background/60 p-0.5">
            <ThemeButton mode="dark" icon={Moon} label={t("settings.themeDark")} />
            <ThemeButton mode="light" icon={Sun} label={t("settings.themeLight")} />
            <ThemeButton
              mode="system"
              icon={Monitor}
              label={t("settings.themeSystem")}
            />
            <div className="ml-auto pr-1.5 font-mono text-[9.5px] text-muted-foreground/40">
              v{info?.version ?? "1.0.0"}
            </div>
          </div>
        </div>
        <SmartBrightnessToggle />
        <div className="flex items-center gap-2 px-1 text-[10px] text-muted-foreground/45">
          <span className="h-1 w-1 rounded-full bg-emerald-400/70" />
          {t("settings.localOnly")}
          <span className="ml-auto">{t("app.chineseName")}</span>
        </div>
        {!isTauri() ? (
          <div className="rounded-md border border-amber-400/20 bg-amber-400/[0.08] px-2 py-1 text-center text-[9.5px] text-amber-300/90">
            {t("common.browserPreview")}
          </div>
        ) : null}
      </div>
    </aside>
  );
}
