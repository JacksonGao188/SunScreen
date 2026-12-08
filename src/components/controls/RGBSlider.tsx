import { useTranslation } from "react-i18next";
import { SliderRow } from "./SliderRow";

interface RGBSlidersProps {
  red: number;
  green: number;
  blue: number;
  onChange: (patch: { red?: number; green?: number; blue?: number }) => void;
  disabled?: boolean;
}

const CHANNELS = [
  {
    key: "red" as const,
    labelKey: "displays.red",
    rangeClassName: "bg-[#ef6a6a]",
    thumbClassName: "border-[#ff9d9d]",
  },
  {
    key: "green" as const,
    labelKey: "displays.green",
    rangeClassName: "bg-[#5fd39a]",
    thumbClassName: "border-[#9aebc2]",
  },
  {
    key: "blue" as const,
    labelKey: "displays.blue",
    rangeClassName: "bg-[#6fa8ff]",
    thumbClassName: "border-[#a9c9ff]",
  },
];

export function RGBSliders({
  red,
  green,
  blue,
  onChange,
  disabled,
}: RGBSlidersProps) {
  const { t } = useTranslation();
  const values = { red, green, blue };
  return (
    <div className="space-y-3.5">
      {CHANNELS.map((channel) => (
        <SliderRow
          key={channel.key}
          label={t(channel.labelKey)}
          icon={() => (
            <span
              className={`h-2 w-2 rounded-full ${
                channel.key === "red"
                  ? "bg-[#ef6a6a]"
                  : channel.key === "green"
                    ? "bg-[#5fd39a]"
                    : "bg-[#6fa8ff]"
              }`}
            />
          )}
          value={values[channel.key]}
          min={0}
          max={100}
          step={1}
          unit="%"
          onChange={(next) => onChange({ [channel.key]: Math.round(next) })}
          disabled={disabled}
          rangeClassName={channel.rangeClassName}
          thumbClassName={channel.thumbClassName}
        />
      ))}
    </div>
  );
}
