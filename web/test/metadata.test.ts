import { describe, expect, it } from "vitest";
import { shadeAttributes } from "../lib/metadata";
import type { Traits } from "../lib/traits";

const base: Traits = { background: 8, aura: 4, shroud: 7, eyes: 6, obol: 4, head: 1, neck: 0, item: 0 };

describe("shadeAttributes", () => {
  it("lists Tier, the named layers, Value and Harvested", () => {
    expect(shadeAttributes({ tierName: "Mythic", traits: { ...base, neck: 6, item: 2 }, value: "9.3468", harvests: 3 })).toEqual([
      { trait_type: "Tier", value: "Mythic" },
      { trait_type: "Background", value: "Aether" },
      { trait_type: "Shroud", value: "Gilded" },
      { trait_type: "Eyes", value: "Diamond" },
      { trait_type: "Obol", value: "Radiant Aether Coin" },
      { trait_type: "Head", value: "Laurel" },
      { trait_type: "Neck", value: "Owl Pendant" },
      { trait_type: "Item", value: "Lyre" },
      { trait_type: "Value (HYPE)", display_type: "number", value: 9.3468 },
      { trait_type: "Harvested", display_type: "number", value: 3 },
    ]);
  });

  it("skips None and never lists the aura", () => {
    const attrs = shadeAttributes({ tierName: "Common", traits: { ...base, aura: 0, obol: 0, head: 0 }, value: "0.5", harvests: 0 });
    const types = attrs.map((a) => a.trait_type);
    expect(types).not.toContain("Aura");
    expect(types).not.toContain("Head");
    expect(types).not.toContain("Neck");
    expect(types).not.toContain("Item");
    expect(attrs.some((a) => a.value === "None")).toBe(false);
    expect(types).toEqual(["Tier", "Background", "Shroud", "Eyes", "Obol", "Value (HYPE)", "Harvested"]);
  });

  it("keeps Value and Harvested numeric", () => {
    const attrs = shadeAttributes({ tierName: "Rare", traits: base, value: "0.8", harvests: 12 });
    expect(attrs.at(-2)).toEqual({ trait_type: "Value (HYPE)", display_type: "number", value: 0.8 });
    expect(attrs.at(-1)).toEqual({ trait_type: "Harvested", display_type: "number", value: 12 });
  });
});
