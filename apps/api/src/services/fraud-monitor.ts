import { FraudDetectionService, type FraudSignal, type MoveTimingRecord } from "@conquor/fraud";
import { getPrisma } from "../db.js";

/** Score at/above which new withdrawals are held for manual admin review. */
export const FRAUD_WITHDRAWAL_HOLD_SCORE = 75;
const QUICK_FORFEIT_MS = 5 * 60_000;
const SIGNAL_COOLDOWN_MS = 24 * 60 * 60_000;

class FraudMonitor {
  private fraud = new FraudDetectionService();
  private phaseStart = new Map<string, number>(); // roomId -> epoch ms
  private timings = new Map<string, MoveTimingRecord[]>(); // userId -> last 50 moves

  markPhaseStart(roomId: string): void {
    this.phaseStart.set(roomId, Date.now());
  }

  recordMove(userId: string, roomId: string, moveType: string): void {
    const started = this.phaseStart.get(roomId);
    if (!started || moveType === "FORFEIT") return;
    const list = this.timings.get(userId) ?? [];
    list.push({ userId, moveType, durationMs: Date.now() - started });
    if (list.length > 50) list.shift();
    this.timings.set(userId, list);
  }

  /** Run all heuristics for a finished match. Never throws; failures are logged. */
  async assessMatch(params: { playerIds: string[]; winnerUserId: string; forfeitedUserIds: string[] }): Promise<void> {
    const prisma = getPrisma();
    if (!prisma) return;
    try {
      const signalsByUser = new Map<string, FraudSignal[]>();
      const add = (uid: string, s: FraudSignal[]) =>
        s.length && signalsByUser.set(uid, [...(signalsByUser.get(uid) ?? []), ...s]);

      for (const uid of params.playerIds) {
        add(uid, this.fraud.evaluateMoveTimings(uid, this.timings.get(uid) ?? []));
        const [totalGames, wins, forfeits] = await Promise.all([
          prisma.matchPlayer.count({ where: { userId: uid, match: { status: "FINISHED" } } }),
          prisma.match.count({ where: { winnerId: uid, status: "FINISHED" } }),
          prisma.matchPlayer.count({ where: { userId: uid, status: "FORFEITED" } }),
        ]);
        add(uid, this.fraud.evaluateWinRate({ userId: uid, totalGames, wins, forfeits }));
      }

      // Chip-dumping: a forfeiter repeatedly losing quickly to the same winner
      for (const quitter of params.forfeitedUserIds) {
        if (quitter === params.winnerUserId) continue;
        const rows = await prisma.match.findMany({
          where: {
            status: "FINISHED",
            AND: [{ players: { some: { userId: quitter } } }, { players: { some: { userId: params.winnerUserId } } }],
          },
          orderBy: { finishedAt: "desc" },
          take: 30,
          select: { winnerId: true, startedAt: true, finishedAt: true, players: { select: { userId: true, status: true } } },
        });
        const quickForfeits = rows.filter(
          (m) =>
            m.players.some((p) => p.userId === quitter && p.status === "FORFEITED") &&
            m.startedAt && m.finishedAt &&
            m.finishedAt.getTime() - m.startedAt.getTime() < QUICK_FORFEIT_MS
        ).length;
        const sig = this.fraud.evaluateCollusion({
          player1Id: quitter,
          player2Id: params.winnerUserId,
          totalGames: rows.length,
          player1Wins: rows.filter((m) => m.winnerId === quitter).length,
          player2Wins: rows.filter((m) => m.winnerId === params.winnerUserId).length,
          quickForfeits,
        });
        add(quitter, sig);
        add(params.winnerUserId, sig);
      }

      for (const [uid, signals] of signalsByUser) await this.persist(uid, signals);
    } catch (err) {
      console.error("[FraudMonitor] assessMatch failed", err);
    }
  }

  private async persist(userId: string, signals: FraudSignal[]): Promise<void> {
    const prisma = getPrisma()!;
    const since = new Date(Date.now() - SIGNAL_COOLDOWN_MS);
    const fresh: FraudSignal[] = [];
    for (const s of signals) {
      const dup = await prisma.fraudEvent.findFirst({ where: { userId, category: s.category, createdAt: { gte: since } } });
      if (!dup) fresh.push(s);
    }
    if (!fresh.length) return;
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { fraudScore: true } });
    const assessment = this.fraud.computeAssessment(userId, user?.fraudScore ?? 0, fresh);
    await prisma.$transaction([
      ...fresh.map((s) =>
        prisma.fraudEvent.create({
          data: { userId, category: s.category, scoreAdded: s.points, details: { description: s.description, action: assessment.action } },
        })
      ),
      prisma.user.update({ where: { id: userId }, data: { fraudScore: assessment.fraudScore } }),
    ]);
    if (assessment.action !== "ALLOW") {
      console.warn(`[FraudMonitor] ${assessment.action} user=${userId} score=${assessment.fraudScore}`);
    }
  }
}

export const fraudMonitor = new FraudMonitor();

/** Throws when the account's fraud score requires manual review before a payout. */
export async function assertWithdrawalNotHeld(userId: string): Promise<void> {
  const prisma = getPrisma();
  if (!prisma) return;
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { fraudScore: true } });
  if (u && u.fraudScore >= FRAUD_WITHDRAWAL_HOLD_SCORE) {
    throw new Error("Withdrawals are on hold while your account is under review. Please contact support.");
  }
}
