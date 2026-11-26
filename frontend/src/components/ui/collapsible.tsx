import { AnimatePresence, motion } from "framer-motion";
import { ChevronRight } from "lucide-react";
import { useId, useState, type ReactNode } from "react";

import { cn } from "@/lib/utils";

/** Disclosure whose body unfolds by height with a slight fade-up; the chevron turns a quarter. */
export function Collapsible({ title, children, defaultOpen = false, className, meta }: {
  title: ReactNode; children: ReactNode; defaultOpen?: boolean; className?: string; meta?: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const id = useId();
  return (
    <div className={className}>
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)}
        className="group flex w-full items-center gap-2 py-2 text-left text-sm font-medium">
        <motion.span animate={{ rotate: open ? 90 : 0 }} transition={{ type: "spring", stiffness: 400, damping: 26 }} className="text-muted-foreground">
          <ChevronRight className="size-4" />
        </motion.span>
        <span className="flex-1">{title}</span>
        {meta}
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div id={id} initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }}
            transition={{ type: "spring", stiffness: 300, damping: 32 }} className="overflow-hidden">
            <motion.div initial={{ y: 8 }} animate={{ y: 0 }} className={cn("pb-2 pt-1")}>{children}</motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
