import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ChevronDown,
  ChevronUp,
  Laptop,
  Monitor,
  RotateCcw,
} from "lucide-react";
import type { ColorConfig, DisplayInfo, Preset } from "@/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { BrightnessSlider } from "@/components/controls/BrightnessSlider";
import { TemperatureSlider } from "@/components/controls/TemperatureSlider";
import { RGBSliders } from "@/components/controls/RGBSlider";
import { GammaSlider } from "@/components/controls/GammaSlider";
import { SliderRow } from "@/components/controls/SliderRow";
import { CapabilityBadges } from "./CapabilityBadges";
import { displaySupportsControl } from "@/lib/display";
import { useEffectiveBrightness } from "@/hooks/useEffectiveBrightness";
import { StatusIndicator } from "@/components/common/StatusIndicator";
import { cn } from "@/lib/utils";

interface DisplayCardProps {
  display: DisplayInfo;
  config: ColorConfig;
  active: boolean;
  enabled: boolean;
  applying: boolean;
  onSelect: () => void;
  onChange: (patch: Partial<ColorConfig>) => void;
  onReset: () => void;
  presets?: Preset[];
  onApplyPreset?: (preset: Preset) => void;
}

export function DisplayCard({
  display,
  config,
  active,
  enabled,
  applying,
  onSelect,
  onChange,
  onReset,
  presets = [],
  onApplyPreset,
}: DisplayCardProps) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const Icon = display.displayType === "builtin" ? Laptop : Monitor;
  const controlAvailable = displaySupportsControl(display.capabilities);
  const filterActive = enabled && controlAvailable;
  const effectiveBrightness = useEffectiveBrightness(
    display.id,
    config.brightness,
  );

  const typeLabel =
    display.displayType === "builtin"
      ? t("common.builtin")
      : t("common.external");

  const brightnessDisabled =
    !display.capabilities.hardwareBrightness &&
    !display.capabilities.softwareBrightness;

  return (
    <Card
      className={cn(
        "overflow-hidden transition-all duration-200",
        active ? "border-primary/30 ring-1 ring-primary/10" : "",
      )}
    >
      <div className="p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <span
              className={cn(
                "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl",
                active
                  ? "bg-primary/14 text-primary"
                  : "bg-white/[0.05] text-muted-foreground",
              )}
            >
              <Icon className="h-5 w-5" strokeWidth={1.7} />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="truncate text-[15px] font-semibold text-foreground">
                  {display.name}
                </span>
                {display.isPrimary ? (
                  <Badge variant="default">{t("common.primary")}</Badge>
                ) : null}
                <Badge variant="muted">{typeLabel}</Badge>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px] text-muted-foreground">
                {display.resolution.width > 0 ? (
                  <>
                    <span>
                      {t("displays.resolution")} {display.resolution.width}×
                      {display.resolution.height}
                    </span>
                    <span className="text-muted-foreground/25">·</span>
                  </>
                ) : null}
                <span>{Math.round(display.refreshRate)} Hz</span>
                {display.scaleFactor !== 1 ? (
                  <>
                    <span className="text-muted-foreground/25">·</span>
                    <span>
                      {t("displays.scale")} {display.scaleFactor}×
                    </span>
                  </>
                ) : null}
                <span className="text-muted-foreground/25">·</span>
                <span>{display.model}</span>
              </div>
            </div>
          </div>

          <div className="flex shrink-0 flex-col items-end gap-1">
            <StatusIndicator
              compact
              active={filterActive}
              label={
                filterActive
                  ? t("displays.filterApplied")
                  : t("displays.notApplied")
              }
            />
            <Button
              variant={active ? "soft" : "secondary"}
              onClick={() => {
                if (!active) onSelect();
              }}
              aria-pressed={active}
              className="h-5 rounded-full px-2 text-[10px] font-medium"
            >
              {active ? t("displays.selected") : t("displays.select")}
            </Button>
          </div>
        </div>

        <div className="mt-3 flex items-center justify-between gap-3">
          <CapabilityBadges capabilities={display.capabilities} />
          {applying ? (
            <span className="text-[10.5px] text-muted-foreground">
              {t("common.loading")}
            </span>
          ) : null}
        </div>


        <div className="mt-5 space-y-4">
          <BrightnessSlider
            value={effectiveBrightness}
            onChange={(brightness) => onChange({ brightness })}
            disabled={brightnessDisabled}
          />
          <TemperatureSlider
            value={config.colorTemperature}
            onChange={(colorTemperature) => onChange({ colorTemperature })}
            disabled={!display.capabilities.colorTemperature}
            compact
          />
        </div>

        <div className="mt-4 flex items-center justify-between gap-2 border-t border-white/[0.06] pt-3">
          <button
            type="button"
            onClick={() => setExpanded((value) => !value)}
            className="inline-flex items-center gap-1.5 text-[12px] font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            {expanded ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
            {t("displays.advanced")}
          </button>
          <div className="flex items-center gap-1.5">
            {onApplyPreset && presets.length > 0 && controlAvailable ? (
              <Select
                value=""
                onValueChange={(id) => {
                  const preset = presets.find((item) => item.id === id);
                  if (preset) onApplyPreset(preset);
                }}
              >
                <SelectTrigger className="h-8 w-[116px] rounded-lg text-[11.5px]">
                  <SelectValue placeholder={t("displays.applyPreset")} />
                </SelectTrigger>
                <SelectContent>
                  {presets.map((preset) => (
                    <SelectItem key={preset.id} value={preset.id}>
                      {preset.isSystem
                        ? t(`modes.${preset.id}.name`, {
                            defaultValue: preset.name,
                          })
                        : preset.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : null}
            <Button variant="ghost" size="sm" onClick={onReset}>
              <RotateCcw className="h-3.5 w-3.5" />
              {t("common.reset")}
            </Button>
          </div>
        </div>
      </div>

      {expanded ? (
        <div className="border-t border-white/[0.06] bg-muted/30 p-5">
          <div className="grid gap-5 lg:grid-cols-2">
            <div className="space-y-4">
              <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground/80">
                RGB
              </div>
              <RGBSliders
                red={config.red}
                green={config.green}
                blue={config.blue}
                onChange={(patch) => onChange(patch)}
                disabled={!display.capabilities.rgb}
              />
            </div>
            <div className="space-y-4">
              <GammaSlider
                value={config.gamma}
                onChange={(gamma) => onChange({ gamma })}
                disabled={!display.capabilities.gamma}
              />
              <SliderRow
                label={t("displays.contrast")}
                value={config.contrast}
                min={0.5}
                max={2}
                step={0.05}
                decimals={2}
                onChange={(contrast) => onChange({ contrast })}
                disabled={!display.capabilities.contrast}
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
                onChange={(saturation) => onChange({ saturation })}
                disabled={!display.capabilities.saturation}
                hint={t("capabilities.saturationApproxHint")}
              />
            </div>
          </div>
        </div>
      ) : null}
    </Card>
  );
}
