import { createSign, generateKeyPairSync } from "node:crypto";
import { OAuth2Client } from "google-auth-library";
import { vi } from "vitest";

// Creates ID tokens like Google does, but signed with a key that only exists in this test run.
// The real library checks them. Only loading Google's public keys is replaced,
// so nothing is sent over the network.

const KEY_ID = "test-key";
const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const wrongKey = generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey;

export function mockGoogleKeys() {
  const certs = { [KEY_ID]: publicKey.export({ type: "spki", format: "pem" }) };
  return vi
    .spyOn(OAuth2Client.prototype, "getFederatedSignonCertsAsync")
    .mockResolvedValue({ certs, format: "PEM" });
}

function encode(value) {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

// Pass only the fields that matter for your test.
export function makeGoogleToken(changes = {}, { hasWrongSignature = false } = {}) {
  const now = Math.floor(Date.now() / 1000);
  const account = {
    iss: "https://accounts.google.com",
    aud: process.env.GOOGLE_CLIENT_ID,
    sub: "google-user-1",
    email: "asha@gmail.com",
    email_verified: true,
    name: "Asha",
    iat: now,
    exp: now + 3600,
    ...changes,
  };

  const content = `${encode({ alg: "RS256", kid: KEY_ID, typ: "JWT" })}.${encode(account)}`;
  const signature = createSign("RSA-SHA256")
    .update(content)
    .sign(hasWrongSignature ? wrongKey : privateKey, "base64url");
  return `${content}.${signature}`;
}
