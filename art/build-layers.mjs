// Deterministic builder for the AETHROS "Porcelain Shades" layers.
//
//   node art/build-layers.mjs
//
// Every layer is a hand-authored vector drawing on a shared 1024x1024 canvas:
// path data, a fixed palette, one ink outline weight and flat cel shading
// (one shadow tone per material, a cyan rim light from above). The SVG
// sources are written to art/svg/<layer>/<n>.svg and rasterised with sharp to
// web/public/layers/<layer>/<n>.png (1024x1024 RGBA). There is no randomness
// and no clock input, so running this twice produces byte-identical files.
//
// Layers composite in manifest order:
//   background, aura, shroud, eyes, obol, head, neck, item
// All character layers share the ANCHORS below and the same tilt, so any
// combination lines up.

import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const ART_DIR = dirname(fileURLToPath(import.meta.url));
const ROOT = join(ART_DIR, "..");
const SVG_DIR = join(ART_DIR, "svg");
const PNG_DIR = join(ROOT, "web", "public", "layers");
const SIZE = 1024;

// ---------------------------------------------------------------------------
// Palette
// ---------------------------------------------------------------------------

const C = {
  ink: "#0B1020",
  navy: "#141B34",
  slate: "#2A3352",
  por: "#E9F1F2",
  porSh: "#A9C6CC",
  teal: "#3CC2B8",
  tealD: "#1E7F80",
  gold: "#E3A92F",
  goldSh: "#9C6A14",
  goldHi: "#FFE08A",
  aether: "#BFF6FF",
  aetherHi: "#F7FEFF",
  red: "#E0473C",
  // tier colours
  tCommon: "#8A93A6",
  tRare: "#3CC2B8",
  tEpic: "#9B6BFF",
  tLegendary: "#E3A92F",
  tMythic: "#BFF6FF",
  // supporting materials (each has exactly one shadow tone)
  violet: "#9B6BFF",
  violetHi: "#D4C2FF",
  crimson: "#B23A44",
  crimsonSh: "#74212C",
  bronze: "#C98450",
  bronzeSh: "#80472A",
  bronzeHi: "#F2BE8E",
  silver: "#CCD6DF",
  silverSh: "#7D8A99",
  silverHi: "#F7FAFC",
  electrum: "#D8D27C",
  electrumSh: "#8A8634",
  electrumHi: "#F6F2C2",
  iron: "#6C7589",
  ironSh: "#434B5E",
  wood: "#B57E4F",
  woodSh: "#714A2C",
  terra: "#C86C42",
  terraSh: "#863F24",
  paper: "#EBDDB8",
  paperSh: "#B8A47A",
  leaf: "#6FAE86",
  leafSh: "#3D7759",
  olive: "#B4C8A4",
  oliveSh: "#7D987F",
  oliveFruit: "#4A3E68",
  fur: "#8E96A8",
  furSh: "#5C6377",
  ivory: "#EEE4CB",
  ivorySh: "#B8A57E",
  cobalt: "#3563D6",
  cobaltSh: "#1E3E92",
  candleG: "#46D584",
  candleGHi: "#D2FFE4",
  candleR: "#F0544A",
  candleRHi: "#FFD0C9",
  pome: "#CC3D52",
  pomeSh: "#87213A",
  wax: "#B9343E",
  waxSh: "#771F2A",
  petal: "#F4ECEF",
  petalSh: "#C9AEB9",
  petalHeart: "#E58AA2",
};

// ---------------------------------------------------------------------------
// Shared anchors (local character frame, before the tilt is applied)
// ---------------------------------------------------------------------------

const ANCHORS = {
  hood: { cx: 512, cy: 410, rx: 244, ry: 242 }, // dome of the hood, top at y 168
  face: { cx: 512, cy: 452, w: 304, h: 260 }, // dark void opening
  eyes: { y: 432, left: 450, right: 574 },
  coin: { x: 512, y: 545, r: 50 },
  chest: { y0: 600, y1: 700, cord: "M404 590C444 628 490 664 512 672C534 664 580 628 620 590" },
  item: { x: 712, y: 712 },
  tail: { x: 874, y: 950 },
  tilt: -4, // degrees; the whole figure leans as it drifts upward
  scale: 1.06, // local frame -> canvas, so the Shade fills an avatar crop
  dropY: 12, // and sits a little low, leaving headroom for crests and horns
  pivot: [512, 560],
};

const LW = 12; // the ink outline
const LD = 8; // interior detail lines and small parts

// ---------------------------------------------------------------------------
// SVG helpers
// ---------------------------------------------------------------------------

const f = (n) => Math.round(n * 10) / 10;
const pt = (p) => `${f(p[0])} ${f(p[1])}`;

const circ = (cx, cy, r) =>
  `M${f(cx - r)} ${f(cy)}a${f(r)} ${f(r)} 0 1 0 ${f(2 * r)} 0a${f(r)} ${f(r)} 0 1 0 ${f(-2 * r)} 0Z`;
const ell = (cx, cy, rx, ry) =>
  `M${f(cx - rx)} ${f(cy)}a${f(rx)} ${f(ry)} 0 1 0 ${f(2 * rx)} 0a${f(rx)} ${f(ry)} 0 1 0 ${f(-2 * rx)} 0Z`;
const rrect = (x, y, w, h, r) =>
  `M${f(x + r)} ${f(y)}H${f(x + w - r)}A${r} ${r} 0 0 1 ${f(x + w)} ${f(y + r)}V${f(y + h - r)}A${r} ${r} 0 0 1 ${f(x + w - r)} ${f(y + h)}H${f(x + r)}A${r} ${r} 0 0 1 ${f(x)} ${f(y + h - r)}V${f(y + r)}A${r} ${r} 0 0 1 ${f(x + r)} ${f(y)}Z`;
const poly = (pts) => `M${pts.map(pt).join("L")}Z`;
const polyline = (pts) => `M${pts.map(pt).join("L")}`;

const ink = (w = LW, color = C.ink) =>
  `fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"`;
const P = (d, fill, extra = "") => `<path d="${d}" fill="${fill}"${extra}/>`;
const S = (d, w = LD, color = C.ink, extra = "") => `<path d="${d}" ${ink(w, color)}${extra}/>`;
const G = (tf, body) => `<g transform="${tf}">${body}</g>`;
const op = (a) => ` opacity="${a}"`;

/** One SVG document with its own clip-path registry. */
class Doc {
  constructor() {
    this.defs = [];
    this.n = 0;
  }
  clip(d, tf) {
    const id = `k${++this.n}`;
    this.defs.push(`<clipPath id="${id}"><path d="${d}"${tf ? ` transform="${tf}"` : ""}/></clipPath>`);
    return id;
  }
  render(body) {
    const defs = this.defs.length ? `<defs>${this.defs.join("")}</defs>` : "";
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}" viewBox="0 0 ${SIZE} ${SIZE}">${defs}${body}</svg>\n`;
  }
}

/**
 * A cel-shaded shape: base colour, one shadow tone on the edges facing away
 * from the light (the shape shifted by `shadeOff` stays lit), an optional
 * cyan rim on the edges facing the light, interior extras clipped to the
 * shape, then the ink outline.
 */
function cel(doc, d, o = {}) {
  const { base, shade = null, rim = null, rimOff = 16, shadeOff = [0, -22], lw = LW, extra = "", over = "" } = o;
  const k = doc.clip(d);
  let out = `<g clip-path="url(#${k})">`;
  if (rim) {
    out += P(d, rim);
    out += `<g clip-path="url(#${doc.clip(d, `translate(0 ${rimOff})`)})">`;
  }
  if (shade) out += P(d, shade) + P(d, base, ` transform="translate(${shadeOff[0]} ${shadeOff[1]})"`);
  else out += P(d, base);
  if (rim) out += `</g>`;
  out += extra + `</g>`;
  if (lw) out += S(d, lw);
  return out + over;
}

/** Wraps character layers in the shared tilt. */
const frame = (body) => {
  const [px, py] = ANCHORS.pivot;
  return G(`translate(${px} ${py + ANCHORS.dropY}) rotate(${ANCHORS.tilt}) scale(${ANCHORS.scale}) translate(${-px} ${-py})`, body);
};

/** Point on the hood dome at height y (left or right edge). */
function hoodX(y) {
  const { cx, cy, rx, ry } = ANCHORS.hood;
  const t = Math.min(1, Math.abs(cy - y) / ry);
  return [cx - rx * Math.sqrt(1 - t * t), cx + rx * Math.sqrt(1 - t * t)];
}

/** Quadratic bezier sample with tangent angle (degrees). */
function qAt(p0, p1, p2, t) {
  const u = 1 - t;
  const x = u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0];
  const y = u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1];
  const dx = 2 * u * (p1[0] - p0[0]) + 2 * t * (p2[0] - p1[0]);
  const dy = 2 * u * (p1[1] - p0[1]) + 2 * t * (p2[1] - p1[1]);
  return { x, y, a: (Math.atan2(dy, dx) * 180) / Math.PI };
}

/** A leaf pointing along +x from its base, `len` long and `wid` wide. */
const leafPath = (len, wid) =>
  `M0 0C${f(len * 0.28)} ${f(-wid * 0.62)} ${f(len * 0.72)} ${f(-wid * 0.55)} ${f(len)} 0C${f(len * 0.72)} ${f(wid * 0.55)} ${f(len * 0.28)} ${f(wid * 0.62)} 0 0Z`;
