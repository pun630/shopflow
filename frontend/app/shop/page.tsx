import type { Metadata } from "next";
import { ProductCollection } from "../../components/ProductCollection";

export const metadata: Metadata = { title: "Shop" };

export default function ShopPage() {
  return <ProductCollection mode="all" />;
}
