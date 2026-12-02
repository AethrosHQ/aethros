import manifest from "@/lib/manifest.json";
import { traitsFromSeed, type Traits } from "@/lib/traits";

/** A Shade composed client-side from its layers, exactly as the card route stacks them. */
export function ShadeArt({ seed, tier, className = "", label }: { seed: `0x${string}`; tier: number; className?: string; label: string }) {
  const traits = traitsFromSeed(seed, tier);
  return (
    <div className={`relative aspect-square overflow-hidden ${className}`} role="img" aria-label={label}>
      {(manifest.order as Array<keyof Traits>).map((layer) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={layer}
          src={`/layers/${layer}/${traits[layer]}.png`}
          alt=""
          width={manifest.size}
          height={manifest.size}
          className="pixelated absolute inset-0 h-full w-full"
          draggable={false}
        />
      ))}
    </div>
  );
}
