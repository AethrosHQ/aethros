"use client";
import { useState } from "react";

export function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="link-action"
      aria-label={`Copy ${label} address`}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setCopied(true);
          setTimeout(() => setCopied(false), 1600);
        } catch {
          // clipboard blocked: nothing to do, the address is visible
        }
      }}
    >
      {copied ? (
        <span className="inline-flex items-center gap-1.5 text-up" role="status">
          <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden fill="none" className="copy-check pop-in">
            <path d="M2 6.4 4.8 9 10 3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span className="hidden sm:inline">copied</span>
        </span>
      ) : (
        <span className="inline-flex items-center gap-1.5">
          <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.2">
            <rect x="3.5" y="3.5" width="7" height="7" rx="1" />
            <path d="M8.5 3.5V2a.5.5 0 0 0-.5-.5H2a.5.5 0 0 0-.5.5v6a.5.5 0 0 0 .5.5h1.5" />
          </svg>
          <span className="hidden sm:inline">copy</span>
        </span>
      )}
    </button>
  );
}
