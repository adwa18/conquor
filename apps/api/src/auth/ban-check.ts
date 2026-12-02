import type { Socket } from "socket.io";
import { getPrisma } from "../db.js";

// Tracks banned userIds in DB-less dev/test mode
const devBannedUsers = new Set<string>();
// Tracks active Socket.IO connections per userId so bans take effect immediately
const activeUserSockets = new Map<string, Set<Socket>>();

export function registerUserSocket(userId: string, socket: Socket): void {
  let set = activeUserSockets.get(userId);
  if (!set) {
    set = new Set<Socket>();
    activeUserSockets.set(userId, set);
  }
  set.add(socket);
}

export function unregisterUserSocket(userId: string, socket: Socket): void {
  const set = activeUserSockets.get(userId);
  if (!set) return;
  set.delete(socket);
  if (set.size === 0) {
    activeUserSockets.delete(userId);
  }
}

export function setDevBanState(userId: string, banned: boolean): void {
  if (banned) {
    devBannedUsers.add(userId);
  } else {
    devBannedUsers.delete(userId);
  }
}

export function isDevUserBanned(userId: string): boolean {
  return devBannedUsers.has(userId);
}

/**
 * Checks whether a user is currently banned in PostgreSQL (or dev memory ban set).
 * Fails closed if the DB query errors so banned users cannot slip through.
 */
export async function isUserBanned(userId: string): Promise<boolean> {
  const prisma = getPrisma();
  if (!prisma) {
    return devBannedUsers.has(userId);
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { isBanned: true },
  });
  return Boolean(user?.isBanned);
}

/**
 * Immediately terminates all active Socket.IO sessions for a newly banned user.
 */
export function disconnectBannedUser(userId: string, reason = "Your account has been banned."): number {
  const sockets = activeUserSockets.get(userId);
  if (!sockets) return 0;

  let count = 0;
  for (const sock of Array.from(sockets)) {
    sock.emit("error_message", { message: reason });
    sock.emit("account_banned", { message: reason });
    sock.disconnect(true);
    count++;
  }
  activeUserSockets.delete(userId);
  return count;
}
