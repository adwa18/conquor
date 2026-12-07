import { getPrisma } from "../db.js";
import type { GameRoom } from "../socket/room-manager.js";
import type { GameState, GameMeld } from "@conquor/engine";
import {
  MatchState,
  PlayerStatus,
  MoveType,
  WinType,
  RoomState,
} from "@conquor/shared";

/**
 * Service to persist matches, moves, settlements, snapshots, replays,
 * and reserve ledger transactions to PostgreSQL via Prisma.
 * Uses graceful fallbacks if the database is unavailable (dev/offline mode).
 */
export class MatchPersistenceService {
  /**
   * Persists match creation and player seats at the beginning of a game.
   */
  async recordMatchStart(room: GameRoom, state: GameState): Promise<void> {
    const prisma = getPrisma();
    if (!prisma) return;

    try {
      // 1. Ensure Room exists
      await prisma.room.upsert({
        where: { id: room.id },
        update: {
          status: RoomState.PLAYING,
          stake: room.stake,
        },
        create: {
          id: room.id,
          stake: room.stake,
          status: RoomState.PLAYING,
          visibility: room.visibility,
          maxPlayers: room.maxPlayers,
        },
      });

      // 2. Ensure each User exists in DB (for guest/dev testing)
      for (const p of room.players) {
        await prisma.user.upsert({
          where: { id: p.userId },
          update: { username: p.username || undefined },
          create: {
            id: p.userId,
            telegramId: `tg_${p.userId}`,
            username: p.username || `User_${p.userId.substring(0, 6)}`,
          },
        });
      }

      // 3. Create Match record with provable shuffle seeds
      await prisma.match.upsert({
        where: { id: state.matchId },
        update: {},
        create: {
          id: state.matchId,
          roomId: room.id,
          status: MatchState.IN_PROGRESS,
          pot: state.pot,
          houseCommission: state.houseCommission,
          multiplier: state.multiplier,
          bottomCard: state.bottomCard ? state.bottomCard.code : null,
          calledJoker: state.calledJokerCode,
          calledJokerRule: state.calledJokerRule,
          deckSeed: state.deckSeed,
          serverSeed: state.serverSeed,
          serverSeedHash: state.serverSeedHash,
          shuffleProof: state.shuffleProof,
          startedAt: new Date(),
        },
      });

      // 4. Create MatchPlayer records
      for (const p of state.players) {
        await prisma.matchPlayer.upsert({
          where: {
            matchId_userId: { matchId: state.matchId, userId: p.userId },
          },
          update: {
            seat: p.seat,
            hand: p.hand.map((c) => c.code),
            status: p.status,
          },
          create: {
            matchId: state.matchId,
            userId: p.userId,
            seat: p.seat,
            hand: p.hand.map((c) => c.code),
            isOpen: p.isOpen,
            isDobe: p.isDobe,
            status: p.status,
          },
        });
      }
    } catch (err: any) {
      console.warn(`[Persistence] Could not record match start for ${state.matchId}:`, err.message);
    }
  }

  /**
   * Persists an individual game move to the database.
   */
  async recordMove(
    matchId: string,
    userId: string,
    type: MoveType | string,
    payload: any = {}
  ): Promise<void> {
    const prisma = getPrisma();
    if (!prisma) return;

    try {
      await prisma.move.create({
        data: {
          matchId,
          userId,
          type: type as any,
          payload: payload || {},
        },
      });
    } catch (err: any) {
      console.warn(`[Persistence] Could not record move for ${matchId}:`, err.message);
    }
  }

