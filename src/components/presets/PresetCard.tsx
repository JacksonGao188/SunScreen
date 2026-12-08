import { useTranslation } from "react-i18next";
import {
  Check,
  Copy,
  Pencil,
  Play,
  Trash2,
} from "lucide-react";
import type { Preset } from "@/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PresetIcon } from "@/components/common/PresetIcon";
import { formatKelvin, formatPercent } from "@/lib/utils";
import { cn } from "@/lib/utils";

interface PresetCardProps {
  preset: Preset;
  active: boolean;
  onApply: (preset: Preset) => void;
  onEdit?: (preset: Preset) => void;
  onDuplicate: (preset: Preset) => void;
  onDelete?: (preset: Preset) => void;
}

export function PresetCard({
  preset,
  active,
  onApply,
  onEdit,
  onDuplicate,
  onDelete,
}: PresetCardProps) {
  const { t } = useTranslation();
  const name = preset.isSystem
    ? t(`modes.${preset.id}.name`, { defaultValue: preset.name })
    : preset.name;
  const description = preset.isSystem
    ? t(`modes.${preset.id}.description`, { defaultValue: preset.description })
    : preset.description;

  return (
    <Card
      className={cn(
        "group relative flex flex-col overflow-hidden p-4 transition-all duration-200",
        active
          ? "border-primary/35 bg-primary/[0.055] shadow-glow"
          : "hover:border-white/[0.11] hover:bg-card",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-3">
          <PresetIcon name={preset.icon} />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-[14px] font-semibold text-foreground">
                {name}
              </span>
              <Badge
                variant={preset.isSystem ? "secondary" : "default"}
                className="shrink-0"
              >
                {preset.isSystem ? t("eyeCare.systemBadge") : t("eyeCare.customBadge")}
              </Badge>
            </div>
            <p className="mt-0.5 line-clamp-2 text-[11.5px] leading-relaxed text-muted-foreground">
              {description || " "}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
          {!preset.isSystem && onEdit ? (
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t("eyeCare.editPreset")}
              onClick={() => onEdit(preset)}
            >
              <Pencil className="h-3.5 w-3.5" />
            </Button>
          ) : null}
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={t("eyeCare.duplicatePreset")}
            onClick={() => onDuplicate(preset)}
          >
            <Copy className="h-3.5 w-3.5" />
          </Button>
          {!preset.isSystem && onDelete ? (
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t("eyeCare.deletePreset")}
              className="hover:text-red-300"
              onClick={() => onDelete(preset)}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          ) : null}
        </div>
      </div>

      <div className="mt-auto space-y-2 pt-3">
        <div className="flex h-5 items-center gap-1.5 overflow-hidden whitespace-nowrap text-[10.5px] text-muted-foreground">
          <span className="shrink-0 rounded-md bg-white/[0.045] px-1.5 py-0.5 tabular-nums">
            {formatKelvin(preset.config.colorTemperature)}
          </span>
          <span className="shrink-0 rounded-md bg-white/[0.045] px-1.5 py-0.5 tabular-nums">
            {formatPercent(preset.config.brightness)}
          </span>
          {preset.config.saturation !== 100 ? (
            <span className="shrink-0 rounded-md bg-white/[0.045] px-1.5 py-0.5 tabular-nums">
              SAT {formatPercent(preset.config.saturation)}
            </span>
          ) : null}
        </div>

        <Button
          variant={active ? "soft" : "secondary"}
          size="sm"
          onClick={() => onApply(preset)}
          className="w-full justify-center"
        >
          {active ? (
            <Check className="h-3.5 w-3.5" />
          ) : (
            <Play className="h-3 w-3" />
          )}
          {active ? t("displays.selected") : t("common.apply")}
        </Button>
      </div>
    </Card>
  );
}
