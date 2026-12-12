import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

type Variant = "primary" | "secondary" | "ghost" | "danger";

const VARIANT: Record<Variant, string> = {
  primary: "bg-teal-700 text-white hover:bg-teal-800 disabled:bg-slate-300 disabled:text-slate-600",
  secondary: "bg-white text-slate-900 ring-1 ring-slate-300 hover:bg-slate-50 disabled:text-slate-400",
  ghost: "text-teal-800 hover:bg-teal-50 disabled:text-slate-400",
  danger: "bg-rose-700 text-white hover:bg-rose-800 disabled:bg-slate-300",
};

const BASE =
  "inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2 text-base font-semibold transition focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-teal-600 disabled:cursor-not-allowed";

export function Button({ variant = "primary", className = "", ...props }: ComponentProps<"button"> & { variant?: Variant }) {
  return <button type="button" className={`${BASE} ${VARIANT[variant]} ${className}`} {...props} />;
}

export function LinkButton({ variant = "primary", className = "", ...props }: ComponentProps<typeof Link> & { variant?: Variant }) {
  return <Link className={`${BASE} ${VARIANT[variant]} ${className}`} {...props} />;
}

export function Card({ className = "", ...props }: ComponentProps<"section">) {
  return <section className={`rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200 ${className}`} {...props} />;
}

export type Tone = "slate" | "teal" | "amber" | "rose" | "sky" | "violet" | "emerald";

const TONE: Record<Tone, string> = {
  slate: "bg-slate-100 text-slate-800 ring-slate-300",
  teal: "bg-teal-50 text-teal-900 ring-teal-300",
  amber: "bg-amber-50 text-amber-900 ring-amber-300",
  rose: "bg-rose-50 text-rose-900 ring-rose-300",
  sky: "bg-sky-50 text-sky-900 ring-sky-300",
  violet: "bg-violet-50 text-violet-900 ring-violet-300",
  emerald: "bg-emerald-50 text-emerald-900 ring-emerald-300",
};

export function Badge({ tone = "slate", children, className = "" }: { tone?: Tone; children: ReactNode; className?: string }) {
  return <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-sm font-medium ring-1 ${TONE[tone]} ${className}`}>{children}</span>;
}

export function PageHeader({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="max-w-3xl">
        <h1 className="text-3xl font-bold tracking-tight text-slate-900">{title}</h1>
        {description && <p className="mt-1 text-slate-700">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
  );
}

const NOTICE: Record<"info" | "warn" | "error" | "success", string> = {
  info: "bg-sky-50 text-sky-950 ring-sky-200",
  warn: "bg-amber-50 text-amber-950 ring-amber-200",
  error: "bg-rose-50 text-rose-950 ring-rose-200",
  success: "bg-emerald-50 text-emerald-950 ring-emerald-200",
};

export function Notice({ kind = "info", children, className = "" }: { kind?: keyof typeof NOTICE; children: ReactNode; className?: string }) {
  return (
    <div role={kind === "error" ? "alert" : "status"} className={`rounded-xl px-4 py-3 ring-1 ${NOTICE[kind]} ${className}`}>
      {children}
    </div>
  );
}

export function ProgressBar({ value, label, tone = "teal" }: { value: number; label: string; tone?: "teal" | "amber" | "sky" }) {
  const color = { teal: "bg-teal-600", amber: "bg-amber-500", sky: "bg-sky-600" }[tone];
  const pct = Math.round(Math.max(0, Math.min(1, value)) * 100);
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200">
      <div className={`h-full rounded-full ${color}`} style={{ width: `${pct}%` }} />
    </div>
  );
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-2xl border-2 border-dashed border-slate-300 p-8 text-center">
      <p className="text-lg font-semibold text-slate-800">{title}</p>
      {children && <div className="mt-2 text-slate-600">{children}</div>}
    </div>
  );
}

export function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) {
  return (
    <div className="rounded-xl bg-white p-4 ring-1 ring-slate-200">
      <p className="text-sm text-slate-600">{label}</p>
      <p className="mt-1 text-3xl font-bold tabular-nums text-slate-900">{value}</p>
      {hint && <p className="mt-1 text-sm text-slate-500">{hint}</p>}
    </div>
  );
}

export function SampleNote() {
  return <Badge tone="violet">Datos de ejemplo</Badge>;
}
