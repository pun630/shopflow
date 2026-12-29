import type { Metadata } from "next";
import { ProductCollection } from "../../components/ProductCollection";
import { catalogPreviewProducts } from "../../lib/catalog-preview";
import { productPhotoSet, storefrontProducts } from "../../lib/store";

export const metadata: Metadata = { title: "Shop" };

export default function ShopPage() {
  const products = storefrontProducts(catalogPreviewProducts, "all");
  const preloadBreakpoints = [
    { count: 6, media: "(max-width: 565px)" },
    { count: 9, media: "(min-width: 566px) and (max-width: 980px)" },
    { count: 18, media: "(min-width: 981px)" },
  ];

  return (
    <>
      {preloadBreakpoints.flatMap(({ count, media }) => products.slice(0, count).flatMap((product, index) => {
        const image = productPhotoSet(product.name);
        if (!image) return [];
        return [
          <link key={`${product.name}-${index}-${count}`} rel="preload" as="image" type="image/webp"
            href={image.src} imageSrcSet={image.srcSet} imageSizes={image.sizes} media={media} fetchPriority="high" />,
        ];
      }))}
      <ProductCollection mode="all" />
    </>
  );
}
