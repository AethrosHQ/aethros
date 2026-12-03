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

// More curated seeds for the landing page's procession (two rows of preview Shades). Same tail.
export const PROCESSION_SHADES: ReadonlyArray<{ seed: `0x${string}`; tier: number }> = [
  ...SAMPLE_SHADES,
  { seed: `0xf9086a602be54bf4b7${TAIL}`, tier: 3 },
  { seed: `0x9db3058d7282a94a7c${TAIL}`, tier: 1 },
  { seed: `0x011afbcd96facab8d5${TAIL}`, tier: 4 },
  { seed: `0x61666bf16e054022aa${TAIL}`, tier: 0 },
  { seed: `0xae4522c407217e765d${TAIL}`, tier: 2 },
  { seed: `0xd3cbff97dc4e014187${TAIL}`, tier: 1 },
  { seed: `0xf386e3331f39e8cc44${TAIL}`, tier: 3 },
  { seed: `0xd3bd56cb31943b35c9${TAIL}`, tier: 0 },
  { seed: `0x1e8bf8b384d3cc517a${TAIL}`, tier: 2 },
  { seed: `0xec70a1fbc9c66138b9${TAIL}`, tier: 4 },
  { seed: `0x4fdc3ccd686e0252b5${TAIL}`, tier: 1 },
  { seed: `0xa0e72f0a40c77fa391${TAIL}`, tier: 3 },
];
