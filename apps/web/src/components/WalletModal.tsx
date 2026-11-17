"use client";

import React, { useState } from "react";
import { useGameStore } from "../lib/store";
import { X, ArrowDownRight, ArrowUpRight, PlusCircle } from "lucide-react";
import { triggerHaptic } from "../lib/telegram";

interface WalletModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const WalletModal: React.FC<WalletModalProps> = ({ isOpen, onClose }) => {
  const { balance, setBalance, user, token } = useGameStore();
  const [withdrawAmount, setWithdrawAmount] = useState("");
  const [withdrawAccount, setWithdrawAccount] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  if (!isOpen) return null;

  const handleWithdraw = async (e: React.FormEvent) => {
    e.preventDefault();
    const amount = parseFloat(withdrawAmount);
    if (!amount || amount <= 0 || amount > balance) {
      setMessage("Invalid withdrawal amount");
      triggerHaptic("error");
      return;
    }

    setLoading(true);
    const apiUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";
    try {
      const res = await fetch(`${apiUrl}/api/wallet/withdraw`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          amount,
          phoneOrAccount: withdrawAccount,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setMessage(data.error || "Withdrawal failed");
        triggerHaptic("error");
      } else {
        setBalance(balance - amount);
        setMessage(`Withdrawal of ${amount} ETB submitted successfully!`);
        setWithdrawAmount("");
        setWithdrawAccount("");
        triggerHaptic("success");
      }
    } catch {
      // Local demo mode simulation
      setBalance(balance - amount);
      setMessage(`Withdrawal of ${amount} ETB submitted (Demo Mode)!`);
      triggerHaptic("success");
    } finally {
      setLoading(false);
    }
  };

  const handleAdminTopup = (amount: number) => {
    setBalance(balance + amount);
    setMessage(`Added ${amount} ETB to wallet!`);
    triggerHaptic("success");
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-neutral-900 border border-neutral-700 w-full max-w-md rounded-2xl p-6 text-white shadow-2xl relative">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-1.5 rounded-full hover:bg-neutral-800 text-neutral-400 hover:text-white"
        >
          <X className="w-5 h-5" />
        </button>

        <h2 className="text-xl font-bold mb-4 flex items-center gap-2">
          <span>💼</span> Conquor Wallet
        </h2>

        {/* Balance Card */}
        <div className="bg-gradient-to-br from-green-900 to-emerald-950 border border-green-600/40 rounded-xl p-4 mb-6">
          <div className="text-xs uppercase font-medium text-green-300 mb-1">Available Balance</div>
          <div className="text-3xl font-black text-white flex items-baseline gap-2">
            <span>{balance.toLocaleString()}</span>
            <span className="text-sm font-bold text-yellow-400">ETB</span>
          </div>
          <div className="text-[11px] text-green-400/80 mt-1">
            Player: {user?.username || "Telegram User"}
          </div>
        </div>

        {/* Quick Admin Test Top-up */}
        <div className="mb-6">
          <div className="text-xs font-semibold text-neutral-400 mb-2 flex items-center gap-1.5">
            <PlusCircle className="w-3.5 h-3.5 text-yellow-400" /> Quick Top-Up (Testing / Admin):
          </div>
          <div className="grid grid-cols-3 gap-2">
            {[100, 500, 1000].map((amt) => (
              <button
                key={amt}
                onClick={() => handleAdminTopup(amt)}
                className="bg-neutral-800 hover:bg-neutral-700 border border-neutral-600 rounded-lg py-2 text-xs font-bold text-yellow-400 transition"
              >
                +{amt} ETB
              </button>
            ))}
          </div>
        </div>

        {/* Withdrawal Form */}
        <form onSubmit={handleWithdraw} className="space-y-3">
          <div className="text-xs font-semibold text-neutral-400 flex items-center gap-1.5">
            <ArrowUpRight className="w-3.5 h-3.5 text-red-400" /> Request Withdrawal
          </div>

          <div>
            <label className="text-[11px] text-neutral-400 block mb-1">Amount (ETB)</label>
            <input
              type="number"
              placeholder="e.g. 200"
              value={withdrawAmount}
              onChange={(e) => setWithdrawAmount(e.target.value)}
              className="w-full bg-neutral-950 border border-neutral-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-yellow-500"
            />
          </div>

          <div>
            <label className="text-[11px] text-neutral-400 block mb-1">
              Telebirr / CBE Account / Phone
            </label>
            <input
              type="text"
              placeholder="0911XXXXXX"
              value={withdrawAccount}
              onChange={(e) => setWithdrawAccount(e.target.value)}
              className="w-full bg-neutral-950 border border-neutral-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-yellow-500"
            />
          </div>

          {message && (
            <div className="text-xs p-2 rounded bg-neutral-800 border border-neutral-700 text-yellow-300">
              {message}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-yellow-500 hover:bg-yellow-400 text-black font-bold py-2.5 rounded-lg text-sm transition mt-2 disabled:opacity-50"
          >
            {loading ? "Processing..." : "Submit Withdrawal"}
          </button>
        </form>
      </div>
    </div>
  );
};
