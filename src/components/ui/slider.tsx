import * as React from "react";
import * as SliderPrimitive from "@radix-ui/react-slider";
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";
import { isRtlLanguage, type Language } from "@/types";

interface SliderProps
  extends React.ComponentPropsWithoutRef<typeof SliderPrimitive.Root> {
  trackClassName?: string;
  rangeClassName?: string;
  thumbClassName?: string;
  showThumbGlow?: boolean;
  trackStyle?: React.CSSProperties;
}

const Slider = React.forwardRef<
  React.ElementRef<typeof SliderPrimitive.Root>,
  SliderProps
>(
  (
    {
      className,
      trackClassName,
      rangeClassName,
      thumbClassName,
      showThumbGlow = true,
      trackStyle,
      ...props
    },
    ref,
  ) => {
    const { i18n } = useTranslation();
    const direction = isRtlLanguage(i18n.language as Language) ? "rtl" : "ltr";
    return (
    <SliderPrimitive.Root
      dir={direction}
      ref={ref}
      className={cn(
        "relative flex w-full touch-none select-none items-center py-2",
        className,
      )}
      {...props}
    >
      <SliderPrimitive.Track
        style={trackStyle}
        className={cn(
          "relative h-1.5 w-full grow overflow-hidden rounded-full bg-white/[0.08]",
          trackClassName,
        )}
      >
        <SliderPrimitive.Range
          className={cn("absolute h-full rounded-full bg-primary", rangeClassName)}
        />
      </SliderPrimitive.Track>
      <SliderPrimitive.Thumb
        className={cn(
          "block h-4 w-4 rounded-full border border-white/50 bg-white shadow transition-transform duration-150 hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50",
          showThumbGlow && "slider-thumb-glow",
          thumbClassName,
        )}
      />
    </SliderPrimitive.Root>
    );
  },
);
Slider.displayName = SliderPrimitive.Root.displayName;

export { Slider };
