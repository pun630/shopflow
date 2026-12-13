import type { Metadata } from "next";
import { CartContents } from "./CartContents";

export const metadata: Metadata = { title: "Cart" };

export default function CartPage() {
  return (
    <section className="inner-page" aria-labelledby="cart-heading">
      <div className="page-inner">
        <h1 className="page-title" id="cart-heading">Your cart</h1>
        <CartContents />
      </div>
    </section>
  );
}
