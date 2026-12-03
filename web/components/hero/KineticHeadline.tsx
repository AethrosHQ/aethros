import type { ReactNode } from "react";

/** A headline segment: plain sans words, or the one serif italic word (`em`). */
export type Segment = { text: string; em?: boolean };

/**
 * The hero headline, split on the server into words and characters so the reveal needs no JS and
 * causes no layout shift. Each word is a mask; its characters rise from below, sharpening from a
 * blur, staggered by character and line (CSS, see motion.css). The serif word rises as one unit
 * and carries the light sweep. Screen readers get the plain sentence.
 */
export function KineticHeadline({ lines, className = "" }: { lines: Segment[][]; className?: string }) {
  const plain = lines.map((l) => l.map((s) => s.text).join("")).join(" ");
  const out: ReactNode[] = [];
  lines.forEach((line, li) => {
    let i = 0;
    const words: ReactNode[] = [];
    line.forEach((seg, si) => {
      seg.text.split(/(\s+)/).forEach((w, wi) => {
        if (!w) return;
        if (/^\s+$/.test(w)) {
          words.push(" ");
          return;
        }
        const key = `${li}-${si}-${wi}`;
        if (seg.em) {
          words.push(
            <span key={key} className="kt-word">
              <span className="kt-unit" style={{ ["--i" as string]: i, ["--l" as string]: li }}>
                <span className="em em-sweep">{w}</span>
              </span>
            </span>,
          );
          i += w.length;
          return;
        }
        words.push(
          <span key={key} className="kt-word">
            {Array.from(w).map((c, ci) => (
              <span key={ci} className="kt-char" style={{ ["--i" as string]: i++, ["--l" as string]: li }}>
                {c}
              </span>
            ))}
          </span>,
        );
      });
    });
    out.push(
      <span key={li} className="block">
        {words}
      </span>,
    );
  });
  return (
    <h1 className={className}>
      <span className="sr-only">{plain}</span>
      <span aria-hidden>{out}</span>
    </h1>
  );
}
