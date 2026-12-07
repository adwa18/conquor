import { describe, it, expect, vi } from "vitest";
import fs from "fs";
import path from "path";
import { CalledJokerRule, RoomState, RoomVisibility } from "@conquor/shared";
import { RoomManager } from "../src/socket/room-manager.js";
import { rateLimit, applySocketRateLimit } from "../src/middleware/rate-limit.js";
import { TERMS_VERSION, isOnboarded } from "../src/services/onboarding.js";
import { FRAUD_WITHDRAWAL_HOLD_SCORE } from "../src/services/fraud-monitor.js";

function mockRes() {
  const res: any = { statusCode: 200, headers: {} as Record<string, unknown> };
  res.status = (c: number) => ((res.statusCode = c), res);
  res.json = (b: unknown) => ((res.body = b), res);
  res.setHeader = (k: string, v: unknown) => ((res.headers[k] = v), res);
  return res;
}

describe("Priority 2: rate limiting", () => {
  it("API limiter allows `max` requests then answers 429 with Retry-After", () => {
    const mw = rateLimit("t-api", 3);
    const req: any = { ip: "9.9.9.1" };
    const next = vi.fn();
    for (let i = 0; i < 3; i++) mw(req, mockRes(), next);
    expect(next).toHaveBeenCalledTimes(3);
    const res = mockRes();
    mw(req, res, next);
    expect(next).toHaveBeenCalledTimes(3);
    expect(res.statusCode).toBe(429);
    expect(res.headers["Retry-After"]).toBeDefined();
  });

  it("limits are per client IP", () => {
    const mw = rateLimit("t-ip", 1);
    const next = vi.fn();
    mw({ ip: "9.9.9.2" } as any, mockRes(), next);
    mw({ ip: "9.9.9.3" } as any, mockRes(), next);
    expect(next).toHaveBeenCalledTimes(2);
  });

  it("socket chat is dropped after 8 messages in the window", () => {
    let handler: any;
    const socket: any = { id: "sock-chat-1", emit: vi.fn(), use: (fn: any) => (handler = fn) };
    applySocketRateLimit(socket);
    const next = vi.fn();
    for (let i = 0; i < 10; i++) handler(["send_chat", { text: "hi" }], next);
    expect(next).toHaveBeenCalledTimes(8);
    expect(socket.emit).toHaveBeenCalledWith("error_message", expect.any(Object));
  });
});

describe("Priority 2: room lifecycle", () => {
  const mk = () => {
    const rm = new RoomManager();
    const room = rm.createRoom({ stake: 100, visibility: RoomVisibility.PUBLIC, creatorUserId: "p1" });
    rm.joinRoom(room.id, { userId: "p1", username: "P1", socketId: "s1" });
    rm.joinRoom(room.id, { userId: "p2", username: "P2", socketId: "s2" });
    rm.joinRoom(room.id, { userId: "p3", username: "P3", socketId: "s3" });
    return { rm, room };
  };

  it("a LOCKED room (Game 1 prompt window) removes leavers and falls back to WAITING under 2 players", () => {
    const { rm, room } = mk();
    room.status = RoomState.LOCKED;
    rm.leaveRoom(room.id, "p3");
    expect(room.players.map((p) => p.userId)).toEqual(["p1", "p2"]);
    expect(room.status).toBe(RoomState.LOCKED);
    rm.leaveRoom(room.id, "p2");
    expect(room.status).toBe(RoomState.WAITING);
  });

  it("LOCKED rooms reject new joiners but let seated players reconnect", () => {
    const { rm, room } = mk();
    room.status = RoomState.LOCKED;
    expect(rm.joinRoom(room.id, { userId: "new", username: "N", socketId: "sn" }).success).toBe(false);
    const re = rm.joinRoom(room.id, { userId: "p1", username: "P1", socketId: "s1-new" });
    expect(re.success).toBe(true);
    expect(room.players.find((p) => p.userId === "p1")?.socketId).toBe("s1-new");
  });

  it("restoreRoom rebuilds an in-progress room and players can reconnect", () => {
    const rm = new RoomManager();
    const game: any = { matchId: "m1", roomId: "room_x", status: "IN_PROGRESS" };
    const room = rm.restoreRoom(
      {
        roomId: "room_x",
        stake: 200,
        visibility: "PUBLIC",
        previousWinnerUserId: "p2",
        nextCalledJokerRule: CalledJokerRule.ONE_UP,
        streak: { holderUserId: "p2", consecutiveWins: 2 },
        players: [{ userId: "p1", username: "P1" }, { userId: "p2", username: "P2" }],
      },
      game
    );
    expect(rm.getRoom("room_x")).toBe(room);
    expect(room.status).toBe(RoomState.PLAYING);
    expect(room.streak.consecutiveWins).toBe(2);
    expect(room.nextCalledJokerRule).toBe(CalledJokerRule.ONE_UP);
    expect(room.players.every((p) => p.socketId === "")).toBe(true);
    expect(rm.joinRoom("room_x", { userId: "p1", username: "P1", socketId: "s9" }).success).toBe(true);
    expect(room.players[0].socketId).toBe("s9");
  });
});

describe("Priority 2: onboarding and fraud constants", () => {
  it("server TERMS_VERSION matches the version hard-coded in the web onboarding page", () => {
    const page = fs.readFileSync(path.resolve(__dirname, "../../web/src/app/onboarding/page.tsx"), "utf8");
    expect(page).toContain(`TERMS_VERSION = "${TERMS_VERSION}"`);
  });

  it("DB-less dev mode does not block users", async () => {
    expect(await isOnboarded("anyone")).toBe(true);
  });

  it("withdrawals are held at fraud score 75", () => {
    expect(FRAUD_WITHDRAWAL_HOLD_SCORE).toBe(75);
  });
});
