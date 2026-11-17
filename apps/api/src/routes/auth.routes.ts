import { Router } from "express";
import { validateTelegramInitData } from "../auth/telegram.js";
import { signUserToken, requireAuth, type AuthenticatedRequest } from "../auth/jwt.js";
import { getPrisma } from "../db.js";

export const authRouter = Router();

// In-memory user cache for dev/fallback
const devUsers = new Map<string, any>();

authRouter.post("/telegram", async (req, res) => {
  const { initData } = req.body;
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

  if (prisma) {
    try {
      let dbUser = await prisma.user.findUnique({
        where: { telegramId: telegramIdStr },
      });

      if (!dbUser) {
        dbUser = await prisma.user.create({
          data: {
            telegramId: telegramIdStr,
            username: user.username || null,
            firstName: user.first_name || null,
            lastName: user.last_name || null,
            photoUrl: user.photo_url || null,
            wallet: {
              create: {
                balance: 1000, // Initial welcome bonus in ETB
              },
            },
          },
        });
      }

      userId = dbUser.id;
      username = dbUser.username;
      isAdmin = dbUser.isAdmin;
    } catch {
      // In-memory fallback
      if (!devUsers.has(telegramIdStr)) {
        devUsers.set(telegramIdStr, {
          id: `usr_${telegramIdStr}`,
          telegramId: telegramIdStr,
          username: user.username || "dev_user",
          isAdmin: false,
        });
      }
      const u = devUsers.get(telegramIdStr);
      userId = u.id;
      username = u.username;
      isAdmin = u.isAdmin;
    }
  } else {
    // In-memory fallback
    if (!devUsers.has(telegramIdStr)) {
      devUsers.set(telegramIdStr, {
        id: `usr_${telegramIdStr}`,
        telegramId: telegramIdStr,
        username: user.username || "dev_user",
        isAdmin: false,
      });
    }
    const u = devUsers.get(telegramIdStr);
    userId = u.id;
    username = u.username;
    isAdmin = u.isAdmin;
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
    },
  });
});

authRouter.get("/me", requireAuth, (req: AuthenticatedRequest, res) => {
  res.json({ user: req.user });
});
