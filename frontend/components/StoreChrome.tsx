"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { productThumbnail } from "../lib/store";
import { useShop } from "./ShopProvider";
import { CartIcon, OliveSprig } from "./StoreArt";

const storeLinks = [
  { href: "/shop", label: "Shop" },
  { href: "/new", label: "New in" },
  { href: "/popular", label: "Bestsellers" },
  { href: "/help", label: "Help" },
  { href: "/orders", label: "Orders" },
  { href: "/about", label: "About" },
];

function Brand() {
  return (
    <Link className="brand" href="/" aria-label="ShopFlow home">
      <span className="brand-mark" aria-hidden="true">S</span>
      <OliveSprig className="brand-sprig" />
      <span>shopflow</span>
    </Link>
  );
}

export function StoreHeader() {
  const pathname = usePathname();
  const { auth, count, addedItem } = useShop();

  return (
    <header className="topbar">
      <OliveSprig className="header-sprig header-sprig-left" />
      <OliveSprig className="header-sprig header-sprig-right" />
      <Brand />
      <nav aria-label="Main navigation">
        <Link href="/" aria-current={pathname === "/" ? "page" : undefined}>Home</Link>
        {storeLinks.map(({ href, label }) => (
          <Link key={href} href={href} aria-current={pathname === href ? "page" : undefined}>{label}</Link>
        ))}
      </nav>
      <div className="header-actions">
        <Link href="/sign-in" aria-current={pathname === "/sign-in" ? "page" : undefined}>
          {auth.session ? "Account" : "Sign in"}
        </Link>
        <Link className="cart-link" href="/cart" aria-current={pathname === "/cart" ? "page" : undefined}
          aria-label={`Cart, ${count} ${count === 1 ? "item" : "items"}`}>
          <CartIcon />
          <span>Cart</span>
          {count > 0 && <span key={addedItem ? addedItem.product.id + "-" + addedItem.quantity : "saved-" + count}
            className={addedItem ? "cart-count cart-count-pop" : "cart-count"} aria-hidden="true">{count}</span>}
        </Link>
      </div>
    </header>
  );
}

export function StoreFooter() {
  return (
    <footer className="store-footer">
      <div className="store-footer-inner">
        <Brand />
        <nav aria-label="Footer navigation">
          {storeLinks.map(({ href, label }) => <Link key={href} href={href}>{label}</Link>)}
        </nav>
      </div>
    </footer>
  );
}

export function AddedToCartNotice() {
  const { addedItem, dismissAddedItem } = useShop();
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (!addedItem || paused) return;
    const timeout = window.setTimeout(dismissAddedItem, 5500);
    return () => window.clearTimeout(timeout);
  }, [addedItem, paused, dismissAddedItem]);

  function close() {
    setPaused(false);
    dismissAddedItem();
  }

  const image = addedItem ? productThumbnail(addedItem.product.name) : undefined;

  return (
    <div className={addedItem ? "add-notice" : "add-notice-empty"}
      onMouseEnter={() => addedItem && setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) setPaused(false);
      }}>
      {addedItem && (image ? (
        <img className="add-notice-image" src={image} alt="" />
      ) : (
        <span className="add-notice-image add-notice-placeholder" aria-hidden="true"><CartIcon /></span>
      ))}
      <div className="add-notice-copy" role="status" aria-live="polite" aria-atomic="true">
        {addedItem && (
          <>
            <span>Added to cart</span>
            <strong>{addedItem.product.name}</strong>
            <span>{addedItem.quantity} {addedItem.quantity === 1 ? "item" : "items"} in your cart</span>
          </>
        )}
      </div>
      {addedItem && (
        <>
          <Link className="add-notice-link" href="/cart" onClick={close}>View cart</Link>
          <button className="notice-close" type="button" aria-label="Dismiss cart notification" onClick={close}>×</button>
        </>
      )}
    </div>
  );
}
