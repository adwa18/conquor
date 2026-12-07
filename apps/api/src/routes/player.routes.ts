import { Router } from "express";
import { requireAuth, type AuthenticatedRequest } from "../auth/jwt.js";
import { getPrisma } from "../db.js";
import { completeOnboarding, isOnboarded, MIN_AGE, TERMS_VERSION } from "../services/onboarding.js";

export const playerRouter = Router();

playerRouter.get("/leaderboard", requireAuth, async (_req, res) => {
  try {
    const prisma = getPrisma();
    if (!prisma) return res.json({ players: [] });
    const players = await prisma.user.findMany({
      where: { isBanned: false, deletedAt: null },
      orderBy: { rating: "desc" },
      take: 50,
      select: { id: true, username: true, firstName: true, rating: true },
    });
    res.json({ players });
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Failed to fetch leaderboard" });
  }
});

playerRouter.get("/profile", requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const prisma = getPrisma();
    if (!prisma) return res.json({ profile: null });
    const id = req.user!.userId;
    const [user, matches] = await Promise.all([
      prisma.user.findUnique({
        where: { id },
        select: { id: true, username: true, firstName: true, rating: true, referralCode: true, createdAt: true },
      }),
      prisma.matchPlayer.count({ where: { userId: id } }),
    ]);
    res.json({ profile: user ? { ...user, matchesPlayed: matches } : null });
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Failed to fetch profile" });
  }
});

playerRouter.get("/notifications", requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const prisma = getPrisma();
    if (!prisma) return res.json({ notifications: [] });
    const notifications = await prisma.notification.findMany({
      where: { userId: req.user!.userId },
      orderBy: { createdAt: "desc" },
      take: 50,
    });
    res.json({ notifications });
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Failed to load notifications" });
  }
});

playerRouter.post("/notifications/read", requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const prisma = getPrisma();
    if (prisma) {
      await prisma.notification.updateMany({
        where: { userId: req.user!.userId, readAt: null },
        data: { readAt: new Date() },
      });
    }
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Failed to update notifications" });
  }
});

playerRouter.post("/support", requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const subject = String(req.body?.subject ?? "").trim().slice(0, 120);
    const message = String(req.body?.message ?? "").trim().slice(0, 2000);
    const matchId = req.body?.matchId ? String(req.body.matchId).slice(0, 64) : null;
    if (subject.length < 3 || message.length < 10) {
      return res.status(400).json({ error: "Subject (3+) and message (10+ characters) are required." });
    }
    const prisma = getPrisma();
    if (!prisma) return res.status(503).json({ error: "Support is unavailable without a database." });
    const ticket = await prisma.supportTicket.create({
      data: { userId: req.user!.userId, subject, message, matchId },
    });
    res.status(201).json({ success: true, ticketId: ticket.id });
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Failed to submit support ticket" });
  }
});

playerRouter.get("/onboarding", requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    res.json({ onboarded: await isOnboarded(req.user!.userId), termsVersion: TERMS_VERSION, minAge: MIN_AGE });
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Failed to check onboarding state" });
  }
});

playerRouter.post("/onboarding", requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const { confirmAge21, acceptTerms, termsVersion, displayName } = req.body ?? {};
    if (confirmAge21 !== true || acceptTerms !== true || termsVersion !== TERMS_VERSION) {
      return res.status(400).json({ error: `You must confirm you are ${MIN_AGE}+ and accept the current Terms.` });
    }
    await completeOnboarding(req.user!.userId, typeof displayName === "string" ? displayName : undefined);
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Failed to save onboarding confirmation" });
  }
});
