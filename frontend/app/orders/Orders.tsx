"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useShop } from "../../components/ShopProvider";
import { OliveSprig } from "../../components/StoreArt";
import { api } from "../../lib/api";
import { money, orderStatuses } from "../../lib/store";
import type { Order, OrderStatus } from "../../lib/store";
import type { Session } from "../../lib/useAuth";

const orderDate = new Intl.DateTimeFormat("en-US", { dateStyle: "medium" });

export function Orders() {
  const { auth } = useShop();
  if (!auth.ready) return <p role="status" className="muted">Loading account…</p>;

  return auth.session ? <OrderHistory key={auth.session.user.id} session={auth.session} /> : (
    <div className="surface cart-empty">
      <OliveSprig className="empty-sprig" />
      <p>Sign in to view and track your orders.</p>
      <Link className="button button-dark" href="/sign-in?next=/orders">Sign in</Link>
    </div>
  );
}

function OrderHistory({ session }: { session: Session }) {
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [updating, setUpdating] = useState<number | null>(null);
  const [updateError, setUpdateError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    setFailed(false);
    api<Order[]>("/orders/", { signal: controller.signal }, session.token)
      .then(setOrders)
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [session.token, attempt]);

  async function updateOrder(id: number, status: OrderStatus) {
    if (!session.user.is_staff || updating !== null) return;
    setUpdating(id);
    setUpdateError("");
    try {
      const order = await api<Order>(`/orders/${id}/`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      }, session.token);
      setOrders(previous => previous?.map(item => item.id === order.id ? order : item) ?? null);
    } catch (error) {
      setUpdateError(error instanceof Error ? error.message : "We couldn’t update the order.");
    } finally {
      setUpdating(null);
    }
  }

  if (failed) return (
    <div className="surface cart-empty">
      <p role="alert">We couldn’t load your orders.</p>
      <button className="button button-dark" type="button" onClick={() => setAttempt(value => value + 1)}>Try again</button>
    </div>
  );

  if (!orders) return <p className="muted" role="status">Loading orders…</p>;

  if (!orders.length) return (
    <div className="surface cart-empty">
      <OliveSprig className="empty-sprig" />
      <p>No orders yet.</p>
      <Link className="button button-dark" href="/shop">Explore the collection</Link>
    </div>
  );

  return (
    <div className="orders-list">
      {updateError && <p className="form-error" role="alert">{updateError}</p>}
      <ul aria-label="Order history">
        {orders.map(order => (
          <li className="surface order-card" key={order.id}>
            <div className="order-card-heading">
              <b>Order #{order.id}</b>
              <time dateTime={order.created_at}>{orderDate.format(new Date(order.created_at))}</time>
            </div>
            <div className="order-card-total">
              <strong>{money(order.total)}</strong>
              <span className={`status status-${order.status}`}>{order.status}</span>
            </div>
            <ul className="order-items">
              {order.items.map(item => <li key={item.id}>{item.product_name} × {item.quantity}</li>)}
            </ul>
            {session.user.is_staff && (
              <div className="order-staff">
                <span className="muted">{order.customer}</span>
                <label className="form-field">
                  <span>Update status</span>
                  <select value={order.status} disabled={updating !== null}
                    aria-label={`Update order ${order.id} status`}
                    onChange={event => void updateOrder(order.id, event.target.value as OrderStatus)}>
                    {orderStatuses.map(status => <option key={status} value={status}>{status}</option>)}
                  </select>
                </label>
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
