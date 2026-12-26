import { createHash, randomBytes } from "node:crypto";
import prisma from "../config/prisma.js";

// After 30 days the user signs in again.
export const SESSION_LIFETIME = 30 * 24 * 60 * 60 * 1000;

// 32 random bytes can't be guessed. The text only contains letters, digits, "-" and "_".
export function createRandomToken() {
  return randomBytes(32).toString("base64url");
}

function hashToken(token) {
  return createHash("sha256").update(token).digest("hex");
}

// Creates a session and returns its token, which belongs in the cookie.
// previousToken: the session this browser had before, or null. It stops working.
export async function startSession(userId, previousToken) {
  const now = new Date();
  const outdatedSessions = [{ expiresAt: { lte: now } }];
  if (previousToken) {
    outdatedSessions.push({ tokenHash: hashToken(previousToken) });
  }
  await prisma.session.deleteMany({ where: { OR: outdatedSessions } });

  const token = createRandomToken();
  await prisma.session.create({
    data: {
      tokenHash: hashToken(token),
      expiresAt: new Date(now.getTime() + SESSION_LIFETIME),
      userId,
    },
  });
  return token;
}

// Returns { id, email, name } of the signed-in user, or null.
export async function findSessionUser(token) {
  if (!token) {
    return null;
  }

  const session = await prisma.session.findUnique({
    where: { tokenHash: hashToken(token) },
    select: { expiresAt: true, user: { select: { id: true, email: true, name: true } } },
  });

  if (!session || session.expiresAt <= new Date()) {
    return null;
  }
  return session.user;
}

export async function endSession(token) {
  // deleteMany doesn't fail when the session is already gone.
  await prisma.session.deleteMany({ where: { tokenHash: hashToken(token) } });
}
