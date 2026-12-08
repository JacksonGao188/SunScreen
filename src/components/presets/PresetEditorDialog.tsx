import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Check, Loader2 } from "lucide-react";
import type { ColorConfig, Preset } from "@/types";
import { DEFAULT_COLOR_CONFIG, isSameConfig } from "@/types";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BrightnessSlider } from "@/components/controls/BrightnessSlider";
import { TemperatureSlider } from "@/components/controls/TemperatureSlider";
import { GammaSlider } from "@/components/controls/GammaSlider";
import { RGBSliders } from "@/components/controls/RGBSlider";
import { SliderRow } from "@/components/controls/SliderRow";
import { ColorPreview } from "@/components/controls/ColorPreview";
import {
  PRESET_ICON_OPTIONS,
  getPresetIcon,
} from "@/components/common/PresetIcon";
import { cn } from "@/lib/utils";

interface PresetEditorDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  preset?: Preset | null;
  initialConfig?: ColorConfig;
  onPreview?: (config: ColorConfig) => void;
  onSave: (values: {
    id?: string;
    name: string;
    description: string;
    icon: string;
    config: ColorConfig;
  }) => Promise<boolean>;
}

export function PresetEditorDialog({
  open,
  onOpenChange,
  preset,
  initialConfig,
  onPreview,
  onSave,
}: PresetEditorDialogProps) {
  const { t } = useTranslation();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [icon, setIcon] = useState("sparkles");
  const [config, setConfig] = useState<ColorConfig>(DEFAULT_COLOR_CONFIG);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lastPreviewed = useRef<ColorConfig | null>(null);

  useEffect(() => {
    if (!open) return;
    setName(preset?.name ?? "");
    setDescription(preset?.description ?? "");
    setIcon(preset?.icon ?? "sparkles");
    setConfig(
      preset?.config
        ? { ...preset.config }
        : { ...(initialConfig ?? DEFAULT_COLOR_CONFIG) },
    );
    setError(null);
    // Re-initialize only when the dialog opens or the target preset changes.
  }, [open, preset?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!open) {
      lastPreviewed.current = null;
      return;
    }
    // The opening flow already previews the initial values natively. Only
    // send subsequent parameter changes to avoid a redundant apply.
    if (lastPreviewed.current === null) {
      lastPreviewed.current = config;
      return;
    }
    if (!isSameConfig(lastPreviewed.current, config)) {
      lastPreviewed.current = config;
      onPreview?.(config);
    }
  }, [config, open, onPreview]);

  const patch = (next: Partial<ColorConfig>) =>
    setConfig((current) => ({ ...current, ...next }));

  const handleSave = async () => {
    if (!name.trim()) {
      setError(t("eyeCare.nameRequired"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const success = await onSave({
        id: preset?.id,
        name: name.trim(),
        description: description.trim(),
        icon,
        config,
      });
      if (success) onOpenChange(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl overflow-hidden">
        <DialogHeader>
          <DialogTitle>
            {preset ? t("eyeCare.editTitle") : t("eyeCare.createTitle")}
          </DialogTitle>
          <DialogDescription>{t("eyeCare.systemPresetNote")}</DialogDescription>
        </DialogHeader>

        <div className="grid max-h-[56vh] gap-6 overflow-y-auto pr-1 md:grid-cols-[1.08fr_0.92fr]">
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="preset-name">{t("eyeCare.presetName")}</Label>
              <Input
                id="preset-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder={t("eyeCare.presetNamePlaceholder")}
                maxLength={80}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="preset-description">
                {t("eyeCare.description")}
              </Label>
              <Input
                id="preset-description"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                placeholder={t("eyeCare.descriptionPlaceholder")}
                maxLength={500}
              />
            </div>

            <div className="space-y-2">
              <Label>{t("eyeCare.icon")}</Label>
              <div className="flex flex-wrap gap-1.5">
                {PRESET_ICON_OPTIONS.map((option) => {
                  const Icon = getPresetIcon(option);
                  const active = icon === option;
                  return (
                    <button
                      key={option}
                      type="button"
                      onClick={() => setIcon(option)}
                      className={cn(
                        "flex h-8 w-8 items-center justify-center rounded-lg border transition-colors",
                        active
                          ? "border-primary/40 bg-primary/12 text-primary"
                          : "border-white/[0.06] bg-white/[0.025] text-muted-foreground hover:text-foreground",
                      )}
                    >
                      <Icon className="h-4 w-4" strokeWidth={1.8} />
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-4 rounded-xl border border-white/[0.055] bg-white/[0.02] p-4">
              <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground/80">
                {t("eyeCare.config")}
              </div>
              <BrightnessSlider
                value={config.brightness}
                onChange={(brightness) => patch({ brightness })}
              />
              <TemperatureSlider
                value={config.colorTemperature}
                onChange={(colorTemperature) => patch({ colorTemperature })}
                compact
              />
              <GammaSlider
                value={config.gamma}
                onChange={(gamma) => patch({ gamma })}
              />
              <RGBSliders
                red={config.red}
                green={config.green}
                blue={config.blue}
                onChange={(channels) => patch(channels)}
              />
              <SliderRow
                label={t("displays.contrast")}
                value={config.contrast}
                min={0.5}
                max={2}
                step={0.05}
                decimals={2}
                onChange={(contrast) => patch({ contrast })}
                quickValues={[
                  { label: "0.9", value: 0.9 },
                  { label: "1.0", value: 1 },
                  { label: "1.2", value: 1.2 },
                ]}
              />
              <SliderRow
                label={t("displays.saturation")}
                value={config.saturation}
                min={0}
                max={200}
                step={1}
                unit="%"
                onChange={(saturation) => patch({ saturation })}
              />
            </div>
          </div>

          <div className="flex flex-col gap-3">
            <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground/80">
              {t("eyeCare.previewLabel")}
            </div>
            <ColorPreview config={config} className="min-h-[280px] flex-1" />
            <div className="rounded-xl border border-white/[0.055] bg-white/[0.02] px-3 py-2.5 text-[11px] leading-relaxed text-muted-foreground">
              {t("eyeCare.applyToAll")}
            </div>
          </div>
        </div>

        {error ? (
          <div className="rounded-lg border border-red-400/20 bg-red-400/[0.07] px-3 py-2 text-[12px] text-red-300">
            {error}
          </div>
        ) : null}

        <DialogFooter className="border-t border-white/[0.06] pt-3">
          <Button
            variant="ghost"
            onClick={() => onOpenChange(false)}
            disabled={busy}
          >
            {t("common.cancel")}
          </Button>
          <Button onClick={() => void handleSave()} disabled={busy}>
            {busy ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Check className="h-4 w-4" />
            )}
            {t("eyeCare.savePreset")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
