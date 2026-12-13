import type { Metadata } from "next";
import { ProductCollection } from "../../components/ProductCollection";

export const metadata: Metadata = { title: "New arrivals" };

export default function NewArrivalsPage() {
  return <ProductCollection mode="new" />;
}
