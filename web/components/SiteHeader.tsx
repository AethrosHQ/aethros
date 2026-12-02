"use client";
import { ConnectButton } from "@rainbow-me/rainbowkit";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { network } from "@/lib/chain";

const NAV = [
  { href: "/summon", label: "Summon" },
  { href: "/shades", label: "My Shades" },
  { href: "/harvest", label: "Harvest" },
  { href: "/collection", label: "Collection" },
];

export function SiteHeader() {
  const path = usePathname();
  return (
    <header className="sticky top-0 z-40 border-b border-night-line/70 bg-abyss/80 backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <Link href="/" className="flex items-center gap-3" aria-label="AETHROS home">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/logo.svg" alt="" width={32} height={32} className="h-8 w-8" />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/wordmark.svg" alt="AETHROS" width={118} height={16} className="hidden h-4 w-auto sm:block" />
        </Link>
        <nav aria-label="Main" className="hidden items-center gap-1 md:flex">
          {NAV.map((n) => {
            const active = path?.startsWith(n.href);
            return (
              <Link
                key={n.href}
                href={n.href}
                aria-current={active ? "page" : undefined}
                className={`px-3 py-2 font-display text-[13px] font-semibold uppercase tracking-[0.14em] transition ${
                  active ? "text-obol-light" : "text-mist-muted hover:text-mist"
                }`}
              >
                {n.label}
              </Link>
            );
          })}
        </nav>
        <div className="flex items-center gap-3">
          {network === "anvil" && <span className="label-pixel hidden text-obol-light sm:inline">Local fork</span>}
          <ConnectButton showBalance={false} chainStatus="icon" accountStatus={{ smallScreen: "avatar", largeScreen: "address" }} />
        </div>
      </div>
      <nav aria-label="Main mobile" className="flex gap-1 overflow-x-auto border-t border-night-line/60 px-2 md:hidden">
        {NAV.map((n) => {
          const active = path?.startsWith(n.href);
          return (
            <Link
              key={n.href}
              href={n.href}
              aria-current={active ? "page" : undefined}
              className={`shrink-0 px-3 py-2.5 font-display text-[12px] font-semibold uppercase tracking-[0.12em] ${
                active ? "text-obol-light" : "text-mist-muted"
              }`}
            >
              {n.label}
            </Link>
          );
        })}
      </nav>
    </header>
  );
}
