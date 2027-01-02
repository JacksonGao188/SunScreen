import {
  useEffect,
  useRef,
  useState,
  type ComponentType,
  type CSSProperties,
  type ReactNode,
} from "react";
import { Slider } from "@/components/ui/slider";
import { cn } from "@/lib/utils";

interface NumberFieldProps {
  value: number;
  min: number;
  max: number;
  step: number;
  decimals: number;
  onChange: (value: number) => void;
  disabled?: boolean;
  ariaLabel: string;
  formatValue?: (value: number) => string;
  parseValue?: (text: string, current: number) => number | null;
}

function NumberField({
  value,
  min,
  max,
  step,
  decimals,
  onChange,
  disabled,
  ariaLabel,
  formatValue,
  parseValue,
}: NumberFieldProps) {
  const format = (input: number) =>
    formatValue
      ? formatValue(input)
      : decimals === 0
        ? String(Math.round(input))
        : input.toFixed(decimals).replace(/\.?0+$/, "");
  const [draft, setDraft] = useState(format(value));
  const [focused, setFocused] = useState(false);
  const cancelRef = useRef(false);

  useEffect(() => {
    if (!focused) setDraft(format(value));
  }, [value, focused]);

  const commit = () => {
    const parsed = parseValue
      ? parseValue(draft, value)
      : Number.parseFloat(draft.replace(",", "."));
    if (parsed != null && Number.isFinite(parsed)) {
      const clamped = Math.min(max, Math.max(min, parsed));
      const rounded = Math.round(clamped / step) * step;
      onChange(Number(rounded.toFixed(decimals)));
      setDraft(format(rounded));
    } else {
      setDraft(format(value));
    }
  };

  return (
    <input
      aria-label={ariaLabel}
      inputMode="decimal"
      value={draft}
      disabled={disabled}
      onFocus={() => setFocused(true)}
      onBlur={() => {
        setFocused(false);
        commit();
      }}
      onChange={(event) => setDraft(event.target.value)}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          (event.target as HTMLInputElement).blur();
        }
        if (event.key === "Escape") {
          cancelRef.current = true;
          (event.target as HTMLInputElement).blur();
        }
      }}
      className="h-8 w-[64px] rounded-lg border border-transparent bg-white/[0.055] px-1.5 text-center font-mono text-[13px] tabular-nums text-foreground outline-none transition-colors focus:border-primary/40 focus:bg-background/60 disabled:opacity-50"
    />
  );
}

export interface SliderRowProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
  icon?: ComponentType<{ className?: string }>;
  decimals?: number;
  unit?: ReactNode;
  /** Custom text for the numeric field (defaults to the raw slider value). */
  formatValue?: (value: number) => string;
  /** Converts text typed into the numeric field back to a slider value. */
  parseValue?: (text: string, current: number) => number | null;
  quickValues?: { label: string; value: number }[];
  badge?: ReactNode;
  disabled?: boolean;
  hint?: string;
  trackStyle?: CSSProperties;
  trackClassName?: string;
  rangeClassName?: string;
  thumbClassName?: string;
  className?: string;
  right?: ReactNode;
}

export function SliderRow({
  label,
  value,
  min,
  max,
  step,
  onChange,
  icon: Icon,
  decimals = 0,
  unit,
  formatValue,
  parseValue,
  quickValues,
  badge,
  disabled,
  hint,
  trackStyle,
  trackClassName,
  rangeClassName,
  thumbClassName,
  className,
  right,
}: SliderRowProps) {
  return (
    <div className={cn("w-full", className)}>
      <div className="mb-1 flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          {Icon ? <Icon className="h-3.5 w-3.5 text-muted-foreground" /> : null}
          <span className="truncate text-[13px] font-medium text-foreground/90">
            {label}
          </span>
          {badge}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {right}
          <NumberField
            value={value}
            min={min}
            max={max}
            step={step}
            decimals={decimals}
            onChange={onChange}
            disabled={disabled}
            ariaLabel={label}
            formatValue={formatValue}
            parseValue={parseValue}
          />
          {unit ? (
            <span className="shrink-0 whitespace-nowrap text-[11px] text-muted-foreground">{unit}</span>
          ) : null}
        </div>
      </div>

      <Slider
        value={[value]}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        onValueChange={(next) => onChange(next[0])}
        trackStyle={trackStyle}
        trackClassName={trackClassName}
        rangeClassName={rangeClassName}
        thumbClassName={thumbClassName}
        aria-label={label}
      />

      {quickValues && quickValues.length > 0 ? (
        <div className="mt-0.5 flex flex-wrap items-center gap-1">
          {quickValues.map((item) => {
            const active = Math.abs(item.value - value) < step / 2;
            return (
              <button
                key={`${item.label}-${item.value}`}
                type="button"
                disabled={disabled}
                onClick={() => onChange(item.value)}
                className={cn(
                  "rounded-md px-1.5 py-0.5 text-[10.5px] font-medium transition-colors disabled:opacity-40",
                  active
                    ? "bg-primary/15 text-primary"
                    : "text-muted-foreground/80 hover:bg-white/[0.05] hover:text-foreground",
                )}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      ) : hint ? (
        <p className="mt-1 text-[11px] text-muted-foreground/80">{hint}</p>
      ) : null}
    </div>
  );
}
