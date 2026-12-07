"use client";
import { useEffect, useState } from "react";
import PageShell from "../../components/PageShell";
import { apiFetch } from "../../lib/api";

export default function NotificationsPage() {
  const [items, setItems] = useState<any[] | null>(null);
  const [err, setErr] = useState("");
  const load = () => apiFetch("/api/player/notifications").then((d) => setItems(d.notifications ?? [])).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, []);
  const markRead = async () => { await apiFetch("/api/player/notifications/read", { method: "POST", body: "{}" }).catch(() => {}); load(); };
  return (
    <PageShell title="Notifications">
      {err && <p role="alert" className="text-red-400">{err}</p>}
      {items && items.length === 0 && <p className="opacity-70">Nothing new.</p>}
      {items && items.some((n) => !n.readAt) && (
        <button onClick={markRead} className="rounded bg-white/10 px-3 py-1.5 text-sm">Mark all read</button>
      )}
      <ul className="space-y-2">
        {(items ?? []).map((n) => (
          <li key={n.id} className={`rounded border p-2 text-sm ${n.readAt ? "border-white/10 opacity-70" : "border-amber-400"}`}>
            <strong>{n.title || n.type}</strong>
            {n.body && <p>{n.body}</p>}
            <p className="text-xs opacity-60">{new Date(n.createdAt).toLocaleString()}</p>
          </li>
        ))}
      </ul>
    </PageShell>
  );
}
