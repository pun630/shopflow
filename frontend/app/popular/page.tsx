import type { Metadata } from "next";
import { ProductCollection } from "../../components/ProductCollection";

export const metadata: Metadata = { title: "Bestsellers" };

export default function PopularPage() {
  return <ProductCollection mode="popular" />;
}
