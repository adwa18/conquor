import type { Server, Socket } from "socket.io";
import { isOnboarded } from "../services/onboarding.js";
import { fraudMonitor } from "../services/fraud-monitor.js";
import { applySocketRateLimit } from "../middleware/rate-limit.js";
import { verifyUserToken, type AuthJwtPayload } from "../auth/jwt.js";
import { roomManager, type GameRoom } from "./room-manager.js";
import {
  type GameState,
  drawFromDeck,
  drawFromDiscard,
  drawBottomCard,
  discard,
  layMelds,
  extendMeld,
  replaceJoker,
  declareWin,
  declareDobeWin,
  forfeit,
  autoDiscard,
  revertDrawnDiscard,
} from "@conquor/engine";
import {
  MoveType,
  RoomState,
  TurnPhase,
  MatchState,
  PlayerStatus,
  CalledJokerRule,
  type MatchPublicState,
  type PublicPlayerView,
} from "@conquor/shared";
import { WalletService, SettlementService } from "@conquor/wallet";
import { defaultLedgerStore } from "../prisma-ledger.js";
import { matchPersistence } from "../services/match-persistence.js";
import { settlementReconciliation } from "../services/reconciliation.js";
import {
  isUserBanned,
  registerUserSocket,
  unregisterUserSocket,
} from "../auth/ban-check.js";
import { getPrisma } from "../db.js";

const walletService = new WalletService(defaultLedgerStore);
const settlementService = new SettlementService(walletService);

// ─── Timer maps ──────────────────────────────────────────────────────────────
/** Per-room turn timer (action phase). roomId -> NodeJS.Timeout */
const turnTimers = new Map<string, NodeJS.Timeout>();
/** Per-room draw phase timer (fires if player doesn't draw in 15s). roomId -> NodeJS.Timeout */
const drawTimers = new Map<string, NodeJS.Timeout>();
/** Per-user disconnect timer. userId -> NodeJS.Timeout */
const disconnectTimers = new Map<string, NodeJS.Timeout>();
/** Per-room countdown timers. roomId -> NodeJS.Timeout */
const countdownTimers = new Map<string, NodeJS.Timeout>();
/** Per-room Rule-17 revert timer. roomId -> NodeJS.Timeout */
const rule17Timers = new Map<string, NodeJS.Timeout>();
/** Per-room called-joker choice timer. roomId -> NodeJS.Timeout */
const jokerChoiceTimers = new Map<string, NodeJS.Timeout>();
/** Pending Game 1 Seat-0 called-joker callback. roomId -> resolve callback */
const game1JokerResolvers = new Map<string, () => void>();
const jokerPollers = new Map<string, NodeJS.Timeout>();

function clearJokerPoll(roomId: string): void {
  const t = jokerPollers.get(roomId);
  if (t) clearInterval(t);
  jokerPollers.delete(roomId);
}

// ─────────────────────────────────────────────────────────────────────────────