  /**
   * Persists match completion, settlements, replays, snapshots, and reserve transactions.
   */
  async recordMatchEnd(params: {
    room: GameRoom;
    state: GameState;
    settlement: {
      potAmount: number;
      houseCut: number;
      payoutAmount: number;
      reserveContribution: number;
    };
    winnerUserId: string;
    winType: WinType | string;
    multiplier: number;
    isStreakWin: boolean;
  }): Promise<void> {
    const prisma = getPrisma();
    if (!prisma) return;

    const { room, state, settlement, winnerUserId, winType, multiplier, isStreakWin } = params;

    try {
      // 1. Update Match record
      await prisma.match.update({
        where: { id: state.matchId },
        data: {
          status: MatchState.FINISHED,
          winnerId: winnerUserId,
          winType: winType as any,
          multiplier,
          finishedAt: new Date(),
        },
      });

      // 2. Persist Settlement record
      await prisma.settlement.upsert({
        where: { matchId: state.matchId },
        update: {},
        create: {
          matchId: state.matchId,
          potAmount: settlement.potAmount,
          houseCut: settlement.houseCut,
          payoutAmount: settlement.payoutAmount,
          multiplier,
          reserveContribution: settlement.reserveContribution,
        },
      });

      // 3. Persist WinValidation record
      await prisma.winValidation.upsert({
        where: { matchId: state.matchId },
        update: {},
        create: {
          matchId: state.matchId,
          openingValid: true,
          jokerValid: true,
          bottomCardValid: true,
          dobeValid: winType === WinType.DOBE,
          discardValid: true,
          fullReport: {
            winnerUserId,
            winType,
            multiplier,
            isStreakWin,
            finalDiscard: state.discardPile.length > 0 ? state.discardPile[state.discardPile.length - 1]!.code : "NONE",
          },
        },
      });

      // 4. Persist MatchSnapshot
      await prisma.matchSnapshot.upsert({
        where: { matchId: state.matchId },
        update: { state: state as any },
        create: {
          matchId: state.matchId,
          state: state as any,
        },
      });

      // 5. Persist Replay record
      await prisma.replay.upsert({
        where: { matchId: state.matchId },
        update: {},
        create: {
          matchId: state.matchId,
          data: {
            matchId: state.matchId,
            stake: state.stake,
            pot: state.pot,
            playerCount: state.playerCount,
            winnerId: winnerUserId,
            winType,
            multiplier,
            melds: JSON.parse(JSON.stringify(state.melds)),
          },
        },
      });

      // 6. Update RoomStreak in DB
      await prisma.roomStreak.upsert({
        where: { roomId: room.id },
        update: {
          holderUserId: room.streak.holderUserId,
          wins: room.streak.consecutiveWins,
        },
        create: {
          roomId: room.id,
          holderUserId: room.streak.holderUserId,
          wins: room.streak.consecutiveWins,
        },
      });

      // 7. Persist Reserve Transactions
      // a) Stake reserve contribution (if any)
      if (settlement.reserveContribution > 0) {
        await prisma.reserveTransaction.create({
          data: {
            matchId: state.matchId,
            amount: settlement.reserveContribution,
            reason: "STAKE_RESERVE_CONTRIBUTION",
          },
        });
      }

      // b) 50% of house commission allocated to platform reserve fund
      const commissionAllocation = Math.round(settlement.houseCut * 0.5 * 100) / 100;
      if (commissionAllocation > 0) {
        await prisma.reserveTransaction.create({
          data: {
            matchId: state.matchId,
            amount: commissionAllocation,
            reason: "COMMISSION_ALLOCATION",
          },
        });
      }
    } catch (err: any) {
      console.warn(`[Persistence] Could not record match end for ${state.matchId}:`, err.message);
    }
  }

  /** Persist the full live state so an in-progress match survives a server restart. */
  async saveSnapshot(room: GameRoom): Promise<void> {
    const prisma = getPrisma();
    const game = room.activeGame;
    if (!prisma || !game || game.status !== MatchState.IN_PROGRESS) return;
    const meta: RoomSnapshotMeta = {
      roomId: room.id,
      stake: room.stake,
      visibility: room.visibility,
      previousWinnerUserId: room.previousWinnerUserId,
      nextCalledJokerRule: room.nextCalledJokerRule,
      streak: room.streak,
      players: room.players.map((p) => ({ userId: p.userId, username: p.username })),
    };
    const state = JSON.parse(JSON.stringify({ meta, game }));
    await prisma.matchSnapshot.upsert({
      where: { matchId: game.matchId },
      update: { state },
      create: { matchId: game.matchId, state },
    });
  }

  /** Snapshots of matches that were IN_PROGRESS when the server stopped. */
  async loadActiveSnapshots(): Promise<ActiveMatchSnapshot[]> {
    const prisma = getPrisma();
    if (!prisma) return [];
    const rows = await prisma.match.findMany({
      where: { status: MatchState.IN_PROGRESS },
      include: { snapshot: true },
    });
    const out: ActiveMatchSnapshot[] = [];
    for (const r of rows) {
      const st = r.snapshot?.state as unknown as ActiveMatchSnapshot | undefined;
      if (st?.meta && st?.game) out.push(st);
    }
    return out;
  }
}

export interface RoomSnapshotMeta {
  roomId: string;
  stake: number;
  visibility: string;
  previousWinnerUserId: string | null;
  nextCalledJokerRule: string;
  streak: { holderUserId: string | null; consecutiveWins: number };
  players: { userId: string; username: string | null }[];
}

export interface ActiveMatchSnapshot {
  meta: RoomSnapshotMeta;
  game: GameState;
}

export const matchPersistence = new MatchPersistenceService();
