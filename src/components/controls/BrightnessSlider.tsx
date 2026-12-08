import { useTranslation } from "react-i18next";
import { SunMedium } from "lucide-react";
import { SliderRow } from "./SliderRow";

interface BrightnessSliderProps {
  value: number;
  onChange: (value: number) => void;
  disabled?: boolean;
  hint?: string;
}

export function BrightnessSlider({
  value,
  onChange,
  disabled,
  hint,
}: BrightnessSliderProps) {
  const { t } = useTranslation();
  return (
    <SliderRow
      label={t("dashboard.brightness")}
      icon={SunMedium}
      value={value}
      min={0}
      max={100}
      step={1}
      unit="%"
      onChange={(next) => onChange(Math.round(next))}
      disabled={disabled}
      hint={hint}
      quickValues={[
        { label: "25%", value: 25 },
        { label: "50%", value: 50 },
        { label: "75%", value: 75 },
        { label: "100%", value: 100 },
      ]}
    />
  );
}
