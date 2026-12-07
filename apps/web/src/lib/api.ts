import { getToken } from "./auth-token";

const API = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";

export async function apiFetch<T = any>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${getToken() ?? ""}`, ...(init?.headers ?? {}) },
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 403 && data.code === "ONBOARDING_REQUIRED") window.location.href = "/onboarding";
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data as T;
}
