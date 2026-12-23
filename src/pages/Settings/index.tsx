import { useEffect, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  Activity,
  Check,
  Database,
  Download,
  Eye,
  FileJson,
  Gauge,
  Keyboard,
  Languages,
  Loader2,
  LogIn,
  Moon,
  Monitor,
  PanelTop,
  Pipette,
  RefreshCcw,
  RotateCcw,
  ShieldCheck,
  SkipForward,
  Snowflake,
  Sun,
  SunMedium,
  Thermometer,
  Trash2,
  Upload,
} from "lucide-react";
import { PageHeader } from "@/components/common/PageHeader";
import { SettingItem } from "@/components/common/SettingItem";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { ShortcutInput, formatShortcut } from "@/components/common/ShortcutInput";
import { SliderRow } from "@/components/controls/SliderRow";
import { StrengthSlider } from "@/components/controls/StrengthSlider";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useSettingsStore } from "@/stores/settingsStore";
import { useDisplayStore } from "@/stores/displayStore";
import { usePresetStore } from "@/stores/presetStore";
import { useSchedulerStore } from "@/stores/schedulerStore";
import { useAppStore } from "@/stores/appStore";
import {
  applyAppearance,
  applyThemeColor,
  contrastTextColor,
  DEFAULT_THEME_COLOR,
  THEME_COLOR_OPTIONS,
} from "@/lib/theme";
import { backupService } from "@/services/backupService";
import { displayService } from "@/services/displayService";
import { shortcutService } from "@/services/shortcutService";
import { checkForUpdates, openUpdatePage } from "@/services/updateService";
import { normalizeError } from "@/services/backend";
import {
  DEFAULT_SHORTCUTS,
  LANGUAGES,
  type Language,
  type ShortcutAction,
  type ShortcutDef,
  type ThemeMode,
} from "@/types";
import { toastError, toastInfo, toastSuccess, toastUpdate } from "@/lib/toast";
import { normalizeAccelerator } from "@/lib/shortcut";
import { cn } from "@/lib/utils";
import i18n from "@/locales";

const THEME_OPTIONS: { value: ThemeMode; labelKey: string; icon: typeof Moon }[] =
  [
    { value: "dark", labelKey: "settings.themeDark", icon: Moon },
    { value: "light", labelKey: "settings.themeLight", icon: Sun },
    { value: "system", labelKey: "settings.themeSystem", icon: Monitor },
  ];

const ACTION_ICONS: Record<ShortcutAction, typeof Eye> = {
  toggle_eye_care: Eye,
  next_preset: SkipForward,
  brightness_up: SunMedium,
  brightness_down: Sun,
  temperature_up: Thermometer,
  temperature_down: Snowflake,
  reset_all_displays: RotateCcw,
};

function SectionTitle({
  icon: Icon,
  title,
  subtitle,
  action,
}: {
  icon: typeof Eye;
  title: string;
  subtitle?: string;
  action?: ReactNode;
}) {
  return (
    <div className="mb-2 flex items-start justify-between gap-3">
      <div className="flex items-center gap-2.5">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <Icon className="h-4 w-4" />
        </span>
        <div>
          <div className="text-[13.5px] font-semibold text-foreground">
            {title}
          </div>
          {subtitle ? (
            <div className="mt-0.5 text-[11px] text-muted-foreground">
              {subtitle}
            </div>
          ) : null}
        </div>
      </div>
      {action}
    </div>
  );
}

