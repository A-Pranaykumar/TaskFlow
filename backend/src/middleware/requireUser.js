import { SESSION_COOKIE, readCookie } from "../utils/cookies.js";
import { findSessionUser } from "../utils/sessions.js";

// The page tells us which account it shows. All tabs share one cookie, so after a login
// with another account in a second tab, an old tab still shows the previous account.
// The value is only compared. Who the user is always comes from the session.
export function isPageOfAnotherUser(req, user) {
  const shownUserId = req.get("X-TaskFlow-User");
  return Boolean(shownUserId) && shownUserId !== user.id;
}

// Lets only signed-in users through, and puts the user into req.user.
// The controllers use req.user.id in every database query, so nobody can reach
// the records of somebody else.
export async function requireUser(req, res, next) {
  const user = await findSessionUser(readCookie(req, SESSION_COOKIE));
  if (!user) {
    return res.status(401).json({ success: false, message: "Please sign in" });
  }

  // An old tab must not save into the account of another tab.
  if (isPageOfAnotherUser(req, user)) {
    return res.status(401).json({
      success: false,
      message: "This browser is signed in with another account",
    });
  }

  req.user = user;
  next();
}
