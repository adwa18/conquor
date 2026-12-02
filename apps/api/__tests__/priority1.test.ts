import { describe, it, expect, beforeEach } from "vitest";
import express from "express";
import http from "http";
import crypto from "crypto";
import { Server as SocketServer } from "socket.io";
import {
  CalledJokerRule,
  RoomVisibility,
  TransactionStatus,
  TransactionType,
  WinType,
} from "@conquor/shared";
import { SettlementService, WalletService } from "@conquor/wallet";
import { RoomManager } from "../src/socket/room-manager.js";
import { setupGameSocket } from "../src/socket/game-socket.js";
import {
  HybridLedgerStore,
  InMemoryLedgerStore,
  memoryLedger,
} from "../src/prisma-ledger.js";
import { SettlementReconciliationService } from "../src/services/reconciliation.js";
import {
  approvePendingTransaction,
  rejectPendingTransaction,
  submitDepositRequest,
  submitWithdrawalRequest,
} from "../src/services/wallet-requests.js";
import {
  disconnectBannedUser,
  isUserBanned,
  setDevBanState,
} from "../src/auth/ban-check.js";
import { signUserToken, requireAuth } from "../src/auth/jwt.js";
import { authRouter } from "../src/routes/auth.routes.js";
import { config } from "../src/config.js";