export function setupGameSocket(io: Server): void {
  // ── Authentication & ban check middleware ───────────────────────────────────
  io.use(async (socket: Socket, next) => {
    const token = socket.handshake.auth.token || socket.handshake.query.token;
    if (!token) return next(new Error("Authentication token required"));
    const user = verifyUserToken(token as string);
    if (!user) return next(new Error("Invalid authorization token"));

    try {
      if (await isUserBanned(user.userId)) {
        return next(new Error("Your account has been banned"));
      }
    } catch {
      return next(new Error("Unable to verify account status"));
    }

    (socket as any).user = user;
    next();
  });

  io.on("connection", (socket: Socket) => {
    applySocketRateLimit(socket);
    const user: AuthJwtPayload = (socket as any).user;
    let currentRoomId: string | null = null;
    registerUserSocket(user.userId, socket);

    // Clear any pending disconnect timer for this user
    if (disconnectTimers.has(user.userId)) {
      clearTimeout(disconnectTimers.get(user.userId)!);
      disconnectTimers.delete(user.userId);
    }

    // ── join_room ────────────────────────────────────────────────────────────
    socket.on("join_room", async (data: { roomId: string }) => {
      try {
        if (await isUserBanned(user.userId)) {
          socket.emit("error_message", { message: "Your account has been banned." });
          socket.disconnect(true);
          return;
        }
      } catch {
        socket.emit("error_message", { message: "Unable to verify account status." });
        return;
      }

      if (!(await isOnboarded(user.userId))) {
        socket.emit("error_message", {
          message: "Please confirm your age (21+) and accept the Terms before playing.",
          code: "ONBOARDING_REQUIRED",
        });
        return;
      }

      const { roomId } = data;
      const targetRoom = roomManager.getRoom(roomId);
      if (!targetRoom) {
        socket.emit("error_message", { message: "Room not found" });
        return;
      }

      // Rule: Player wallet must have >= 2x stake to join (advance reserve protection)
      const balance = await walletService.getBalance(user.userId).catch(() => 0);
      const alreadySeated = targetRoom.players.some((p) => p.userId === user.userId);
      if (!alreadySeated && balance < targetRoom.stake * 2) {
        socket.emit("error_message", {
          message: `Insufficient balance: You need at least 2x the stake (${targetRoom.stake * 2} ETB) in your wallet to join this room.`,
        });
        return;
      }

      const prevPlayerCount = targetRoom.players.length;
      const joinRes = roomManager.joinRoom(roomId, {
        userId: user.userId,
        username: user.username,
        socketId: socket.id,
      });

      if (!joinRes.success || !joinRes.room) {
        socket.emit("error_message", { message: joinRes.error });
        return;
      }

      // Reset room streak if a new player joined
      if (joinRes.room.players.length !== prevPlayerCount) {
        roomManager.resetStreak(roomId);
      }

      currentRoomId = roomId;
      socket.join(roomId);

      const room = joinRes.room;
      io.to(roomId).emit("room_updated", {
        roomId: room.id,
        status: room.status,
        players: room.players.map((p) => ({ userId: p.userId, username: p.username })),
        countdownEndsAt: room.countdownEndsAt,
      });

      // If game already in progress, send current state to reconnecting player
      if (room.activeGame) {
        sendGameState(io, room);
      }

      // Auto-start if room is now full
      if (room.players.length === room.maxPlayers && room.status !== RoomState.PLAYING) {
        await startMatchForRoom(io, room);
        return;
      }

      // Start the 60-second countdown if 2+ players and not already ticking
      if (room.status === RoomState.COUNTDOWN && !countdownTimers.has(roomId)) {
        const remaining = (room.countdownEndsAt ?? Date.now() + 60000) - Date.now();
        const timer = setTimeout(async () => {
          countdownTimers.delete(roomId);
          const r = roomManager.getRoom(roomId);
          if (r && r.status === RoomState.COUNTDOWN && r.players.length >= 2) {
            await startMatchForRoom(io, r);
          }
        }, Math.max(remaining, 0));
        countdownTimers.set(roomId, timer);
      }
    });

    // ── spectate_room ────────────────────────────────────────────────────────
    socket.on("spectate_room", (data: { roomId: string }) => {
      const { roomId } = data;
      const targetRoom = roomManager.getRoom(roomId);
      if (!targetRoom) {
        socket.emit("error_message", { message: "Room not found for spectating" });
        return;
      }

      currentRoomId = roomId;
      (socket as any).isSpectator = true;
      roomManager.addSpectator(roomId, socket.id);
      socket.join(roomId);

      socket.emit("spectator_joined_ack", {
        roomId,
        spectatorCount: targetRoom.spectators.length,
      });

      io.to(roomId).emit("spectators_updated", {
        count: targetRoom.spectators.length,
      });

      // Send live public state to spectator
      if (targetRoom.activeGame) {
        const game = targetRoom.activeGame;
        const publicPlayers: PublicPlayerView[] = game.players.map((p) => ({
          userId: p.userId,
          seat: p.seat,
          username: p.username,
          isOpen: p.isOpen,
          status: p.status,
          cardCount: p.hand.length,
        }));

        const publicState: MatchPublicState = {
          matchId: game.matchId,
          roomId: game.roomId,
          status: game.status,
          stake: game.stake,
          bottomCard: game.bottomCard ? game.bottomCard.code : null,
          calledJoker: game.calledJokerCode,
          calledJokerRule: game.calledJokerRule,
          currentTurnUserId: game.currentTurnUserId,
          turnPhase: game.turnPhase,
          pot: game.pot,
          houseCommission: game.houseCommission,
          multiplier: game.multiplier,
          players: publicPlayers,
          discardPileTop:
            game.discardPile.length > 0
              ? game.discardPile[game.discardPile.length - 1]!.code
              : null,
          drawPileCount: game.drawPile.length,
          timerEndsAt: null,
        };

        socket.emit("match_public_state", publicState);
        socket.emit("table_melds", { melds: game.melds });
      }
    });

    // ── leave_spectate ───────────────────────────────────────────────────────
    socket.on("leave_spectate", () => {
      if (!currentRoomId) return;
      roomManager.removeSpectator(currentRoomId, socket.id);
      const room = roomManager.getRoom(currentRoomId);
      if (room) {
        io.to(currentRoomId).emit("spectators_updated", { count: room.spectators.length });
      }
      socket.leave(currentRoomId);
      currentRoomId = null;
      (socket as any).isSpectator = false;
    });

    // ── send_chat (in-game table chat) ───────────────────────────────────────
    socket.on("send_chat", (data: { text: string }) => {
      if (!currentRoomId || !data.text || typeof data.text !== "string") return;
      const cleanText = data.text.trim().substring(0, 140);
      if (!cleanText) return;

      io.to(currentRoomId).emit("chat_message", {
        id: `msg_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        userId: user.userId,
        username: user.username || "Player",
        text: cleanText,
        isSpectator: Boolean((socket as any).isSpectator),
        timestamp: Date.now(),
      });
    });

    // ── send_reaction (in-game emoji reaction) ───────────────────────────────
    socket.on("send_reaction", (data: { emoji: string }) => {
      if (!currentRoomId || !data.emoji) return;
      const ALLOWED = ["☕", "👏", "🔥", "👑", "😱", "🎲", "👍", "🏆"];
      if (!ALLOWED.includes(data.emoji)) return;

      io.to(currentRoomId).emit("table_reaction", {
        id: `rx_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        userId: user.userId,
        username: user.username || "Player",
        emoji: data.emoji,
      });
    });

    // ── leave_room ───────────────────────────────────────────────────────────
    socket.on("leave_room", async () => {
      if (!currentRoomId) return;
      const room = roomManager.getRoom(currentRoomId);
      if (!room) return;

      if (
        room.status === RoomState.WAITING ||
        room.status === RoomState.COUNTDOWN ||
        room.status === RoomState.LOCKED
      ) {
        const prevCount = room.players.length;
        roomManager.leaveRoom(currentRoomId, user.userId);
        if (room.players.length !== prevCount) roomManager.resetStreak(currentRoomId);
        io.to(currentRoomId).emit("room_updated", {
          roomId: room.id,
          status: room.status,
          players: room.players.map((p) => ({ userId: p.userId, username: p.username })),
        });
        socket.leave(currentRoomId);
        currentRoomId = null;
      } else if (room.status === RoomState.PLAYING && room.activeGame) {
        // Player voluntarily leaving mid-match -> forfeit immediately!
        const forfeitRes = forfeit(room.activeGame, user.userId);
        if (forfeitRes.success && forfeitRes.newState) {
          room.activeGame = forfeitRes.newState;
          socket.leave(currentRoomId);
          currentRoomId = null;
          sendGameState(io, room);
          io.to(room.id).emit("player_forfeited", {
            userId: user.userId,
            message: `Player ${user.username || user.userId} left the game and forfeited their stake.`,
          });
          if (room.activeGame.status === MatchState.FINISHED) {
            await finishMatch(io, room);
          } else {
            resetTurnTimer(io, room);
          }
        }
      }
    });

    // ── start_game_now (host shortcut) ───────────────────────────────────────
    socket.on("start_game_now", async () => {
      if (!currentRoomId) return;
      const room = roomManager.getRoom(currentRoomId);
      if (!room || room.players.length < 2) return;
      await startMatchForRoom(io, room);
    });

    // ── choose_called_joker (Game 1 Seat 0 or subsequent match winner) ──────
    socket.on("choose_called_joker", (data: { rule: CalledJokerRule }) => {
      if (!currentRoomId) return;
      const room = roomManager.getRoom(currentRoomId);
      if (!room) return;

      const chooserId =
        room.jokerChooserUserId ?? room.previousWinnerUserId ?? room.players[0]?.userId;
      const isAuthorized = chooserId === user.userId;
      if (!isAuthorized) return;

      if (jokerChoiceTimers.has(currentRoomId)) {
        clearTimeout(jokerChoiceTimers.get(currentRoomId)!);
        jokerChoiceTimers.delete(currentRoomId);
      }
      clearJokerPoll(currentRoomId);
      room.jokerChooserUserId = null;

      const rule = Object.values(CalledJokerRule).includes(data.rule)
        ? data.rule
        : CalledJokerRule.SAME;
      room.nextCalledJokerRule = rule;

      io.to(currentRoomId).emit("called_joker_chosen", { rule });

      // If Game 1 is waiting on Seat 0's choice, start dealing immediately
      const resolver = game1JokerResolvers.get(currentRoomId);
      if (resolver) {
        game1JokerResolvers.delete(currentRoomId);
        resolver();
      }
    });

    // ── game_action ──────────────────────────────────────────────────────────
    socket.on("game_action", async (data: { actionType: string; payload?: any }) => {
      if (!currentRoomId) return;
      const room = roomManager.getRoom(currentRoomId);
      if (!room || !room.activeGame) return;

      const state = room.activeGame;
      const { actionType, payload = {} } = data;

      // Most actions require the current-turn player; FORFEIT is self-service
      if (actionType !== MoveType.FORFEIT && state.currentTurnUserId !== user.userId) {
        socket.emit("error_message", { message: "Not your turn" });
        return;
      }

      let res: ReturnType<typeof drawFromDeck>;

      switch (actionType) {
        // ── DRAW ──────────────────────────────────────────────────────────────
        case MoveType.DRAW: {
          if (payload.target === "DISCARD") {
            res = drawFromDiscard(state, user.userId);
            if (res.success && res.newState) {
              const player = res.newState.players.find((p) => p.userId === user.userId);
              // If closed player drew from discard, start Rule-17 revert timer
              if (player && !player.isOpen && player.unopenedDrawnDiscardCard) {
                clearRule17Timer(room.id);
                startRule17Timer(io, room, user.userId);
              }
            }
          } else if (payload.target === "BOTTOM") {
            res = drawBottomCard(state, user.userId);
          } else {
            res = drawFromDeck(state, user.userId);
          }
          // Clear draw-phase timer once a draw succeeds
          if (res.success) clearDrawTimer(room.id);
          break;
        }

        // ── DISCARD ───────────────────────────────────────────────────────────
        case MoveType.DISCARD: {
          const player = state.players.find((p) => p.userId === user.userId);
          // Rule 17: If closed player drew from discard but did not meld >=41 pts,
          // automatically return the card to the top of the discard pile, reset to DRAW phase & reset timer
          if (player && player.unopenedDrawnDiscardCard && !player.isOpen) {
            const revertRes = revertDrawnDiscard(state, user.userId);
            if (revertRes.success && revertRes.newState) {
              room.activeGame = revertRes.newState;
              clearRule17Timer(room.id);
              sendGameState(io, room);
              io.to(room.id).emit("rule17_reverted", {
                userId: user.userId,
                message: "Discard card automatically returned to discard pile (did not open 41+ pts). Other draw options now available.",
              });
              resetTurnTimer(io, room);
              return;
            }
          }
          res = discard(state, user.userId, payload.cardId);
          if (res.success) clearRule17Timer(room.id);
          break;
        }

        // ── MELD / OPEN ───────────────────────────────────────────────────────
        case MoveType.MELD:
        case MoveType.DECLARE_OPEN: {
          res = layMelds(state, user.userId, payload.meldsCardIds || []);
          // If opening succeeded for a closed player who drew from discard, cancel Rule-17 timer
          if (res.success && res.newState) {
            const p = res.newState.players.find((pl) => pl.userId === user.userId);
            if (p && p.isOpen) clearRule17Timer(room.id);
          }
          break;
        }

        // ── EXTEND MELD ───────────────────────────────────────────────────────
        case MoveType.EXTEND_MELD: {
          res = extendMeld(state, user.userId, payload.meldId, payload.cardIds || []);
          break;
        }

        // ── REPLACE JOKER ─────────────────────────────────────────────────────
        case MoveType.REPLACE_JOKER: {
          res = replaceJoker(
            state, user.userId,
            payload.meldId, payload.jokerCardId, payload.replacementCardId
          );
          break;
        }

        // ── DECLARE WIN ───────────────────────────────────────────────────────
        case MoveType.DECLARE_WIN: {
          // Check streak before passing isStreakWin — will be confirmed after win
          res = declareWin(state, user.userId, {
            finalDiscardId: payload.finalDiscardId,
            newMeldsToLay: payload.newMeldsToLay,
            tableMeldExtensions: payload.tableMeldExtensions,
            isStreakWin: false, // provisional — settled in finishMatch
          });
          break;
        }

        // ── DECLARE DOBE WIN ──────────────────────────────────────────────────
        case MoveType.DECLARE_DOBE_WIN: {
          res = declareDobeWin(state, user.userId, payload.finalDiscardId);
          break;
        }

        // ── FORFEIT ───────────────────────────────────────────────────────────
        case MoveType.FORFEIT: {
          res = forfeit(state, user.userId);
          break;
        }

        default:
          socket.emit("error_message", { message: `Unsupported action: ${actionType}` });
          return;
      }

      if (!res.success) {
        socket.emit("error_message", { message: res.error });
        return;
      }

      fraudMonitor.recordMove(user.userId, room.id, actionType);
      room.activeGame = res.newState!;
      sendGameState(io, room);

      // Persist move
      matchPersistence
        .recordMove(room.activeGame.matchId, user.userId, actionType, payload)
        .catch(() => {});

      if (room.activeGame.status === MatchState.FINISHED) {
        await finishMatch(io, room);
      } else {
        resetTurnTimer(io, room);
      }
    });

    // ── disconnect ───────────────────────────────────────────────────────────
    socket.on("disconnect", () => {
      unregisterUserSocket(user.userId, socket);
      if (!currentRoomId) return;
      const room = roomManager.getRoom(currentRoomId);
      if (!room) return;

      if ((socket as any).isSpectator) {
        roomManager.removeSpectator(currentRoomId, socket.id);
        io.to(currentRoomId).emit("spectators_updated", { count: room.spectators.length });
        return;
      }

      if (
        room.status === RoomState.WAITING ||
        room.status === RoomState.COUNTDOWN ||
        room.status === RoomState.LOCKED
      ) {
        const prevCount = room.players.length;
        roomManager.leaveRoom(currentRoomId, user.userId);
        // Reset streak if roster changed
        if (room.players.length !== prevCount) roomManager.resetStreak(currentRoomId);
        io.to(currentRoomId).emit("room_updated", {
          roomId: room.id,
          status: room.status,
          players: room.players.map((p) => ({ userId: p.userId, username: p.username })),
        });
      } else if (room.status === RoomState.PLAYING && room.activeGame) {
        // Rule 37: 15-second reconnect window (concurrent with turn timer)
        io.to(currentRoomId).emit("player_disconnected", {
          userId: user.userId,
          reconnectWindowSeconds: 15,
        });

        const timer = setTimeout(async () => {
          disconnectTimers.delete(user.userId);
          if (room.activeGame && room.activeGame.status === MatchState.IN_PROGRESS) {
            const forfeitRes = forfeit(room.activeGame, user.userId);
            if (forfeitRes.success && forfeitRes.newState) {
              room.activeGame = forfeitRes.newState;
              sendGameState(io, room);
              if (room.activeGame.status === MatchState.FINISHED) {
                await finishMatch(io, room);
              } else {
                resetTurnTimer(io, room);
              }
            }
          }
        }, 15000);

        disconnectTimers.set(user.userId, timer);
      }
    });
  });
}

