import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const root = process.cwd();
const svg = path.join(root, "public", "kraftwood_logo.svg");
const densities = [
  ["mdpi", 1],
  ["hdpi", 1.5],
  ["xhdpi", 2],
  ["xxhdpi", 3],
  ["xxxhdpi", 4],
];

async function png(size) {
  return sharp(svg).resize(size, size).png().toBuffer();
}

async function writeMipmap(folder, name, size) {
  const dir = path.join(root, "android", "app", "src", "main", "res", folder);
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, name), await png(size));
}

const resources = path.join(root, "resources");
await mkdir(resources, { recursive: true });
await writeFile(path.join(resources, "icon.png"), await png(1024));

for (const [folder, d] of densities) {
  await writeMipmap(`mipmap-${folder}`, "ic_launcher.png", Math.round(48 * d));
  await writeMipmap(`mipmap-${folder}`, "ic_launcher_round.png", Math.round(48 * d));
  await writeMipmap(`mipmap-${folder}`, "ic_launcher_foreground.png", Math.round(108 * d));
}

console.log("Wrote Kraftwood launcher icons");