const leafShade = (len, wid) =>
  `M0 0C${f(len * 0.28)} ${f(wid * 0.62)} ${f(len * 0.72)} ${f(wid * 0.55)} ${f(len)} 0Z`;

function leaf(x, y, a, len, wid, fill, shade, lw = LD) {
  return G(
    `translate(${f(x)} ${f(y)}) rotate(${f(a)})`,
    P(leafPath(len, wid), fill) + P(leafShade(len, wid), shade) + S(leafPath(len, wid), lw),
  );
}

/** Four-point sparkle. */
function sparkle(x, y, r, fill) {
  const k = r * 0.22;
  return P(
    `M${f(x)} ${f(y - r)}Q${f(x + k)} ${f(y - k)} ${f(x + r)} ${f(y)}Q${f(x + k)} ${f(y + k)} ${f(x)} ${f(y + r)}Q${f(x - k)} ${f(y + k)} ${f(x - r)} ${f(y)}Q${f(x - k)} ${f(y - k)} ${f(x)} ${f(y - r)}Z`,
    fill,
  );
}

// ---------------------------------------------------------------------------
// The Shade: silhouette, face void, hood lining
// ---------------------------------------------------------------------------

// Hooded burial shroud: a round dome flowing into a draped body with no
// shoulders, ending in torn cloth tongues and a wisp tail to the lower right.
const SIL =
  "M268 410A244 242 0 0 1 756 410" +
  "C758 530 742 630 752 712" +
  "C762 792 804 852 850 892" +
  "C874 912 884 932 874 950" +
  "C840 950 774 930 706 908" +
  "C702 928 682 944 652 950" +
  "C656 922 642 898 614 884" +
  "C600 906 572 920 536 922" +
  "C540 894 530 874 508 862" +
  "C488 878 460 886 430 884" +
  "C438 862 424 846 404 836" +
  "C332 792 280 702 272 590" +
  "C268 530 266 470 268 410Z";

const VOID = "M512 322C604 322 664 384 664 452C664 524 600 582 512 582C424 582 360 524 360 452C360 384 420 322 512 322Z";
// inner surface of the hood, seen as a crescent above and left of the void
const LINING = "M500 284C612 282 672 366 668 450C664 526 600 584 512 584C414 584 334 524 330 440C326 360 392 286 500 284Z";

// the hood's lower hem, sweeping under the face like a cowl
const COLLAR = "M262 540C318 690 706 690 766 530";
const COLLAR_SHADE = "M262 540C318 690 706 690 766 530L766 566C706 724 318 724 262 576Z";
// shadow side of the drape (light from above-left)
const SIDE_SHADE = "M712 560C724 640 708 720 724 790C740 856 800 900 880 930L960 980L1000 980L1000 380L740 380Z";
// folds fall from the hem and converge toward the tail
const FOLDS = ["M398 668C384 730 392 790 424 846", "M594 674C600 744 624 810 676 880", "M728 790C752 844 800 884 852 910"];
const FOLD_SHADE = [
  "M398 668C384 730 392 790 424 846C420 784 418 726 398 668Z",
  "M594 674C600 744 624 810 676 880C650 810 630 746 594 674Z",
];
const HOOD_FOLDS = ["M306 300C322 252 354 218 394 196"];

/** Draws the hood lining crescent and the void with its depth bands. */
function faceOpening(doc) {
  const kv = doc.clip(VOID);
  return (
    P(LINING, C.porSh) +
    S(LINING, LD) +
    `<g clip-path="url(#${kv})">` +
    P(VOID, C.slate) +
    P(VOID, C.navy, ` transform="translate(0 -12)"`) +
    P(VOID, C.ink, ` transform="translate(0 -64)"`) +
    `</g>` +
    S(VOID, LW)
  );
}

/** The full shroud: body + hood with cloth extras, then the face opening. */
function shroud(doc, o = {}) {
  const {
    base = C.por,
    shade = C.porSh,
    hem = shade,
    rim = C.aether,
    extra = "",
    over = "",
    foldColor = C.ink,
    folds = true,
    collar = true,
  } = o;
  const inner =
    P(SIDE_SHADE, shade) +
    (folds ? FOLD_SHADE.map((d) => P(d, shade)).join("") : "") +
    (collar ? P(COLLAR_SHADE, shade) : "") +
    extra +
    (folds ? FOLDS.map((d) => S(d, LD, foldColor)).join("") : "") +
    HOOD_FOLDS.map((d) => S(d, LD, foldColor)).join("") +
    (collar ? S(COLLAR, LD) : "");
  return frame(cel(doc, SIL, { base, shade: hem, rim, rimOff: 18, shadeOff: [0, -26], extra: inner }) + faceOpening(doc) + over);
}

// ---------------------------------------------------------------------------
// Layer: background (flat fields, two rare scenes, the Aether)
// ---------------------------------------------------------------------------

const flat = (color, motif = "") => `<rect width="${SIZE}" height="${SIZE}" fill="${color}"/>${motif}`;

function waves(y0, rows, gap, color, w, amp = 12, len = 64) {
  let out = "";
  for (let r = 0; r < rows; r++) {
    const y = y0 + r * gap;
    const shift = (r % 2) * (len / 2);
    let d = `M${-len + shift} ${y}`;
    for (let x = -len + shift; x < SIZE + len; x += len) d += `q${len / 4} ${-amp} ${len / 2} 0t${len / 2} 0`;
    out += S(d, w, color);
  }
  return out;
}

function asphodelBloom(x, y, r, a, color) {
  let petals = "";
  for (let k = 0; k < 6; k++) petals += G(`rotate(${k * 60})`, P(leafPath(r, r * 0.5), color));
  return G(`translate(${x} ${y}) rotate(${a})`, petals);
}

const BACKGROUNDS = [
  // 0 Styx: still black water
  () => flat("#141B34", waves(700, 5, 64, "#1A2241", 8)),
  // 1 Asphodel: grey-green meadow of the dead
  () =>
    flat(
      "#3B4C4A",
      [
        [96, 180, 54, 10],
        [930, 120, 40, 30],
        [880, 560, 62, 5],
        [120, 640, 46, 24],
        [200, 930, 70, 14],
        [860, 920, 50, 40],
        [520, 70, 34, 18],
      ]
        .map(([x, y, r, a]) => asphodelBloom(x, y, r, a, "#46595A"))
        .join(""),
    ),
  // 2 Lethe: river of forgetting, mist bands
  () =>
    flat(
      "#22465A",
      [
        [60, 760, 360],
        [560, 800, 420],
        [180, 880, 300],
        [620, 930, 360],
        [-40, 980, 420],
        [700, 140, 260],
        [40, 200, 220],
      ]
        .map(([x, y, w]) => P(rrect(x, y, w, 26, 13), "#284F64"))
        .join(""),
    ),
  // 3 Ichor: wine-dark field with falling drops
  () =>
    flat(
      "#4A2234",
      [
        [120, 140],
        [880, 220],
        [200, 520],
        [840, 600],
        [90, 860],
        [930, 900],
        [700, 80],
        [330, 60],
      ]
        .map(([x, y]) => P(`M${x} ${y - 30}C${x + 6} ${y - 14} ${x + 18} ${y} ${x + 18} ${y + 12}A18 18 0 0 1 ${x - 18} ${y + 12}C${x - 18} ${y} ${x - 6} ${y - 14} ${x} ${y - 30}Z`, "#55283C"))
        .join(""),
    ),
  // 4 Ash: drifting ash
  () => {
    let m = "";
    for (let j = 0; j < 8; j++)
      for (let i = 0; i < 8; i++) {
        const x = 64 + i * 128 + ((j * 53) % 64) - 32;
        const y = 64 + j * 128 + ((i * 37) % 64) - 32;
        m += P(circ(x, y, 5 + ((i + j) % 3) * 3), "#545763");
      }
    return flat("#4A4D58", m);
  },
  // 5 Elysium: dusk periwinkle with a soft cloud bank
  () =>
    flat(
      "#6C7FAB",
      P(
        "M-20 1044V900C40 860 110 850 170 880C210 820 300 810 350 860C400 830 470 840 500 880C560 830 660 830 700 890C760 850 840 850 880 900C930 870 1000 880 1044 910V1044Z",
        "#7689B3",
      ) + P(circ(820, 190, 70), "#7689B3"),
    ),
  // 6 Trading Floor Ruins: broken columns and a dead ticker board
  () => {
    const col = (x, top, w, broken) =>
      P(
        broken
          ? `M${x} 1024V${top + 20}L${x + w * 0.3} ${top}L${x + w * 0.55} ${top + 26}L${x + w * 0.8} ${top + 6}L${x + w} ${top + 30}V1024Z`
          : `M${x} 1024V${top}H${x + w}V1024Z`,
        "#232B4B",
      ) +
      [0.25, 0.5, 0.75].map((k) => S(`M${f(x + w * k)} ${top + 50}V1010`, 6, "#1B2240")).join("");
    let board = P(rrect(250, 90, 524, 190, 14), "#202846") + S(rrect(250, 90, 524, 190, 14), 6, "#2A3352");
    const candles = [
      [300, 150, 60, 1],
      [350, 170, 70, 0],
      [400, 200, 40, 0],
      [450, 160, 90, 1],
      [500, 210, 40, 0],
      [550, 190, 50, 0],
      [600, 220, 30, 0],
      [650, 200, 40, 1],
      [700, 230, 26, 0],
    ];
    for (const [x, y, h, up] of candles) {
      const c = up ? "#26504E" : "#4C2C40";
      board += S(`M${x} ${y - 16}V${y + h + 16}`, 4, c) + P(rrect(x - 10, y, 20, h, 3), c);
    }
    return flat(
      "#1B2240",
      board +
        col(40, 360, 120, true) +
        col(864, 420, 120, true) +
        col(190, 640, 90, true) +
        P("M0 980H1024V1024H0Z", "#202846"),
    );
  },
  // 7 Temple: a pale-violet sanctuary facade
  () => {
    let cols = "";
    for (let i = 0; i < 6; i++) {
      const x = 130 + i * 140;
      cols += P(`M${x} 380H${x + 64}V900H${x}Z`, "#342E54") + S(`M${x + 22} 400V880M${x + 42} 400V880`, 5, "#2C2748");
    }
    return flat(
      "#2A2546",
      P("M512 110L960 300H64Z", "#342E54") +
        S("M512 150L870 296H154Z", 6, "#2C2748") +
        P("M84 310H940V370H84Z", "#342E54") +
        cols +
        P("M60 900H964V940H60Z", "#342E54") +
        P("M30 940H994V1024H30Z", "#3A3460"),
    );
  },
  // 8 Aether: the bright upper sky (Mythic only)
  () => {
    let rays = "";
    for (let i = 0; i < 18; i++) {
      const a0 = ((i * 20 - 4) * Math.PI) / 180;
      const a1 = ((i * 20 + 4) * Math.PI) / 180;
      const R = 1100;
      rays += P(poly([[512, 380], [512 + R * Math.cos(a0), 380 + R * Math.sin(a0)], [512 + R * Math.cos(a1), 380 + R * Math.sin(a1)]]), "#A9E9F2");
    }
    return flat(
      "#9ADFEB",
      rays +
        P(circ(512, 380, 330), "#B3EEF5") +
        P(
          "M-20 1044V920C60 880 140 880 200 910C260 860 360 860 410 910C470 880 560 880 610 920C680 870 790 870 840 920C900 890 990 890 1044 930V1044Z",
          "#D4F8FB",
        ),
    );
  },
];