// ─── startMatchForRoom ────────────────────────────────────────────────────────
/**
 * Locks stakes atomically (rollback on failure), then starts the game.
 * Requires wallet balance ≥ 2× stake (Rule: player must have 2× stake reserved).
 * Locks 2x stake (1x pot stake + 1x advance reserve deposit) to prevent forfeit/leave exploits.
 */
async function startMatchForRoom(io: Server, room: GameRoom): Promise<void> {
  // Guard against double-starts (countdown expiry + host shortcut) and lock the room
  if (room.status === RoomState.LOCKED || room.status === RoomState.PLAYING) return;
  if (countdownTimers.has(room.id)) {
    clearTimeout(countdownTimers.get(room.id)!);
    countdownTimers.delete(room.id);
  }
  room.status = RoomState.LOCKED;
  room.countdownEndsAt = null;

  // Game 1: Seat 0 chooses the Called Joker rule BEFORE any funds are locked.
  // Defaults to SAME on timeout, or immediately if Seat 0 leaves / roster drops below 2.
  if (!room.previousWinnerUserId && room.players[0]) {
    const seat0 = room.players[0];
    const seat0Id = seat0.userId;
    room.jokerChooserUserId = seat0Id;
    await new Promise<void>((resolve) => {
      game1JokerResolvers.set(room.id, resolve);
      io.to(seat0.socketId).emit("choose_called_joker_prompt", {
        message: "Game 1: Choose Called Joker rule (15s or defaults to SAME).",
        options: Object.values(CalledJokerRule),
      });
      const finish = () => {
        const t = jokerChoiceTimers.get(room.id);
        if (t) clearTimeout(t);
        jokerChoiceTimers.delete(room.id);
        clearJokerPoll(room.id);
        if (game1JokerResolvers.has(room.id)) {
          game1JokerResolvers.delete(room.id);
          room.nextCalledJokerRule = CalledJokerRule.SAME;
          io.to(room.id).emit("called_joker_chosen", { rule: CalledJokerRule.SAME });
        }
        resolve();
      };
      jokerChoiceTimers.set(room.id, setTimeout(finish, 15000));
      jokerPollers.set(
        room.id,
        setInterval(() => {
          const seat0Gone = !room.players.some((p) => p.userId === seat0Id);
          if (seat0Gone || room.players.length < 2) finish();
        }, 1000)
      );
    });
    clearJokerPoll(room.id);
    room.jokerChooserUserId = null;
  }

  // Re-validate roster after the prompt window (no funds are locked yet, so no refund needed)
  if (room.players.length < 2) {
    room.status = RoomState.WAITING;
    io.to(room.id).emit("error_message", { message: "Not enough players remain. Match cancelled." });
    io.to(room.id).emit("room_updated", {
      roomId: room.id,
      status: room.status,
      players: room.players.map((p) => ({ userId: p.userId, username: p.username })),
    });
    return;
  }

  const lockedFor: string[] = [];
  const stake = room.stake;
  const totalLockPerPlayer = (stake * 2) as any;

  // 1. Check 2× balance and lock atomically with rollback
  for (const p of room.players) {
    const balance = await walletService.getBalance(p.userId).catch(() => 0);
    if (balance < stake * 2) {
      io.to(room.id).emit("error_message", {
        message: `Player ${p.username || p.userId} needs ≥ 2× stake (${stake * 2} ETB) in wallet. Match cancelled.`,
      });
      // Rollback all already-locked stakes
      for (const lockedUserId of lockedFor) {
        await walletService
          .refundStake(lockedUserId, totalLockPerPlayer, room.id)
          .catch((err) => console.error("[WalletRollbackError]", { lockedUserId, roomId: room.id, err }));
      }
      room.status = RoomState.WAITING;
      return;
    }

    try {
      await walletService.lockStake(p.userId, totalLockPerPlayer, room.id);
      lockedFor.push(p.userId);
    } catch (err: any) {
      io.to(room.id).emit("error_message", {
        message: `Failed to lock stake for ${p.username || p.userId}. Match cancelled.`,
      });
      for (const lockedUserId of lockedFor) {
        await walletService
          .refundStake(lockedUserId, totalLockPerPlayer, room.id)
          .catch((rbErr) => console.error("[WalletRollbackError]", { lockedUserId, roomId: room.id, err: rbErr }));
      }
      room.status = RoomState.WAITING;
      return;
    }
  }

  // 2. Start game
  const game = roomManager.startGame(room.id);
  sendGameState(io, room);
  resetTurnTimer(io, room);

  // Persist match start
  matchPersistence.recordMatchStart(room, game).catch(() => {});
}

