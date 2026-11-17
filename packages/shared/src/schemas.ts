// packages/shared/src/schemas.ts
// Runtime Zod validation schemas

import { z } from "zod";
import { CalledJokerRule, MeldType } from "./types.js";

export const stakeAmountSchema = z.union([
  z.literal(50),
  z.literal(100),
  z.literal(200),
  z.literal(500),
]);

export const cardCodeSchema = z.string().min(1).max(10);

export const calledJokerRuleSchema = z.nativeEnum(CalledJokerRule);

export const meldTypeSchema = z.nativeEnum(MeldType);

export const gameActionSchema = z.object({
  card: cardCodeSchema.optional(),
  cards: z.array(cardCodeSchema).optional(),
  rule: calledJokerRuleSchema.optional(),
  targetCard: cardCodeSchema.optional(),
  meldType: meldTypeSchema.optional(),
}).passthrough();

export const joinRoomSchema = z.object({
  stake: stakeAmountSchema,
  visibility: z.enum(["PUBLIC", "PRIVATE"]).optional().default("PUBLIC"),
});

export const adminCreditSchema = z.object({
  userId: z.string().uuid(),
  amount: z.number().positive().max(100000),
  note: z.string().optional(),
});
