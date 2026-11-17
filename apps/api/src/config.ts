import dotenv from "dotenv";
dotenv.config();

export const config = {
  port: parseInt(process.env.PORT || "3001", 10),
  jwtSecret: process.env.JWT_SECRET || "conquor_default_dev_jwt_secret_key_12345",
  telegramBotToken: process.env.TELEGRAM_BOT_TOKEN || "PLACEHOLDER_SET_ME",
  databaseUrl: process.env.DATABASE_URL || "",
  nodeEnv: process.env.NODE_ENV || "development",
  corsOrigin: process.env.CORS_ORIGIN || "*",
};
