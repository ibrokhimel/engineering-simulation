import { AnimatePresence, motion } from "framer-motion";
import { Moon, Sun } from "lucide-react";

/** Sun/moon swap: the outgoing icon spins away and shrinks while the new one spins in. */
export function ThemeToggle({ theme, onToggle }: { theme: "light" | "dark"; onToggle: () => void }) {
  const dark = theme === "dark";
  return (
    <button type="button" onClick={onToggle} aria-label={dark ? "Switch to light theme" : "Switch to dark theme"}
      className="relative grid size-9 place-items-center overflow-hidden rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground">
      <AnimatePresence mode="wait" initial={false}>
        <motion.span key={theme} initial={{ rotate: -90, scale: 0, opacity: 0 }} animate={{ rotate: 0, scale: 1, opacity: 1 }}
          exit={{ rotate: 90, scale: 0, opacity: 0 }} transition={{ type: "spring", stiffness: 400, damping: 22 }}>
          {dark ? <Moon className="size-4" /> : <Sun className="size-4" />}
        </motion.span>
      </AnimatePresence>
    </button>
  );
}
