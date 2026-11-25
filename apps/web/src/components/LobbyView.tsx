"use client";

import React, { useState, useEffect } from "react";
import { useGameStore } from "../lib/store";
import { getSocket } from "../lib/socket";
import type { StakeAmount } from "@conquor/shared";
import { triggerHaptic } from "../lib/telegram";
import { Wallet, Play, Plus, Users, Shield, BookOpen } from "lucide-react";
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
  } = useGameStore();

  const [isWalletOpen, setIsWalletOpen] = useState(false);
  const [isInstructionsOpen, setIsInstructionsOpen] = useState(false);
  const [isAdminOpen, setIsAdminOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [rooms, setRooms] = useState<any[]>([]);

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

  useEffect(() => {
    fetchRooms();
    const interval = setInterval(fetchRooms, 4000);
    return () => clearInterval(interval);
  }, [token]);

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
              rooms.map((r) => (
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
                    </div>
                    <div className="text-[10px] text-neutral-400">
                      {r.players?.length || 1}/4 Players
                    </div>
                  </div>

                  <button
                    onClick={() => handleJoinOrCreate(r.stake, r.id)}
                    className="bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 px-3 py-1.5 rounded-lg text-xs font-bold text-white transition"
                  >
                    Join
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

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
