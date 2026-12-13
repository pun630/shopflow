const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api";

export async function api<T>(path: string, options: RequestInit = {}, token?: string | null): Promise<T> {
  const authToken = token === undefined && typeof window !== "undefined"
    ? localStorage.getItem("shopflow-token")
    : token;
  const headers = new Headers(options.headers);
  if (options.body && !(options.body instanceof FormData)) headers.set("Content-Type", "application/json");
  if (authToken) headers.set("Authorization", `Token ${authToken}`);
  const response = await fetch(`${API_URL}${path}`, { ...options, headers, cache: "no-store" });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = data.detail || data.status || Object.values(data).flat().join(" ") || "Request failed";
    throw new Error(String(detail));
  }
  return data as T;
}