// ---------------------------------------------------------------------------
// Layer: aura (index = tier)
// ---------------------------------------------------------------------------

const silGlow = (color, widths) =>
  widths.map(([w, a]) => `<path d="${SIL}" ${ink(w, color)} opacity="${a}"/>`).join("");

function flame(x, y, h, w, lean) {
  // a tongue of fire along an S-shaped spine: round base, waist, flicked tip
  const mx = x - lean * 0.35;
  const my = y - h * 0.48;
  const tx = x + lean;
  const ty = y - h;
  return (
    `M${f(x + w)} ${f(y)}` +
    `C${f(x + w)} ${f(y - h * 0.22)} ${f(mx + w * 0.75)} ${f(my + h * 0.16)} ${f(mx + w * 0.6)} ${f(my)}` +
    `C${f(mx + w * 0.45)} ${f(my - h * 0.18)} ${f(tx + w * 0.1)} ${f(ty + h * 0.22)} ${f(tx)} ${f(ty)}` +
    `C${f(tx - w * 0.4)} ${f(ty + h * 0.26)} ${f(mx - w * 0.5)} ${f(my - h * 0.14)} ${f(mx - w * 0.62)} ${f(my)}` +
    `C${f(mx - w * 0.75)} ${f(my + h * 0.18)} ${f(x - w)} ${f(y - h * 0.24)} ${f(x - w)} ${f(y)}` +
    `A${f(w)} ${f(w)} 0 0 0 ${f(x + w)} ${f(y)}Z`
  );
}

const AURAS = [
  // 0 None
  () => "",
  // 1 faint teal halo
  () => frame(silGlow(C.teal, [[110, 0.1], [72, 0.16], [40, 0.28]])),
  // 2 violet wisp flames rising off the tail
  () => {
    const flames = [
      [872, 930, 220, 34, 40],
      [806, 820, 240, 36, 60],
      [774, 640, 220, 32, 54],
      [762, 470, 180, 26, 44],
      [266, 700, 230, 34, -58],
      [262, 510, 200, 28, -50],
      [290, 340, 150, 22, -40],
    ];
    return frame(
      silGlow(C.violet, [[90, 0.12], [50, 0.2]]) +
        flames.map(([x, y, h, w, l]) => P(flame(x, y, h, w, l), C.violet, op(0.8))).join("") +
        flames.map(([x, y, h, w, l]) => P(flame(x + l * 0.1, y, h * 0.55, w * 0.5, l * 0.6), C.violetHi, op(0.9))).join(""),
    );
  },
  // 3 gold rim glow
  () => frame(silGlow(C.gold, [[110, 0.14], [70, 0.26]]) + `<path d="${SIL}" ${ink(38, C.gold)}/>` + `<path d="${SIL}" ${ink(20, C.goldHi)}/>`),
  // 4 luminous radiance with a faint laurel halo
  () => {
    let rays = "";
    for (let i = 0; i < 16; i++) {
      const a = ((i * 22.5 + 11.25) * Math.PI) / 180;
      const a0 = a - 0.05;
      const a1 = a + 0.05;
      const R = i % 2 ? 440 : 520;
      rays += P(poly([[512, 400], [512 + R * Math.cos(a0), 400 + R * Math.sin(a0)], [512 + R * Math.cos(a1), 400 + R * Math.sin(a1)]]), C.aether, op(0.28));
    }
    let halo = `<circle cx="512" cy="400" r="318" ${ink(10, C.aetherHi)} opacity="0.85"/>`;
    for (let i = 0; i < 26; i++) {
      const a = 200 + i * 5.6; // upper arc of the halo
      const r = (a * Math.PI) / 180;
      const x = 512 + 318 * Math.cos(r);
      const y = 400 + 318 * Math.sin(r);
      const side = i % 2 ? 1 : -1;
      halo += G(`translate(${f(x)} ${f(y)}) rotate(${f(a + 90 + side * 40)})`, P(leafPath(44, 18), C.aetherHi, op(0.9)));
    }
    return frame(rays + silGlow(C.aether, [[130, 0.18], [84, 0.3], [44, 0.6]]) + halo);
  },
];

// ---------------------------------------------------------------------------
// Layer: shroud (8 cloths over one silhouette)
// ---------------------------------------------------------------------------

// Greek key strip along +x, `h` tall, starting at 0.
function meander(len, h, color) {
  const u = h; // one key per h of length
  let d = "";
  for (let x = 0; x < len; x += u) {
    d += `M${f(x)} ${f(h)}V0H${f(x + u * 0.8)}V${f(h * 0.62)}H${f(x + u * 0.3)}V${f(h * 0.3)}H${f(x + u * 0.52)}`;
  }
  return `<path d="${d}M0 ${f(h)}H${f(len)}" fill="none" stroke="${color}" stroke-width="5" stroke-linecap="square" stroke-linejoin="miter"/>`;
}

