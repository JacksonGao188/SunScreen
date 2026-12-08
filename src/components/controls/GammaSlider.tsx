import { useTranslation } from "react-i18next";
import { Gauge } from "lucide-react";
import { SliderRow } from "./SliderRow";

interface GammaSliderProps {
  value: number;
  onChange: (value: number) => void;
  disabled?: boolean;
}

export function GammaSlider({ value, onChange, disabled }: GammaSliderProps) {
  const { t } = useTranslation();
  return (
    <SliderRow
      label={t("displays.gamma")}
      icon={Gauge}
      value={value}
      min={0.5}
      max={3}
      step={0.1}
      decimals={1}
      onChange={(next) => onChange(Number(next.toFixed(1)))}
      disabled={disabled}
      quickValues={[
        { label: "1.8", value: 1.8 },
        { label: "2.2", value: 2.2 },
        { label: "2.4", value: 2.4 },
      ]}
    />
  );
}
