// Validates the Shade layer PNGs against art/manifest.json.
//
//   node art/check-layers.mjs
//
// Asserts, for every layer listed in the manifest:
//   - the declared number of variants exists as web/public/layers/<layer>/<n>.png
//   - one trait name per variant, counts/names keyed in compositing order
//   - the trait rules (aura = tier, gold body tier gate, obol mouth)
//   - each PNG is exactly size x size, RGBA (4 channels)
//   - backgrounds are fully opaque
//   - aura/0 (tier 0) is fully transparent
//   - every non-background layer has at least some transparent pixels
// Exits non-zero with a list of failures if anything is off.

import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const ART_DIR = dirname(fileURLToPath(import.meta.url));
const ROOT = join(ART_DIR, "..");
const LAYER_DIR = join(ROOT, "web", "public", "layers");
const MANIFEST = join(ART_DIR, "manifest.json");

const EXPECTED_COUNTS = {
  background: 6,
  body: 5,
  outfit: 6,
  head: 6,
  eyes: 5,
  mouth: 5,
  item: 6,
  aura: 5,
};
const EXPECTED_ORDER = ["background", "aura", "body", "outfit", "eyes", "mouth", "head", "item"];
const EXPECTED_RULES = {
  auraIndexEqualsTier: true,
  auraNoneIndex: 0,
  goldBody: { layer: "body", index: 3, minTier: 3, fallbackIndex: 0 },
  obol: { layer: "mouth", index: 0 },
};

const failures = [];
const fail = (msg) => failures.push(msg);

function loadManifest() {
  if (!existsSync(MANIFEST)) {
    fail("missing art/manifest.json");
    return null;
  }
  try {
    return JSON.parse(readFileSync(MANIFEST, "utf8"));
  } catch (err) {
    fail(`manifest.json is not valid JSON: ${err.message}`);
    return null;
  }
}

async function checkFile(layer, index, size) {
  const rel = `web/public/layers/${layer}/${index}.png`;
  const file = join(LAYER_DIR, layer, `${index}.png`);
  if (!existsSync(file)) {
    fail(`${rel}: missing`);
    return;
  }
  let meta;
  try {
    meta = await sharp(file).metadata();
  } catch (err) {
    fail(`${rel}: unreadable (${err.message})`);
    return;
  }
  if (meta.format !== "png") fail(`${rel}: format is ${meta.format}, expected png`);
  if (meta.width !== size || meta.height !== size) {
    fail(`${rel}: ${meta.width}x${meta.height}, expected ${size}x${size}`);
  }
  if (meta.channels !== 4 || !meta.hasAlpha) {
    fail(`${rel}: ${meta.channels} channels (alpha: ${meta.hasAlpha}), expected RGBA`);
    return;
  }

  const { data } = await sharp(file).raw().toBuffer({ resolveWithObject: true });
  let opaque = 0;
  let transparent = 0;
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] === 255) opaque++;
    if (data[i] === 0) transparent++;
  }
  const total = data.length / 4;

  if (layer === "background" && opaque !== total) {
    fail(`${rel}: background has ${total - opaque} non-opaque pixels`);
  }
  if (layer === "aura" && index === 0 && transparent !== total) {
    fail(`${rel}: aura 0 must be fully transparent (${total - transparent} visible pixels)`);
  }
  if (layer !== "background" && transparent === 0) {
    fail(`${rel}: no transparent pixels`);
  }
  if (layer !== "background" && !(layer === "aura" && index === 0) && transparent === total) {
    fail(`${rel}: layer is empty`);
  }
}

async function main() {
  const manifest = loadManifest();
  if (manifest) {
    if (manifest.size !== 48) fail(`manifest.size is ${manifest.size}, expected 48`);
    if (JSON.stringify(manifest.order) !== JSON.stringify(EXPECTED_ORDER)) {
      fail(`manifest.order is ${JSON.stringify(manifest.order)}, expected ${JSON.stringify(EXPECTED_ORDER)}`);
    }
    for (const [layer, count] of Object.entries(EXPECTED_COUNTS)) {
      if (manifest.counts?.[layer] !== count) {
        fail(`manifest.counts.${layer} is ${manifest.counts?.[layer]}, expected ${count}`);
      }
      const names = manifest.names?.[layer];
      if (!Array.isArray(names) || names.length !== count) {
        fail(`manifest.names.${layer} must list ${count} names`);
      } else if (names.some((n) => typeof n !== "string" || n.trim() === "")) {
        fail(`manifest.names.${layer} has an empty name`);
      }
    }
    for (const key of ["counts", "names"]) {
      const keys = Object.keys(manifest[key] ?? {});
      if (JSON.stringify(keys) !== JSON.stringify(EXPECTED_ORDER)) {
        fail(`manifest.${key} keys are ${JSON.stringify(keys)}, expected the order ${JSON.stringify(EXPECTED_ORDER)}`);
      }
    }
    if (manifest.rules === undefined) {
      fail("manifest.rules is missing");
    } else if (JSON.stringify(manifest.rules) !== JSON.stringify(EXPECTED_RULES)) {
      fail(`manifest.rules is ${JSON.stringify(manifest.rules)}, expected ${JSON.stringify(EXPECTED_RULES)}`);
    }
    if (manifest.names?.mouth?.[0] !== "Obol Coin") fail(`mouth 0 must be "Obol Coin"`);
    if (manifest.names?.aura?.[0] !== "None") fail(`aura 0 must be "None"`);
    if (manifest.names?.body?.[3] !== "Gold") fail(`body 3 must be "Gold"`);
  }

  const size = 48;
  let files = 0;
  for (const [layer, count] of Object.entries(EXPECTED_COUNTS)) {
    for (let i = 0; i < count; i++) {
      await checkFile(layer, i, size);
      files++;
    }
  }

  if (failures.length > 0) {
    console.error(`FAIL: ${failures.length} problem(s) across ${files} expected layer files`);
    for (const f of failures.slice(0, 60)) console.error(`  - ${f}`);
    if (failures.length > 60) console.error(`  ... and ${failures.length - 60} more`);
    process.exit(1);
  }
  console.log(`PASS: ${files} layer files across ${Object.keys(EXPECTED_COUNTS).length} layers are ${size}x${size} RGBA and match the manifest`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