const SHROUDS = [
  // 0 Linen
  (doc) => shroud(doc),
  // 1 Burial Wrap: bandage bands spiralling down
  (doc) => {
    let bands = "";
    const ys = [612, 676, 740, 804, 868, 932];
    ys.forEach((y, i) => {
      const tilt = 26 + i * 4;
      const d = `M200 ${y - tilt}C400 ${y + 22} 640 ${y + 10} 920 ${y + tilt + 20}`;
      bands += `<path d="${d}" ${ink(18, C.porSh)} transform="translate(0 14)"/>` + S(d, LD);
    });
    bands += S("M330 470C380 450 430 452 470 470", LD) + S("M560 470C610 452 660 452 700 476", LD);
    return shroud(doc, { extra: bands, folds: false });
  },
  // 2 Torn Suit-Shroud: lapels and a loose tie where the drape parts
  (doc) => {
    const suit = "M420 600C450 640 470 700 486 790L512 880L538 790C554 700 574 640 604 600C560 620 464 620 420 600Z";
    const shirt = "M462 616C480 660 496 720 512 790C528 720 544 660 562 616C540 626 484 626 462 616Z";
    const lapelL = "M420 600C450 640 470 700 486 790L500 700L462 616Z";
    const lapelR = "M604 600C574 640 554 700 538 790L524 700L562 616Z";
    const tie = "M500 626L524 626L532 650L520 664L540 760L512 800L496 770L506 664L494 650Z";
    const tear = "M420 600C400 660 404 720 430 780M604 600C628 660 622 720 596 780";
    const body =
      cel(doc, suit, { base: C.slate, shade: C.navy, shadeOff: [0, -14], lw: LD }) +
      P(shirt, C.por) +
      P(`M512 640L530 700L512 790Z`, C.porSh) +
      cel(doc, lapelL, { base: C.navy, lw: LD }) +
      cel(doc, lapelR, { base: C.navy, lw: LD }) +
      G("rotate(8 512 650)", cel(doc, tie, { base: C.red, shade: C.crimsonSh, shadeOff: [-6, -6], lw: LD })) +
      S(tear, LD);
    return shroud(doc, { extra: body });
  },
  // 3 Hoplite Cloak: crimson hem and hood edge, bronze clasps
  (doc) => {
    const clasp = (x, y) =>
      cel(doc, circ(x, y, 26), { base: C.bronze, shade: C.bronzeSh, shadeOff: [-5, -7], lw: LD }) +
      P(circ(x - 7, y - 8, 6), C.bronzeHi);
    return shroud(doc, {
      hem: C.crimson,
      extra: `<g clip-path="url(#${doc.clip(SIL)})">${S(COLLAR, 40)}${S(COLLAR, 24, C.crimson)}${S("M268 548C324 694 700 694 760 538", 6, C.crimsonSh)}</g>`,
      over: clasp(330, 632) + clasp(694, 632),
    });
  },
  // 4 Pit Jacket Drape: a cobalt trading-pit jacket thrown over the shroud
  (doc) => {
    const panelL = "M150 520C230 640 320 664 404 668C398 740 380 820 352 900L120 900Z";
    const panelR = "M874 510C800 640 704 664 620 672C636 740 668 816 712 884L900 940L960 600Z";
    const k = doc.clip(SIL);
    const panels =
      `<g clip-path="url(#${k})">` +
      P(panelL, C.cobalt) +
      P(panelR, C.cobalt) +
      `<g clip-path="url(#${doc.clip(panelR)})">${P(SIDE_SHADE, C.cobaltSh)}</g>` +
      P("M150 520C230 640 320 664 404 668L404 700C320 696 220 672 150 560Z", C.cobaltSh) +
      P("M874 510C800 640 704 664 620 672L620 704C704 696 800 676 874 550Z", C.cobaltSh) +
      S("M404 668C398 740 380 820 352 900", 18, C.por) +
      S("M620 672C636 740 668 816 712 884", 18, C.por) +
      S(panelL, LW) +
      S(panelR, LW) +
      `</g>`;
    const badge =
      cel(doc, rrect(300, 720, 76, 54, 8), { base: C.por, shade: C.porSh, shadeOff: [0, -8], lw: LD }) +
      S("M316 738H360M316 752H346", 6);
    return shroud(doc, { extra: panels + badge, folds: false });
  },
  // 5 Toga: a sash with a gold meander border
  (doc) => {
    const band = G(
      "translate(250 560) rotate(32)",
      P("M-60 0H760V120H-60Z", C.por) +
        P("M-60 86H760V120H-60Z", C.porSh) +
        S("M-60 0H760M-60 120H760", LD) +
        G("translate(0 10)", meander(760, 24, C.gold)) +
        G("translate(0 84)", meander(760, 24, C.gold)),
    );
    return shroud(doc, { extra: band });
  },
  // 6 Margin Tape: red-and-white warning tape, wrapped twice
  (doc) => {
    const tape = (tf) => {
      let stripes = "";
      for (let x = -80; x < 900; x += 56) stripes += P(`M${x} 0H${x + 26}L${x + 6} 58H${x - 20}Z`, C.por);
      return G(tf, P("M-80 0H900V58H-80Z", C.red) + stripes + P("M-80 46H900V58H-80Z", C.crimsonSh, op(0.6)) + S("M-80 0H900M-80 58H900", LD));
    };
    return shroud(doc, { extra: tape("translate(200 600) rotate(18)") + tape("translate(220 860) rotate(-14)"), folds: true });
  },
  // 7 Gilded: kintsugi gold seams (Legendary and above)
  (doc) => {
    const cracks = [
      "M300 246C322 260 330 280 340 296C352 314 360 330 378 352",
      "M340 296L310 314",
      "M700 236C684 254 662 266 666 290C670 310 654 324 642 340",
      "M264 640C292 652 302 676 318 700C334 722 332 752 352 778C372 802 374 834 392 868",
      "M318 700L290 716",
      "M352 778L384 772",
      "M762 670C744 692 740 714 730 734C718 758 734 784 726 808C718 832 746 854 784 872",
      "M730 734L696 742",
    ].join("");
    return shroud(doc, { rim: C.goldHi, extra: S(cracks, 16, C.ink) + S(cracks, 7, C.gold) + S(cracks, 2.5, C.goldHi) });
  },
];

// ---------------------------------------------------------------------------
// Layer: eyes (all light, drawn inside the void only)
// ---------------------------------------------------------------------------

const { eyes: EYE } = ANCHORS;
const both = (fn) => fn(EYE.left, EYE.y, -1) + fn(EYE.right, EYE.y, 1);

function eyesLayer(doc, body) {
  return frame(`<g clip-path="url(#${doc.clip(VOID)})">${body}</g>`);
}

/** Classic glow eye: halo, body, hot core, highlight; `lid` slopes the brow. */
function glowEye(x, y, side, { rx = 30, ry = 40, color = C.teal, core = C.aether, lid = 0, doc }) {
  const halo = P(ell(x, y, rx + 22, ry + 22), color, op(0.2)) + P(ell(x, y, rx + 10, ry + 10), color, op(0.25));
  let eye = P(ell(x, y, rx, ry), color) + P(ell(x + side * 3, y + 4, rx * 0.55, ry * 0.6), core) + P(circ(x - side * 9 - 3, y - ry * 0.45, 7), C.aetherHi);
  if (lid) {
    // brow: everything above a sloped line is cut away (higher toward the centre)
    const k = doc.clip(poly([[x - 80, y - ry + lid * (side < 0 ? 0 : 1)], [x + 80, y - ry + lid * (side < 0 ? 1 : 0)], [x + 80, y + 200], [x - 80, y + 200]]));
    eye = `<g clip-path="url(#${k})">${eye}</g>`;
  }
  return halo + eye;
}

const EYES = [
  // 0 Hollow
  (doc) => eyesLayer(doc, both((x, y, s) => glowEye(x, y, s, { doc, lid: 22 }))),
  // 1 Rekt X
  (doc) =>
    eyesLayer(
      doc,
      both((x, y) => {
        const d = `M${x - 24} ${y - 24}L${x + 24} ${y + 24}M${x + 24} ${y - 24}L${x - 24} ${y + 24}`;
        return S(d, 52, C.teal, op(0.2)) + S(d, 20, C.teal) + S(d, 7, C.aether);
      }),
    ),
  // 2 Green Candle (left low, right high)
  (doc) =>
    eyesLayer(
      doc,
      both((x, y, s) => {
        const h = s < 0 ? 46 : 64;
        const top = y - h / 2 - (s < 0 ? -8 : 8);
        return (
          P(rrect(x - 30, top - 30, 60, h + 60, 24), C.candleG, op(0.18)) +
          S(`M${x} ${top - 20}V${top + h + 20}`, 6, C.candleG) +
          P(rrect(x - 17, top, 34, h, 6), C.candleG) +
          P(rrect(x - 7, top + 8, 10, h - 16, 4), C.candleGHi)
        );
      }),
    ),
  // 3 Red Candle (left high, right low)
  (doc) =>
    eyesLayer(
      doc,
      both((x, y, s) => {
        const h = s < 0 ? 64 : 46;
        const top = y - h / 2 + (s < 0 ? -8 : 8);
        return (
          P(rrect(x - 30, top - 30, 60, h + 60, 24), C.candleR, op(0.18)) +
          S(`M${x} ${top - 20}V${top + h + 20}`, 6, C.candleR) +
          P(rrect(x - 17, top, 34, h, 6), C.candleR) +
          P(rrect(x - 7, top + 8, 10, h - 16, 4), C.candleRHi)
        );
      }),
    ),
  // 4 Laser
  (doc) =>
    eyesLayer(
      doc,
      S(`M300 ${EYE.y + 6}H724`, 34, C.candleR, op(0.25)) +
        S(`M300 ${EYE.y + 6}H724`, 14, C.candleR) +
        S(`M300 ${EYE.y + 6}H724`, 4, C.candleRHi) +
        both((x, y, s) => glowEye(x, y + 6, s, { doc, rx: 24, ry: 24, color: C.candleR, core: C.candleRHi })),
    ),
  // 5 Weeping Wick: candle-flame eyes running wax tears
  (doc) =>
    eyesLayer(
      doc,
      both((x, y, s) => {
        const fl = flame(x, y + 22, 74, 22, s * -6);
        const tear = `M${x + s * 8} ${y + 34}C${x + s * 12} ${y + 60} ${x + s * 4} ${y + 74} ${x + s * 10} ${y + 92}`;
        return (
          P(ell(x, y, 50, 56), C.teal, op(0.18)) +
          S(tear, 10, C.teal) +
          P(circ(x + s * 10, y + 96, 9), C.teal) +
          P(fl, C.teal) +
          P(flame(x, y + 20, 40, 11, s * -3), C.aether)
        );
      }),
    ),
  // 6 Diamond
  (doc) =>
    eyesLayer(
      doc,
      both((x, y) => {
        const d = poly([[x, y - 40], [x + 32, y - 8], [x, y + 40], [x - 32, y - 8]]);
        return (
          P(poly([[x, y - 64], [x + 54, y - 8], [x, y + 64], [x - 54, y - 8]]), C.teal, op(0.2)) +
          P(d, C.teal) +
          P(poly([[x, y - 40], [x + 32, y - 8], [x, y - 8]]), C.aether) +
          P(poly([[x, y - 40], [x - 32, y - 8], [x - 12, y - 8]]), C.aetherHi) +
          P(poly([[x - 32, y - 8], [x + 32, y - 8], [x, y + 40]]), C.tealD, op(0.0)) +
          S(`M${x - 32} ${y - 8}H${x + 32}M${x - 12} ${y - 8}L${x} ${y + 40}L${x + 12} ${y - 8}`, 4, C.tealD)
        );
      }),
    ),
  // 7 Sleepless: wide rings, pinprick pupils, heavy bags
  (doc) =>
    eyesLayer(
      doc,
      both((x, y, s) => {
        return (
          P(circ(x, y, 52), C.teal, op(0.16)) +
          `<circle cx="${x}" cy="${y}" r="32" ${ink(12, C.teal)}/>` +
          P(circ(x + s * 2, y + 2, 9), C.aetherHi) +
          S(`M${x - 30} ${y + 46}C${x - 12} ${y + 58} ${x + 12} ${y + 58} ${x + 30} ${y + 46}`, 7, C.tealD) +
          S(`M${x - 22} ${y + 62}C${x - 8} ${y + 70} ${x + 8} ${y + 70} ${x + 22} ${y + 62}`, 6, C.tealD)
        );
      }),
    ),
  // 8 Charts: pump-and-dump screens for pupils
  (doc) =>
    eyesLayer(
      doc,
      both((x, y, s) => {
        const pts =
          s < 0
            ? [[x - 24, y + 14], [x - 10, y + 2], [x + 2, y + 10], [x + 24, y - 16]]
            : [[x - 24, y - 14], [x - 8, y - 2], [x + 6, y - 10], [x + 24, y + 16]];
        return (
          P(rrect(x - 50, y - 42, 100, 84, 26), C.teal, op(0.18)) +
          P(rrect(x - 36, y - 30, 72, 60, 14), C.teal) +
          P(rrect(x - 28, y - 22, 56, 44, 9), C.navy) +
          S(polyline(pts), 7, s < 0 ? C.candleG : C.candleR)
        );
      }),
    ),
  // 9 Closed: at peace, finally
  (doc) =>
    eyesLayer(
      doc,
      both((x, y) => {
        const d = `M${x - 28} ${y}C${x - 14} ${y + 20} ${x + 14} ${y + 20} ${x + 28} ${y}`;
        return S(d, 40, C.teal, op(0.2)) + S(d, 14, C.teal) + S(d, 5, C.aether);
      }),
    ),
];

