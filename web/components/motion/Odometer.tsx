"use client";
import { useEffect, useState } from "react";

const DIGITS = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"];

/**
 * Rolling digits: every digit is a column of 0–9 that slides to its value, so a changing number
 * rolls like an odometer. Non-digits render as-is. Columns are keyed from the right, so the units
 * column stays the units column as the number grows. Screen readers get the plain value.
 */
export function Odometer({ value }: { value: string }) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const r = requestAnimationFrame(() => setShown(true));
    return () => cancelAnimationFrame(r);
  }, []);
  const chars = Array.from(value);
  return (
    <span className="odo">
      <span className="sr-only">{value}</span>
      <span aria-hidden className="inline-flex">
        {chars.map((c, i) => {
          const k = chars.length - i;
          if (c < "0" || c > "9") return <span key={`c${k}${c}`}>{c}</span>;
          return (
            <span key={`d${k}`} className="odo-col">
              <span className="odo-strip" style={{ transform: `translateY(${shown ? -Number(c) * 1.2 : 0}em)` }}>
                {DIGITS.map((d) => (
                  <span key={d}>{d}</span>
                ))}
              </span>
            </span>
          );
        })}
      </span>
    </span>
  );
}
