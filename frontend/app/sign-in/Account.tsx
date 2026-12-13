"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { AuthBox } from "../../components/AuthBox";
import { useShop } from "../../components/ShopProvider";

export function Account({ destination }: { destination: "/cart" | "/orders" | "/manage" | null }) {
  const { auth } = useShop();
  const router = useRouter();
  const signedIn = auth.session !== null;

  useEffect(() => {
    if (signedIn && destination) router.replace(destination);
  }, [signedIn, destination, router]);

  return (
    <section className="inner-page account-page" aria-label="ShopFlow account">
      <div className="page-inner account-layout">
        <div className="account-art" aria-hidden="true">
          <img src="/shopflow-hero-market.jpg" alt="" />
        </div>
        <div className="surface account-content">
          <AuthBox {...auth} />
          {auth.session && (
            <nav className="account-links" aria-label="Account links">
              <Link className="button button-dark" href="/orders">View your orders</Link>
              {auth.session.user.is_staff && <Link className="text-button" href="/manage">Manage products</Link>}
            </nav>
          )}
        </div>
      </div>
    </section>
  );
}