// ---------------------------------------------------------------------------
// Layer: obol (index = tier), clenched in two small teeth
// ---------------------------------------------------------------------------

const METALS = [
  { base: C.bronze, shade: C.bronzeSh, hi: C.bronzeHi, relief: "shade" },
  { base: C.silver, shade: C.silverSh, hi: C.silverHi, relief: "owl" },
  { base: C.electrum, shade: C.electrumSh, hi: C.electrumHi, relief: "shade" },
  { base: C.gold, shade: C.goldSh, hi: C.goldHi, relief: "owl" },
  { base: C.aether, shade: "#6FC3D6", hi: C.aetherHi, relief: "shade", rimGold: true },
];

function beads(x, y, r, n, size, color) {
  let out = "";
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    out += P(circ(x + r * Math.cos(a), y + r * Math.sin(a), size), color);
  }
  return out;
}

function obol(doc, m) {
  const { x, y, r } = ANCHORS.coin;
  const d = circ(x, y, r);
  const reliefShade =
    P(`M${x} ${y - 20}C${x + 14} ${y - 20} ${x + 18} ${y - 8} ${x + 18} ${y + 2}C${x + 18} ${y + 12} ${x + 20} ${y + 18} ${x + 24} ${y + 22}H${x - 18}C${x - 16} ${y + 12} ${x - 18} ${y + 4} ${x - 18} ${y - 2}C${x - 18} ${y - 12} ${x - 12} ${y - 20} ${x} ${y - 20}Z`, m.shade) +
    P(ell(x, y - 3, 10, 10), m.base) +
    P(circ(x - 4, y - 4, 2.6), m.shade) +
    P(circ(x + 4, y - 4, 2.6), m.shade);
  const reliefOwl =
    P(`M${x - 16} ${y - 18}L${x - 8} ${y - 12}H${x + 8}L${x + 16} ${y - 18}V${y + 6}C${x + 16} ${y + 18} ${x + 8} ${y + 24} ${x} ${y + 24}C${x - 8} ${y + 24} ${x - 16} ${y + 18} ${x - 16} ${y + 6}Z`, m.shade) +
    P(circ(x - 7, y - 3, 6), m.base) +
    P(circ(x + 7, y - 3, 6), m.base);
  const ring = m.rimGold
    ? `<circle cx="${x}" cy="${y}" r="${r - 6}" ${ink(12, C.gold)}/>` + `<circle cx="${x}" cy="${y}" r="${r - 13}" ${ink(3, C.goldSh)}/>`
    : beads(x, y, r - 11, 24, 2.8, m.shade);
  const hi = S(`M${x - r * 0.7} ${y - r * 0.12}A${r * 0.72} ${r * 0.72} 0 0 1 ${x - r * 0.12} ${y - r * 0.72}`, 7, m.hi);
  const coin = cel(doc, d, {
    base: m.base,
    shade: m.shade,
    shadeOff: [-6, -8],
    extra: ring + (m.relief === "owl" ? reliefOwl : reliefShade) + hi,
  });
  const tooth = (tx) =>
    cel(doc, `M${tx - 12} ${y - r - 14}H${tx + 12}V${y - r + 4}C${tx + 12} ${y - r + 14} ${tx - 12} ${y - r + 14} ${tx - 12} ${y - r + 4}Z`, {
      base: C.por,
      shade: C.porSh,
      shadeOff: [0, -6],
      lw: LD,
    });
  const glint = m.rimGold
    ? sparkle(x + 40, y - 40, 26, C.aetherHi) + sparkle(x - 46, y + 26, 12, C.aetherHi)
    : sparkle(x + 30, y - 26, 12, m.hi);
  return frame(coin + tooth(x - 14) + tooth(x + 14) + glint);
}

const OBOLS = METALS.map((m) => (doc) => obol(doc, m));

// ---------------------------------------------------------------------------
// Layer: head (sits on the hood; never covers the face opening)
// ---------------------------------------------------------------------------

// front band of a wreath or crown, resting on the hood above the opening
const BAND = { p0: [292, 300], p1: [512, 196], p2: [732, 300] };

function wreath(doc, leafFill, leafShade, len, wid, berries) {
  let out = "";
  const { p0, p1, p2 } = BAND;
  // stems
  out += S(`M${pt(p0)}Q${pt(p1)} ${pt(p2)}`, 18) + S(`M${pt(p0)}Q${pt(p1)} ${pt(p2)}`, 7, leafShade);
  for (let i = 0; i <= 8; i++) {
    for (const side of [-1, 1]) {
      // left branch walks t 0.48 -> 0, right 0.52 -> 1; leaves point outward
      const t = side < 0 ? 0.47 - i * 0.055 : 0.53 + i * 0.055;
      const q = qAt(p0, p1, p2, t);
      const dir = side < 0 ? q.a + 180 : q.a;
      for (const up of [-1, 1]) {
        const a = dir + up * 38 * (side < 0 ? -1 : 1);
        out += leaf(q.x, q.y, a, len, wid, leafFill, leafShade);
      }
      if (berries && i % 2 === 1) {
        const bx = q.x;
        const by = q.y + 22;
        out += P(circ(bx, by, 10), berries) + S(circ(bx, by, 10), LD) + P(circ(bx - 3, by - 3, 3), C.aetherHi);
      }
    }
  }
  return frame(out);
}