// ─── Turn timer (two-stage: DRAW + ACTION) ────────────────────────────────────
/**
 * Clears all existing timers for a room and starts fresh two-stage turn timers.
 * Stage 1: DRAW phase — 15s to draw. Auto-draws from deck if expired.
 * Stage 2: ACTION phase — 15s to act. Auto-discards if expired.
 *          2 consecutive action timeouts → auto-forfeit.
 */
function resetTurnTimer(io: Server, room: GameRoom): void {
  clearTurnTimer(room.id);
  clearDrawTimer(room.id);

  if (!room.activeGame || room.activeGame.status !== MatchState.IN_PROGRESS) return;
  const currentTurnUserId = room.activeGame.currentTurnUserId;
  if (!currentTurnUserId) return;

  if (room.activeGame.turnPhase === TurnPhase.DRAW) {
    startDrawPhaseTimer(io, room, currentTurnUserId);
  } else {
    startActionPhaseTimer(io, room, currentTurnUserId);
  }
}

function startDrawPhaseTimer(io: Server, room: GameRoom, userId: string): void {
  fraudMonitor.markPhaseStart(room.id);
  const endsAt = Date.now() + 15000;
  io.to(room.id).emit("turn_timer", { phase: "DRAW", userId, durationSeconds: 15, endsAt: new Date(endsAt).toISOString() });

  const timer = setTimeout(async () => {
    drawTimers.delete(room.id);
    if (!room.activeGame || room.activeGame.status !== MatchState.IN_PROGRESS) return;
    if (room.activeGame.currentTurnUserId !== userId) return;

    // Auto-draw from deck
    const drawRes = drawFromDeck(room.activeGame, userId);
    if (drawRes.success && drawRes.newState) {
      room.activeGame = drawRes.newState;
      sendGameState(io, room);
      startActionPhaseTimer(io, room, userId);
    }
  }, 15000);

  drawTimers.set(room.id, timer);
}

