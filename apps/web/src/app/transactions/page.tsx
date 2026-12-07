"use client";
import { useEffect, useState } from "react";
import PageShell from "../../components/PageShell";
import { apiFetch } from "../../lib/api";

export default function TransactionsPage() {
  const [rows, setRows] = useState<any[] | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    apiFetch("/api/wallet/transactions").then((d) => setRows(d.transactions ?? [])).catch((e) => setErr(e.message));
  }, []);
  return (
    <PageShell title="Transactions">
      {err && <p role="alert" className="text-red-400">{err}</p>}
      {rows && rows.length === 0 && <p className="opacity-70">No transactions yet.</p>}
      <ul className="space-y-2">
        {(rows ?? []).map((t) => (
          <li key={t.id} className="rounded border border-white/20 p-2 text-sm">
            <div className="flex justify-between">
              <strong>{t.type}</strong>
              <span>{Number(t.amount).toLocaleString()} ETB</span>
            </div>
            <div className="flex justify-between text-xs opacity-70">
              <span>{t.status}{t.reference ? ` · ${t.reference}` : ""}</span>
              <span>{new Date(t.createdAt).toLocaleString()}</span>
            </div>
          </li>
        ))}
      </ul>
    </PageShell>
  );
}
