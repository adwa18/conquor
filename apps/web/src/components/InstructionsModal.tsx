"use client";

import React, { useState } from "react";
import { X, BookOpen, Award, Shield, AlertCircle, Sparkles, CheckCircle2 } from "lucide-react";
import { triggerHaptic } from "../lib/telegram";

interface InstructionsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const InstructionsModal: React.FC<InstructionsModalProps> = ({ isOpen, onClose }) => {
  const [activeTab, setActiveTab] = useState<"basics" | "opening" | "dobe" | "jokers" | "fairness">("basics");

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
      <div className="bg-neutral-900 border border-neutral-700 w-full max-w-lg rounded-2xl p-5 shadow-2xl flex flex-col max-h-[90vh] animate-deal text-white">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-neutral-800 pb-3 mb-3">
          <div className="flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-yellow-400" />
            <h2 className="text-base font-black uppercase text-yellow-400 tracking-wide">
              Conquor Rulebook & Guide
            </h2>
          </div>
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

        {/* Tab Switcher */}
        <div className="flex gap-1 bg-black/50 p-1 rounded-xl mb-4 text-xs font-bold overflow-x-auto">
          {[
            { id: "basics", label: "Basics" },
            { id: "opening", label: "Opening (41+)" },
            { id: "dobe", label: "Dobe (2×)" },
            { id: "jokers", label: "Jokers & Rules" },
            { id: "fairness", label: "Money & Reserve" },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => {
                triggerHaptic("light");
                setActiveTab(t.id as any);
              }}
              className={`px-3 py-1.5 rounded-lg whitespace-nowrap transition-all ${
                activeTab === t.id
                  ? "bg-yellow-500 text-black shadow font-black"
                  : "text-neutral-400 hover:text-white"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Tab Content Area */}
        <div className="overflow-y-auto space-y-4 text-xs leading-relaxed pr-1 text-neutral-300">
          {activeTab === "basics" && (
            <div className="space-y-3">
              <div className="bg-neutral-800/60 p-3 rounded-xl border border-neutral-700/50">
                <h3 className="font-bold text-white text-sm mb-1 flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-yellow-400" /> Objective & Deal
                </h3>
                <p>
                  Conquor is the premier traditional Ethiopian Rummy card game played with 2 to 4 players.
                  Each player is dealt <strong className="text-white">13 cards</strong>. The first player
                  (previous winner) receives <strong className="text-white">14 cards</strong> and starts by
                  acting/discarding without drawing.
                </p>
              </div>

              <div className="bg-neutral-800/60 p-3 rounded-xl border border-neutral-700/50">
                <h3 className="font-bold text-white text-sm mb-1 flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-yellow-400" /> Turn Sequence (15s Timers)
                </h3>
                <ol className="list-decimal list-inside space-y-1 pl-1">
                  <li>
                    <strong className="text-white">Draw Phase (15s):</strong> Draw from the Deck, pick the
                    top Discard card, or claim the Bottom Card.
                  </li>
                  <li>
                    <strong className="text-white">Action Phase (15s):</strong> Lay melds, extend table melds,
                    or replace table jokers.
                  </li>
                  <li>
                    <strong className="text-white">Discard:</strong> Finish your turn by selecting 1 card to discard.
                  </li>
                </ol>
              </div>

              <div className="bg-neutral-800/60 p-3 rounded-xl border border-neutral-700/50">
                <h3 className="font-bold text-white text-sm mb-1 flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-yellow-400" /> Winning the Game
                </h3>
                <p>
                  To declare victory, your entire hand must be legally melded, leaving exactly
                  <strong className="text-white"> 1 card for the final discard</strong>.
                </p>
              </div>
            </div>
          )}

          {activeTab === "opening" && (
            <div className="space-y-3">
              <div className="bg-neutral-800/60 p-3 rounded-xl border border-neutral-700/50">
                <h3 className="font-bold text-white text-sm mb-1 flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-green-400" /> 41+ Points Opening Requirement
                </h3>
                <p>
                  Before you can lay individual cards on table melds, you must be <strong className="text-white">OPEN</strong>.
                  To open, your initial laid melds must total at least <strong className="text-yellow-400 font-bold">41 points</strong>.
                </p>
              </div>

              <div className="bg-neutral-800/60 p-3 rounded-xl border border-neutral-700/50">
                <h3 className="font-bold text-white text-sm mb-1">Card Point Values</h3>
                <div className="grid grid-cols-2 gap-2 mt-1.5">
                  <div className="bg-black/40 p-2 rounded-lg">
                    <span className="text-white font-bold">Ace (A):</span> 14 pts (or 1 pt in A-2-3 runs)
                  </div>
                  <div className="bg-black/40 p-2 rounded-lg">
                    <span className="text-white font-bold">K, Q, J, 10:</span> 10 to 13 pts
                  </div>
                  <div className="bg-black/40 p-2 rounded-lg">
                    <span className="text-white font-bold">Number cards (2-9):</span> Face value (2-9 pts)
                  </div>
                  <div className="bg-black/40 p-2 rounded-lg">
                    <span className="text-white font-bold">Jokers / Wilds:</span> Score as the card replaced
                  </div>
                </div>
              </div>

              <div className="bg-neutral-800/60 p-3 rounded-xl border border-neutral-700/50">
                <h3 className="font-bold text-white text-sm mb-1 flex items-center gap-1.5">
                  <AlertCircle className="w-4 h-4 text-amber-400" /> Rule 17: Closed Discard Pickup
                </h3>
                <p>
                  Closed players may draw the top card from the discard pile, but <strong className="text-white">MUST open (41+ pts) in the same turn</strong>.
                  If you fail to open, the picked discard card is automatically returned to the top of the discard pile, your turn resets to DRAW, and your timer restarts!
                </p>
              </div>
            </div>
          )}

          {activeTab === "dobe" && (
            <div className="space-y-3">
              <div className="bg-gradient-to-br from-purple-950/60 to-neutral-900 p-3 rounded-xl border border-purple-500/40">
                <h3 className="font-black text-purple-300 text-sm mb-1 flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-purple-400" /> Dobe (Double Victory — 2× Multiplier)
                </h3>
                <p>
                  Dobe is a special secret winning hand consisting of:
                </p>
                <div className="bg-black/50 p-2.5 rounded-lg my-2 border border-purple-500/30 text-white font-bold text-center">
                  5 Pairs + 1 Thrice + 1 Final Discard (14 Cards Total)
                </div>
                <ul className="list-disc list-inside space-y-1 text-neutral-300">
                  <li>Pairs can be identical ranks or matched with wildcards/jokers.</li>
                  <li>A player who has already opened with 41+ points <strong className="text-white">CANNOT</strong> declare Dobe.</li>
                  <li>Dobe pays <strong className="text-yellow-400">2× the net pot</strong>!</li>
                </ul>
              </div>

              <div className="bg-neutral-800/60 p-3 rounded-xl border border-neutral-700/50">
                <h3 className="font-bold text-white text-sm mb-1">Bottom Card & Dobe</h3>
                <p>
                  Closed and Dobe-intent players can claim the face-up bottom card to complete their hand. Open players are barred from taking the bottom card.
                </p>
              </div>
            </div>
          )}

          {activeTab === "jokers" && (
            <div className="space-y-3">
              <div className="bg-neutral-800/60 p-3 rounded-xl border border-neutral-700/50">
                <h3 className="font-bold text-white text-sm mb-1">Printed Jokers vs. Called Joker</h3>
                <p>
                  Each deck contains 2 printed jokers (wildcards). In addition, at the beginning of each match,
                  a <strong className="text-yellow-400">Called Joker</strong> is generated from the revealed bottom card.
                </p>
              </div>

              <div className="bg-neutral-800/60 p-3 rounded-xl border border-neutral-700/50">
                <h3 className="font-bold text-white text-sm mb-1">The 10 Called-Joker Rules</h3>
                <p className="mb-2 text-neutral-400">
                  The match winner selects the rule for the following match (default SAME):
                </p>
                <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                  <div className="bg-black/40 p-1.5 rounded"><strong>SAME:</strong> Identical rank & suit</div>
                  <div className="bg-black/40 p-1.5 rounded"><strong>SAME OPPOSITE:</strong> Same rank, opposite color</div>
                  <div className="bg-black/40 p-1.5 rounded"><strong>ONE UP / TWO UP:</strong> +1 or +2 rank</div>
                  <div className="bg-black/40 p-1.5 rounded"><strong>ONE DOWN / TWO DOWN:</strong> -1 or -2 rank</div>
                </div>
                <p className="mt-2 text-[10px] text-neutral-400">
                  * Rank wrapping is circular: King + 1 = Ace; Ace + 1 = 2. If the bottom card is a printed joker, it is returned to the deck and redrawn.
                </p>
              </div>

              <div className="bg-neutral-800/60 p-3 rounded-xl border border-neutral-700/50">
                <h3 className="font-bold text-white text-sm mb-1">Replacing Jokers (Rule 22)</h3>
                <p>
                  Open players can replace a joker used in any table meld with the actual natural card it represents, claiming the joker into their own hand!
                </p>
              </div>
            </div>
          )}

          {activeTab === "fairness" && (
            <div className="space-y-3">
              <div className="bg-neutral-800/60 p-3 rounded-xl border border-neutral-700/50">
                <h3 className="font-bold text-white text-sm mb-1 flex items-center gap-1.5">
                  <Shield className="w-4 h-4 text-green-400" /> 2× Stake Reserve & Anti-Abuse
                </h3>
                <p>
                  To prevent mid-game rage-quitting or dodging 2× streak losses:
                </p>
                <ul className="list-disc list-inside space-y-1 text-neutral-300 mt-1.5">
                  <li>Players must have at least <strong className="text-white">2× the stake</strong> in their wallet to join any room.</li>
                  <li>At match start, 2× the stake is locked (1× pot stake + 1× advance reserve deposit).</li>
                  <li>In a standard 1× win, non-forfeited losers are refunded their 1× advance deposit (only losing 1× stake).</li>
                  <li>If a player forfeits mid-game, their full <strong className="text-red-400">2× stake is forfeited</strong>.</li>
                </ul>
              </div>

              <div className="bg-neutral-800/60 p-3 rounded-xl border border-neutral-700/50">
                <h3 className="font-bold text-white text-sm mb-1 flex items-center gap-1.5">
                  <Award className="w-4 h-4 text-yellow-400" /> Streak Bonus (Rules 32–33)
                </h3>
                <p>
                  If a player achieves <strong className="text-yellow-400 font-bold">3 consecutive wins</strong> in the same room,
                  they receive an automatic <strong className="text-white">2× payout bonus</strong>, funded by the platform reserve fund!
                </p>
              </div>

              <div className="bg-neutral-800/60 p-3 rounded-xl border border-neutral-700/50">
                <h3 className="font-bold text-white text-sm mb-1 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-blue-400" /> SHA-256 Provably Fair Shuffle
                </h3>
                <p>
                  Every deck is generated using cryptographic SHA-256 commit-reveal hashing. The server seed hash is published before dealing, and the secret seed and proof can be audited after the match.
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="border-t border-neutral-800 pt-3 mt-3 text-center">
          <button
            onClick={() => {
              triggerHaptic("medium");
              onClose();
            }}
            className="w-full bg-yellow-500 hover:bg-yellow-400 text-black font-black py-2.5 rounded-xl text-xs transition active:scale-98 shadow"
          >
            Got it, Let's Play!
          </button>
        </div>
      </div>
    </div>
  );
};
