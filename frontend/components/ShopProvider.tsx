"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { api } from "../lib/api";
import { catalogPreviewProducts } from "../lib/catalog-preview";
import type { Order, Product, ProductListing } from "../lib/store";
import { useAuth } from "../lib/useAuth";

type Quantities = Record<number, number>;
type AddedItem = { product: ProductListing; quantity: number };
type CartState = { quantities: Quantities; productNames: Record<number, string>; addedItem: AddedItem | null };
type CartLine = { id: number; product?: ProductListing; productName?: string; quantity: number };
type Catalog = {
  products: Product[];
  popularProducts: Product[];
  status: "loading" | "ready" | "error";
  popularStatus: "loading" | "ready" | "error";
};
type CatalogCache = "shopflow-public-products-v1" | "shopflow-public-popular-v1";
type CheckoutIntent = { userId: number; signature: string; key: string };

const cartKey = "shopflow-cart";
const cartNamesKey = "shopflow-cart-product-names";
const productsCacheKey: CatalogCache = "shopflow-public-products-v1";
const popularCacheKey: CatalogCache = "shopflow-public-popular-v1";
const emptyCart: Quantities = {};
const emptyCatalog: Catalog = { products: [], popularProducts: [], status: "loading", popularStatus: "loading" };

function readCart(): Quantities {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(cartKey) ?? "null");
    if (!stored || typeof stored !== "object" || Array.isArray(stored)) return {};

    return Object.fromEntries(Object.entries(stored).filter(([id, quantity]) =>
      /^[1-9]\d*$/.test(id) && Number.isSafeInteger(Number(id)) &&
      typeof quantity === "number" && Number.isSafeInteger(quantity) && quantity > 0,
    ));
  } catch {
    return {};
  }
}

function readCartProductNames(): Record<number, string> {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(cartNamesKey) ?? "null");
    if (!stored || typeof stored !== "object" || Array.isArray(stored)) return {};
    return Object.fromEntries(Object.entries(stored).filter(([id, name]) =>
      /^[1-9]\d*$/.test(id) && Number.isSafeInteger(Number(id)) && typeof name === "string",
    ).map(([id, name]) => [Number(id), name as string]));
  } catch {
    return {};
  }
}

function isProduct(value: unknown): value is Product {
  if (!value || typeof value !== "object") return false;
  const product = value as Partial<Product>;
  return Number.isSafeInteger(product.id) && Number(product.id) > 0 &&
    typeof product.name === "string" && typeof product.description === "string" &&
    typeof product.category === "string" && typeof product.price === "string" &&
    Number.isSafeInteger(product.stock) && Number(product.stock) >= 0 &&
    typeof product.active === "boolean" && typeof product.created_at === "string";
}

function readCachedProducts(key: CatalogCache): Product[] | null {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(key) ?? "null");
    if (!stored || typeof stored !== "object" || !("products" in stored)) return null;
    const products = (stored as { products?: unknown }).products;
    return Array.isArray(products) && products.every(isProduct) ? products : null;
  } catch {
    return null;
  }
}

function cachePublicProducts(key: CatalogCache, products: Product[]) {
  try {
    localStorage.setItem(key, JSON.stringify({ savedAt: Date.now(), products }));
  } catch {
    // The page remains usable when browser storage is unavailable.
  }
}

