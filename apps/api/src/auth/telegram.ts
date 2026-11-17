import crypto from "crypto";
import { config } from "../config.js";

export interface TelegramUser {
  id: number;
  first_name?: string;
  last_name?: string;
  username?: string;
  photo_url?: string;
}

export interface ValidatedInitData {
  user: TelegramUser;
  auth_date: number;
  query_id?: string;
}

/**
 * Validates Telegram Mini App initData according to official Telegram docs:
 * https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
 */
export function validateTelegramInitData(initDataString: string): ValidatedInitData | null {
  if (!initDataString) return null;

  const urlParams = new URLSearchParams(initDataString);
  const hash = urlParams.get("hash");

  // In development mode or with placeholder token, allow easy testing
  if (config.telegramBotToken === "PLACEHOLDER_SET_ME" || config.nodeEnv === "development") {
    const userRaw = urlParams.get("user");
    if (userRaw) {
      try {
        const user = JSON.parse(userRaw) as TelegramUser;
        return {
          user,
          auth_date: parseInt(urlParams.get("auth_date") || "0", 10) || Date.now(),
        };
      } catch {
        // Fallback mock user if parsing fails
      }
    }
    // Return mock user if in dev with placeholder token
    if (config.telegramBotToken === "PLACEHOLDER_SET_ME") {
      return {
        user: {
          id: 99999999,
          username: "dev_player",
          first_name: "Dev",
          last_name: "User",
        },
        auth_date: Date.now(),
      };
    }
  }

  if (!hash) return null;

  urlParams.delete("hash");

  // Sort remaining keys alphabetically
  const dataCheckArr: string[] = [];
  Array.from(urlParams.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .forEach(([key, value]) => {
      dataCheckArr.push(`${key}=${value}`);
    });
  const dataCheckString = dataCheckArr.join("\n");

  // Secret key = HMAC-SHA-256 of botToken with key "WebAppData"
  const secretKey = crypto
    .createHmac("sha256", "WebAppData")
    .update(config.telegramBotToken)
    .digest();

  // Calculated hash = HMAC-SHA-256 of dataCheckString with secretKey
  const calculatedHash = crypto
    .createHmac("sha256", secretKey)
    .update(dataCheckString)
    .digest("hex");

  if (calculatedHash !== hash) {
    return null;
  }

  const userJson = urlParams.get("user");
  if (!userJson) return null;

  try {
    const user = JSON.parse(userJson) as TelegramUser;
    const authDate = parseInt(urlParams.get("auth_date") || "0", 10);
    return {
      user,
      auth_date: authDate,
      query_id: urlParams.get("query_id") || undefined,
    };
  } catch {
    return null;
  }
}
