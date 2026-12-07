"use client";
import { useEffect, useState } from "react";
import PageShell from "../../components/PageShell";
import { apiFetch } from "../../lib/api";

export default function ReferralsPage() {
  const [r, setR] = useState<any>(null);
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState(false);
  useEffect(() => { apiFetch("/api/wallet/referral").then(setR).catch((e) => setErr(e.message)); }, []);
  return (
    <PageShell title="Invite friends">
      {err && <p role="alert" className="text-red-400">{err}</p>}
      <p className="text-sm opacity-80">You and your friend each get 15 ETB when they finish their first 3 matches.</p>
      {r && (
        <>
          <div className="flex gap-2">
            <input readOnly value={r.referralLink} className="w-full rounded border p-2 text-sm text-black" aria-label="Referral link" />
            <button className="rounded bg-amber-400 px-3 font-semibold text-black"
              onClick={async () => { await navigator.clipboard?.writeText(r.referralLink); setCopied(true); }}>
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
          <dl className="grid grid-cols-3 gap-3 text-sm">
            <div><dt className="opacity-60">Joined</dt><dd className="font-semibold">{r.referredFriendsCount}</dd></div>
            <div><dt className="opacity-60">Qualified</dt><dd className="font-semibold">{r.qualifiedFriendsCount}</dd></div>
            <div><dt className="opacity-60">Earned</dt><dd className="font-semibold">{r.earnedRewards} ETB</dd></div>
          </dl>
        </>
      )}
    </PageShell>
  );
}
