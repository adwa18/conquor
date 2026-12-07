"use client";
import { useEffect, useState } from "react";
import PageShell from "../../components/PageShell";
import { t } from "../../lib/i18n";
import { getToken } from "../../lib/auth-token";

type Row = { id: string; username: string | null; firstName: string | null; rating: number };

export default function LeaderboardPage() {
  const [rows, setRows] = useState<Row[]>([]);
  useEffect(() => {
    const api = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";
    const token = getToken();
    fetch(`${api}/api/player/leaderboard`, { headers: token ? { Authorization: `Bearer ${token}` } : {} })
      .then((r) => r.json()).then((d) => setRows(d.players ?? [])).catch(() => setRows([]));
  }, []);
  return (
    <PageShell title={t("leaderboard")}>
      <table className="w-full text-sm">
        <thead><tr><th className="text-left">{t("rank")}</th><th className="text-left">{t("player")}</th><th className="text-right">{t("rating")}</th></tr></thead>
        <tbody>{rows.map((r, i) => (
          <tr key={r.id}><td>{i + 1}</td><td>{r.username || r.firstName || "—"}</td><td className="text-right">{r.rating}</td></tr>
        ))}</tbody>
      </table>
    </PageShell>
  );
}
