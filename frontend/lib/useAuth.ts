"use client";
import { useEffect, useState } from "react";
import { api } from "./api";

export type User = { id: number; username: string; email: string; is_staff: boolean };
export type Session = { token: string; user: User };

export function useAuth() {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const token = localStorage.getItem("shopflow-token");
    if (!token) {
      setReady(true);
      return;
    }

    const controller = new AbortController();
    api<User>("/auth/me/", { signal: controller.signal }, token)
      .then(user => { if (!controller.signal.aborted) setSession({ token, user }); })
      .catch(() => { if (!controller.signal.aborted) localStorage.removeItem("shopflow-token"); })
      .finally(() => { if (!controller.signal.aborted) setReady(true); });
    return () => controller.abort();
  }, []);
  async function signIn(identifier: string, password: string) {
    const result = await api<{ token: string }>("/auth/login/", {
      method: "POST",
      body: JSON.stringify({ username: identifier.trim(), password }),
    }, null);
    const user = await api<User>("/auth/me/", {}, result.token);
    localStorage.setItem("shopflow-token", result.token);
    setSession({ token: result.token, user });
  }
  async function signUp(email: string, password: string) {
    const address = email.trim().toLowerCase();
    await api("/auth/register/", {
      method: "POST",
      body: JSON.stringify({ username: address, email: address, password }),
    }, null);
    await signIn(address, password);
  }
  function signOut() {
    localStorage.removeItem("shopflow-token");
    setSession(null);
  }
  return { session, ready, signIn, signUp, signOut };
}
