import type { HTMLAttributes, ReactNode } from "react";

import { cn } from "@/lib/utils";

export function Card({ className, ...p }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("rounded-2xl border border-border bg-card text-card-foreground", className)} {...p} />;
}

export function CardHead({ title, children, className }: { title: ReactNode; children?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-wrap items-center justify-between gap-3 px-5 pt-4", className)}>
      <h3 className="flex items-center gap-1.5 text-sm font-semibold">{title}</h3>
      {children}
    </div>
  );
}

type Tone = "good" | "warn" | "critical" | "info" | "neutral";
const TONE: Record<Tone, string> = {
  good: "bg-good/12 text-good",
  warn: "bg-warn/14 text-warn",
  critical: "bg-critical/12 text-critical",
  info: "bg-brand/12 text-brand",
  neutral: "bg-muted text-muted-foreground",
};
export function Badge({ tone = "neutral", children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium", TONE[tone], className)}>
      {children}
    </span>
  );
}
