import { getPrisma } from "../db.js";

/** Bump when the Terms change materially; users are then asked to accept again. */
export const TERMS_VERSION = "2026-12-v1";
export const MIN_AGE = 21;

/** True once the user has confirmed they are 21+ and accepted the current Terms. */
export async function isOnboarded(userId: string): Promise<boolean> {
  const prisma = getPrisma();
  if (!prisma) return true; // DB-less dev mode: gate disabled
  const u = await prisma.user.findUnique({
    where: { id: userId },
    select: { ageConfirmedAt: true, termsAcceptedAt: true, termsVersion: true },
  });
  return !!(u?.ageConfirmedAt && u.termsAcceptedAt && u.termsVersion === TERMS_VERSION);
}

export async function completeOnboarding(userId: string, displayName?: string): Promise<void> {
  const prisma = getPrisma();
  if (!prisma) return;
  const now = new Date();
  const cleanName = displayName?.trim().slice(0, 60);
  await prisma.user.update({
    where: { id: userId },
    data: {
      ageConfirmedAt: now,
      termsAcceptedAt: now,
      termsVersion: TERMS_VERSION,
      ...(cleanName ? { firstName: cleanName } : {}),
    },
  });
}
