import { Slider } from "radix-ui";

interface OpacitySliderProps {
  /** Accessible name, e.g. "Opacity of Muscular system". */
  label: string;
  /** 0–1. */
  value: number;
  onChange: (value: number) => void;
  /** Shows the percentage next to the track (tabular numbers, §3.4). */
  showValue?: boolean;
  testId?: string;
}

/** Opacity 0–100 % in steps of 5 (FR-SYS-04/05). Arrow keys move 5 %, Page keys 20 %. */
export function OpacitySlider({
  label,
  value,
  onChange,
  showValue = true,
  testId,
}: OpacitySliderProps) {
  const percent = Math.round(value * 100);
  return (
    <div className="flex items-center gap-2" data-testid={testId}>
      <Slider.Root
        className="relative flex h-4 flex-1 touch-none items-center select-none"
        value={[percent]}
        min={0}
        max={100}
        step={5}
        onValueChange={([v]) => onChange((v ?? 0) / 100)}
      >
        <Slider.Track className="relative h-1 flex-1 overflow-hidden rounded-pill bg-white/10">
          <Slider.Range className="absolute h-full bg-accent/70" />
        </Slider.Track>
        <Slider.Thumb
          aria-label={label}
          className="block size-3 rounded-full bg-fg shadow-floating transition-transform duration-100 outline-none hover:scale-110 focus-visible:ring-2 focus-visible:ring-accent"
        />
      </Slider.Root>
      {showValue && (
        <span aria-hidden="true" className="w-9 text-right text-[11px] text-fg-subtle tabular-nums">
          {percent}%
        </span>
      )}
    </div>
  );
}