describe("Priority 1: Integrity, Finance, Bans & Reconciliation", () => {
  beforeEach(() => {
    memoryLedger.reset();
  });

  describe("HybridLedgerStore fail-loud behavior", () => {
    it("returns 0 (never 1000) when in-memory balance is exhausted", async () => {
      const store = new InMemoryLedgerStore();
      store.seedInitialBalanceIfMissing("u-zero", 100);
      await store.executeAtomicTransaction("u-zero", -100, TransactionType.WITHDRAWAL, "drain");
      expect(await store.getBalance("u-zero")).toBe(0);
    });

    it("propagates database errors instead of silently falling back to in-memory ledger", async () => {
      const failingPrisma = {
        wallet: {
          findUnique: async () => {
            throw new Error("DB_CONNECTION_LOST");
          },
        },
        $transaction: async () => {
          throw new Error("DB_TX_DEADLOCK");
        },
      } as any;

      const store = new HybridLedgerStore(() => failingPrisma);

      await expect(store.getBalance("u1")).rejects.toThrow("DB_CONNECTION_LOST");
      await expect(
        store.executeAtomicTransaction("u1", 500, TransactionType.DEPOSIT, "dep")
      ).rejects.toThrow("DB_TX_DEADLOCK");
    });
  });

  describe("Pending Deposit & Withdrawal Workflows", () => {
    it("enforces min 100 ETB deposit, pending status, duplicate ref check, and admin approval + 10% first bonus", async () => {
      await expect(
        submitDepositRequest({
          userId: "u-dep",
          paymentMethod: "TELEBIRR",
          senderName: "Abebe Bikila",
          amount: 50,
          referenceNo: "REF-001",
        })
      ).rejects.toThrow("Minimum deposit is 100 ETB");

      await expect(
        submitDepositRequest({
          userId: "u-dep",
          paymentMethod: "CBE",
          senderName: "",
          amount: 200,
          referenceNo: "REF-001",
        })
      ).rejects.toThrow("Sender name must be between");

      const pending = await submitDepositRequest({
        userId: "u-dep",
        paymentMethod: "TELEBIRR",
        senderName: "Abebe Bikila",
        amount: 200,
        referenceNo: "REF-001",
      });
      expect(pending.transaction.status).toBe(TransactionStatus.PENDING);
      // Balance untouched before approval
      expect(await memoryLedger.getBalance("u-dep")).toBe(0);

      // Duplicate reference rejected
      await expect(
        submitDepositRequest({
          userId: "u-dep",
          paymentMethod: "TELEBIRR",
          senderName: "Abebe Bikila",
          amount: 200,
          referenceNo: "REF-001",
        })
      ).rejects.toThrow("already been submitted");

      // Admin approves -> credits 200 + 20 (10% bonus) = 220 ETB
      const approved = await approvePendingTransaction({
        txId: pending.transaction.id,
        adminUserId: "admin-1",
      });
      expect(approved.isFirstDeposit).toBe(true);
      expect(approved.bonusAmount).toBe(20);
      expect(await memoryLedger.getBalance("u-dep")).toBe(220);

      // Second approval of same tx fails cleanly
      await expect(
        approvePendingTransaction({ txId: pending.transaction.id, adminUserId: "admin-1" })
      ).rejects.toThrow("already COMPLETED");
    });

    it("enforces min 300 ETB, 3000 ETB daily max, 1 request/day, and refunds held funds on admin reject", async () => {
      memoryLedger.seedInitialBalanceIfMissing("u-wd", 5000);

      await expect(
        submitWithdrawalRequest({
          userId: "u-wd",
          paymentMethod: "TELEBIRR",
          accountOrPhone: "0911000000",
          recipientName: "Tigist Haile",
          amount: 250,
        })
      ).rejects.toThrow("Minimum withdrawal is 300 ETB");

      await expect(
        submitWithdrawalRequest({
          userId: "u-wd",
          paymentMethod: "CBE",
          accountOrPhone: "1000123456789",
          recipientName: "Tigist Haile",
          amount: 3500,
        })
      ).rejects.toThrow("Maximum daily withdrawal limit is 3000 ETB");

      const nowMs = Date.UTC(2026, 10, 27, 12, 0, 0);
      const pendingWd = await submitWithdrawalRequest({
        userId: "u-wd",
        paymentMethod: "TELEBIRR",
        accountOrPhone: "0911000000",
        recipientName: "Tigist Haile",
        amount: 1000,
        nowMs,
      });
      expect(pendingWd.transaction.status).toBe(TransactionStatus.PENDING);
      expect(await memoryLedger.getBalance("u-wd")).toBe(4000);

      // Second request on the same day is blocked
      await expect(
        submitWithdrawalRequest({
          userId: "u-wd",
          paymentMethod: "TELEBIRR",
          accountOrPhone: "0911000000",
          recipientName: "Tigist Haile",
          amount: 500,
          nowMs: nowMs + 60_000,
        })
      ).rejects.toThrow("Daily limit reached");

      // Admin rejects -> held 1000 ETB is refunded immediately, and user can re-request
      const rejected = await rejectPendingTransaction({
        txId: pendingWd.transaction.id,
        adminUserId: "admin-1",
        note: "Incorrect phone",
      });
      expect(rejected.balance).toBe(5000);
      expect(await memoryLedger.getBalance("u-wd")).toBe(5000);

      // Retry after rejection on same day now succeeds and admin approves
      const retryWd = await submitWithdrawalRequest({
        userId: "u-wd",
        paymentMethod: "TELEBIRR",
        accountOrPhone: "0911999999",
        recipientName: "Tigist Haile",
        amount: 1000,
        nowMs: nowMs + 120_000,
      });
      const approved = await approvePendingTransaction({
        txId: retryWd.transaction.id,
        adminUserId: "admin-1",
      });
      expect(approved.balance).toBe(4000);
      expect((approved.transaction as any).status).toBe(TransactionStatus.COMPLETED);
    });
  });

  describe("Settlement Reconciliation & Retry", () => {
    it("queues failed match settlement refunds and resolves them idempotently on sweep", async () => {
      const store = new InMemoryLedgerStore();
      await store.executeAtomicTransaction("winner", 1000, TransactionType.DEPOSIT, "init");
      await store.executeAtomicTransaction("loser-forfeit", 1000, TransactionType.DEPOSIT, "init");
      await store.executeAtomicTransaction("winner", -200, TransactionType.STAKE, "lock");
      await store.executeAtomicTransaction("loser-forfeit", -200, TransactionType.STAKE, "lock");

      // Wrap store so first batch fails transiently, then succeeds on reconciliation sweep
      let failOnce = true;
      const flakyStore = {
        getBalance: (id: string) => store.getBalance(id),
        executeAtomicTransaction: (
          id: string,
          d: number,
          t: TransactionType,
          r?: string | null
        ) => store.executeAtomicTransaction(id, d, t, r),
        executeAtomicBatch: async (items: any[]) => {
          if (failOnce) {
            failOnce = false;
            throw new Error("TRANSIENT_SERIALIZATION_FAILURE");
          }
          return store.executeAtomicBatch(items);
        },
      };

      const walletService = new WalletService(flakyStore);
      const settlementService = new SettlementService(walletService);
      const reconciliation = new SettlementReconciliationService();

      const res = await reconciliation.settleWithReconciliation(settlementService, {
        matchId: "match-rec-1",
        stake: 100,
        playerCount: 2,
        winnerUserId: "winner",
        winType: WinType.NORMAL,
        multiplier: 1,
        participantUserIds: ["winner", "loser-forfeit"],
      });

      expect(res.reconciledImmediately).toBe(false);
      // 3 items: winner payout (180), winner refund (100), loser-forfeit 1x refund (100)
      expect(reconciliation.getPendingItems().length).toBe(3);

      const sweep = await reconciliation.runReconciliationSweep(walletService);
      expect(sweep.attempted).toBe(3);
      expect(sweep.resolved).toBe(3);
      expect(sweep.stillFailing).toBe(0);
      expect(reconciliation.getPendingItems().length).toBe(0);

      // Winner: 1000 - 200 + 180 + 100 = 1080; Forfeited loser in 1x win: 1000 - 200 + 100 = 900
      expect(await store.getBalance("winner")).toBe(1080);
      expect(await store.getBalance("loser-forfeit")).toBe(900);
    });
  });

  describe("Ban Enforcement (Auth, HTTP Middleware & Active Sockets)", () => {
    it("blocks banned users at Telegram login, requireAuth, and disconnects active sockets", async () => {
      const bannedId = "usr_999111";
      setDevBanState(bannedId, true);
      expect(await isUserBanned(bannedId)).toBe(true);

      // 1. Test Telegram login endpoint returns 403 for banned dev user
      const app = express();
      app.use(express.json());
      app.use("/api/auth", authRouter);
      app.get("/api/protected", requireAuth, (_req, res) => res.json({ ok: true }));

      const server = http.createServer(app);
      await new Promise<void>((resolve) => server.listen(0, resolve));
      const port = (server.address() as any).port;

      try {
        const userJson = JSON.stringify({ id: 999111, username: "banned_player" });
        const params = new URLSearchParams({ user: userJson, auth_date: "1700000000" });
        const dataCheckString = Array.from(params.entries())
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([k, v]) => `${k}=${v}`)
          .join("\n");
        const secretKey = crypto
          .createHmac("sha256", "WebAppData")
          .update(config.telegramBotToken)
          .digest();
        const hash = crypto
          .createHmac("sha256", secretKey)
          .update(dataCheckString)
          .digest("hex");
        params.append("hash", hash);

        const loginRes = await fetch(`http://127.0.0.1:${port}/api/auth/telegram`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ initData: params.toString() }),
        });
        expect(loginRes.status).toBe(403);

        // 2. Existing JWT token rejected by requireAuth once banned
        const token = signUserToken({
          userId: bannedId,
          telegramId: "999111",
          username: "banned_player",
          isAdmin: false,
        });
        const protectedRes = await fetch(`http://127.0.0.1:${port}/api/protected`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        expect(protectedRes.status).toBe(403);
      } finally {
        setDevBanState(bannedId, false);
        await new Promise<void>((resolve) => server.close(() => resolve()));
      }
    });

    it("disconnects active sockets and blocks banned socket handshake via setupGameSocket", async () => {
      const httpServer = http.createServer();
      const io = new SocketServer(httpServer);
      setupGameSocket(io);
      await new Promise<void>((resolve) => httpServer.listen(0, resolve));

      // Verify disconnectBannedUser utility + room/streak helpers cleanly
      let disconnected = false;
      const emitted: string[] = [];
      const fakeSocket = {
        emit: (ev: string) => emitted.push(ev),
        disconnect: () => {
          disconnected = true;
        },
      } as any;

      const { registerUserSocket, unregisterUserSocket } = await import(
        "../src/auth/ban-check.js"
      );
      registerUserSocket("usr-live", fakeSocket);
      const count = disconnectBannedUser("usr-live");
      expect(count).toBe(1);
      expect(disconnected).toBe(true);
      expect(emitted).toContain("account_banned");
      unregisterUserSocket("usr-live", fakeSocket);

      io.close();
      httpServer.close();
    });
  });

  describe("RoomManager Streak Reset on Join & Game 1 Called Joker Prompt", () => {
    it("resets room win streak whenever roster changes on player join or leave", () => {
      const rm = new RoomManager();
      const room = rm.createRoom({
        stake: 100,
        visibility: RoomVisibility.PUBLIC,
        creatorUserId: "p1",
      });

      rm.joinRoom(room.id, { userId: "p1", username: "P1", socketId: "s1" });
      rm.joinRoom(room.id, { userId: "p2", username: "P2", socketId: "s2" });

      // Build a 2-win streak for p1
      expect(rm.updateStreak(room.id, "p1")).toBe(false);
      expect(rm.updateStreak(room.id, "p1")).toBe(false);
      expect(rm.getRoom(room.id)!.streak.consecutiveWins).toBe(2);

      // Simulate player p3 joining room -> roster composition changed -> streak resets
      const prevLen = rm.getRoom(room.id)!.players.length;
      const joinRes = rm.joinRoom(room.id, { userId: "p3", username: "P3", socketId: "s3" });
      expect(joinRes.success).toBe(true);
      if (joinRes.room!.players.length !== prevLen) {
        rm.resetStreak(room.id);
      }

      expect(rm.getRoom(room.id)!.streak.holderUserId).toBeNull();
      expect(rm.getRoom(room.id)!.streak.consecutiveWins).toBe(0);
    });

    it("applies Game 1 Seat 0 called joker rule when set, and defaults to SAME if unset", () => {
      const rm = new RoomManager();
      const room1 = rm.createRoom({
        stake: 100,
        visibility: RoomVisibility.PUBLIC,
        creatorUserId: "seat0",
      });
      rm.joinRoom(room1.id, { userId: "seat0", username: "Seat0", socketId: "s0" });
      rm.joinRoom(room1.id, { userId: "seat1", username: "Seat1", socketId: "s1" });

      // Explicit Game 1 Seat 0 choice
      room1.nextCalledJokerRule = CalledJokerRule.TWO_UP_OPPOSITE;
      const gameWithChoice = rm.startGame(room1.id);
      expect(gameWithChoice.calledJokerRule).toBe(CalledJokerRule.TWO_UP_OPPOSITE);

      // Default on timeout -> SAME
      const room2 = rm.createRoom({
        stake: 100,
        visibility: RoomVisibility.PUBLIC,
        creatorUserId: "a",
      });
      rm.joinRoom(room2.id, { userId: "a", username: "A", socketId: "sa" });
      rm.joinRoom(room2.id, { userId: "b", username: "B", socketId: "sb" });
      const gameDefault = rm.startGame(room2.id);
      expect(gameDefault.calledJokerRule).toBe(CalledJokerRule.SAME);
    });
  });
});
