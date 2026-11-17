import { PrismaClient } from "@prisma/client";
import { config } from "./config.js";

let prismaInstance: PrismaClient | null = null;

export function getPrisma(): PrismaClient | null {
  if (!config.databaseUrl) {
    return null;
  }
  if (!prismaInstance) {
    prismaInstance = new PrismaClient({
      datasources: {
        db: {
          url: config.databaseUrl,
        },
      },
    });
  }
  return prismaInstance;
}
