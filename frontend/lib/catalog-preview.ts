import snapshot from "./catalog-preview.json";
import type { ProductListing } from "./store";

export const catalogPreviewProducts = snapshot.products as ProductListing[];
