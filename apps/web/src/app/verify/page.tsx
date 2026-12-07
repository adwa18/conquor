"use client";
import { useState } from "react";
import PageShell from "../../components/PageShell";
import { t } from "../../lib/i18n";

async function sha256Hex(text: string) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

export default function VerifyPage() {
  const [seed, setSeed] = useState("");
  const [hash, setHash] = useState("");
  const [ok, setOk] = useState<boolean | null>(null);

  return (
    <PageShell title={t("verify")}>
      <input className="w-full rounded border p-2 text-black" placeholder={t("serverSeed")} value={seed} onChange={(e) => setSeed(e.target.value.trim())} />
      <input className="w-full rounded border p-2 text-black" placeholder={t("serverSeedHash")} value={hash} onChange={(e) => setHash(e.target.value.trim().toLowerCase())} />
      <button className="rounded bg-amber-500 px-4 py-2 font-semibold text-black" onClick={async () => setOk((await sha256Hex(seed)) === hash)}>
        {t("check")}
      </button>
      {ok !== null && <p className={ok ? "text-green-500" : "text-red-500"}>{ok ? t("fair") : t("unfair")}</p>}
    </PageShell>
  );
}
