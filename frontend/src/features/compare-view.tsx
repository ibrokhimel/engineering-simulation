import { AnimatePresence, motion } from "framer-motion";
import { ArrowDownRight, ArrowUpRight, GitCompareArrows, Pencil, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Badge, Card, CardHead } from "@/components/ui/card";
import { HoldToConfirm } from "@/components/ui/hold-to-confirm";
import { LineChart } from "@/features/plots";
import { api, type Material, type Result, type RunStatus } from "@/lib/api";
import { fmt, LOAD_LABEL, loadUnit, when } from "@/lib/format";
import { cssVar } from "@/lib/plotly";
import { cn } from "@/lib/utils";

const SLOT = ["bg-s1", "bg-s2", "bg-s3", "bg-s4"];
const SLOT_VAR = ["--s1", "--s2", "--s3", "--s4"];

function Check({ on, slot, onToggle, label, disabled }: { on: boolean; slot: number; onToggle: () => void; label: string; disabled?: boolean }) {
  return (
    <button type="button" role="checkbox" aria-checked={on} aria-label={label} disabled={disabled} onClick={onToggle}
      className={cn("grid size-5 place-items-center rounded-md border-2 transition-colors disabled:opacity-30",
        on ? `${SLOT[slot]} border-transparent text-white` : "border-border-strong hover:border-brand")}>
      <AnimatePresence>
        {on && (
          <motion.svg viewBox="0 0 24 24" className="size-3.5" fill="none" stroke="currentColor" strokeWidth={3.5} strokeLinecap="round" strokeLinejoin="round"
            initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }}>
            <motion.path d="M20 6 9 17l-5-5" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.25 }} />
          </motion.svg>
        )}
      </AnimatePresence>
    </button>
  );
}

function Delta({ base, v }: { base: number; v: number }) {
  const d = (v / base - 1) * 100;
  if (!Number.isFinite(d) || Math.abs(d) < 0.05) return <span className="text-xs text-muted-foreground">same</span>;
  const Up = d > 0 ? ArrowUpRight : ArrowDownRight;
  return <span className="inline-flex items-center gap-0.5 text-xs font-medium text-muted-foreground"><Up className="size-3" />{Math.abs(d).toFixed(1)} %</span>;
}

