"use client";
import { useEffect, useId, useState, type ReactNode } from "react";

const KEY = "aethros.disclaimer.v1";

export const DISCLAIMER_TEXT =
  "I am 18+ and not located in a jurisdiction where this is restricted. I understand summons are random, returns average 0.85× the price, and this software is unaudited.";

function readAccepted(): boolean {
  try {
    return window.localStorage.getItem(KEY) === "accepted";
  } catch {
    return false;
  }
}

function storeAccepted() {
  try {
    window.localStorage.setItem(KEY, "accepted");
  } catch {
    // Storage blocked (private mode): the gate simply shows again next visit.
  }
}

/** Blocks its children until the visitor ticks the age / jurisdiction / risk statement. */
export function DisclaimerGate({ children }: { children: ReactNode }) {
  const [accepted, setAccepted] = useState<boolean | null>(null);
  const [ticked, setTicked] = useState(false);
  const id = useId();
  const titleId = useId();

  useEffect(() => setAccepted(readAccepted()), []);

  if (accepted === null) return <div className="min-h-[420px]" aria-busy="true" />;
  if (accepted) return <>{children}</>;

  return (
    <div className="flex justify-center py-4 sm:py-10">
      <section
        aria-labelledby={titleId}
        className="w-full max-w-[520px] animate-fade-in overflow-hidden rounded-xl border border-line-strong bg-surface"
      >
        <div className="border-b border-line px-6 py-3.5">
          <span className="label">Before you summon</span>
        </div>
        <div className="px-6 py-6">
          <h2 id={titleId} className="text-[22px] tracking-tight">
            Read this first
          </h2>
          <ul className="mt-4 space-y-2.5 text-[14px] leading-relaxed text-fg-muted">
            {[
              "Every summon is random. Most Shades are Common and hold less HYPE than you paid.",
              "On average a Shade holds 0.85× the summon price. There is no guaranteed profit.",
              "Higher tiers can be temporarily unavailable when the Reserve is low; the odds are “up to”.",
              "The contracts are unaudited. Only use HYPE you can afford to lose.",
            ].map((t) => (
              <li key={t} className="flex gap-3">
                <span aria-hidden className="mt-[9px] h-px w-3 shrink-0 bg-fg-faint" />
                <span>{t}</span>
              </li>
            ))}
          </ul>
          <form
            className="mt-6 flex flex-col gap-5"
            onSubmit={(e) => {
              e.preventDefault();
              if (!ticked) return;
              storeAccepted();
              setAccepted(true);
            }}
          >
            <label
              htmlFor={id}
              className="flex cursor-pointer items-start gap-3 rounded-md border border-line bg-canvas p-4 text-[13.5px] leading-relaxed text-fg"
            >
              <input
                id={id}
                type="checkbox"
                checked={ticked}
                onChange={(e) => setTicked(e.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 accent-[#7FE7F2]"
              />
              <span>{DISCLAIMER_TEXT}</span>
            </label>
            <button type="submit" className="btn-primary w-full" disabled={!ticked}>
              Accept and continue
            </button>
          </form>
        </div>
      </section>
    </div>
  );
}
