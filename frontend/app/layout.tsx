import type { Metadata } from "next";
import { DM_Sans, Playfair_Display } from "next/font/google";
import { ShopProvider } from "../components/ShopProvider";
import { AddedToCartNotice, StoreFooter, StoreHeader } from "../components/StoreChrome";
import "./globals.css";
import "./shop-details.css";

const dmSans = DM_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
  variable: "--font-dm-sans",
});
const playfairDisplay = Playfair_Display({
  subsets: ["latin"],
  weight: ["500", "600"],
  display: "swap",
  variable: "--font-playfair-display",
});

export const metadata: Metadata = {
  title: { default: "ShopFlow | Thoughtful goods for everyday living", template: "%s | ShopFlow" },
  description: "Curated home goods that bring comfort, beauty, and a little more ease to daily life.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${dmSans.variable} ${playfairDisplay.variable}`}>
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
