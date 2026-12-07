"use client";
import { useState } from "react";
import { getToken } from "../../lib/auth-token";

const API = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";
const TERMS_VERSION = "2026-12-v1"; // must match the server's TERMS_VERSION

function ageFrom(dob: string): number {
  const d = new Date(dob), n = new Date();
  let a = n.getFullYear() - d.getFullYear();
  if (n.getMonth() < d.getMonth() || (n.getMonth() === d.getMonth() && n.getDate() < d.getDate())) a--;
  return a;
}

export default function OnboardingPage() {
  const [displayName, setDisplayName] = useState("");
  const [dob, setDob] = useState("");
  const [terms, setTerms] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const underage = dob !== "" && ageFrom(dob) < 21;

  const submit = async () => {
    setErr("");
    if (!dob || underage) return setErr("You must be 21 or older to play Conquor.");
    setBusy(true);
    try {
      const res = await fetch(`${API}/api/player/onboarding`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${getToken() ?? ""}` },
        body: JSON.stringify({
          confirmAge21: true,
          acceptTerms: terms,
          termsVersion: TERMS_VERSION,
          displayName: displayName.trim() || undefined,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || "Could not save. Try again.");
      window.location.href = "/";
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };

  return (
    <main className="mx-auto max-w-md space-y-4 p-6" style={{ fontFamily: "ui-serif, Georgia, serif" }}>
      <h1 className="text-2xl font-bold">Before you sit down</h1>
      <p className="text-sm opacity-80">Conquor is played for real money (ETB). Players must be 21 or older.</p>
      <label className="block text-sm">Display name (optional, supports አማርኛ & emoji)
        <input type="text" maxLength={60} placeholder="e.g. አበበ 🏆" value={displayName} onChange={(e) => setDisplayName(e.target.value)}
          className="mt-1 w-full rounded border p-2 text-black" />
      </label>
      <label className="block text-sm">Date of birth
        <input type="date" value={dob} max={new Date().toISOString().slice(0, 10)} onChange={(e) => setDob(e.target.value)}
          className="mt-1 w-full rounded border p-2 text-black" />
      </label>
      {underage && <p role="alert" className="text-sm text-red-400">You must be 21 or older to play.</p>}
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" checked={terms} onChange={(e) => setTerms(e.target.checked)} className="mt-1" />
        <span>I accept the <a className="underline" href="/legal/terms" target="_blank">Terms</a>,{" "}
          <a className="underline" href="/legal/privacy" target="_blank">Privacy Policy</a> and{" "}
          <a className="underline" href="/legal/responsible-gaming" target="_blank">Responsible Gaming</a> rules.</span>
      </label>
      {err && <p role="alert" className="text-sm text-red-400">{err}</p>}
      <button disabled={busy || !terms || !dob || underage} onClick={submit}
        className="w-full rounded bg-amber-400 py-2 font-semibold text-black disabled:opacity-50">Continue</button>
    </main>
  );
}
