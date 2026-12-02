import Link from "next/link";

export function SiteFooter() {
  return (
    <footer className="mt-24 border-t border-night-line/70 bg-abyss/60">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-10 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div className="flex flex-col gap-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/wordmark.svg" alt="AETHROS" width={118} height={16} className="h-4 w-auto self-start opacity-80" />
          <p className="text-sm font-semibold text-obol-light">Unaudited. Use at your own risk.</p>
          <p className="max-w-md text-xs text-mist-faint">
            Summons are random. Shades hold 0.85× the price on average; nothing here promises a profit.
            The sequencer can see commit-reveal outcomes before they land.
          </p>
        </div>
        <nav aria-label="Links" className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
          <Link className="text-mist-muted hover:text-mist" href="/collection">
            Collection
          </Link>
          <a className="text-mist-muted hover:text-mist" href="https://github.com/AethrosHQ/aethros" rel="noopener noreferrer" target="_blank">
            GitHub
          </a>
          <a className="text-mist-muted hover:text-mist" href="https://x.com/aethros" rel="noopener noreferrer" target="_blank">
            X / @aethros
          </a>
        </nav>
      </div>
    </footer>
  );
}
