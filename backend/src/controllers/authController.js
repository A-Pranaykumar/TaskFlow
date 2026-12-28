import prisma from "../config/prisma.js";
import { isPageOfAnotherUser } from "../middleware/requireUser.js";
import {
  NONCE_COOKIE,
  SESSION_COOKIE,
  clearCookie,
  readCookie,
  setCookie,
} from "../utils/cookies.js";
import { isPersonalGmailAccount, readGoogleToken } from "../utils/googleLogin.js";
import {
  SESSION_LIFETIME,
  createRandomToken,
  endSession,
  findSessionUser,
  startSession,
} from "../utils/sessions.js";

// The login page may stay open for an hour before the user presses the button.
const NONCE_LIFETIME = 60 * 60 * 1000;
const NAME_MAX_LENGTH = 200;

// GET /api/auth/nonce
// The first step of a login: a random value for this browser. Google writes it into the
// ID token, and we keep it in a cookie, so we can compare the two afterwards.
export function getLoginNonce(req, res) {
  // A second tab gets the same value, so the login works in both tabs.
  const nonce = readCookie(req, NONCE_COOKIE) || createRandomToken();
  setCookie(res, NONCE_COOKIE, nonce, NONCE_LIFETIME);
  res.status(200).json({ success: true, data: { nonce } });
}

// POST /api/auth/google
// The second step: checks the ID token from Google and starts a session.
export async function signInWithGoogle(req, res) {
  const credential = req.body?.credential;
  if (typeof credential !== "string" || credential === "") {
    return res.status(400).json({ success: false, message: "credential is required" });
  }

  // Each nonce works only once.
  const nonce = readCookie(req, NONCE_COOKIE);
  clearCookie(res, NONCE_COOKIE);

  let account;
  try {
    account = await readGoogleToken(credential, nonce);
  } catch {
    // Don't log the error: it could contain details of the request.
    console.error("Google's public keys could not be loaded.");
    return res.status(503).json({
      success: false,
      message: "Google sign-in is not available right now. Please try again later.",
    });
  }

  if (!account) {
    return res.status(401).json({
      success: false,
      message: "The Google sign-in could not be verified",
    });
  }
  if (!isPersonalGmailAccount(account)) {
    return res.status(403).json({
      success: false,
      message: "Please use a personal Google account that ends with @gmail.com.",
    });
  }

  // The first login creates the user. Later logins find it again by Google's own ID,
  // because an email address could change.
  const profile = {
    email: account.email,
    name: account.name?.slice(0, NAME_MAX_LENGTH) || account.email.split("@")[0],
  };
  const user = await prisma.user.upsert({
    where: { googleSub: account.sub },
    create: { googleSub: account.sub, ...profile },
    update: profile,
    select: { id: true, email: true, name: true },
  });

  const token = await startSession(user.id, readCookie(req, SESSION_COOKIE));
  setCookie(res, SESSION_COOKIE, token, SESSION_LIFETIME);
  res.status(200).json({ success: true, data: user });
}

// GET /api/auth/me
export function getCurrentUser(req, res) {
  res.status(200).json({ success: true, data: req.user });
}

// POST /api/auth/logout
// Also succeeds when nobody is signed in, because that is what the user wants.
export async function signOut(req, res) {
  const token = readCookie(req, SESSION_COOKIE);

  // Another tab may have signed in with another account. That login ended the session of
  // this page, so its user is signed out already. The other account stays signed in.
  const user = await findSessionUser(token);
  if (user && isPageOfAnotherUser(req, user)) {
    return res.status(200).json({ success: true, message: "Signed out" });
  }

  if (token) {
    await endSession(token);
  }
  clearCookie(res, SESSION_COOKIE);
  res.status(200).json({ success: true, message: "Signed out" });
}
