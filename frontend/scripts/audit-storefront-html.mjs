import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';

const routes = [
  { route: '/', file: 'index.html', expectedProducts: 6 },
  { route: '/shop', file: 'shop.html', expectedProducts: 20 },
  { route: '/new', file: 'new.html', expectedProducts: 10 },
  { route: '/popular', file: 'popular.html', expectedProducts: 5 },
];

const productRows = [];
const expectedSizes = '(max-width: 565px) 46vw, (max-width: 980px) 30vw, (max-width: 1560px) 17vw, 260px';
for (const route of routes) {
  const html = await readFile(path.resolve('.next/server/app', route.file), 'utf8');
  const cards = [...html.matchAll(/<article class="product"[^>]*>([\s\S]*?)<\/article>/g)].map(([, markup]) => {
    const name = markup.match(/<h3[^>]*>([\s\S]*?)<\/h3>/)?.[1]?.replace(/<[^>]+>/g, '').trim() ?? null;
    const price = markup.match(/<div class="product-purchase-row"><strong>([^<]+)<\/strong>/)?.[1] ?? null;
    const image = markup.match(/<img class="product-image"[^>]*>/)?.[0] ?? '';
    const pictureSource = markup.match(/<source type="image\/webp"[^>]*>/)?.[0] ?? '';
    return {
      name,
      price,
      imageUrl: image.match(/\ssrc="([^"]+)"/)?.[1] ?? null,
      srcSet: pictureSource.match(/\ssrcSet="([^"]+)"/)?.[1] ?? null,
      sizes: pictureSource.match(/\ssizes="([^"]+)"/)?.[1] ?? null,
    };
  });
  const preloadLinks = [...html.matchAll(/<link rel="preload" as="image" type="image\/webp"[^>]*>/g)].map(([markup]) => ({
    url: markup.match(/\shref="([^"]+)"/)?.[1] ?? null,
    srcSet: markup.match(/\simageSrcSet="([^"]+)"/)?.[1] ?? null,
    media: markup.match(/\smedia="([^"]+)"/)?.[1] ?? null,
  }));
  const heroImageUrl = html.match(/<img class="hero-image"[^>]*\ssrc="([^"]+)"/)?.[1] ?? null;
  const heroWebpPreload = [...html.matchAll(/<link rel="preload" as="image" type="image\/webp"[^>]*>/g)]
    .some(([markup]) => markup.includes("shopflow-hero-market-") && markup.includes("imageSrcSet"));
  const heroPaperPreload = [...html.matchAll(/<link rel="preload" as="image" type="image\/webp"[^>]*>/g)]
    .some(([markup]) => markup.includes("href=\"/shopflow-hero-paper.webp\""));
  const complete = cards.length === route.expectedProducts && cards.every(card => card.name && card.price && card.imageUrl && card.srcSet);
  if (!complete) throw new Error(`Static HTML is missing product content for ${route.route}.`);
  if (route.route === "/" && !heroWebpPreload) throw new Error("The responsive WebP hero preload is missing from the home page.");
  if (route.route === "/" && !heroPaperPreload) throw new Error("The CSS hero background preload is missing from the home page.");
  if (cards.some(card => card.sizes !== expectedSizes)) throw new Error(`Product image sizes do not match the storefront grid on ${route.route}.`);
  const responsiveAboveFoldPreloadCandidates = {
    mobile: preloadLinks.filter(link => link.media === '(max-width: 565px)').length,
    tablet: preloadLinks.filter(link => link.media === '(min-width: 566px) and (max-width: 980px)').length,
    desktop: preloadLinks.filter(link => link.media === '(min-width: 981px)').length,
  };
  const expectedPreloads = {
    mobile: Math.min(route.expectedProducts, route.route === '/' ? 2 : 6),
    tablet: Math.min(route.expectedProducts, route.route === '/' ? 3 : 9),
    desktop: Math.min(route.expectedProducts, route.route === '/' ? 6 : 18),
  };
  if (Object.keys(expectedPreloads).some(width => responsiveAboveFoldPreloadCandidates[width] !== expectedPreloads[width])) {
    throw new Error(`Responsive above-fold preloads do not match the storefront grid on ${route.route}.`);
  }
  productRows.push({
    route: route.route,
    productCount: cards.length,
    allCardsHaveNamePriceAndImageBeforeJavaScript: complete,
    products: cards,
    heroImageUrl,
    heroWebpPreload,
    heroPaperPreload,
    responsiveAboveFoldPreloadCandidates,
  });
}

const report = { createdAt: new Date().toISOString(), source: 'Next.js production HTML before browser JavaScript runs', routes: productRows };
const outputPath = path.resolve('performance/static-html-audit.json');
await mkdir(path.dirname(outputPath), { recursive: true });
await writeFile(outputPath, JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({ outputPath, routes: productRows.map(({ route, productCount, allCardsHaveNamePriceAndImageBeforeJavaScript, responsiveAboveFoldPreloadCandidates }) => ({ route, productCount, allCardsHaveNamePriceAndImageBeforeJavaScript, responsiveAboveFoldPreloadCandidates })) }, null, 2));
