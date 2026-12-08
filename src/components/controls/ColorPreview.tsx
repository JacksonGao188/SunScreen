import { useTranslation } from "react-i18next";
import { Eye } from "lucide-react";
import type { ColorConfig } from "@/types";
import { previewFilter, previewTint, temperatureColor } from "@/services/colorService";
import { cn } from "@/lib/utils";

interface ColorPreviewProps {
  config: ColorConfig;
  className?: string;
  label?: string;
  compact?: boolean;
}

export function ColorPreview({
  config,
  className,
  label,
  compact = false,
}: ColorPreviewProps) {
  const { t } = useTranslation();
  const tint = previewTint(config);
  const filter = previewFilter(config);
  const showBadge = label !== "";

  return (
    <div
      className={cn(
        "relative isolate overflow-hidden rounded-2xl border border-white/[0.07] bg-[#121722] shadow-card",
        className,
      )}
    >
      <div
        className="relative h-full w-full"
        style={{ filter }}
      >
        {/* Stylized landscape */}
        <div className="absolute inset-0 bg-[linear-gradient(160deg,#1c2a3d_0%,#413b45_42%,#8a5f45_74%,#d99a63_100%)]" />
        <div
          className="absolute left-[18%] top-[22%] h-20 w-20 rounded-full blur-[1px]"
          style={{
            backgroundColor: temperatureColor(config.colorTemperature),
            boxShadow: `0 0 70px 24px ${temperatureColor(config.colorTemperature)}55`,
          }}
        />
        <div className="absolute inset-x-0 bottom-0 h-[52%] bg-[linear-gradient(180deg,transparent_0%,rgba(15,23,35,0.25)_38%,#0e1622_100%)]" />
        <div className="absolute inset-x-0 bottom-0 h-[42%]">
          <div className="absolute -left-[8%] bottom-0 h-full w-[62%] rounded-t-[100%] bg-[#17222f]" />
          <div className="absolute -right-[6%] bottom-0 h-[86%] w-[58%] rounded-t-[100%] bg-[#1d2b3a]" />
          <div className="absolute bottom-0 left-[34%] h-[58%] w-[40%] rounded-t-[100%] bg-[#233243]" />
        </div>

        {/* Sample UI */}
        <div
          className={cn(
            "relative z-10 flex h-full flex-col justify-between",
            compact ? "p-3.5" : "p-5",
          )}
        >
          <div className="flex items-center gap-2">
            <span className="h-1.5 w-1.5 rounded-full bg-white/60" />
            <span className="h-1.5 w-1.5 rounded-full bg-white/35" />
            <span className="h-1.5 w-1.5 rounded-full bg-white/20" />
          </div>

          <div className={cn(compact ? "mt-auto" : "mt-auto")}>
            <div
              className={cn(
                "rounded-xl border border-white/15 bg-black/25 backdrop-blur-md",
                compact ? "p-3" : "p-4",
              )}
            >
              <div className="flex items-end justify-between gap-3">
                <div>
                  <div className="font-semibold tracking-tight text-white/95">
                    <span className={compact ? "text-xl" : "text-2xl"}>Aa</span>
                    <span className="ml-2 text-white/60" style={{ fontSize: compact ? 11 : 13 }}>
                      晴幕 SunScreen
                    </span>
                  </div>
                  <div className="mt-1.5 space-y-1">
                    <div className="h-1 w-24 rounded-full bg-white/25" />
                    <div className="h-1 w-16 rounded-full bg-white/15" />
                  </div>
                </div>
                <div className="flex gap-1.5">
                  {["#f4a65d", "#f7d8b5", "#8fb7e8", "#d8e5d2"].map((color) => (
                    <span
                      key={color}
                      className="h-4 w-4 rounded-md ring-1 ring-white/20"
                      style={{ backgroundColor: color }}
                    />
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Tint overlay: multiply reproduces the white-point shift */}
        <div
          className="pointer-events-none absolute inset-0 z-20 mix-blend-multiply"
          style={{ backgroundColor: tint }}
          aria-hidden
        />
      </div>

      {showBadge ? (
        <div className="pointer-events-none absolute left-3 top-3 z-30 inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-black/35 px-2.5 py-1 text-[10.5px] font-medium text-white/80 backdrop-blur-md">
          <Eye className="h-3 w-3" />
          {label || t("dashboard.colorPreview")}
        </div>
      ) : null}
    </div>
  );
}
