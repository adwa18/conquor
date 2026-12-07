import type { Request, Response, NextFunction } from "express";
import type { Socket } from "socket.io";

/** Sliding-window counter: returns true when the key is over its limit. */
class SlidingWindow {
  private hits = new Map<string, number[]>();
  constructor() {
    setInterval(() => this.hits.clear(), 10 * 60_000).unref();
  }
  exceeded(key: string, max: number, windowMs: number): boolean {
    const now = Date.now();
    const recent = (this.hits.get(key) ?? []).filter((t) => now - t < windowMs);
    recent.push(now);
    this.hits.set(key, recent);
    return recent.length > max;
  }
}

const window_ = new SlidingWindow();

export function rateLimit(name: string, max: number, windowMs = 60_000) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (window_.exceeded(`${name}:${req.ip}`, max, windowMs)) {
      res.setHeader("Retry-After", Math.ceil(windowMs / 1000));
      res.status(429).json({ error: "Too many requests. Please slow down." });
      return;
    }
    next();
  };
}

/** Per-event socket limits (events per window). Unlisted events use "default". */
const SOCKET_LIMITS: Record<string, { max: number; windowMs: number }> = {
  join_room: { max: 10, windowMs: 60_000 },
  spectate_room: { max: 10, windowMs: 60_000 },
  send_chat: { max: 8, windowMs: 10_000 },
  send_reaction: { max: 6, windowMs: 10_000 },
  game_action: { max: 40, windowMs: 10_000 },
  default: { max: 30, windowMs: 10_000 },
};

export function applySocketRateLimit(socket: Socket): void {
  socket.use(([event], next) => {
    const lim = SOCKET_LIMITS[event] ?? SOCKET_LIMITS.default!;
    if (window_.exceeded(`sock:${socket.id}:${event}`, lim.max, lim.windowMs)) {
      socket.emit("error_message", { message: "You are doing that too fast." });
      return; // drop the event
    }
    next();
  });
}
