import * as THREE from "three";

// The struck obol from public/brand/logo.svg, redrawn as relief maps for the hero coin: a colour
// map (one metal, darker ink), a height map (bump) and an emissive map for the two eyes.
const FLAN =
  "M33.6 2.4C46.4 2.8 57.6 11.2 60.6 23.2C61.1 24.6 61.3 26 61.4 27.4C62.6 41.4 54.6 55.6 40.6 60C27.4 64 12.4 58.6 5.6 46C-0.4 34.4 3 18.2 13.6 9.6C19 5.2 26 2.2 33.6 2.4Z";
const DIE =
  "M33 9C44.2 8.8 53.6 17.2 54.6 28.4C55.6 40 47.8 51.6 35.8 53.6C24.2 55.6 12.8 48.6 10.6 37C8.6 26.4 13.6 15.6 23.2 11.2C26.2 9.8 29.6 9.1 33 9Z";
const BODY =
  "M31.6 14.8C39 14.8 43.4 20.2 43.4 27.4C43.4 34.6 42.8 39.8 44.4 44.8C38.8 45.8 32.6 45.4 27.6 43.2C22.6 41 20 36.8 20 31.4V26.8C20 19.8 24.6 14.8 31.6 14.8Z";

type Fills = { flan: string; die: string; body: string; ink: string; hood: string; face: string; eyes: string };