const HEADS = [
  // 0 None
  () => "",
  // 1 Laurel
  (doc) => wreath(doc, C.leaf, C.leafSh, 56, 24, null),
  // 2 Hoplite Crest: a horsehair crest sweeping back over the hood
  (doc) => {
    // outer edge: an arc of soft hair tips from the brow to the back of the hood
    const at = (deg, k) => {
      const r = (deg * Math.PI) / 180;
      return [610 + 186 * k * Math.cos(r), 292 + 226 * k * Math.sin(r)];
    };
    let edge = `M456 175`;
    const steps = 12;
    for (let i = 0; i < steps; i++) {
      const d0 = 214 + (i * 136) / steps;
      const d1 = d0 + 136 / steps;
      const tip = at(d1, 1.0);
      const dip = at((d0 + d1) / 2, 0.93);
      edge += `Q${pt(at(d0 + 2, 1.02))} ${pt(dip)}Q${pt(at(d1 - 1, 0.98))} ${pt(tip)}`;
    }
    const plume = `${edge}C800 286 778 312 742 330A244 242 0 0 0 456 175Z`;
    let bristles = "";
    for (let i = 1; i < 12; i++) {
      const d = 216 + (i * 132) / 12;
      bristles += S(`M${pt(at(d, 0.7))}L${pt(at(d, 0.9))}`, 6, C.crimsonSh);
    }
    const ridge = "M462 174A244 242 0 0 1 742 330";
    return frame(
      cel(doc, plume, { base: C.crimson, shade: C.crimsonSh, rim: "#E8737A", rimOff: 12, shadeOff: [-16, -16], extra: bristles }) +
        S(ridge, 42) +
        S(ridge, 22, C.bronze) +
        S("M474 168A244 242 0 0 1 560 172", 6, C.bronzeHi),
    );
  },
  // 3 Asphodel Crown
  (doc) => {
    const { p0, p1, p2 } = BAND;
    let out = S(`M${pt(p0)}Q${pt(p1)} ${pt(p2)}`, 18) + S(`M${pt(p0)}Q${pt(p1)} ${pt(p2)}`, 7, C.leafSh);
    for (let i = 0; i < 6; i++) {
      const q = qAt(p0, p1, p2, 0.12 + i * 0.19 - (i > 2 ? 0.0 : 0));
      out += leaf(q.x, q.y, q.a - 150, 50, 16, C.leaf, C.leafSh);
    }
    for (let i = 0; i < 7; i++) {
      const q = qAt(p0, p1, p2, i / 6);
      const r = i === 3 ? 34 : 28;
      let petals = "";
      for (let k = 0; k < 6; k++) {
        const a = k * 60 - 90;
        petals += G(`rotate(${a})`, P(leafPath(r, r * 0.62), C.petal) + P(leafShade(r, r * 0.62), C.petalSh) + S(`M6 0H${r - 6}`, 4, C.petalHeart) + S(leafPath(r, r * 0.62), LD));
      }
      out += G(`translate(${f(q.x)} ${f(q.y - 6)}) rotate(${i * 11})`, petals + P(circ(0, 0, 8), C.petalHeart) + S(circ(0, 0, 8), 5));
    }
    return frame(out);
  },
  // 4 Charon Hood: a dark outer cowl, open at the front
  (doc) => {
    const cowl =
      "M334 700C312 640 296 560 296 470C296 336 382 230 512 230C642 230 728 336 728 470C728 560 712 640 690 700" +
      "C724 716 764 700 784 660C800 580 798 480 788 400A276 276 0 0 0 236 400C226 480 224 580 240 660C260 700 300 716 334 700Z";
    const folds =
      S("M276 300C258 380 254 480 262 600", LD) + S("M748 300C766 380 770 480 762 600", LD) + S("M420 150C460 140 500 136 540 138", LD);
    return frame(cel(doc, cowl, { base: C.slate, shade: C.navy, rim: C.aether, rimOff: 16, shadeOff: [0, -22], extra: folds }));
  },
  // 5 Headset
  (doc) => {
    const band = "M270 400A242 252 0 0 1 754 400";
    const cup = (x) =>
      cel(doc, rrect(x - 30, 360, 60, 124, 26), { base: C.slate, shade: C.navy, shadeOff: [0, -12] }) + P(rrect(x - 8, 382, 16, 80, 8), C.teal);
    const boom = "M262 470C262 540 300 590 360 610";
    return frame(
      S(band, 40) +
        S(band, 20, C.slate) +
        S(boom, 22) +
        S(boom, 9, C.slate) +
        cel(doc, ell(376, 612, 22, 16), { base: C.slate, shade: C.navy, shadeOff: [0, -6] }) +
        cup(262) +
        cup(762),
    );
  },
  // 6 Olive Wreath
  (doc) => wreath(doc, C.olive, C.oliveSh, 58, 16, C.oliveFruit),
  // 7 Broken Halo
  (doc) => {
    const cx = 512;
    const cy = 100;
    const arc = (a0, a1) => {
      const p = (a) => [cx + 156 * Math.cos((a * Math.PI) / 180), cy + 40 * Math.sin((a * Math.PI) / 180)];
      return `M${pt(p(a0))}A156 40 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${pt(p(a1))}`;
    };
    const pieces = [arc(-30, 150), arc(168, 310)];
    let out = pieces.map((d) => S(d, 60, C.aether, op(0.25))).join("");
    out += pieces.map((d) => S(d, 30)).join("") + pieces.map((d) => S(d, 14, C.aether)).join("") + pieces.map((d) => S(d, 4, C.aetherHi)).join("");
    // the chip that broke off
    out += G("translate(676 176) rotate(28)", cel(doc, poly([[-14, -8], [16, -10], [10, 10], [-12, 8]]), { base: C.aether, lw: LD }));
    return frame(G(`rotate(-6 ${cx} ${cy})`, out));
  },
  // 8 Hermes Wings: small feathered wings on the sides of the hood
  (doc) => {
    const wing =
      "M296 336C282 286 240 226 150 176C150 200 160 222 176 238C150 240 132 250 120 266C150 280 180 284 206 282C186 296 172 312 166 332C198 340 230 338 254 330C246 346 244 362 248 378C268 372 286 358 296 336Z";
    const veins = S("M180 240C224 262 262 292 290 330M208 284C236 300 262 316 286 336", LD);
    const w = cel(doc, wing, { base: C.por, shade: C.porSh, rim: C.aether, rimOff: 12, shadeOff: [8, -18], extra: veins });
    return frame(w + G("translate(1024 0) scale(-1 1)", w));
  },
  // 9 Wolf Pelt: worn as a hood, the upper jaw framing the face
  (doc) => {
    const head =
      "M326 306C314 234 336 172 388 138L398 82L452 114C490 104 534 104 572 114L626 82L636 138C688 172 710 234 698 306C640 290 580 286 512 286C444 286 384 290 326 306Z";
    const earIn = (x, s) => P(`M${x} 100L${x + s * 30} 124L${x + s * 4} 134Z`, C.furSh);
    const muzzle = "M490 176C496 166 528 166 534 176L552 252C544 274 480 274 472 252Z";
    const fang = (x, h) => P(`M${x - 9} 288L${x} ${288 + h}L${x + 9} 288Z`, C.ivory) + S(`M${x - 9} 288L${x} ${288 + h}L${x + 9} 288`, 5);
    const eye = (x, s) => P(`M${x - 22} ${196 - s * 6}C${x - 8} ${184} ${x + 10} ${186} ${x + 22} ${196 + s * 6}C${x + 6} ${204} ${x - 10} ${204} ${x - 22} ${196 - s * 6}Z`, C.ink);
    const pawL = "M332 290C304 330 290 380 286 446C306 440 322 428 332 410C334 370 342 334 360 300Z";
    const pawR = "M692 290C720 330 734 380 738 446C718 440 702 428 692 410C690 370 682 334 664 300Z";
    return frame(
      cel(doc, pawL, { base: C.fur, shade: C.furSh, shadeOff: [8, -16], extra: S("M300 420L306 440M314 414L318 436", 5) }) +
        cel(doc, pawR, { base: C.fur, shade: C.furSh, shadeOff: [-8, -16], extra: S("M724 420L718 440M710 414L706 436", 5) }) +
        fang(436, 20) +
        fang(468, 26) +
        fang(556, 26) +
        fang(588, 20) +
        cel(doc, head, {
          base: C.fur,
          shade: C.furSh,
          rim: C.aether,
          rimOff: 14,
          shadeOff: [0, -22],
          extra:
            earIn(408, 1) +
            earIn(616, -1) +
            P("M420 118C452 150 486 168 512 214C538 168 572 150 604 118C578 112 546 108 512 108C478 108 446 112 420 118Z", C.furSh) +
            S("M380 210C366 236 360 262 360 290M644 210C658 236 664 262 664 290", 6, C.furSh),
        }) +
        eye(446, 1) +
        eye(578, -1) +
        cel(doc, muzzle, { base: "#B9C0CD", shade: C.fur, shadeOff: [0, -12], lw: LD }) +
        P("M492 244H532C532 258 522 266 512 266C502 266 492 258 492 244Z", C.ink),
    );
  },
  // 10 Bull Horns
  (doc) => {
    const horn = "M324 300C252 304 186 262 168 160C166 136 172 112 184 96C196 170 244 222 334 236Z";
    const rings = S("M312 238C306 258 304 280 310 300M280 236C272 254 268 276 270 296", LD);
    const h = cel(doc, horn, { base: C.ivory, shade: C.ivorySh, rim: C.aetherHi, rimOff: 10, shadeOff: [10, -16], extra: rings });
    return frame(h + G("translate(1024 0) scale(-1 1)", h));
  },
];

// ---------------------------------------------------------------------------
// Layer: neck (rests on the chest, below the coin)
// ---------------------------------------------------------------------------

const CORD = ANCHORS.chest.cord;

function cubAt(a, b, c, d, t) {
  const u = 1 - t;
  const x = u ** 3 * a[0] + 3 * u * u * t * b[0] + 3 * u * t * t * c[0] + t ** 3 * d[0];
  const y = u ** 3 * a[1] + 3 * u * u * t * b[1] + 3 * u * t * t * c[1] + t ** 3 * d[1];
  const dx = 3 * u * u * (b[0] - a[0]) + 6 * u * t * (c[0] - b[0]) + 3 * t * t * (d[0] - c[0]);
  const dy = 3 * u * u * (b[1] - a[1]) + 6 * u * t * (c[1] - b[1]) + 3 * t * t * (d[1] - c[1]);
  return { x, y, a: (Math.atan2(dy, dx) * 180) / Math.PI };
}
/** Point along the V-shaped necklace cord, t in [0, 1]. */
const cordAt = (t) =>
  t <= 0.5
    ? cubAt([404, 590], [444, 628], [490, 664], [512, 672], t * 2)
    : cubAt([512, 672], [534, 664], [580, 628], [620, 590], t * 2 - 1);
const cord = (color = C.woodSh) => S(CORD, 16) + S(CORD, 6, color);

