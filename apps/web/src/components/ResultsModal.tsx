"use client";

import React, { useEffect } from "react";
import { useGameStore } from "../lib/store";
import { Trophy, RefreshCw, LogOut } from "lucide-react";
import { triggerHaptic } from "../lib/telegram";
import { fireConfetti } from "../lib/confetti";
import { sound } from "../lib/sound";

export const ResultsModal: React.FC = () => {
  const { matchResult, setMatchResult, setActiveRoom, setMatchState, setPrivateHand, user } =
    useGameStore();

  useEffect(() => {
    if (matchResult) {
      fireConfetti(3500);
      sound.playVictoryFanfare();
    }
  }, [matchResult]);

  if (!matchResult) return null;

  const isMe = user?.id === matchResult.winnerId;

  const handleBackToLobby = () => {
    triggerHaptic("medium");
    setMatchResult(null);
    setActiveRoom(null);
    setMatchState(null);
    setPrivateHand(null);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4">
      <div className="bg-gradient-to-b from-neutral-900 to-neutral-950 border-2 border-yellow-500/60 w-full max-w-sm rounded-3xl p-6 text-white text-center shadow-2xl relative animate-in fade-in zoom-in duration-200">
        <div className="w-16 h-16 rounded-full bg-gradient-to-tr from-yellow-500 to-amber-300 mx-auto flex items-center justify-center text-black mb-3 shadow-lg shadow-yellow-500/30">
          <Trophy className="w-8 h-8" />
        </div>

        <h2 className="text-2xl font-black tracking-tight text-yellow-400 uppercase">
          {isMe ? "Victory!" : "Match Finished"}
        </h2>

        <p className="text-xs text-neutral-400 mt-1 mb-4">
          Win Type: <span className="font-bold text-white">{matchResult.winType}</span>
          {matchResult.multiplier === 2 && (
            <span className="ml-1.5 px-1.5 py-0.5 rounded bg-yellow-500/20 text-yellow-400 text-[10px] font-black border border-yellow-500/40">
              2X MULTIPLIER
            </span>
          )}
        </p>

        {/* Payout Card */}
        <div className="bg-neutral-800/80 border border-neutral-700 rounded-2xl p-4 mb-5">
          <div className="text-[11px] text-neutral-400 uppercase font-bold tracking-wider mb-1">
            Total Payout
          </div>
          <div className="text-3xl font-black text-green-400">
            +{matchResult.payout.toLocaleString()}{" "}
            <span className="text-sm font-bold text-yellow-400">ETB</span>
          </div>

          <div className="border-t border-neutral-700/60 mt-3 pt-2 grid grid-cols-2 text-[10px] text-neutral-400">
            <div>
              House Cut: <span className="text-neutral-200 font-semibold">{matchResult.houseCut} ETB</span>
            </div>
            {matchResult.reserveContribution > 0 ? (
              <div>
                Reserve: <span className="text-yellow-400 font-semibold">+{matchResult.reserveContribution} ETB</span>
              </div>
            ) : (
              <div>
                Platform: <span className="text-neutral-200 font-semibold">10% Cut</span>
              </div>
            )}
          </div>
        </div>

        {/* Action Buttons */}
        <div className="space-y-2">
          <button
            onClick={handleBackToLobby}
            className="w-full bg-yellow-500 hover:bg-yellow-400 text-black font-black py-3 rounded-xl text-sm transition flex items-center justify-center gap-2 shadow-lg shadow-yellow-500/20"
          >
            <LogOut className="w-4 h-4" />
            Back to Lobby
          </button>
        </div>
      </div>
    </div>
  );
};
