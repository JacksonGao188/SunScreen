import { useTranslation } from "react-i18next";
import { Thermometer } from "lucide-react";
import {
  MAX_COLOR_TEMPERATURE,
  MIN_COLOR_TEMPERATURE,
  TEMPERATURE_PRESETS,
} from "@/types";
import { SliderRow } from "./SliderRow";

interface TemperatureSliderProps {
  value: number;
  onChange: (kelvin: number) => void;
  disabled?: boolean;
  hint?: string;
  compact?: boolean;
}

export function TemperatureSlider({
  value,
  onChange,
  disabled,
  hint,
  compact = false,
}: TemperatureSliderProps) {
  const { t } = useTranslation();
  const presets = compact ? TEMPERATURE_PRESETS.slice(1, 6) : TEMPERATURE_PRESETS;
  return (
    <SliderRow
      label={t("dashboard.temperature")}
      icon={Thermometer}
      value={value}
      min={MIN_COLOR_TEMPERATURE}
      max={MAX_COLOR_TEMPERATURE}
      step={50}
      unit="K"
      onChange={(next) => onChange(Math.round(next / 50) * 50)}
      disabled={disabled}
      hint={hint}
      trackStyle={{
        background:
          "linear-gradient(90deg, #f0a24b 0%, #f7d8b5 22%, #fff8ec 42%, #f4f7ff 58%, #d9e7ff 78%, #a9c7ff 100%)",
      }}
      trackClassName="h-2"
      rangeClassName="bg-transparent"
      thumbClassName="border-white bg-white shadow-[0_0_0_4px_rgba(255,255,255,0.16)]"
      quickValues={presets.map((preset) => ({
        label: t(`temperaturePresets.${preset.key}`),
        value: preset.kelvin,
      }))}
    />
  );
}
