import type { ReactNode } from "react";
import { formatHype } from "@/lib/format";
import { tierInfo } from "@/lib/tiers";

export function Panel({ children, className = "", as: Tag = "section", ...rest }: {
  children: ReactNode;
  className?: string;
  as?: "section" | "div" | "article" | "aside";
} & Record<string, unknown>) {
  return (
    <Tag className={`panel ${className}`} {...rest}>
      {children}
    </Tag>
  );
}

/** HYPE amount: the ◈ glyph, the value in mono, an optional unit. Plain text colour, never gold. */
export function Hype({ wei, decimals = 4, unit = true, className = "" }: {
  wei: bigint | undefined;
  decimals?: number;
  unit?: boolean;
  className?: string;
}) {
  return (
    <span className={`whitespace-nowrap font-mono tabular-nums ${className}`}>
      <span aria-hidden className="mr-1 text-fg-faint">◈</span>
      {wei === undefined ? "—" : formatHype(wei, decimals, true)}
      {unit && <span className="ml-1.5 text-[0.62em] tracking-[0.04em] text-fg-faint">HYPE</span>}
    </span>
  );
}

/** Label over a mono value, with an optional caption. */
export function Stat({ label, children, hint, small }: { label: string; children: ReactNode; hint?: ReactNode; small?: boolean }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <dt className="label">{label}</dt>
      <dd className={`font-mono tabular-nums text-fg ${small ? "text-base" : "text-xl sm:text-2xl"}`}>{children}</dd>
      {hint && <dd className="text-xs text-fg-faint">{hint}</dd>}
    </div>
  );
}

/** A HYPE amount sized for a Figure: small faint glyph, big number. */
export function FigureHype({ value }: { value: string | null | undefined }) {
  if (value == null) return <>—</>;
  return (
    <>
      <span aria-hidden className="mr-2 align-[0.12em] text-[0.55em] text-fg-faint">◈</span>
      {formatHype(BigInt(value), 2, true)}
      <span className="sr-only"> HYPE</span>
    </>
  );
}

/**
 * Large figure for stats rows: big mono number over a small grey caption. `progress` (0–1) adds a
 * thin line under the number that draws in when it scrolls into view.
 */
export function Figure({ label, children, hint, progress }: { label: string; children: ReactNode; hint?: ReactNode; progress?: number }) {
  return (
    <div className="flex min-w-0 flex-col gap-3 p-5 sm:p-6">
      <dt className="label" data-decode>
        {label}
      </dt>
      <dd className="truncate font-mono text-[26px] font-light leading-none tracking-tight text-fg tabular-nums sm:text-[38px]">
        {children}
      </dd>
      {progress !== undefined && (
        <dd aria-hidden className="relative h-px w-full overflow-hidden bg-line">
          <span
            className="hairline rv-line absolute inset-y-0 left-0 !bg-gradient-to-r from-accent/20 via-accent/70 to-white"
            style={{ width: `${Math.max(0, Math.min(1, progress)) * 100}%`, ["--d" as string]: "200ms" }}
          />
        </dd>
      )}
      {hint && <dd className="text-xs text-fg-faint">{hint}</dd>}
    </div>
  );
}

/** Thin progress line. */
export function Meter({ value, label }: { value: number; label: string }) {
  return (
    <div
      className="relative h-[3px] w-full overflow-hidden rounded-full bg-line"
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(value)}
    >
      <span className="absolute inset-y-0 left-0 block rounded-full bg-accent" style={{ width: `${value}%` }} />
    </div>
  );
}

export function Notice({ tone = "info", children }: { tone?: "info" | "error" | "success"; children: ReactNode }) {
  const cls =
    tone === "error"
      ? "border-down/40 bg-down/[0.06] text-[#FFA198]"
      : tone === "success"
        ? "border-up/40 bg-up/[0.06] text-[#7EE787]"
        : "border-line bg-raised/50 text-fg-muted";
  return (
    <p role={tone === "error" ? "alert" : "status"} className={`rounded-md border px-3 py-2.5 text-[13px] leading-relaxed ${cls}`}>
      {children}
    </p>
  );
}

/** Page header: mono breadcrumb, sans headline (one serif italic word), one line of grey copy. */
export function PageTitle({ kicker, title, children, aside }: { kicker: string; title: ReactNode; children?: ReactNode; aside?: ReactNode }) {
  return (
    <header className="relative mb-10 flex flex-col gap-6 pb-8 sm:mb-12 md:flex-row md:items-end md:justify-between">
      <div className="max-w-2xl">
        <p className="label" data-decode>
          {kicker}
        </p>
        <h1 className="mt-3 text-[36px] leading-[1.02] tracking-display sm:text-[52px]">
          <span className="mask-line">
            <span>{title}</span>
          </span>
        </h1>
        {children && (
          <div className="intro mt-4 text-[15px] leading-relaxed text-fg-muted" style={{ ["--d" as string]: "160ms" }}>
            {children}
          </div>
        )}
      </div>
      {aside && (
        <div className="intro" style={{ ["--d" as string]: "240ms" }}>
          {aside}
        </div>
      )}
      <span aria-hidden className="hairline rv-line absolute inset-x-0 bottom-0" />
    </header>
  );
}

/** Section heading for long pages: decoding eyebrow, split-reveal title (landing page), hairline. */
export function SectionHead({ index, label, title, children }: { index: string; label: string; title: ReactNode; children?: ReactNode }) {
  return (
    <div className="mb-10 sm:mb-12">
      <span aria-hidden className="hairline rv-line mb-6 sm:mb-8" />
      <div className="grid gap-4 md:grid-cols-[200px_1fr] md:gap-10">
        <p className="label pt-3" data-decode>
          <span className="text-fg-muted">{index}</span> / {label}
        </p>
        <div className="max-w-3xl">
          <h2 data-split className="text-[34px] leading-[1.02] tracking-display sm:text-[52px]">
            {title}
          </h2>
          {children && <div className="rv mt-4 max-w-2xl text-[15px] leading-relaxed text-fg-muted">{children}</div>}
        </div>
      </div>
    </div>
  );
}

export function TierDot({ tier, className = "" }: { tier: number; className?: string }) {
  return (
    <span
      aria-hidden
      className={`inline-block h-2 w-2 shrink-0 rounded-full ${className}`}
      style={{ background: tierInfo(tier).color }}
    />
  );
}

/** Tier dot plus the tier name as a tiny mono label. */
export function TierTag({ tier, className = "" }: { tier: number; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.08em] text-fg-muted ${className}`}>
      <TierDot tier={tier} />
      {tierInfo(tier).name}
    </span>
  );
}

/** Status dot used in the ticker and status rows. */
export function StatusDot({ tone }: { tone: "live" | "idle" | "warn" }) {
  const c = tone === "live" ? "bg-up" : tone === "warn" ? "bg-down" : "bg-fg-faint";
  return <span aria-hidden className={`inline-block h-1.5 w-1.5 shrink-0 rounded-full ${c} ${tone === "live" ? "animate-blink" : ""}`} />;
}

export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`animate-pulse rounded-lg border border-line bg-surface ${className}`} aria-busy="true" />;
}
