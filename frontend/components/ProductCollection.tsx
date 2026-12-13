"use client";

import { money, productPhoto, storefrontProducts } from "../lib/store";
import Link from "next/link";
import { useState } from "react";
import { useShop } from "./ShopProvider";
import { CartIcon, OliveSprig } from "./StoreArt";
import { productCategories } from "../lib/store";

type CollectionMode = "home" | "popular" | "new" | "all";

export function ProductCollection({ mode = "all" }: { mode?: CollectionMode }) {
  const { catalog, refreshProducts, quantities, cartReady, checkingOut, addItem, removeItem } = useShop();
  const [selectedCategory, setSelectedCategory] = useState("All");
  const source = mode === "home" || mode === "popular" ? catalog.popularProducts : catalog.products;
  const sortedProducts = storefrontProducts(source.length ? source : catalog.products, mode);
  const products = mode === "all" && selectedCategory !== "All"
    ? sortedProducts.filter(product => product.category === selectedCategory)
    : sortedProducts;
  const heading = mode === "home" ? "Popular right now"
    : mode === "popular" ? "Bestsellers"
    : mode === "new" ? "New arrivals"
    : "Shop";

  return (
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
            All <span>{catalog.products.filter(product => product.active).length}</span>
          </button>
          {productCategories.map(category => {
            const count = catalog.products.filter(product => product.active && product.category === category).length;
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

      {catalog.status === "error" && (
        <div className="catalog-state">
          <p role="alert">We couldn’t load the collection.</p>
          <button type="button" className="text-button" onClick={() => void refreshProducts()}>Try again</button>
        </div>
      )}
      {products.length ? (
        <div className="product-grid">
          {products.map(product => {
            const image = productPhoto(product.name);
            const quantity = quantities[product.id] ?? 0;
            const atLimit = quantity >= product.stock;

            return (
              <article className="product" key={product.id}>
                <div className="product-art">
                  {image ? (
                    <img className="product-image" src={image} alt={product.name} loading="lazy" decoding="async" />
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
                          disabled={checkingOut} onClick={() => removeItem(product.id)}>−</button>
                        <span className="product-quantity-count" aria-live="polite">{quantity}</span>
                        <button type="button" className="product-quantity-button" aria-label={`Add one ${product.name}`}
                          disabled={!cartReady || checkingOut || atLimit || catalog.status === "error"}
                          onClick={() => addItem(product)}>+</button>
                      </div>
                    ) : (
                      <button className="add-button" type="button" onClick={() => addItem(product)}
                        aria-label={`Add ${product.name} to cart`}
                        disabled={!cartReady || checkingOut || atLimit || catalog.status === "error"}>
                        <CartIcon />
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : catalog.status !== "error" && (
        <div className="catalog-state">
          {catalog.status === "loading" ? <p role="status">Loading the collection…</p> : <p>No products available yet.</p>}
        </div>
      )}
      {mode === "home" && products.length > 0 && (
        <div className="collection-link-wrap">
          <Link className="shop-text-link" href="/popular">See all bestsellers <span aria-hidden="true">↗</span></Link>
        </div>
      )}
    </section>
  );
}