export function SettingsPage() {
  const { t } = useTranslation();
  const theme = useSettingsStore((state) => state.theme);
  const themeColor = useSettingsStore((state) => state.themeColor);
  const language = useSettingsStore((state) => state.language);
  const minimizeToTray = useSettingsStore((state) => state.minimizeToTray);
  const startAtLogin = useSettingsStore((state) => state.startAtLogin);
  const autoRestore = useSettingsStore((state) => state.autoRestore);
  const shortcuts = useSettingsStore((state) => state.shortcuts);
  const setTheme = useSettingsStore((state) => state.setTheme);
  const setThemeColor = useSettingsStore((state) => state.setThemeColor);
  const setLanguage = useSettingsStore((state) => state.setLanguage);
  const setMinimizeToTray = useSettingsStore((state) => state.setMinimizeToTray);
  const setStartAtLogin = useSettingsStore((state) => state.setStartAtLogin);
  const setAutoRestore = useSettingsStore((state) => state.setAutoRestore);
  const setShortcuts = useSettingsStore((state) => state.setShortcuts);
  const usageRecording = useSettingsStore((state) => state.usageRecording);
  const setUsageRecording = useSettingsStore((state) => state.setUsageRecording);
  const smartBrightnessStrength = useSettingsStore(
    (state) => state.smartBrightnessStrength,
  );
  const setSmartBrightnessStrength = useSettingsStore(
    (state) => state.setSmartBrightnessStrength,
  );
  const smartBrightnessMin = useSettingsStore(
    (state) => state.smartBrightnessMin,
  );
  const smartBrightnessMax = useSettingsStore(
    (state) => state.smartBrightnessMax,
  );
  const setSmartBrightnessRange = useSettingsStore(
    (state) => state.setSmartBrightnessRange,
  );
  const info = useAppStore((state) => state.info);

  const [draft, setDraft] = useState<ShortcutDef[]>(DEFAULT_SHORTCUTS);
  const [shortcutErrors, setShortcutErrors] = useState<Record<string, string>>(
    {},
  );
  const [busy, setBusy] = useState<string | null>(null);
  const [updateBusy, setUpdateBusy] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  const isMac =
    info?.platform === "macos" || navigator.userAgent.includes("Mac");
  const isIpad = info?.platform === "ipados";
  const isDesktop = !isIpad;
  const supportsAppStoreUpdates =
    info?.platform === "macos" || info?.platform === "browser-preview";

  useEffect(() => {
    if (shortcuts.length > 0) setDraft(shortcuts);
  }, [shortcuts]);

  const platformLabel = (() => {
    switch (info?.platform) {
      case "macos":
        return "macOS";
      case "windows":
        return "Windows";
      case "ipados":
        return "iPadOS";
      case "browser-preview":
        return t("common.browserPreview");
      default:
        return info?.platform ?? "—";
    }
  })();

  const handleTheme = async (next: ThemeMode) => {
    applyAppearance(next, themeColor);
    await setTheme(next);
  };

  const handleThemeColor = async (color: string) => {
    applyThemeColor(color);
    await setThemeColor(color);
  };

  const isCustomColor = !THEME_COLOR_OPTIONS.some(
    (option) => option.hex === themeColor,
  );

  const handleLanguage = async (next: Language) => {
    await setLanguage(next);
    await i18n.changeLanguage(next);
  };

  const updateShortcut = (action: ShortcutAction, accelerator: string) => {
    setDraft((current) =>
      current.map((item) =>
        item.action === action ? { ...item, accelerator } : item,
      ),
    );
    setShortcutErrors((current) => {
      const next = { ...current };
      delete next[action];
      return next;
    });
  };

  const toggleShortcut = (action: ShortcutAction, enabled: boolean) => {
    setDraft((current) =>
      current.map((item) =>
        item.action === action ? { ...item, enabled } : item,
      ),
    );
  };

  const applyShortcuts = async () => {
    setBusy("shortcuts");
    setShortcutErrors({});
    try {
      // Reject duplicates before persisting them. Compare normalized
      // accelerators so equivalent spellings such as `Cmd+Shift+E` and
      // `CmdOrCtrl+Shift+E` (or `Ctrl` vs `Cmd`) are treated as the same key.
      const duplicateErrors: Record<string, string> = {};
      const seen = new Map<string, string>();
      for (const shortcut of draft) {
        if (!shortcut.enabled || !shortcut.accelerator.trim()) continue;
        const normalized = normalizeAccelerator(shortcut.accelerator, isMac);
        if (!normalized) continue;
        const existing = seen.get(normalized);
        if (existing) {
          duplicateErrors[shortcut.action] = t("settings.shortcutConflict", {
            keys: formatShortcut(shortcut.accelerator, isMac),
          });
          continue;
        }
        seen.set(normalized, shortcut.action);
      }
      if (Object.keys(duplicateErrors).length > 0) {
        setShortcutErrors(duplicateErrors);
        toastError(Object.values(duplicateErrors)[0]);
        return;
      }
      await setShortcuts(draft);
      const results = await shortcutService.register(draft);
      const errors: Record<string, string> = {};
      for (const result of results) {
        if (!result.success) {
          const isConflict =
            result.error?.startsWith("Conflicts with another action") ?? false;
          errors[result.action] = t(
            isConflict ? "settings.shortcutConflict" : "settings.shortcutInvalid",
            { keys: formatShortcut(result.accelerator, isMac) },
          );
        }
      }
      setShortcutErrors(errors);
      if (Object.keys(errors).length > 0) {
        toastError(Object.values(errors)[0]);
      } else {
        toastSuccess(t("settings.shortcutSaved"));
      }
    } catch (error) {
      toastError(normalizeError(error));
    } finally {
      setBusy(null);
    }
  };

  const resetShortcuts = () => {
    setDraft(DEFAULT_SHORTCUTS);
    setShortcutErrors({});
  };

  const handleCheckUpdates = async () => {
    if (!info) return;
    setUpdateBusy(true);
    try {
      const result = await checkForUpdates({
        currentVersion: info.version,
        bundleId: info.bundleId,
        language,
      });
      if (result.updateAvailable && result.latestVersion) {
        toastUpdate(
          t("settings.updateAvailable", { version: result.latestVersion }),
          t("settings.updateInStore"),
          () => void openUpdatePage().catch(() => undefined),
        );
      } else if (result.latestVersion) {
        toastInfo(t("settings.upToDate"));
      } else {
        toastInfo(t("settings.updateUnavailable"));
      }
    } catch {
      toastError(t("settings.updateCheckFailed"));
    } finally {
      setUpdateBusy(false);
    }
  };

  const reloadAll = async () => {
    await useSettingsStore.getState().load();
    await Promise.all([
      useDisplayStore.getState().load(),
      usePresetStore.getState().load(),
      useSchedulerStore.getState().load(),
    ]);
    await i18n.changeLanguage(useSettingsStore.getState().language);
    await shortcutService
      .register(useSettingsStore.getState().shortcuts)
      .catch(() => undefined);
  };

  const handleExport = async () => {
    setBusy("export");
    try {
      const result = await backupService.exportBackup();
      if (result) {
        toastSuccess(t("settings.exportSuccess", { path: result.path }));
      }
    } catch (error) {
      toastError(normalizeError(error));
    } finally {
      setBusy(null);
    }
  };

  const handleImport = async () => {
    setBusy("import");
    try {
      const summary = await backupService.importBackup();
      if (summary) {
        // Clear any filter applied before the import; the reload will apply
        // the imported state if eye care was enabled in the backup.
        await displayService.restoreAll().catch(() => undefined);
        await reloadAll();
        toastSuccess(
          t("settings.importSuccess", {
            presets: summary.presetsImported,
            schedules: summary.schedulesImported,
            settings: summary.settingsImported,
          }),
        );
      }
    } catch (error) {
      toastError(normalizeError(error));
    } finally {
      setBusy(null);
    }
  };

  const handleResetData = async () => {
    try {
      await backupService.resetAllData();
      await reloadAll();
      applyAppearance("dark", DEFAULT_THEME_COLOR);
      toastSuccess(t("settings.resetSuccess"));
    } catch (error) {
      toastError(normalizeError(error));
    }
  };

  return (
    <div className="animate-fade-in">
      <PageHeader
        title={t("settings.title")}
        subtitle={t("settings.subtitle")}
      />

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-5">
          <SectionTitle
            icon={Sun}
            title={t("settings.appearance")}
            subtitle={t("settings.theme")}
          />
          <div className="mt-1 space-y-3">
            <div className="grid grid-cols-3 gap-2">
              {THEME_OPTIONS.map((option) => {
                const Icon = option.icon;
                const active = theme === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => void handleTheme(option.value)}
                    className={cn(
                      "flex flex-col items-center gap-2 rounded-xl border px-3 py-3 text-[11.5px] transition-all",
                      active
                        ? "border-primary/35 bg-primary/10 text-primary shadow-glow"
                        : "border-white/[0.06] bg-white/[0.02] text-muted-foreground hover:border-white/[0.12] hover:text-foreground",
                    )}
                  >
                    <Icon className="h-4 w-4" />
                    {t(option.labelKey)}
                  </button>
                );
              })}
            </div>

            <div className="rounded-xl border border-white/[0.055] bg-white/[0.015] px-3 py-2.5">
              <div className="min-w-0">
                <div className="text-[12.5px] font-medium text-foreground">
                  {t("settings.themeColor")}
                </div>
                <div className="mt-0.5 text-[10.5px] text-muted-foreground">
                  {t("settings.themeColorHint")}
                </div>
              </div>
              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                {THEME_COLOR_OPTIONS.map((option) => {
                  const active = themeColor === option.hex;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      title={t(option.labelKey)}
                      aria-label={t(option.labelKey)}
                      aria-pressed={active}
                      onClick={() => void handleThemeColor(option.hex)}
                      className={cn(
                        "relative flex h-7 w-7 items-center justify-center rounded-full transition-transform hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60",
                        active
                          ? "ring-2 ring-foreground/40 ring-offset-2 ring-offset-card"
                          : "ring-1 ring-inset ring-black/10 dark:ring-white/15",
                      )}
                      style={{ backgroundColor: option.hex }}
                    >
                      {active ? (
                        <Check
                          className="h-3.5 w-3.5"
                          strokeWidth={3}
                          style={{ color: contrastTextColor(option.hex) }}
                        />
                      ) : null}
                    </button>
                  );
                })}
                <span className="mx-0.5 h-5 w-px bg-white/[0.08]" />
                <label
                  title={t("settings.themeColorCustom")}
                  className={cn(
                    "relative flex h-7 w-7 cursor-pointer items-center justify-center rounded-full transition-transform hover:scale-110",
                    isCustomColor
                      ? "ring-2 ring-foreground/40 ring-offset-2 ring-offset-card"
                      : "ring-1 ring-inset ring-black/10 dark:ring-white/15",
                  )}
                  style={{
                    background: isCustomColor
                      ? themeColor
                      : "conic-gradient(from 0deg, #F87171, #FBBF24, #34D399, #22D3EE, #A78BFA, #F472B6, #F87171)",
                  }}
                >
                  <input
                    type="color"
                    value={themeColor}
                    aria-label={t("settings.themeColorCustom")}
                    onChange={(event) =>
                      void handleThemeColor(event.target.value)
                    }
                    className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                  />
                  <Pipette
                    className="pointer-events-none h-3.5 w-3.5"
                    style={
                      isCustomColor
                        ? { color: contrastTextColor(themeColor) }
                        : {
                            color: "#FFFFFF",
                            filter: "drop-shadow(0 1px 2px rgba(0,0,0,0.5))",
                          }
                    }
                  />
                </label>
              </div>
            </div>

            <SettingItem
              icon={Languages}
              title={t("settings.language")}
              iconTone="muted"
              control={
                <Select
                  value={language}
                  onValueChange={(value) =>
                    void handleLanguage(value as Language)
                  }
                >
                  <SelectTrigger className="h-9 w-[220px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="w-[280px]">
                    {LANGUAGES.map((option) => (
                      <SelectItem key={option.code} value={option.code}>
                        <span>{option.label}</span>
                        {option.english !== option.label ? (
                          <span className="ms-2 text-[10px] text-muted-foreground">
                            {option.english}
                          </span>
                        ) : null}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              }
            />
          </div>
        </Card>

        <Card className="p-5">
          <SectionTitle
            icon={Monitor}
            title={t("settings.systemSection")}
          />
          <div className="divide-y divide-white/[0.055]">
            <SettingItem
              icon={LogIn}
              title={t("settings.startAtLogin")}
              description={
                isIpad ? t("settings.shortcutsDesktopOnly") : t("settings.startAtLoginHint")
              }
              control={
                <Switch
                  checked={startAtLogin}
                  disabled={isIpad}
                  onCheckedChange={(value) => void setStartAtLogin(value)}
                />
              }
            />
            <SettingItem
              icon={PanelTop}
              title={t("settings.minimizeToTray")}
              description={t("settings.minimizeToTrayHint")}
              control={
                <Switch
                  checked={minimizeToTray}
                  disabled={isIpad}
                  onCheckedChange={(value) => void setMinimizeToTray(value)}
                />
              }
            />
            <SettingItem
              icon={RefreshCcw}
              title={t("settings.autoRestore")}
              description={t("settings.autoRestoreHint")}
              control={
                <Switch
                  checked={autoRestore}
                  onCheckedChange={(value) => void setAutoRestore(value)}
                />
              }
            />
            {supportsAppStoreUpdates ? (
              <SettingItem
                icon={Download}
                title={t("settings.checkUpdates")}
                description={t("settings.updateOptional")}
                control={
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => void handleCheckUpdates()}
                    disabled={updateBusy || !info}
                  >
                    {updateBusy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <RefreshCcw className="h-3.5 w-3.5" />
                    )}
                    {updateBusy
                      ? t("settings.updateChecking")
                      : t("settings.checkUpdates")}
                  </Button>
                }
              />
            ) : null}
          </div>
          {isDesktop ? (
            <p className="mt-3 rounded-lg bg-white/[0.025] px-3 py-2 text-[10.5px] text-muted-foreground/75">
              {t("settings.trayNote")}
            </p>
          ) : null}
        </Card>
      </div>

      <Card className="mt-4 p-5">
        <SectionTitle
          icon={Gauge}
          title={t("eyeCare.smartBrightness.title")}
          subtitle={t("settings.smartBrightnessHint")}
        />
        <div className="space-y-5">
          <StrengthSlider
            label={t("settings.smartBrightnessStrength")}
            value={smartBrightnessStrength}
            min={0}
            max={10}
            onChange={(value) => void setSmartBrightnessStrength(value)}
            hint={t("settings.smartBrightnessStrengthHint")}
          />
          <div className="grid grid-cols-1 gap-x-5 gap-y-5 sm:grid-cols-2">
            <SliderRow
              label={t("settings.smartBrightnessMin")}
              value={smartBrightnessMin}
              min={0}
              max={100}
              step={1}
              unit="%"
              onChange={(value) =>
                void setSmartBrightnessRange(
                  Math.min(value, smartBrightnessMax),
                  smartBrightnessMax,
                )
              }
            />
            <SliderRow
              label={t("settings.smartBrightnessMax")}
              value={smartBrightnessMax}
              min={0}
              max={100}
              step={1}
              unit="%"
              onChange={(value) =>
                void setSmartBrightnessRange(
                  smartBrightnessMin,
                  Math.max(value, smartBrightnessMin),
                )
              }
            />
          </div>
        </div>
        <p className="mt-4 rounded-lg bg-white/[0.025] px-3 py-2 text-[10.5px] leading-relaxed text-muted-foreground/75">
          {t("settings.smartBrightnessRangeHint")}
        </p>
      </Card>

      <Card className="mt-4 p-5">
        <SectionTitle
          icon={Keyboard}
          title={t("settings.shortcuts")}
          subtitle={t("settings.shortcutsHint")}
          action={
            isDesktop ? (
              <div className="flex items-center gap-1.5">
                <Button variant="ghost" size="sm" onClick={resetShortcuts}>
                  <RotateCcw className="h-3.5 w-3.5" />
                  {t("settings.resetShortcuts")}
                </Button>
                <Button
                  size="sm"
                  onClick={() => void applyShortcuts()}
                  disabled={busy === "shortcuts"}
                >
                  {busy === "shortcuts" ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : null}
                  {t("settings.saveShortcuts")}
                </Button>
              </div>
            ) : null
          }
        />

        {!isDesktop ? (
          <p className="mt-2 rounded-lg bg-white/[0.025] px-3 py-2.5 text-[11px] text-muted-foreground">
            {t("settings.shortcutsDesktopOnly")}
          </p>
        ) : (
          <>
            <div className="mt-2 overflow-hidden rounded-xl border border-white/[0.055]">
              {draft.map((shortcut) => {
                const Icon = ACTION_ICONS[shortcut.action];
                const error = shortcutErrors[shortcut.action];
                return (
                  <div
                    key={shortcut.action}
                    className="flex items-center gap-3 border-b border-white/[0.045] bg-white/[0.012] px-3.5 py-2.5 last:border-0"
                  >
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/[0.04] text-muted-foreground">
                      <Icon className="h-3.5 w-3.5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-[12px] font-medium text-foreground/90">
                        {t(`shortcutActions.${shortcut.action}`)}
                      </div>
                      {error ? (
                        <div className="mt-0.5 text-[10.5px] text-red-300">
                          {error}
                        </div>
                      ) : null}
                    </div>
                    <ShortcutInput
                      value={shortcut.accelerator}
                      onChange={(accelerator) =>
                        updateShortcut(shortcut.action, accelerator)
                      }
                      isMac={isMac}
                      disabled={!shortcut.enabled}
                      invalid={Boolean(error)}
                    />
                    <Switch
                      checked={shortcut.enabled}
                      onCheckedChange={(value) =>
                        toggleShortcut(shortcut.action, value)
                      }
                    />
                  </div>
                );
              })}
            </div>
            <p className="mt-2 text-[10.5px] text-muted-foreground/65">
              {t("settings.shortcutConflictHint")}
            </p>
          </>
        )}
      </Card>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card className="p-5">
          <SectionTitle
            icon={Database}
            title={t("settings.data")}
            subtitle={t("settings.dataHint")}
          />
          <div className="mt-1 space-y-2">
            <SettingItem
              icon={Activity}
              title={t("settings.usageRecording")}
              description={t("settings.usageRecordingHint")}
              iconTone="muted"
              control={
                <Switch
                  checked={usageRecording}
                  onCheckedChange={(value) => void setUsageRecording(value)}
                />
              }
            />
            <SettingItem
              icon={Download}
              title={t("settings.exportBackup")}
              description={t("settings.dataHint")}
              iconTone="muted"
              control={
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => void handleExport()}
                  disabled={busy === "export"}
                >
                  {busy === "export" ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <FileJson className="h-3.5 w-3.5" />
                  )}
                  {t("settings.exportBackup")}
                </Button>
              }
            />
            <SettingItem
              icon={Upload}
              title={t("settings.importBackup")}
              description={t("settings.dataHint")}
              iconTone="muted"
              control={
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => void handleImport()}
                  disabled={busy === "import"}
                >
                  {busy === "import" ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Upload className="h-3.5 w-3.5" />
                  )}
                  {t("settings.importBackup")}
                </Button>
              }
            />
            <SettingItem
              icon={Trash2}
              title={t("settings.resetData")}
              description={t("settings.resetConfirmBody")}
              iconTone="muted"
              control={
                <Button
                  variant="outline"
                  size="sm"
                  className="text-red-300/90 hover:bg-red-400/[0.07] hover:text-red-300"
                  onClick={() => setConfirmReset(true)}
                >
                  {t("settings.resetData")}
                </Button>
              }
            />
          </div>
        </Card>

        <Card className="relative overflow-hidden p-5">
          <div className="pointer-events-none absolute inset-0 bg-brand-gradient opacity-50" />
          <div className="relative">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-brand-200 to-brand-500 text-ink-900 shadow-glow">
                <Sun className="h-5 w-5" strokeWidth={2.2} />
              </div>
              <div>
                <div className="text-[15px] font-semibold text-foreground">
                  {t("app.name")} · {t("app.chineseName")}
                </div>
                <div className="text-[11px] text-muted-foreground">
                  {t("settings.aboutTagline")}
                </div>
              </div>
              <Badge variant="secondary" className="ml-auto">
                {t("settings.version")} {info?.version ?? "1.0.0"}
              </Badge>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2 text-[11px]">
              <div className="rounded-lg bg-white/[0.03] px-2.5 py-2">
                <div className="text-muted-foreground/70">
                  {t("settings.platform")}
                </div>
                <div className="mt-0.5 text-foreground/90">{platformLabel}</div>
              </div>
              <div className="rounded-lg bg-white/[0.03] px-2.5 py-2">
                <div className="text-muted-foreground/70">
                  {t("settings.architecture")}
                </div>
                <div className="mt-0.5 text-foreground/90">
                  {info?.arch ?? "—"}
                </div>
              </div>
              <div className="col-span-2 rounded-lg bg-white/[0.03] px-2.5 py-2">
                <div className="text-muted-foreground/70">
                  {t("settings.databasePath")}
                </div>
                <div className="mt-0.5 break-all font-mono text-[10px] text-foreground/75">
                  {info?.databasePath ?? "—"}
                </div>
              </div>
            </div>

            <div className="mt-4 flex items-start gap-2 rounded-xl border border-emerald-400/15 bg-emerald-400/[0.05] px-3 py-2.5">
              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400/80" />
              <div>
                <div className="text-[11.5px] font-medium text-emerald-300/90">
                  {t("settings.localOnly")}
                </div>
                <p className="mt-0.5 text-[10.5px] leading-relaxed text-muted-foreground">
                  {t("settings.localOnlyBody")}
                </p>
              </div>
            </div>

            <p className="mt-3 text-[10.5px] leading-relaxed text-muted-foreground/75">
              {t("settings.privacyBody")}
            </p>
            <p className="mt-2 text-[10.5px] leading-relaxed text-muted-foreground/60">
              {t("settings.platformCapabilityNote")}
            </p>
            <div className="mt-4 flex items-center justify-between border-t border-white/[0.06] pt-3 text-[10px] text-muted-foreground/50">
              <span>{t("settings.privacyTitle")}</span>
              <span>{t("settings.copyright")}</span>
            </div>
          </div>
        </Card>
      </div>

      <ConfirmDialog
        open={confirmReset}
        onOpenChange={setConfirmReset}
        title={t("settings.resetConfirmTitle")}
        description={t("settings.resetConfirmBody")}
        destructive
        onConfirm={handleResetData}
      />
    </div>
  );
}
