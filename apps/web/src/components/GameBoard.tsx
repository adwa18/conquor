"use client";

import React, { useState, useEffect } from "react";
import { useGameStore } from "../lib/store";
import { getSocket } from "../lib/socket";
import { CardView } from "./CardView";
import { MoveType, TurnPhase } from "@conquor/shared";
import { triggerHaptic } from "../lib/telegram";
import { Clock, Trophy, AlertTriangle, ArrowLeft, ChevronLeft, ChevronRight, HelpCircle } from "lucide-react";
import { ResultsModal } from "./ResultsModal";
import { InstructionsModal } from "./InstructionsModal";

export const GameBoard: React.FC = () => {
  const {
    user,
    token,
    activeRoom,
    matchState,
    privateHand,
    tableMelds,
    selectedCardIds,
    toggleCardSelection,
    clearCardSelection,
    turnTimer,
    setActiveRoom,
    setMatchState,
    reorderHand,
    moveCard,
    sortHand,
  } = useGameStore();

  const [timeLeft, setTimeLeft] = useState(15);
  const [draggedCardId, setDraggedCardId] = useState<string | null>(null);
  const [isRulesOpen, setIsRulesOpen] = useState(false);

  const socket = getSocket(token || undefined);

  // Turn timer countdown effect
  useEffect(() => {
    if (!turnTimer) return;
    const interval = setInterval(() => {
      const diff = Math.max(0, Math.ceil((new Date(turnTimer.endsAt).getTime() - Date.now()) / 1000));
      setTimeLeft(diff);
    }, 500);
    return () => clearInterval(interval);
  }, [turnTimer]);

  const isMyTurn = matchState?.currentTurnUserId === user?.id;
  const turnPhase = matchState?.turnPhase || TurnPhase.DRAW;

  const handleAction = (actionType: MoveType, payload: any = {}) => {
    triggerHaptic("medium");
    socket.emit("game_action", { actionType, payload });
  };

  const handleDrawDeck = () => {
    handleAction(MoveType.DRAW, { target: "DECK" });
  };

  const handleDrawDiscard = () => {
    handleAction(MoveType.DRAW, { target: "DISCARD" });
  };

  const handleDrawBottom = () => {
    handleAction(MoveType.DRAW, { target: "BOTTOM" });
  };

  const handleDiscardSelected = () => {
    if (selectedCardIds.length !== 1) return;
    handleAction(MoveType.DISCARD, { cardId: selectedCardIds[0] });
    clearCardSelection();
  };

  const handleLayMelds = () => {
    if (selectedCardIds.length < 3) return;
    handleAction(MoveType.MELD, { meldsCardIds: [selectedCardIds] });
    clearCardSelection();
  };

  const handleDeclareWin = () => {
    if (selectedCardIds.length !== 1) return;
    handleAction(MoveType.DECLARE_WIN, { finalDiscardId: selectedCardIds[0] });
    clearCardSelection();
  };

  const handleForfeit = () => {
    if (confirm("Are you sure you want to forfeit? Your stake will remain in the pot.")) {
      handleAction(MoveType.FORFEIT);
    }
  };

  const opponents = (matchState?.players || []).filter((p) => p.userId !== user?.id);

  return (
    <div className="flex flex-col justify-between min-h-screen bg-felt p-2 sm:p-4 text-white select-none">
      {/* Top Game Bar */}
      <header className="flex items-center justify-between bg-black/40 backdrop-blur rounded-2xl px-3 py-2 border border-white/10 mb-2">
        <button
          onClick={() => {
            if (confirm("Leave table view?")) {
              setActiveRoom(null);
              setMatchState(null);
            }
          }}
          className="p-1 rounded-lg hover:bg-white/10 text-neutral-300"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-4 text-center">
          <div>
            <div className="text-[10px] text-yellow-400 font-bold uppercase">Pot</div>
            <div className="text-sm font-black text-white">{matchState?.pot || 0} ETB</div>
          </div>
          <div className="h-6 w-px bg-white/20" />
          <div>
            <div className="text-[10px] text-neutral-400 font-bold uppercase">Stake</div>
            <div className="text-sm font-bold text-neutral-200">{matchState?.stake || 0} ETB</div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* Rules Helper Button */}
          <button
            onClick={() => {
              triggerHaptic("light");
              setIsRulesOpen(true);
            }}
            className="p-1 rounded-lg hover:bg-white/10 text-neutral-300 hover:text-yellow-400 transition"
            title="Game Rules"
          >
            <HelpCircle className="w-4 h-4" />
          </button>

          {/* Turn Timer Badge */}
          <div
            className={`flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-black border transition-all ${
              isMyTurn
                ? timeLeft <= 5
                  ? "bg-red-600 text-white border-red-500 animate-urgent"
                  : "bg-yellow-500 text-black border-yellow-400 animate-pulse"
                : "bg-black/60 text-neutral-300 border-neutral-700"
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            <span>{timeLeft}s</span>
          </div>
        </div>
      </header>

      {/* Opponents Row */}
      <div className="flex justify-around items-center py-1">
        {opponents.map((opp) => (
          <div
            key={opp.userId}
            className={`flex flex-col items-center bg-black/50 border rounded-xl p-2 min-w-[70px] ${
              matchState?.currentTurnUserId === opp.userId
                ? "border-yellow-400 shadow-md shadow-yellow-500/20"
                : "border-white/10"
            }`}
          >
            <div className="w-7 h-7 rounded-full bg-neutral-800 border border-neutral-600 flex items-center justify-center text-xs font-bold mb-1">
              {opp.username?.slice(0, 2).toUpperCase() || "P"}
            </div>
            <div className="text-[10px] font-bold truncate max-w-[65px]">{opp.username || "Opponent"}</div>
            <div className="text-[9px] text-neutral-400">{opp.cardCount} cards</div>
            {opp.isOpen && (
              <span className="text-[8px] bg-green-500/20 text-green-300 font-bold px-1 rounded mt-0.5 border border-green-500/30">
                OPEN
              </span>
            )}
          </div>
        ))}
      </div>

      {/* Table Felt Center: Decks & Melds */}
      <div className="my-auto py-2">
        {/* Decks & Bottom Card Area */}
        <div className="flex justify-center items-center gap-4 sm:gap-8 mb-4">
          {/* Draw Deck */}
          <div className="flex flex-col items-center">
            <div
              onClick={isMyTurn && turnPhase === TurnPhase.DRAW ? handleDrawDeck : undefined}
              className={`cursor-pointer transition-transform ${
                isMyTurn && turnPhase === TurnPhase.DRAW ? "hover:scale-105 active:scale-95" : "opacity-80"
              }`}
            >
              <CardView cardCode="BACK" faceDown />
            </div>
            <span className="text-[10px] text-neutral-300 font-bold mt-1">
              Deck ({matchState?.drawPileCount || 0})
            </span>
          </div>

          {/* Discard Pile */}
          <div className="flex flex-col items-center">
            <div
              onClick={isMyTurn && turnPhase === TurnPhase.DRAW ? handleDrawDiscard : undefined}
              className={`cursor-pointer transition-transform ${
                isMyTurn && turnPhase === TurnPhase.DRAW ? "hover:scale-105 active:scale-95" : ""
              }`}
            >
              {matchState?.discardPileTop ? (
                <CardView cardCode={matchState.discardPileTop} />
              ) : (
                <div className="w-14 h-20 sm:w-16 sm:h-24 rounded-lg border-2 border-dashed border-white/20 flex items-center justify-center text-neutral-400 text-xs">
                  Empty
                </div>
              )}
            </div>
            <span className="text-[10px] text-neutral-300 font-bold mt-1">Discard</span>
          </div>

          {/* Revealed Bottom Card & Called Joker */}
          {matchState?.bottomCard && (
            <div className="flex flex-col items-center">
              <div
                onClick={isMyTurn && turnPhase === TurnPhase.DRAW ? handleDrawBottom : undefined}
                className="cursor-pointer"
              >
                <CardView cardCode={matchState.bottomCard} />
              </div>
              <span className="text-[10px] text-yellow-300 font-bold mt-1">Bottom Card</span>
            </div>
          )}
        </div>

        {/* Called Joker Announcement Bar */}
        {matchState?.calledJoker && (
          <div className="max-w-xs mx-auto bg-black/60 border border-yellow-500/40 rounded-full py-1 px-3 flex items-center justify-center gap-2 text-xs font-bold text-yellow-300 mb-3 shadow">
            <span>★ Called Joker:</span>
            <span className="text-white bg-yellow-500/20 px-2 py-0.5 rounded border border-yellow-500/30">
              {matchState.calledJoker}
            </span>
            <span className="text-[10px] text-neutral-400">({matchState.calledJokerRule})</span>
          </div>
        )}

        {/* Table Melds */}
        {tableMelds && tableMelds.length > 0 && (
          <div className="bg-black/30 border border-white/10 rounded-2xl p-2 max-h-28 overflow-y-auto">
            <div className="text-[10px] font-bold text-neutral-400 uppercase mb-1">Table Melds</div>
            <div className="flex flex-wrap gap-2">
              {tableMelds.map((meld, idx) => (
                <div key={meld.id || idx} className="flex bg-black/50 p-1 rounded-lg gap-0.5">
                  {meld.cards.map((cCode, cIdx) => (
                    <CardView key={cIdx} cardCode={cCode} small />
                  ))}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Player Hand & Action Controls (Bottom) */}
      <div>
        {/* Action Buttons Bar */}
        <div className="flex items-center justify-center gap-2 mb-2 flex-wrap">
          {isMyTurn && turnPhase === TurnPhase.DRAW && (
            <>
              <button
                onClick={handleDrawDeck}
                className="bg-yellow-500 hover:bg-yellow-400 text-black font-black px-4 py-2 rounded-xl text-xs shadow"
              >
                Draw from Deck
              </button>
              {matchState?.discardPileTop && (
                <button
                  onClick={handleDrawDiscard}
                  className="bg-neutral-800 hover:bg-neutral-700 text-white font-bold px-3 py-2 rounded-xl text-xs border border-neutral-600"
                >
                  Take Discard
                </button>
              )}
              {matchState?.bottomCard && (
                <button
                  onClick={handleDrawBottom}
                  className="bg-neutral-800 hover:bg-neutral-700 text-white font-bold px-3 py-2 rounded-xl text-xs border border-neutral-600"
                >
                  Take Bottom Card
                </button>
              )}
            </>
          )}

          {isMyTurn && turnPhase === TurnPhase.ACTION && (
            <>
              {selectedCardIds.length >= 3 && (
                <button
                  onClick={handleLayMelds}
                  className="bg-green-600 hover:bg-green-500 text-white font-black px-4 py-2 rounded-xl text-xs shadow"
                >
                  Lay Meld ({selectedCardIds.length} cards)
                </button>
              )}

              {selectedCardIds.length === 1 && (
                <>
                  <button
                    onClick={handleDiscardSelected}
                    className="bg-yellow-500 hover:bg-yellow-400 text-black font-black px-4 py-2 rounded-xl text-xs shadow"
                  >
                    Discard Selected
                  </button>
                  <button
                    onClick={handleDeclareWin}
                    className="bg-purple-600 hover:bg-purple-500 text-white font-black px-3 py-2 rounded-xl text-xs shadow flex items-center gap-1"
                  >
                    <Trophy className="w-3.5 h-3.5" /> Declare Win
                  </button>
                </>
              )}
            </>
          )}

          <button
            onClick={handleForfeit}
            className="text-[11px] text-neutral-400 hover:text-red-400 px-2 py-1"
          >
            Forfeit
          </button>
        </div>

        {/* Card Reordering & Sorting Toolbar */}
        <div className="flex items-center justify-between px-2 pb-1.5 text-xs flex-wrap gap-1">
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => {
                triggerHaptic("light");
                sortHand("suit", matchState?.calledJoker);
              }}
              className="bg-neutral-900/90 hover:bg-neutral-800 text-neutral-300 hover:text-white px-2.5 py-1 rounded-lg text-[10px] font-bold border border-white/10 flex items-center gap-1 transition active:scale-95 shadow"
            >
              ♠♥♦♣ Sort Suit
            </button>
            <button
              onClick={() => {
                triggerHaptic("light");
                sortHand("rank", matchState?.calledJoker);
              }}
              className="bg-neutral-900/90 hover:bg-neutral-800 text-neutral-300 hover:text-white px-2.5 py-1 rounded-lg text-[10px] font-bold border border-white/10 flex items-center gap-1 transition active:scale-95 shadow"
            >
              2..A Sort Rank
            </button>
          </div>

          {/* Shift Selected Card Left/Right */}
          {selectedCardIds.length === 1 && (
            <div className="flex items-center gap-1 bg-black/50 px-2 py-0.5 rounded-lg border border-white/10">
              <span className="text-[10px] text-neutral-400 font-bold">Shift:</span>
              <button
                onClick={() => {
                  triggerHaptic("light");
                  moveCard(selectedCardIds[0]!, "left");
                }}
                className="bg-neutral-800 hover:bg-neutral-700 text-white p-1 rounded-md border border-white/10 active:scale-90 transition"
                title="Shift Left"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => {
                  triggerHaptic("light");
                  moveCard(selectedCardIds[0]!, "right");
                }}
                className="bg-neutral-800 hover:bg-neutral-700 text-white p-1 rounded-md border border-white/10 active:scale-90 transition"
                title="Shift Right"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Cards Carousel / Fan with Drag-and-Drop Reordering */}
        <div className="bg-black/40 backdrop-blur rounded-2xl p-2 border border-white/10 overflow-x-auto">
          <div className="flex gap-1.5 justify-start sm:justify-center min-w-max px-2 py-1">
            {privateHand && privateHand.length > 0 ? (
              privateHand.map((card, idx) => {
                const isSelected = selectedCardIds.includes(card.id);
                const isCalled = matchState?.calledJoker === card.code;
                const isWildCard = card.isPrintedJoker || isCalled;

                return (
                  <CardView
                    key={card.id}
                    cardCode={card.code}
                    cardId={card.id}
                    isSelected={isSelected}
                    isCalledJoker={isCalled}
                    isWild={isWildCard}
                    draggable={true}
                    animationDelay={idx * 25}
                    onDragStart={() => setDraggedCardId(card.id)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => {
                      if (draggedCardId && draggedCardId !== card.id && privateHand) {
                        const fromIdx = privateHand.findIndex((c) => c.id === draggedCardId);
                        const toIdx = privateHand.findIndex((c) => c.id === card.id);
                        if (fromIdx !== -1 && toIdx !== -1) {
                          const copy = [...privateHand];
                          const [moved] = copy.splice(fromIdx, 1);
                          copy.splice(toIdx, 0, moved!);
                          reorderHand(copy);
                          triggerHaptic("medium");
                        }
                      }
                      setDraggedCardId(null);
                    }}
                    onClick={() => toggleCardSelection(card.id)}
                  />
                );
              })
            ) : (
              <div className="text-xs text-neutral-400 py-4">Dealing cards...</div>
            )}
          </div>
        </div>
      </div>

      {/* Results Modal */}
      <ResultsModal />

      {/* Instructions & Rulebook Modal */}
      <InstructionsModal isOpen={isRulesOpen} onClose={() => setIsRulesOpen(false)} />
    </div>
  );
};