const NECKS = [
  // 0 None
  () => "",
  // 1 Toe Tag
  (doc) => {
    const tag = poly([[-50, -16], [-34, -32], [50, -32], [50, 32], [-34, 32], [-50, 16]]);
    return frame(
      cord(C.paperSh) +
        S("M512 670C516 690 524 706 530 716", 10) +
        S("M512 670C516 690 524 706 530 716", 4, C.paperSh) +
        G(
          "translate(574 738) rotate(14)",
          cel(doc, tag, { base: C.paper, shade: C.paperSh, shadeOff: [-6, -10] }) +
            P(circ(-32, 0, 7), C.ink) +
            S("M-6 -12H32M-6 0H32M-6 12H22", 7),
        ),
    );
  },
  // 2 Chain of Debt: iron links and a padlock
  (doc) => {
    let out = "";
    for (let i = 0; i <= 10; i++) {
      const q = cordAt(i / 10);
      const flatLink = i % 2 === 0;
      out += G(
        `translate(${f(q.x)} ${f(q.y)}) rotate(${f(q.a)})`,
        flatLink
          ? `<ellipse rx="16" ry="11" ${ink(15)}/><ellipse rx="16" ry="11" ${ink(6, C.iron)}/>`
          : `<path d="M-13 0H13" ${ink(14)}/><path d="M-13 0H13" ${ink(5, C.ironSh)}/>`,
      );
    }
    const lock =
      `<path d="M494 702V686A18 18 0 0 1 530 686V702" ${ink(20)}/><path d="M494 702V686A18 18 0 0 1 530 686V702" ${ink(8, C.iron)}/>` +
      cel(doc, rrect(480, 696, 64, 54, 10), { base: C.iron, shade: C.ironSh, shadeOff: [0, -10] }) +
      P(circ(512, 716, 7), C.ink) +
      P("M509 718H515L518 736H506Z", C.ink);
    return frame(out + lock);
  },
  // 3 Ticker Ribbon
  (doc) => {
    const tail1 = "M500 664C486 704 474 744 446 794L476 788L486 816C506 768 516 724 524 674Z";
    const tail2 = "M524 664C540 700 560 736 590 776L560 776L556 806C534 760 516 724 504 674Z";
    let ticks = "";
    for (let i = 0; i < 10; i++) {
      if (i === 5) continue;
      const q = cordAt(0.06 + i * 0.098);
      ticks += G(`translate(${f(q.x)} ${f(q.y)}) rotate(${f(q.a + 90)})`, P(rrect(-4, -8, 8, 16, 2), i % 3 === 1 ? C.red : C.tealD));
    }
    return frame(
      cel(doc, tail2, { base: C.paper, shade: C.paperSh, shadeOff: [4, -10] }) +
        cel(doc, tail1, { base: C.paper, shade: C.paperSh, shadeOff: [4, -10] }) +
        S("M470 744L488 754M462 766L478 774", 5, C.tealD) +
        S(CORD, 46) +
        S(CORD, 30, C.paper) +
        ticks,
    );
  },
  // 4 Wax Seal
  (doc) => {
    let blob = "";
    const n = 12;
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2;
      const r = i % 2 ? 40 : 46;
      blob += `${i ? "L" : "M"}${f(512 + r * Math.cos(a))} ${f(718 + r * Math.sin(a))}`;
    }
    blob += "Z";
    const ribbons = "M490 738L466 818L486 808L500 824L512 748ZM534 738L558 818L538 808L524 824L512 748Z";
    return frame(
      cord(C.waxSh) +
        cel(doc, ribbons, { base: C.crimson, shade: C.crimsonSh, shadeOff: [0, -10] }) +
        cel(doc, blob, { base: C.wax, shade: C.waxSh, shadeOff: [-6, -9] }) +
        `<circle cx="512" cy="718" r="24" ${ink(5, C.waxSh)}/>` +
        P("M512 702C522 702 526 710 526 716C526 724 528 728 532 732H494C496 728 498 724 498 716C498 710 502 702 512 702Z", C.waxSh),
    );
  },
  // 5 Pomegranate
  (doc) => {
    const fruit = "M512 684C548 684 566 710 566 736C566 766 542 788 512 788C482 788 458 766 458 736C458 710 476 684 512 684Z";
    const crown = "M496 690L492 666L504 676L512 660L520 676L532 666L528 690Z";
    return frame(
      cord(C.leafSh) +
        leaf(520, 676, -30, 40, 18, C.leaf, C.leafSh) +
        cel(doc, crown, { base: C.pome, shade: C.pomeSh, shadeOff: [0, -6], lw: LD }) +
        cel(doc, fruit, { base: C.pome, shade: C.pomeSh, shadeOff: [-8, -12] }) +
        P(ell(490, 718, 9, 6), "#F39AA6"),
    );
  },
  // 6 Owl Pendant
  (doc) => {
    const owl = "M478 680L490 692H534L546 680V730C546 760 532 780 512 780C492 780 478 760 478 730Z";
    return frame(
      cord(C.silverSh) +
        cel(doc, owl, {
          base: C.silver,
          shade: C.silverSh,
          shadeOff: [0, -12],
          extra: S("M490 748C498 760 506 766 512 768M534 748C526 760 518 766 512 768", 5, C.silverSh),
        }) +
        P(circ(498, 714, 12), C.silverHi) +
        P(circ(526, 714, 12), C.silverHi) +
        S(circ(498, 714, 12), 5) +
        S(circ(526, 714, 12), 5) +
        P(circ(498, 714, 5), C.ink) +
        P(circ(526, 714, 5), C.ink) +
        P("M507 726H517L512 738Z", C.bronze),
    );
  },
  // 7 Shackle: an opened iron shackle hung like a medal
  (doc) => {
    const bow = "M478 688C478 748 546 748 546 688";
    return frame(
      cord(C.ironSh) +
        S(bow, 30) +
        S(bow, 14, C.iron) +
        cel(doc, rrect(462, 672, 100, 24, 12), { base: C.iron, shade: C.ironSh, shadeOff: [0, -8] }) +
        P(circ(470, 684, 7), C.ironSh) +
        P(circ(554, 684, 7), C.ironSh) +
        `<path d="M512 744V758" ${ink(14)}/><path d="M512 744V758" ${ink(5, C.ironSh)}/>` +
        `<ellipse cx="512" cy="776" rx="11" ry="17" ${ink(15)}/><ellipse cx="512" cy="776" rx="11" ry="17" ${ink(6, C.iron)}/>`,
    );
  },
  // 8 Ledger Scroll
  (doc) => {
    const sheet = rrect(-80, -30, 160, 60, 4);
    const roll = (x) => cel(doc, ell(x, 0, 14, 36), { base: C.paper, shade: C.paperSh, shadeOff: [-4, -8] }) + P(ell(x, 0, 5, 14), C.paperSh);
    return frame(
      cord(C.crimsonSh) +
        S("M512 670V690", 10) +
        G(
          "translate(520 726) rotate(-10)",
          cel(doc, sheet, { base: C.paper, shade: C.paperSh, shadeOff: [0, -10] }) +
            S("M-56 -12H40M-56 2H52M-56 16H24", 6, C.paperSh) +
            S("M44 -14L52 -6L64 -20", 6, C.red) +
            roll(-84) +
            roll(84),
        ),
    );
  },
];

// ---------------------------------------------------------------------------
// Layer: item (small, held at the lower right by a wisp of shroud)
// ---------------------------------------------------------------------------

/** A ghostly mitten of shroud cloth. */
function hand(doc, x, y, a = 0, flip = 1) {
  // a small fist of shroud cloth trailing a wisp back toward the body
  const wisp = "M-30 -2C-56 0 -74 14 -88 34C-66 30 -48 26 -30 18Z";
  const fist =
    "M-36 -4C-36 -22 -22 -30 -4 -30H18C30 -30 38 -24 38 -15C46 -13 47 1 39 4C47 7 47 21 37 23C33 30 24 32 14 30H-12C-28 30 -36 18 -36 -4Z";
  return G(
    `translate(${x} ${y}) rotate(${a}) scale(${1.18 * flip} 1.18)`,
    cel(doc, wisp, { base: C.por, shade: C.porSh, shadeOff: [0, -10] }) +
      cel(doc, fist, { base: C.por, shade: C.porSh, rim: C.aether, rimOff: 10, shadeOff: [0, -12], extra: S("M-22 -14C-8 -2 10 -4 26 -12", 6) }),
  );
}

