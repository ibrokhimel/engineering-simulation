/** Pointer-capture helpers. Capture can throw on detached nodes or synthetic events, so guard both. */
export function capturePointer(el: Element, pointerId: number) {
  try {
    el.setPointerCapture(pointerId);
  } catch {
    /* element gone or pointer already released */
  }
}

export function releasePointer(el: Element, pointerId: number) {
  try {
    if (el.hasPointerCapture(pointerId)) el.releasePointerCapture(pointerId);
  } catch {
    /* already released */
  }
}

/** Removes the grey tap flash on mobile while a drag gesture runs. */
export const TOUCH_GESTURE_CLASS = "[-webkit-tap-highlight-color:transparent]";
