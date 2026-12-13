import type { Metadata } from "next";
import { Orders } from "./Orders";

export const metadata: Metadata = { title: "Orders" };

export default function OrdersPage() {
  return (
    <section className="inner-page" aria-labelledby="orders-heading">
      <div className="page-inner page-inner-narrow">
        <h1 className="page-title" id="orders-heading">Orders</h1>
        <Orders />
      </div>
    </section>
  );
}
