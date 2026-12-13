import type { Metadata } from "next";
import { Account } from "./Account";

export const metadata: Metadata = { title: "Account" };

export default async function SignInPage({ searchParams }: {
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  const { next } = await searchParams;
  const destination = next === "/cart" || next === "/orders" || next === "/manage" ? next : null;

  return <Account destination={destination} />;
}
