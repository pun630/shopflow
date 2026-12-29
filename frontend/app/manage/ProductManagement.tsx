"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { useShop } from "../../components/ShopProvider";
import { api } from "../../lib/api";
import { productCategories } from "../../lib/store";

export function ProductManagement() {
  const { auth, catalog, refreshProducts } = useShop();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const session = auth.session;

  useEffect(() => {
    if (session?.user.is_staff) void refreshProducts(true);
  }, [session?.token, session?.user.is_staff, refreshProducts]);

  async function submit(event: FormEvent<HTMLFormElement>, action: "add" | "stock") {
    event.preventDefault();
    if (!session?.user.is_staff || busy) return;

    const form = event.currentTarget;
    const fields = new FormData(form);
    const id = Number(fields.get("product"));
    const adding = action === "add";
    const stock = Number(fields.get("stock"));

    setBusy(true);
    setError("");
    setMessage("");
    try {
      await api(adding ? "/products/" : `/products/${id}/`, {
        method: adding ? "POST" : "PATCH",
        body: JSON.stringify(adding ? {
          name: String(fields.get("name")).trim(), price: fields.get("price"), stock,
          category: String(fields.get("category")), description: String(fields.get("description") ?? "").trim(),
        } : { stock }),
      }, session.token);
      form.reset();
      setMessage(adding ? "Product added to the catalog." : "Stock updated.");
      await refreshProducts(true);
    } catch (error) {
      setError(error instanceof Error ? error.message : "We couldn’t save your changes.");
    } finally {
      setBusy(false);
    }
  }

  if (!auth.ready) return <p className="muted" role="status">Loading account…</p>;
  if (!session?.user.is_staff) return (
    <div className="surface cart-empty">
      <p>{session ? "This page is available to staff." : "Sign in with a staff account to manage products."}</p>
      <Link className="button button-dark" href={session ? "/shop" : "/sign-in?next=/manage"}>
        {session ? "Back to shop" : "Sign in"}
      </Link>
    </div>
  );

  return (
    <>
      {error && <p className="form-error" role="alert">{error}</p>}
      {message && <p className="form-message" role="status">{message}</p>}
      <div className="staff-tools">
        <form className="surface staff-form" onSubmit={event => void submit(event, "add")}>
          <h2>Add a product</h2>
          <label className="form-field"><span>Product name</span><input name="name" required maxLength={160} /></label>
          <label className="form-field">
            <span>Category</span>
            <select name="category" defaultValue={productCategories[0]} required>
              {productCategories.map(category => <option key={category}>{category}</option>)}
            </select>
          </label>
          <label className="form-field"><span>Description</span><input name="description" maxLength={500} /></label>
          <div className="staff-form-pair">
            <label className="form-field">
              <span>Price (USD)</span><input name="price" type="number" min="0.01" step="0.01" required />
            </label>
            <label className="form-field">
              <span>Opening stock</span><input name="stock" type="number" min="0" defaultValue={10} required />
            </label>
          </div>
          <button className="button button-dark" disabled={busy}>Add to catalog</button>
        </form>
        <form className="surface staff-form" onSubmit={event => void submit(event, "stock")}>
          <h2>Update stock</h2>
          <label className="form-field">
            <span>Product</span>
            <select name="product" defaultValue="" required>
              <option value="" disabled>Choose a product</option>
              {catalog.products.map(product => (
                <option key={product.id} value={product.id}>{product.name} · {product.stock} in stock</option>
              ))}
            </select>
          </label>
          <label className="form-field"><span>New quantity</span><input name="stock" type="number" min="0" required /></label>
          {catalog.status === "error" && (
            <button type="button" className="text-button" onClick={() => void refreshProducts(true)}>Reload products</button>
          )}
          <button className="button button-dark" disabled={busy || catalog.status !== "ready"}>Save stock</button>
        </form>
      </div>
    </>
  );
}
