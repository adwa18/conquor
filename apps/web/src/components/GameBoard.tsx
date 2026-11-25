"use client";

import React, { useState, useEffect } from "react";
import { useGameStore } from "../lib/store";
import { getSocket } from "../lib/socket";
import { CardView } from "./CardView";
import { MoveType, TurnPhase } from "@conquor/shared";
import { triggerHaptic } from "../lib/telegram";
import {
  Clock,
  Trophy,
  AlertTriangle,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  HelpCircle,
  MessageSquare,
  Eye,
  Send,
  Smile,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { ResultsModal } from "./ResultsModal";
import { InstructionsModal } from "./InstructionsModal";
import { sound } from "../lib/sound";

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
    isSpectator,
    setIsSpectator,
    spectatorsCount,
    chatMessages,
    floatingReactions,
  } = useGameStore();

  const [timeLeft, setTimeLeft] = useState(15);
  const [draggedCardId, setDraggedCardId] = useState<string | null>(null);
  const [isRulesOpen, setIsRulesOpen] = useState(false);
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [chatInput, setChatInput] = useState("");
  const [isMuted, setIsMuted] = useState(sound.isSoundMuted());

  const socket = getSocket(token || undefined);

  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    socket.emit("send_chat", { text: chatInput });
    setChatInput("");
    triggerHaptic("light");
  };

  const handleSendReaction = (emoji: string) => {
    socket.emit("send_reaction", { emoji });
    sound.playReaction();
    triggerHaptic("light");
  };

  const toggleSound = () => {
    const muted = sound.toggleMute();
    setIsMuted(muted);
    triggerHaptic("light");
  };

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
    sound.playCardDraw();
    handleAction(MoveType.DRAW, { target: "DECK" });
  };

  const handleDrawDiscard = () => {
    sound.playCardDraw();
    handleAction(MoveType.DRAW, { target: "DISCARD" });
  };

  const handleDrawBottom = () => {
    sound.playJokerChime();
    handleAction(MoveType.DRAW, { target: "BOTTOM" });
  };

  const handleDiscardSelected = () => {
    if (selectedCardIds.length !== 1) return;
    sound.playCardDiscard();
    handleAction(MoveType.DISCARD, { cardId: selectedCardIds[0] });
    clearCardSelection();
  };

  const handleLayMelds = () => {
    if (selectedCardIds.length < 3) return;
    sound.playMeldSlam();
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
    <div className="flex flex-col justify-between min-h-screen bg-felt p-2 sm:p-4 text-white select-none relative overflow-hidden">
      {/* Floating Reaction Bubbles Overlay */}
      <div className="absolute inset-x-0 top-24 pointer-events-none z-30 flex flex-col items-center gap-2">
        {floatingReactions.slice(-4).map((rx) => (
          <div
            key={rx.id}
            className="animate-bounce bg-black/80 backdrop-blur border border-yellow-500/40 rounded-full px-3 py-1 flex items-center gap-1.5 shadow-lg shadow-black/50"
          >
            <span className="text-xl">{rx.emoji}</span>
            <span className="text-[11px] font-bold text-yellow-300">{rx.username}</span>
          </div>
        ))}
      </div>

      {/* Top Game Bar */}
      <header className="flex items-center justify-between bg-black/50 backdrop-blur rounded-2xl px-3 py-2 border border-white/10 mb-2">
        <button
          onClick={() => {
            if (confirm("Leave table view?")) {
              if (isSpectator) {
                socket.emit("leave_spectate");
                setIsSpectator(false);
              }
              setActiveRoom(null);
              setMatchState(null);
            }
          }}
          className="p-1 rounded-lg hover:bg-white/10 text-neutral-300 transition"
          title="Exit Table"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-3 sm:gap-4 text-center">
          <div>
            <div className="text-[9px] text-yellow-400 font-bold uppercase tracking-wider">Pot</div>
            <div className="text-xs sm:text-sm font-black text-white">{matchState?.pot || 0} ETB</div>
          </div>
          <div className="h-5 w-px bg-white/20" />
          <div>
            <div className="text-[9px] text-neutral-400 font-bold uppercase tracking-wider">Stake</div>
            <div className="text-xs sm:text-sm font-bold text-neutral-200">{matchState?.stake || 0} ETB</div>
          </div>
          {spectatorsCount > 0 && (
            <>
              <div className="h-5 w-px bg-white/20" />
              <div className="flex items-center gap-1 text-[11px] text-purple-300 font-bold">
                <Eye className="w-3.5 h-3.5 text-purple-400" />
                <span>{spectatorsCount}</span>
              </div>
            </>
          )}
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2">
          {/* Sound Mute Toggle */}
          <button
            onClick={toggleSound}
            className="p-1.5 rounded-lg hover:bg-white/10 text-neutral-300 hover:text-yellow-400 transition"
            title={isMuted ? "Unmute Sound" : "Mute Sound"}
          >
            {isMuted ? <VolumeX className="w-4 h-4 text-red-400" /> : <Volume2 className="w-4 h-4 text-green-400" />}
          </button>

          {/* Chat Toggle Button */}
          <button
            onClick={() => {
              triggerHaptic("light");
              setIsChatOpen(!isChatOpen);
            }}
            className="relative p-1.5 rounded-lg hover:bg-white/10 text-neutral-300 hover:text-yellow-400 transition"
            title="Table Chat"
          >
            <MessageSquare className="w-4 h-4" />
            {chatMessages.length > 0 && (
              <span className="absolute -top-1 -right-1 bg-yellow-500 text-black text-[9px] font-black rounded-full w-4 h-4 flex items-center justify-center">
                {chatMessages.length > 9 ? "9+" : chatMessages.length}
              </span>
            )}
          </button>

          {/* Rules Helper Button */}
          <button
            onClick={() => {
              triggerHaptic("light");
              setIsRulesOpen(true);
            }}
            className="p-1.5 rounded-lg hover:bg-white/10 text-neutral-300 hover:text-yellow-400 transition"
            title="Game Rules"
          >
            <HelpCircle className="w-4 h-4" />
          </button>

          {/* Turn Timer Badge */}
          <div
            className={`flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-black border transition-all ${
              isMyTurn && !isSpectator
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

      {/* Spectator Mode Banner */}
      {isSpectator && (
        <div className="bg-gradient-to-r from-purple-950/90 via-purple-900/80 to-purple-950/90 border border-purple-500/40 rounded-xl px-3 py-1.5 mb-2 flex items-center justify-between text-xs text-purple-200 shadow">
          <div className="flex items-center gap-2 font-bold">
            <Eye className="w-4 h-4 text-purple-400 animate-pulse" />
            <span>SPECTATOR MODE &bull; Live Match Broadcast</span>
          </div>
          <span className="text-[10px] bg-purple-900/80 border border-purple-500/30 px-2 py-0.5 rounded text-purple-300 font-bold">
            Hands Hidden
          </span>
        </div>
      )}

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
                <CardView cardCode={matchState.bottomCard} flip3D={true} />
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

      {/* Quick Reactions Emote Bar (Accessible to all players and spectators) */}
      <div className="flex items-center justify-center gap-1.5 py-1 px-2 my-1 overflow-x-auto">
        <span className="text-[10px] text-neutral-400 font-bold mr-1 flex items-center gap-1">
          <Smile className="w-3 h-3 text-yellow-400" /> React:
        </span>
        {["☕", "👏", "🔥", "👑", "😱", "🎲", "👍", "🏆"].map((emoji) => (
          <button
            key={emoji}
            onClick={() => handleSendReaction(emoji)}
            className="hover:scale-125 active:scale-95 text-lg p-1 transition rounded-lg hover:bg-white/10"
            title={`Send ${emoji}`}
          >
            {emoji}
          </button>
        ))}
      </div>

      {/* Player Hand & Action Controls OR Spectator View (Bottom) */}
      {isSpectator ? (
        <div className="bg-black/60 backdrop-blur rounded-2xl p-4 border border-purple-500/30 text-center text-neutral-300">
          <div className="flex items-center justify-center gap-2 mb-1">
            <Eye className="w-5 h-5 text-purple-400 animate-pulse" />
            <span className="text-sm font-black text-white">Live Spectator Broadcast</span>
          </div>
          <p className="text-xs text-neutral-400 max-w-sm mx-auto mb-2">
            You are watching Table #{matchState?.roomId?.slice(-4) || "Live"}. Player cards are hidden to maintain competitive fairness. Use the reactions above or chat to cheer!
          </p>
          <div className="flex justify-center gap-4 text-xs font-bold text-neutral-300">
            <span>Players: {matchState?.players?.length || 0}/4</span>
            <span>&bull;</span>
            <span className="text-yellow-400">Pot: {matchState?.pot || 0} ETB</span>
            <span>&bull;</span>
            <span className="text-purple-300">{spectatorsCount} Spectators</span>
          </div>
        </div>
      ) : (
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
      )}

      {/* In-Game Table Chat Drawer */}
      {isChatOpen && (
        <div className="fixed inset-y-0 right-0 z-40 w-full sm:w-80 bg-neutral-900/95 backdrop-blur-md border-l border-white/10 flex flex-col justify-between p-4 shadow-2xl">
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-white/10">
              <div className="flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-yellow-400" />
                <span className="text-sm font-bold text-white">Table Chat</span>
              </div>
              <button
                onClick={() => setIsChatOpen(false)}
                className="p-1 rounded-lg hover:bg-white/10 text-neutral-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Chat Messages List */}
            <div className="h-72 sm:h-96 overflow-y-auto space-y-2 py-3 pr-1">
              {chatMessages.length === 0 ? (
                <div className="text-center text-xs text-neutral-500 py-10">
                  No messages yet. Say hi or cheer players!
                </div>
              ) : (
                chatMessages.map((m) => (
                  <div
                    key={m.id}
                    className={`p-2 rounded-xl text-xs max-w-[85%] ${
                      m.userId === user?.id
                        ? "ml-auto bg-yellow-500/20 border border-yellow-500/30 text-white"
                        : "mr-auto bg-neutral-800/80 border border-white/5 text-neutral-200"
                    }`}
                  >
                    <div className="flex items-center gap-1.5 mb-0.5">
                      <span className="font-bold text-[10px] text-yellow-300 truncate">
                        {m.username}
                      </span>
                      {m.isSpectator && (
                        <span className="text-[8px] bg-purple-900 text-purple-300 px-1 rounded font-bold">
                          SPECTATOR
                        </span>
                      )}
                    </div>
                    <div className="break-words leading-relaxed">{m.text}</div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Chat Form */}
          <form onSubmit={handleSendChat} className="flex gap-2 pt-2 border-t border-white/10">
            <input
              type="text"
              placeholder="Type message..."
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              maxLength={120}
              className="flex-1 bg-neutral-950 border border-neutral-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-yellow-500"
            />
            <button
              type="submit"
              className="bg-yellow-500 hover:bg-yellow-400 text-black px-3 py-2 rounded-xl transition flex items-center justify-center font-bold"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>
      )}

      {/* Results Modal */}
      <ResultsModal />

      {/* Instructions & Rulebook Modal */}
      <InstructionsModal isOpen={isRulesOpen} onClose={() => setIsRulesOpen(false)} />
    </div>
  );
};
