import { AnimatePresence, motion } from "framer-motion";
import { CheckCircle2, Info, XCircle } from "lucide-react";
import { createContext, useCallback, useContext, useState, type ReactNode } from "react";

/** Toast stack: springs up from the bottom, a countdown bar shows how long it stays, hover pauses nothing (kept short). */
type Kind = "success" | "info" | "error";
interface Toast { id: number; text: string; kind: Kind }
const Ctx = createContext<(text: string, kind?: Kind) => void>(() => {});
export const useToast = () => useContext(Ctx);

const MS = 3200;
const ICON = { success: CheckCircle2, info: Info, error: XCircle };
const TINT = { success: "text-good", info: "text-brand", error: "text-critical" };

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const push = useCallback((text: string, kind: Kind = "success") => {
    const id = performance.now();
    setItems((p) => [...p.slice(-2), { id, text, kind }]);
    setTimeout(() => setItems((p) => p.filter((t) => t.id !== id)), MS);
  }, []);
  return (
    <Ctx.Provider value={push}>
      {children}
      <div role="status" aria-live="polite" className="pointer-events-none fixed bottom-5 left-1/2 z-[100] flex w-[min(92vw,380px)] -translate-x-1/2 flex-col gap-2">
        <AnimatePresence initial={false}>
          {items.map((t) => {
            const I = ICON[t.kind];
            return (
              <motion.div key={t.id} layout
                initial={{ opacity: 0, y: 24, scale: 0.9 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, scale: 0.9, filter: "blur(4px)" }}
                transition={{ type: "spring", stiffness: 420, damping: 30 }}
                className="pointer-events-auto relative flex items-center gap-3 overflow-hidden rounded-xl border border-border-strong bg-card px-4 py-3 text-sm shadow-xl shadow-black/15">
                <I className={`size-4 shrink-0 ${TINT[t.kind]}`} />
                <span className="min-w-0 flex-1">{t.text}</span>
                <motion.span className="absolute bottom-0 left-0 h-0.5 bg-brand/60" initial={{ width: "100%" }} animate={{ width: "0%" }} transition={{ duration: MS / 1000, ease: "linear" }} />
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </Ctx.Provider>
  );
}
