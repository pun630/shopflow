export type Product = {
  id: number;
  name: string;
  description: string;
  category: string;
  price: string;
  stock: number;
  active: boolean;
  created_at: string;
  sales_count?: number;
};

export type ProductListing = Omit<Product, "id"> & { id?: number };

export const productCategories = ["Decor", "Lighting", "Textiles", "Storage", "Kitchen", "Stationery"] as const;
export type ProductCategory = typeof productCategories[number];

export const orderStatuses = ["placed", "processing", "shipped", "completed", "cancelled"] as const;
export type OrderStatus = typeof orderStatuses[number];

export type Order = {
  id: number;
  customer: string;
  status: OrderStatus;
  total: string;
  created_at: string;
  items: { id: number; product_name: string; quantity: number }[];
};

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
export const money = (value: string | number) => usd.format(Number(value));

const featured = new Map([
  ["Olive Stoneware Vase", "olive-stoneware-vase"],
  ["Arc Table Lamp", "arc-table-lamp"],
  ["Everyday Linen Throw", "everyday-linen-throw"],
  ["Maple Desk Tray", "maple-desk-tray"],
  ["Ridge Glass Set", "ridge-glass-set"],
  ["Field Notes Journal", "field-notes-journal"],
]);
const featuredNames = [...featured.keys()];

const productPhotos = new Map<string, string>([
  ...Array.from(featured, ([name, filename]) => [name, `${filename}.jpg`] as [string, string]),
  ["Sculpted Bud Vase", "sculpted-bud-vase.webp"],
  ["Hand-thrown Planter", "hand-thrown-planter.webp"],
  ["Petal Candle Holder", "petal-candle-holder.webp"],
  ["Lantern Bedside Light", "lantern-bedside-light.webp"],
  ["Brass Wall Sconce", "brass-wall-sconce.webp"],
  ["Waffle Cotton Cushion Cover", "waffle-cotton-cushion-cover.webp"],
  ["Olive Stripe Table Runner", "olive-stripe-table-runner.webp"],
  ["Woven Market Basket", "woven-market-basket.webp"],
  ["Oak Keepsake Box", "oak-keepsake-box.webp"],
  ["Hand-glazed Mug Pair", "hand-glazed-mug-pair.webp"],
  ["Maple Serving Board", "maple-serving-board.webp"],
  ["Stoneware Breakfast Bowl", "stoneware-breakfast-bowl.webp"],
  ["Weekly Desk Planner", "weekly-desk-planner.webp"],
  ["Brass Click Pen", "brass-click-pen.webp"],
]);

export function productPhoto(name: string) {
  const filename = productPhotos.get(name);
  return filename ? `/products/lifestyle/${filename}` : undefined;
}

export function productPhotoSet(name: string) {
  const photo = productPhoto(name);
  if (!photo) return undefined;
  const stem = photo.replace(/\.[^.]+$/, "");
  return {
    src: photo,
    srcSet: [256, 320, 400, 480, 560, 640, 800].map(width => stem + "-" + width + ".webp " + width + "w").join(", "),
    sizes: "(max-width: 565px) 41vw, (max-width: 980px) 30vw, (max-width: 1560px) 17vw, 260px",
  };
}

export function productThumbnail(name: string) {
  const photo = productPhoto(name);
  return photo ? `${photo.replace(/\.[^.]+$/, "")}-320.webp` : undefined;
}

export function storefrontProducts(products: ProductListing[], collection: "home" | "popular" | "new" | "all") {
  const rank = (name: string) => featured.has(name) ? featuredNames.indexOf(name) : featured.size;
  const available = products.filter(product => product.active);

  if (collection === "new") {
    available.sort((a, b) => b.created_at.localeCompare(a.created_at) || a.name.localeCompare(b.name));
    return available.slice(0, 10);
  }

  if (collection === "home" || collection === "popular") {
    const mostOrdered = available.filter(product => (product.sales_count ?? 0) > 0)
      .sort((a, b) => (b.sales_count ?? 0) - (a.sales_count ?? 0) || rank(a.name) - rank(b.name));
    const orderedIds = new Set(mostOrdered.map(product => product.id));
    const rest = available.filter(product => !orderedIds.has(product.id))
      .sort((a, b) => rank(a.name) - rank(b.name));
    const ordered = mostOrdered.length ? [...mostOrdered, ...rest] : [...available].sort((a, b) => rank(a.name) - rank(b.name));
    return collection === "home" ? ordered.slice(0, 6) : ordered.slice(0, 5);
  }

  return available.sort((a, b) => rank(a.name) - rank(b.name));
}
