// Renders the app icons from the brand logo. Run after changing public/brand/logo.svg
// (`npm run icons`) and commit the output.
//   app/icon.png        256 px, transparent (favicon and tab icon)
//   app/apple-icon.png  180 px on ink, for home screens
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const web = join(dirname(fileURLToPath(import.meta.url)), "..");
const logo = join(web, "public", "brand", "logo.svg");
const render = (size) => sharp(logo, { density: Math.ceil((72 * size) / 64) * 2 }).resize(size, size).png();

await render(256).toFile(join(web, "app", "icon.png"));
const inner = await render(140).toBuffer();
await sharp({ create: { width: 180, height: 180, channels: 4, background: "#0B1020" } })
  .composite([{ input: inner, left: 20, top: 20 }])
  .png()
  .toFile(join(web, "app", "apple-icon.png"));
console.log("icons written");
