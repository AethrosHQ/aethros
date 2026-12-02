import type { ReactNode } from "react";
import { formatHype } from "@/lib/format";

export function Panel({ children, className = "", as: Tag = "section", ...rest }: {
  children: ReactNode;
  className?: string;
  as?: "section" | "div" | "article" | "aside";
} & Record<string, unknown>) {
  return (
    <Tag className={`panel ${className}`} {...rest}>
      <span className="panel-edge" aria-hidden />
      {children}
    </Tag>
  );
}

/** HYPE amount with the ◈ glyph used on the cards. */
export function Hype({ wei, decimals = 4, className = "" }: { wei: bigint | undefined; decimals?: number; className?: string }) {
  return (
    <span className={`tabular whitespace-nowrap ${className}`}>
      <span aria-hidden className="mr-1 text-ghost/80">◈</span>
      {wei === undefined ? "—" : formatHype(wei, decimals, true)}
      <span className="ml-1 text-[0.7em] tracking-widest text-mist-muted">HYPE</span>
    </span>
  );
}

export function Stat({ label, children, hint, small }: { label: string; children: ReactNode; hint?: ReactNode; small?: boolean }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <span className="label-pixel">{label}</span>
      <span className={`font-display font-semibold text-mist ${small ? "text-base sm:text-lg" : "text-xl sm:text-2xl"}`}>{children}</span>
      {hint && <span className="text-xs text-mist-faint">{hint}</span>}
    </div>
  );
}

export function Meter({ value, label }: { value: number; label: string }) {
  return (
    <div className="meter" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value)}>
      <span style={{ width: `${value}%` }} />
    </div>
  );
}

export function Notice({ tone = "info", children }: { tone?: "info" | "error" | "success"; children: ReactNode }) {
  const cls =
    tone === "error"
      ? "border-rekt/50 bg-rekt/10 text-red-200"
      : tone === "success"
        ? "border-ghost/50 bg-ghost/10 text-ghost-soft"
        : "border-night-line bg-night-900/70 text-mist-muted";
  return (
    <p role={tone === "error" ? "alert" : "status"} className={`border px-3 py-2 text-sm ${cls}`}>
      {children}
    </p>
  );
}

export function PageTitle({ kicker, title, children }: { kicker: string; title: string; children?: ReactNode }) {
  return (
    <header className="mb-8 sm:mb-10">
      <p className="label-pixel text-ghost">{kicker}</p>
      <h1 className="mt-2 text-3xl font-bold sm:text-5xl">{title}</h1>
      {children && <div className="mt-3 max-w-2xl text-mist-muted">{children}</div>}
    </header>
  );
}
