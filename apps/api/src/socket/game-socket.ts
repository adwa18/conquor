import type { Server, Socket } from "socket.io";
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
} from "@conquor/engine";
import {
  MoveType,
  RoomState,
  TurnPhase,
  MatchState,
  type MatchPublicState,
  type PublicPlayerView,
} from "@conquor/shared";
import { WalletService, SettlementService } from "@conquor/wallet";
import { defaultLedgerStore } from "../prisma-ledger.js";

const walletService = new WalletService(defaultLedgerStore);
const settlementService = new SettlementService(walletService);

// Active timers map: roomId -> NodeJS.Timeout
const turnTimers = new Map<string, NodeJS.Timeout>();
const disconnectTimers = new Map<string, NodeJS.Timeout>();

export function setupGameSocket(io: Server): void {
  // Authentication middleware
  io.use((socket: Socket, next) => {
    const token = socket.handshake.auth.token || socket.handshake.query.token;
    if (!token) {
      return next(new Error("Authentication token required"));
    }
    const user = verifyUserToken(token as string);
    if (!user) {
      return next(new Error("Invalid authorization token"));
    }
    (socket as any).user = user;
    next();
  });

  io.on("connection", (socket: Socket) => {
    const user: AuthJwtPayload = (socket as any).user;
    let currentRoomId: string | null = null;

    // Clear any pending disconnect timer for this user
    if (disconnectTimers.has(user.userId)) {
      clearTimeout(disconnectTimers.get(user.userId)!);
      disconnectTimers.delete(user.userId);
    }

    socket.on("join_room", async (data: { roomId: string }) => {
      const { roomId } = data;
      const joinRes = roomManager.joinRoom(roomId, {
        userId: user.userId,
        username: user.username,
        socketId: socket.id,
      });

      if (!joinRes.success || !joinRes.room) {
        socket.emit("error_message", { message: joinRes.error });
        return;
      }

      currentRoomId = roomId;
      socket.join(roomId);

      const room = joinRes.room;
      io.to(roomId).emit("room_updated", {
        roomId: room.id,
        status: room.status,
        players: room.players.map((p) => ({
          userId: p.userId,
          username: p.username,
        })),
        countdownEndsAt: room.countdownEndsAt,
      });

      // If room is already in progress, send current game state to reconnecting player
      if (room.activeGame) {
        sendGameState(io, room);
      }

      // Check if room is ready to start (4 players or countdown trigger)
      if (room.players.length === room.maxPlayers && room.status !== RoomState.PLAYING) {
        await startMatchForRoom(io, room);
      }
    });

    socket.on("start_game_now", async () => {
      if (!currentRoomId) return;
      const room = roomManager.getRoom(currentRoomId);
      if (!room || room.players.length < 2) return;
      await startMatchForRoom(io, room);
    });

    socket.on("game_action", async (data: { actionType: MoveType; payload?: any }) => {
      if (!currentRoomId) return;
      const room = roomManager.getRoom(currentRoomId);
      if (!room || !room.activeGame) return;

      const state = room.activeGame;
      if (state.currentTurnUserId !== user.userId) {
        socket.emit("error_message", { message: "Not your turn" });
        return;
      }

      const { actionType, payload = {} } = data;
      let res: any;

      switch (actionType) {
        case MoveType.DRAW: {
          if (payload.target === "DISCARD") {
            res = drawFromDiscard(state, user.userId);
          } else if (payload.target === "BOTTOM") {
            res = drawBottomCard(state, user.userId);
          } else {
            res = drawFromDeck(state, user.userId);
          }
          break;
        }

        case MoveType.DISCARD: {
          res = discard(state, user.userId, payload.cardId);
          break;
        }

        case MoveType.MELD:
        case MoveType.DECLARE_OPEN: {
          res = layMelds(state, user.userId, payload.meldsCardIds || []);
          break;
        }

        case MoveType.REPLACE_JOKER: {
          res = replaceJoker(
            state,
            user.userId,
            payload.meldId,
            payload.jokerCardId,
            payload.replacementCardId
          );
          break;
        }

        case MoveType.DECLARE_WIN: {
          res = declareWin(state, user.userId, {
            finalDiscardId: payload.finalDiscardId,
            newMeldsToLay: payload.newMeldsToLay,
          });
          break;
        }

        case MoveType.FORFEIT: {
          res = forfeit(state, user.userId);
          break;
        }

        default:
          socket.emit("error_message", { message: `Unsupported action ${actionType}` });
          return;
      }

      if (!res.success) {
        socket.emit("error_message", { message: res.error });
        return;
      }

      room.activeGame = res.newState;
      sendGameState(io, room);

      // Handle match finish
      if (room.activeGame && room.activeGame.status === MatchState.FINISHED) {
        await finishMatch(io, room);
      } else {
        resetTurnTimer(io, room);
      }
    });

    socket.on("disconnect", () => {
      if (!currentRoomId) return;
      const room = roomManager.getRoom(currentRoomId);
      if (!room) return;

      if (room.status === RoomState.WAITING || room.status === RoomState.COUNTDOWN) {
        roomManager.leaveRoom(currentRoomId, user.userId);
        io.to(currentRoomId).emit("room_updated", {
          roomId: room.id,
          status: room.status,
          players: room.players.map((p) => ({
            userId: p.userId,
            username: p.username,
          })),
        });
      } else if (room.status === RoomState.PLAYING && room.activeGame) {
        // Rule 37: 15-second reconnect window
        io.to(currentRoomId).emit("player_disconnected", {
          userId: user.userId,
          reconnectWindowSeconds: 15,
        });

        const timer = setTimeout(async () => {
          disconnectTimers.delete(user.userId);
          // Rule 38: Failure to reconnect = forfeit
          if (room.activeGame && room.activeGame.status === MatchState.IN_PROGRESS) {
            const forfeitRes = forfeit(room.activeGame, user.userId);
            if (forfeitRes.success && forfeitRes.newState) {
              room.activeGame = forfeitRes.newState;
              sendGameState(io, room);
              if (room.activeGame.status === MatchState.FINISHED) {
                await finishMatch(io, room);
              }
            }
          }
        }, 15000);

        disconnectTimers.set(user.userId, timer);
      }
    });
  });
}

