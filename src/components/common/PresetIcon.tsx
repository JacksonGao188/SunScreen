import {
  BedDouble,
  BookOpen,
  Camera,
  Clapperboard,
  Code2,
  Coffee,
  Feather,
  Gamepad2,
  Glasses,
  Heart,
  Lamp,
  Leaf,
  Moon,
  Monitor,
  Music,
  Palette,
  Sparkles,
  Sun,
  Sunset,
  Type,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

const ICONS: Record<string, LucideIcon> = {
  sun: Sun,
  sunset: Sunset,
  moon: Moon,
  "book-open": BookOpen,
  code: Code2,
  palette: Palette,
  clapperboard: Clapperboard,
  bed: BedDouble,
  sparkles: Sparkles,
  heart: Heart,
  coffee: Coffee,
  monitor: Monitor,
  feather: Feather,
  leaf: Leaf,
  lamp: Lamp,
  glasses: Glasses,
  type: Type,
  gamepad: Gamepad2,
  music: Music,
  camera: Camera,
};

export const PRESET_ICON_OPTIONS = [
  "sun",
  "sunset",
  "moon",
  "book-open",
  "code",
  "palette",
  "bed",
  "sparkles",
  "heart",
  "coffee",
  "feather",
  "leaf",
  "lamp",
  "glasses",
  "gamepad",
  "music",
] as const;

export function getPresetIcon(name: string): LucideIcon {
  return ICONS[name] ?? Sparkles;
}

interface PresetIconProps {
  name: string;
  className?: string;
  iconClassName?: string;
}

export function PresetIcon({
  name,
  className,
  iconClassName,
}: PresetIconProps) {
  const Icon = getPresetIcon(name);
  return (
    <span
      className={cn(
        "flex h-10 w-10 items-center justify-center rounded-xl bg-primary/12 text-primary",
        className,
      )}
    >
      <Icon className={cn("h-5 w-5", iconClassName)} strokeWidth={1.8} />
    </span>
  );
}
