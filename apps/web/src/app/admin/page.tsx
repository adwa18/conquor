"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { getToken } from "../../lib/auth-token";

const API = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";
const TABS = ["Approvals", "Fraud", "Users", "Support", "Broadcast", "Stats", "Reserve", "Audit"] as const;
type Tab = (typeof TABS)[number];

async function api(path: string, init?: RequestInit) {
  const res = await fetch(`${API}/api/admin${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${getToken() ?? ""}`, ...(init?.headers ?? {}) },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

const btn = "rounded px-3 py-1.5 text-sm font-semibold disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-300";
const when = (d: string) => new Date(d).toLocaleString();

export default function AdminPage() {
  const [bTitle, setBTitle] = useState("");
  const [bBody, setBBody] = useState("");
  const [info, setInfo] = useState("");
  const [tab, setTab] = useState<Tab>("Approvals");
  const [data, setData] = useState<any>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setErr(""); setData(null);
    try {
      const paths: Record<Tab, string | null> = {
        Approvals: "/transactions/pending?status=PENDING", Fraud: "/fraud/events", Users: "/users",
        Support: "/support/tickets?status=OPEN", Broadcast: null, Stats: "/stats",
        Reserve: "/reserve", Audit: "/audit-logs",
      };
      const path = paths[tab];
      setData(path ? await api(path) : {});
    } catch (e: any) { setErr(e.message); }
  }, [tab]);
  useEffect(() => { load(); }, [load]);

  const act = async (fn: () => Promise<unknown>) => {
    setBusy(true); setErr("");
    try { await fn(); await load(); } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };

  return (
    <main className="mx-auto max-w-4xl p-4" style={{ fontFamily: "ui-serif, Georgia, serif" }}>
      <header className="mb-1 flex items-baseline justify-between">
        <h1 className="text-2xl font-bold">Conquor ledger desk</h1>
        <Link href="/" className="text-sm underline">Back to tables</Link>
      </header>
      <nav className="sticky top-0 z-10 mb-4 flex gap-1 overflow-x-auto border-b border-white/20 bg-[rgb(11,26,17)] py-2" role="tablist">
        {TABS.map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
            className={`${btn} ${tab === t ? "bg-amber-400 text-black" : "bg-white/10"}`}>{t}</button>
        ))}
      </nav>
      {err && <p role="alert" className="mb-3 rounded bg-red-900/60 p-2 text-sm">{err}</p>}
      {!data && !err && <p className="text-sm opacity-70">Loading…</p>}

      {tab === "Approvals" && data && (
        <ul className="space-y-3">
          {(data.transactions ?? []).length === 0 && <li className="opacity-70">No pending deposits or withdrawals.</li>}
          {(data.transactions ?? []).map((tx: any) => (
            <li key={tx.id} className="rounded border border-white/20 p-3">
              <div className="flex justify-between font-semibold">
                <span>{tx.type} · {tx.user?.username || tx.userId}</span>
                <span>{Number(tx.amount).toLocaleString()} ETB</span>
              </div>
              <p className="text-sm opacity-80">{tx.paymentMethod || "—"} · {tx.accountHolderName || "—"} · {tx.accountOrRef || tx.reference || "—"}</p>
              <p className="text-xs opacity-60">{when(tx.createdAt)}</p>
              <div className="mt-2 flex gap-2">
                <button disabled={busy} className={`${btn} bg-amber-400 text-black`}
                  onClick={() => act(() => api(`/transactions/${tx.id}/approve`, { method: "POST", body: "{}" }))}>Approve</button>
                <button disabled={busy} className={`${btn} bg-red-700`}
                  onClick={() => { const reason = window.prompt("Rejection reason") || "Rejected by admin";
                    act(() => api(`/transactions/${tx.id}/reject`, { method: "POST", body: JSON.stringify({ reason }) })); }}>Reject</button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {tab === "Fraud" && data && (
        <ul className="space-y-3">
          {(data.events ?? []).length === 0 && <li className="opacity-70">No fraud signals recorded.</li>}
          {(data.events ?? []).map((e: any) => (
            <li key={e.id} className="rounded border border-white/20 p-3 text-sm">
              <div className="flex justify-between font-semibold">
                <span>{e.category} · {e.user?.username || e.user?.firstName || e.userId}</span>
                <span>score {e.user?.fraudScore ?? "?"} (+{e.scoreAdded})</span>
              </div>
              <p className="opacity-80">{e.details?.description}</p>
              <p className="text-xs opacity-60">{when(e.createdAt)}</p>
              <button disabled={busy} className={`${btn} mt-2 bg-white/10`}
                onClick={() => act(() => api(`/fraud/${e.userId}/clear`, { method: "POST", body: JSON.stringify({ note: window.prompt("Review note") || "" }) }))}>
                Clear score
              </button>
            </li>
          ))}
        </ul>
      )}

      {tab === "Users" && data && (
        <ul className="space-y-2">
          {(data.users ?? []).map((u: any) => (
            <li key={u.id} className="flex items-center justify-between rounded border border-white/20 p-3 text-sm">
              <span>
                <strong>{u.username || u.firstName || u.id.slice(0, 6)}</strong>
                {u.isAdmin && " · admin"}{u.isBanned && " · banned"}
                <br /><span className="opacity-70">{u.wallet?.balance ?? 0} ETB · fraud {u.fraudScore ?? 0} · TG {u.telegramId}</span>
              </span>
              <button disabled={busy} className={`${btn} ${u.isBanned ? "bg-amber-400 text-black" : "bg-red-700"}`}
                onClick={() => act(() => api(`/users/${u.id}/toggle-ban`, { method: "POST", body: "{}" }))}>
                {u.isBanned ? "Unban" : "Ban"}
              </button>
            </li>
          ))}
        </ul>
      )}


      {tab === "Support" && data && (
        <ul className="space-y-3">
          {(data.tickets ?? []).length === 0 && <li className="opacity-70">No open tickets.</li>}
          {(data.tickets ?? []).map((tk: any) => (
            <li key={tk.id} className="rounded border border-white/20 p-3 text-sm">
              <div className="font-semibold">{tk.subject} · {tk.user?.username || tk.user?.firstName || tk.userId}</div>
              <p className="mt-1 whitespace-pre-wrap opacity-90">{tk.message}</p>
              <p className="text-xs opacity-60">{tk.matchId ? `Match ${tk.matchId} · ` : ""}{when(tk.createdAt)}</p>
              {[false, true].map((close) => (
                <button key={String(close)} disabled={busy} className={`${btn} mr-2 mt-2 ${close ? "bg-amber-400 text-black" : "bg-white/10"}`}
                  onClick={() => { const message = window.prompt("Reply to player"); if (message)
                    act(() => api(`/support/tickets/${tk.id}/reply`, { method: "POST", body: JSON.stringify({ message, close }) })); }}>
                  {close ? "Reply & close" : "Reply"}
                </button>
              ))}
            </li>
          ))}
        </ul>
      )}

      {tab === "Broadcast" && data && (
        <section className="space-y-2">
          <input className="w-full rounded border p-2 text-black" placeholder="Title" maxLength={100} value={bTitle} onChange={(e) => setBTitle(e.target.value)} />
          <textarea className="w-full rounded border p-2 text-black" placeholder="Message to all players" rows={4} maxLength={500} value={bBody} onChange={(e) => setBBody(e.target.value)} />
          <button disabled={busy || bTitle.length < 3 || bBody.length < 3} className={`${btn} bg-amber-400 text-black`}
            onClick={() => { if (window.confirm("Send to ALL active players?")) act(async () => {
              const r = await api("/broadcast", { method: "POST", body: JSON.stringify({ title: bTitle, body: bBody }) });
              setInfo(`Sent to ${r.recipients} players.`); setBTitle(""); setBBody(""); }); }}>Send announcement</button>
          {info && <p role="status" className="text-sm text-green-400">{info}</p>}
        </section>
      )}

      {tab === "Stats" && data && (
        <dl className="grid grid-cols-2 gap-3 text-sm">
          {Object.entries(data).map(([k, v]) => (
            <div key={k} className="rounded border border-white/20 p-3"><dt className="opacity-60">{k}</dt><dd className="text-lg font-semibold">{typeof v === "number" ? v.toLocaleString() : String(v)}</dd></div>
          ))}
        </dl>
      )}

      {tab === "Reserve" && data && (
        <section className="space-y-2 rounded border border-white/20 p-4">
          <p className="text-lg font-semibold">Status: {data.status ?? data.health?.status ?? "—"}</p>
          <dl className="grid grid-cols-2 gap-2 text-sm">
            {["reserveBalance", "totalInflows", "totalOutflows", "unreconciledCount"].map((k) => (
              <div key={k}><dt className="opacity-60">{k}</dt><dd className="font-semibold">{String(data[k] ?? data.health?.[k] ?? "—")}</dd></div>
            ))}
          </dl>
          <button disabled={busy} className={`${btn} bg-amber-400 text-black`}
            onClick={() => act(() => api("/reconcile", { method: "POST", body: "{}" }))}>Retry failed settlements</button>
        </section>
      )}

      {tab === "Audit" && data && (
        <ul className="space-y-2">
          {(data.logs ?? data.auditLogs ?? []).map((l: any) => (
            <li key={l.id} className="rounded border border-white/20 p-2 text-xs">
              <strong>{l.action}</strong> · {when(l.createdAt)}
              <pre className="mt-1 overflow-x-auto opacity-70">{JSON.stringify(l.details ?? {}, null, 1)}</pre>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
