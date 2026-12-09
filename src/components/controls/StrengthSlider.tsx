import { useTranslation } from "react-i18next";
import { Slider } from "@/components/ui/slider";
import { cn } from "@/lib/utils";
import { isRtlLanguage, type Language } from "@/types";

interface StrengthSliderProps {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  hint?: string;
  disabled?: boolean;
}

/**
 * Discrete strength slider with magnetic thumb movement and tick marks.
 *
 * Radix snaps to whole steps already; the spring easing on the thumb makes each
 * snap feel like the value is being pulled into place.
 */
export function StrengthSlider({
  label,
  value,
  onChange,
  min = 0,
  max = 10,
  hint,
  disabled,
}: StrengthSliderProps) {
  const { i18n } = useTranslation();
  const rtl = isRtlLanguage(i18n.language as Language);
  const ticks = Array.from({ length: max - min + 1 }, (_, index) => min + index);

  return (
    <div className="w-full">
      <div className="mb-2.5 flex items-center justify-between gap-3">
        <span className="text-[13px] font-medium text-foreground/90">
          {label}
        </span>
        <span className="inline-flex items-baseline gap-1 rounded-full border border-primary/20 bg-primary/[0.08] px-2.5 py-0.5">
          <span className="font-mono text-[13px] font-semibold tabular-nums text-primary">
            {value}
          </span>
          <span className="font-mono text-[10px] tabular-nums text-muted-foreground/70">
            / {max}
          </span>
        </span>
      </div>

      <div className="relative">
        <Slider
          value={[value]}
          min={min}
          max={max}
          step={1}
          disabled={disabled}
          onValueChange={(next) => onChange(next[0])}
          aria-label={label}
          rangeClassName="bg-gradient-to-r from-primary/70 to-primary shadow-[0_0_10px_hsl(var(--primary)/0.35)]"
          thumbClassName="relative z-10 h-[18px] w-[18px] border-0 bg-gradient-to-b from-white to-white/85 shadow-[0_0_0_5px_hsl(var(--primary)/0.10),0_3px_10px_rgba(0,0,0,0.45)] transition-transform duration-200 ease-[cubic-bezier(0.34,1.56,0.64,1)] hover:scale-110 active:scale-125"
        />

        {/* Breakpoints as dots sitting on the rail (Element-style show-stops,
            refined with a glow on the active value). */}
        <div
          dir={rtl ? "rtl" : "ltr"}
          className="pointer-events-none absolute inset-x-0 top-1/2 z-0 flex -translate-y-1/2 items-center justify-between"
          aria-hidden
        >
          {ticks.map((tick) => (
            <span
              key={tick}
              className={cn(
                "h-1 w-1 rounded-full transition-opacity duration-200",
                tick > value ? "bg-foreground/20" : "opacity-0",
              )}
            />
          ))}
        </div>
      </div>

      <div
        dir={rtl ? "rtl" : "ltr"}
        className="mt-1 flex justify-between text-[9.5px] tabular-nums text-muted-foreground/45"
      >
        <span>{min}</span>
        <span>{Math.round((min + max) / 2)}</span>
        <span>{max}</span>
      </div>

      {hint ? (
        <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground/80">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
