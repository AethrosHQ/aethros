// Validates the Shade layers against art/manifest.json.
//
//   node art/check-layers.mjs
//
// Asserts:
//   - manifest size, order, counts, names and rules match the expected spec
//   - every variant exists as web/public/layers/<layer>/<n>.png and art/svg/<layer>/<n>.svg
//   - no stale layer folders or extra variant files remain
//   - each PNG is exactly 1024x1024 RGBA
//   - backgrounds are fully opaque
//   - aura/0 (tier 0) is fully transparent
//   - every other layer has transparency and is not empty (None variants excepted)
// Exits non-zero with a list of failures if anything is off.

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const ART_DIR = dirname(fileURLToPath(import.meta.url));
const ROOT = join(ART_DIR, "..");
const LAYER_DIR = join(ROOT, "web", "public", "layers");
const SVG_DIR = join(ART_DIR, "svg");
const MANIFEST = join(ART_DIR, "manifest.json");

const SIZE = 1024;
const EXPECTED_ORDER = ["background", "aura", "shroud", "eyes", "obol", "head", "neck", "item"];
const EXPECTED_COUNTS = { background: 9, aura: 5, shroud: 8, eyes: 10, obol: 5, head: 11, neck: 9, item: 7 };
const EXPECTED_RULES = {
  auraIndexEqualsTier: true,
  obolIndexEqualsTier: true,
  background: {
    aetherIndex: 8,
    aetherMinTier: 4,
    rareScenes: [
      { index: 6, bps: 300 },
      { index: 7, bps: 300 },
    ],
    flatIndices: [0, 1, 2, 3, 4, 5],
  },
  shroud: { gildedIndex: 7, gildedMinTier: 3, fallbackIndex: 0 },
  noneIndex: { head: 0, neck: 0, item: 0 },
  itemNoneWeightBps: 4000,
  accessoryCap: { layers: ["head", "neck", "item"], max: 2, dropOrder: ["neck", "item", "head"] },
};
// variants that are intentionally empty
const EMPTY = new Set(["aura/0", "head/0", "neck/0", "item/0"]);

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

function checkManifest(m) {
  if (m.size !== SIZE) fail(`manifest.size is ${m.size}, expected ${SIZE}`);
  if (JSON.stringify(m.order) !== JSON.stringify(EXPECTED_ORDER)) {
    fail(`manifest.order is ${JSON.stringify(m.order)}, expected ${JSON.stringify(EXPECTED_ORDER)}`);
  }
  for (const key of ["counts", "names"]) {
    const keys = Object.keys(m[key] ?? {});
    if (JSON.stringify(keys) !== JSON.stringify(EXPECTED_ORDER)) {
      fail(`manifest.${key} keys are ${JSON.stringify(keys)}, expected the order ${JSON.stringify(EXPECTED_ORDER)}`);
    }
  }
  for (const [layer, count] of Object.entries(EXPECTED_COUNTS)) {
    if (m.counts?.[layer] !== count) fail(`manifest.counts.${layer} is ${m.counts?.[layer]}, expected ${count}`);
    const names = m.names?.[layer];
    if (!Array.isArray(names) || names.length !== count) fail(`manifest.names.${layer} must list ${count} names`);
    else if (names.some((n) => typeof n !== "string" || n.trim() === "")) fail(`manifest.names.${layer} has an empty name`);
    else if (new Set(names).size !== names.length) fail(`manifest.names.${layer} has duplicate names`);
  }
  if (JSON.stringify(m.rules) !== JSON.stringify(EXPECTED_RULES)) {
    fail(`manifest.rules is ${JSON.stringify(m.rules)}, expected ${JSON.stringify(EXPECTED_RULES)}`);
  }
  for (const layer of ["aura", "head", "neck", "item"]) {
    if (m.names?.[layer]?.[0] !== "None") fail(`${layer} 0 must be "None"`);
  }
  if (m.names?.background?.[8] !== "Aether") fail(`background 8 must be "Aether"`);
  if (m.names?.shroud?.[7] !== "Gilded") fail(`shroud 7 must be "Gilded"`);
}

function checkStale(dir, label, ext) {
  if (!existsSync(dir)) {
    fail(`${label}: missing`);
    return;
  }
  for (const entry of readdirSync(dir)) {
    if (!(entry in EXPECTED_COUNTS)) {
      fail(`${label}/${entry}: stale folder (not in the manifest)`);
      continue;
    }
    const allowed = new Set(Array.from({ length: EXPECTED_COUNTS[entry] }, (_, i) => `${i}.${ext}`));
    for (const file of readdirSync(join(dir, entry))) {
      if (!allowed.has(file)) fail(`${label}/${entry}/${file}: unexpected file`);
    }
  }
}

async function checkFile(layer, index) {
  const rel = `web/public/layers/${layer}/${index}.png`;
  const file = join(LAYER_DIR, layer, `${index}.png`);
  if (!existsSync(join(SVG_DIR, layer, `${index}.svg`))) fail(`art/svg/${layer}/${index}.svg: missing`);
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
  if (meta.width !== SIZE || meta.height !== SIZE) fail(`${rel}: ${meta.width}x${meta.height}, expected ${SIZE}x${SIZE}`);
  if (meta.channels !== 4 || !meta.hasAlpha) {
    fail(`${rel}: ${meta.channels} channels (alpha: ${meta.hasAlpha}), expected RGBA`);
    return;
  }

  const { data } = await sharp(file).raw().toBuffer({ resolveWithObject: true });
  let opaque = 0;
  let transparent = 0;
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] === 255) opaque++;
    else if (data[i] === 0) transparent++;
  }
  const total = data.length / 4;
  const key = `${layer}/${index}`;

  if (layer === "background") {
    if (opaque !== total) fail(`${rel}: background has ${total - opaque} non-opaque pixels`);
    return;
  }
  if (transparent === 0) fail(`${rel}: no transparent pixels`);
  if (EMPTY.has(key)) {
    if (transparent !== total) fail(`${rel}: ${key} must be fully transparent (${total - transparent} visible pixels)`);
  } else if (transparent === total) {
    fail(`${rel}: layer is empty`);
  }
}

async function main() {
  const manifest = loadManifest();
  if (manifest) checkManifest(manifest);
  checkStale(LAYER_DIR, "web/public/layers", "png");
  checkStale(SVG_DIR, "art/svg", "svg");

  let files = 0;
  for (const [layer, count] of Object.entries(EXPECTED_COUNTS)) {
    for (let i = 0; i < count; i++) {
      await checkFile(layer, i);
      files++;
    }
  }

  if (failures.length > 0) {
    console.error(`FAIL: ${failures.length} problem(s) across ${files} expected layer files`);
    for (const f of failures.slice(0, 60)) console.error(`  - ${f}`);
    if (failures.length > 60) console.error(`  ... and ${failures.length - 60} more`);
    process.exit(1);
  }
  console.log(
    `PASS: ${files} layer files across ${EXPECTED_ORDER.length} layers are ${SIZE}x${SIZE} RGBA, have SVG sources and match the manifest`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