const ITEMS = [
  // 0 None
  () => "",
  // 1 Lamp: a terracotta oil lamp with a teal flame
  (doc) => {
    const body = "M650 690C650 662 696 648 742 650C772 652 790 660 806 668L850 664C860 664 864 676 856 682L812 704C796 720 764 728 728 728C684 728 650 716 650 690Z";
    const handle = "M650 690C626 690 614 674 622 660C630 648 648 654 656 666";
    const fl = flame(850, 664, 70, 14, 6);
    return frame(
      P(flame(850, 664, 100, 30, 6), C.teal, op(0.25)) +
        S(handle, 20) +
        S(handle, 8, C.terra) +
        cel(doc, body, { base: C.terra, shade: C.terraSh, shadeOff: [0, -14], extra: P(ell(724, 660, 22, 8), C.ink) }) +
        P(fl, C.teal) +
        P(flame(850, 662, 36, 7, 3), C.aether) +
        hand(doc, 716, 744, -6),
    );
  },
  // 2 Lyre
  (doc) => {
    const armL = "M730 760C700 720 690 680 704 630C712 606 700 588 684 590C676 568 708 556 724 578C736 600 728 640 740 680C748 708 756 730 760 752Z";
    const armR = "M834 760C864 720 874 680 860 630C852 606 864 588 880 590C888 568 856 556 840 578C828 600 836 640 824 680C816 708 808 730 804 752Z";
    const box = "M716 748C716 734 740 726 782 726C824 726 848 734 848 748C848 772 820 790 782 790C744 790 716 772 716 748Z";
    return frame(
      S("M694 616H870", 22) +
        S("M694 616H870", 9, C.woodSh) +
        S("M752 620V740M772 620V740M792 620V740M812 620V740", 4, C.aetherHi) +
        cel(doc, armL, { base: C.wood, shade: C.woodSh, shadeOff: [4, -12] }) +
        cel(doc, armR, { base: C.wood, shade: C.woodSh, shadeOff: [-4, -12] }) +
        cel(doc, box, { base: C.wood, shade: C.woodSh, shadeOff: [0, -14], extra: P(ell(782, 748, 14, 8), C.woodSh) }) +
        hand(doc, 724, 786, 10),
    );
  },
  // 3 Cracked Phone
  (doc) => {
    const ph = rrect(-44, -78, 88, 156, 18);
    const screen = rrect(-32, -62, 64, 120, 8);
    return frame(
      G(
        "translate(776 690) rotate(14)",
        cel(doc, ph, { base: C.slate, shade: C.navy, shadeOff: [-6, -10] }) +
          P(screen, C.navy) +
          S("M-16 -40V0M16 -16V40", 4, C.candleR) +
          P(rrect(-22, -34, 12, 26, 2), C.candleR) +
          P(rrect(10, -6, 12, 34, 2), C.candleR) +
          S("M14 -60L0 -30L12 -12L-10 14L2 36M0 -30L-24 -38M-10 14L-28 22", 4, C.aetherHi) +
          S(screen, LD),
      ) + hand(doc, 724, 744, -8),
    );
  },
  // 4 Labrys: the double axe
  (doc) => {
    const blade = "M786 620C820 586 856 576 880 590C872 620 872 650 880 680C856 694 820 684 786 650Z";
    const bladeL = "M770 620C736 586 700 576 676 590C684 620 684 650 676 680C700 694 736 684 770 650Z";
    return frame(
      S("M778 560L770 900", 30) +
        S("M778 560L770 900", 14, C.wood) +
        cel(doc, blade, { base: C.silver, shade: C.silverSh, shadeOff: [-8, -12], extra: S("M868 600C860 626 860 652 868 676", 6, C.silverHi) }) +
        cel(doc, bladeL, { base: C.silver, shade: C.silverSh, shadeOff: [8, -12], extra: S("M688 600C696 626 696 652 688 676", 6, C.silverHi) }) +
        cel(doc, rrect(760, 608, 36, 54, 8), { base: C.wood, shade: C.woodSh, shadeOff: [0, -10] }) +
        hand(doc, 752, 776, -4),
    );
  },
  // 5 Oar: Charon's oar
  (doc) => {
    const blade = "M812 800C830 800 844 836 842 880C840 916 830 934 814 934C798 934 788 916 786 880C784 836 794 800 812 800Z";
    return frame(
      S("M842 450L814 820", 28) +
        S("M842 450L814 820", 12, C.wood) +
        cel(doc, blade, { base: C.wood, shade: C.woodSh, shadeOff: [-6, -14], extra: S("M814 820V916", 5, C.woodSh) }) +
        S("M832 444L852 444", 30) +
        S("M832 444L852 444", 16, C.wood) +
        hand(doc, 784, 690, -12),
    );
  },
  // 6 Hourglass
  (doc) => {
    const glass = "M738 628H826C826 664 800 680 786 692C800 704 826 720 826 756H738C738 720 764 704 778 692C764 680 738 664 738 628Z";
    const sandTop = "M756 648H808C804 664 794 674 782 684C770 674 760 664 756 648Z";
    const sandBot = "M748 748C754 726 770 716 782 712C794 716 810 726 816 748Z";
    return frame(
      P(glass, C.aether, op(0.55)) +
        P(sandTop, C.paper) +
        P(sandBot, C.paper) +
        S("M782 690V744", 4, C.paper) +
        S(glass, LD) +
        S("M730 616V770M834 616V770", 12) +
        S("M730 616V770M834 616V770", 4, C.wood) +
        cel(doc, rrect(716, 602, 132, 24, 8), { base: C.wood, shade: C.woodSh, shadeOff: [0, -8] }) +
        cel(doc, rrect(716, 758, 132, 24, 8), { base: C.wood, shade: C.woodSh, shadeOff: [0, -8] }) +
        hand(doc, 740, 794, -4),
    );
  },
];

// ---------------------------------------------------------------------------
// Manifest
// ---------------------------------------------------------------------------

const LAYERS = [
  {
    name: "background",
    draw: BACKGROUNDS,
    names: ["Styx", "Asphodel", "Lethe", "Ichor", "Ash", "Elysium", "Trading Floor Ruins", "Temple", "Aether"],
  },
  { name: "aura", draw: AURAS, names: ["None", "Faint Halo", "Wisp Flames", "Gold Rim", "Radiance"] },
  {
    name: "shroud",
    draw: SHROUDS,
    names: ["Linen", "Burial Wrap", "Torn Suit-Shroud", "Hoplite Cloak", "Pit Jacket Drape", "Toga", "Margin Tape", "Gilded"],
  },
  {
    name: "eyes",
    draw: EYES,
    names: ["Hollow", "Rekt X", "Green Candle", "Red Candle", "Laser", "Weeping Wick", "Diamond", "Sleepless", "Charts", "Closed"],
  },
  { name: "obol", draw: OBOLS, names: ["Bronze Obol", "Silver Drachma", "Electrum", "Gold Stater", "Radiant Aether Coin"] },
  {
    name: "head",
    draw: HEADS,
    names: ["None", "Laurel", "Hoplite Crest", "Asphodel Crown", "Charon Hood", "Headset", "Olive Wreath", "Broken Halo", "Hermes Wings", "Wolf Pelt", "Bull Horns"],
  },
  {
    name: "neck",
    draw: NECKS,
    names: ["None", "Toe Tag", "Chain of Debt", "Ticker Ribbon", "Wax Seal", "Pomegranate", "Owl Pendant", "Shackle", "Ledger Scroll"],
  },
  { name: "item", draw: ITEMS, names: ["None", "Lamp", "Lyre", "Cracked Phone", "Labrys", "Oar", "Hourglass"] },
];

const RULES = {
  auraIndexEqualsTier: true,
  obolIndexEqualsTier: true,
  // Background: roll = ((b0 << 8) | b8) % 10000 walks the rare scenes (cumulative bps), else a flat
  // field flatIndices[b0 % length]. Aether is forced at aetherMinTier and above, and only there.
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
  // Visible-trait cap: a Shade shows at most four traits beyond itself (its
  // background, its aura and at most `max` of these accessories). When more
  // than `max` accessories are drawn, the first ones in `dropOrder` that are
  // set become None until the cap holds. The preview and the web app both
  // apply this after deriving the raw indices.
  accessoryCap: { layers: ["head", "neck", "item"], max: 2, dropOrder: ["neck", "item", "head"] },
};

// ---------------------------------------------------------------------------
// Build
// ---------------------------------------------------------------------------

/** Removes everything under `dir` that is not in `keep` (layer folders). */
function prune(dir, keep) {
  if (!existsSync(dir)) return;
  for (const entry of readdirSync(dir)) {
    if (!keep.has(entry)) rmSync(join(dir, entry), { recursive: true, force: true });
  }
}

async function main() {
  const keep = new Set(LAYERS.map((l) => l.name));
  prune(PNG_DIR, keep);
  prune(SVG_DIR, keep);

  for (const layer of LAYERS) {
    if (layer.draw.length !== layer.names.length) throw new Error(`${layer.name}: ${layer.draw.length} drawings, ${layer.names.length} names`);
    const svgDir = join(SVG_DIR, layer.name);
    const pngDir = join(PNG_DIR, layer.name);
    rmSync(svgDir, { recursive: true, force: true });
    rmSync(pngDir, { recursive: true, force: true });
    mkdirSync(svgDir, { recursive: true });
    mkdirSync(pngDir, { recursive: true });
    for (let i = 0; i < layer.draw.length; i++) {
      const doc = new Doc();
      const svg = doc.render(layer.draw[i](doc));
      writeFileSync(join(svgDir, `${i}.svg`), svg);
      const png = await sharp(Buffer.from(svg), { density: 72 })
        .resize(SIZE, SIZE)
        .ensureAlpha()
        .png({ compressionLevel: 9, adaptiveFiltering: false })
        .toBuffer();
      writeFileSync(join(pngDir, `${i}.png`), png);
    }
  }

  const manifest = {
    size: SIZE,
    order: LAYERS.map((l) => l.name),
    counts: Object.fromEntries(LAYERS.map((l) => [l.name, l.names.length])),
    names: Object.fromEntries(LAYERS.map((l) => [l.name, l.names])),
    rules: RULES,
  };
  writeFileSync(join(ART_DIR, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
  const total = LAYERS.reduce((n, l) => n + l.names.length, 0);
  console.log(`built ${total} layers (${LAYERS.map((l) => `${l.name} ${l.names.length}`).join(", ")})`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
