import { useGameStore } from "./store";

/** Login token: in-memory store first, then sessionStorage (survives full-page navigation to /admin etc.). */
export function getToken(): string | null {
  const fromStore = useGameStore.getState().token;
  if (fromStore) return fromStore;
  try { return sessionStorage.getItem("cq_token"); } catch { return null; }
}
