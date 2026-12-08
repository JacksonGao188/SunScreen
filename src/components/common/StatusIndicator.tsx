import { cn } from "@/lib/utils";

interface StatusIndicatorProps {
  active: boolean;
  label: string;
  className?: string;
  tone?: "primary" | "muted" | "danger";
  compact?: boolean;
}

export function StatusIndicator({
  active,
  label,
  className,
  tone = "primary",
  compact = false,
}: StatusIndicatorProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border font-medium",
        compact
          ? "gap-1 px-2 py-0.5 text-[10px]"
          : "gap-2 px-2.5 py-1 text-[11.5px]",
        active
          ? tone === "primary"
            ? "border-primary/25 bg-primary/10 text-primary"
            : tone === "danger"
              ? "border-red-400/25 bg-red-400/10 text-red-300"
              : "border-white/[0.08] bg-white/[0.04] text-foreground/80"
          : "border-white/[0.06] bg-white/[0.03] text-muted-foreground",
        className,
      )}
    >
      <span className="relative flex h-1.5 w-1.5">
        {active ? (
          <span
            className={cn(
              "absolute inline-flex h-full w-full animate-ping rounded-full opacity-60",
              tone === "danger" ? "bg-red-400" : "bg-primary",
            )}
          />
        ) : null}
        <span
          className={cn(
            "relative inline-flex h-1.5 w-1.5 rounded-full",
            active
              ? tone === "danger"
                ? "bg-red-400"
                : "bg-primary"
              : "bg-muted-foreground/50",
          )}
        />
      </span>
      {label}
    </span>
  );
}
