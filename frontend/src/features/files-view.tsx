import { motion } from "framer-motion";
import { FileCode2, FileJson, FileText, Terminal, type LucideIcon } from "lucide-react";
import { useEffect, useState } from "react";

import { Card, CardHead } from "@/components/ui/card";
import { fileUrl } from "@/lib/api";

const FILES: [string, string, LucideIcon][] = [
  ["beam.inp", "Solver input written by this app", FileCode2],
  ["beam.dat", "Printed results: displacements, reactions, frequencies", FileText],
  ["beam.frd", "Full nodal results and mode shapes", FileText],
  ["ccx.log", "Solver console output", Terminal],
  ["input.json", "The inputs of this run", FileJson],
];

export function FilesView({ runId }: { runId: string }) {
  const [log, setLog] = useState("");
  useEffect(() => {
    fetch(fileUrl(runId, "ccx.log")).then((r) => (r.ok ? r.text() : "")).then(setLog).catch(() => setLog(""));
  }, [runId]);
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {FILES.map(([name, desc, I], i) => (
          <motion.a key={name} href={fileUrl(runId, name)} target="_blank" rel="noopener"
            initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }} whileHover={{ y: -3 }}
            className="group flex items-start gap-3 rounded-2xl border border-border bg-card p-4 transition-colors hover:border-brand/40">
            <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand/10 text-brand transition-transform group-hover:rotate-[-6deg] group-hover:scale-110"><I className="size-4" /></span>
            <span className="min-w-0">
              <span className="block font-mono text-sm font-medium">{name}</span>
              <span className="block text-xs text-muted-foreground">{desc}</span>
            </span>
          </motion.a>
        ))}
      </div>
      <Card>
        <CardHead title={<><Terminal className="size-4" />Solver log</>} />
        <pre className="m-3 max-h-96 overflow-auto rounded-xl bg-muted p-4 font-mono text-xs leading-5">{log || "Loading…"}</pre>
      </Card>
    </div>
  );
}
