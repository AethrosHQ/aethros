import Link from "next/link";
import { DOCS_URL, GITHUB_URL, RANDOMNESS_URL, X_HANDLE, X_URL } from "@/lib/links";

const linkCls = "u-draw self-start text-fg-muted transition-colors hover:text-fg";

export function SiteFooter() {
  return (
    <footer className="relative mt-28">
      <span aria-hidden className="hairline rv-line absolute inset-x-0 top-0" />
      <div className="mx-auto grid max-w-page gap-10 px-4 py-12 sm:px-6 md:grid-cols-[1.4fr_1fr_1fr]">
        <div className="flex flex-col gap-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/wordmark.svg" alt="AETHROS" width={114} height={16} className="h-3.5 w-auto self-start opacity-80 [filter:grayscale(1)_brightness(1.9)]" />
          <p className="max-w-sm text-[13px] leading-relaxed text-fg-faint">
            Shades of fallen traders, summoned back on Elysium. Each one holds real HYPE.
          </p>
          <p className="text-[13px] font-medium text-fg">Unaudited. Use at your own risk.</p>
          <p className="max-w-sm text-xs leading-relaxed text-fg-faint">
            Summons are random. Shades hold 0.85× the price on average; nothing here promises a profit. The sequencer
            can see commit-reveal outcomes before they land.{" "}
            <a className="text-fg-muted underline underline-offset-4 hover:text-fg" href={RANDOMNESS_URL} target="_blank" rel="noopener noreferrer">
              Randomness disclosure
            </a>
          </p>
        </div>
        <nav aria-label="Protocol" className="flex flex-col gap-2.5 text-[13px]">
          <p className="label mb-1">Protocol</p>
          <Link className={linkCls} href="/summon">Summon</Link>
          <Link className={linkCls} href="/shades">My Shades</Link>
          <Link className={linkCls} href="/harvest">Harvest</Link>
          <Link className={linkCls} href="/points">Points</Link>
          <Link className={linkCls} href="/collection">Collection</Link>
          <Link className={linkCls} href="/roadmap">Roadmap</Link>
        </nav>
        <nav aria-label="Resources" className="flex flex-col gap-2.5 text-[13px]">
          <p className="label mb-1">Resources</p>
          <a className={linkCls} href={DOCS_URL} target="_blank" rel="noopener noreferrer">Docs</a>
          <a className={linkCls} href={GITHUB_URL} target="_blank" rel="noopener noreferrer">GitHub · MIT</a>
          <a className={linkCls} href={X_URL} target="_blank" rel="noopener noreferrer">X · {X_HANDLE}</a>
        </nav>
      </div>
    </footer>
  );
}