function startActionPhaseTimer(io: Server, room: GameRoom, userId: string): void {
  fraudMonitor.markPhaseStart(room.id);
  const endsAt = Date.now() + 15000;
  io.to(room.id).emit("turn_timer", { phase: "ACTION", userId, durationSeconds: 15, endsAt: new Date(endsAt).toISOString() });

  const timer = setTimeout(async () => {
    turnTimers.delete(room.id);
    if (!room.activeGame || room.activeGame.status !== MatchState.IN_PROGRESS) return;
    if (room.activeGame.currentTurnUserId !== userId) return;

    // Rule 17 revert: if player has closed-drawn-discard card, revert before auto-discarding
    const pState = room.activeGame.players.find((p) => p.userId === userId);
    if (pState && pState.unopenedDrawnDiscardCard && !pState.isOpen) {
      const revertRes = revertDrawnDiscard(room.activeGame, userId);
      if (revertRes.success && revertRes.newState) {
        room.activeGame = revertRes.newState;
        sendGameState(io, room);
        io.to(room.id).emit("rule17_reverted", { userId, message: "Discard returned — card reverted to discard pile." });
        // Reset and re-start turn at DRAW phase
        resetTurnTimer(io, room);
        return;
      }
    }

    // Auto-discard (increments consecutiveTimeouts inside advanceTurn)
    const autoRes = autoDiscard(room.activeGame, userId);
    if (autoRes.success && autoRes.newState) {
      room.activeGame = autoRes.newState;
      const player = room.activeGame.players.find((p) => p.userId === userId);

      sendGameState(io, room);

      if (room.activeGame.status === MatchState.FINISHED) {
        await finishMatch(io, room);
        return;
      }

      // 2 consecutive timeouts → auto-forfeit
      if (player && player.consecutiveTimeouts >= 2) {
        const forfeitRes = forfeit(room.activeGame, userId);
        if (forfeitRes.success && forfeitRes.newState) {
          room.activeGame = forfeitRes.newState;
          io.to(room.id).emit("player_auto_forfeited", { userId });
          sendGameState(io, room);
          if (room.activeGame.status === MatchState.FINISHED) {
            await finishMatch(io, room);
            return;
          }
        }
      }

      resetTurnTimer(io, room);
    }
  }, 15000);

  turnTimers.set(room.id, timer);
}