function createIdempotencyKey() {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map(value => value.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function canFulfill(line: CartLine) {
  return Boolean(line.product?.active && line.product.stock >= line.quantity);
}

function useStore() {
  const auth = useAuth();
  const token = auth.session?.token ?? null;
  const isStaff = auth.session?.user.is_staff ?? false;
  const authRef = useRef({ token, isStaff });
  authRef.current = { token, isStaff };
  const [catalog, setCatalog] = useState<Catalog>(emptyCatalog);
  const [cart, setCart] = useState<CartState | null>(null);
  const [checkingOut, setCheckingOut] = useState(false);
  const [checkoutNotice, setCheckoutNotice] = useState("");
  const pendingCheckout = useRef(false);
  const checkoutIntent = useRef<CheckoutIntent | null>(null);
  const catalogRequest = useRef(0);
  const catalogScope = useRef<"public" | "staff">("public");
  const previousToken = useRef(token);
  const cartReady = cart !== null;
  const quantities = cart?.quantities ?? emptyCart;
  const hasLiveCatalog = catalog.status === "ready" || catalog.popularStatus === "ready";

  useEffect(() => {
    setCart({ quantities: readCart(), productNames: readCartProductNames(), addedItem: null });
  }, []);

  useEffect(() => {
    if (!cartReady) return;
    try {
      localStorage.setItem(cartKey, JSON.stringify(quantities));
      localStorage.setItem(cartNamesKey, JSON.stringify(cart?.productNames ?? {}));
    } catch {
      // The cart can still be used while browser storage is unavailable.
    }
  }, [cartReady, cart?.productNames, quantities]);

  const refreshProducts = useCallback(async (includeStaff = false) => {
    const currentAuth = authRef.current;
    const staffToken = includeStaff && currentAuth.isStaff ? currentAuth.token : null;
    const scope = staffToken ? "staff" : "public";
    const request = ++catalogRequest.current;

    if (catalogScope.current !== scope) {
      catalogScope.current = scope;
      setCatalog({ ...emptyCatalog });
    } else {
      setCatalog(previous => ({ ...previous, status: "loading", popularStatus: "loading" }));
    }

    const currentRequest = () => request === catalogRequest.current && scope === catalogScope.current;
    const getProducts = async (path: "/products/" | "/products/popular/", cacheKey: CatalogCache, field: "products" | "popularProducts", statusField: "status" | "popularStatus") => {
      try {
        // Public catalog requests never inherit a staff token from local storage.
        const products = await api<Product[]>(path, {}, staffToken);
        if (!currentRequest()) return;
        setCatalog(previous => currentRequest()
          ? { ...previous, [field]: products, [statusField]: "ready" }
          : previous);
        if (scope === "public") cachePublicProducts(cacheKey, products);
      } catch {
        if (currentRequest()) {
          setCatalog(previous => currentRequest()
            ? { ...previous, [statusField]: "error" }
            : previous);
        }
      }
    };

    await Promise.all([
      getProducts("/products/", productsCacheKey, "products", "status"),
      getProducts("/products/popular/", popularCacheKey, "popularProducts", "popularStatus"),
    ]);
  }, []);

  useEffect(() => {
    if (catalogScope.current === "public") {
      const cachedProducts = readCachedProducts(productsCacheKey);
      const cachedPopularProducts = readCachedProducts(popularCacheKey);
      if (cachedProducts || cachedPopularProducts) {
        setCatalog(previous => ({
          ...previous,
          products: cachedProducts ?? previous.products,
          popularProducts: cachedPopularProducts ?? previous.popularProducts,
        }));
      }
    }

    let cancelled = false;
    let started = false;
    let refreshTimer: number | null = null;
    const startRefresh = () => {
      if (cancelled || started) return;
      started = true;
      if (refreshTimer !== null) window.clearTimeout(refreshTimer);
      void refreshProducts();
    };

    const heroImage = document.querySelector(".hero-image");
    if (heroImage) {
      const visibleImages = Array.from(document.querySelectorAll<HTMLImageElement>(".hero-image, .product-image"))
        .filter(image => {
          const bounds = image.getBoundingClientRect();
          return bounds.width > 0 && bounds.height > 0 && bounds.bottom > 0 && bounds.top < window.innerHeight;
        });
      if (visibleImages.length) {
        refreshTimer = window.setTimeout(startRefresh, 5000);
        void Promise.all(visibleImages.map(image => image.decode().catch(() => undefined))).then(startRefresh);
      } else {
        startRefresh();
      }
    } else {
      startRefresh();
    }

    return () => {
      cancelled = true;
      if (refreshTimer !== null) window.clearTimeout(refreshTimer);
      catalogRequest.current += 1;
    };
  }, [refreshProducts]);

  useEffect(() => {
    if (previousToken.current === token) return;
    previousToken.current = token;
    if (catalogScope.current === "staff" && (!token || !isStaff)) void refreshProducts();
  }, [isStaff, refreshProducts, token]);

  const lines = useMemo(() => {
    const visibleProducts = catalog.status === "ready"
      ? catalog.products
      : catalog.popularStatus === "ready"
        ? catalog.popularProducts
        : catalog.products.length || catalog.status === "error"
          ? catalog.products
          : catalogPreviewProducts;
    const products = new Map(visibleProducts.map(product => [product.id, product]));
    const productNames = cart?.productNames ?? {};
    return Object.entries(quantities).map(([id, quantity]): CartLine => ({
      id: Number(id), quantity, product: products.get(Number(id)), productName: productNames[Number(id)],
    }));
  }, [catalog.products, catalog.popularProducts, catalog.popularStatus, catalog.status, cart?.productNames, quantities]);

  function addItem(product: ProductListing) {
    const productId = product.id;
    if (typeof productId !== "number" || !hasLiveCatalog || pendingCheckout.current) return;
    const freshProducts = catalog.status === "ready" ? catalog.products : catalog.popularProducts;
    const currentProduct = freshProducts.find(item => item.id === productId);
    if (!currentProduct?.active) return;
    setCheckoutNotice("");
    setCart(previous => {
      if (!previous) return previous;
      const quantity = (previous.quantities[productId] ?? 0) + 1;
      if (quantity > currentProduct.stock) return previous;

      return {
        quantities: { ...previous.quantities, [productId]: quantity },
        productNames: { ...previous.productNames, [productId]: currentProduct.name },
        addedItem: { product: currentProduct, quantity },
      };
    });
  }

  function removeItem(id: number, all = false) {
    if (pendingCheckout.current) return;
    setCheckoutNotice("");
    setCart(previous => {
      if (!previous?.quantities[id]) return previous;
      const nextQuantities = { ...previous.quantities };
      const productNames = { ...previous.productNames };
      if (all || nextQuantities[id] === 1) delete nextQuantities[id];
      else nextQuantities[id] -= 1;
      if (!nextQuantities[id]) delete productNames[id];

      return {
        quantities: nextQuantities,
        productNames,
        addedItem: previous.addedItem?.product.id === id ? null : previous.addedItem,
      };
    });
  }

  const dismissAddedItem = useCallback(() => {
    setCart(previous => previous?.addedItem ? { ...previous, addedItem: null } : previous);
  }, []);

  async function checkout() {
    if (!token || pendingCheckout.current || !lines.length) return;
    if (!hasLiveCatalog || !lines.every(canFulfill)) return;

    pendingCheckout.current = true;
    setCheckingOut(true);
    setCheckoutNotice("");
    try {
      const latestProducts = await api<Product[]>("/products/", {}, null);
      const currentProducts = new Map(latestProducts.map(product => [product.id, product]));
      const listingChanged = lines.some(line =>
        line.productName && currentProducts.get(line.id)?.name !== line.productName,
      );
      if (listingChanged) {
        const updatedProductNames: Record<number, string> = {};
        for (const line of lines) {
          const latest = currentProducts.get(line.id);
          if (latest) updatedProductNames[line.id] = latest.name;
          else if (line.productName) updatedProductNames[line.id] = line.productName;
        }
        setCart(previous => previous ? {
          ...previous,
          productNames: { ...previous.productNames, ...updatedProductNames },
        } : previous);
      }
      const priceChanged = lines.some(line =>
        !line.product || currentProducts.get(line.id)?.price !== line.product.price,
      );
      const unavailable = lines.some(line => {
        const product = currentProducts.get(line.id);
        return !product?.active || product.stock < line.quantity;
      });

      setCatalog(previous => ({ ...previous, products: latestProducts, status: "ready" }));
      if (unavailable) {
        setCheckoutNotice("Stock changed. Review the available quantities in your cart.");
        return;
      }
      if (listingChanged) {
        setCheckoutNotice(priceChanged
          ? "A product listing or price changed. Review the updated cart and total before placing your order."
          : "A product listing changed. Review the updated cart before placing your order.");
        return;
      }
      if (priceChanged) {
        setCheckoutNotice("A product price changed. Review the updated total before placing your order.");
        return;
      }
      const userId = auth.session?.user.id;
      if (typeof userId !== "number") throw new Error("Sign in again before placing your order.");
      const orderItems = lines.map(line => ({
        product_id: line.id,
        quantity: line.quantity,
        expected_unit_price: currentProducts.get(line.id)!.price,
      }));
      const signature = JSON.stringify(orderItems);
      const storageKey = `shopflow-checkout-intent:${userId}`;
      let intent = checkoutIntent.current;
      if (!intent || intent.userId !== userId || intent.signature !== signature) {
        let key = "";
        try {
          const saved: unknown = JSON.parse(localStorage.getItem(storageKey) ?? "null");
          if (saved && typeof saved === "object" && "signature" in saved && "key" in saved &&
            saved.signature === signature && typeof saved.key === "string" &&
            /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(saved.key)) {
            key = saved.key;
          }
          if (!key) key = createIdempotencyKey();
          localStorage.setItem(storageKey, JSON.stringify({ signature, key }));
        } catch {
          if (!key) key = createIdempotencyKey();
        }
        intent = { userId, signature, key };
        checkoutIntent.current = intent;
      }
      try {
        const order = await api<Order>("/orders/", {
          method: "POST",
          headers: { "Idempotency-Key": intent.key },
          body: JSON.stringify({ items: orderItems }),
        }, token);
        checkoutIntent.current = null;
        try {
          const saved: unknown = JSON.parse(localStorage.getItem(storageKey) ?? "null");
          if (saved && typeof saved === "object" && "key" in saved && saved.key === intent.key) {
            localStorage.removeItem(storageKey);
          }
        } catch {
          // The successful API response still clears the in-memory intent.
        }
        setCart({ quantities: {}, productNames: {}, addedItem: null });
        return order;
      } catch (error) {
        if (error instanceof Error && /price changed/i.test(error.message)) {
          setCheckoutNotice("A product price changed. Review the updated total before placing your order.");
          return;
        }
        throw error;
      }
    } finally {
      setCheckingOut(false);
      pendingCheckout.current = false;
      void refreshProducts();
    }
  }

  return {
    auth, catalog, refreshProducts, cartReady, quantities, lines,
    count: lines.reduce((total, line) => total + line.quantity, 0), hasLiveCatalog,
    addedItem: cart?.addedItem ?? null, addItem, removeItem, dismissAddedItem,
    checkingOut, checkout, checkoutNotice,
  };
}

const ShopContext = createContext<ReturnType<typeof useStore> | null>(null);

export function ShopProvider({ children }: { children: ReactNode }) {
  const store = useStore();
  return <ShopContext.Provider value={store}>{children}</ShopContext.Provider>;
}

export function useShop() {
  const store = useContext(ShopContext);
  if (!store) throw new Error("useShop must be used inside ShopProvider.");
  return store;
}
