"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { api } from "../lib/api";
import type { Order, Product } from "../lib/store";
import { useAuth } from "../lib/useAuth";

type Quantities = Record<number, number>;
type AddedItem = { product: Product; quantity: number };
type CartState = { quantities: Quantities; addedItem: AddedItem | null };
type CartLine = { id: number; product?: Product; quantity: number };
type Catalog = { products: Product[]; popularProducts: Product[]; status: "loading" | "ready" | "error" };

const cartKey = "shopflow-cart";
const emptyCart: Quantities = {};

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

export function canFulfill(line: CartLine) {
  return Boolean(line.product?.active && line.product.stock >= line.quantity);
}

function useStore() {
  const auth = useAuth();
  const token = auth.session?.token ?? null;
  const [catalog, setCatalog] = useState<Catalog>({ products: [], popularProducts: [], status: "loading" });
  const [cart, setCart] = useState<CartState | null>(null);
  const [checkingOut, setCheckingOut] = useState(false);
  const pendingCheckout = useRef(false);
  const catalogRequest = useRef(0);
  const cartReady = cart !== null;
  const quantities = cart?.quantities ?? emptyCart;

  useEffect(() => {
    setCart({ quantities: readCart(), addedItem: null });
  }, []);

  useEffect(() => {
    if (!cartReady) return;
    try {
      localStorage.setItem(cartKey, JSON.stringify(quantities));
    } catch {
      // The cart can still be used while browser storage is unavailable.
    }
  }, [cartReady, quantities]);

  const refreshProducts = useCallback(async () => {
    const request = ++catalogRequest.current;
    setCatalog(previous => ({ ...previous, status: "loading" }));
    try {
      const [products, popularProducts] = await Promise.all([
        api<Product[]>("/products/"),
        api<Product[]>("/products/popular/").catch(() => []),
      ]);
      if (request === catalogRequest.current) setCatalog({ products, popularProducts, status: "ready" });
    } catch {
      if (request === catalogRequest.current) {
        setCatalog(previous => ({ ...previous, status: "error" }));
      }
    }
  }, []);

  useEffect(() => {
    if (auth.ready) void refreshProducts();
    return () => { catalogRequest.current += 1; };
  }, [auth.ready, token, refreshProducts]);

  const lines = useMemo(() => {
    const products = new Map(catalog.products.map(product => [product.id, product]));
    return Object.entries(quantities).map(([id, quantity]): CartLine => ({
      id: Number(id), quantity, product: products.get(Number(id)),
    }));
  }, [catalog.products, quantities]);

  function addItem(product: Product) {
    if (!product.active || pendingCheckout.current) return;
    setCart(previous => {
      if (!previous) return previous;
      const quantity = (previous.quantities[product.id] ?? 0) + 1;
      if (quantity > product.stock) return previous;

      return {
        quantities: { ...previous.quantities, [product.id]: quantity },
        addedItem: { product, quantity },
      };
    });
  }

  function removeItem(id: number, all = false) {
    if (pendingCheckout.current) return;
    setCart(previous => {
      if (!previous?.quantities[id]) return previous;
      const quantities = { ...previous.quantities };
      if (all || quantities[id] === 1) delete quantities[id];
      else quantities[id] -= 1;

      return {
        quantities,
        addedItem: previous.addedItem?.product.id === id ? null : previous.addedItem,
      };
    });
  }

  const dismissAddedItem = useCallback(() => {
    setCart(previous => previous?.addedItem ? { ...previous, addedItem: null } : previous);
  }, []);

  async function checkout() {
    if (!token || pendingCheckout.current || !lines.length) return;
    if (catalog.status !== "ready" || !lines.every(canFulfill)) return;

    pendingCheckout.current = true;
    setCheckingOut(true);
    try {
      const order = await api<Order>("/orders/", {
        method: "POST",
        body: JSON.stringify({ items: lines.map(({ id, quantity }) => ({ product_id: id, quantity })) }),
      }, token);
      setCart({ quantities: {}, addedItem: null });
      return order;
    } finally {
      setCheckingOut(false);
      pendingCheckout.current = false;
      void refreshProducts();
    }
  }

  return {
    auth, catalog, refreshProducts, cartReady, quantities, lines,
    count: lines.reduce((total, line) => total + line.quantity, 0),
    addedItem: cart?.addedItem ?? null, addItem, removeItem, dismissAddedItem,
    checkingOut, checkout,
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