async function startMatchForRoom(io: Server, room: GameRoom): Promise<void> {
  // Deduct stakes from all players
  for (const p of room.players) {
    try {
      await walletService.lockStake(p.userId, room.stake, room.id);
    } catch (err: any) {
      io.to(room.id).emit("error_message", {
        message: `Player ${p.username || p.userId} has insufficient funds for stake. Match cancelled.`,
      });
      room.status = RoomState.WAITING;
      return;
    }
  }

  const game = roomManager.startGame(room.id);
  sendGameState(io, room);
  resetTurnTimer(io, room);
}

function resetTurnTimer(io: Server, room: GameRoom): void {
  if (turnTimers.has(room.id)) {
    clearTimeout(turnTimers.get(room.id)!);
    turnTimers.delete(room.id);
  }

  if (!room.activeGame || room.activeGame.status !== MatchState.IN_PROGRESS) return;

  const currentTurnUserId = room.activeGame.currentTurnUserId;
  if (!currentTurnUserId) return;

  // Rule 34: 15 seconds turn timer
  const endsAt = Date.now() + 15000;
  io.to(room.id).emit("turn_timer", {
    userId: currentTurnUserId,
    durationSeconds: 15,
    endsAt: new Date(endsAt).toISOString(),
  });

  const timer = setTimeout(async () => {
    turnTimers.delete(room.id);
    if (!room.activeGame || room.activeGame.status !== MatchState.IN_PROGRESS) return;

    // Rule 35: Auto discard on timer expiry
    const autoRes = autoDiscard(room.activeGame, currentTurnUserId);
    if (autoRes.success && autoRes.newState) {
      room.activeGame = autoRes.newState;
      sendGameState(io, room);
      if (room.activeGame.status === MatchState.FINISHED) {
        await finishMatch(io, room);
      } else {
        resetTurnTimer(io, room);
      }
    }
  }, 15000);

  turnTimers.set(room.id, timer);
}

async function finishMatch(io: Server, room: GameRoom): Promise<void> {
  if (!room.activeGame || !room.activeGame.winnerId) return;

  if (turnTimers.has(room.id)) {
    clearTimeout(turnTimers.get(room.id)!);
    turnTimers.delete(room.id);
  }

  const game = room.activeGame;
  const winnerUserId = game.winnerId!;
  const settlement = await settlementService.settleMatch({
    matchId: game.matchId,
    stake: game.stake,
    playerCount: game.playerCount,
    winnerUserId,
    winType: game.winType!,
    multiplier: game.multiplier,
    participantUserIds: game.players.map((p) => p.userId),
  });

  room.status = RoomState.RESULTS;
  room.previousWinnerUserId = game.winnerId;

  io.to(room.id).emit("match_finished", {
    winnerId: game.winnerId,
    winType: game.winType,
    multiplier: game.multiplier,
    payout: settlement.payoutAmount,
    houseCut: settlement.houseCut,
    reserveContribution: settlement.reserveContribution,
  });
}

function sendGameState(io: Server, room: GameRoom): void {
  const game = room.activeGame;
  if (!game) return;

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
    discardPileTop: game.discardPile.length > 0 ? game.discardPile[game.discardPile.length - 1]!.code : null,
    drawPileCount: game.drawPile.length,
    timerEndsAt: null,
  };

  // Broadcast public state to all room participants
  io.to(room.id).emit("match_public_state", publicState);

  // Send table melds
  io.to(room.id).emit("table_melds", { melds: game.melds });

  // Send private hand secretly to each player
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
