"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import PageShell from "../../components/PageShell";
import { apiFetch } from "../../lib/api";
import { getLang, setLang, type Lang } from "../../lib/i18n";

export default function ProfilePage() {
  const [p, setP] = useState<any>(null);
  const [balance, setBalance] = useState<number | null>(null);
  const [err, setErr] = useState("");
  const [lang, setL] = useState<Lang>("en");

  useEffect(() => {
    setL(getLang());
    apiFetch("/api/player/profile").then((d) => setP(d.profile)).catch((e) => setErr(e.message));
    apiFetch("/api/wallet/balance").then((d) => setBalance(Number(d.balance))).catch(() => {});
  }, []);

  return (
    <PageShell title="Profile">
      {err && <p role="alert" className="text-red-400">{err}</p>}
      {p && (
        <dl className="grid grid-cols-2 gap-3 text-sm">
          <div><dt className="opacity-60">Name</dt><dd className="font-semibold">{p.username || p.firstName || "—"}</dd></div>
          <div><dt className="opacity-60">Rating</dt><dd className="font-semibold">{p.rating}</dd></div>
          <div><dt className="opacity-60">Matches played</dt><dd className="font-semibold">{p.matchesPlayed}</dd></div>
          <div><dt className="opacity-60">Balance</dt><dd className="font-semibold">{balance ?? "—"} ETB</dd></div>
          <div><dt className="opacity-60">Member since</dt><dd className="font-semibold">{new Date(p.createdAt).toLocaleDateString()}</dd></div>
        </dl>
      )}
      <fieldset className="text-sm">
        <legend className="mb-1 opacity-60">Language</legend>
        {(["en", "am"] as Lang[]).map((l) => (
          <label key={l} className="mr-4">
            <input type="radio" name="lang" checked={lang === l} onChange={() => { setLang(l); setL(l); }} /> {l === "en" ? "English" : "አማርኛ"}
          </label>
        ))}
      </fieldset>
      <nav className="flex flex-wrap gap-3 text-sm underline">
        <Link href="/transactions">Transactions</Link><Link href="/referrals">Referrals</Link>
        <Link href="/notifications">Notifications</Link><Link href="/leaderboard">Leaderboard</Link>
        <Link href="/support">Support</Link><Link href="/verify">Verify shuffle</Link>
        <Link href="/legal/terms">Terms</Link><Link href="/legal/responsible-gaming">Responsible gaming</Link>
      </nav>
    </PageShell>
  );
}
