import { AnimatePresence, motion, useAnimationControls } from "framer-motion";
import { BarChart3, FolderOpen, GitCompareArrows, ShieldCheck } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { AnimatedTabs } from "@/components/ui/animated-tabs";
import { RunStepper } from "@/components/ui/run-stepper";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { useToast } from "@/components/ui/toast";
import { Banner, type BannerData } from "@/features/banner";
import { CompareView } from "@/features/compare-view";
import { EmptyState } from "@/features/empty-state";
import { FilesView } from "@/features/files-view";
import { ResultsView } from "@/features/results-view";
import { SetupPanel } from "@/features/setup-panel";
import { VerifyView } from "@/features/verify-view";
import { useTheme } from "@/hooks/use-theme";
import { api, type BeamInput, type FieldError, type Health, type Material, type Result, type RunStatus } from "@/lib/api";
import { applyScenario, fieldLabel, validate, type Scenario } from "@/lib/scenarios";
import { cn } from "@/lib/utils";

type Tab = "results" | "verify" | "compare" | "files";
const STAGES = [
  { key: "meshing", label: "Mesh" },
  { key: "writing_input", label: "Input file" },
  { key: "solving", label: "Solve" },
  { key: "parsing", label: "Check" },
];
const FAIL_TITLE: Record<string, string> = {
  solver_error: "The solver could not solve this beam",
  invalid_results: "The solver ran, but the results are not physical",
  solver_missing: "CalculiX is not installed",
  internal: "Something went wrong while processing the results",
};
const FAIL_HINT: Record<string, string> = {
  solver_error: "check that the beam is supported (More options > Support), or press ↺ to restore the defaults.",
  invalid_results: "make sure the beam is supported (More options > Support) and the load is realistic, or press ↺ to restore the defaults.",
  solver_missing: "run scripts\\setup_solver.ps1, then reload this page.",
  internal: "run it again; if it repeats, open the solver log in the Files tab.",
};

const history_replace = (t: Tab) => { try { window.history.replaceState(null, "", t === "results" ? location.pathname : `#${t}`); } catch { /* sandboxed */ } };

