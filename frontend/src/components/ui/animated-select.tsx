import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { useIndicator } from "@/hooks/use-indicator";
import { cn } from "@/lib/utils";

/**
 * Controlled single-select built on the AnimatedDropdown motion language
 * (rotating chevron, staggered slide-in rows), adapted for form values:
 * a hover pill that glides between rows (measured offsets), a check that draws in,
 * and full listbox keyboard support (arrows, Home/End, Enter, Escape, type-ahead).
 */
export interface SelectOption<T extends string> {
  value: T;
  label: string;
  hint?: string;
  icon?: ReactNode;
}

interface Props<T extends string> {
  value: T;
  options: SelectOption<T>[];
  onChange: (v: T) => void;
  label?: string;
  id?: string;
  className?: string;
  size?: "sm" | "md";
}

export function AnimatedSelect<T extends string>({ value, options, onChange, label, id, className, size = "md" }: Props<T>) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const wrap = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const listId = useId();
  const list = useRef<HTMLUListElement>(null);
  const [place, setPlace] = useState<{ style: CSSProperties; up: boolean } | null>(null);
  const current = options.find((o) => o.value === value);
  const pill = useIndicator(list, open && place ? `[data-row="${active}"]` : null);

  // The list is portalled to <body> with fixed coordinates, so scroll containers
  // (e.g. the setup sidebar) can never clip it. It opens upward when space below is short.
  useLayoutEffect(() => {
    if (!open || !button.current) { setPlace(null); return; }
    const r = button.current.getBoundingClientRect();
    const want = Math.min(288, options.length * 52 + 10);
    const below = window.innerHeight - r.bottom - 8;
    const up = below < want && r.top > below;
    setPlace({
      up,
      style: up
        ? { position: "fixed", left: r.left, width: r.width, bottom: window.innerHeight - r.top + 6, maxHeight: Math.min(288, r.top - 12) }
        : { position: "fixed", left: r.left, width: r.width, top: r.bottom + 6, maxHeight: Math.min(288, below) },
    });
  }, [open, options.length]);

  useEffect(() => {
    if (!open) return;
    setActive(Math.max(0, options.findIndex((o) => o.value === value)));
    const inside = (t: EventTarget | null) => wrap.current?.contains(t as Node) || list.current?.contains(t as Node);
    const onDown = (e: MouseEvent) => { if (!inside(e.target)) setOpen(false); };
    const onScroll = (e: Event) => { if (!inside(e.target)) setOpen(false); };
    const onResize = () => setOpen(false);
    document.addEventListener("mousedown", onDown);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onResize);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onResize);
    };
  }, [open, options, value]);

  const choose = (i: number) => {
    onChange(options[i].value);
    setOpen(false);
    button.current?.focus();
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (!open && ["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) { e.preventDefault(); setOpen(true); return; }
    if (!open) return;
    const last = options.length - 1;
    const map: Record<string, () => void> = {
      ArrowDown: () => setActive((a) => Math.min(last, a + 1)),
      ArrowUp: () => setActive((a) => Math.max(0, a - 1)),
      Home: () => setActive(0),
      End: () => setActive(last),
      Enter: () => choose(active),
      " ": () => choose(active),
      Escape: () => setOpen(false),
      Tab: () => setOpen(false),
    };
    if (map[e.key]) { if (e.key !== "Tab") e.preventDefault(); map[e.key](); return; }
    const hit = options.findIndex((o) => o.label.toLowerCase().startsWith(e.key.toLowerCase()));
    if (hit >= 0) setActive(hit);
  };

  return (
    <div ref={wrap} className={cn("relative", className)}>
      <button
        ref={button}
        id={id}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-label={label}
        aria-activedescendant={open ? `${listId}-${active}` : undefined}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={onKey}
        className={cn(
          "group flex w-full items-center gap-2 rounded-lg border border-input bg-card px-3 text-left text-foreground transition-[border-color,box-shadow] hover:border-border-strong",
          open && "border-ring ring-3 ring-ring/15",
          size === "sm" ? "h-8 text-[13px]" : "h-10 text-sm",
        )}
      >
        {current?.icon}
        <span className="min-w-0 flex-1 truncate">{current?.label ?? "Select"}</span>
        <motion.span animate={{ rotate: open ? 180 : 0 }} transition={{ duration: 0.2, ease: "easeInOut" }} className="text-muted-foreground">
          <ChevronDown className="size-4" />
        </motion.span>
      </button>

      {createPortal(
      <AnimatePresence>
        {open && place && (
          <motion.ul
            ref={list}
            id={listId}
            role="listbox"
            initial={{ opacity: 0, y: place.up ? 8 : -8, scale: 0.97, filter: "blur(4px)" }}
            animate={{ opacity: 1, y: 0, scale: 1, filter: "blur(0px)" }}
            exit={{ opacity: 0, y: place.up ? 6 : -6, scale: 0.98, filter: "blur(2px)" }}
            transition={{ duration: 0.18, ease: "easeOut" }}
            style={{ ...place.style, transformOrigin: place.up ? "bottom center" : "top center" }}
            className="relative z-[80] overflow-auto rounded-xl border border-border-strong bg-card p-1 shadow-xl shadow-black/10"
            onMouseLeave={() => setActive(Math.max(0, options.findIndex((o) => o.value === value)))}
          >
            {pill.box && (
              <motion.span aria-hidden className="pointer-events-none absolute rounded-lg bg-accent" initial={false} animate={{ ...pill.box }}
                transition={pill.ready ? { type: "spring", stiffness: 600, damping: 40 } : { duration: 0 }} />
            )}
            {options.map((o, i) => {
              const selected = o.value === value;
              return (
                <motion.li
                  key={o.value}
                  id={`${listId}-${i}`}
                  data-row={i}
                  role="option"
                  aria-selected={selected}
                  initial={{ opacity: 0, x: -14 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: i * 0.025, type: "spring", stiffness: 500, damping: 32 }}
                  onMouseEnter={() => setActive(i)}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => choose(i)}
                  className="relative flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-sm"
                >
                  <span className="relative flex min-w-0 flex-1 items-center gap-2">
                    {o.icon}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{o.label}</span>
                      {o.hint && <span className="block truncate font-mono text-[11px] text-muted-foreground">{o.hint}</span>}
                    </span>
                  </span>
                  <span className="relative size-4 text-brand">
                    {selected && (
                      <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round">
                        <motion.path d="M20 6 9 17l-5-5" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.3, delay: 0.1 }} />
                      </svg>
                    )}
                  </span>
                </motion.li>
              );
            })}
          </motion.ul>
        )}
      </AnimatePresence>,
      document.body)}
    </div>
  );
}
