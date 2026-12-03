// Curated seeds so the hero and the social image show the same Shades before launch, derived and
// composed exactly like minted ones. Bytes 0-8 pick the traits (see lib/traits.ts).
const TAIL = "de0b10e3a92f9c6a14ffe08a3cc2b81e7f80bff6ff0b10";

export const SAMPLE_SHADES: ReadonlyArray<{ seed: `0x${string}`; tier: number }> = [
  { seed: `0x0305040a00ffff015a${TAIL}`, tier: 2 }, // Epic       Ichor, Toga, Laser, Bull Horns, Lyre
  { seed: `0x21000601060000005a${TAIL}`, tier: 4 }, // Mythic     Aether, Linen, Diamond, Laurel, Owl Pendant
  { seed: `0x0107020800ffff05c8${TAIL}`, tier: 3 }, // Legendary  Temple, Gilded, Green Candle, Hermes Wings, Hourglass
  { seed: `0x0601000a0400000010${TAIL}`, tier: 0 }, // Common     Styx, Burial Wrap, Hollow, Bull Horns, Wax Seal
  { seed: `0x0805080500ffff0310${TAIL}`, tier: 1 }, // Rare       Lethe, Toga, Charts, Headset, Labrys
  { seed: `0x050302090600000010${TAIL}`, tier: 2 }, // Epic       Elysium, Hoplite Cloak, Green Candle, Wolf Pelt, Owl Pendant
];