function faceSvg(f: Fills, inkWidth: number) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="1024" height="1024">
<path d="${FLAN}" fill="${f.flan}" stroke="${f.ink}" stroke-width="${inkWidth}" stroke-linejoin="round"/>
<path d="${DIE}" fill="none" stroke="${f.die}" stroke-width="1.6"/>
<path d="${BODY}" fill="${f.body}" stroke="${f.ink}" stroke-width="${inkWidth * 0.66}" stroke-linejoin="round"/>
<ellipse cx="31.4" cy="28" rx="9" ry="8.2" fill="${f.hood}"/>
<ellipse cx="31.4" cy="28.4" rx="7" ry="6.4" fill="${f.face}"/>
<circle cx="28.6" cy="28.8" r="1.7" fill="${f.eyes}"/>
<circle cx="34.2" cy="28.8" r="1.7" fill="${f.eyes}"/>
</svg>`;
}

async function svgImage(svg: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.decoding = "async";
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await img.decode();
  return img;
}

function canvas(size = 1024) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  return [c, c.getContext("2d")!] as const;
}

/** Draws the flan art so its irregular rim sits just inside the coin lip. */
function drawFace(ctx: CanvasRenderingContext2D, img: HTMLImageElement, base: string, blur = 0) {
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 1024, 1024);
  ctx.filter = blur ? `blur(${blur}px)` : "none";
  const s = 1024 * 1.04;
  ctx.drawImage(img, (1024 - s) / 2 - 8, (1024 - s) / 2 - 4, s, s);
  ctx.filter = "none";
}

function texture(c: HTMLCanvasElement, color: boolean) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

export type FaceMaps = { map: THREE.Texture; bump: THREE.Texture; glow: THREE.Texture };

export async function obverseMaps(): Promise<FaceMaps> {
  const colorImg = await svgImage(
    faceSvg(
      { flan: "#DDAA4E", die: "#9A6B22", body: "#F3D488", ink: "#4A3210", hood: "#D9A54A", face: "#120C05", eyes: "#BFF6FF" },
      1.8,
    ),
  );
  const heightImg = await svgImage(
    faceSvg(
      { flan: "#6a6a6a", die: "#a0a0a0", body: "#ececec", ink: "#4a4a4a", hood: "#c4c4c4", face: "#262626", eyes: "#6a6a6a" },
      1.4,
    ),
  );
  const glowImg = await svgImage(
    faceSvg({ flan: "#000", die: "#000", body: "#000", ink: "#000", hood: "#000", face: "#000", eyes: "#fff" }, 0.01),
  );
  const [c1, x1] = canvas();
  drawFace(x1, colorImg, "#D3A24C");
  const [c2, x2] = canvas();
  drawFace(x2, heightImg, "#5a5a5a", 5);
  const [c3, x3] = canvas(512);
  x3.fillStyle = "#000";
  x3.fillRect(0, 0, 512, 512);
  x3.filter = "blur(2px)";
  const s = 512 * 1.04;
  x3.drawImage(glowImg, (512 - s) / 2 - 4, (512 - s) / 2 - 2, s, s);
  return { map: texture(c1, true), bump: texture(c2, false), glow: texture(c3, true) };
}

/** The reverse: concentric die rings, a tick dial, the ◈ diamond and a legend around the rim. */
export function reverseMaps(fontFamily: string): FaceMaps {
  const draw = (ctx: CanvasRenderingContext2D, mode: "color" | "height") => {
    const H = mode === "height";
    const field = H ? "#5a5a5a" : "#D3A24C";
    const raised = H ? "#e6e6e6" : "#F0CD7C";
    const groove = H ? "#2c2c2c" : "#7A5518";
    ctx.fillStyle = field;
    ctx.fillRect(0, 0, 1024, 1024);
    ctx.translate(512, 512);
    ctx.lineCap = "round";
    // Rings
    for (const [r, w, c] of [
      [455, 6, raised],
      [360, 3, groove],
      [300, 4, raised],
      [150, 3, groove],
    ] as const) {
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.lineWidth = w;
      ctx.strokeStyle = c;
      ctx.stroke();
    }
    // Tick dial between the inner rings
    for (let i = 0; i < 72; i++) {
      const a = (i / 72) * Math.PI * 2;
      const long = i % 6 === 0;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 308, Math.sin(a) * 308);
      ctx.lineTo(Math.cos(a) * (long ? 350 : 332), Math.sin(a) * (long ? 350 : 332));
      ctx.lineWidth = long ? 5 : 3;
      ctx.strokeStyle = raised;
      ctx.stroke();
    }
    // Diamond
    ctx.beginPath();
    ctx.moveTo(0, -112);
    ctx.lineTo(92, 0);
    ctx.lineTo(0, 112);
    ctx.lineTo(-92, 0);
    ctx.closePath();
    ctx.fillStyle = raised;
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(0, -58);
    ctx.lineTo(48, 0);
    ctx.lineTo(0, 58);
    ctx.lineTo(-48, 0);
    ctx.closePath();
    ctx.fillStyle = groove;
    ctx.fill();
    // Legend around the rim
    const text = "AETHROS · ELYSIUM · 3333 · HYPE · ";
    ctx.font = `600 50px ${fontFamily}`;
    ctx.fillStyle = raised;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const step = (Math.PI * 2) / text.length;
    for (let i = 0; i < text.length; i++) {
      ctx.save();
      ctx.rotate(i * step - Math.PI / 2);
      ctx.translate(0, -408);
      ctx.fillText(text[i], 0, 0);
      ctx.restore();
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  };
  const [c1, x1] = canvas();
  draw(x1, "color");
  const [c2raw, x2raw] = canvas();
  draw(x2raw, "height");
  const [c2, x2] = canvas();
  x2.filter = "blur(4px)";
  x2.drawImage(c2raw, 0, 0);
  const [c3, x3] = canvas(16);
  x3.fillStyle = "#000";
  x3.fillRect(0, 0, 16, 16);
  return { map: texture(c1, true), bump: texture(c2, false), glow: texture(c3, true) };
}

/** Vertical reeding for the coin's edge band. */
export function reedingMap(): THREE.Texture {
  const [c, x] = canvas(64);
  for (let i = 0; i < 64; i++) {
    const v = 128 + Math.round(Math.sin((i / 64) * Math.PI * 2) * 110);
    x.fillStyle = `rgb(${v},${v},${v})`;
    x.fillRect(i, 0, 1, 64);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(140, 1);
  return t;
}

/** Soft radial sprite for the halo behind the coin. */
export function haloMap(): THREE.Texture {
  const [c, x] = canvas(256);
  const g = x.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.25, "rgba(255,255,255,0.35)");
  g.addColorStop(0.6, "rgba(255,255,255,0.08)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  x.fillStyle = g;
  x.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
