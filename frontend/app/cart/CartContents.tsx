"use client";

import Link from "next/link";
import { useState } from "react";
import { canFulfill, useShop } from "../../components/ShopProvider";
import { CartIcon, OliveSprig } from "../../components/StoreArt";
import { money, productPhoto } from "../../lib/store";

export function CartContents() {
  const shop = useShop();
  const { auth, lines, count, checkingOut, cartReady, catalog } = shop;
  const [orderId, setOrderId] = useState<number | null>(null);
  const [error, setError] = useState("");

  async function placeOrder() {
    setError("");
    try {
      const order = await shop.checkout();
      if (order) setOrderId(order.id);
    } catch (error) {
      setError(error instanceof Error ? error.message : "We couldn’t place your order. Try again.");
    }
  }

  if (!cartReady) return <p className="muted" role="status">Loading cart…</p>;

  if (!lines.length) {
    return (
      <div className="surface cart-empty">
        <OliveSprig className="empty-sprig" />
        <p role={orderId ? "status" : undefined}>{orderId ? `Order #${orderId} placed.` : "Your cart is empty."}</p>
        <Link className="button button-dark" href={orderId ? "/orders" : "/shop"}>
          {orderId ? "View your orders" : "Explore the collection"}
        </Link>
      </div>
    );
  }

  if (catalog.status === "error") {
    return (
      <div className="surface cart-empty">
        <p role="alert">We couldn’t load your cart items.</p>
        <button className="button button-dark" type="button" onClick={() => void shop.refreshProducts()}>Try again</button>
      </div>
    );
  }

  if (catalog.status === "loading" && !catalog.products.length) {
    return <p className="muted" role="status">Loading cart items…</p>;
  }

  const subtotal = lines.reduce((total, line) => total + Number(line.product?.price ?? 0) * line.quantity, 0);
  const needsChanges = lines.some(line => !canFulfill(line));

  return (
    <div className="cart-layout">
      <ul className="surface cart-items" aria-label="Cart items">
        {lines.map(line => {
          const { id, product, quantity } = line;
          const name = product?.name ?? "Unavailable product";
          const image = product ? productPhoto(product.name) : undefined;
          const available = Boolean(product?.active && product.stock > 0);

          return (
            <li className="cart-row" key={id}>
              {image ? <img className="cart-thumbnail" src={image} alt="" /> : (
                <span className="cart-thumbnail cart-thumbnail-empty" aria-hidden="true"><CartIcon /></span>
              )}
              <div className="cart-product">
                <strong>{name}</strong>
                {product && <span className="muted">{money(product.price)} each</span>}
                {!canFulfill(line) && <span className="form-error">{available ? `Only ${product?.stock} available` : "Unavailable"}</span>}
              </div>
              <div className="cart-row-end">
                <div className="quantity-control" role="group" aria-label={`Quantity for ${name}`}>
                  <button type="button" aria-label={`Remove one ${name}`} disabled={checkingOut}
                    onClick={() => shop.removeItem(id)}>−</button>
                  <span>{quantity}</span>
                  <button type="button" aria-label={`Add one ${name}`}
                    disabled={checkingOut || !product?.active || quantity >= product.stock}
                    onClick={() => product && shop.addItem(product)}>+</button>
                </div>
                {product && <strong>{money(Number(product.price) * quantity)}</strong>}
                <button className="text-button cart-remove" type="button" aria-label={`Remove ${name} from cart`}
                  disabled={checkingOut} onClick={() => shop.removeItem(id, true)}>Remove</button>
              </div>
            </li>
          );
        })}
      </ul>
      <aside className="surface order-panel" aria-labelledby="summary-heading">
        <h2 id="summary-heading">Order summary</h2>
        <div className="cart-subtotal"><span>Subtotal · {count} {count === 1 ? "item" : "items"}</span><strong>{money(subtotal)}</strong></div>
        {needsChanges && <p className="form-error">Adjust the unavailable quantities to place your order.</p>}
        {error && <p className="form-error" role="alert">{error}</p>}
        {auth.session ? (
          <button className="button button-dark checkout-button" type="button"
            disabled={checkingOut || needsChanges || catalog.status !== "ready"} onClick={() => void placeOrder()}>
            {checkingOut ? "Placing order…" : "Place order"}
          </button>
        ) : auth.ready ? (
          <Link className="button button-dark checkout-button" href="/sign-in?next=/cart">Sign in to check out</Link>
        ) : <p className="muted" role="status">Loading account…</p>}
        <p className="panel-foot">No payment is collected.</p>
      </aside>
    </div>
  );
}
