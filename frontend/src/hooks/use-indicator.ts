import { useLayoutEffect, useRef, useState, type RefObject } from "react";

export interface Box { left: number; top: number; width: number; height: number }

/**
 * Position of the active child inside its container, from offsetLeft/offsetTop.
 *
 * Replaces framer-motion `layoutId` for sliding indicators (puck, underline, hover pill).
 * layoutId measures in viewport coordinates, so any page shift (a progress panel appearing,
 * scroll, a sticky sidebar) made the indicator fly in from its old screen position.
 * Offsets are relative to the container, so only a real change of selection moves it.
 * `ready` is false for the first measurement so the indicator appears in place, not animated.
 */
export function useIndicator(container: RefObject<HTMLElement | null>, selector: string | null) {
  const [box, setBox] = useState<Box | null>(null);
  const measured = useRef(false);

  useLayoutEffect(() => {
    const root = container.current;
    if (!root || !selector) { setBox(null); return; }
    const measure = () => {
      const el = root.querySelector<HTMLElement>(selector);
      if (!el) { setBox(null); return; }
      const next = { left: el.offsetLeft, top: el.offsetTop, width: el.offsetWidth, height: el.offsetHeight };
      setBox((p) => (p && p.left === next.left && p.top === next.top && p.width === next.width && p.height === next.height ? p : next));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(root);
    root.querySelectorAll<HTMLElement>(":scope > *").forEach((c) => ro.observe(c));
    return () => ro.disconnect();
  }, [container, selector]);

  const ready = measured.current;
  if (box) measured.current = true;
  return { box, ready };
}
