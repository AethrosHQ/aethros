import manifest from "@/lib/manifest.json";
import { traitsFromSeed, type Layer } from "@/lib/traits";

const names = manifest.names as Record<string, string[]>;

/**
 * A Shade composed client-side from its 1024 px layers, stacked in the same order and with the same
 * derivation as the card and PFP routes. Size it with CSS (width); it stays square.
 */
export function ShadeArt({ seed, tier, className = "", label }: { seed: `0x${string}`; tier: number; className?: string; label: string }) {
  const traits = traitsFromSeed(seed, tier);
  // None variants (and the tier-0 aura) are fully transparent; skip their requests.
  const visible = (manifest.order as Layer[]).filter((layer) => names[layer]?.[traits[layer]] !== "None");
  return (
    <div className={`relative aspect-square overflow-hidden ${className}`} role="img" aria-label={label}>
      {visible.map((layer) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={layer}
          src={`/layers/${layer}/${traits[layer]}.png`}
          alt=""
          width={manifest.size}
          height={manifest.size}
          decoding="async"
          className="absolute inset-0 h-full w-full object-cover"
          draggable={false}
        />
      ))}
    </div>
  );
}
