import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

interface SettingItemProps {
  icon?: LucideIcon;
  title: string;
  description?: string;
  control?: ReactNode;
  className?: string;
  iconTone?: "primary" | "muted";
}

export function SettingItem({
  icon: Icon,
  title,
  description,
  control,
  className,
  iconTone = "primary",
}: SettingItemProps) {
  return (
    <div
      className={cn(
        "flex items-center justify-between gap-4 py-4 first:pt-0 last:pb-0",
        className,
      )}
    >
      <div
        className={cn(
          "flex min-w-0 gap-3",
          description ? "items-start" : "items-center",
        )}
      >
        {Icon ? (
          <span
            className={cn(
              "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg",
              description && "mt-0.5",
              iconTone === "primary"
                ? "bg-primary/10 text-primary"
                : "bg-white/[0.05] text-muted-foreground",
            )}
          >
            <Icon className="h-4 w-4" />
          </span>
        ) : null}
        <div className="min-w-0">
          <div className="text-[14px] font-medium text-foreground">{title}</div>
          {description ? (
            <p className="mt-0.5 text-[12.5px] leading-relaxed text-muted-foreground">
              {description}
            </p>
          ) : null}
        </div>
      </div>
      {control ? <div className="shrink-0">{control}</div> : null}
    </div>
  );
}
