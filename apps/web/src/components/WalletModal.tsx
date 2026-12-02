"use client";

import React, { useState, useEffect } from "react";
import { useGameStore } from "../lib/store";
import { X, ArrowDownLeft, ArrowUpRight, Sparkles, Clock, CheckCircle2, XCircle, History } from "lucide-react";
import { triggerHaptic } from "../lib/telegram";

interface WalletModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const PAYMENT_METHODS = [
  { id: "TELEBIRR", label: "Telebirr" },
  { id: "CBE", label: "Commercial Bank of Ethiopia (CBE)" },
  { id: "BOA", label: "Bank of Abyssinia (BOA)" },
  { id: "AWASH", label: "Awash Bank" },
  { id: "DASHEN", label: "Dashen Bank" },
];

export const WalletModal: React.FC<WalletModalProps> = ({ isOpen, onClose }) => {
  const { balance, setBalance, user, token } = useGameStore();
  const [tab, setTab] = useState<"deposit" | "withdraw" | "history">("deposit");

  // Deposit form state
  const [depMethod, setDepMethod] = useState("TELEBIRR");
  const [depSenderName, setDepSenderName] = useState("");
  const [depAmount, setDepAmount] = useState("100");
  const [depReference, setDepReference] = useState("");

  // Withdraw form state
  const [wdMethod, setWdMethod] = useState("TELEBIRR");
  const [wdRecipientName, setWdRecipientName] = useState("");
  const [wdAccount, setWdAccount] = useState("");
  const [wdAmount, setWdAmount] = useState("300");

  // History & feedback state
  const [transactions, setTransactions] = useState<any[]>([]);
  const [message, setMessage] = useState<{ text: string; isError?: boolean } | null>(null);
  const [loading, setLoading] = useState(false);

  const apiUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";

  const fetchHistoryAndBalance = async () => {
    if (!token) return;
    try {
      const headers = { Authorization: `Bearer ${token}` };
      const [balRes, txRes] = await Promise.all([
        fetch(`${apiUrl}/api/wallet/balance`, { headers }),
        fetch(`${apiUrl}/api/wallet/transactions`, { headers }),
      ]);
      if (balRes.ok) {
        const b = await balRes.json();
        if (typeof b.balance === "number") setBalance(b.balance);
      }
      if (txRes.ok) {
        const t = await txRes.json();
        setTransactions(t.transactions || []);
      }
    } catch {
      // ignore background refresh error
    }
  };

  useEffect(() => {
    if (isOpen && token) {
      fetchHistoryAndBalance();
    }
  }, [isOpen, token, tab]);

  if (!isOpen) return null;

  const handleDepositSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const amount = parseFloat(depAmount);
    if (!Number.isFinite(amount) || amount < 100) {
      setMessage({ text: "Minimum deposit is 100 ETB.", isError: true });
      triggerHaptic("error");
      return;
    }
    if (!depSenderName.trim() || !depReference.trim()) {
      setMessage({ text: "Sender name and reference number are required.", isError: true });
      triggerHaptic("error");
      return;
    }

    setLoading(true);
    setMessage(null);
    triggerHaptic("medium");

    try {
      const res = await fetch(`${apiUrl}/api/wallet/deposit`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          paymentMethod: depMethod,
          senderName: depSenderName.trim(),
          amount,
          referenceNo: depReference.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage({ text: data.error || "Deposit submission failed", isError: true });
        triggerHaptic("error");
      } else {
        setMessage({
          text:
            data.message ||
            `Deposit request (${amount} ETB) submitted and is pending admin verification.`,
        });
        setDepReference("");
        triggerHaptic("success");
        await fetchHistoryAndBalance();
      }
    } catch {
      setMessage({ text: "Network error submitting deposit request.", isError: true });
      triggerHaptic("error");
    } finally {
      setLoading(false);
    }
  };

  const handleWithdrawSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const amount = parseFloat(wdAmount);
    if (!Number.isFinite(amount) || amount < 300) {
      setMessage({ text: "Minimum withdrawal is 300 ETB.", isError: true });
      triggerHaptic("error");
      return;
    }
    if (amount > 3000) {
      setMessage({ text: "Maximum daily withdrawal limit is 3,000 ETB.", isError: true });
      triggerHaptic("error");
      return;
    }
    if (amount > balance) {
      setMessage({ text: "Insufficient wallet balance.", isError: true });
      triggerHaptic("error");
      return;
    }
    if (!wdRecipientName.trim() || !wdAccount.trim()) {
      setMessage({ text: "Recipient name and account/Telebirr number are required.", isError: true });
      triggerHaptic("error");
      return;
    }

    setLoading(true);
    setMessage(null);
    triggerHaptic("medium");

    try {
      const res = await fetch(`${apiUrl}/api/wallet/withdraw`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          paymentMethod: wdMethod,
          recipientName: wdRecipientName.trim(),
          accountOrPhone: wdAccount.trim(),
          amount,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setMessage({ text: data.error || "Withdrawal failed", isError: true });
        triggerHaptic("error");
      } else {
        if (typeof data.balance === "number") setBalance(data.balance);
        setMessage({
          text: data.message || `Withdrawal of ${amount} ETB submitted and pending admin payout.`,
        });
        setWdAccount("");
        triggerHaptic("success");
        await fetchHistoryAndBalance();
      }
    } catch {
      setMessage({ text: "Network error submitting withdrawal request.", isError: true });
      triggerHaptic("error");
    } finally {
      setLoading(false);
    }
  };

  const statusBadge = (status: string) => {
    if (status === "COMPLETED") {
      return (
        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded bg-green-500/20 text-green-300 border border-green-500/30">
          <CheckCircle2 className="w-3 h-3" /> COMPLETED
        </span>
      );
    }
    if (status === "PENDING") {
      return (
        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded bg-yellow-500/20 text-yellow-300 border border-yellow-500/30">
          <Clock className="w-3 h-3" /> PENDING
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded bg-red-500/20 text-red-300 border border-red-500/30">
        <XCircle className="w-3 h-3" /> {status}
      </span>
    );
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-neutral-900 border border-neutral-700 w-full max-w-md rounded-2xl p-5 text-white shadow-2xl relative max-h-[92vh] flex flex-col">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-1.5 rounded-full hover:bg-neutral-800 text-neutral-400 hover:text-white"
        >
          <X className="w-5 h-5" />
        </button>

        <h2 className="text-xl font-bold mb-3 flex items-center gap-2">
          <span>💼</span> Conquor Wallet
        </h2>

        {/* Balance Card */}
        <div className="bg-gradient-to-br from-green-900 to-emerald-950 border border-green-600/40 rounded-xl p-4 mb-4">
          <div className="text-xs uppercase font-medium text-green-300 mb-1">Available Balance</div>
          <div className="text-3xl font-black text-white flex items-baseline gap-2">
            <span>{balance.toLocaleString()}</span>
            <span className="text-sm font-bold text-yellow-400">ETB</span>
          </div>
          <div className="text-[11px] text-green-400/80 mt-1">
            Player: {user?.username || "Telegram User"}
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="grid grid-cols-3 gap-1 bg-black/50 p-1 rounded-xl mb-4 text-xs font-bold">
          <button
            onClick={() => {
              setTab("deposit");
              setMessage(null);
            }}
            className={`py-1.5 rounded-lg flex items-center justify-center gap-1 transition ${
              tab === "deposit" ? "bg-yellow-500 text-black font-black" : "text-neutral-400 hover:text-white"
            }`}
          >
            <ArrowDownLeft className="w-3.5 h-3.5" /> Deposit
          </button>
          <button
            onClick={() => {
              setTab("withdraw");
              setMessage(null);
            }}
            className={`py-1.5 rounded-lg flex items-center justify-center gap-1 transition ${
              tab === "withdraw" ? "bg-yellow-500 text-black font-black" : "text-neutral-400 hover:text-white"
            }`}
          >
            <ArrowUpRight className="w-3.5 h-3.5" /> Withdraw
          </button>
          <button
            onClick={() => {
              setTab("history");
              setMessage(null);
            }}
            className={`py-1.5 rounded-lg flex items-center justify-center gap-1 transition ${
              tab === "history" ? "bg-yellow-500 text-black font-black" : "text-neutral-400 hover:text-white"
            }`}
          >
            <History className="w-3.5 h-3.5" /> History
          </button>
        </div>

        <div className="overflow-y-auto pr-1 space-y-3 flex-1">
          {message && (
            <div
              className={`text-xs p-2.5 rounded-lg border ${
                message.isError
                  ? "bg-red-950/60 border-red-500/50 text-red-200"
                  : "bg-green-950/60 border-green-500/50 text-green-200"
              }`}
            >
              {message.text}
            </div>
          )}

          {tab === "deposit" && (
            <form onSubmit={handleDepositSubmit} className="space-y-3">
              <div className="bg-amber-950/40 border border-yellow-500/30 rounded-xl p-3">
                <div className="flex items-center justify-between text-xs font-black text-yellow-400 mb-1">
                  <span className="flex items-center gap-1">
                    <Sparkles className="w-3.5 h-3.5" /> 10% FIRST DEPOSIT BONUS
                  </span>
                  <span className="text-[10px] bg-yellow-500/20 px-2 py-0.5 rounded-full">
                    Min 100 ETB
                  </span>
                </div>
                <p className="text-[11px] text-neutral-300">
                  Send funds via Telebirr/Bank, then enter your receipt details below for Admin verification. First approved deposit earns +10% bonus!
                </p>
              </div>

              <div>
                <label className="text-[11px] text-neutral-400 block mb-1">Bank / Payment Method</label>
                <select
                  value={depMethod}
                  onChange={(e) => setDepMethod(e.target.value)}
                  className="w-full bg-neutral-950 border border-neutral-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-yellow-500"
                >
                  {PAYMENT_METHODS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-4 gap-1.5">
                {[100, 200, 500, 1000].map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => setDepAmount(String(amt))}
                    className={`py-1.5 rounded-lg border text-xs font-bold transition ${
                      Number(depAmount) === amt
                        ? "bg-yellow-500/20 border-yellow-400 text-yellow-300"
                        : "bg-neutral-800 border-neutral-700 text-neutral-300"
                    }`}
                  >
                    {amt} ETB
                  </button>
                ))}
              </div>

              <div>
                <label className="text-[11px] text-neutral-400 block mb-1">Amount (ETB, Min 100)</label>
                <input
                  type="number"
                  min={100}
                  step="any"
                  value={depAmount}
                  onChange={(e) => setDepAmount(e.target.value)}
                  placeholder="100"
                  className="w-full bg-neutral-950 border border-neutral-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-yellow-500"
                />
              </div>

              <div>
                <label className="text-[11px] text-neutral-400 block mb-1">Sender Full Name</label>
                <input
                  type="text"
                  value={depSenderName}
                  onChange={(e) => setDepSenderName(e.target.value)}
                  placeholder="Account / Telebirr sender name"
                  className="w-full bg-neutral-950 border border-neutral-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-yellow-500"
                />
              </div>

              <div>
                <label className="text-[11px] text-neutral-400 block mb-1">Transaction Reference No.</label>
                <input
                  type="text"
                  value={depReference}
                  onChange={(e) => setDepReference(e.target.value)}
                  placeholder="e.g. FT26119ABC123"
                  className="w-full bg-neutral-950 border border-neutral-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-yellow-500"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full bg-yellow-500 hover:bg-yellow-400 text-black font-black py-2.5 rounded-lg text-sm transition disabled:opacity-50"
              >
                {loading ? "Submitting..." : "Submit Deposit for Review"}
              </button>
            </form>
          )}

          {tab === "withdraw" && (
            <form onSubmit={handleWithdrawSubmit} className="space-y-3">
              <div className="bg-neutral-800/80 border border-neutral-700 rounded-xl p-3 text-[11px] text-neutral-300 space-y-1">
                <div className="font-bold text-yellow-400">Withdrawal Limits</div>
                <div>• Minimum withdrawal: <strong>300 ETB</strong></div>
                <div>• Daily cap: <strong>3,000 ETB</strong> (max <strong>1 request per day</strong>)</div>
              </div>

              <div>
                <label className="text-[11px] text-neutral-400 block mb-1">Bank / Telebirr</label>
                <select
                  value={wdMethod}
                  onChange={(e) => setWdMethod(e.target.value)}
                  className="w-full bg-neutral-950 border border-neutral-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-yellow-500"
                >
                  {PAYMENT_METHODS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-[11px] text-neutral-400 block mb-1">Recipient Full Name</label>
                <input
                  type="text"
                  value={wdRecipientName}
                  onChange={(e) => setWdRecipientName(e.target.value)}
                  placeholder="Recipient full name"
                  className="w-full bg-neutral-950 border border-neutral-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-yellow-500"
                />
              </div>

              <div>
                <label className="text-[11px] text-neutral-400 block mb-1">
                  Bank Account / Telebirr Phone
                </label>
                <input
                  type="text"
                  value={wdAccount}
                  onChange={(e) => setWdAccount(e.target.value)}
                  placeholder="0911XXXXXX or 1000XXXXXXXXX"
                  className="w-full bg-neutral-950 border border-neutral-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-yellow-500"
                />
              </div>

              <div>
                <label className="text-[11px] text-neutral-400 block mb-1">Amount (300 - 3,000 ETB)</label>
                <input
                  type="number"
                  min={300}
                  max={3000}
                  step="any"
                  value={wdAmount}
                  onChange={(e) => setWdAmount(e.target.value)}
                  placeholder="300"
                  className="w-full bg-neutral-950 border border-neutral-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-yellow-500"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full bg-yellow-500 hover:bg-yellow-400 text-black font-black py-2.5 rounded-lg text-sm transition disabled:opacity-50"
              >
                {loading ? "Submitting..." : "Submit Withdrawal Request"}
              </button>
            </form>
          )}

          {tab === "history" && (
            <div className="space-y-2">
              {transactions.length === 0 ? (
                <div className="text-center text-neutral-500 py-8 text-xs">
                  No wallet transactions yet.
                </div>
              ) : (
                transactions.map((tx) => (
                  <div
                    key={tx.id}
                    className="bg-neutral-800/70 border border-neutral-700/60 rounded-xl p-3 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-white">{tx.type}</span>
                      {statusBadge(tx.status)}
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-neutral-400 truncate max-w-[230px]">
                        {tx.reference || tx.paymentMethod || "Wallet Transaction"}
                      </span>
                      <span className="font-black text-yellow-400">{Number(tx.amount).toLocaleString()} ETB</span>
                    </div>
                    {tx.reviewNote && (
                      <div className="text-[10px] text-neutral-400">Note: {tx.reviewNote}</div>
                    )}
                    <div className="text-[10px] text-neutral-500">
                      {new Date(tx.createdAt).toLocaleString()}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
