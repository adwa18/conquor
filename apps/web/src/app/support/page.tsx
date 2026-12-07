"use client";
import { useState } from "react";
import PageShell from "../../components/PageShell";
import { apiFetch } from "../../lib/api";

export default function SupportPage() {
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [matchId, setMatchId] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const send = async () => {
    setBusy(true); setMsg(null);
    try {
      const d = await apiFetch("/api/player/support", { method: "POST", body: JSON.stringify({ subject, message, matchId: matchId || undefined }) });
      setMsg({ ok: true, text: `Ticket sent (ref ${d.ticketId.slice(0, 8)}). We will reply in your notifications.` });
      setSubject(""); setMessage(""); setMatchId("");
    } catch (e: any) { setMsg({ ok: false, text: e.message }); } finally { setBusy(false); }
  };
  const field = "mt-1 w-full rounded border p-2 text-black";
  return (
    <PageShell title="Support & disputes">
      <label className="block text-sm">Subject<input className={field} value={subject} maxLength={120} onChange={(e) => setSubject(e.target.value)} /></label>
      <label className="block text-sm">Match ID (optional, for a dispute)<input className={field} value={matchId} onChange={(e) => setMatchId(e.target.value)} /></label>
      <label className="block text-sm">Message<textarea className={field} rows={5} value={message} maxLength={2000} onChange={(e) => setMessage(e.target.value)} /></label>
      {msg && <p role={msg.ok ? "status" : "alert"} className={msg.ok ? "text-green-400" : "text-red-400"}>{msg.text}</p>}
      <button disabled={busy || subject.length < 3 || message.length < 10} onClick={send}
        className="w-full rounded bg-amber-400 py-2 font-semibold text-black disabled:opacity-50">Send</button>
    </PageShell>
  );
}
