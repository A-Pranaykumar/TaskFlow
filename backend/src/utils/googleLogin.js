import { OAuth2Client } from "google-auth-library";
import { settings } from "../config/settings.js";

const googleClient = new OAuth2Client();

// Checks the ID token that the browser received from Google.
// Returns the account information inside it, or null when the token can't be trusted.
// Throws only when Google's public keys can't be loaded.
//
// SAFETY: never log an error from this library. Its messages can contain the whole token.
export async function readGoogleToken(idToken, expectedNonce) {
  // Loaded first, so a network problem is not mistaken for a wrong token.
  // The library remembers the keys, so this is usually not a real request.
  await googleClient.getFederatedSignonCertsAsync();

  let account;
  try {
    // Checks the signature, the audience (our client ID), the issuer and the expiry time.
    const ticket = await googleClient.verifyIdToken({
      idToken,
      audience: settings.googleClientId,
    });
    account = ticket.getPayload();
  } catch {
    return null;
  }

  // The nonce proves that this browser asked for exactly this login.
  return expectedNonce && account.nonce === expectedNonce ? account : null;
}

// Only personal Gmail accounts may use TaskFlow.
// Company accounts have the field "hd" (hosted domain), whatever their address looks like.
export function isPersonalGmailAccount({ email, email_verified: isVerified, hd }) {
  return isVerified === true && !hd && /^[^@\s]+@gmail\.com$/i.test(email);
}