// ─── Rule-17 timer ────────────────────────────────────────────────────────────
/**
 * When a closed player draws from the discard pile, they have 15s to open.
 * If they don't, the card auto-reverts to the discard pile top and the timer resets.
 */
function startRule17Timer(io: Server, room: GameRoom, userId: string): void {
  clearRule17Timer(room.id);
  io.to(room.id).emit("rule17_warning", { userId, message: "You have 15 seconds to open (41+ pts) or the card reverts." });

  const timer = setTimeout(async () => {
    rule17Timers.delete(room.id);
    if (!room.activeGame || room.activeGame.status !== MatchState.IN_PROGRESS) return;
    const p = room.activeGame.players.find((pl) => pl.userId === userId);
    if (!p || p.isOpen || !p.unopenedDrawnDiscardCard) return;

    const revertRes = revertDrawnDiscard(room.activeGame, userId);
    if (revertRes.success && revertRes.newState) {
      room.activeGame = revertRes.newState;
      sendGameState(io, room);
      io.to(room.id).emit("rule17_reverted", { userId, message: "Card reverted — choose another draw source." });
      resetTurnTimer(io, room);
    }
  }, 15000);

  rule17Timers.set(room.id, timer);
}

// ─── finishMatch ──────────────────────────────────────────────────────────────
async function finishMatch(io: Server, room: GameRoom): Promise<void> {
  if (!room.activeGame || !room.activeGame.winnerId) return;

  clearTurnTimer(room.id);
  clearDrawTimer(room.id);
  clearRule17Timer(room.id);

  const game = room.activeGame;
  const winnerUserId = game.winnerId!;

  // ── Streak check (Rules 32-33) ────────────────────────────────────────────
  const isStreakWin = roomManager.updateStreak(room.id, winnerUserId);

  // Apply streak multiplier retroactively if it's a 3rd-win streak
  const effectiveMultiplier = isStreakWin ? 2 : game.multiplier;

  // ── Atomic Settlement & Reconciliation ───────────────────────────────────
  // Executes winner payout + winner 1x reserve refund + (on 1x wins) ALL losers' 1x refunds
  // (including forfeited players, who only lose 1x in 1x wins; on 2x wins all 2x goes to winner).
  const settleOutcome = await settlementReconciliation.settleWithReconciliation(
    settlementService,
    {
      matchId: game.matchId,
      stake: game.stake,
      playerCount: game.playerCount,
      winnerUserId,
      winType: game.winType!,
      multiplier: effectiveMultiplier,
      participantUserIds: game.players.map((p) => p.userId),
    }
  );
  const settlement = settleOutcome.summary;
  if (!settleOutcome.reconciledImmediately) {
    io.to(room.id).emit("error_message", {
      message: "Settlement queued for automatic reconciliation retry. Balances will update shortly.",
    });
  }

  room.status = RoomState.RESULTS;
  room.previousWinnerUserId = winnerUserId;

  io.to(room.id).emit("match_finished", {
    winnerId: winnerUserId,
    winType: game.winType,
    multiplier: effectiveMultiplier,
    isStreakWin,
    payout: settlement.payoutAmount,
    houseCut: settlement.houseCut,
    reserveContribution: settlement.reserveContribution,
    serverSeed: game.serverSeed,
    serverSeedHash: game.serverSeedHash,
    shuffleProof: game.shuffleProof,
  });

  // Persist match end, settlement, win validation, replay, snapshot & reserve transactions
  matchPersistence
    .recordMatchEnd({
      room,
      state: game,
      settlement,
      winnerUserId,
      winType: game.winType!,
      multiplier: effectiveMultiplier,
      isStreakWin,
    })
    .catch(() => {});

  // ── Referral Bonus System (15 ETB each on friend's 3rd match played) ────────
  const prisma = getPrisma();
  if (prisma) {
    for (const p of game.players) {
      (async () => {
        try {
          const userRec = await (prisma as any).user.findUnique({
            where: { id: p.userId },
            select: { id: true, username: true, referredById: true },
          });

          if (userRec?.referredById) {
            const finishedMatchesCount = await (prisma as any).matchPlayer.count({
              where: {
                userId: p.userId,
                match: { status: "FINISHED" },
              },
            });

            // When reaching 3 matches, verify no prior referral bonus has been credited
            if (finishedMatchesCount >= 3) {
              const priorBonus = await (prisma as any).walletTransaction.findFirst({
                where: {
                  userId: p.userId,
                  reference: { contains: "Referral Milestone Bonus" },
                },
              });

              if (!priorBonus) {
                // Award 15 ETB to referee
                await walletService.deposit(
                  p.userId,
                  15,
                  "Referral Milestone Bonus (3 Matches Played)"
                );
                // Award 15 ETB to referrer
                await walletService.deposit(
                  userRec.referredById,
                  15,
                  `Referral Milestone Bonus (Friend @${userRec.username || "Player"} completed 3 matches)`
                );

                io.to(room.id).emit("referral_reward_unlocked", {
                  userId: p.userId,
                  bonusAmount: 15,
                  message: `🎉 Referral Reward: 15 ETB bonus credited to @${userRec.username || "Player"} and referrer for completing 3 matches!`,
                });
              }
            }
          }
        } catch (refErr) {
          console.warn("[ReferralBonus] Milestone check error:", refErr);
        }
      })().catch(() => {});
    }
  }

  void fraudMonitor.assessMatch({
    playerIds: room.activeGame!.players.map((p) => p.userId),
    winnerUserId,
    forfeitedUserIds: room.activeGame!.players.filter((p) => p.status === PlayerStatus.FORFEITED).map((p) => p.userId),
  });

  // ── Called-Joker choice phase (15s, hands off if the winner drops) ────────
  promptJokerChooser(io, room, winnerUserId);
}

