"use client";
import { useEffect, useId, useState, type ReactNode } from "react";
import { Panel } from "./ui";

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

  useEffect(() => setAccepted(readAccepted()), []);

  if (accepted === null) return <div className="min-h-[420px]" aria-busy="true" />;
  if (accepted) return <>{children}</>;

  return (
    <Panel className="mx-auto max-w-2xl p-6 sm:p-10">
      <p className="label-pixel text-obol-light">Before you summon</p>
      <h2 className="mt-2 text-2xl font-bold sm:text-3xl">Read this first</h2>
      <ul className="mt-5 space-y-2 text-sm leading-relaxed text-mist-muted">
        <li>Every summon is random. Most Shades are Common and hold less HYPE than you paid.</li>
        <li>On average a Shade holds 0.85× the summon price. There is no guaranteed profit.</li>
        <li>Higher tiers can be temporarily unavailable when the Reserve is low; the odds are &ldquo;up to&rdquo;.</li>
        <li>The contracts are unaudited. Only use HYPE you can afford to lose.</li>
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
        <label htmlFor={id} className="flex cursor-pointer items-start gap-3 border border-night-line bg-night-950/60 p-4 text-sm text-mist">
          <input
            id={id}
            type="checkbox"
            checked={ticked}
            onChange={(e) => setTicked(e.target.checked)}
            className="mt-0.5 h-5 w-5 shrink-0 accent-[#d9a23a]"
          />
          <span>{DISCLAIMER_TEXT}</span>
        </label>
        <button type="submit" className="btn-obol self-start" disabled={!ticked}>
          Enter the Urn
        </button>
      </form>
    </Panel>
  );
}
