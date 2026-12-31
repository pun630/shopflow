"use client";

import { money, productPhotoSet, storefrontProducts } from "../lib/store";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useShop } from "./ShopProvider";
import { CartIcon, OliveSprig } from "./StoreArt";
import { productCategories } from "../lib/store";
import { catalogPreviewProducts } from "../lib/catalog-preview";

type CollectionMode = "home" | "popular" | "new" | "all";
type ProductPhoto = NonNullable<ReturnType<typeof productPhotoSet>>;

function ProductPhotoImage({ image, name, eager, highPriority, defer }: {
  image: ProductPhoto;
  name: string;
  eager: boolean;
  highPriority: boolean;
  defer: boolean;
}) {
  const imageRef = useRef<HTMLImageElement>(null);
  const [sourceReady, setSourceReady] = useState(!defer);

  useEffect(() => {
    if (!defer || sourceReady) return;
    const element = imageRef.current;
    if (!element) return;
    if (typeof IntersectionObserver === "undefined") {
      setSourceReady(true);
      return;
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setSourceReady(true);
        observer.disconnect();
      }
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [defer, sourceReady]);

  const active = !defer || sourceReady;
  return (
    <picture>
      <source type="image/webp" srcSet={active ? image.srcSet : undefined} sizes={image.sizes} />
      <img ref={imageRef} className="product-image" src={active ? image.src : undefined}
        alt={name} width={800} height={800}
        loading={defer && sourceReady ? "eager" : eager ? "eager" : "lazy"}
        decoding="async"
        fetchPriority={defer && !sourceReady ? "low" : highPriority ? "high" : eager ? "auto" : "low"} />
    </picture>
  );
}

export function ProductCollection({ mode = "all" }: { mode?: CollectionMode }) {
  const { catalog, refreshProducts, quantities, cartReady, checkingOut, addItem, removeItem } = useShop();
  const [selectedCategory, setSelectedCategory] = useState("All");
  const [viewportBand, setViewportBand] = useState<"mobile" | "tablet" | "desktop">("mobile");
  useEffect(() => {
    const mobile = window.matchMedia("(max-width: 565px)");
    const tablet = window.matchMedia("(min-width: 566px) and (max-width: 980px)");
    const updateBand = () => setViewportBand(mobile.matches ? "mobile" : tablet.matches ? "tablet" : "desktop");
    updateBand();
    mobile.addEventListener("change", updateBand);
    tablet.addEventListener("change", updateBand);
    return () => {
      mobile.removeEventListener("change", updateBand);
      tablet.removeEventListener("change", updateBand);
    };
  }, []);
  useEffect(() => {
    const section = document.querySelector(".catalog");
    if (!section) return;
    const observer = new IntersectionObserver(([entry]) => {
      section.classList.toggle("is-in-view", entry.isIntersecting);
    }, { rootMargin: "80px", threshold: 0 });
    observer.observe(section);
    return () => observer.disconnect();
  }, []);
  const hasLiveCatalog = catalog.status === "ready" || catalog.popularStatus === "ready";
  const cachedProducts = catalog.products.length || catalog.status === "ready"
    ? catalog.products
    : catalogPreviewProducts;
  const currentProducts = catalog.status === "ready"
    ? catalog.products
    : catalog.popularStatus === "ready"
      ? catalog.popularProducts
      : cachedProducts;
  const displayProducts = hasLiveCatalog ? currentProducts : cachedProducts;
  const popularity = new Map(catalog.popularProducts.map(product => [product.id, product.sales_count ?? 0]));
  const previewPopularity = new Map(catalogPreviewProducts.map(product => [product.id, product.sales_count ?? 0]));
  const sortedProducts = storefrontProducts(currentProducts.map(product => ({
    ...product,
    sales_count: product.id === undefined
      ? product.sales_count
      : catalog.popularStatus === "ready"
        ? popularity.get(product.id) ?? product.sales_count ?? 0
        : previewPopularity.get(product.id) ?? product.sales_count ?? 0,
  })), mode);
  const products = mode === "all" && selectedCategory !== "All"
    ? sortedProducts.filter(product => product.category === selectedCategory)
    : sortedProducts;
  const aboveFoldPreloadBreakpoints = [
    { count: mode === "home" ? 2 : 6, media: "(max-width: 565px)" },
    { count: mode === "home" ? 2 : 9, media: "(min-width: 566px) and (max-width: 980px)" },
    { count: mode === "home" ? 6 : 18, media: "(min-width: 981px)" },
  ];
  const aboveFoldPreloads = aboveFoldPreloadBreakpoints.flatMap(({ count, media }) =>
    products.slice(0, count).flatMap((product, index) => {
      const image = productPhotoSet(product.name);
      if (!image) return [];
      return [{
        key: `${product.id ?? product.name}-${index}-${count}`,
        href: image.src,
        imageSrcSet: image.srcSet,
        imageSizes: image.sizes,
        media,
        priority: mode === "home" ? (count === 6 || index < 2) ? "high" as const : "auto" as const
          : index < 6 ? "high" as const : "auto" as const,
      }];
    }),
  );
  const heading = mode === "home" ? "Popular right now"
    : mode === "popular" ? "Bestsellers"
    : mode === "new" ? "New arrivals"
    : "Shop";
  const eagerImageCount = mode === "home"
    ? 6
    : viewportBand === "desktop" ? 18 : viewportBand === "tablet" ? 9 : 6;
  const highPriorityImageCount = mode === "home" ? 2 : 6;

  return (
    <>
      {aboveFoldPreloads.map(image => (
        <link key={image.key} rel="preload" as="image" type="image/webp" href={image.href}
          imageSrcSet={image.imageSrcSet} imageSizes={image.imageSizes} media={image.media}
          fetchPriority={image.priority} />
      ))}
      <section className={`catalog${mode === "home" ? " catalog-featured" : ""}`} aria-labelledby="catalog-heading">
      <div className="catalog-foliage" aria-hidden="true">
        <OliveSprig className="catalog-sprig sprig-top-left" />
        <OliveSprig className="catalog-sprig sprig-top-right" />
        <OliveSprig className="catalog-sprig sprig-bottom-left" />
        <OliveSprig className="catalog-sprig sprig-bottom-right" />
      </div>
      <div className="catalog-title">
        <OliveSprig className="title-leaf title-leaf-left" />
        {mode === "home" ? <h2 id="catalog-heading">{heading}</h2> : <h1 id="catalog-heading">{heading}</h1>}
        <OliveSprig className="title-leaf" />
      </div>

      {mode === "all" && (
        <nav className="category-filters" aria-label="Filter products by category">
          <button type="button" className={selectedCategory === "All" ? "category-filter is-selected" : "category-filter"}
            aria-pressed={selectedCategory === "All"} onClick={() => setSelectedCategory("All")}>
            All <span>{displayProducts.filter(product => product.active).length}</span>
          </button>
          {productCategories.map(category => {
            const count = displayProducts.filter(product => product.active && product.category === category).length;
            return count > 0 && (
              <button key={category} type="button"
                className={selectedCategory === category ? "category-filter is-selected" : "category-filter"}
                aria-pressed={selectedCategory === category} onClick={() => setSelectedCategory(category)}>
                {category} <span>{count}</span>
              </button>
            );
          })}
        </nav>
      )}

      {catalog.status === "error" && catalog.popularStatus === "error" && (
        <div className="catalog-state">
          <p role="alert">We couldn’t load the collection.</p>
          <button type="button" className="text-button" onClick={() => void refreshProducts()}>Try again</button>
        </div>
      )}
      {products.length ? (
        <div className="product-grid">
          {products.map((product, index) => {
            const image = productPhotoSet(product.name);
            const quantity = product.id === undefined ? 0 : quantities[product.id] ?? 0;
            const atLimit = quantity >= product.stock;
            const canAdd = typeof product.id === "number" && hasLiveCatalog;
            const eagerImage = index < eagerImageCount;
            const highPriorityImage = index < highPriorityImageCount;
            // Keep a server-rendered src and let native loading="lazy" defer off-screen images.
            // Withholding src behind hydration leaves desktop cards blank during a cold 4G visit.
            const deferImage = false;

            return (
              <article className="product" key={product.id ?? product.name}>
                <div className="product-art">
                  {image ? (
                    <ProductPhotoImage image={image} name={product.name} eager={eagerImage}
                      highPriority={highPriorityImage} defer={deferImage} />
                  ) : (
                    <div className="product-placeholder"><OliveSprig className="product-placeholder-sprig" /></div>
                  )}
                  {product.stock === 0 && <span className="product-unavailable">Sold out</span>}
                </div>
                <div className="product-meta">
                  {mode === "all" && <span className="product-category">{product.category}</span>}
                  <h3>{product.name}</h3>
                  <div className="product-purchase-row">
                    <strong>{money(product.price)}</strong>
                    {quantity > 0 ? (
                      <div className="product-quantity" role="group" aria-label={`Quantity for ${product.name}`}
                        data-product-quantity={quantity}>
                        <button type="button" className="product-quantity-button" aria-label={`Remove one ${product.name}`}
                          disabled={checkingOut} onClick={() => product.id !== undefined && removeItem(product.id)}>−</button>
                        <span className="product-quantity-count" aria-live="polite">{quantity}</span>
                        <button type="button" className="product-quantity-button" aria-label={`Add one ${product.name}`}
                          disabled={!canAdd || !cartReady || checkingOut || atLimit}
                          onClick={() => addItem(product)}>+</button>
                      </div>
                    ) : (
                      <button className="add-button" type="button" onClick={() => addItem(product)}
                        aria-label={`Add ${product.name} to cart`}
                        disabled={!canAdd || !cartReady || checkingOut || atLimit}>
                        <CartIcon />
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : !(catalog.status === "error" && catalog.popularStatus === "error") && (
        <div className="catalog-state">
          {!hasLiveCatalog ? <p role="status">Loading the collection…</p> : <p>No products available yet.</p>}
        </div>
      )}
      {mode === "home" && products.length > 0 && (
        <div className="collection-link-wrap">
          <Link className="shop-text-link" href="/popular">See all bestsellers <span aria-hidden="true">↗</span></Link>
        </div>
      )}
      </section>
    </>
  );
}
