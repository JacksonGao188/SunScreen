import { useTranslation } from "react-i18next";
import { Cpu, Layers, MonitorSmartphone, Sparkles } from "lucide-react";
import type { DisplayCapabilities } from "@/types";
import { Badge } from "@/components/ui/badge";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

interface CapabilityBadgesProps {
  capabilities: DisplayCapabilities;
  className?: string;
  showAll?: boolean;
}

export function CapabilityBadges({
  capabilities,
  className,
  showAll = false,
}: CapabilityBadgesProps) {
  const { t } = useTranslation();
  const items = [];

  if (capabilities.hardwareBrightness) {
    items.push(
      <Tooltip key="hw">
        <TooltipTrigger asChild>
          <Badge variant="success" className={className}>
            <Cpu className="h-3 w-3" />
            {t("capabilities.hardwareBrightness")}
          </Badge>
        </TooltipTrigger>
        <TooltipContent>{t("capabilities.hardwareBrightnessHint")}</TooltipContent>
      </Tooltip>,
    );
  } else if (capabilities.softwareBrightness) {
    items.push(
      <Tooltip key="sw">
        <TooltipTrigger asChild>
          <Badge variant="secondary" className={className}>
            <Sparkles className="h-3 w-3" />
            {t("capabilities.softwareBrightness")}
          </Badge>
        </TooltipTrigger>
        <TooltipContent>{t("capabilities.softwareBrightnessHint")}</TooltipContent>
      </Tooltip>,
    );
  }

  if (capabilities.softwareOnly) {
    items.push(
      <Tooltip key="filter">
        <TooltipTrigger asChild>
          <Badge variant="outline" className={className}>
            {t("capabilities.softwareFilter")}
          </Badge>
        </TooltipTrigger>
        <TooltipContent>{t("capabilities.softwareFilterHint")}</TooltipContent>
      </Tooltip>,
    );
  }

  if (!capabilities.systemWide) {
    items.push(
      <Tooltip key="app">
        <TooltipTrigger asChild>
          <Badge variant="warning" className={className}>
            {t("capabilities.appOnly")}
          </Badge>
        </TooltipTrigger>
        <TooltipContent>{t("capabilities.appOnlyHint")}</TooltipContent>
      </Tooltip>,
    );
  }

  if (showAll && capabilities.multiDisplay) {
    items.push(
      <Badge key="multi" variant="muted" className={className}>
        <Layers className="h-3 w-3" />
        {t("capabilities.multiDisplay")}
      </Badge>,
    );
  }

  if (showAll && capabilities.backgroundRun) {
    items.push(
      <Badge key="bg" variant="muted" className={className}>
        <MonitorSmartphone className="h-3 w-3" />
        {t("capabilities.backgroundRun")}
      </Badge>,
    );
  }

  return <div className="flex flex-wrap items-center gap-1.5">{items}</div>;
}
