import type { Metadata } from "next";
import { ProductManagement } from "./ProductManagement";

export const metadata: Metadata = { title: "Manage products" };

export default function ManagePage() {
  return (
    <section className="inner-page" aria-labelledby="manage-heading">
      <div className="page-inner">
        <h1 className="page-title" id="manage-heading">Manage products</h1>
        <ProductManagement />
      </div>
    </section>
  );
}
