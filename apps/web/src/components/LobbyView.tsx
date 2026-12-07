"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useGameStore } from "../lib/store";
import { getSocket } from "../lib/socket";
import type { StakeAmount } from "@conquor/shared";
import { triggerHaptic } from "../lib/telegram";
import { getLang, setLang, t, type Lang } from "../lib/i18n";
import { Wallet, Play, Users, Shield, BookOpen, Eye, Gift, Copy, Check } from "lucide-react";
import { WalletModal } from "./WalletModal";
import { InstructionsModal } from "./InstructionsModal";
import { AdminModal } from "./AdminModal";

export const LobbyView: React.FC = () => {
  const {
    user,
    token,
    balance,
    selectedStake,
    setSelectedStake,
    setActiveRoom,
    setErrorMessage,
    setIsSpectator,
  } = useGameStore();

  const [isWalletOpen, setIsWalletOpen] = useState(false);
  const [isInstructionsOpen, setIsInstructionsOpen] = useState(false);
  const [isAdminOpen, setIsAdminOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [rooms, setRooms] = useState<any[]>([]);
  const [referralData, setReferralData] = useState<{
    referralCode: string;
    referralLink: string;
    referredFriendsCount: number;
    qualifiedFriendsCount: number;
    earnedRewards: number;
  } | null>(null);
  const [copied, setCopied] = useState(false);
  const [lang, setLangState] = useState<Lang>("en");

  useEffect(() => {
    setLangState(getLang());
  }, []);

  const toggleLanguage = () => {
    const next: Lang = lang === "en" ? "am" : "en";
    setLang(next);
    setLangState(next);
    triggerHaptic("light");
  };

  const STAKES: StakeAmount[] = [50, 100, 200, 500];

  const fetchRooms = async () => {
    const apiUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";
    try {
      const res = await fetch(`${apiUrl}/api/rooms`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setRooms(data.rooms || []);
      }
    } catch {
      // ignore
    }
  };

  const fetchReferral = async () => {
    const apiUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";
    try {
      const res = await fetch(`${apiUrl}/api/wallet/referral`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setReferralData(data);
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    fetchRooms();
    fetchReferral();
    const interval = setInterval(fetchRooms, 4000);
    return () => clearInterval(interval);
  }, [token]);

  const handleCopyReferral = () => {
    if (!referralData?.referralLink) return;
    navigator.clipboard.writeText(referralData.referralLink);
    setCopied(true);
    triggerHaptic("success");
    setTimeout(() => setCopied(false), 2000);
  };

  const handleSpectate = (roomId: string) => {
    triggerHaptic("medium");
    const socket = getSocket(token || undefined);
    if (!socket.connected) socket.connect();
    socket.emit("spectate_room", { roomId });
    setIsSpectator(true);
    setActiveRoom({
      roomId,
      status: "PLAYING",
      players: [],
      countdownEndsAt: null,
    });
  };

  const handleJoinOrCreate = async (stake: StakeAmount, roomId?: string) => {
    triggerHaptic("medium");
    if (balance < stake) {
      setErrorMessage(`Insufficient balance: You need ${stake} ETB to join this table.`);
      setIsWalletOpen(true);
      return;
    }

    setLoading(true);
    const socket = getSocket(token || undefined);
    if (!socket.connected) {
      socket.connect();
    }

    let targetRoomId = roomId;

    if (!targetRoomId) {
      // Find matching room or create new
      const matching = rooms.find((r) => r.stake === stake && r.status === "WAITING");
      if (matching) {
        targetRoomId = matching.id;
      } else {
        const apiUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";
        try {
          const res = await fetch(`${apiUrl}/api/rooms`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ stake, visibility: "PUBLIC" }),
          });
          const data = await res.json();
          targetRoomId = data.room?.id;
        } catch {
          targetRoomId = `room_${Date.now()}`;
        }
      }
    }

    if (targetRoomId) {
      socket.emit("join_room", { roomId: targetRoomId });
      setActiveRoom({
        roomId: targetRoomId,
        status: "WAITING",
        players: [{ userId: user?.id || "me", username: user?.username || "You" }],
        countdownEndsAt: null,
      });
    }

    setLoading(false);
  };

  return (
    <div className="max-w-md mx-auto min-h-screen flex flex-col justify-between p-4 pb-8">
      {/* Top Header */}
      <div>
        <header className="flex items-center justify-between py-3 mb-6">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-gradient-to-tr from-yellow-500 to-amber-300 border border-yellow-400 flex items-center justify-center text-black font-black text-sm shadow">
              CQ
            </div>
            <div>
              <div className="text-sm font-bold text-white flex items-center gap-1.5">
                <span>{user?.username || "Player"}</span>
                {user?.isAdmin && (
                  <span className="text-[9px] bg-red-600/80 text-white px-1 rounded font-black">
                    ADMIN
                  </span>
                )}
              </div>
              <div className="text-[11px] text-green-400 flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-green-400 animate-pulse" /> Online
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={toggleLanguage}
              className="px-2 py-1 rounded-full bg-neutral-900 border border-neutral-700 hover:border-yellow-400/50 text-[10px] font-bold text-neutral-300 hover:text-yellow-400 transition"
              title="Switch Language (English / አማርኛ)"
            >
              {lang === "en" ? "አማ" : "EN"}
            </button>

            {/* Rules / Guide Button */}
            <button
              onClick={() => {
                triggerHaptic("light");
                setIsInstructionsOpen(true);
              }}
              className="p-2 rounded-full bg-neutral-900 border border-neutral-700 hover:border-yellow-400/50 text-neutral-300 hover:text-yellow-400 transition"
              title="Game Rules"
            >
              <BookOpen className="w-4 h-4" />
            </button>

            {/* Admin Center Button (shown if user is admin or in dev mode) */}
            {user?.isAdmin && (
              <button
                onClick={() => {
                  triggerHaptic("medium");
                  setIsAdminOpen(true);
                }}
                className="p-2 rounded-full bg-red-950/80 border border-red-600/60 hover:border-red-400 text-red-300 hover:text-white transition shadow"
                title="Admin Control Center"
              >
                <Shield className="w-4 h-4" />
              </button>
            )}

            {/* Wallet Button */}
            <button
              onClick={() => {
                triggerHaptic("light");
                setIsWalletOpen(true);
              }}
              className="flex items-center gap-2 bg-gradient-to-r from-neutral-900 to-neutral-800 border border-neutral-700 hover:border-yellow-500/50 px-3 py-1.5 rounded-full shadow transition"
            >
              <Wallet className="w-4 h-4 text-yellow-400" />
              <div className="text-right">
                <div className="text-xs font-black text-white">{balance.toLocaleString()}</div>
                <div className="text-[9px] font-bold text-yellow-400 leading-none">ETB</div>
              </div>
            </button>
          </div>
        </header>

        {/* Hero Card */}
        <div className="bg-gradient-to-br from-green-950/80 via-felt-dark to-neutral-900 border border-green-600/30 rounded-2xl p-5 mb-6 text-center card-shadow relative overflow-hidden">
          <div className="absolute top-0 right-0 -mr-6 -mt-6 w-24 h-24 bg-yellow-500/10 rounded-full blur-xl pointer-events-none" />
          <h1 className="text-2xl font-black text-yellow-400 tracking-wide uppercase mb-1">
            CONQUOR
          </h1>
          <p className="text-xs text-neutral-300 mb-4 max-w-xs mx-auto">
            Traditional Ethiopian Rummy. 2-4 Players. Open with 41+ points or complete Dobe to win!
          </p>

          {/* Stake Amount Selector */}
          <div className="text-[11px] font-bold uppercase text-neutral-400 mb-2">
            Select Table Stake (ETB)
          </div>
          <div className="grid grid-cols-4 gap-2 mb-4">
            {STAKES.map((stake) => (
              <button
                key={stake}
                onClick={() => {
                  triggerHaptic("light");
                  setSelectedStake(stake);
                }}
                className={`py-2 rounded-xl text-xs font-black border transition-all ${
                  selectedStake === stake
                    ? "bg-yellow-500 text-black border-yellow-400 shadow-md scale-105"
                    : "bg-neutral-900/80 text-neutral-300 border-neutral-700 hover:border-neutral-500"
                }`}
              >
                {stake}
              </button>
            ))}
          </div>

          {/* Quick Play CTA */}
          <button
            onClick={() => handleJoinOrCreate(selectedStake)}
            disabled={loading}
            className="w-full bg-gradient-to-r from-yellow-500 to-amber-400 hover:from-yellow-400 hover:to-amber-300 text-black font-black py-3 rounded-xl text-sm transition flex items-center justify-center gap-2 shadow-lg shadow-yellow-500/20 active:scale-98"
          >
            <Play className="w-4 h-4 fill-black" />
            Play Table ({selectedStake} ETB)
          </button>
        </div>

        {/* Open Tables List */}
        <div className="mb-6">
          <div className="flex items-center justify-between mb-2 px-1">
            <span className="text-xs font-bold text-neutral-400 uppercase tracking-wider flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5" /> Open Tables
            </span>
            <span className="text-[11px] text-neutral-500">{rooms.length} active</span>
          </div>

          <div className="space-y-2">
            {rooms.length === 0 ? (
              <div className="bg-neutral-900/60 border border-neutral-800 rounded-xl p-4 text-center text-xs text-neutral-500">
                No waiting tables right now. Click "Play Table" to create one!
              </div>
            ) : (
              rooms.map((r) => {
                const isPlaying = r.status === "PLAYING";
                return (
                  <div
                    key={r.id}
                    className="bg-neutral-900/90 border border-neutral-800 rounded-xl p-3 flex items-center justify-between"
                  >
                    <div>
                      <div className="text-xs font-bold text-white flex items-center gap-2">
                        <span>Table #{r.id.slice(-4)}</span>
                        <span className="text-[10px] bg-yellow-500/20 text-yellow-400 font-bold px-1.5 py-0.5 rounded border border-yellow-500/30">
                          {r.stake} ETB
                        </span>
                        {isPlaying && (
                          <span className="text-[9px] bg-purple-900/80 text-purple-300 font-black px-1.5 py-0.5 rounded border border-purple-500/30">
                            LIVE
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] text-neutral-400">
                        {r.players?.length || 1}/4 Players
                        {isPlaying && r.spectators?.length > 0 && ` • ${r.spectators.length} watching`}
                      </div>
                    </div>

                    {isPlaying ? (
                      <button
                        onClick={() => handleSpectate(r.id)}
                        className="bg-purple-950/80 hover:bg-purple-900 border border-purple-500/50 hover:border-purple-400 px-3 py-1.5 rounded-lg text-xs font-bold text-purple-200 hover:text-white transition flex items-center gap-1.5 shadow"
                      >
                        <Eye className="w-3.5 h-3.5 text-purple-400" />
                        Spectate
                      </button>
                    ) : (
                      <button
                        onClick={() => handleJoinOrCreate(r.stake, r.id)}
                        className="bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 px-3 py-1.5 rounded-lg text-xs font-bold text-white transition"
                      >
                        Join
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Referral System Card */}
        <div className="bg-gradient-to-br from-amber-950/40 via-neutral-900 to-neutral-900 border border-amber-600/30 rounded-2xl p-4 mb-6 shadow-md">
          <div className="flex items-center gap-2 mb-1.5">
            <Gift className="w-4 h-4 text-yellow-400" />
            <h3 className="text-xs font-black text-yellow-400 uppercase tracking-wide">
              Refer Friends &bull; Earn 15 ETB Each
            </h3>
          </div>
          <p className="text-[11px] text-neutral-300 mb-3 leading-relaxed">
            Invite friends to Conquor! When your referred friend completes their first <span className="font-bold text-yellow-300">3 matches</span>, you both receive <span className="font-bold text-green-400">15 ETB</span> bonus credited instantly to your wallet.
          </p>

          <div className="flex items-center gap-2 mb-3">
            <div className="flex-1 bg-black/60 border border-neutral-700 rounded-xl px-3 py-2 text-xs text-neutral-300 font-mono truncate">
              {referralData?.referralLink || "Loading referral link..."}
            </div>
            <button
              onClick={handleCopyReferral}
              className="bg-yellow-500 hover:bg-yellow-400 text-black px-3 py-2 rounded-xl text-xs font-black flex items-center gap-1 transition shadow active:scale-95"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? "Copied" : "Copy"}
            </button>
          </div>

          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="bg-black/40 border border-white/5 rounded-xl p-2">
              <div className="text-xs font-black text-white">{referralData?.referredFriendsCount || 0}</div>
              <div className="text-[9px] text-neutral-400">Invited</div>
            </div>
            <div className="bg-black/40 border border-white/5 rounded-xl p-2">
              <div className="text-xs font-black text-green-400">{referralData?.qualifiedFriendsCount || 0}</div>
              <div className="text-[9px] text-neutral-400">Qualified (3+ G)</div>
            </div>
            <div className="bg-black/40 border border-white/5 rounded-xl p-2">
              <div className="text-xs font-black text-yellow-400">+{referralData?.earnedRewards || 0} ETB</div>
              <div className="text-[9px] text-neutral-400">Rewards Earned</div>
            </div>
          </div>
        </div>
      </div>

      {/* Quick Navigation Strip to Dedicated App Pages */}
      <nav className="flex flex-wrap justify-center gap-x-3 gap-y-1.5 text-[11px] text-neutral-400 mb-4 px-2">
        <Link href="/profile" className="hover:text-yellow-400 transition">{t("profile", lang)}</Link>
        <Link href="/leaderboard" className="hover:text-yellow-400 transition">{t("leaderboard", lang)}</Link>
        <Link href="/transactions" className="hover:text-yellow-400 transition">{t("history", lang)}</Link>
        <Link href="/referrals" className="hover:text-yellow-400 transition">{t("referrals", lang)}</Link>
        <Link href="/notifications" className="hover:text-yellow-400 transition">{t("alerts", lang)}</Link>
        <Link href="/support" className="hover:text-yellow-400 transition">{t("support", lang)}</Link>
        <Link href="/verify" className="hover:text-yellow-400 transition">{t("verify", lang)}</Link>
        <Link href="/legal/terms" className="hover:text-yellow-400 transition">{t("terms", lang)}</Link>
        {user?.isAdmin && (
          <Link href="/admin" className="text-red-400 font-bold hover:text-red-300 transition">{t("admin", lang)}</Link>
        )}
      </nav>

      {/* Footer Info */}
      <footer className="text-center text-[10px] text-neutral-500 pt-4 border-t border-neutral-800">
        Official Ethiopian Conquor Community Standard v2.0 • 10% House Cut • Server Authoritative
      </footer>

      {/* Wallet Modal */}
      <WalletModal isOpen={isWalletOpen} onClose={() => setIsWalletOpen(false)} />

      {/* Rules & Guide Modal */}
      <InstructionsModal isOpen={isInstructionsOpen} onClose={() => setIsInstructionsOpen(false)} />

      {/* Admin Control Center Modal */}
      <AdminModal isOpen={isAdminOpen} onClose={() => setIsAdminOpen(false)} token={token} />
    </div>
  );
};
