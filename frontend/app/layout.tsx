import type { Metadata } from "next";
import { ShopProvider } from "../components/ShopProvider";
import { AddedToCartNotice, StoreFooter, StoreHeader } from "../components/StoreChrome";
import "./globals.css";
import "./shop-details.css";

export const metadata: Metadata = {
  title: { default: "ShopFlow | Thoughtful goods for everyday living", template: "%s | ShopFlow" },
  description: "Curated home goods that bring comfort, beauty, and a little more ease to daily life.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <ShopProvider>
          <div className="storefront">
            <StoreHeader />
            <main>{children}</main>
            <StoreFooter />
            <AddedToCartNotice />
          </div>
        </ShopProvider>
      </body>
    </html>
  );
}
