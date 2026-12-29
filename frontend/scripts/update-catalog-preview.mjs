import { writeFile } from "node:fs/promises";
import path from "node:path";

const apiBase = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api").replace(/\/+$/, "");
const fetchPublicList = async route => {
  const response = await fetch(`${apiBase}${route}`, { headers: { Accept: "application/json" } });
  if (!response.ok) throw new Error(`Could not refresh ${route} (HTTP ${response.status}).`);
  const products = await response.json();
  if (!Array.isArray(products)) throw new Error(`${route} did not return a product list.`);
  return products;
};

const [products, popularProducts] = await Promise.all([
  fetchPublicList("/products/"),
  fetchPublicList("/products/popular/"),
]);
const salesById = new Map(popularProducts.map(product => [product.id, product.sales_count ?? 0]));
const snapshot = {
  generatedAt: new Date().toISOString(),
  products: products.map(product => ({ ...product, sales_count: salesById.get(product.id) ?? 0 })),
  popularProducts,
};

await writeFile(
  path.resolve("lib/catalog-preview.json"),
  `${JSON.stringify(snapshot, null, 2)}\n`,
);
console.log(`Saved ${snapshot.products.length} public products and ${snapshot.popularProducts.length} popularity entries to lib/catalog-preview.json.`);
