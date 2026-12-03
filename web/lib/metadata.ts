import manifest from "./manifest.json";
import type { Traits } from "./traits";

export type Attribute = { trait_type: string; value: string | number; display_type?: "number" };

// Attributes follow the layers; the aura is not listed because it always equals the tier.
const LISTED = ["background", "shroud", "eyes", "obol", "head", "neck", "item"] as const;
const names = manifest.names as Record<string, string[]>;

/**
 * OpenSea-style attributes for a Shade: Tier, then one per listed layer (None skipped), then the
 * value in HYPE and the harvest count as numbers.
 */
export function shadeAttributes(shade: { tierName: string; traits: Traits; value: string; harvests: number }): Attribute[] {
  const out: Attribute[] = [{ trait_type: "Tier", value: shade.tierName }];
  for (const layer of LISTED) {
    const name = names[layer]?.[shade.traits[layer]];
    if (!name || name === "None") continue;
    out.push({ trait_type: layer[0].toUpperCase() + layer.slice(1), value: name });
  }
  out.push({ trait_type: "Value (HYPE)", display_type: "number", value: Number(shade.value) });
  out.push({ trait_type: "Harvested", display_type: "number", value: shade.harvests });
  return out;
}
