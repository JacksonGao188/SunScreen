import { useTranslation } from "react-i18next";
import type { Preset } from "@/types";
import { getPresetIcon } from "@/components/common/PresetIcon";
import { cn } from "@/lib/utils";

interface ModeSelectorProps {
  presets: Preset[];
  activePresetId: string | null;
  onSelect: (preset: Preset) => void;
  className?: string;
}

export function ModeSelector({
  presets,
  activePresetId,
  onSelect,
  className,
}: ModeSelectorProps) {
  const { t } = useTranslation();
  return (
    <div
      className={cn(
        "grid grid-cols-2 gap-2 sm:grid-cols-4",
        className,
      )}
    >
      {presets.map((preset) => {
        const Icon = getPresetIcon(preset.icon);
        const active = preset.id === activePresetId;
        const name = preset.isSystem
          ? t(`modes.${preset.id}.name`, { defaultValue: preset.name })
          : preset.name;
        return (
          <button
            key={preset.id}
            type="button"
            onClick={() => onSelect(preset)}
            className={cn(
              "group flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-all duration-200",
              active
                ? "border-primary/35 bg-primary/10 text-foreground shadow-glow"
                : "border-white/[0.06] bg-white/[0.02] text-foreground/85 hover:border-white/[0.12] hover:bg-white/[0.05]",
            )}
          >
            <span
              className={cn(
                "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors",
                active
                  ? "bg-primary/18 text-primary"
                  : "bg-white/[0.05] text-muted-foreground group-hover:text-foreground",
              )}
            >
              <Icon className="h-4 w-4" strokeWidth={1.8} />
            </span>
            <span className="line-clamp-2 min-w-0 flex-1 text-[12.5px] font-medium leading-tight">
              {name}
            </span>
          </button>
        );
      })}
    </div>
  );
}