export default function App() {
  const { theme, toggle } = useTheme();
  const toast = useToast();
  const [health, setHealth] = useState<Health | null>(null);
  const [materials, setMaterials] = useState<Record<string, Material>>({});
  const [defaults, setDefaults] = useState<BeamInput | null>(null);
  const [form, setFormState] = useState<BeamInput | null>(null);
  const formRef = useRef<BeamInput | null>(null);
  const setForm = useCallback((u: BeamInput | null | ((f: BeamInput | null) => BeamInput | null)) => setFormState((prev) => {
    const next = typeof u === "function" ? u(prev) : u;
    formRef.current = next;
    return next;
  }), []);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [history, setHistory] = useState<RunStatus[]>([]);
  const [current, setCurrent] = useState<{ status: RunStatus; result: Result } | null>(null);
  const [progress, setProgress] = useState<{ id: string | null; stage: string; message: string } | null>(null);
  const [banner, setBanner] = useState<BannerData | null>(null);
  const [tab, setTabState] = useState<Tab>("results");
  const setTab = useCallback((t: Tab | ((p: Tab) => Tab)) => setTabState((p) => {
    const next = typeof t === "function" ? t(p) : t;
    history_replace(next);
    return next;
  }), []);
  const [selected, setSelected] = useState<string[]>([]);
  const flash = useAnimationControls();
  const timer = useRef<number>();
  const sidebar = useRef<HTMLElement>(null);

  const refreshHistory = useCallback(async () => {
    const r = await api<RunStatus[]>("/api/runs");
    const list = r.ok && r.body ? r.body : [];
    setHistory(list);
    const done = new Set(list.filter((h) => h.state === "done").map((h) => h.id));
    setSelected((s) => s.filter((id) => done.has(id)));
    return list;
  }, []);

  const openRun = useCallback(async (id: string) => {
    const [s, r] = await Promise.all([api<RunStatus>(`/api/runs/${id}`), api<Result>(`/api/runs/${id}/result`)]);
    if (s.ok && r.ok && s.body && r.body) { setCurrent({ status: s.body, result: r.body }); setBanner(null); }
  }, []);

  const poll = useCallback((id: string) => {
    clearTimeout(timer.current);
    timer.current = window.setTimeout(async () => {
      const r = await api<RunStatus>(`/api/runs/${id}`);
      if (!r.ok || !r.body) {
        setProgress(null);
        setBanner({ kind: "error", title: "Lost connection to the run", message: r.status === 0 ? "The backend is not responding." : "The server no longer knows this run.", hint: "start the backend with scripts\\run.ps1 and run again." });
        return;
      }
      const st = r.body;
      if (st.state === "running") { setProgress({ id, stage: st.stage, message: st.message }); poll(id); return; }
      setProgress(null);
      await refreshHistory();
      if (st.state === "done") { await openRun(id); setTab((t) => (t === "files" || t === "verify" ? t : "results")); toast(`${st.name}: ${st.message}`); }
      else if (st.state === "cancelled") setBanner({ kind: "info", title: "Run cancelled", message: "The solver was stopped. Nothing was saved." });
      else setBanner({ kind: "error", title: FAIL_TITLE[st.error_kind ?? ""] ?? "Run failed", message: st.message, hint: FAIL_HINT[st.error_kind ?? ""], log: st.log_tail, stale: true });
    }, 300);
  }, [openRun, refreshHistory, toast]);

  const run = useCallback(async (input?: BeamInput) => {
    const data = input ?? formRef.current; // ref: Ctrl+Enter can fire in the same event that commits a typed value
    if (!data || progress) return;
    const local = validate(data);
    setErrors(local);
    if (Object.keys(local).length) { setBanner({ kind: "error", title: `Fix ${Object.keys(local).length > 1 ? "the highlighted inputs" : "the highlighted input"} first` }); return; }
    setBanner(null);
    setProgress({ id: null, stage: "queued", message: "Sending the job to CalculiX…" });
    const r = await api<{ id: string; errors?: FieldError[] }>("/api/runs", { method: "POST", body: JSON.stringify({ ...data, name: data.name.trim() || "Run" }) });
    if (r.status === 422 && r.body?.errors) {
      setProgress(null);
      const map: Record<string, string> = {};
      const general: string[] = [];
      for (const e of r.body.errors) {
        const msg = e.message.replace(new RegExp(`^${fieldLabel(e.field ?? "")}: `), "");
        if (e.field && e.field in data) map[e.field] = msg; else general.push(e.message);
      }
      setErrors(map);
      setBanner({ kind: "error", title: "The server rejected these inputs", message: general.join(" ") || "See the highlighted fields." });
      return;
    }
    if (!r.ok || !r.body) {
      setProgress(null);
      setBanner({ kind: "error", title: "Could not start the run", message: r.status ? `Server responded with ${r.status}.` : "The backend is not responding.", hint: "start the backend with scripts\\run.ps1." });
      return;
    }
    setProgress({ id: r.body.id, stage: "queued", message: "Queued" });
    poll(r.body.id);
  }, [progress, poll]);

  // Boot: solver status, presets, defaults, history; resume a run that is still going.
  useEffect(() => {
    (async () => {
      const [h, m, d] = await Promise.all([api<Health>("/api/health"), api<Record<string, Material>>("/api/materials"), api<BeamInput>("/api/defaults")]);
      setHealth(h.body ?? { solver_found: false, message: "The backend is not responding." });
      if (h.body && !h.body.solver_found) setBanner({ kind: "error", title: FAIL_TITLE.solver_missing, message: h.body.message, hint: FAIL_HINT.solver_missing });
      if (!h.ok) setBanner({ kind: "error", title: "Backend not reachable", hint: "start it with scripts\\run.ps1 and reload." });
      setMaterials(m.body ?? {});
      if (d.body) { setDefaults(d.body); setForm({ ...d.body, name: "Baseline" }); }
      const list = await refreshHistory();
      const latest = list.find((x) => x.state === "done");
      if (latest) await openRun(latest.id);
      // Deep links (#verify, #compare, #files) for demos and screenshots.
      const hash = location.hash.slice(1) as Tab;
      if (["results", "verify", "compare", "files"].includes(hash)) {
        if (hash === "compare") setSelected(list.filter((x) => x.state === "done").slice(0, 2).reverse().map((x) => x.id));
        setTab(hash);
      }
      const running = list.find((x) => x.state === "running");
      if (running) { setProgress({ id: running.id, stage: running.stage, message: running.message }); poll(running.id); }
    })();
    return () => clearTimeout(timer.current);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); setTimeout(() => run(), 0); } };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [run]);

  const patch = (p: Partial<BeamInput>) => {
    setForm((f) => (f ? { ...f, ...p } : f));
    setErrors((e) => { const n = { ...e }; for (const k of Object.keys(p)) delete n[k]; return n; });
  };
  const focusSetup = () => {
    flash.start({ boxShadow: ["inset 0 0 0 0px var(--brand)", "inset 0 0 0 3px var(--brand)", "inset 0 0 0 0px var(--brand)"], transition: { duration: 1.1 } });
    sidebar.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    sidebar.current?.querySelector<HTMLElement>("[role=slider]")?.focus({ preventScroll: true });
  };
  const editRun = (r: RunStatus) => {
    setForm({ ...r.input, name: `${r.input.name} (edited)` });
    setErrors({});
    focusSetup();
    toast("Inputs loaded. Change something and run again.", "info");
  };
  const playScenario = (s: Scenario) => {
    if (!form) return;
    const next = applyScenario(form, s, materials);
    setForm(next);
    run(next);
  };
  const compareWithPrevious = () => {
    if (!current) return;
    const prev = history.find((h) => h.state === "done" && h.id !== current.status.id);
    if (!prev) return;
    setSelected([prev.id, current.status.id]);
    setTab("compare");
  };
  const del = async (id: string) => {
    await api(`/api/runs/${id}`, { method: "DELETE" });
    if (current?.status.id === id) setCurrent(null);
    await refreshHistory();
    toast("Run deleted", "info");
  };
  const cancel = async () => {
    if (progress?.id) await api(`/api/runs/${progress.id}/cancel`, { method: "POST" });
    setProgress((p) => (p ? { ...p, message: "Stopping the solver…" } : p));
  };

  useEffect(() => { if (!current && (tab === "verify" || tab === "files")) setTab("results"); }, [current, tab, setTab]);

  const doneCount = history.filter((h) => h.state === "done").length;
  const solverOk = health?.solver_found;

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-40 flex h-14 items-center justify-between gap-4 border-b border-border bg-sidebar/85 px-5 backdrop-blur">
        <div className="flex min-w-0 items-center gap-3">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="var(--brand)" strokeWidth="2" strokeLinejoin="round" aria-hidden><path d="M4 3v18" /><path d="M4 10h16v4H4" /></svg>
          <span className="whitespace-nowrap text-base font-semibold">Beam FEA Studio</span>
          <span className="truncate text-[13px] text-muted-foreground max-md:hidden">Cantilever beam check with CalculiX</span>
        </div>
        <div className="flex items-center gap-2">
          <span role="status" className={cn("flex items-center gap-2 rounded-full px-2.5 py-1 font-mono text-xs", solverOk ? "text-muted-foreground" : health ? "bg-critical/10 text-critical" : "text-muted-foreground")}>
            <span className="relative flex size-2">
              {solverOk && <span className="absolute inset-0 animate-ping rounded-full bg-good opacity-60" />}
              <span className={cn("relative size-2 rounded-full", solverOk ? "bg-good" : health ? "bg-critical" : "bg-muted-foreground")} />
            </span>
            {health ? (solverOk ? `CalculiX ${health.version}` : "Solver offline") : "Connecting…"}
          </span>
          <ThemeToggle theme={theme} onToggle={toggle} />
        </div>
      </header>

      <div className="grid grid-cols-[minmax(0,1fr)] lg:grid-cols-[360px_minmax(0,1fr)]">
        <motion.aside ref={sidebar} aria-label="Analysis setup" animate={flash}
          className="border-border bg-sidebar lg:sticky lg:top-14 lg:h-[calc(100vh-56px)] lg:border-r max-lg:border-b">
          {form ? (
            <SetupPanel form={form} materials={materials} errors={errors} running={!!progress} onChange={patch} onRun={() => run()} onCancel={cancel}
              onReset={() => { if (defaults) { setForm({ ...defaults, name: "Baseline" }); setErrors({}); } }} />
          ) : (
            <div className="space-y-3 p-5">{[0, 1, 2, 3, 4].map((i) => <div key={i} className="h-10 animate-pulse rounded-lg bg-muted" />)}</div>
          )}
        </motion.aside>

        <main className="min-w-0 px-5 pb-12 lg:px-8">
          <AnimatedTabs<Tab>
            className="sticky top-14 z-30 -mx-5 bg-background/90 px-4 backdrop-blur lg:-mx-8 lg:px-7"
            value={tab}
            onChange={setTab}
            items={[
              { value: "results", label: "Results", icon: <BarChart3 className="size-4" /> },
              { value: "verify", label: "Verification", icon: <ShieldCheck className="size-4" />, disabled: !current },
              { value: "compare", label: "Compare", icon: <GitCompareArrows className="size-4" />,
                badge: doneCount ? <motion.span key={doneCount} initial={{ scale: 0.4 }} animate={{ scale: 1 }} className="rounded-full bg-muted px-1.5 font-mono text-[11px]">{doneCount}</motion.span> : null },
              { value: "files", label: "Files", icon: <FolderOpen className="size-4" />, disabled: !current },
            ]}
          />

          <div className="space-y-4 pt-5">
            <AnimatePresence mode="popLayout">
              {progress && (
                <motion.div key="progress" initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.98 }}>
                  <RunStepper stages={STAGES} current={progress.stage} message={progress.message} />
                </motion.div>
              )}
              {banner && <Banner key="banner" data={banner} onClose={() => setBanner(null)} />}
            </AnimatePresence>

            {/* Enter-only transition: an exit + mode="wait" can stall if the tab changes mid-animation. */}
            <motion.div key={tab} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.22, ease: "easeOut" }}>
                {tab === "results" && (current
                  ? <ResultsView status={current.status} result={current.result} dark={theme === "dark"} aiEnabled={!!health?.ai} onVerify={() => setTab("verify")} onEdit={focusSetup}
                      onComparePrevious={doneCount >= 2 ? compareWithPrevious : undefined} />
                  : <EmptyState onScenario={playScenario} disabled={!!progress || !form} />)}
                {tab === "verify" && current && <VerifyView result={current.result} />}
                {tab === "compare" && (
                  <CompareView history={history} materials={materials} selected={selected} setSelected={setSelected} currentId={current?.status.id}
                    dark={theme === "dark"} onOpen={(id) => { openRun(id); setTab("results"); }} onEdit={editRun} onDelete={del} />
                )}
                {tab === "files" && current && <FilesView runId={current.status.id} />}
            </motion.div>
          </div>
        </main>
      </div>
    </div>
  );
}
