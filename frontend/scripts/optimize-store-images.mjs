import { readdir } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const publicDir = path.resolve("public");
const productDir = path.join(publicDir, "products/lifestyle");
const productFiles = (await readdir(productDir))
  .filter(file => /\.(?:jpe?g|webp)$/i.test(file) && !/\-\d+\.webp$/i.test(file));

for (const file of productFiles) {
  const source = path.join(productDir, file);
  const stem = path.basename(file, path.extname(file));
  for (const width of [256, 320, 400, 480, 560, 640, 800]) {
    await sharp(source)
      .resize({ width, withoutEnlargement: true })
      .webp({ quality: width === 256 ? 64 : width === 400 ? 60 : width === 560 ? 68 : width === 480 ? 76 : 82, effort: 5 })
      .toFile(path.join(productDir, `${stem}-${width}.webp`));
  }
}

const heroSource = path.join(publicDir, "shopflow-hero-market.jpg");
for (const width of [640, 780, 1024, 1672]) {
  await sharp(heroSource)
    .resize({ width, withoutEnlargement: true })
    .webp({ quality: width === 780 ? 36 : 84, effort: 5 })
    .toFile(path.join(publicDir, `shopflow-hero-market-${width}.webp`));
}
await sharp(heroSource)
  .resize({ width: 640, withoutEnlargement: true })
  .webp({ quality: 36, effort: 5 })
  .toFile(path.join(publicDir, "shopflow-hero-market-mobile.webp"));
for (const width of [780, 1170, 1350, 1360]) {
  await sharp(heroSource)
    .resize({ width, withoutEnlargement: true })
    .webp({ quality: 32, effort: 6 })
    .toFile(path.join(publicDir, `shopflow-hero-market-mobile-${width}.webp`));
}
for (const width of [1170, 1360, 1672]) {
  await sharp(heroSource)
    .resize({ width, withoutEnlargement: true })
    .avif({ quality: 35, effort: 6 })
    .toFile(path.join(publicDir, `shopflow-hero-market-highdpr-${width}.avif`));
}

await sharp(path.join(publicDir, "shopflow-hero-paper.jpg"))
  .resize({ width: 768, withoutEnlargement: true })
  .webp({ quality: 70, effort: 5 })
  .toFile(path.join(publicDir, "shopflow-hero-paper.webp"));

const aboutSource = path.join(publicDir, "shopflow-about-story.jpg");
for (const width of [640, 960, 1170, 1440, 1672]) {
  await sharp(aboutSource)
    .resize({ width, withoutEnlargement: true })
    .avif({ quality: 48, effort: 5 })
    .toFile(path.join(publicDir, "shopflow-about-story-" + width + ".avif"));
  await sharp(aboutSource)
    .resize({ width, withoutEnlargement: true })
    .webp({ quality: 76, effort: 5 })
    .toFile(path.join(publicDir, "shopflow-about-story-" + width + ".webp"));
}

await sharp(path.join(publicDir, "shopflow-olive-sprig.png"))
  .webp({ quality: 90, effort: 6 })
  .toFile(path.join(publicDir, "shopflow-olive-sprig.webp"));

console.log(`Generated responsive WebP images from ${productFiles.length} product photos and the storefront hero.`);