function promptJokerChooser(io: Server, room: GameRoom, preferredUserId: string): void {
  const prev = jokerChoiceTimers.get(room.id);
  if (prev) clearTimeout(prev);
  clearJokerPoll(room.id);

  const tried = new Set<string>();
  const isConnected = (p: { socketId: string }) => io.sockets.sockets.has(p.socketId);
  const offer = (): void => {
    const n = room.players.length;
    const start = Math.max(0, room.players.findIndex((p) => p.userId === preferredUserId));
    for (let i = 0; i < n; i++) {
      const p = room.players[(start + i) % n];
      if (!p || tried.has(p.userId) || !isConnected(p)) continue;
      tried.add(p.userId);
      room.jokerChooserUserId = p.userId;
      io.to(p.socketId).emit("choose_called_joker_prompt", {
        message: "Choose Called Joker rule for the next match (15s or defaults to SAME).",
        options: Object.values(CalledJokerRule),
      });
      return;
    }
    room.jokerChooserUserId = null;
  };
  offer();

  jokerPollers.set(
    room.id,
    setInterval(() => {
      const cur = room.players.find((p) => p.userId === room.jokerChooserUserId);
      if (!cur || !isConnected(cur)) offer();
    }, 1000)
  );
  jokerChoiceTimers.set(
    room.id,
    setTimeout(() => {
      jokerChoiceTimers.delete(room.id);
      clearJokerPoll(room.id);
      room.jokerChooserUserId = null;
      room.nextCalledJokerRule = CalledJokerRule.SAME;
      io.to(room.id).emit("called_joker_chosen", { rule: CalledJokerRule.SAME });
    }, 15000)
  );
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
function clearTurnTimer(roomId: string): void {
  if (turnTimers.has(roomId)) {
    clearTimeout(turnTimers.get(roomId)!);
    turnTimers.delete(roomId);
  }
}

function clearDrawTimer(roomId: string): void {
  if (drawTimers.has(roomId)) {
    clearTimeout(drawTimers.get(roomId)!);
    drawTimers.delete(roomId);
  }
}

function clearRule17Timer(roomId: string): void {
  if (rule17Timers.has(roomId)) {
    clearTimeout(rule17Timers.get(roomId)!);
    rule17Timers.delete(roomId);
  }
}

function sendGameState(io: Server, room: GameRoom): void {
  const game = room.activeGame;
  if (!game) return;
  matchPersistence.saveSnapshot(room).catch((err) => console.error("[SnapshotError]", err));

  const publicPlayers: PublicPlayerView[] = game.players.map((p) => ({
    userId: p.userId,
    seat: p.seat,
    username: p.username,
    isOpen: p.isOpen,
    status: p.status,
    cardCount: p.hand.length,
  }));

  const publicState: MatchPublicState = {
    matchId: game.matchId,
    roomId: game.roomId,
    status: game.status,
    stake: game.stake,
    bottomCard: game.bottomCard ? game.bottomCard.code : null,
    calledJoker: game.calledJokerCode,
    calledJokerRule: game.calledJokerRule,
    currentTurnUserId: game.currentTurnUserId,
    turnPhase: game.turnPhase,
    pot: game.pot,
    houseCommission: game.houseCommission,
    multiplier: game.multiplier,
    players: publicPlayers,
    discardPileTop: game.discardPile.length > 0
      ? game.discardPile[game.discardPile.length - 1]!.code
      : null,
    drawPileCount: game.drawPile.length,
    timerEndsAt: null,
  };

  io.to(room.id).emit("match_public_state", publicState);
  io.to(room.id).emit("table_melds", { melds: game.melds });

  // Send private hand to each player individually
  for (const player of game.players) {
    const conn = room.players.find((cp) => cp.userId === player.userId);
    if (conn && conn.socketId) {
      io.to(conn.socketId).emit("private_hand", {
        userId: player.userId,
        hand: player.hand.map((c) => c.code),
        cards: player.hand,
      });
    }
  }
}

/** Boot-time recovery: rebuild IN_PROGRESS matches from snapshots and resume their turn timers. */
export async function recoverActiveMatches(io: Server): Promise<number> {
  const snaps = await matchPersistence.loadActiveSnapshots();
  for (const { meta, game } of snaps) {
    const room = roomManager.restoreRoom(meta, game);
    resetTurnTimer(io, room);
  }
  if (snaps.length) console.log(`[Recovery] Restored ${snaps.length} active match(es)`);
  return snaps.length;
}
