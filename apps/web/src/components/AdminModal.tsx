"use client";

import React, { useState, useEffect } from "react";
import {
  X,
  ShieldAlert,
  Users,
  Coins,
  Activity,
  Ban,
  CheckCircle,
  XCircle,
  PlusCircle,
  MinusCircle,
  RefreshCw,
  Clock,
} from "lucide-react";
import { triggerHaptic } from "../lib/telegram";

interface AdminModalProps {
  isOpen: boolean;
  onClose: () => void;
  token: string | null;
}

export const AdminModal: React.FC<AdminModalProps> = ({ isOpen, onClose, token }) => {
  const [activeTab, setActiveTab] = useState<"approvals" | "users" | "reserve" | "matches">("approvals");
  const [pendingTxs, setPendingTxs] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [stats, setStats] = useState<any>(null);
  const [reserveData, setReserveData] = useState<any>(null);
  const [matches, setMatches] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  // Credit / Debit form state
  const [selectedUser, setSelectedUser] = useState<any | null>(null);
  const [actionType, setActionType] = useState<"credit" | "debit" | null>(null);
  const [amount, setAmount] = useState<string>("500");
  const [note, setNote] = useState<string>("");

  const apiUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";

  const fetchAdminData = async () => {
    if (!token) return;
    setLoading(true);
    try {
      const headers = { Authorization: `Bearer ${token}` };
      const [pRes, uRes, sRes, rRes, mRes] = await Promise.all([
        fetch(`${apiUrl}/api/admin/transactions/pending?status=PENDING`, { headers }),
        fetch(`${apiUrl}/api/admin/users`, { headers }),
        fetch(`${apiUrl}/api/admin/stats`, { headers }),
        fetch(`${apiUrl}/api/admin/reserve`, { headers }),
        fetch(`${apiUrl}/api/admin/matches`, { headers }),
      ]);

      if (pRes.ok) setPendingTxs((await pRes.json()).transactions || []);
      if (uRes.ok) setUsers((await uRes.json()).users || []);
      if (sRes.ok) setStats(await sRes.json());
      if (rRes.ok) setReserveData(await rRes.json());
      if (mRes.ok) setMatches((await mRes.json()).matches || []);
    } catch (err) {
      console.warn("Error fetching admin data:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) fetchAdminData();
  }, [isOpen, token]);

  const handleReviewTx = async (txId: string, decision: "approve" | "reject") => {
    const reason =
      decision === "reject" ? window.prompt("Rejection reason (optional):") || "Rejected by Admin" : undefined;
    triggerHaptic("medium");
    try {
      const res = await fetch(`${apiUrl}/api/admin/transactions/${txId}/${decision}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ note: reason, reason }),
      });
      if (!res.ok) {
        const err = await res.json();
        alert(err.error || `Failed to ${decision} transaction`);
        return;
      }
      await fetchAdminData();
    } catch (err: any) {
      alert(err.message || "Network error");
    }
  };

  const handleReconcile = async () => {
    triggerHaptic("heavy");
    try {
      const res = await fetch(`${apiUrl}/api/admin/reconcile`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      alert(`Reconciliation sweep finished: ${data.resolved || 0} resolved, ${data.stillFailing || 0} failing.`);
      await fetchAdminData();
    } catch (err: any) {
      alert(err.message || "Reconciliation failed");
    }
  };

  const handleToggleBan = async (userId: string) => {
    triggerHaptic("medium");
    try {
      const res = await fetch(`${apiUrl}/api/admin/users/${userId}/toggle-ban`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        fetchAdminData();
      }
    } catch (err) {
      console.warn("Ban toggle error:", err);
    }
  };

  const handleWalletAction = async () => {
    if (!selectedUser || !actionType) return;
    triggerHaptic("heavy");
    const parsedAmount = parseFloat(amount);
    if (isNaN(parsedAmount) || parsedAmount <= 0) {
      alert("Please enter a valid positive amount");
      return;
    }

    try {
      const res = await fetch(`${apiUrl}/api/admin/${actionType}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          userId: selectedUser.id,
          amount: parsedAmount,
          note: note || `Admin ${actionType}`,
        }),
      });

      if (res.ok) {
        alert(`Successfully ${actionType === "credit" ? "credited" : "debited"} ${parsedAmount} ETB`);
        setActionType(null);
        setSelectedUser(null);
        fetchAdminData();
      } else {
        const err = await res.json();
        alert(err.error || "Operation failed");
      }
    } catch (err: any) {
      alert(err.message || "Network error");
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-4">
      <div className="bg-neutral-900 border border-neutral-700 w-full max-w-xl rounded-2xl p-5 shadow-2xl flex flex-col max-h-[92vh] animate-deal text-white">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-neutral-800 pb-3 mb-3">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-5 h-5 text-red-500" />
            <h2 className="text-base font-black uppercase text-red-400 tracking-wide">
              Conquor Admin Center
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={fetchAdminData}
              disabled={loading}
              className="text-neutral-400 hover:text-white p-1 rounded hover:bg-neutral-800 transition"
              title="Refresh"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
            </button>
            <button
              onClick={() => {
                triggerHaptic("light");
                onClose();
              }}
              className="text-neutral-400 hover:text-white p-1 rounded-lg hover:bg-neutral-800 transition"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Tab Switcher */}
        <div className="grid grid-cols-4 gap-1 bg-black/50 p-1 rounded-xl mb-4 text-[11px] font-bold">
          <button
            onClick={() => setActiveTab("approvals")}
            className={`py-1.5 rounded-lg flex items-center justify-center gap-1 transition ${
              activeTab === "approvals" ? "bg-emerald-600 text-white font-black shadow" : "text-neutral-400 hover:text-white"
            }`}
          >
            <Clock className="w-3.5 h-3.5" /> Queue ({pendingTxs.length})
          </button>
          <button
            onClick={() => setActiveTab("users")}
            className={`py-1.5 rounded-lg flex items-center justify-center gap-1 transition ${
              activeTab === "users" ? "bg-red-600 text-white font-black shadow" : "text-neutral-400 hover:text-white"
            }`}
          >
            <Users className="w-3.5 h-3.5" /> Users ({users.length})
          </button>
          <button
            onClick={() => setActiveTab("reserve")}
            className={`py-1.5 rounded-lg flex items-center justify-center gap-1 transition ${
              activeTab === "reserve" ? "bg-yellow-500 text-black font-black shadow" : "text-neutral-400 hover:text-white"
            }`}
          >
            <Coins className="w-3.5 h-3.5" /> Reserve
          </button>
          <button
            onClick={() => setActiveTab("matches")}
            className={`py-1.5 rounded-lg flex items-center justify-center gap-1 transition ${
              activeTab === "matches" ? "bg-blue-600 text-white font-black shadow" : "text-neutral-400 hover:text-white"
            }`}
          >
            <Activity className="w-3.5 h-3.5" /> Matches ({matches.length})
          </button>
        </div>

        {/* Content Area */}
        <div className="overflow-y-auto space-y-3 text-xs pr-1">
          {activeTab === "approvals" && (
            <div className="space-y-2">
              {pendingTxs.length === 0 ? (
                <div className="text-center text-neutral-500 py-8">
                  No pending deposits or withdrawals awaiting review.
                </div>
              ) : (
                pendingTxs.map((tx) => (
                  <div
                    key={tx.id}
                    className="bg-neutral-800/80 border border-neutral-700/60 rounded-xl p-3 space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span
                          className={`text-[10px] px-1.5 py-0.5 rounded font-black ${
                            tx.type === "DEPOSIT"
                              ? "bg-green-500/20 text-green-300 border border-green-500/30"
                              : "bg-amber-500/20 text-amber-300 border border-amber-500/30"
                          }`}
                        >
                          {tx.type}
                        </span>
                        <span className="font-bold text-white">
                          {tx.user?.username || tx.userId}
                        </span>
                      </div>
                      <span className="text-sm font-black text-yellow-400">
                        {Number(tx.amount).toLocaleString()} ETB
                      </span>
                    </div>

                    <div className="text-[11px] text-neutral-300 space-y-0.5">
                      <div>Method: <strong>{tx.paymentMethod || "N/A"}</strong></div>
                      <div>Holder: <strong>{tx.accountHolderName || "N/A"}</strong></div>
                      <div>Ref / Account: <strong>{tx.accountOrRef || tx.reference || "N/A"}</strong></div>
                      <div className="text-[10px] text-neutral-500">{new Date(tx.createdAt).toLocaleString()}</div>
                    </div>

                    <div className="flex items-center gap-2 pt-1">
                      <button
                        onClick={() => handleReviewTx(tx.id, "approve")}
                        className="flex-1 bg-green-600 hover:bg-green-500 text-white py-1.5 rounded-lg font-bold flex items-center justify-center gap-1 transition"
                      >
                        <CheckCircle className="w-3.5 h-3.5" /> Approve
                      </button>
                      <button
                        onClick={() => handleReviewTx(tx.id, "reject")}
                        className="flex-1 bg-red-600/80 hover:bg-red-500 text-white py-1.5 rounded-lg font-bold flex items-center justify-center gap-1 transition"
                      >
                        <XCircle className="w-3.5 h-3.5" /> Reject
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {activeTab === "users" && (
            <div className="space-y-2">
              {users.length === 0 ? (
                <div className="text-center text-neutral-500 py-8">No registered users found.</div>
              ) : (
                users.map((u) => (
                  <div
                    key={u.id}
                    className="bg-neutral-800/80 border border-neutral-700/60 rounded-xl p-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="font-bold text-white truncate flex items-center gap-1.5">
                        <span>{u.username || `User_${u.id.slice(0, 6)}`}</span>
                        {u.isAdmin && (
                          <span className="text-[9px] bg-red-500/20 text-red-400 border border-red-500/30 px-1 rounded font-bold">
                            ADMIN
                          </span>
                        )}
                        {u.isBanned && (
                          <span className="text-[9px] bg-red-600 text-white px-1 rounded font-black">
                            BANNED
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-neutral-400 mt-0.5">
                        Balance: <strong className="text-yellow-400">{u.wallet?.balance ?? 0} ETB</strong> • TG: {u.telegramId}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => {
                          setSelectedUser(u);
                          setActionType("credit");
                        }}
                        className="bg-green-600/80 hover:bg-green-500 text-white px-2 py-1 rounded-md text-[10px] font-bold flex items-center gap-1 transition"
                        title="Credit ETB"
                      >
                        <PlusCircle className="w-3 h-3" /> Credit
                      </button>
                      <button
                        onClick={() => {
                          setSelectedUser(u);
                          setActionType("debit");
                        }}
                        className="bg-amber-600/80 hover:bg-amber-500 text-white px-2 py-1 rounded-md text-[10px] font-bold flex items-center gap-1 transition"
                        title="Debit ETB"
                      >
                        <MinusCircle className="w-3 h-3" /> Debit
                      </button>
                      <button
                        onClick={() => handleToggleBan(u.id)}
                        className={`p-1.5 rounded-md border text-[10px] font-bold transition ${
                          u.isBanned
                            ? "bg-green-900/60 border-green-600 text-green-300"
                            : "bg-red-900/60 border-red-600 text-red-300"
                        }`}
                        title={u.isBanned ? "Unban User" : "Ban User"}
                      >
                        <Ban className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {activeTab === "reserve" && (
            <div className="space-y-3">
              <div className="bg-neutral-800/80 p-3 rounded-xl border border-neutral-700 flex items-center justify-between">
                <div>
                  <div className="text-[10px] text-neutral-400 uppercase font-bold">Reserve Health & Policy</div>
                  <div className="text-[11px] text-neutral-200 mt-0.5">
                    Self-Funded 2× Pots • 1× Forfeits Refunded • Unreconciled: <strong>{reserveData?.unreconciledCount ?? 0}</strong>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className={`text-[10px] px-2 py-0.5 rounded font-black ${
                      reserveData?.status === "CRITICAL"
                        ? "bg-red-600 text-white"
                        : reserveData?.status === "WARNING"
                        ? "bg-yellow-500 text-black"
                        : "bg-green-500/20 text-green-300 border border-green-500/30"
                    }`}
                  >
                    {reserveData?.status || "HEALTHY"}
                  </span>
                  <button
                    onClick={handleReconcile}
                    className="px-2 py-1 rounded bg-neutral-700 hover:bg-neutral-600 text-[10px] font-bold"
                  >
                    Reconcile
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="bg-neutral-800/80 p-3 rounded-xl border border-neutral-700">
                  <div className="text-[10px] text-neutral-400 uppercase font-bold">Platform Reserve Fund</div>
                  <div className="text-lg font-black text-yellow-400 mt-0.5">
                    {reserveData?.reserveBalance ? Number(reserveData.reserveBalance).toLocaleString() : 0} ETB
                  </div>
                  <div className="text-[10px] text-neutral-400 mt-1">
                    Threshold: {reserveData?.minHealthyThreshold ?? 2000} ETB
                  </div>
                </div>

                <div className="bg-neutral-800/80 p-3 rounded-xl border border-neutral-700">
                  <div className="text-[10px] text-neutral-400 uppercase font-bold">House Cut Commission (10%)</div>
                  <div className="text-lg font-black text-green-400 mt-0.5">
                    {stats?.totalHouseCommission ? Number(stats.totalHouseCommission).toLocaleString() : 0} ETB
                  </div>
                  <div className="text-[10px] text-neutral-400 mt-1">50% auto-allocated to reserve</div>
                </div>
              </div>

              <div className="bg-neutral-800/60 rounded-xl p-3 border border-neutral-700/60">
                <div className="text-[11px] font-bold uppercase text-neutral-400 mb-2">
                  Recent Reserve Transactions
                </div>
                <div className="space-y-1.5 max-h-48 overflow-y-auto">
                  {reserveData?.transactions?.length ? (
                    reserveData.transactions.map((tx: any) => (
                      <div
                        key={tx.id}
                        className="bg-black/40 p-2 rounded-lg flex items-center justify-between text-[11px]"
                      >
                        <div>
                          <div className="font-bold text-white">{tx.reason}</div>
                          <div className="text-[9px] text-neutral-400">{new Date(tx.createdAt).toLocaleString()}</div>
                        </div>
                        <div className="font-black text-yellow-400">+{Number(tx.amount).toFixed(2)} ETB</div>
                      </div>
                    ))
                  ) : (
                    <div className="text-center text-neutral-500 py-4">No reserve transactions recorded yet.</div>
                  )}
                </div>
              </div>
            </div>
          )}

          {activeTab === "matches" && (
            <div className="space-y-2">
              {matches.length === 0 ? (
                <div className="text-center text-neutral-500 py-8">No match history recorded yet.</div>
              ) : (
                matches.map((m) => (
                  <div
                    key={m.id}
                    className="bg-neutral-800/80 border border-neutral-700/60 rounded-xl p-3"
                  >
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="font-bold text-white text-xs">Match #{m.id.slice(-6)}</span>
                      <span className="text-[9px] bg-yellow-500/20 text-yellow-400 px-1.5 py-0.5 rounded font-black border border-yellow-500/30">
                        {m.status}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-1 text-[11px] text-neutral-400">
                      <div>Pot: <strong className="text-white">{m.pot} ETB</strong></div>
                      <div>Multiplier: <strong className="text-white">{m.multiplier}×</strong></div>
                      <div>Win: <strong className="text-purple-400">{m.winType || "N/A"}</strong></div>
                    </div>
                    {m.shuffleProof && (
                      <div className="text-[9px] text-neutral-500 font-mono mt-1.5 truncate">
                        Proof: {m.shuffleProof}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          )}
        </div>

        {/* Credit / Debit Prompt Modal Overlay */}
        {selectedUser && actionType && (
          <div className="mt-4 p-3 bg-neutral-800 border border-neutral-600 rounded-xl space-y-2">
            <div className="font-bold text-xs text-white">
              {actionType === "credit" ? "Credit ETB to" : "Debit ETB from"} {selectedUser.username}
            </div>
            <div className="flex gap-2">
              <input
                type="number"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="Amount (ETB)"
                className="bg-black/60 border border-neutral-600 rounded-lg px-2 py-1 text-xs text-white flex-1"
              />
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Reason / Reference"
                className="bg-black/60 border border-neutral-600 rounded-lg px-2 py-1 text-xs text-white flex-1"
              />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                onClick={() => {
                  setSelectedUser(null);
                  setActionType(null);
                }}
                className="px-3 py-1 rounded bg-neutral-700 hover:bg-neutral-600 text-xs text-neutral-300"
              >
                Cancel
              </button>
              <button
                onClick={handleWalletAction}
                className="px-3 py-1 rounded bg-yellow-500 hover:bg-yellow-400 text-black font-black text-xs"
              >
                Confirm {actionType.toUpperCase()}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
