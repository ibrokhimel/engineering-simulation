import { useCallback, useRef, useState, type RefObject } from "react";

/**
 * Value/ARIA half of the inline slider. Written for this project: the 21st.dev
 * component imports this module but does not ship it.
 */
export interface SliderOptions {
  /** Controlled value. Omit to let the slider own its state (use defaultValue). */
  value?: number;
  defaultValue?: number;
  min?: number;
  max?: number;
  step?: number;
  disabled?: boolean;
  /** Fires on every committed change (drag frames, release, keyboard). */
  onValueChange?: (value: number) => void;
  "aria-label"?: string;
  formatValueText?: (value: number) => string;
  id?: string;
}

const decimals = (step: number) =>
  step.toFixed(10).replace(/0+$/, "").split(".")[1]?.length ?? 0;

/** Clamp to [min, max], round to the step grid measured from min, strip float noise. */
export function snapSliderValue(value: number, min: number, max: number, step: number) {
  const clamped = Math.min(max, Math.max(min, value));
  if (!(step > 0)) return clamped;
  const snapped = min + Math.round((clamped - min) / step) * step;
  return Number(Math.min(max, Math.max(min, snapped)).toFixed(decimals(step)));
}

export function useSlider(options: SliderOptions) {
  const min = options.min ?? 0;
  const max = Math.max(min, options.max ?? 100);
  const step = options.step && options.step > 0 ? options.step : 1;
  const controlled = options.value !== undefined;
  const [inner, setInner] = useState(() =>
    snapSliderValue(options.defaultValue ?? min, min, max, step),
  );
  const raw = controlled ? (options.value as number) : inner;
  const current = Math.min(max, Math.max(min, raw));
  const currentRef = useRef(current);
  currentRef.current = current;
  const onChange = useRef(options.onValueChange);
  onChange.current = options.onValueChange;

  const commit = useCallback(
    (value: number) => {
      const next = snapSliderValue(value, min, max, step);
      if (!controlled) setInner(next);
      if (next !== currentRef.current) {
        currentRef.current = next;
        onChange.current?.(next);
      }
    },
    [controlled, min, max, step],
  );

  const ref = useRef<HTMLDivElement>(null) as RefObject<HTMLDivElement>;
  const format = options.formatValueText ?? String;

  return {
    current,
    min,
    max,
    commit,
    trackProps: { ref, "data-disabled": options.disabled ? "" : undefined },
    sliderProps: {
      id: options.id,
      role: "slider" as const,
      tabIndex: options.disabled ? -1 : 0,
      disabled: options.disabled,
      "aria-label": options["aria-label"],
      "aria-valuemin": min,
      "aria-valuemax": max,
      "aria-valuenow": current,
      "aria-valuetext": format(current),
      "aria-disabled": options.disabled || undefined,
    },
  };
}