export function CompareView({ history, materials, selected, setSelected, currentId, dark, onOpen, onEdit, onDelete }: {
  history: RunStatus[]; materials: Record<string, Material>; selected: string[]; setSelected: (ids: string[]) => void; currentId?: string;
  dark: boolean; onOpen: (id: string) => void; onEdit: (r: RunStatus) => void; onDelete: (id: string) => void;
}) {
  const [results, setResults] = useState<Record<string, Result>>({});
  const runs = selected.map((id) => history.find((h) => h.id === id)).filter(Boolean) as RunStatus[];

  const requested = useRef(new Set<string>());
  useEffect(() => {
    selected.filter((id) => !requested.current.has(id)).forEach((id) => {
      requested.current.add(id);
      api<Result>(`/api/runs/${id}/result`).then((r) => r.ok && r.body && setResults((p) => ({ ...p, [id]: r.body as Result })));
    });
  }, [selected]);

  const toggle = (id: string) => {
    if (selected.includes(id)) setSelected(selected.filter((s) => s !== id));
    else if (selected.length < 4) setSelected([...selected, id]);
  };
  const mat = (r: RunStatus) => materials[r.input.material]?.label.replace(" (isotropic approx.)", "") ?? "Custom";

  const rows: [string, (r: RunStatus) => number | undefined][] = [
    ["Tip deflection (mm)", (r) => r.summary?.tip_deflection_mm],
    ["Max bending stress (MPa)", (r) => r.summary?.sigma_root_MPa],
    ["Safety factor", (r) => r.summary?.safety_factor],
    ["Lowest vibration (Hz)", (r) => r.summary?.f1_hz],
    ["Mass (kg)", (r) => r.summary?.mass_kg],
  ];
  const inputRows: [string, (r: RunStatus) => string][] = [
    ["Material", mat],
    ["Load", (r) => `${LOAD_LABEL[r.input.load_case]} ${fmt(r.input.load_value)} ${loadUnit(r.input.load_case)}`],
    ["Size (mm)", (r) => `${fmt(r.input.length_mm)} × ${fmt(r.input.width_mm)} × ${fmt(r.input.height_mm)}`],
    ["Mesh", (r) => r.input.mesh],
  ];

  if (!history.length) return <p className="py-16 text-center text-sm text-muted-foreground">No runs yet. Run an analysis, change an input, run again, then compare here.</p>;

  return (
    <div className="space-y-4">
      <AnimatePresence>
        {runs.length >= 2 && (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="space-y-4 overflow-hidden">
            <Card className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border">
                      <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Compared to the first run</th>
                      {runs.map((r, k) => (
                        <th key={r.id} className="px-4 py-3 text-right font-medium">
                          <span className="inline-flex items-center gap-1.5"><i className={cn("size-2.5 rounded-full", SLOT[k])} />{r.name}</span>
                          {k === 0 && <div className="text-[11px] font-normal text-muted-foreground">baseline</div>}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {inputRows.map(([label, f]) => (
                      <tr key={label} className="border-b border-border/60 text-muted-foreground">
                        <td className="px-4 py-2 text-xs">{label}</td>
                        {runs.map((r, k) => {
                          const changed = k > 0 && f(r) !== f(runs[0]);
                          return <td key={r.id} className={cn("px-4 py-2 text-right text-xs", changed && "font-semibold text-brand")}>{f(r)}</td>;
                        })}
                      </tr>
                    ))}
                    {rows.map(([label, f], i) => (
                      <motion.tr key={label} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.04 * i }}
                        className="border-b border-border last:border-0">
                        <td className="px-4 py-2.5">{label}</td>
                        {runs.map((r, k) => {
                          const v = f(r), b = f(runs[0]);
                          return (
                            <td key={r.id} className="px-4 py-2.5 text-right">
                              <span className="font-mono tabular-nums">{fmt(v)}</span>
                              {k > 0 && v !== undefined && b ? <div><Delta base={b} v={v} /></div> : null}
                            </td>
                          );
                        })}
                      </motion.tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
            <Card>
              <CardHead title="Deflection curves" />
              <div className="px-2 pb-2">
                <LineChart dark={dark} traces={() => runs.filter((r) => results[r.id]).map((r) => {
                  const k = runs.indexOf(r);
                  const c = results[r.id].curve_fe;
                  return { x: c.map((p) => p[0]), y: c.map((p) => -p[1]), type: "scatter", mode: "lines", name: r.name,
                    line: { width: 2.5, color: cssVar(SLOT_VAR[k]) }, hovertemplate: `%{y:.4g} mm<extra>${r.name.replace(/</g, "")}</extra>` };
                })} />
              </div>
            </Card>
          </motion.div>
        )}
      </AnimatePresence>

      <Card>
        <CardHead title={<><GitCompareArrows className="size-4" />Run history</>}>
          <span className="text-xs text-muted-foreground">{runs.length < 2 ? "Tick 2 to 4 runs to compare them" : `${runs.length} of 4 selected`}</span>
        </CardHead>
        <ul className="p-2">
          <AnimatePresence initial={false}>
            {history.map((r) => {
              const done = r.state === "done";
              const k = selected.indexOf(r.id);
              return (
                <motion.li key={r.id} initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 40, height: 0 }}
                  className={cn("flex flex-wrap items-center gap-3 rounded-xl px-3 py-2.5 transition-colors hover:bg-accent/50", r.id === currentId && "bg-brand/5")}>
                  <Check on={k >= 0} slot={Math.max(0, k)} disabled={!done || (k < 0 && selected.length >= 4)} onToggle={() => toggle(r.id)} label={`Compare ${r.name}`} />
                  <button type="button" disabled={!done} onClick={() => onOpen(r.id)} className="min-w-[140px] flex-1 text-left disabled:cursor-default">
                    <span className="block text-sm font-medium">{r.name}</span>
                    <span className="block text-xs text-muted-foreground">{mat(r)} · {LOAD_LABEL[r.input.load_case]} {fmt(r.input.load_value)} {loadUnit(r.input.load_case)} · {when(r.created)}</span>
                  </button>
                  {done && r.summary ? (
                    <span className="hidden gap-4 font-mono text-xs tabular-nums text-muted-foreground sm:flex">
                      <span title="Tip deflection">δ {fmt(r.summary.tip_deflection_mm)} mm</span>
                      <span title="Safety factor">SF {fmt(r.summary.safety_factor, 3)}</span>
                    </span>
                  ) : (
                    <Badge tone={r.state === "failed" ? "critical" : "neutral"}>{r.state === "failed" ? "Failed" : r.state === "cancelled" ? "Cancelled" : "Running"}</Badge>
                  )}
                  <span className="flex items-center">
                    <button type="button" onClick={() => onEdit(r)} title="Load these inputs into the form" aria-label={`Edit inputs of ${r.name}`}
                      className="grid size-8 place-items-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground"><Pencil className="size-3.5" /></button>
                    <HoldToConfirm label={`Delete ${r.name}`} onConfirm={() => onDelete(r.id)}><Trash2 className="size-3.5" /></HoldToConfirm>
                  </span>
                </motion.li>
              );
            })}
          </AnimatePresence>
        </ul>
      </Card>
    </div>
  );
}
