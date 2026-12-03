"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { network } from "@/lib/chain";
import { DOCS_URL, X_URL } from "@/lib/links";
import { LogoMark } from "./LogoMark";
import { WalletButton } from "./WalletButton";

const NAV: Array<{ href: string; label: string; external?: boolean }> = [
  { href: "/", label: "Explore" },
  { href: "/summon", label: "Summon" },
  { href: "/shades", label: "My Shades" },
  { href: "/harvest", label: "Harvest" },
  { href: "/points", label: "Points" },
  { href: "/collection", label: "Collection" },
  { href: "/roadmap", label: "Roadmap" },
  { href: DOCS_URL, label: "Docs", external: true },
];

function isActive(path: string | null, href: string) {
  if (!path) return false;
  return href === "/" ? path === "/" : path.startsWith(href);
}

function XIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden fill="currentColor">
      <path d="M17.75 3h3.07l-6.7 7.66L22 21h-6.17l-4.83-6.32L5.47 21H2.4l7.17-8.2L2 3h6.33l4.37 5.77L17.75 3Zm-1.08 16.2h1.7L7.4 4.7H5.58l11.09 14.5Z" />
    </svg>
  );
}

function Tabs({ path, mobile }: { path: string | null; mobile?: boolean }) {
  return (
    <>
      {NAV.map((n) => {
        const active = !n.external && isActive(path, n.href);
        const cls = `group relative shrink-0 whitespace-nowrap text-[13.5px] transition-colors ${
          mobile ? "px-3 py-3" : "flex h-14 items-center px-2.5 xl:px-3"
        } ${active ? "text-fg" : "text-fg-muted hover:text-fg"}`;
        const bar = (
          <span
            aria-hidden
            className={`absolute inset-x-2.5 bottom-0 xl:inset-x-3 h-px origin-center transition-transform duration-500 ease-expo ${
              active ? "scale-x-100 bg-accent" : "scale-x-0 bg-fg-faint group-hover:scale-x-100"
            }`}
          />
        );
        return n.external ? (
          <a key={n.href} href={n.href} target="_blank" rel="noopener noreferrer" className={cls}>
            {n.label}
            <span aria-hidden className="ml-1 text-fg-faint">↗</span>
          </a>
        ) : (
          <Link key={n.href} href={n.href} aria-current={active ? "page" : undefined} className={cls}>
            {n.label}
            {bar}
          </Link>
        );
      })}
    </>
  );
}

export function SiteHeader() {
  const path = usePathname();
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-canvas/85 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-page items-center justify-between gap-4 px-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-6 xl:gap-8">
          <Link href="/" className="flex shrink-0 items-center gap-2.5" aria-label="Aethros home">
            <LogoMark className="h-[22px] w-[22px]" />
            <span className="text-[17px] font-semibold tracking-[-0.03em] text-fg">aethros</span>
          </Link>
          <nav aria-label="Main" className="hidden items-center lg:flex">
            <Tabs path={path} />
          </nav>
        </div>
        <div className="flex items-center gap-2 sm:gap-3">
          {network === "anvil" && (
            <span className="hidden rounded border border-line px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.08em] text-fg-muted sm:inline">
              Local fork
            </span>
          )}
          <a
            href={X_URL}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Aethros on X"
            className="hidden h-9 w-9 items-center justify-center rounded-md text-fg-muted transition-colors hover:text-fg sm:flex"
          >
            <XIcon />
          </a>
          <WalletButton />
        </div>
      </div>
      <nav aria-label="Main mobile" className="no-scrollbar flex overflow-x-auto border-t border-line px-1 lg:hidden">
        <Tabs path={path} mobile />
      </nav>
    </header>
  );
}
