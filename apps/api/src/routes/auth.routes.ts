import { Router } from "express";
import { validateTelegramInitData } from "../auth/telegram.js";
import { signUserToken, requireAuth, type AuthenticatedRequest } from "../auth/jwt.js";
import { isDevUserBanned } from "../auth/ban-check.js";
import { getPrisma } from "../db.js";
import { memoryLedger } from "../prisma-ledger.js";
import { config } from "../config.js";

export const authRouter = Router();

// In-memory user store for DB-less local dev/testing
const devUsers = new Map<string, any>();

authRouter.post("/telegram", async (req, res) => {
  const { initData, referralCode } = req.body;
  const validated = validateTelegramInitData(initData);

  if (!validated) {
    res.status(401).json({ error: "Invalid Telegram authentication data" });
    return;
  }

  const { user } = validated;
  const telegramIdStr = user.id.toString();
  const prisma = getPrisma();

  let userId: string;
  let username = user.username || null;
  let isAdmin = false;
  let userReferralCode: string | null = null;
  let isBanned = false;

  if (prisma) {
    let dbUser = await prisma.user.findUnique({
      where: { telegramId: telegramIdStr },
    });

    if (!dbUser) {
      // Resolve referrer if valid code passed
      let referrerId: string | null = null;
      if (referralCode) {
        const referrer = await prisma.user.findUnique({
          where: { referralCode: referralCode.toUpperCase() },
        });
        if (referrer) {
          referrerId = referrer.id;
        }
      }

      const genCode = `CQ${Math.random().toString(36).substring(2, 7).toUpperCase()}`;

      dbUser = await prisma.user.create({
        data: {
          telegramId: telegramIdStr,
          username: user.username || null,
          firstName: user.first_name || null,
          lastName: user.last_name || null,
          photoUrl: user.photo_url || null,
          referralCode: genCode,
          referredById: referrerId,
          wallet: {
            create: {
              balance: 0,
            },
          },
        },
      });
    }

    userId = dbUser.id;
    username = dbUser.username;
    isAdmin = dbUser.isAdmin;
    userReferralCode = dbUser.referralCode;
    isBanned = dbUser.isBanned;
  } else {
    if (config.nodeEnv === "production") {
      res.status(500).json({ error: "Database unavailable in production" });
      return;
    }

    if (!devUsers.has(telegramIdStr)) {
      const devId = `usr_${telegramIdStr}`;
      devUsers.set(telegramIdStr, {
        id: devId,
        telegramId: telegramIdStr,
        username: user.username || "dev_user",
        isAdmin: false,
        referralCode: `CQ${Math.random().toString(36).substring(2, 7).toUpperCase()}`,
      });
      memoryLedger.seedInitialBalanceIfMissing(devId, 1000);
    }
    const u = devUsers.get(telegramIdStr);
    userId = u.id;
    username = u.username;
    isAdmin = u.isAdmin;
    userReferralCode = u.referralCode;
    isBanned = isDevUserBanned(userId);
  }

  if (isBanned) {
    res.status(403).json({
      error: "Your account has been banned. Please contact support.",
    });
    return;
  }

  const token = signUserToken({
    userId,
    telegramId: telegramIdStr,
    username,
    isAdmin,
  });

  res.json({
    token,
    user: {
      id: userId,
      telegramId: telegramIdStr,
      username,
      firstName: user.first_name,
      lastName: user.last_name,
      isAdmin,
      referralCode: userReferralCode,
    },
  });
});

authRouter.get("/me", requireAuth, (req: AuthenticatedRequest, res) => {
  res.json({ user: req.user });
});
