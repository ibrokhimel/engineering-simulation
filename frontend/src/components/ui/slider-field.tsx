import { AnimatePresence, motion, useAnimationControls } from "framer-motion";
import { Pencil } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { InlineSlider } from "@/components/ui/range-slider-inline";
import { fmt } from "@/lib/format";
import { cn } from "@/lib/utils";

/**
 * Numeric input as an InlineSlider (drag, click a dot, or arrow keys) with a pencil that
 * flips it into a text box for exact values. Typed values outside the slider range widen
 * the range, so the thumb never lies about the value. Errors shake the field and slide in below.
 */
interface Props {
  label: string;
  unit: string;
  value: number | null;
  onChange: (v: number | null) => void;
  min: number;
  max: number;
  step: number;
  error?: string;
  id: string;
}

function niceRange(value: number | null, min: number, max: number, step: number) {
  if (value === null || !Number.isFinite(value) || value <= 0 || (value >= min && value <= max)) return { min, max, step };
  if (value < min) return { min: value, max, step };
  // Above the range: switch to the smallest "s, 2s ... 10s" grid (s = 1/2/2.5/5 x 10^k) that contains it.
  const mag = 10 ** Math.floor(Math.log10(value / 10));
  const s = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((c) => c * 10 >= value) ?? value / 10;
  return { min: s, max: s * 10, step: s };
}

export function SliderField({ label, unit, value, onChange, min, max, step, error, id }: Props) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(value === null ? "" : String(value));
  const input = useRef<HTMLInputElement>(null);
  const shake = useAnimationControls();
  const range = niceRange(value, min, max, step);
  // A value the slider cannot show (empty, zero, negative) stays in the text box so the user sees what is wrong.
  const unshowable = value === null || !Number.isFinite(value) || value <= 0;
  const showEdit = editing || unshowable;

  useEffect(() => { if (!editing) setText(value === null ? "" : String(value)); }, [value, editing]);
  useEffect(() => { if (editing) input.current?.select(); }, [editing]);
  useEffect(() => { if (unshowable) setText(value === null ? "" : String(value)); }, [unshowable, value]);
  useEffect(() => { if (error) shake.start({ x: [0, -6, 6, -4, 4, 0], transition: { duration: 0.35 } }); }, [error, shake]);

  const finish = () => {
    setEditing(false);
    const t = (input.current?.value ?? text).trim(); // read the DOM: blur can fire before state updates
    onChange(t === "" ? null : Number(t));
  };

  return (
    <div>
      <motion.div animate={shake} className="flex items-center gap-1.5">
        <div className={cn("relative min-w-0 flex-1 rounded-lg", error && "ring-2 ring-critical/60")}>
          <AnimatePresence mode="popLayout" initial={false}>
            {showEdit ? (
              <motion.label key="edit" initial={{ opacity: 0, rotateX: -60 }} animate={{ opacity: 1, rotateX: 0 }} exit={{ opacity: 0, rotateX: 60 }}
                transition={{ duration: 0.18 }} className="flex h-10 items-center gap-2 rounded-lg border border-ring bg-card px-3 ring-3 ring-ring/15">
                <span className="text-sm font-medium">{label}</span>
                <input ref={input} id={id} inputMode="decimal" value={text} onChange={(e) => setText(e.target.value)}
                  onBlur={finish} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); finish(); } if (e.key === "Escape") setEditing(false); }}
                  aria-invalid={!!error} aria-describedby={error ? `${id}-err` : undefined}
                  className="min-w-0 flex-1 bg-transparent text-right font-mono text-[13px] font-semibold tabular-nums outline-none" />
                <span className="text-xs text-muted-foreground">{unit}</span>
              </motion.label>
            ) : (
              <motion.div key="slide" initial={{ opacity: 0, rotateX: 60 }} animate={{ opacity: 1, rotateX: 0 }} exit={{ opacity: 0, rotateX: -60 }} transition={{ duration: 0.18 }}>
                <InlineSlider
                  id={id}
                  label={label}
                  value={value !== null && Number.isFinite(value) ? value : range.min}
                  min={range.min}
                  max={range.max}
                  step={range.step}
                  onValueChange={(v) => onChange(v)}
                  format={(v) => `${fmt(v)} ${unit}`}
                  className="has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring"
                />
              </motion.div>
            )}
          </AnimatePresence>
        </div>
        <button type="button" onClick={() => setEditing(true)} aria-label={`Type an exact ${label.toLowerCase()}`} title="Type an exact value"
          className="grid size-8 shrink-0 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground">
          <Pencil className="size-3.5" />
        </button>
      </motion.div>
      <AnimatePresence>
        {error && (
          <motion.p id={`${id}-err`} role="alert" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden pt-1 text-xs text-critical">{error}</motion.p>
        )}
      </AnimatePresence>
    </div>
  );
}
